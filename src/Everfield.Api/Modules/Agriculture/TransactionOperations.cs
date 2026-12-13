using System.Security.Cryptography;
using System.Text.Json;

namespace Everfield.Api.Modules.Agriculture;

// One tenant per demo session or per PostgreSQL unit of work.
internal sealed class TransactionData
{
    internal Dictionary<Guid, Resource<InventoryItem>> Items { get; } = [];
    internal Dictionary<Guid, Resource<StockLocation>> Locations { get; } = [];
    internal Dictionary<Guid, StockBalance> Balances { get; } = [];
    internal Dictionary<Guid, StockMovement> Movements { get; } = [];
    internal Dictionary<Guid, Trade<Harvest>> Harvests { get; } = [];
    internal HashSet<Guid> VoidedLots { get; } = [];
    internal Dictionary<Guid, Trade<CostEntry>> Costs { get; } = [];
    internal Dictionary<Guid, Resource<Buyer>> Buyers { get; } = [];
    internal Dictionary<Guid, Trade<Sale>> Sales { get; } = [];
    internal Dictionary<(string Operation, string Key), Receipt> Receipts { get; } = [];
}

internal sealed record Receipt(string Hash, IResult Result, string? ETag);

internal sealed partial class AgriculturalOperations
{
    private TransactionData Store => data.Transactions;
    private static decimal Round(decimal amount) => decimal.Round(amount, 4, MidpointRounding.AwayFromZero);
    private static bool MoneyCode(string? code) => code is { Length: 3 } && code.All(char.IsAsciiLetterUpper);
    private bool Responsible(string? id) => !Blank(id) && access.ActiveMember(id!);
    private bool VisibleCycle(Guid id) => data.Cycles.TryGetValue(id, out var cycle) && Visible(cycle);

    private static IResult Tagged<T>(HttpContext http, T row, int version, Guid? created = null)
    {
        http.Response.Headers.ETag = $"\"{version}\"";
        return created is Guid id
            ? TypedResults.Created($"{http.Request.Path.Value!.TrimEnd('/')}/{id}", row)
            : TypedResults.Ok(row);
    }

    private Trade<T> Record<T>(T value, string state, Trade<T>? previous = null, string? reason = null)
    {
        var change = new TradeEvent(state, access.ActorId, clock.GetUtcNow(), reason, data.Name(access.ActorId));
        return new(previous?.Id ?? Guid.CreateVersion7(), (previous?.Version ?? 0) + 1, state, value,
            [.. previous?.History ?? [], change]);
    }

    private static IResult? CheckVersion(HttpContext http, int version)
    {
        var tag = http.Request.Headers.IfMatch.ToString();
        if (tag.Length == 0) return TypedResults.Problem(statusCode: 428, detail: "Se requiere If-Match.");
        return tag == $"\"{version}\"" ? null :
            TypedResults.Problem(statusCode: 412, type: ProblemTypes.Version, detail: "La versión cambió. Vuelve a consultar el recurso.");
    }

    // Authorize the target before calling this method. A successful retry uses the
    // original precondition, even though the first command advanced the version.
    private IResult Command(HttpContext http, string operation, object? payload, Func<IResult> execute,
        Guid? target = null, int? version = null, string? suppliedKey = null)
    {
        var key = suppliedKey ?? http.Request.Headers["Idempotency-Key"].ToString();
        if (key.Length is < 8 or > 255 || key.Any(c => c is < '!' or > '~' or ','))
            return Invalid("Idempotency-Key", "Envía una clave única de 8 a 255 caracteres, por ejemplo un UUID.");
        var hash = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(
            new { access.ActorId, target, tag = http.Request.Headers.IfMatch.ToString(), payload })));
        if (operation == "labores.confirmar" && payload is ConfirmActivity command)
            hash = Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(
                FormattableString.Invariant($"{access.ActorId}:{target:D}:{command.Version}"))));
        if (Store.Receipts.TryGetValue((operation, key), out var receipt))
        {
            if (hash != receipt.Hash) return Conflict("La clave ya pertenece a otra solicitud.");
            // Creation commands can also be retried after losing access to a farm.
            var allowed = (receipt.Result as IValueHttpResult)?.Value switch
            {
                FieldActivity a => VisibleActivity(a.Data),
                Trade<Harvest> h => VisibleWork(h.Data.HarvestData.UnitId, h.Data.HarvestData.CycleId),
                Trade<CostEntry> c => VisibleCost(c.Data.Cost),
                _ => access.Admin
            };
            if (!allowed) return Missing();
            if (receipt.ETag != null) http.Response.Headers.ETag = receipt.ETag;
            return receipt.Result;
        }
        if (version is int expected && CheckVersion(http, expected) is { } error) return error;
        var result = execute();
        if (result is IStatusCodeHttpResult { StatusCode: >= 200 and < 300 })
            Store.Receipts.Add((operation, key), new(hash, result, http.Response.Headers.ETag.FirstOrDefault()));
        return result;
    }

    private IResult? ConvertStock(Quantity? quantity, Guid unit, string field, out decimal value)
    {
        value = 0;
        if (quantity is null || quantity.Value <= 0 || !FitsNumeric(quantity.Value))
            return Invalid(field, "Indica una cantidad positiva con hasta cuatro decimales.");
        if (Measure(quantity.UnitId) is not { } from || Measure(unit) is not { } to) return Missing();
        if (from.Id == to.Id) value = quantity.Value;
        else
        {
            if (from.Dimension != to.Dimension || from.Numerator is null || from.Denominator is null ||
                to.Numerator is null || to.Denominator is null)
                return Invalid(field, "Las unidades no son compatibles.");
            value = Round(quantity.Value * from.Numerator.Value / from.Denominator.Value
                * to.Denominator.Value / to.Numerator.Value);
        }
        return value > 0 && FitsNumeric(value) ? null :
            Invalid(field, "La cantidad convertida queda fuera del rango de inventario.");
    }
}

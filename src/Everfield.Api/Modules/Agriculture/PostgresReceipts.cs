using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    private sealed record StoredReceipt(string Operation, byte[] Hash, string? Body, bool Live, short? Status, Guid? Id);

    private async Task LoadReceiptsAsync(HttpContext http, Guid org, string key, TransactionData store, CancellationToken token)
    {
        var receipts = await database.Database.SqlQuery<StoredReceipt>($"""
            SELECT operacion AS "Operation", hash_solicitud AS "Hash", cuerpo_respuesta::text AS "Body",
                   fecha_expiracion > now() AS "Live", codigo_estado_respuesta AS "Status", recurso_id AS "Id"
            FROM public.claves_idempotencia WHERE organizacion_id={org} AND clave_idempotencia={key}
            """).ToArrayAsync(token);
        foreach (var row in receipts)
        {
            if (!row.Live || row.Body is null)
            {
                store.Receipts[(row.Operation, key)] = new("", TypedResults.Conflict(), null);
                continue;
            }
            var json = JsonSerializerOptions.Web;
            object? value = row.Operation switch
            {
                "activity.create" or "labores.confirmar" => JsonSerializer.Deserialize<FieldActivity>(row.Body, json),
                "stock.post" or "stock.reverse" => JsonSerializer.Deserialize<StockMovement[]>(row.Body, json),
                "location.create" => JsonSerializer.Deserialize<Resource<StockLocation>>(row.Body, json),
                "harvest.create" or "harvest.confirm" or "harvest.void" => JsonSerializer.Deserialize<Trade<Harvest>>(row.Body, json),
                "sale.create" or "sale.confirm" or "sale.cancel" => JsonSerializer.Deserialize<Trade<Sale>>(row.Body, json),
                "cost.create" or "cost.assign" or "cost.reverse" => JsonSerializer.Deserialize<Trade<CostEntry>>(row.Body, json),
                _ => null
            };
            if (value == null) continue;
            string? tag = value switch
            {
                Resource<StockLocation> l => VersionTag(l.Version),
                Trade<Harvest> h => VersionTag(h.Version),
                Trade<Sale> s => VersionTag(s.Version),
                Trade<CostEntry> c => VersionTag(c.Version),
                _ => null
            };
            IResult result = row.Status == 201
                ? TypedResults.Created($"{http.Request.Path.Value!.TrimEnd('/')}/{row.Id}", value)
                : TypedResults.Ok(value);
            store.Receipts.Add((row.Operation, key), new(Convert.ToHexString(row.Hash), result, tag));
        }
    }

    private Task<int> SaveReceiptAsync(Guid org, Guid actor, (string Operation, string Key) key,
        Receipt receipt, CancellationToken token)
    {
        var value = ((IValueHttpResult)receipt.Result).Value!;
        var (id, resource) = value switch
        {
            FieldActivity a => (a.Id, "labor"),
            StockMovement[] m => (m[0].Id, "movimiento"),
            Resource<StockLocation> l => (l.Id, "ubicacion"),
            Trade<Harvest> h => (h.Id, "cosecha"),
            Trade<Sale> s => (s.Id, "venta"),
            Trade<CostEntry> c => (c.Id, "costo"),
            _ => throw new InvalidOperationException("Unknown transaction response")
        };
        var status = ((IStatusCodeHttpResult)receipt.Result).StatusCode;
        var json = JsonSerializer.Serialize(value, JsonSerializerOptions.Web);
        return database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO public.claves_idempotencia (organizacion_id, operacion, clave_idempotencia,
                hash_solicitud, solicitado_por_usuario_id, estado, codigo_estado_respuesta, cuerpo_respuesta,
                recurso_id, tipo_recurso, fecha_completado)
            VALUES ({org}, {key.Operation}, {key.Key}, {Convert.FromHexString(receipt.Hash)}, {actor},
                'completado', {status}, CAST({json} AS jsonb), {id}, {resource}, now())
            """, token);
    }
}

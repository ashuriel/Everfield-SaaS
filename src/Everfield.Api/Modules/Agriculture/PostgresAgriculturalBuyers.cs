using System.Security.Cryptography;
using System.Text.Json;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    internal async Task<IResult> ReadBuyersAsync(HttpContext http, string organization, Guid? buyerId,
        string? search = null, bool? active = null)
    {
        var (scope, _, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null) return error;
        if (scope!.Role != "admin") return TypedResults.Problem(statusCode: 403);
        var token = http.RequestAborted;
        var buyers = Buyers(scope.Id);
        if (buyerId is Guid id)
        {
            var buyer = await buyers.SingleOrDefaultAsync(row => row.Id == id, token);
            if (buyer is null) return TypedResults.Problem(statusCode: 404);
            http.Response.Headers.ETag = VersionTag(buyer.Version);
            return TypedResults.Ok(buyer.Resource());
        }
        if (active.HasValue) buyers = buyers.Where(row => row.Active == active.Value);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var escaped = search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            var pattern = "%" + escaped + "%";
            buyers = buyers.Where(row => EF.Functions.ILike(row.Name, pattern, "\\") ||
                EF.Functions.ILike(row.Code, pattern, "\\"));
        }
        return TypedResults.Ok((await buyers.OrderBy(row => row.Name).ThenBy(row => row.Id).ToArrayAsync(token))
            .Select(row => row.Resource()).ToArray());
    }

    internal Task<IResult> WriteBuyerAsync(HttpContext http, string organization, Guid? buyerId, Buyer buyer) =>
        CreateAsync(http, organization, adminOnly: true, async (scope, _, token) =>
        {
            var org = scope.Id;
            var actor = PostgresOrganizationAccess.Actor(http.User);
            // Serialize buyer code checks across administrators of the same organization.
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                SELECT id FROM public.organizaciones WHERE id = {org} FOR NO KEY UPDATE
                """, token);
            var buyers = Buyers(org);
            int? previousVersion = null;
            if (buyerId is Guid id)
            {
                var current = await buyers.SingleOrDefaultAsync(row => row.Id == id, token);
                if (current is null) return TypedResults.Problem(statusCode: 404);
                var tag = http.Request.Headers.IfMatch.ToString();
                if (tag.Length == 0) return TypedResults.Problem(statusCode: 428, detail: "Se requiere If-Match.");
                if (tag != VersionTag(current.Version))
                    return TypedResults.Problem(statusCode: 412, type: ProblemTypes.Version, detail: "La versión cambió. Vuelve a consultar el recurso.");
                previousVersion = current.Version;
            }

            if (ValidateBuyer(buyer) is { } validation) return validation;
            buyer = buyer with { Code = buyer.Code.Trim(), Name = buyer.Name.Trim() };
            var key = http.Request.Headers["Idempotency-Key"].ToString();
            byte[]? hash = null;
            if (!buyerId.HasValue)
            {
                if (key.Length is < 8 or > 255 || key.Any(c => c is < '!' or > '~' or ','))
                    return Invalid("Idempotency-Key", "Envía una clave única de 8 a 255 caracteres.");
                hash = SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new { actor, buyer }));
                if (await ReplayCatalogCreationAsync<Buyer>(http, org, "compradores.crear", key, hash, token) is { } replay)
                    return replay;
            }
            var code = buyer.Code.ToLowerInvariant();
            if (await buyers.AnyAsync(row => row.Code.ToLower() == code && (!buyerId.HasValue || row.Id != buyerId.Value), token))
                return TypedResults.Problem(statusCode: 409, detail: "Ya existe un registro con ese código.");

            var target = buyerId ?? Guid.CreateVersion7();
            if (!buyerId.HasValue)
            {
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO public.compradores
                        (id, organizacion_id, codigo_comprador, nombre_visible, tipo_comprador, tipo_identificacion_operativa,
                         numero_identificacion_operativa, nombre_contacto, telefono, correo, notas_condiciones_comerciales,
                         esta_activo, creado_por_usuario_id)
                    VALUES ({target}, {org}, {buyer.Code}, {buyer.Name}, {buyer.Type}, {buyer.IdentificationType},
                            {buyer.IdentificationNumber}, {buyer.Contact}, {buyer.Phone}, {buyer.Email}, {buyer.Terms},
                            {buyer.Active}, {actor})
                    """, token);
            }
            else
            {
                var changed = await database.Database.ExecuteSqlInterpolatedAsync($"""
                    UPDATE public.compradores SET codigo_comprador = {buyer.Code}, nombre_visible = {buyer.Name},
                        tipo_comprador = {buyer.Type}, tipo_identificacion_operativa = {buyer.IdentificationType},
                        numero_identificacion_operativa = {buyer.IdentificationNumber}, nombre_contacto = {buyer.Contact},
                        telefono = {buyer.Phone}, correo = {buyer.Email}, notas_condiciones_comerciales = {buyer.Terms},
                        esta_activo = {buyer.Active}, modificado_por_usuario_id = {actor}
                    WHERE organizacion_id = {org} AND id = {target} AND version_fila = {previousVersion}
                    """, token);
                if (changed == 0) return TypedResults.Problem(statusCode: 412, type: ProblemTypes.Version);
            }

            var result = (await buyers.SingleAsync(row => row.Id == target, token)).Resource();
            http.Response.Headers.ETag = VersionTag(result.Version);
            if (buyerId.HasValue) return TypedResults.Ok(result);
            await SaveCatalogCreationAsync(org, actor, "compradores.crear", "comprador", key, hash!, result, token);
            return Created(http, result);
        });

    private IQueryable<BuyerRow> Buyers(Guid organizationId) => database.Database.SqlQuery<BuyerRow>($"""
        SELECT id AS "Id", version_fila AS "Version", codigo_comprador AS "Code", nombre_visible AS "Name",
               tipo_comprador AS "Type", tipo_identificacion_operativa AS "IdentificationType",
               numero_identificacion_operativa AS "IdentificationNumber", nombre_contacto AS "Contact",
               telefono AS "Phone", correo AS "Email", notas_condiciones_comerciales AS "Terms", esta_activo AS "Active"
        FROM public.compradores WHERE organizacion_id = {organizationId}
        """);

    private static IResult? ValidateBuyer(Buyer buyer)
    {
        if (Blank(buyer.Name) || buyer.Name.Length > 180 || Blank(buyer.Code) || buyer.Code.Length > 40 ||
            buyer.Type is not ("individual" or "mayorista" or "minorista" or "cooperativa" or "agroindustria" or "exportador" or "otro"))
            return Invalid("buyer", "Indica código, nombre y tipo de comprador válidos.");
        if ((buyer.IdentificationType is not null || buyer.IdentificationNumber is not null) &&
            (buyer.IdentificationType is not ("cedula" or "rnc" or "pasaporte" or "codigo_interno" or "otro") ||
             Blank(buyer.IdentificationNumber) || buyer.IdentificationNumber!.Length > 50))
            return Invalid("identification", "Completa el tipo y el número de identificación.");
        if (buyer.Contact?.Length > 150 || buyer.Phone?.Length > 40 || buyer.Email?.Length > 254 ||
            new[] { buyer.Contact, buyer.Phone, buyer.Email, buyer.Terms }.Any(value => value?.Contains('\0') == true))
            return Invalid("buyer", "Indica datos de contacto y condiciones válidos.");
        return null;
    }

    private static string VersionTag(int version) => FormattableString.Invariant($"\"{version}\"");

    private async Task<IResult?> ReplayCatalogCreationAsync<T>(HttpContext http, Guid org, string operation,
        string key, byte[] hash, CancellationToken token)
    {
        var receipt = await database.Database.SqlQuery<CatalogReceipt>($"""
            SELECT hash_solicitud AS "Hash", cuerpo_respuesta::text AS "Body", fecha_expiracion > now() AS "Live"
            FROM public.claves_idempotencia WHERE organizacion_id = {org} AND operacion = {operation}
                AND clave_idempotencia = {key}
            """).SingleOrDefaultAsync(token);
        if (receipt is null) return null;
        if (!receipt.Live || receipt.Body is null || !receipt.Hash.AsSpan().SequenceEqual(hash))
            return TypedResults.Problem(statusCode: 409, detail: "La clave ya pertenece a otra solicitud o caducó.");
        var stored = JsonSerializer.Deserialize<Resource<T>>(receipt.Body, JsonSerializerOptions.Web)!;
        http.Response.Headers.ETag = VersionTag(stored.Version);
        return Created(http, stored);
    }

    private Task<int> SaveCatalogCreationAsync<T>(Guid org, Guid actor, string operation, string resource,
        string key, byte[] hash, Resource<T> result, CancellationToken token)
    {
        var json = JsonSerializer.Serialize(result, JsonSerializerOptions.Web);
        return database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO public.claves_idempotencia
                (organizacion_id, operacion, clave_idempotencia, hash_solicitud, solicitado_por_usuario_id,
                 estado, codigo_estado_respuesta, cuerpo_respuesta, recurso_id, tipo_recurso, fecha_completado)
            VALUES ({org}, {operation}, {key}, {hash}, {actor}, 'completado',
                    201, CAST({json} AS jsonb), {result.Id}, {resource}, now())
            """, token);
    }

    private sealed record CatalogReceipt(byte[] Hash, string? Body, bool Live);

    private sealed record BuyerRow(Guid Id, int Version, string Code, string Name, string Type, string? IdentificationType,
        string? IdentificationNumber, string? Contact, string? Phone, string? Email, string? Terms, bool Active)
    {
        internal Resource<Buyer> Resource() => new(Id, Version,
            new Buyer(Code, Name, Type, IdentificationType, IdentificationNumber, Contact, Phone, Email, Terms, Active));
    }
}

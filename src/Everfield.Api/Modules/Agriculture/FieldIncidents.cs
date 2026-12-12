using System.Security.Cryptography;

namespace Everfield.Api.Modules.Agriculture;

internal sealed record IncidentData(Guid UnitId, string Type, DateTimeOffset OccurredAt, string Description,
    Guid? CycleId = null, DateTimeOffset? EndedAt = null, string? Phenomenon = null, Coordinates? Gps = null);
internal sealed record FieldIncident(Guid Id, IncidentData Data, string AuthorId, DateTimeOffset CreatedAt);
internal sealed record EvidenceInfo(Guid Id, string ContentType, int Size, string Sha256, string AuthorId,
    DateTimeOffset CreatedAt);
internal enum EvidenceOwner { Activity, Incident }
internal sealed record StoredEvidence(EvidenceOwner Owner, Guid RecordId, EvidenceInfo Info, byte[] Content);

internal sealed partial class AgriculturalOperations
{
    internal IResult CreateIncident(string path, IncidentData incident)
    {
        if (!VisibleWork(incident.UnitId, incident.CycleId)) return Missing();
        var unit = data.Units[incident.UnitId];
        if (!unit.Unit.Data.Active || !data.Farms[unit.FarmId].Data.Active)
            return Conflict("La finca y la unidad deben estar activas.");
        if (incident.Type is not ("plaga" or "enfermedad" or "desviacion_operativa" or "evento_adverso" or "otro"))
            return Invalid("type", "Indica el tipo de incidencia.");
        if (incident.Type == "evento_adverso" && Blank(incident.Phenomenon))
            return Invalid("phenomenon", "Indica el fenómeno observado.");
        if (incident.OccurredAt == default || incident.EndedAt < incident.OccurredAt)
            return Invalid("occurredAt", "Indica una fecha válida anterior o igual al fin.");
        if (Blank(incident.Description)) return Invalid("description", "Describe la incidencia.");
        if (Location(null, incident.Gps) is { } error) return error;
        var row = new FieldIncident(Guid.CreateVersion7(), incident, access.ActorId, clock.GetUtcNow());
        data.Incidents.Add(row.Id, row);
        return TypedResults.Created($"{path}/{row.Id}", row);
    }

    private bool VisibleIncident(FieldIncident incident) => VisibleWork(incident.Data.UnitId, incident.Data.CycleId);

    internal IResult GetIncident(Guid id) => data.Incidents.TryGetValue(id, out var incident) && VisibleIncident(incident)
        ? TypedResults.Ok(incident) : Missing();

    internal IResult Incidents(Guid? cycleId, Guid? unitId) => TypedResults.Ok(data.Incidents.Values
        .Where(VisibleIncident)
        .Where(i => (!cycleId.HasValue || i.Data.CycleId == cycleId) && (!unitId.HasValue || i.Data.UnitId == unitId))
        .OrderByDescending(i => i.Data.OccurredAt).ThenBy(i => i.Id).ToArray());

    private bool CanReadEvidence(EvidenceOwner owner, Guid recordId) => owner switch
    {
        EvidenceOwner.Activity => data.Activities.TryGetValue(recordId, out var a) && VisibleActivity(a.Data),
        EvidenceOwner.Incident => data.Incidents.TryGetValue(recordId, out var i) && VisibleIncident(i),
        _ => false
    };

    internal IResult EvidenceList(EvidenceOwner owner, Guid recordId) =>
        CanReadEvidence(owner, recordId)
            ? TypedResults.Ok(data.Evidence.Values.Where(e => e.Owner == owner && e.RecordId == recordId)
                .Select(e => e.Info).ToArray())
            : Missing();

    internal IResult DownloadEvidence(EvidenceOwner owner, Guid recordId, Guid evidenceId)
    {
        if (!CanReadEvidence(owner, recordId) || !data.Evidence.TryGetValue(evidenceId, out var file) ||
            file.Owner != owner || file.RecordId != recordId) return Missing();
        var extension = file.Info.ContentType == "image/png" ? "png" : "jpg";
        return TypedResults.File(file.Content, file.Info.ContentType, $"{file.Info.Id}.{extension}");
    }

    internal IResult Attach(string path, EvidenceOwner owner, Guid recordId, string mediaType, byte[] content)
    {
        if (!CanReadEvidence(owner, recordId)) return Missing();
        if (owner == EvidenceOwner.Activity && data.Activities[recordId].Data.State is "confirmado" or "cancelado")
            return Conflict("La labor ya está confirmada o cancelada.");
        if (!EvidenceUpload.HasImageSignature(mediaType, content))
            return Invalid("content", "La imagen no coincide con el tipo declarado.");
        var hash = Convert.ToHexStringLower(SHA256.HashData(content));
        if (data.Evidence.Values.Any(e => e.Owner == owner && e.RecordId == recordId && e.Info.Sha256 == hash))
            return Conflict("Esta imagen ya está adjunta al registro.");
        if (data.Evidence.Values.Sum(e => (long)e.Info.Size) + content.Length > 50 * 1024 * 1024)
            return Conflict("Se alcanzó el límite de imágenes de la organización en la demo.");
        var info = new EvidenceInfo(Guid.CreateVersion7(), mediaType, content.Length, hash, access.ActorId, clock.GetUtcNow());
        data.Evidence.Add(info.Id, new(owner, recordId, info, content));
        return TypedResults.Created($"{path}/{info.Id}", info);
    }
}

internal static class EvidenceUpload
{
    internal const int MaxBytes = 5 * 1024 * 1024;

    // Enforce the same cap for chunked uploads without buffering an unbounded body.
    internal static async Task<byte[]?> ReadAsync(HttpRequest request, CancellationToken ct)
    {
        if (request.ContentLength > MaxBytes) return null;
        using var body = new MemoryStream();
        byte[] buffer = new byte[65536];
        int read;
        while ((read = await request.Body.ReadAsync(buffer, ct)) > 0)
        {
            if (body.Length + read > MaxBytes) return null;
            body.Write(buffer, 0, read);
        }
        return body.ToArray();
    }

    internal static bool HasImageSignature(string type, ReadOnlySpan<byte> bytes) => type switch
    {
        "image/png" => bytes.Length >= 57 && bytes.StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
            && bytes.Slice(12, 4).SequenceEqual("IHDR"u8) && bytes[^8..^4].SequenceEqual("IEND"u8),
        "image/jpeg" => bytes.Length >= 16 && bytes[0] == 255 && bytes[1] == 216 && bytes[2] == 255
            && bytes[^2] == 255 && bytes[^1] == 217,
        _ => false
    };
}

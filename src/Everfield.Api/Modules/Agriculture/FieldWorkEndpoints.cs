namespace Everfield.Api.Modules.Agriculture;

internal static partial class AgricultureEndpoints
{
    private static RouteGroupBuilder MapActivities(RouteGroupBuilder group)
    {
        group.MapGet("/farms/{farmId:guid}/activity-inputs", (HttpContext h, string organizationId, Guid farmId) =>
            Run(h, organizationId, s => s.Supplies(farmId)))
            .Read<ActivitySupply[]>("listActivityInputs")
            .WithDescription("Un saldo por opción de insumo. Enviar su id como itemId. Para usar dos lotes, añadir dos líneas.");

        var activities = group.MapGroup("/activities");
        activities.MapGet("", (HttpContext h, string organizationId, Guid? cycleId, Guid? unitId,
            DateOnly? date, string? type, string? state) =>
            Run(h, organizationId, s => s.Activities(cycleId, unitId, date, type, state)))
            .Read<FieldActivity[]>("listActivities")
            .WithDescription("El día corresponde al inicio real o previsto en America/Santo_Domingo.");
        activities.MapGet("/{recordId:guid}", (HttpContext h, string organizationId, Guid recordId) =>
            Run(h, organizationId, s => s.GetActivity(recordId))).Read<FieldActivity>("getActivity");
        activities.MapPost("", (HttpContext h, string organizationId, ActivityData body) =>
            Run(h, organizationId, s => s.CreateActivity(h, Path(h), body)))
            .Write<FieldActivity>("createActivity", 201).Headers(key: true, tagged: false, optional: true)
            .WithDescription("Tipos admitidos: siembra, riego, fertilizacion, proteccion_cultivo, inspeccion, " +
                "mantenimiento, cosecha y general. Se exige unitId y se admite cycleId si contiene la unidad. " +
                "Usar plannedStart en planificado y actualStart en en_progreso o completado. Las líneas nuevas omiten id.");
        activities.MapPut("/{recordId:guid}", (HttpContext h, string organizationId, Guid recordId,
            Replace<ActivityData> body) => Run(h, organizationId, s => s.SaveActivity(Path(h), body.Data, recordId, body.Version)))
            .Write<FieldActivity>("updateActivity")
            .WithDescription("Reemplaza una labor sin confirmar con la versión leída. Conservar los id de líneas existentes. " +
                "El estado cancelado impide cambios posteriores.");
        activities.MapPost("/{recordId:guid}/confirm", (HttpContext h, string organizationId, Guid recordId,
            ConfirmActivity body) => Run(h, organizationId, s => s.ConfirmRequest(h, recordId, body), body.IdempotencyKey))
            .Write<FieldActivity>("confirmActivity")
            .WithDescription("Confirmar desde completado. Repetir version e idempotencyKey (UUID) en reintentos. " +
                "Si falta un insumo se devuelve 409 con itemId y available sin aplicar ningún consumo.");

        return activities;
    }

    private static void MapFieldWork(RouteGroupBuilder group)
    {
        var activities = MapActivities(group);
        var incidents = group.MapGroup("/incidents");
        incidents.MapGet("", (HttpContext h, string organizationId, Guid? cycleId, Guid? unitId) =>
            Run(h, organizationId, s => s.Incidents(cycleId, unitId))).Read<FieldIncident[]>("listIncidents");
        incidents.MapGet("/{recordId:guid}", (HttpContext h, string organizationId, Guid recordId) =>
            Run(h, organizationId, s => s.GetIncident(recordId))).Read<FieldIncident>("getIncident");
        incidents.MapPost("", (HttpContext h, string organizationId, IncidentData body) =>
            Run(h, organizationId, s => s.CreateIncident(Path(h), body)))
            .Write<FieldIncident>("createIncident", 201)
            .WithDescription("Tipos admitidos: plaga, enfermedad, desviacion_operativa, evento_adverso u otro. " +
                "Indicar phenomenon en evento_adverso. GPS opcional.");
        MapEvidence(activities, EvidenceOwner.Activity);
        MapEvidence(incidents, EvidenceOwner.Incident);
    }

    private static void MapEvidence(RouteGroupBuilder parent, EvidenceOwner owner)
    {
        var evidence = parent.MapGroup("/{recordId:guid}/evidence");
        evidence.MapGet("", (HttpContext h, string organizationId, Guid recordId) =>
            Run(h, organizationId, s => s.EvidenceList(owner, recordId))).Read<EvidenceInfo[]>($"list{owner}Evidence");
        evidence.MapGet("/{evidenceId:guid}", (HttpContext h, string organizationId, Guid recordId, Guid evidenceId) =>
        {
            h.Response.Headers.XContentTypeOptions = "nosniff";
            return Run(h, organizationId, s => s.DownloadEvidence(owner, recordId, evidenceId));
        }).WithName($"download{owner}Evidence").Produces(200, typeof(Stream), "image/jpeg", "image/png")
            .ProducesProblem(401).ProducesProblem(403).ProducesProblem(404);
        evidence.MapPost("", async (HttpContext h, string organizationId, Guid recordId) =>
        {
            var mediaType = h.Request.ContentType?.Split(';')[0].Trim().ToLowerInvariant();
            if (mediaType is not ("image/png" or "image/jpeg")) return Results.Problem(statusCode: 415);
            var bytes = await EvidenceUpload.ReadAsync(h.Request, h.RequestAborted);
            if (bytes is null) return Results.Problem(statusCode: 413);
            return await Run(h, organizationId, s => s.Attach(Path(h), owner, recordId, mediaType, bytes));
        }).Accepts<Stream>("image/jpeg", "image/png")
            .Write<EvidenceInfo>($"attach{owner}Evidence", 201)
            .ProducesProblem(413).ProducesProblem(415)
            .WithDescription("Enviar el archivo binario directamente. Máximo 5 MiB por imagen y 50 MiB por organización en la demo.");
    }
}

using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Infrastructure.Persistence;

public partial class EverfieldDbContext
{
    private static void ConfigureAgriculturalFieldWork(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<AgriculturalActivityRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "labores_campo");
            entity.Property(row => row.ProductionUnitId).HasColumnName("unidad_productiva_id");
            entity.Property(row => row.CycleUnitId).HasColumnName("unidad_ciclo_id");
            entity.Property(row => row.Kind).HasColumnName("tipo_labor");
            entity.Property(row => row.State).HasColumnName("estado");
            entity.Property(row => row.ActorId).HasColumnName("usuario_actor_id");
            entity.Property(row => row.ResponsibleUserId).HasColumnName("usuario_responsable_id");
            entity.Property(row => row.PlannedStart).HasColumnName("fecha_inicio_planificada");
            entity.Property(row => row.PlannedEnd).HasColumnName("fecha_fin_planificada");
            entity.Property(row => row.ActualStart).HasColumnName("fecha_inicio_real");
            entity.Property(row => row.ActualEnd).HasColumnName("fecha_fin_real");
            entity.Property(row => row.ConfirmedAt).HasColumnName("fecha_confirmacion");
            entity.Property(row => row.ConfirmedBy).HasColumnName("confirmado_por_usuario_id");
            entity.Property(row => row.Notes).HasColumnName("notas");
            entity.Property(row => row.Latitude).HasColumnName("latitud");
            entity.Property(row => row.Longitude).HasColumnName("longitud");
        });

        modelBuilder.Entity<AgriculturalActivityInputRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "insumos_labor");
            entity.Property(row => row.ActivityId).HasColumnName("labor_campo_id");
            entity.Property(row => row.CatalogItemId).HasColumnName("articulo_catalogo_id");
            entity.Property(row => row.Quantity).HasColumnName("cantidad");
            entity.Property(row => row.MeasureUnitId).HasColumnName("unidad_medida_id");
            entity.Property(row => row.InventoryMovementId).HasColumnName("movimiento_inventario_id");
        });

        modelBuilder.Entity<AgriculturalActivityLaborRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "mano_obra_labor");
            entity.Property(row => row.ActivityId).HasColumnName("labor_campo_id");
            entity.Property(row => row.WorkerId).HasColumnName("usuario_trabajador_id");
            entity.Property(row => row.ParticipantName).HasColumnName("nombre_participante");
            entity.Property(row => row.WorkerCount).HasColumnName("cantidad_trabajadores");
            entity.Property(row => row.PersonHours).HasColumnName("horas_persona");
            entity.Property(row => row.DailyWage).HasColumnName("monto_jornal_diario");
            entity.Property(row => row.TotalCost).HasColumnName("monto_costo_mano_obra");
            entity.Property(row => row.Currency).HasColumnName("codigo_moneda");
        });

        modelBuilder.Entity<AgriculturalIncidentRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "incidencias_operativas");
            entity.Property(row => row.ProductionUnitId).HasColumnName("unidad_productiva_id");
            entity.Property(row => row.CycleUnitId).HasColumnName("unidad_ciclo_id");
            entity.Property(row => row.Kind).HasColumnName("tipo_incidencia");
            entity.Property(row => row.Phenomenon).HasColumnName("fenomeno");
            entity.Property(row => row.OccurredAt).HasColumnName("fecha_ocurrencia");
            entity.Property(row => row.EndedAt).HasColumnName("fecha_fin");
            entity.Property(row => row.AuthorId).HasColumnName("usuario_autor_id");
            entity.Property(row => row.Description).HasColumnName("descripcion");
            entity.Property(row => row.Latitude).HasColumnName("latitud");
            entity.Property(row => row.Longitude).HasColumnName("longitud");
        });

        modelBuilder.Entity<AgriculturalEvidenceRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "evidencias_operacion");
            entity.Property(row => row.ActivityId).HasColumnName("labor_campo_id");
            entity.Property(row => row.IncidentId).HasColumnName("incidencia_operativa_id");
            entity.Property(row => row.AttachmentId).HasColumnName("adjunto_id");
            entity.Property(row => row.LinkedBy).HasColumnName("vinculado_por_usuario_id");
        });

        modelBuilder.Entity<AgriculturalAttachmentRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "adjuntos");
            entity.Property(row => row.Purpose).HasColumnName("proposito");
            entity.Property(row => row.Provider).HasColumnName("proveedor_almacenamiento");
            entity.Property(row => row.Container).HasColumnName("contenedor_almacenamiento");
            entity.Property(row => row.StorageKey).HasColumnName("clave_almacenamiento");
            entity.Property(row => row.OriginalFileName).HasColumnName("nombre_archivo_original");
            entity.Property(row => row.ContentType).HasColumnName("tipo_contenido");
            entity.Property(row => row.SizeInBytes).HasColumnName("tamano_bytes");
            entity.Property(row => row.Sha256).HasColumnName("sha256");
            entity.Property(row => row.State).HasColumnName("estado");
            entity.Property(row => row.CapturedAt).HasColumnName("fecha_captura");
            entity.Property(row => row.UploadedBy).HasColumnName("subido_por_usuario_id");
            entity.Property(row => row.DeletedAt).HasColumnName("fecha_eliminacion");
            entity.Property(row => row.DeletedBy).HasColumnName("eliminado_por_usuario_id");
        });
    }
}

internal sealed class AgriculturalActivityRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public Guid? ProductionUnitId { get; set; }
    public Guid? CycleUnitId { get; set; }
    public string Kind { get; set; } = "";
    public string State { get; set; } = "planificado";
    public Guid ActorId { get; set; }
    public Guid? ResponsibleUserId { get; set; }
    public DateTimeOffset? PlannedStart { get; set; }
    public DateTimeOffset? PlannedEnd { get; set; }
    public DateTimeOffset? ActualStart { get; set; }
    public DateTimeOffset? ActualEnd { get; set; }
    public DateTimeOffset? ConfirmedAt { get; set; }
    public Guid? ConfirmedBy { get; set; }
    public string? Notes { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
}

internal sealed class AgriculturalActivityInputRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public Guid ActivityId { get; set; }
    public Guid CatalogItemId { get; set; }
    public decimal Quantity { get; set; }
    public Guid MeasureUnitId { get; set; }
    public Guid? InventoryMovementId { get; set; }
}

internal sealed class AgriculturalActivityLaborRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public Guid ActivityId { get; set; }
    public Guid? WorkerId { get; set; }
    public string? ParticipantName { get; set; }
    public int WorkerCount { get; set; } = 1;
    public decimal? PersonHours { get; set; }
    public decimal? DailyWage { get; set; }
    public decimal? TotalCost { get; set; }
    public string? Currency { get; set; }
}

internal sealed class AgriculturalIncidentRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public Guid? ProductionUnitId { get; set; }
    public Guid? CycleUnitId { get; set; }
    public string Kind { get; set; } = "";
    public string? Phenomenon { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
    public DateTimeOffset? EndedAt { get; set; }
    public Guid AuthorId { get; set; }
    public string Description { get; set; } = "";
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
}

internal sealed class AgriculturalEvidenceRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public Guid? ActivityId { get; set; }
    public Guid? IncidentId { get; set; }
    public Guid AttachmentId { get; set; }
    public Guid LinkedBy { get; set; }
}

internal sealed class AgriculturalAttachmentRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public string Purpose { get; set; } = "";
    public string Provider { get; set; } = "azure_blob";
    public string Container { get; set; } = "";
    public string StorageKey { get; set; } = "";
    public string OriginalFileName { get; set; } = "";
    public string ContentType { get; set; } = "";
    public long SizeInBytes { get; set; }
    public byte[]? Sha256 { get; set; }
    public string State { get; set; } = "pendiente_carga";
    public DateTimeOffset? CapturedAt { get; set; }
    public Guid UploadedBy { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public Guid? DeletedBy { get; set; }
}

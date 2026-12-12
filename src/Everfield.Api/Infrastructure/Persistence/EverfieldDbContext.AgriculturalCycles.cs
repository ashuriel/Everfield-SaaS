using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Infrastructure.Persistence;

public partial class EverfieldDbContext
{
    internal DbSet<AgriculturalCycleRow> AgriculturalCycles => Set<AgriculturalCycleRow>();
    internal DbSet<AgriculturalCycleEventRow> AgriculturalCycleEvents => Set<AgriculturalCycleEventRow>();

    private static void ConfigureAgriculturalCycles(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<AgriculturalCycleRow>(entity =>
        {
            entity.ToTable("ciclos_produccion", "public", table => table.ExcludeFromMigrations());
            entity.HasKey(row => row.Id);
            entity.Property(row => row.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
            entity.Property(row => row.OrganizationId).HasColumnName("organizacion_id");
            entity.Property(row => row.Code).HasColumnName("codigo");
            entity.Property(row => row.Name).HasColumnName("nombre");
            entity.Property(row => row.State).HasColumnName("estado");
            entity.Property(row => row.StateActorId).HasColumnName("usuario_estado_id");
            entity.Property(row => row.StateReason).HasColumnName("motivo_estado");
            entity.Property(row => row.ExpectsHarvest).HasColumnName("espera_cosecha")
                .HasDefaultValue(true).HasSentinel(true);
            entity.Property(row => row.PlannedStart).HasColumnName("fecha_inicio_prevista");
            entity.Property(row => row.PlannedEnd).HasColumnName("fecha_fin_prevista");
            entity.Property(row => row.Notes).HasColumnName("notas");
            entity.Property(row => row.Version).HasColumnName("version_fila")
                .IsConcurrencyToken().ValueGeneratedOnAddOrUpdate();
        });

        modelBuilder.Entity<AgriculturalCycleEventRow>(entity =>
        {
            entity.ToTable("eventos_estado_ciclo", "public", table => table.ExcludeFromMigrations());
            entity.HasKey(row => row.Id);
            entity.Property(row => row.Id).HasColumnName("id");
            entity.Property(row => row.OrganizationId).HasColumnName("organizacion_id");
            entity.Property(row => row.CycleId).HasColumnName("ciclo_produccion_id");
            entity.Property(row => row.PreviousState).HasColumnName("estado_anterior");
            entity.Property(row => row.State).HasColumnName("estado_destino");
            entity.Property(row => row.ActorId).HasColumnName("usuario_actor_id");
            entity.Property(row => row.Reason).HasColumnName("motivo");
            entity.Property(row => row.Version).HasColumnName("version_fila_ciclo");
            entity.Property(row => row.CreatedAt).HasColumnName("fecha_creacion");
        });
    }
}

internal sealed class AgriculturalCycleRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string State { get; set; } = "planificado";
    public Guid StateActorId { get; set; }
    public string? StateReason { get; set; }
    public bool ExpectsHarvest { get; set; } = true;
    public DateOnly? PlannedStart { get; set; }
    public DateOnly? PlannedEnd { get; set; }
    public string? Notes { get; set; }
    public int Version { get; set; }
}

internal sealed class AgriculturalCycleEventRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public Guid CycleId { get; set; }
    public string? PreviousState { get; set; }
    public string State { get; set; } = "";
    public Guid ActorId { get; set; }
    public string? Reason { get; set; }
    public int Version { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

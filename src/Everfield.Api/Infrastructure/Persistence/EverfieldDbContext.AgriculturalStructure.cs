using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Everfield.Api.Infrastructure.Persistence;

public partial class EverfieldDbContext
{
    private static void ConfigureAgriculturalStructure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<AgriculturalFarmScopeRow>(entity =>
        {
            entity.ToTable("alcances_finca_membresia", "public", table => table.ExcludeFromMigrations());
            entity.HasKey(row => new { row.OrganizationId, row.MembershipId });
            entity.Property(row => row.OrganizationId).HasColumnName("organizacion_id");
            entity.Property(row => row.MembershipId).HasColumnName("membresia_id");
            entity.Property(row => row.Version).HasColumnName("version_fila").IsConcurrencyToken();
        });

        modelBuilder.Entity<AgriculturalFarmGrantRow>(entity =>
        {
            entity.ToTable("permisos_finca_membresia", "public", table => table.ExcludeFromMigrations());
            entity.HasKey(row => new { row.OrganizationId, row.MembershipId, row.FarmId });
            entity.Property(row => row.OrganizationId).HasColumnName("organizacion_id");
            entity.Property(row => row.MembershipId).HasColumnName("membresia_id");
            entity.Property(row => row.FarmId).HasColumnName("finca_id");
            entity.Property(row => row.CanReopen).HasColumnName("puede_reabrir");
        });

        modelBuilder.Entity<AgriculturalFarmRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "fincas");
            entity.Property(row => row.Name).HasColumnName("nombre");
            entity.Property(row => row.ResponsibleUserId).HasColumnName("usuario_responsable_id");
            entity.Property(row => row.Locality).HasColumnName("localidad");
            entity.Property(row => row.Area).HasColumnName("valor_area");
            entity.Property(row => row.AreaUnitId).HasColumnName("unidad_area_id");
            entity.Property(row => row.Latitude).HasColumnName("latitud");
            entity.Property(row => row.Longitude).HasColumnName("longitud");
            entity.Property(row => row.Active).HasColumnName("esta_activo").HasDefaultValue(true).HasSentinel(true);
        });

        modelBuilder.Entity<AgriculturalProductionUnitRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "unidades_productivas");
            entity.Property(row => row.FarmId).HasColumnName("finca_id");
            entity.Property(row => row.ParentId).HasColumnName("unidad_padre_id");
            entity.Property(row => row.Code).HasColumnName("codigo");
            entity.Property(row => row.Name).HasColumnName("nombre");
            entity.Property(row => row.UnitClass).HasColumnName("clase_unidad");
            entity.Property(row => row.UnitType).HasColumnName("tipo_unidad");
            entity.Property(row => row.Area).HasColumnName("valor_area");
            entity.Property(row => row.AreaUnitId).HasColumnName("unidad_area_id");
            entity.Property(row => row.Latitude).HasColumnName("latitud");
            entity.Property(row => row.Longitude).HasColumnName("longitud");
            entity.Property(row => row.GeoJson).HasColumnName("texto_geojson");
            entity.Property(row => row.Active).HasColumnName("esta_activo").HasDefaultValue(true).HasSentinel(true);
        });

        modelBuilder.Entity<AgriculturalCropRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "cultivos");
            entity.Property(row => row.Code).HasColumnName("codigo");
            entity.Property(row => row.Name).HasColumnName("nombre");
            entity.Property(row => row.ScientificName).HasColumnName("nombre_cientifico");
            entity.Property(row => row.ProductionUnitId).HasColumnName("unidad_produccion_id");
            entity.Property(row => row.Active).HasColumnName("esta_activo").HasDefaultValue(true).HasSentinel(true);
        });

        modelBuilder.Entity<AgriculturalCropVarietyRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "variedades_cultivo");
            entity.Property(row => row.CropId).HasColumnName("cultivo_id");
            entity.Property(row => row.Code).HasColumnName("codigo");
            entity.Property(row => row.Name).HasColumnName("nombre");
            entity.Property(row => row.Notes).HasColumnName("notas");
            entity.Property(row => row.Active).HasColumnName("esta_activo").HasDefaultValue(true).HasSentinel(true);
        });

        modelBuilder.Entity<AgriculturalCycleUnitRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "unidades_ciclo");
            entity.Property(row => row.CycleId).HasColumnName("ciclo_produccion_id");
            entity.Property(row => row.ProductionUnitId).HasColumnName("unidad_productiva_id");
        });

        modelBuilder.Entity<AgriculturalCyclePlantingRow>(entity =>
        {
            MapAgriculturalStructureRow(entity, "cultivos_unidad_ciclo");
            entity.Property(row => row.CycleUnitId).HasColumnName("unidad_ciclo_id");
            entity.Property(row => row.CropId).HasColumnName("cultivo_id");
            entity.Property(row => row.VarietyId).HasColumnName("variedad_cultivo_id");
            entity.Property(row => row.EstablishmentDate).HasColumnName("fecha_establecimiento");
            entity.Property(row => row.EstablishmentMethod).HasColumnName("metodo_establecimiento");
            entity.Property(row => row.AllocatedArea).HasColumnName("valor_area_asignada");
            entity.Property(row => row.AllocatedAreaUnitId).HasColumnName("unidad_area_asignada_id");
            entity.Property(row => row.AllocatedFraction).HasColumnName("fraccion_asignada");
            entity.Property(row => row.PlantsPerSquareMeter).HasColumnName("densidad_plantas_m2");
            entity.Property(row => row.EstimatedHarvestDate).HasColumnName("fecha_cosecha_estimada");
            entity.Property(row => row.EstimatedYield).HasColumnName("valor_rendimiento_estimado");
            entity.Property(row => row.EstimatedYieldUnitId).HasColumnName("unidad_rendimiento_estimado_id");
        });
    }

    private static void MapAgriculturalStructureRow<TEntity>(EntityTypeBuilder<TEntity> entity, string tableName)
        where TEntity : class, IAgriculturalStructureRow
    {
        entity.ToTable(tableName, "public", table => table.ExcludeFromMigrations());
        entity.HasKey(row => row.Id);
        entity.Property(row => row.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        entity.Property(row => row.OrganizationId).HasColumnName("organizacion_id");
        entity.Property(row => row.Version).HasColumnName("version_fila")
            .IsConcurrencyToken().ValueGeneratedOnAddOrUpdate();
    }
}

internal interface IAgriculturalStructureRow
{
    Guid Id { get; }
    Guid OrganizationId { get; }
    int Version { get; }
}

internal sealed class AgriculturalFarmScopeRow
{
    public Guid OrganizationId { get; set; }
    public Guid MembershipId { get; set; }
    public int Version { get; set; }
}

internal sealed class AgriculturalFarmGrantRow
{
    public Guid OrganizationId { get; set; }
    public Guid MembershipId { get; set; }
    public Guid FarmId { get; set; }
    public bool CanReopen { get; set; }
}

internal sealed class AgriculturalFarmRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public string Name { get; set; } = "";
    public Guid ResponsibleUserId { get; set; }
    public string Locality { get; set; } = "";
    public decimal? Area { get; set; }
    public Guid? AreaUnitId { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public bool Active { get; set; } = true;
}

internal sealed class AgriculturalProductionUnitRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public Guid FarmId { get; set; }
    public Guid? ParentId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string UnitClass { get; set; } = "";
    public string UnitType { get; set; } = "";
    public decimal? Area { get; set; }
    public Guid? AreaUnitId { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public string? GeoJson { get; set; }
    public bool Active { get; set; } = true;
}

internal sealed class AgriculturalCropRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? ScientificName { get; set; }
    public Guid ProductionUnitId { get; set; }
    public bool Active { get; set; } = true;
}

internal sealed class AgriculturalCropVarietyRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public Guid CropId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Notes { get; set; }
    public bool Active { get; set; } = true;
}

internal sealed class AgriculturalCycleUnitRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public Guid CycleId { get; set; }
    public Guid ProductionUnitId { get; set; }
}

internal sealed class AgriculturalCyclePlantingRow : IAgriculturalStructureRow
{
    public Guid Id { get; set; }
    public Guid OrganizationId { get; set; }
    public int Version { get; set; }
    public Guid CycleUnitId { get; set; }
    public Guid CropId { get; set; }
    public Guid? VarietyId { get; set; }
    public DateOnly? EstablishmentDate { get; set; }
    public string? EstablishmentMethod { get; set; }
    public decimal? AllocatedArea { get; set; }
    public Guid? AllocatedAreaUnitId { get; set; }
    public decimal? AllocatedFraction { get; set; }
    public decimal? PlantsPerSquareMeter { get; set; }
    public DateOnly? EstimatedHarvestDate { get; set; }
    public decimal? EstimatedYield { get; set; }
    public Guid? EstimatedYieldUnitId { get; set; }
}

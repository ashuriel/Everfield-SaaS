
namespace Everfield.Api.Infrastructure.Persistence.Entities;

/// <summary>
/// Directorio de tenants: estado, tipo, setup mínimo y ubicación lógica de datos (FR-002, FR-007, SAD §6).
/// </summary>
public partial class Organization
{
    public Guid Id { get; set; }

    public string Nombre { get; set; } = null!;

    public OrganizationType TipoOrganizacion { get; set; }

    public OrganizationState Estado { get; set; }

    public DateTime? FechaSuspension { get; set; }

    public DateTime? FechaCierre { get; set; }

    public OrganizationSetupState EstadoConfiguracion { get; set; }

    public DateTime? FechaConfiguracionCompletada { get; set; }

    public string CodigoPais { get; set; } = null!;

    public string ZonaHoraria { get; set; } = null!;

    public string MonedaPredeterminada { get; set; } = null!;

    public TenancyMode ModoTenancy { get; set; }

    /// <summary>
    /// Clave lógica resuelta por el Tenant Resolver contra el gestor de secretos. Nunca una cadena de conexión.
    /// </summary>
    public string UbicacionDatos { get; set; } = null!;

    public string? VersionEsquema { get; set; }

    public string? CodigoPlan { get; set; }

    public Guid CreadoPorUsuarioId { get; set; }

    public int VersionFila { get; set; }

    public DateTime FechaCreacion { get; set; }

    public DateTime FechaModificacion { get; set; }

    public virtual User CreadoPorUsuario { get; set; } = null!;

    public virtual ICollection<Membership> Memberships { get; set; } = new List<Membership>();
}

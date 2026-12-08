
namespace Everfield.Api.Infrastructure.Persistence.Entities;

/// <summary>
/// Identidad global del usuario, independiente de las organizaciones (FR-001, SEC-001).
/// </summary>
public partial class User
{
    public Guid Id { get; set; }

    public string NombreUsuario { get; set; } = null!;

    public string NombreUsuarioNormalizado { get; set; } = null!;

    public string? Correo { get; set; }

    public string? CorreoNormalizado { get; set; }

    public bool CorreoConfirmado { get; set; }

    public string? NumeroTelefono { get; set; }

    public bool TelefonoConfirmado { get; set; }

    public string NombreVisible { get; set; } = null!;

    public string? HashContrasena { get; set; }

    public string SelloSeguridad { get; set; } = null!;

    public bool MfaHabilitado { get; set; }

    public bool BloqueoHabilitado { get; set; }

    public DateTime? FinBloqueo { get; set; }

    public int ConteoIntentosFallidos { get; set; }

    public UserState Estado { get; set; }

    public DateTime? FechaDeshabilitacion { get; set; }

    public bool EsPersonalPlataforma { get; set; }

    public bool PuedeCrearOrganizaciones { get; set; }

    public DateTime? FechaUltimoAcceso { get; set; }

    public int VersionFila { get; set; }

    public DateTime FechaCreacion { get; set; }

    public DateTime FechaModificacion { get; set; }

    public virtual ICollection<MembershipAudit> MembershipAudit { get; set; } = new List<MembershipAudit>();

    public virtual ICollection<Membership> MembresiasOrganizacionDesactivadoPorUsuarios { get; set; } = new List<Membership>();

    public virtual ICollection<Membership> MembresiasOrganizacionInvitadoPorUsuarios { get; set; } = new List<Membership>();

    public virtual ICollection<Membership> MembresiasOrganizacionUsuarios { get; set; } = new List<Membership>();

    public virtual ICollection<Organization> Organizaciones { get; set; } = new List<Organization>();

    public virtual ICollection<UserSession> UserSessions { get; set; } = new List<UserSession>();
}

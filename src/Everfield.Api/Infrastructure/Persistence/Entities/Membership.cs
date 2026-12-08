
namespace Everfield.Api.Infrastructure.Persistence.Entities;

/// <summary>
/// Membresía usuario-organización con rol y estado; una por usuario y organización (FR-001, FR-003, FR-004).
/// </summary>
public partial class Membership
{
    public Guid Id { get; set; }

    public Guid OrganizacionId { get; set; }

    public Guid UsuarioId { get; set; }

    public Guid RolId { get; set; }

    public MembershipState Estado { get; set; } = MembershipState.Active;

    public Guid? InvitadoPorUsuarioId { get; set; }

    public DateTime? FechaActivacion { get; set; }

    public DateTime? FechaDesactivacion { get; set; }

    public Guid? DesactivadoPorUsuarioId { get; set; }

    public int VersionFila { get; set; }

    public DateTime FechaCreacion { get; set; }

    public DateTime FechaModificacion { get; set; }

    public virtual ICollection<MembershipAudit> MembershipAudit { get; set; } = new List<MembershipAudit>();

    public virtual User? DesactivadoPorUsuario { get; set; }

    public virtual User? InvitadoPorUsuario { get; set; }

    public virtual Organization Organizacion { get; set; } = null!;

    public virtual Role Rol { get; set; } = null!;

    public virtual User User { get; set; } = null!;
}


namespace Everfield.Api.Infrastructure.Persistence.Entities;

public partial class Role
{
    public Guid Id { get; set; }

    public string Codigo { get; set; } = null!;

    public string Nombre { get; set; } = null!;

    public string? Descripcion { get; set; }

    public bool EsAsignable { get; set; }

    public DateTime FechaCreacion { get; set; }

    public DateTime FechaModificacion { get; set; }

    public virtual ICollection<MembershipAudit> AuditoriaMembresiaRolAnteriors { get; set; } = new List<MembershipAudit>();

    public virtual ICollection<MembershipAudit> AuditoriaMembresiaRolNuevos { get; set; } = new List<MembershipAudit>();

    public virtual ICollection<Membership> Memberships { get; set; } = new List<Membership>();

    public virtual ICollection<RolePermission> RolePermissions { get; set; } = new List<RolePermission>();
}

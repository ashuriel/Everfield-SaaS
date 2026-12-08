
namespace Everfield.Api.Infrastructure.Persistence.Entities;

public partial class MembershipAudit
{
    public Guid Id { get; set; }

    public Guid OrganizacionId { get; set; }

    public Guid MembresiaId { get; set; }

    public Guid UsuarioActorId { get; set; }

    public MembershipAction Accion { get; set; }

    public Guid? RolAnteriorId { get; set; }

    public Guid? RolNuevoId { get; set; }

    public MembershipState? EstadoPrevio { get; set; }

    public MembershipState EstadoNuevo { get; set; }

    public string? Motivo { get; set; }

    public string? IdCorrelacion { get; set; }

    public DateTime FechaOcurrencia { get; set; }

    public virtual Membership Membership { get; set; } = null!;

    public virtual Role? RolAnterior { get; set; }

    public virtual Role? RolNuevo { get; set; }

    public virtual User UsuarioActor { get; set; } = null!;
}

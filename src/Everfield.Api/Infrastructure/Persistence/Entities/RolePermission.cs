
namespace Everfield.Api.Infrastructure.Persistence.Entities;

public partial class RolePermission
{
    public Guid RolId { get; set; }

    public Guid PermisoId { get; set; }

    public DateTime FechaCreacion { get; set; }

    public virtual Permission Permission { get; set; } = null!;

    public virtual Role Rol { get; set; } = null!;
}

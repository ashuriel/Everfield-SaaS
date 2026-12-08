
namespace Everfield.Api.Infrastructure.Persistence.Entities;

public partial class Permission
{
    public Guid Id { get; set; }

    public string Codigo { get; set; } = null!;

    public string Modulo { get; set; } = null!;

    public string? Descripcion { get; set; }

    public DateTime FechaCreacion { get; set; }

    public virtual ICollection<RolePermission> RolePermissions { get; set; } = new List<RolePermission>();
}

using System.Security.Claims;
using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Identity;

internal sealed class PostgresOrganizationAccess(EverfieldDbContext database)
{
    public IQueryable<Membership> ActiveMemberships(Guid actor) => database.Memberships.AsNoTracking()
        .Where(member => member.UsuarioId == actor && member.Estado == MembershipState.Active &&
            member.Organizacion.Estado == OrganizationState.Active);

    public async Task<OrganizationScope?> ResolveAsync(Guid actor, Guid organizationId, CancellationToken cancellationToken) =>
        await ActiveMemberships(actor).Where(member => member.OrganizacionId == organizationId)
            .Select(member => new OrganizationScope(member.OrganizacionId, member.Organizacion.Nombre,
                member.Rol.Codigo, member.Rol.RolePermissions.Select(permission => permission.Permission.Codigo).ToArray()))
            .SingleOrDefaultAsync(cancellationToken);

    public static Guid Actor(ClaimsPrincipal user) => Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
}

internal sealed record OrganizationScope(Guid Id, string Name, string Role, string[] Permissions)
{
    public bool Can(string permission) => Permissions.Contains(permission, StringComparer.Ordinal);
    public static string ApiRole(string role) => role == "miembro" ? "member" : role;
}

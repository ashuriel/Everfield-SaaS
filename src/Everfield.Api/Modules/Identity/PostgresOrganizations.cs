using System.Data;
using System.Security.Claims;
using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Infrastructure.Persistence.Entities;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Everfield.Api.Modules.Identity;

internal sealed class PostgresOrganizations(
    EverfieldDbContext database, PostgresOrganizationAccess access, IAntiforgery antiforgery, TimeProvider clock)
{
    private const string ManageMemberships = "organizacion.miembros.gestionar";

    public static void Map(IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/api/v1/organizations").RequireAuthorization();
        group.AddEndpointFilter((context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            return next(context);
        });
        group.MapGet("", (ClaimsPrincipal user, PostgresOrganizations service, CancellationToken ct) => service.ListAsync(user, ct))
            .WithName("listOrganizations").Produces<OrganizationResponse[]>().ProducesProblem(401);
        group.MapPost("", (HttpContext context, CreateOrganizationRequest request, PostgresOrganizations service) =>
                service.CreateAsync(context, request))
            .WithName("createOrganization").Produces<OrganizationResponse>(201).ProducesProblem(401)
            .ProducesProblem(403).ProducesProblem(409).ProducesValidationProblem();
        group.MapGet("/{organizationId}", (ClaimsPrincipal user, string organizationId,
                PostgresOrganizations service, CancellationToken ct) => service.GetAsync(user, organizationId, ct))
            .WithName("getOrganization").Produces<OrganizationResponse>().ProducesProblem(401).ProducesProblem(404);

        var members = group.MapGroup("/{organizationId}/memberships");
        members.MapGet("", (HttpContext context, string organizationId, PostgresOrganizations service) =>
                service.InScopeAsync(context, organizationId, write: false, async (scope, _, ct) =>
                    TypedResults.Ok(await ProjectMembers(service.Members(scope.Id)).ToArrayAsync(ct))))
            .WithName("listMemberships").Produces<MembershipResponse[]>().WithMembershipErrors();
        members.MapGet("/{membershipId}", (HttpContext context, string organizationId, string membershipId,
                PostgresOrganizations service) =>
                service.InScopeAsync(context, organizationId, write: false, async (scope, _, ct) =>
                    Guid.TryParse(membershipId, out var id) &&
                    await ProjectMembers(service.Members(scope.Id).Where(item => item.Id == id)).SingleOrDefaultAsync(ct) is { } member
                        ? TypedResults.Ok(member) : TypedResults.Problem(statusCode: 404)))
            .WithName("getMembership").Produces<MembershipResponse>().WithMembershipErrors();
        members.MapPost("", (HttpContext context, string organizationId, AddMembershipRequest request,
                PostgresOrganizations service) => service.InScopeAsync(context, organizationId, write: true,
                    (scope, actor, ct) => service.AddAsync(scope.Id, actor, request, ct)))
            .WithName("addMembership").Produces<MembershipResponse>(201).WithMembershipErrors()
            .ProducesValidationProblem().ProducesProblem(409);
        members.MapPut("/{membershipId}/role", (HttpContext context, string organizationId, string membershipId,
                ChangeRoleRequest request, PostgresOrganizations service) => service.InScopeAsync(context, organizationId,
                    write: true, (scope, actor, ct) => service.ChangeRoleAsync(scope.Id, actor, membershipId, request, ct)))
            .WithName("changeMembershipRole").Produces<MembershipResponse>().WithMembershipErrors()
            .ProducesValidationProblem().ProducesProblem(409);
        members.MapDelete("/{membershipId}", (HttpContext context, string organizationId, string membershipId,
                PostgresOrganizations service) => service.InScopeAsync(context, organizationId, write: true,
                    (scope, actor, ct) => service.DeactivateAsync(scope.Id, actor, membershipId, ct)))
            .WithName("deactivateMembership").Produces(204).WithMembershipErrors().ProducesProblem(400).ProducesProblem(409);
    }

    private async Task<IResult> ListAsync(ClaimsPrincipal user, CancellationToken ct)
    {
        var rows = await access.ActiveMemberships(PostgresOrganizationAccess.Actor(user))
            .OrderBy(member => member.Organizacion.Nombre).ThenBy(member => member.OrganizacionId)
            .Select(member => new OrganizationResponse(member.OrganizacionId, member.Organizacion.Nombre, member.Rol.Codigo))
            .ToArrayAsync(ct);
        return TypedResults.Ok(rows.Select(row => row with { Role = OrganizationScope.ApiRole(row.Role) }).ToArray());
    }

    private async Task<IResult> GetAsync(ClaimsPrincipal user, string organizationId, CancellationToken ct)
    {
        if (!Guid.TryParse(organizationId, out var id) ||
            await access.ResolveAsync(PostgresOrganizationAccess.Actor(user), id, ct) is not { } scope)
            return TypedResults.Problem(statusCode: 404);
        return TypedResults.Ok(new OrganizationResponse(scope.Id, scope.Name, OrganizationScope.ApiRole(scope.Role)));
    }

    private Task<IResult> CreateAsync(HttpContext context, CreateOrganizationRequest request) =>
        RunAsync(write: true, async ct =>
        {
            var actor = PostgresOrganizationAccess.Actor(context.User);
            if (!await database.Usuarios.AnyAsync(user => user.Id == actor && user.Estado == UserState.Active &&
                    user.PuedeCrearOrganizaciones, ct))
                return TypedResults.Problem(statusCode: 403);
            if (!await antiforgery.IsRequestValidAsync(context))
                return InvalidCsrf();
            var name = request.Name?.Trim();
            if (name is null || name.Length is < 1 or > 200 || name.Contains('\0'))
                return InvalidField("name", "Name must contain 1 to 200 characters.");

            var roleId = await database.Roles.Where(role => role.Codigo == "admin").Select(role => role.Id).SingleAsync(ct);
            var organization = new Organization { Id = Guid.CreateVersion7(), Nombre = name, CreadoPorUsuarioId = actor };
            database.Organizaciones.Add(organization);
            var member = CreateMembership(organization.Id, actor, roleId);
            database.Memberships.Add(member);
            Record(member, actor, MembershipAction.Created, null, null);
            await database.SaveChangesAsync(ct);
            return TypedResults.Created($"/api/v1/organizations/{organization.Id}",
                new OrganizationResponse(organization.Id, name, "admin"));
        }, context.RequestAborted);

    private Task<IResult> InScopeAsync(HttpContext context, string organizationId, bool write,
        Func<OrganizationScope, Guid, CancellationToken, Task<IResult>> operation)
    {
        if (!Guid.TryParse(organizationId, out var id))
            return Task.FromResult<IResult>(TypedResults.Problem(statusCode: 404));
        return RunAsync(write, async ct =>
        {
            var actor = PostgresOrganizationAccess.Actor(context.User);
            var scope = await access.ResolveAsync(actor, id, ct);
            if (scope is null)
                return TypedResults.Problem(statusCode: 404);
            if (!scope.Can(ManageMemberships))
                return TypedResults.Problem(statusCode: 403);
            if (write && !await antiforgery.IsRequestValidAsync(context))
                return InvalidCsrf();
            return await operation(scope, actor, ct);
        }, context.RequestAborted);
    }

    private async Task<IResult> RunAsync(bool write, Func<CancellationToken, Task<IResult>> operation, CancellationToken ct)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(
            write ? IsolationLevel.Serializable : IsolationLevel.RepeatableRead, ct);
        try
        {
            var result = await operation(ct);
            await transaction.CommitAsync(ct);
            return result;
        }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.SerializationFailure)
        {
            return ConcurrentChange();
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException ||
            error.InnerException is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } or
                PostgresException { SqlState: PostgresErrorCodes.UniqueViolation,
                    ConstraintName: "uq_membresias_organizacion__organizacion_id_usuario_id" })
        {
            return ConcurrentChange();
        }
    }

    private IQueryable<Membership> Members(Guid organizationId) => database.Memberships.AsNoTracking()
        .Where(member => member.OrganizacionId == organizationId).OrderBy(member => member.Id);

    private static IQueryable<MembershipResponse> ProjectMembers(IQueryable<Membership> members) =>
        members.Select(member => new MembershipResponse(member.Id, member.UsuarioId,
            member.Rol.Codigo == "miembro" ? "member" : member.Rol.Codigo, member.Estado == MembershipState.Active,
            member.User.NombreUsuario, member.User.NombreVisible));

    private async Task<IResult> AddAsync(Guid organizationId, Guid actor, AddMembershipRequest request, CancellationToken ct)
    {
        var role = await FindRoleAsync(request.Role, ct);
        if (role is null)
            return InvalidField("role", "Role must be admin, farm_manager or member.");
        if ((request.UserId == null) == (request.Username == null))
            return InvalidField("userId", "Indica userId o username, solo uno.");
        var username = request.Username?.Trim().Normalize().ToUpperInvariant();
        if (username is { Length: 0 or > 256 } || username?.Contains('\0') == true)
            return InvalidField("username", "Indica un nombre de usuario válido.");
        Guid.TryParse(request.UserId, out var requestedId);
        var user = await database.Usuarios.AsNoTracking().SingleOrDefaultAsync(u => u.Estado == UserState.Active &&
            (username == null ? u.Id == requestedId : u.NombreUsuarioNormalizado == username), ct);
        if (user == null) return InvalidField("userId", "An existing active user is required.");
        var userId = user.Id;

        var member = await database.Memberships.SingleOrDefaultAsync(
            item => item.OrganizacionId == organizationId && item.UsuarioId == userId, ct);
        if (member?.Estado == MembershipState.Active)
            return TypedResults.Problem(statusCode: 409, detail: "This user already has an active membership.");
        if (member is null)
        {
            member = CreateMembership(organizationId, userId, role.Id);
            database.Memberships.Add(member);
            Record(member, actor, MembershipAction.Created, null, null);
        }
        else
        {
            var previousRole = member.RolId;
            var previousState = member.Estado;
            member.Estado = MembershipState.Active;
            member.RolId = role.Id;
            member.FechaActivacion = clock.GetUtcNow().UtcDateTime;
            member.FechaDesactivacion = null;
            member.DesactivadoPorUsuarioId = null;
            Record(member, actor, previousState == MembershipState.Invited ? MembershipAction.Accepted : MembershipAction.Reactivated,
                previousState, previousRole);
        }
        await database.SaveChangesAsync(ct);
        return TypedResults.Created($"/api/v1/organizations/{organizationId}/memberships/{member.Id}", Project(member, role.Codigo, user));
    }

    private async Task<IResult> ChangeRoleAsync(Guid organizationId, Guid actor, string membershipId,
        ChangeRoleRequest request, CancellationToken ct)
    {
        var member = await FindMemberAsync(organizationId, membershipId, ct);
        if (member?.Estado != MembershipState.Active)
            return TypedResults.Problem(statusCode: 404);
        var role = await FindRoleAsync(request.Role, ct);
        if (role is null)
            return InvalidField("role", "Role must be admin, farm_manager or member.");
        if (member.RolId != role.Id)
        {
            var previousRole = member.RolId;
            member.RolId = role.Id;
            Record(member, actor, MembershipAction.RoleChanged, member.Estado, previousRole);
            await database.SaveChangesAsync(ct);
        }
        return TypedResults.Ok(Project(member, role.Codigo,
            await database.Usuarios.AsNoTracking().SingleAsync(u => u.Id == member.UsuarioId, ct)));
    }

    private async Task<IResult> DeactivateAsync(Guid organizationId, Guid actor, string membershipId, CancellationToken ct)
    {
        var member = await FindMemberAsync(organizationId, membershipId, ct);
        if (member is null)
            return TypedResults.Problem(statusCode: 404);
        if (member.Estado != MembershipState.Inactive)
        {
            var previousState = member.Estado;
            member.Estado = MembershipState.Inactive;
            member.FechaDesactivacion = clock.GetUtcNow().UtcDateTime;
            member.DesactivadoPorUsuarioId = actor;
            Record(member, actor, MembershipAction.Deactivated, previousState, member.RolId);
            await database.SaveChangesAsync(ct);
        }
        return TypedResults.NoContent();
    }

    private Task<Membership?> FindMemberAsync(Guid organizationId, string membershipId, CancellationToken ct) =>
        Guid.TryParse(membershipId, out var id)
            ? database.Memberships.SingleOrDefaultAsync(item => item.OrganizacionId == organizationId && item.Id == id, ct)
            : Task.FromResult<Membership?>(null);

    private Task<Role?> FindRoleAsync(string? role, CancellationToken ct)
    {
        var code = role switch { "admin" => "admin", "member" => "miembro", "farm_manager" => "farm_manager", _ => null };
        return code is null ? Task.FromResult<Role?>(null) :
            database.Roles.AsNoTracking().SingleOrDefaultAsync(item => item.Codigo == code && item.EsAsignable, ct);
    }

    private Membership CreateMembership(Guid organizationId, Guid userId, Guid roleId) => new()
    {
        Id = Guid.CreateVersion7(), OrganizacionId = organizationId, UsuarioId = userId, RolId = roleId,
        Estado = MembershipState.Active, FechaActivacion = clock.GetUtcNow().UtcDateTime
    };

    private void Record(Membership member, Guid actor, MembershipAction action, MembershipState? previous, Guid? previousRole) =>
        database.AuditoriaMembresias.Add(new MembershipAudit
        {
            Id = Guid.CreateVersion7(), OrganizacionId = member.OrganizacionId, MembresiaId = member.Id,
            UsuarioActorId = actor, Accion = action, EstadoPrevio = previous, EstadoNuevo = member.Estado,
            RolAnteriorId = previousRole, RolNuevoId = member.RolId, FechaOcurrencia = clock.GetUtcNow().UtcDateTime
        });

    private static MembershipResponse Project(Membership member, string role, User user) =>
        new(member.Id, member.UsuarioId, OrganizationScope.ApiRole(role), member.Estado == MembershipState.Active,
            user.NombreUsuario, user.NombreVisible);

    private static IResult ConcurrentChange() => TypedResults.Problem(statusCode: 409, detail: "Concurrent change. Retry the request.");
    private static IResult InvalidCsrf() => TypedResults.Problem(statusCode: 400, type: ProblemTypes.Csrf, detail: "A valid CSRF token is required.");
    private static IResult InvalidField(string name, string message) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]> { [name] = [message] });

    private sealed record OrganizationResponse(Guid Id, string Name, string Role);
    private sealed record MembershipResponse(Guid Id, Guid UserId, string Role, bool Active, string Username, string DisplayName);
    private sealed record CreateOrganizationRequest(string? Name);
    private sealed record AddMembershipRequest(string Role, string? UserId = null, string? Username = null);
    private sealed record ChangeRoleRequest(string? Role);
}

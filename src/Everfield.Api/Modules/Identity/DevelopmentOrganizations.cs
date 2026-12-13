using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;

namespace Everfield.Api.Modules.Identity;

internal sealed class DevelopmentOrganizations
{
    private readonly object gate = new();
    private readonly Organization[] organizations =
    [
        new("org-1", "Finca Los Pinos", true, new(StringComparer.Ordinal)
        {
            ["membership-1"] = new("membership-1", DevelopmentIntegration.ProducerId, "admin", true)
        }),
        new("org-2", "Cooperativa del Valle", true, new(StringComparer.Ordinal)
        {
            ["membership-2"] = new("membership-2", DevelopmentIntegration.ProducerId, "member", true),
            ["membership-3"] = new("membership-3", DevelopmentIntegration.AdministratorId, "admin", true)
        }),
        new("org-inactive", "Organización de prueba inactiva", false, new(StringComparer.Ordinal)
        {
            ["membership-inactive-org"] = new("membership-inactive-org", DevelopmentIntegration.ProducerId, "admin", true)
        })
    ];
    private readonly List<MembershipAudit> audit = [];
    internal event Action<string, string>? MembershipChanged;

    public static void Map(IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/api/v1/organizations").RequireAuthorization();
        group.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            return await next(context);
        });
        group.MapGet("", (ClaimsPrincipal user, DevelopmentOrganizations store) => store.List(UserId(user)))
            .WithName("listOrganizations").Produces<OrganizationResponse[]>()
            .ProducesProblem(StatusCodes.Status401Unauthorized);
        var scoped = group.MapGroup("/{organizationId}");
        scoped.MapGet("", (ClaimsPrincipal user, string organizationId, DevelopmentOrganizations store) =>
                store.InScope(UserId(user), organizationId, (org, membership) => TypedResults.Ok(Project(org, membership))))
            .WithName("getOrganization").Produces<OrganizationResponse>()
            .ProducesProblem(StatusCodes.Status401Unauthorized).ProducesProblem(StatusCodes.Status404NotFound);

        var members = scoped.MapGroup("/memberships");
        members.MapGet("", (ClaimsPrincipal user, string organizationId, DevelopmentOrganizations store) =>
                store.Manage(UserId(user), organizationId, org => TypedResults.Ok(org.Memberships.Values.ToArray())))
            .WithName("listMemberships").Produces<Membership[]>().WithMembershipErrors();
        members.MapGet("/{membershipId}", (ClaimsPrincipal user, string organizationId, string membershipId,
                DevelopmentOrganizations store) => store.Manage(UserId(user), organizationId,
                org => org.Memberships.TryGetValue(membershipId, out var member)
                    ? TypedResults.Ok(member) : TypedResults.Problem(statusCode: 404)))
            .WithName("getMembership").Produces<Membership>().WithMembershipErrors();
        members.MapPost("", AddAsync).WithName("addMembership")
            .Produces<Membership>(StatusCodes.Status201Created).WithMembershipErrors()
            .ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict);
        members.MapPut("/{membershipId}/role", ChangeRoleAsync).WithName("changeMembershipRole")
            .Produces<Membership>().WithMembershipErrors().ProducesValidationProblem();
        members.MapDelete("/{membershipId}", DeactivateAsync).WithName("deactivateMembership")
            .Produces(StatusCodes.Status204NoContent).WithMembershipErrors()
            .ProducesProblem(StatusCodes.Status400BadRequest);
    }

    private IResult List(string userId)
    {
        lock (gate)
        {
            return TypedResults.Ok(organizations
                .Where(org => org.Active)
                .Select(org => (Organization: org, Membership: org.ActiveMembership(userId)))
                .Where(item => item.Membership is not null)
                .Select(item => Project(item.Organization, item.Membership!))
                .ToArray());
        }
    }

    // Resolve current permissions and execute the operation under the same lock.
    internal IResult InScope(string userId, string organizationId, Func<Organization, Membership, IResult> operation)
    {
        lock (gate)
        {
            var organization = organizations.FirstOrDefault(org => org.Id == organizationId && org.Active);
            var membership = organization?.ActiveMembership(userId);
            return organization is null || membership is null
                ? TypedResults.Problem(statusCode: 404)
                : operation(organization, membership);
        }
    }

    private IResult Manage(string actor, string organizationId, Func<Organization, IResult> operation) =>
        InScope(actor, organizationId, (org, membership) =>
            membership.Role == "admin" ? operation(org) : TypedResults.Problem(statusCode: 403));

    private static async Task<IResult> AddAsync(HttpContext context, IAntiforgery antiforgery,
        string organizationId, AddMembershipRequest request, DevelopmentOrganizations store)
    {
        var actor = UserId(context.User);
        var csrfValid = await antiforgery.IsRequestValidAsync(context);
        return store.Manage(actor, organizationId, org =>
        {
            if (!csrfValid)
                return InvalidCsrf();
            if (!ValidRole(request.Role))
                return InvalidField("role", "Role must be admin, farm_manager or member.");
            if ((request.UserId == null) == (request.Username == null))
                return InvalidField("userId", "Indica userId o username, solo uno.");
            var userId = request.UserId ?? DevelopmentIntegration.FindAccount(request.Username);
            if (string.IsNullOrWhiteSpace(userId) || !DevelopmentIntegration.AccountExists(userId))
                return InvalidField("userId", "An existing user is required.");

            var existing = org.Memberships.Values.FirstOrDefault(member => member.UserId == userId);
            if (existing?.Active == true)
                return TypedResults.Problem(statusCode: 409, detail: "This user already has an active membership.");

            var member = new Membership(existing?.Id ?? Guid.NewGuid().ToString("N"), userId, request.Role, true);
            store.Save(org, member, actor, "add");
            return TypedResults.Created($"/api/v1/organizations/{org.Id}/memberships/{member.Id}", member);
        });
    }

    private static async Task<IResult> ChangeRoleAsync(HttpContext context, IAntiforgery antiforgery,
        string organizationId, string membershipId, ChangeRoleRequest request, DevelopmentOrganizations store)
    {
        var actor = UserId(context.User);
        var csrfValid = await antiforgery.IsRequestValidAsync(context);
        return store.Manage(actor, organizationId, org =>
        {
            if (!org.Memberships.TryGetValue(membershipId, out var member) || !member.Active)
                return TypedResults.Problem(statusCode: 404);
            if (!csrfValid)
                return InvalidCsrf();
            if (!ValidRole(request.Role))
                return InvalidField("role", "Role must be admin, farm_manager or member.");
            if (member.Role == request.Role)
                return TypedResults.Ok(member);

            var updated = member with { Role = request.Role };
            store.Save(org, updated, actor, "changeRole");
            return TypedResults.Ok(updated);
        });
    }

    private static async Task<IResult> DeactivateAsync(HttpContext context, IAntiforgery antiforgery,
        string organizationId, string membershipId, DevelopmentOrganizations store)
    {
        var actor = UserId(context.User);
        var csrfValid = await antiforgery.IsRequestValidAsync(context);
        return store.Manage(actor, organizationId, org =>
        {
            if (!org.Memberships.TryGetValue(membershipId, out var member))
                return TypedResults.Problem(statusCode: 404);
            if (!csrfValid)
                return InvalidCsrf();
            if (member.Active)
                store.Save(org, member with { Active = false }, actor, "deactivate");
            return TypedResults.NoContent();
        });
    }

    private void Save(Organization org, Membership membership, string actor, string action)
    {
        org.Memberships[membership.Id] = membership;
        MembershipChanged?.Invoke(org.Id, membership.Id);
        audit.Add(new(org.Id, membership.Id, actor, action, DateTimeOffset.UtcNow));
    }

    internal MembershipAudit[] AuditSnapshot()
    {
        lock (gate)
            return audit.ToArray();
    }

    private static string UserId(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static OrganizationResponse Project(Organization org, Membership membership) =>
        new(org.Id, org.Name, membership.Role);
    private static bool ValidRole(string role) => role is "admin" or "member" or "farm_manager";
    private static IResult InvalidCsrf() => TypedResults.Problem(statusCode: 400, type: ProblemTypes.Csrf, detail: "A valid CSRF token is required.");
    private static IResult InvalidField(string name, string message) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]> { [name] = [message] });

    internal sealed record Organization(string Id, string Name, bool Active, Dictionary<string, Membership> Memberships)
    {
        public Membership? ActiveMembership(string userId) =>
            Memberships.Values.FirstOrDefault(member => member.Active && member.UserId == userId);
    }

    private sealed record OrganizationResponse(string Id, string Name, string Role);
    internal sealed record Membership(string Id, string UserId, string Role, bool Active)
    {
        public string Username => DevelopmentIntegration.Profiles[UserId].Username;
        public string DisplayName => DevelopmentIntegration.Profiles[UserId].DisplayName;
    }
    private sealed record AddMembershipRequest(string Role, string? UserId = null, string? Username = null);
    private sealed record ChangeRoleRequest(string Role);
    internal sealed record MembershipAudit(string OrganizationId, string MembershipId, string Actor, string Action, DateTimeOffset At);
}

internal static class MembershipOpenApi
{
    internal static RouteHandlerBuilder WithMembershipErrors(this RouteHandlerBuilder route) =>
        route.ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);
}

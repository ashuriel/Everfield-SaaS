using Everfield.Api.Modules.Identity;

namespace Everfield.Api.Modules.Agriculture;

// The demo uses the existing membership lock for both authorization and the complete operation.
// Never register this store in the PostgreSQL profile.
internal sealed class DevelopmentAgriculture : IAgriculturalSession
{
    private readonly DevelopmentOrganizations organizations;
    private readonly TimeProvider clock;
    private readonly Dictionary<string, AgriculturalData> tenants = [];

    public DevelopmentAgriculture(DevelopmentOrganizations organizations, TimeProvider clock)
    {
        this.organizations = organizations;
        this.clock = clock;
        organizations.MembershipChanged += (organizationId, membershipId) =>
        {
            if (tenants.TryGetValue(organizationId, out var data) &&
                data.Grants.TryGetValue(membershipId, out var previous))
                data.Grants[membershipId] = new(previous.Version + 1, []);
        };
    }

    public Task<IResult> ExecuteAsync(string actor, string organizationId, Func<AgriculturalOperations, IResult> action,
        CancellationToken cancellationToken) =>
        Task.FromResult(organizations.InScope(actor, organizationId, (organization, member) =>
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (member.Role is not ("admin" or "farm_manager"))
                return TypedResults.Problem(statusCode: 403);
            if (!tenants.TryGetValue(organizationId, out var data))
                tenants[organizationId] = data = CreateTenant();
            foreach (var membership in organization.Memberships.Values)
                data.Names[membership.UserId] = membership.DisplayName;
            var access = new AgriculturalAccess(actor, member.Role == "admin",
                data.Grants.GetValueOrDefault(member.Id)?.Farms ?? [],
                userId => organization.ActiveMembership(userId) is not null,
                id => organization.Memberships.GetValueOrDefault(id) is { Active: true, Role: "farm_manager" });
            return action(new AgriculturalOperations(data, access, clock));
        }));

    private static AgriculturalData CreateTenant()
    {
        var measures = StandardMeasures();
        Guid Measure(string code) => measures.Single(m => m.Code == code).Id;
        var data = new AgriculturalData(measures);
        void AddSupply(string sku, string name, string unit, decimal amount)
        {
            var id = Guid.CreateVersion7();
            data.Transactions.Items.Add(id, new(id, 1, new(sku, name, "insumo", "demo", Measure(unit))));
            data.InitialStock.Add((id, amount));
        }
        AddSupply("demo_abono", "Abono de prueba", "kg", 100m);
        AddSupply("demo_agua", "Agua de prueba", "l", 500m);
        AddSupply("demo_bandeja", "Bandeja de prueba", "unidad", 20m);
        return data;
    }

    // KAN-23. Each organization owns its own copies, including the Dominican units.
    private static Measurement[] StandardMeasures() =>
    [
        new(Guid.CreateVersion7(), "m2", "Metro cuadrado", "area", 1, 1),
        new(Guid.CreateVersion7(), "ha", "Hectárea", "area", 10000, 1),
        new(Guid.CreateVersion7(), "tarea_do", "Tarea dominicana", "area", 62886, 100),
        new(Guid.CreateVersion7(), "kg", "Kilogramo", "masa", 1, 1),
        new(Guid.CreateVersion7(), "lb", "Libra", "masa", 45359237, 100000000),
        new(Guid.CreateVersion7(), "quintal_do", "Quintal dominicano", "masa", 45359237, 1000000),
        new(Guid.CreateVersion7(), "l", "Litro", "volumen", 1, 1),
        new(Guid.CreateVersion7(), "unidad", "Unidad", "conteo", 1, 1),
        new(Guid.CreateVersion7(), "saco", "Saco", "conteo", null, null)
    ];
}

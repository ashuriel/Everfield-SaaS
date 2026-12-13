using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Everfield.Api.Infrastructure;
using Everfield.Api.Modules.Agriculture;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using static Everfield.Api.Tests.SessionClient;
using static System.Net.HttpStatusCode;

namespace Everfield.Api.Tests;

public sealed partial class AgricultureTests : IAsyncLifetime
{
    private WebApplication app = null!;
    private HttpClient client = null!;
    private string admin = null!;
    private string producer = null!;
    private Guid kg;
    private Guid hectare;

    public async Task InitializeAsync()
    {
        app = await StartIntegrationAsync("Development", TestPassword, reportClock);
        client = app.GetTestClient();
        client.BaseAddress = new Uri("https://localhost");
        admin = await LoginAsync(client, "administrador.demo");
        producer = await LoginAsync(client, "productor.demo");
        var measures = await Get<Measurement[]>("/measurement-units");
        kg = measures.Single(m => m.Code == "kg").Id;
        hectare = measures.Single(m => m.Code == "ha").Id;
    }

    public async Task DisposeAsync()
    {
        client.Dispose();
        await app.DisposeAsync();
    }

    private async Task<T> Get<T>(string path, string? cookie = null)
    {
        using var response = await GetOrganizationsAsync(client, "/org-2" + path, cookie ?? admin);
        Assert.Equal(OK, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private async Task<T> Create<T>(string path, object body, string? cookie = null)
    {
        using var response = await SendOrganizationAsync(client, HttpMethod.Post, "/org-2" + path, cookie ?? admin, body);
        Assert.Equal(Created, response.StatusCode);
        Assert.StartsWith("/api/v1/organizations/org-2" + path + "/", response.Headers.Location?.OriginalString);
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private async Task Check(HttpStatusCode expected, string path, object? body = null,
        string? cookie = null, HttpMethod? method = null, bool csrf = true)
    {
        using var response = method is null && body is null
            ? await GetOrganizationsAsync(client, "/org-2" + path, cookie ?? admin)
            : await SendOrganizationAsync(client, method ?? HttpMethod.Post, "/org-2" + path, cookie ?? admin, body, csrf);
        Assert.Equal(expected, response.StatusCode);
        if (!response.IsSuccessStatusCode)
        {
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
            var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal((int)expected, problem.GetProperty("status").GetInt32());
            Assert.True(problem.TryGetProperty("traceId", out _));
        }
    }

    private Task<Resource<Farm>> FarmAsync(string name = "La Vega") =>
        Create<Resource<Farm>>("/farms", new Farm(name, "Jarabacoa", "user-3"));
    private static string Units(Guid farm) => $"/farms/{farm}/production-units";
    private Task<Resource<ProductionUnit>> UnitAsync(Guid farm, string code = "lote", Guid? parent = null) =>
        Create<Resource<ProductionUnit>>(Units(farm), new ProductionUnit(code, code, "fisica", "parcela", parent));
    private Task<Resource<Crop>> CropAsync(string code = "cafe") =>
        Create<Resource<Crop>>("/crops", new Crop(code, code, kg));
    private static Planting Planted(Guid crop) =>
        new(crop, EstablishmentDate: new(2026, 5, 1), Method: "trasplante", EstimatedHarvestDate: new(2026, 8, 1));
    private static string Transitions(Guid id) => $"/cycles/{id}/transitions";
    private const string Scopes = "/memberships/membership-2/farm-scopes";

    [Fact]
    public async Task PublishedContractMatchesHostAndRequiresSessionAndCsrf()
    {
        var host = (await client.GetFromJsonAsync<JsonObject>("/openapi/v1.json"))!;
        var published = JsonNode.Parse(await File.ReadAllTextAsync(
            Path.Combine(AppContext.BaseDirectory, "agriculture.v1.json")))!;
        Assert.DoesNotContain(published["components"]!["schemas"]!["HarvestLot"]!["required"]!.AsArray(),
            property => property!.GetValue<string>() == "code");
        var paths = published["paths"]!.AsObject();
        var agricultural = host["paths"]!.AsObject().Where(p => p.Value!.AsObject().Any(op =>
            op.Value!["tags"]?[0]?.GetValue<string>() == "Agriculture")).ToArray();
        Assert.Equal(agricultural.Length, paths.Count);
        foreach (var (path, item) in agricultural)
        {
            Assert.True(JsonNode.DeepEquals(item, paths[path]), path);
            foreach (var (method, op) in item!.AsObject())
            {
                var security = op!["security"]![0]!.AsObject();
                Assert.True(security.ContainsKey("sessionCookie"));
                Assert.Equal(method != "get", security.ContainsKey("csrfCookie"));
                var parameters = op["parameters"]!.AsArray();
                Assert.Contains(parameters, p => p!["name"]!.GetValue<string>() == "organizationId" &&
                    p["in"]!.GetValue<string>() == "path" && p["required"]!.GetValue<bool>());
                if (method != "get")
                    Assert.Contains(parameters, p => p!["name"]!.GetValue<string>() == "X-CSRF-Token" &&
                        p["required"]!.GetValue<bool>());
            }
        }
        foreach (var (name, schema) in published["components"]!["schemas"]!.AsObject())
            Assert.True(JsonNode.DeepEquals(schema, host["components"]!["schemas"]![name]), name);
        Assert.True(JsonNode.DeepEquals(published["components"]!["securitySchemes"], host["components"]!["securitySchemes"]));
    }

    [Fact]
    public async Task PostgresProfileDoesNotFallBackToTemporaryAgriculturalData()
    {
        var builder = ApiHost.CreateBuilder(["--PostgresIdentity:Enabled=true",
            "--ConnectionStrings:Everfield=Host=localhost;Database=unused", "--DevelopmentIntegration:Password=" + TestPassword],
            "Development");
        builder.WebHost.UseTestServer();
        await using var postgres = builder.Build();
        ApiHost.Configure(postgres);
        await postgres.StartAsync();
        Assert.Null(postgres.Services.GetService(typeof(IAgriculturalSession)));
        using var browser = postgres.GetTestClient();
        var paths = (await browser.GetFromJsonAsync<JsonObject>("/openapi/v1.json"))!["paths"]!.AsObject();
        var actual = paths.SelectMany(path => path.Value!.AsObject())
            .Where(operation => operation.Value!["tags"]?[0]?.GetValue<string>() == "Agriculture")
            .Select(operation => operation.Value!["operationId"]!.GetValue<string>())
            .Order(StringComparer.Ordinal);
        var published = JsonNode.Parse(await File.ReadAllTextAsync(
            Path.Combine(AppContext.BaseDirectory, "agriculture.v1.json")))!["paths"]!.AsObject();
        string[] demoOnly = ["listActivityEvidence", "attachActivityEvidence", "downloadActivityEvidence",
            "listIncidents", "createIncident", "getIncident", "listIncidentEvidence", "attachIncidentEvidence",
            "downloadIncidentEvidence", "updateFarm", "updateProductionUnit", "updateCrop", "listVarieties",
            "createVariety", "getVariety", "updateVariety", "updateCycle"];
        var expected = published.SelectMany(path => path.Value!.AsObject())
            .Select(op => op.Value!["operationId"]!.GetValue<string>()).Except(demoOnly).Order(StringComparer.Ordinal);
        Assert.Equal(expected, actual);
    }

    [Fact]
    public async Task SetupResumesFromSavedStepsAndRejectsInvalidInputs()
    {
        Assert.Equal(new[] { "farm", "productionUnit", "crop" }, (await Get<SetupProgress>("/setup")).MissingSteps);
        var request = new Farm("La Vega", "Jarabacoa", "user-3");
        await Check(BadRequest, "/farms", request, csrf: false);
        await Check(BadRequest, "/farms", request with { ResponsibleUserId = "user-2" });
        await Check(BadRequest, "/farms", request with { Locality = " " });
        await Check(BadRequest, "/farms", request with { Area = new(1, kg) });
        await Check(BadRequest, "/farms", new { request.Name, request.Locality, request.ResponsibleUserId,
            gps = new { latitude = 18.5 } });
        await Check(BadRequest, "/farms", request with { Gps = new(91, 0) });
        Assert.Empty(await Get<Resource<Farm>[]>("/farms"));
        var farm = await FarmAsync();
        var unit = await UnitAsync(farm.Id);
        Assert.Equal(farm, await Get<Resource<Farm>>($"/farms/{farm.Id}"));
        var secondSession = await LoginAsync(client, "administrador.demo");
        Assert.Equal(new[] { "crop" }, (await Get<SetupProgress>("/setup", secondSession)).MissingSteps);
        await CropAsync();
        Assert.True((await Get<SetupProgress>("/setup")).CanRegisterActivities);
        var path = $"{Units(farm.Id)}/{unit.Id}";
        var deactivate = new Replace<ProductionUnit>(1, unit.Data with { Active = false });
        await Check(OK, path, deactivate, method: HttpMethod.Put);
        await Check(Conflict, path, deactivate, method: HttpMethod.Put);
        Assert.False((await Get<SetupProgress>("/setup")).CanRegisterActivities);
        Assert.Equal(2, (await Get<Resource<ProductionUnit>>(path)).Version);
    }

    [Fact]
    public async Task CatalogEditsKeepStableIdentifiersAndCannotMoveVarietiesBetweenCrops()
    {
        var farm = await FarmAsync();
        var farmUpdate = farm.Data with { Gps = new(18.5m, -69.9m), Area = new(2, hectare) };
        await Check(OK, $"/farms/{farm.Id}", new Replace<Farm>(1, farmUpdate), method: HttpMethod.Put);
        Assert.Equal(new Resource<Farm>(farm.Id, 2, farmUpdate), await Get<Resource<Farm>>($"/farms/{farm.Id}"));
        var first = await CropAsync();
        var second = await CropAsync("cacao");
        var firstPath = $"/crops/{first.Id}";
        var rename = new Replace<Crop>(1, first.Data with { Name = "Café" });
        await Check(OK, firstPath, rename, method: HttpMethod.Put);
        await Check(Conflict, firstPath, rename, method: HttpMethod.Put);
        Assert.Equal("Café", (await Get<Resource<Crop>>(firstPath)).Data.Name);
        var list = firstPath + "/varieties";
        var variety = await Create<Resource<Variety>>(list, new Variety("a", "A"));
        var edit = new Replace<Variety>(1, variety.Data with { Name = "B" });
        await Check(NotFound, $"/crops/{second.Id}/varieties/{variety.Id}", edit, method: HttpMethod.Put);
        await Check(OK, $"{list}/{variety.Id}", edit, method: HttpMethod.Put);
        Assert.Equal(new Resource<Variety>(variety.Id, 2, edit.Data), Assert.Single(await Get<Resource<Variety>[]>(list)));
        Assert.Equal(edit.Data, (await Get<Resource<Variety>>($"{list}/{variety.Id}")).Data);
    }

    [Fact]
    public async Task ReactivatingManagerDoesNotRestoreOldGrantsAndAdminChangesRequireCsrf()
    {
        var farm = await FarmAsync();
        await Check(OK, "/memberships/membership-2/role", new { role = "farm_manager" }, method: HttpMethod.Put);
        var assignment = new FarmScopes(0, [new(farm.Id, true)]);
        await Check(BadRequest, Scopes, assignment, method: HttpMethod.Put, csrf: false);
        Assert.Empty((await Get<FarmScopes>(Scopes)).Farms);
        await Check(OK, Scopes, assignment, method: HttpMethod.Put);
        await Check(Forbidden, $"/farms/{farm.Id}", new Replace<Farm>(1, farm.Data), producer, HttpMethod.Put);
        await Check(Created, Units(farm.Id), new ProductionUnit("a", "A", "logica", "vivero"), producer);
        await Check(NoContent, "/memberships/membership-2", method: HttpMethod.Delete);
        await Check(NotFound, Units(farm.Id), cookie: producer);
        await Check(Created, "/memberships", new { userId = "user-1", role = "farm_manager" });
        await Check(NotFound, Units(farm.Id), cookie: producer);
        Assert.Empty((await Get<FarmScopes>(Scopes)).Farms);
        await Check(Conflict, Scopes, assignment, method: HttpMethod.Put);
    }

    [Fact]
    public async Task HierarchyChecksFarmAndAllAncestorsWithoutPartialChanges()
    {
        var farm = await FarmAsync();
        var other = await FarmAsync("Azua");
        var a = await UnitAsync(farm.Id);
        var b = await UnitAsync(farm.Id, "b", a.Id);
        var c = await UnitAsync(farm.Id, "c", b.Id);
        await Check(NotFound, Units(other.Id), b.Data);
        await Check(NotFound, $"{Units(other.Id)}/{a.Id}");
        foreach (var parent in new[] { a.Id, c.Id })
            await Check(BadRequest, $"{Units(farm.Id)}/{a.Id}",
                new Replace<ProductionUnit>(1, a.Data with { ParentId = parent }), method: HttpMethod.Put);
        await Check(Conflict, Units(farm.Id), a.Data);
        Assert.Equal(a, await Get<Resource<ProductionUnit>>($"{Units(farm.Id)}/{a.Id}"));
        Assert.Equal(3, (await Get<Resource<ProductionUnit>[]>(Units(farm.Id))).Length);
    }

    [Fact]
    public async Task TenantIsolationIncludesMeasureIdsAndRevokedMemberships()
    {
        using var anonymous = await client.GetAsync("/api/v1/organizations/org-2/farms");
        Assert.Equal(Unauthorized, anonymous.StatusCode);
        await Check(Forbidden, "/farms", cookie: producer);
        var farm = await FarmAsync();
        var crop = await CropAsync();
        using var foreign = await GetOrganizationsAsync(client, $"/org-1/farms/{farm.Id}", producer);
        Assert.Equal(NotFound, foreign.StatusCode);
        using var measure = await SendOrganizationAsync(client, HttpMethod.Post, "/org-1/crops", producer, crop.Data);
        Assert.Equal(NotFound, measure.StatusCode);
        using var own = await SendOrganizationAsync(client, HttpMethod.Post, "/org-1/farms", producer,
            new Farm("Otra", "Azua", "user-1"));
        var other = await own.Content.ReadFromJsonAsync<Resource<Farm>>();
        await Check(NotFound, Units(other!.Id));
        await Check(NotFound, $"/farms/{other.Id}", new Replace<Farm>(1, farm.Data), method: HttpMethod.Put);
        await Check(NoContent, "/memberships/membership-2", method: HttpMethod.Delete);
        await Check(NotFound, "/farms", cookie: producer);
        Assert.Single(await Get<Resource<Farm>[]>("/farms"));
    }

    [Theory]
    [InlineData("hidroponia")]
    [InlineData("vivero")]
    [InlineData("invernadero")]
    public async Task IncompleteDraftValidatesOnlyApplicableDataOnActivation(string type)
    {
        var farm = await FarmAsync();
        var unit = await Create<Resource<ProductionUnit>>(Units(farm.Id), new ProductionUnit("a", "A", "logica", type));
        var crop = await CropAsync();
        var plan = new CyclePlan("a", "A", [new(unit.Id, [])]);
        var draft = await Create<CycleResponse>("/cycles", plan);
        var path = Transitions(draft.Id);
        await Check(Conflict, path, new Transition(1, "activo"));
        await Check(OK, path, new Transition(1, "planificado"));
        var version = 2;
        await Check(BadRequest, path, new Transition(version, "activo"));
        var healthy = Planted(crop.Id);
        foreach (var planting in new[] { healthy with { Method = null }, healthy with { EstablishmentDate = null },
            healthy with { EstimatedHarvestDate = null }, healthy })
        {
            var edit = plan with { Units = [new(unit.Id, [planting])] };
            await Check(OK, $"/cycles/{draft.Id}", new Replace<CyclePlan>(version++, edit), method: HttpMethod.Put);
            await Check(planting == healthy ? OK : BadRequest, path, new Transition(version, "activo"));
        }
        await Check(Conflict, path, new Transition(version, "activo"));
        await Check(Conflict, path, new Transition(version + 1, "cerrado"));
        await Check(Conflict, $"/cycles/{draft.Id}", new Replace<CyclePlan>(version + 1, plan), method: HttpMethod.Put);
        Assert.Equal(3, (await Get<CycleEvent[]>($"/cycles/{draft.Id}/events")).Length);
    }

    [Fact]
    public async Task IntercroppingAllowsOverlapsAndChecksEachAllocationAndVariety()
    {
        var farm = await FarmAsync();
        var m2 = (await Get<Measurement[]>("/measurement-units")).Single(m => m.Code == "m2");
        var unit = await Create<Resource<ProductionUnit>>(Units(farm.Id),
            new ProductionUnit("a", "A", "fisica", "parcela", Area: new(1, hectare)));
        var crop = await CropAsync();
        var count = (await Get<Measurement[]>("/measurement-units")).Single(m => m.Code == "unidad");
        var other = await Create<Resource<Crop>>("/crops", new Crop("platano", "Plátano", count.Id));
        var variety = await Create<Resource<Variety>>($"/crops/{crop.Id}/varieties", new Variety("a", "A"));
        var first = Planted(crop.Id) with { VarietyId = variety.Id, Fraction = .75m, Area = new(7500, m2.Id) };
        var second = Planted(other.Id) with { Fraction = .75m };
        CyclePlan Plan(Planting p) => new("policultivo", "Policultivo", [new(unit.Id, [first, p])]);
        await Check(BadRequest, "/cycles", Plan(second with { VarietyId = variety.Id }));
        await Check(BadRequest, "/cycles", Plan(second with { EstimatedYield = new(1, kg) }));
        await Check(BadRequest, "/cycles", Plan(second with { Area = new(1, hectare) }));
        await Check(BadRequest, "/cycles", Plan(second with { Fraction = 1.1m }));
        await Check(BadRequest, "/cycles", Plan(first));
        Assert.Empty(await Get<CycleResponse[]>("/cycles"));
        foreach (var code in new[] { "primero", "segundo" })
        {
            var cycle = await Create<CycleResponse>("/cycles", Plan(second) with { Code = code });
            await Check(OK, Transitions(cycle.Id), new Transition(1, "planificado"));
            await Check(OK, Transitions(cycle.Id), new Transition(2, "activo"));
        }
        Assert.Equal(2, (await Get<CycleResponse[]>($"/cycles?farmId={farm.Id}&state=activo")).Length);
        Assert.Single(await Get<Resource<Crop>[]>("/crops?search=CAF"));
    }

    [Fact]
    public async Task DelegationRequiresEveryFarmAndIsRevokedWithinTheSameSession()
    {
        var a = await FarmAsync();
        var b = await FarmAsync("Baní");
        var u = await UnitAsync(a.Id);
        var v = await UnitAsync(b.Id);
        var crop = await CropAsync();
        var planting = Planted(crop.Id) with { EstimatedHarvestDate = null };
        var plan = new CyclePlan("dos", "Dos fincas", [new(u.Id, [planting]), new(v.Id, [planting])], false);
        var cycle = await Create<CycleResponse>("/cycles", plan);
        var path = $"/cycles/{cycle.Id}";
        var transitions = Transitions(cycle.Id);
        await Check(OK, transitions, new Transition(1, "planificado"));
        await Check(OK, transitions, new Transition(2, "activo"));
        await Check(OK, transitions, new Transition(3, "cerrado"));
        const string role = "/memberships/membership-2/role";
        await Check(OK, role, new { role = "farm_manager" }, method: HttpMethod.Put);
        await Check(Forbidden, Scopes, new FarmScopes(0, [new(a.Id, true)]), producer, HttpMethod.Put);
        await Check(OK, Scopes, new FarmScopes(0, [new(a.Id, true)]), method: HttpMethod.Put);
        await Check(Conflict, Scopes, new FarmScopes(0, []), method: HttpMethod.Put);
        await Check(NotFound, Scopes, new FarmScopes(1, [new(Guid.NewGuid())]), method: HttpMethod.Put);
        Assert.Single(await Get<Resource<Farm>[]>("/farms", producer));
        await Check(NotFound, $"/farms/{b.Id}", cookie: producer);
        await Check(NotFound, Units(b.Id), v.Data, producer);
        await Check(NotFound, "/cycles", plan with { Code = "nuevo" }, producer);
        await Check(NotFound, path, cookie: producer);
        await Check(NotFound, path + "/events", cookie: producer);
        Assert.Empty(await Get<CycleResponse[]>("/cycles", producer));
        await Check(OK, Scopes, new FarmScopes(1, [new(a.Id, true), new(b.Id)]), method: HttpMethod.Put);
        Assert.DoesNotContain("activo", (await Get<CycleResponse>(path, producer)).AllowedTransitions);
        await Check(Forbidden, transitions, new Transition(4, "activo", "Revisión"), producer);
        await Check(OK, Scopes, new FarmScopes(2, [new(a.Id, true), new(b.Id, true)]), method: HttpMethod.Put);
        await Check(BadRequest, transitions, new Transition(4, "activo", " "), producer);
        await Check(OK, transitions, new Transition(4, "activo", "Revisión"), producer);
        var events = await Get<CycleEvent[]>(path + "/events");
        Assert.Equal(5, events.Length);
        Assert.Equal(("user-1", "cerrado", "activo", "Revisión"),
            (events[^1].ActorId, events[^1].Previous, events[^1].Target, events[^1].Reason));
        await Check(OK, Scopes, new FarmScopes(3, [new(a.Id)]), method: HttpMethod.Put);
        await Check(NotFound, transitions, new Transition(5, "cancelado", "Fin"), producer);
        await Check(OK, role, new { role = "member" }, method: HttpMethod.Put);
        await Check(OK, role, new { role = "farm_manager" }, method: HttpMethod.Put);
        Assert.Empty(await Get<Resource<Farm>[]>("/farms", producer));
        Assert.Equal(5, (await Get<CycleResponse>(path)).Version);
    }

    [Fact]
    public async Task InvalidReasonsAndConcurrentTransitionsLeaveJustOneCommittedEvent()
    {
        var u = await UnitAsync((await FarmAsync()).Id);
        var p = Planted((await CropAsync()).Id);
        var cycle = await Create<CycleResponse>("/cycles", new CyclePlan("a", "A", [new(u.Id, [p])]));
        var path = Transitions(cycle.Id);
        await Check(BadRequest, path, new Transition(1, "cancelado"));
        await Check(OK, path, new Transition(1, "planificado"));
        await Check(OK, path, new Transition(2, "activo"));
        await Check(BadRequest, path, new Transition(3, "suspendido"));
        var changes = await Task.WhenAll(new[] { "Lluvia", "Viento" }.Select(async reason =>
        {
            using var response = await SendOrganizationAsync(client, HttpMethod.Post, "/org-2" + path, admin,
                new Transition(3, "suspendido", reason));
            return response.StatusCode;
        }));
        Assert.Equal(new[] { OK, Conflict }, changes.Order().ToArray());
        await Check(OK, path, new Transition(4, "activo"));
        await Check(OK, path, new Transition(5, "en_cosecha"));
        await Check(OK, path, new Transition(6, "cosechado"));
        await Check(OK, path, new Transition(7, "cerrado"));
        await Check(OK, path, new Transition(8, "activo", "Corrección"));
        await Check(OK, path, new Transition(9, "cancelado", "Pérdida"));
        await Check(Conflict, path, new Transition(10, "activo"));
        var history = await Get<CycleEvent[]>($"/cycles/{cycle.Id}/events");
        Assert.Equal(Enumerable.Range(1, 10), history.Select(e => e.Version));
        Assert.Single(history, e => e.Target == "suspendido");
    }
}

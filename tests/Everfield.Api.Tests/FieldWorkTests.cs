using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Everfield.Api.Modules.Agriculture;
using static Everfield.Api.Tests.SessionClient;
using static System.Net.HttpStatusCode;

namespace Everfield.Api.Tests;

public sealed partial class AgricultureTests
{
    private static readonly DateTimeOffset WorkDay = new(2026, 6, 2, 2, 0, 0, TimeSpan.Zero);
    private static string Inputs(Guid farm) => $"/farms/{farm}/activity-inputs";
    private static ActivityData Work(Guid unit, params ActivityInput[] inputs) =>
        new(unit, "riego", "user-3", "completado", ActualStart: WorkDay, Inputs: inputs);

    private async Task<(Guid Farm, Guid Unit, ActivitySupply Item)> WorkSite()
    {
        var farm = await FarmAsync();
        var unit = await UnitAsync(farm.Id);
        await CropAsync();
        var items = await Get<ActivitySupply[]>(Inputs(farm.Id));
        return (farm.Id, unit.Id, items.Single(i => i.UnitId == kg));
    }

    [Fact]
    public async Task ActivityRequiresSetupAndSupportsPlanningExecutionAndFiltering()
    {
        var farm = await FarmAsync();
        var unit = await UnitAsync(farm.Id);
        var plan = new ActivityData(unit.Id, "mantenimiento", "user-3", "planificado", PlannedStart: WorkDay.AddDays(-1));
        await Check(Conflict, "/activities", plan);
        await CropAsync();
        await Check(BadRequest, "/activities", plan, csrf: false);
        await Check(Forbidden, "/activities", plan, producer);
        await Check(BadRequest, "/activities", plan with { ResponsibleUserId = "user-2" });
        await Check(BadRequest, "/activities", plan with { PlannedEnd = WorkDay.AddDays(-3) });
        await Check(BadRequest, "/activities", plan with { Type = "desconocido" });
        await Check(BadRequest, "/activities", plan with { State = "confirmado" });
        Assert.Empty(await Get<FieldActivity[]>("/activities"));
        var activity = await Create<FieldActivity>("/activities", plan);
        var path = $"/activities/{activity.Id}";
        await Check(Conflict, path + "/confirm", new ConfirmActivity(1, Guid.NewGuid()));
        var done = plan with { State = "completado", ActualStart = WorkDay, Notes = "Equipo revisado",
            Workers = [new(UserId: "user-1", PersonHours: 2), new(Name: "Equipo A", Count: 3, PersonHours: 9,
                DailyRate: 600, TotalCost: 1800, Currency: "DOP")] };
        await Check(OK, path, new Replace<ActivityData>(1, done), method: HttpMethod.Put);
        await Check(Conflict, path, new Replace<ActivityData>(1, plan), method: HttpMethod.Put);
        var result = Assert.Single(await Get<FieldActivity[]>(
            $"/activities?unitId={unit.Id}&date=2026-06-01&state=completado&type=mantenimiento"));
        Assert.Equal(2, result.Version);
        Assert.Equal("Equipo revisado", result.Data.Notes);
        Assert.Equal(1800m, result.Data.Workers![1].TotalCost);
        Assert.Equal(2, result.Data.Workers.Length);
        Assert.Null(result.Data.CycleId);
        Assert.Empty(await Get<FieldActivity[]>("/activities?date=2026-06-02"));
        await Check(OK, path + "/confirm", new ConfirmActivity(2, Guid.NewGuid()));
        Assert.Empty((await Get<FieldActivity>(path)).Consumptions);
    }

    [Fact]
    public async Task CancellingPendingWorkRetainsHistoryWithoutConsumption()
    {
        var (farm, unit, item) = await WorkSite();
        var initial = Work(unit, new ActivityInput(item.Id, new(2, kg))) with { State = "en_progreso" };
        var row = await Create<FieldActivity>("/activities", initial);
        var path = $"/activities/{row.Id}";
        var cancel = new Replace<ActivityData>(row.Version, row.Data with { State = "cancelado" });
        await Check(OK, path, cancel, method: HttpMethod.Put);
        await Check(Conflict, path, new Replace<ActivityData>(2, initial), method: HttpMethod.Put);
        await Check(Conflict, path + "/confirm", new ConfirmActivity(2, Guid.NewGuid()));
        var saved = await Get<FieldActivity>(path);
        Assert.Equal(new[] { "en_progreso", "cancelado" }, saved.History.Select(h => h.State));
        Assert.Empty(saved.Consumptions);
        Assert.Equal(item, (await Get<ActivitySupply[]>(Inputs(farm))).Single(i => i.Id == item.Id));
    }

    [Fact]
    public async Task InvalidInputsAndWorkersDoNotLeavePartialChanges()
    {
        var (farm, unit, item) = await WorkSite();
        var original = await Create<FieldActivity>("/activities", Work(unit));
        var path = $"/activities/{original.Id}";
        var draft = original.Data;
        foreach (var wrong in new ActivityData[]
        {
            Work(unit, new ActivityInput(item.Id, new(0, kg))),
            Work(unit, new ActivityInput(item.Id, new(1, hectare))),
            Work(unit, new ActivityInput(item.Id, new(1, kg), Guid.NewGuid())),
            draft with { Workers = [new()] },
            draft with { Workers = [new(UserId: "user-1", Count: 2)] },
            draft with { Workers = [new(Name: "Grupo", PersonHours: -1)] },
            draft with { Workers = [new(Name: "Grupo", TotalCost: 30)] },
            draft with { ActualEnd = WorkDay.AddMinutes(-1) },
            draft with { Gps = new(0, 181) }
        })
            await Check(BadRequest, path, new Replace<ActivityData>(1, wrong), method: HttpMethod.Put);
        var other = await FarmAsync("Otra");
        var otherItem = (await Get<ActivitySupply[]>(Inputs(other.Id))).First();
        await Check(NotFound, "/activities", Work(unit, new ActivityInput(otherItem.Id, new(1, kg))));
        var unchanged = await Get<FieldActivity>(path);
        Assert.Equal(1, unchanged.Version);
        Assert.Single(unchanged.History);
        Assert.Equal(item, (await Get<ActivitySupply[]>(Inputs(farm))).Single(i => i.Id == item.Id));
    }

    [Fact]
    public async Task ConfirmationConvertsQuantitiesOnceAndProtectsHistory()
    {
        var (farm, unit, item) = await WorkSite();
        var pounds = (await Get<Measurement[]>("/measurement-units")).Single(m => m.Code == "lb");
        var activity = await Create<FieldActivity>("/activities", Work(unit,
            new ActivityInput(item.Id, new(1, kg)), new ActivityInput(item.Id, new(2, pounds.Id))));
        var path = $"/activities/{activity.Id}";
        var command = new ConfirmActivity(1, Guid.NewGuid());
        await Check(BadRequest, path + "/confirm", command, csrf: false);
        await Check(BadRequest, path + "/confirm", new ConfirmActivity(1, Guid.Empty));
        await Check(Conflict, path + "/confirm", new ConfirmActivity(2, Guid.NewGuid()));
        var responses = await Task.WhenAll(Enumerable.Range(0, 2).Select(async _ =>
        {
            using var result = await SendOrganizationAsync(client, HttpMethod.Post, "/org-2" + path + "/confirm", admin, command);
            Assert.Equal(OK, result.StatusCode);
            return (await result.Content.ReadFromJsonAsync<FieldActivity>())!;
        }));
        Assert.Equal(responses[0].Consumptions, responses[1].Consumptions);
        var confirmed = responses[0];
        Assert.Equal("confirmado", confirmed.Data.State);
        Assert.Equal(2, confirmed.Version);
        Assert.Equal("user-3", confirmed.History[^1].ActorId);
        Assert.Equal(2, confirmed.History.Length);
        Assert.Equal(2, confirmed.Consumptions.Select(c => c.MovementId).Distinct().Count());
        Assert.Equal(activity.Data.Inputs!.Select(i => i.Id!.Value), confirmed.Consumptions.Select(c => c.InputId));
        Assert.Equal(new Quantity(.9072m, kg), confirmed.Consumptions[1].Quantity);
        await Check(Conflict, path + "/confirm", command with { Version = 2 });
        var other = await Create<FieldActivity>("/activities", Work(unit));
        await Check(Conflict, $"/activities/{other.Id}/confirm", command);
        await Check(Conflict, path, new Replace<ActivityData>(2, Work(unit)), method: HttpMethod.Put);
        Assert.Equal(item.Available - 1.9072m, (await Get<ActivitySupply[]>(Inputs(farm))).Single(i => i.Id == item.Id).Available);
    }

    [Fact]
    public async Task InsufficientAggregateStockRollsBackAllLinesAndAllowsCorrection()
    {
        var (farm, unit, item) = await WorkSite();
        var before = await Get<ActivitySupply[]>(Inputs(farm));
        var other = before.First(i => i.Id != item.Id);
        var activity = await Create<FieldActivity>("/activities", Work(unit,
            new ActivityInput(other.Id, new(1, other.UnitId)), new ActivityInput(item.Id, new(60, kg)),
            new ActivityInput(item.Id, new(41, kg))));
        var path = $"/activities/{activity.Id}";
        var command = new ConfirmActivity(1, Guid.NewGuid());
        using var failed = await SendOrganizationAsync(client, HttpMethod.Post, "/org-2" + path + "/confirm", admin, command);
        Assert.Equal(Conflict, failed.StatusCode);
        var problem = await failed.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(item.Available, problem.GetProperty("available").GetProperty("value").GetDecimal());
        Assert.Equal(before, await Get<ActivitySupply[]>(Inputs(farm)));
        var saved = await Get<FieldActivity>(path);
        Assert.Equal("completado", saved.Data.State);
        Assert.Single(saved.History);
        Assert.Empty(saved.Consumptions);
        var corrected = saved.Data with { Inputs = saved.Data.Inputs![..2] };
        await Check(OK, path, new Replace<ActivityData>(1, corrected), method: HttpMethod.Put);
        await Check(OK, path + "/confirm", new ConfirmActivity(2, Guid.NewGuid()));
        Assert.Equal(corrected.Inputs![0].Id, (await Get<FieldActivity>(path)).Consumptions[0].InputId);
    }

    [Fact]
    public async Task CompetingActivitiesCannotOverdrawTheSameSupply()
    {
        var (farm, unit, item) = await WorkSite();
        var work = Work(unit, new ActivityInput(item.Id, new(70, kg)));
        var one = await Create<FieldActivity>("/activities", work);
        var two = await Create<FieldActivity>("/activities", work);
        var statuses = await Task.WhenAll(new[] { one, two }.Select(async activity =>
        {
            using var response = await SendOrganizationAsync(client, HttpMethod.Post,
                $"/org-2/activities/{activity.Id}/confirm", admin, new ConfirmActivity(1, Guid.NewGuid()));
            return response.StatusCode;
        }));
        Assert.Equal(new[] { OK, Conflict }, statuses.Order());
        Assert.Equal(30, (await Get<ActivitySupply[]>(Inputs(farm))).Single(i => i.Id == item.Id).Available);
        Assert.Single(await Get<FieldActivity[]>("/activities?state=confirmado"));
    }

    private static byte[] Photo() => Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");

    private async Task<HttpResponseMessage> Upload(string path, byte[] bytes, string type = "image/png",
        string? cookie = null, bool withCsrf = true)
    {
        cookie ??= admin;
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/organizations/org-2" + path);
        if (withCsrf)
        {
            using var csrf = await SendAsync(client, HttpMethod.Get, "/csrf", cookie);
            var (csrfCookie, token) = await ReadCsrfAsync(csrf);
            cookie += "; " + csrfCookie;
            request.Headers.Add("X-CSRF-Token", token);
        }
        request.Headers.Add("Cookie", cookie);
        request.Content = new ByteArrayContent(bytes);
        request.Content.Headers.ContentType = new(type);
        return await client.SendAsync(request);
    }

    [Fact]
    public async Task IncidentsKeepPrivateEvidenceWithoutGpsAndRejectInvalidFiles()
    {
        var (_, unit, _) = await WorkSite();
        var incident = new IncidentData(unit, "evento_adverso", WorkDay, "Lluvia fuerte", Phenomenon: "Lluvia");
        await Check(BadRequest, "/incidents", incident with { Phenomenon = null });
        await Check(BadRequest, "/incidents", incident with { EndedAt = WorkDay.AddHours(-1) });
        var row = await Create<FieldIncident>("/incidents", incident);
        Assert.Equal("user-3", row.AuthorId);
        Assert.Null(row.Data.Gps);
        Assert.Equal(row, Assert.Single(await Get<FieldIncident[]>($"/incidents?unitId={unit}")));
        Assert.Equal(row, await Get<FieldIncident>($"/incidents/{row.Id}"));
        var path = $"/incidents/{row.Id}/evidence";
        using var empty = await Upload(path, []);
        using var wrong = await Upload(path, Photo(), "image/jpeg");
        using var oversized = await Upload(path, new byte[5 * 1024 * 1024 + 1]);
        using var unsupported = await Upload(path, Photo(), "text/html");
        using var noToken = await Upload(path, Photo(), withCsrf: false);
        Assert.Equal(BadRequest, empty.StatusCode);
        Assert.Equal(BadRequest, wrong.StatusCode);
        Assert.Equal(RequestEntityTooLarge, oversized.StatusCode);
        Assert.Equal(UnsupportedMediaType, unsupported.StatusCode);
        Assert.Equal(BadRequest, noToken.StatusCode);
        Assert.Empty(await Get<EvidenceInfo[]>(path));
        using var saved = await Upload(path, Photo());
        Assert.Equal(Created, saved.StatusCode);
        var meta = Assert.Single(await Get<EvidenceInfo[]>(path));
        Assert.Equal("user-3", meta.AuthorId);
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(Photo())), meta.Sha256);
        var second = Convert.FromBase64String(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=");
        using var extra = await Upload(path, second);
        Assert.Equal(Created, extra.StatusCode);
        using var duplicate = await Upload(path, Photo());
        Assert.Equal(Conflict, duplicate.StatusCode);
        Assert.Equal(2, (await Get<EvidenceInfo[]>(path)).Length);
        using var file = await GetOrganizationsAsync(client, $"/org-2{path}/{meta.Id}", admin);
        Assert.Equal(OK, file.StatusCode);
        Assert.Equal("attachment", file.Content.Headers.ContentDisposition?.DispositionType);
        Assert.True(file.Headers.CacheControl?.NoStore);
        Assert.Equal(Photo(), await file.Content.ReadAsByteArrayAsync());
        var other = await Create<FieldIncident>("/incidents", incident with { Description = "Viento" });
        await Check(NotFound, $"/incidents/{other.Id}/evidence/{meta.Id}");
        using var foreign = await GetOrganizationsAsync(client, $"/org-1{path}/{meta.Id}", producer);
        Assert.Equal(NotFound, foreign.StatusCode);
    }

    [Fact]
    public async Task ActivitiesAndEvidenceFromAnotherTenantAreUnavailable()
    {
        var (farm, unit, item) = await WorkSite();
        var row = await Create<FieldActivity>("/activities", Work(unit, new ActivityInput(item.Id, new(2, kg))));
        var path = $"/activities/{row.Id}";
        using var upload = await Upload(path + "/evidence", Photo());
        Assert.Equal(Created, upload.StatusCode);
        var meta = (await upload.Content.ReadFromJsonAsync<EvidenceInfo>())!;
        using var own = await GetOrganizationsAsync(client, $"/org-2{path}/evidence/{meta.Id}", admin);
        Assert.Equal(Photo(), await own.Content.ReadAsByteArrayAsync());
        foreach (var route in new[] { path, path + "/evidence", $"{path}/evidence/{meta.Id}", Inputs(farm) })
        {
            using var foreign = await GetOrganizationsAsync(client, "/org-1" + route, producer);
            Assert.Equal(NotFound, foreign.StatusCode);
        }
        using var confirm = await SendOrganizationAsync(client, HttpMethod.Post, "/org-1" + path + "/confirm",
            producer, new ConfirmActivity(1, Guid.NewGuid()));
        Assert.Equal(NotFound, confirm.StatusCode);
        Assert.Empty((await Get<FieldActivity>(path)).Consumptions);
        Assert.Equal(item, (await Get<ActivitySupply[]>(Inputs(farm))).Single(i => i.Id == item.Id));
    }

    [Fact]
    public async Task MultiFarmWorkRequiresEveryGrantEvenForEvidenceAndReplays()
    {
        var a = await FarmAsync();
        var b = await FarmAsync("Baní");
        var u = await UnitAsync(a.Id);
        var v = await UnitAsync(b.Id);
        var unrelated = await UnitAsync(a.Id, "otra");
        var p = Planted((await CropAsync()).Id);
        var plan = new CyclePlan("mix", "Dos fincas", [new(u.Id, [p]), new(v.Id, [p])]);
        var cycle = await Create<CycleResponse>("/cycles", plan);
        var work = Work(u.Id) with { CycleId = cycle.Id };
        await Check(Conflict, "/activities", work);
        await Check(OK, Transitions(cycle.Id), new Transition(1, "planificado"));
        var planned = work with { State = "planificado", PlannedStart = WorkDay, ActualStart = null };
        await Check(NotFound, "/activities", planned with { UnitId = unrelated.Id });
        var saved = await Create<FieldActivity>("/activities", planned);
        await Check(Conflict, $"/cycles/{cycle.Id}", new Replace<CyclePlan>(2,
            plan with { Units = [new(v.Id, [p])] }), method: HttpMethod.Put);
        await Check(OK, Transitions(cycle.Id), new Transition(2, "activo"));
        await Check(OK, "/memberships/membership-2/role", new { role = "farm_manager" }, method: HttpMethod.Put);
        await Check(OK, Scopes, new FarmScopes(0, [new(a.Id), new(b.Id)]), method: HttpMethod.Put);
        var path = $"/activities/{saved.Id}";
        await Check(OK, path, new Replace<ActivityData>(1, work), producer, HttpMethod.Put);
        using var upload = await Upload(path + "/evidence", Photo(), cookie: producer);
        Assert.Equal(Created, upload.StatusCode);
        var evidence = Assert.Single(await Get<EvidenceInfo[]>(path + "/evidence", producer));
        Assert.Equal("user-1", evidence.AuthorId);
        var incident = await Create<FieldIncident>("/incidents",
            new IncidentData(u.Id, "plaga", WorkDay, "Observación", cycle.Id), producer);
        var confirm = new ConfirmActivity(2, Guid.NewGuid());
        await Check(OK, path + "/confirm", confirm, producer);
        Assert.Single(await Get<FieldActivity[]>($"/activities?cycleId={cycle.Id}", producer));
        await Check(OK, Scopes, new FarmScopes(1, [new(a.Id)]), method: HttpMethod.Put);
        Assert.Empty(await Get<FieldActivity[]>("/activities", producer));
        Assert.Empty(await Get<FieldIncident[]>("/incidents", producer));
        await Check(NotFound, path, cookie: producer);
        await Check(NotFound, $"/incidents/{incident.Id}", cookie: producer);
        await Check(NotFound, path + "/confirm", confirm, producer);
        await Check(NotFound, path + "/evidence/" + evidence.Id, cookie: producer);
        await Check(NotFound, Inputs(b.Id), cookie: producer);
        using var foreign = await SendOrganizationAsync(client, HttpMethod.Post, "/org-1/activities", producer, work);
        Assert.Equal(NotFound, foreign.StatusCode);
        Assert.Equal("confirmado", (await Get<FieldActivity>(path)).Data.State);
    }
}

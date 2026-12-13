using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Everfield.Api.Modules.Agriculture;
using static Everfield.Api.Tests.SessionClient;
using static System.Net.HttpStatusCode;

namespace Everfield.Api.Tests;

public sealed partial class AgricultureTests
{
    private static readonly ChangeReason Correction = new("Corrección de captura");

    private async Task<HttpResponseMessage> WriteTrade(string path, object? body = null, int? version = null,
        string? key = null, string? actor = null, bool put = false, string organization = "org-2")
    {
        actor ??= admin;
        using var csrf = await SendAsync(client, HttpMethod.Get, "/csrf", actor);
        var (cookie, token) = await ReadCsrfAsync(csrf);
        using var request = new HttpRequestMessage(put ? HttpMethod.Put : HttpMethod.Post,
            $"/api/v1/organizations/{organization}{path}");
        request.Headers.Add("Cookie", $"{actor}; {cookie}");
        request.Headers.Add("X-CSRF-Token", token);
        if (!put && key != "") request.Headers.Add("Idempotency-Key", key ?? Guid.NewGuid().ToString());
        if (version != null) request.Headers.Add("If-Match", $"\"{version}\"");
        if (body != null) request.Content = JsonContent.Create(body);
        return await client.SendAsync(request);
    }

    private async Task<T> PostTrade<T>(string path, object? body = null, int? version = null,
        string? key = null, string? actor = null)
    {
        using var response = await WriteTrade(path, body, version, key, actor);
        Assert.True(response.IsSuccessStatusCode, $"{path} {await response.Content.ReadAsStringAsync()}");
        if (response.StatusCode == Created)
            Assert.StartsWith("/api/v1/organizations/org-2" + path + "/", response.Headers.Location?.OriginalString);
        if (!typeof(T).IsArray) Assert.Equal($"\"{(version ?? 0) + 1}\"", response.Headers.ETag?.Tag);
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private async Task ErrorTrade(HttpStatusCode expected, string path, object? body = null,
        int? version = null, string? key = null, string? actor = null, bool put = false)
    {
        using var response = await WriteTrade(path, body, version, key, actor, put);
        Assert.Equal(expected, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(json.TryGetProperty("traceId", out _));
    }

    private async Task<HarvestData> HarvestDraft(bool polyculture = false)
    {
        var farm = await FarmAsync();
        var unit = await UnitAsync(farm.Id);
        var crop = await CropAsync();
        Planting[] crops = polyculture ? [Planted(crop.Id), Planted((await CropAsync("maiz")).Id)] : [Planted(crop.Id)];
        var cycle = await Create<CycleResponse>("/cycles",
            new CyclePlan("alpha", "Alpha", [new(unit.Id, crops)]));
        await Check(OK, Transitions(cycle.Id), new Transition(1, "planificado"));
        await Check(OK, Transitions(cycle.Id), new Transition(2, "activo"));
        var location = Assert.Single(await Get<Resource<StockLocation>[]>($"/inventory/locations?farmId={farm.Id}"));
        var item = await PostTrade<Resource<InventoryItem>>("/inventory/items",
            new InventoryItem("semilla", "Semilla", "doble_proposito", "grano", kg, crop.Id));
        return new(cycle.Id, unit.Id, "final", WorkDay, "user-3", new(100, kg),
            [new(item.Id, location.Id, 100, 85, 10, 5, "Calidad", "compost", Code: "A")], crop.Id);
    }

    private async Task<Trade<Harvest>> Harvested(HarvestData input)
    {
        var draft = await PostTrade<Trade<Harvest>>("/harvests", input);
        return await PostTrade<Trade<Harvest>>($"/harvests/{draft.Id}/confirm", version: 1);
    }

    private async Task<Trade<Sale>> SellDraft(Guid balance, decimal quantity)
    {
        var buyer = await PostTrade<Resource<Buyer>>("/buyers", new Buyer("local", "Mercado"));
        return await PostTrade<Trade<Sale>>("/sales",
            new SaleData(buyer.Id, WorkDay, "DOP", "user-3", [new(balance, quantity, 30)]));
    }

    private async Task<decimal> Available(Guid balance) =>
        (await Get<StockBalance[]>("/inventory/balances")).Single(b => b.Id == balance).Available;

    [Fact]
    public async Task HarvestCostsSaleAndCancellationReconcileAndPreserveHistory()
    {
        var input = await HarvestDraft();
        var harvested = await Harvested(input);
        var line = Assert.Single(harvested.Data.Lines);
        var balance = line.BalanceId!.Value;
        Assert.Equal(85, await Available(balance));
        Assert.Equal("activo", (await Get<CycleResponse>($"/cycles/{input.CycleId}")).State);
        var cost = new CostData("insumo", 850, "DOP", WorkDay, "user-3", "Recibo", CycleId: input.CycleId);
        await PostTrade<Trade<CostEntry>>("/costs", cost);
        var summary = await Get<CostSummary>($"/cycles/{input.CycleId}/cost-summary");
        Assert.Equal(10m, summary.CostPerMarketableUnit);
        Assert.Equal(85m, summary.Marketable);
        Assert.Null(summary.Missing);
        var sale = await SellDraft(balance, 5);
        var path = $"/sales/{sale.Id}";
        var result = await PostTrade<Trade<Sale>>(path + "/confirm", version: 1, key: "confirm-sale");
        Assert.Equal(150, result.Data.Total);
        Assert.Equal(input.CycleId, result.Data.Details[0].CycleId);
        var retry = await PostTrade<Trade<Sale>>(path + "/confirm", version: 1, key: "confirm-sale");
        Assert.Equal(result.Data.Details, retry.Data.Details);
        Assert.Equal(80, await Available(balance));
        await ErrorTrade(Conflict, $"/harvests/{harvested.Id}/void", Correction, 2);
        await ErrorTrade(Conflict, path + "/confirm", version: 2);
        await ErrorTrade(BadRequest, path + "/cancel", new ChangeReason(" "), 2);
        await PostTrade<Trade<Sale>>(path + "/cancel", Correction, 2);
        Assert.Equal(85, await Available(balance));
        var moves = await Get<StockMovement[]>($"/inventory/movements?balanceId={balance}");
        Assert.Equal(new[] { 85m, -5m, 5m }, moves.Select(m => m.Delta));
        Assert.Equal(moves[1].Id, moves[2].ReversalOf);
        await PostTrade<Trade<Harvest>>($"/harvests/{harvested.Id}/void", Correction, 2);
        Assert.Equal(0, await Available(balance));
        Assert.Null((await Get<CostSummary>($"/cycles/{input.CycleId}/cost-summary")).CostPerMarketableUnit);
    }

    [Fact]
    public async Task HarvestRequiresAnAssignmentAndBalancedClassificationAndAllowsTotalLoss()
    {
        var draft = await HarvestDraft(true);
        var lot = draft.Lots[0];
        await ErrorTrade(BadRequest, "/harvests", draft with { CropId = null });
        await ErrorTrade(NotFound, "/harvests", draft with { UnitId = Guid.NewGuid() });
        await ErrorTrade(BadRequest, "/harvests", draft with { Lots = [lot with { Marketable = 86 }] });
        await ErrorTrade(BadRequest, "/harvests", draft with { Lots = [lot with { Disposition = null }] });
        await ErrorTrade(BadRequest, "/harvests", draft with { Total = new(101, kg) });
        var row = await Harvested(draft with { Lots = [lot with { Marketable = 0, Waste = 90 }] });
        Assert.Null(row.Data.Lines[0].MovementId);
        Assert.Empty(await Get<StockBalance[]>($"/inventory/balances?itemId={lot.ItemId}"));
        await ErrorTrade(Conflict, $"/harvests/{row.Id}", draft, 2, put: true);
    }

    [Fact]
    public async Task PartialHarvestsConvertWithoutEarlyRoundingAndNeverMixReportingUnits()
    {
        var draft = await HarvestDraft();
        var lb = (await Get<Measurement[]>("/measurement-units")).Single(m => m.Code == "lb").Id;
        var line = draft.Lots[0] with { Produced = 1000, Marketable = 1000, Rejected = 0, Waste = 0 };
        var first = await Harvested(draft with { Type = "parcial", Total = new(1000, lb), Lots = [line] });
        Assert.Equal(453.5924m, await Available(first.Data.Lines[0].BalanceId!.Value));
        await Harvested(draft with { Type = "parcial", Lots = [draft.Lots[0] with { Code = "B" }] });
        await PostTrade<Trade<CostEntry>>("/costs",
            new CostData("otro", 30, "DOP", WorkDay, "user-3", "Manual", CycleId: draft.CycleId));
        var totals = await Get<CostSummary>($"/cycles/{draft.CycleId}/cost-summary");
        Assert.Equal(2, totals.HarvestIds.Length);
        Assert.Null(totals.CostPerMarketableUnit);
        Assert.Equal("requiere_conversion_unidades_mixtas", totals.Missing);
        var report = await Get<AgriculturalReport>($"/dashboard?cycleId={draft.CycleId}");
        Assert.Equal(totals.Missing, Total(report, "costPerMarketableUnit").Missing);
        Assert.Equal(2, report.Totals.Count(t => t.Code == "produced"));
    }

    [Fact]
    public async Task ManualLotSelectionAndPayrollAreAtomicAcrossRetries()
    {
        var input = await HarvestDraft();
        var first = input.Lots[0] with { Produced = 50, Marketable = 50, Rejected = 0, Waste = 0 };
        var harvest = await Harvested(input with { Lots = [first, first with { Code = "B" }] });
        var options = await Get<ActivitySupply[]>(Inputs(harvest.Data.FarmId));
        var a = options.Single(o => o.Id == harvest.Data.Lines[0].BalanceId);
        var b = options.Single(o => o.Id == harvest.Data.Lines[1].BalanceId);
        Assert.NotEqual(a.Name, b.Name);
        var team = new ActivityWorker(Name: "Cuadrilla", Count: 3, DailyRate: 100, TotalCost: 500, Currency: "DOP");
        var work = Work(input.UnitId, new ActivityInput(a.Id, new(2, kg)), new ActivityInput(b.Id, new(51, kg)))
            with { Workers = [team, team], CycleId = input.CycleId };
        var activity = await Create<FieldActivity>("/activities", work);
        var path = $"/activities/{activity.Id}";
        await Check(Conflict, path + "/confirm", new ConfirmActivity(1, Guid.NewGuid()));
        Assert.Empty(await Get<Trade<CostEntry>[]>("/costs"));
        Assert.Equal(50, await Available(a.Id));
        var corrected = work with { Inputs = [work.Inputs![0], new(b.Id, new(3, kg))] };
        await Check(OK, path, new Replace<ActivityData>(1, corrected), method: HttpMethod.Put);
        var command = new ConfirmActivity(2, Guid.NewGuid());
        await Check(OK, path + "/confirm", command);
        await Check(OK, path + "/confirm", command);
        await Check(OK, path + "/confirm", new ConfirmActivity(3, Guid.NewGuid()));
        Assert.Equal(48, await Available(a.Id));
        Assert.Equal(47, await Available(b.Id));
        var costs = await Get<Trade<CostEntry>[]>($"/costs?activityId={activity.Id}");
        Assert.Equal(2, costs.Select(c => c.Data.WorkerIndex).Distinct().Count());
        Assert.All(costs, c => Assert.Equal(input.CycleId, c.Data.Cost.CycleId));
        Assert.Equal(1000, costs.Sum(c => c.Data.Cost.Amount));
        Assert.Equal(2, (await Get<StockMovement[]>($"/inventory/movements?originId={activity.Id}")).Length);
    }

    [Fact]
    public async Task ManualCostsStayOnUnitUntilAssignedAndReverseOnceByCurrency()
    {
        var input = await HarvestDraft();
        await Harvested(input);
        var path = $"/cycles/{input.CycleId}/cost-summary";
        var cost = new CostData("servicios", 170, "USD", WorkDay, "user-3", "Recibo", UnitId: input.UnitId);
        var row = await PostTrade<Trade<CostEntry>>("/costs", cost);
        var costPath = $"/costs/{row.Id}";
        Assert.Equal(0, (await Get<CostSummary>(path + "?currency=USD")).NetCost);
        await PostTrade<Trade<CostEntry>>(costPath + "/assign-cycle", new CostAssignment(input.CycleId, "Asignar"), 1);
        Assert.Null((await Get<CostSummary>(path)).CostPerMarketableUnit);
        Assert.Equal(2m, (await Get<CostSummary>(path + "?currency=USD")).CostPerMarketableUnit);
        await PostTrade<Trade<CostEntry>>(costPath + "/reverse", Correction, 2);
        await ErrorTrade(Conflict, costPath + "/reverse", Correction, 3);
        var entries = await Get<Trade<CostEntry>[]>("/costs");
        Assert.Equal(0, entries.Sum(c => c.Data.Cost.Amount));
        Assert.Equal(-170, entries.Single(c => c.Data.ReversalOf == row.Id).Data.Cost.Amount);
    }

    [Fact]
    public async Task ConcurrentSalesCannotOversellAndDuplicateLinesCannotBypassStock()
    {
        var harvest = await Harvested(await HarvestDraft());
        var balance = harvest.Data.Lines[0].BalanceId!.Value;
        var sale = await SellDraft(balance, 60);
        var duplicate = await PostTrade<Trade<Sale>>("/sales", sale.Data.SaleData with
        {
            Lines = [new(balance, 50, 10), new(balance, 50, 10)]
        });
        await ErrorTrade(Conflict, $"/sales/{duplicate.Id}/confirm", version: 1);
        Assert.Equal(85, await Available(balance));
        var second = await PostTrade<Trade<Sale>>("/sales", sale.Data.SaleData);
        var responses = await Task.WhenAll(new[] { sale, second }.Select(async s =>
        {
            using var reply = await WriteTrade($"/sales/{s.Id}/confirm", version: 1);
            return reply.StatusCode;
        }));
        Assert.Contains(OK, responses);
        Assert.Contains(Conflict, responses);
        Assert.Equal(25, await Available(balance));
        Assert.Single(await Get<Trade<Sale>[]>("/sales?state=confirmado"));
    }

    [Fact]
    public async Task TransferAndReversalArePairedAndAudited()
    {
        var (farm, _, item) = await WorkSite();
        var dest = await PostTrade<Resource<StockLocation>>("/inventory/locations",
            new StockLocation(farm, "otra", "Otra"));
        var transfer = new StockCommand("transferencia", new(5, kg), "Mover", item.Id, DestinationId: dest.Id);
        const string path = "/inventory/movements";
        var pair = await PostTrade<StockMovement[]>(path, transfer);
        Assert.Equal(2, pair.Length);
        Assert.Equal(pair[0].OriginId, pair[1].OriginId);
        Assert.Equal(95, await Available(item.Id));
        var target = pair[1].BalanceId;
        Assert.Equal(5, await Available(target));
        var waste = await PostTrade<StockMovement[]>(path, new StockCommand("merma", new(1, kg), "Pérdida", target));
        await ErrorTrade(Conflict, $"{path}/{pair[0].Id}/reverse", Correction);
        Assert.Equal(95, await Available(item.Id));
        await PostTrade<StockMovement[]>($"{path}/{waste[0].Id}/reverse", Correction);
        await PostTrade<StockMovement[]>($"{path}/{pair[1].Id}/reverse", Correction);
        await ErrorTrade(Conflict, $"{path}/{pair[0].Id}/reverse", Correction);
        Assert.Equal(100, await Available(item.Id));
        Assert.Equal(0, await Available(target));
    }

    [Fact]
    public async Task BuyersAndSalesRequireValidStockVersionsAndActiveBuyer()
    {
        await Check(BadRequest, "/sales?from=2026-06-02&to=2026-06-01");
        var harvest = await Harvested(await HarvestDraft());
        var balance = harvest.Data.Lines[0].BalanceId!.Value;
        var sale = await SellDraft(balance, 5);
        var buyerId = sale.Data.SaleData.BuyerId;
        var path = $"/sales/{sale.Id}";
        await ErrorTrade(BadRequest, "/sales", sale.Data.SaleData with { Lines = [new(Guid.Empty, 1, 5)] });
        await ErrorTrade(BadRequest, "/buyers", new Buyer("abc", "Puesto", IdentificationType: "rnc"));
        await ErrorTrade(Conflict, "/buyers", new Buyer("LOCAL", "Puesto"));
        var edit = sale.Data.SaleData with { Lines = [new(balance, 1.2345m, 5.5m, 1)], Discount = 2 };
        await ErrorTrade((HttpStatusCode)428, path, edit, put: true);
        using var result = await WriteTrade(path, edit, 1, put: true);
        Assert.Equal(OK, result.StatusCode);
        Assert.Equal("\"2\"", result.Headers.ETag?.Tag);
        await ErrorTrade(PreconditionFailed, path, edit, 1, put: true);
        var confirmed = await PostTrade<Trade<Sale>>(path + "/confirm", version: 2);
        Assert.Equal(3.7898m, confirmed.Data.Total);
        using var disabled = await WriteTrade($"/buyers/{buyerId}", new Buyer("local", "Mercado", Active: false),
            1, put: true);
        Assert.Equal(OK, disabled.StatusCode);
        await ErrorTrade(Conflict, "/sales", sale.Data.SaleData);
        var item = confirmed.Data.Details[0].ItemId;
        Assert.Single(await Get<Trade<Sale>[]>($"/sales?buyerId={buyerId}&itemId={item}&from=2026-06-01&to=2026-06-01"));
        Assert.Empty(await Get<Trade<Sale>[]>("/sales?from=2026-06-02"));
    }

    [Fact]
    public async Task CommandValidatesKeyContentAndCsrfAndRecoversBeforeVersionCheck()
    {
        var draft = await HarvestDraft();
        await Check(BadRequest, "/harvests", draft, csrf: false);
        await ErrorTrade(BadRequest, "/harvests", draft, key: "");
        var row = await PostTrade<Trade<Harvest>>("/harvests", draft, key: "create-harvest");
        await ErrorTrade(Conflict, "/harvests", draft with { Type = "parcial" }, key: "create-harvest");
        var path = $"/harvests/{row.Id}/confirm";
        var replies = await Task.WhenAll(Enumerable.Range(0, 2)
            .Select(_ => PostTrade<Trade<Harvest>>(path, version: 1, key: "confirm-harvest")));
        Assert.Equal(replies[0].Data.Lines, replies[1].Data.Lines);
        await ErrorTrade(Conflict, path, version: 2, key: "confirm-harvest");
        await ErrorTrade(PreconditionFailed, path, version: 1);
        await ErrorTrade(Conflict, path, version: 2);
        Assert.Single(await Get<StockMovement[]>("/inventory/movements?type=entrada_cosecha"));
    }

    [Fact]
    public async Task VoidedHarvestCannotRecreateStockOrReuseItsLotCode()
    {
        var draft = await HarvestDraft();
        var result = await Harvested(draft);
        var balance = result.Data.Lines[0].BalanceId!.Value;
        var adjustment = new StockCommand("ajuste_entrada", new(1, kg), "Recuento", balance);
        var movement = Assert.Single(await PostTrade<StockMovement[]>("/inventory/movements", adjustment));
        var path = $"/harvests/{result.Id}/void";
        await ErrorTrade(Conflict, path, Correction, 2);
        Assert.Equal(86, await Available(balance));
        await PostTrade<StockMovement[]>($"/inventory/movements/{movement.Id}/reverse", Correction);
        await PostTrade<Trade<Harvest>>(path, Correction, 2);
        await ErrorTrade(Conflict, "/inventory/movements", adjustment);
        await ErrorTrade(Conflict, "/harvests", draft);
        Assert.Equal(0, await Available(balance));
        Assert.DoesNotContain(await Get<ActivitySupply[]>(Inputs(result.Data.FarmId)), i => i.Id == balance);
    }

    [Fact]
    public async Task ReceivedStockUsesTheSameBalanceAsActivitiesAndRejectsInvalidConversions()
    {
        var (farm, unit, _) = await WorkSite();
        var location = Assert.Single(await Get<Resource<StockLocation>[]>("/inventory/locations"));
        var item = await PostTrade<Resource<InventoryItem>>("/inventory/items",
            new InventoryItem("nuevo", "Compost", "insumo", "abono", kg));
        var receipt = new StockCommand("entrada", new(7, kg), "Recibido", ItemId: item.Id, LocationId: location.Id);
        const string path = "/inventory/movements";
        await ErrorTrade(BadRequest, path, receipt with { Quantity = new(1, hectare) });
        var first = Assert.Single(await PostTrade<StockMovement[]>(path, receipt, key: "receipt-1"));
        var retry = Assert.Single(await PostTrade<StockMovement[]>(path, receipt, key: "receipt-1"));
        Assert.Equal(first.Id, retry.Id);
        var supply = (await Get<ActivitySupply[]>(Inputs(farm))).Single(s => s.Id == first.BalanceId);
        Assert.Equal(7, supply.Available);
        var work = Work(unit, new ActivityInput(supply.Id, new(1, kg))) with
        {
            Workers = [new ActivityWorker(Name: "A", DailyRate: 900, Currency: "DOP")]
        };
        var labor = await Create<FieldActivity>("/activities", work);
        await Check(OK, $"/activities/{labor.Id}/confirm", new ConfirmActivity(1, Guid.NewGuid()));
        Assert.Empty(await Get<Trade<CostEntry>[]>("/costs"));
        Assert.Equal(6, await Available(first.BalanceId));
        await ErrorTrade(Conflict, $"{path}/{first.Id}/reverse", Correction);
    }

    [Fact]
    public async Task ManagerHasFarmBoundAccessAndRevocationAppliesToReplays()
    {
        var draft = await HarvestDraft();
        var farm = (await Get<Resource<Farm>[]>("/farms")).Single().Id;
        var other = await FarmAsync("Otra");
        await Check(Forbidden, "/harvests", cookie: producer);
        await Check(OK, "/memberships/membership-2/role", new { role = "farm_manager" }, method: HttpMethod.Put);
        await Check(OK, Scopes, new FarmScopes(0, [new(farm)]), method: HttpMethod.Put);
        var row = await PostTrade<Trade<Harvest>>("/harvests", draft, key: "harvest-scoped", actor: producer);
        var path = $"/harvests/{row.Id}/confirm";
        await PostTrade<Trade<Harvest>>(path, version: 1, key: "harvest-apply", actor: producer);
        var cost = new CostData("otro", 100, "DOP", WorkDay, "user-3", "Compra", CycleId: draft.CycleId);
        await PostTrade<Trade<CostEntry>>("/costs", cost, actor: producer);
        Assert.All(await Get<StockBalance[]>("/inventory/balances", producer), b => Assert.Equal(farm, b.FarmId));
        await Check(NotFound, $"/inventory/balances?farmId={other.Id}", cookie: producer);
        Assert.NotEmpty(await Get<StockMovement[]>("/inventory/movements", producer));
        await Check(NotFound, $"/inventory/movements?farmId={other.Id}", cookie: producer);
        foreach (var url in new[] { "/buyers", "/sales" })
            await Check(Forbidden, url, cookie: producer);
        await ErrorTrade(Forbidden, "/inventory/movements",
            new StockCommand("ajuste_entrada", new(2, kg), "Ajuste"), actor: producer);
        await ErrorTrade(Forbidden, "/buyers", new Buyer("no", "Sin acceso"), actor: producer);
        await ErrorTrade(Forbidden, "/inventory/items", new InventoryItem("t", "T", "insumo", "test", kg),
            actor: producer);
        await ErrorTrade(Forbidden, "/sales", new SaleData(Guid.NewGuid(), WorkDay, "DOP", "user-1", []),
            actor: producer);
        await Check(OK, Scopes, new FarmScopes(1, []), method: HttpMethod.Put);
        await ErrorTrade(NotFound, path, version: 1, key: "harvest-apply", actor: producer);
        await ErrorTrade(NotFound, "/harvests", draft, key: "harvest-scoped", actor: producer);
        Assert.Empty(await Get<Trade<Harvest>[]>("/harvests", producer));
        Assert.Empty(await Get<Trade<CostEntry>[]>("/costs", producer));
        using var foreign = await WriteTrade(path, version: 1, actor: producer, organization: "org-1");
        Assert.Equal(NotFound, foreign.StatusCode);
    }
}

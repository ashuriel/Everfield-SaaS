using System.Text;
using ClosedXML.Excel;
using Everfield.Api.Modules.Agriculture;
using PdfSharp.Pdf.IO;
using static Everfield.Api.Tests.SessionClient;
using static System.Net.HttpStatusCode;

namespace Everfield.Api.Tests;

public sealed partial class AgricultureTests
{
    private sealed class ReportClock : TimeProvider
    {
        internal DateTimeOffset? Now { get; set; }
        public override DateTimeOffset GetUtcNow() => Now ?? DateTimeOffset.UtcNow;
    }

    private readonly ReportClock reportClock = new();
    private static Indicator Total(AgriculturalReport report, string code) =>
        Assert.Single(report.Totals, t => t.Code == code);

    private async Task<byte[]> Download(string report, string format, string query = "", string? actor = null)
    {
        using var response = await GetOrganizationsAsync(client,
            $"/org-2/reports/{report}/export?format={format}{query}", actor ?? admin);
        Assert.Equal(OK, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.Equal("attachment", response.Content.Headers.ContentDisposition?.DispositionType);
        Assert.Equal(format switch { "csv" => "text/csv", "pdf" => "application/pdf", _ => ReportDownload.Excel },
            response.Content.Headers.ContentType?.MediaType);
        return await response.Content.ReadAsByteArrayAsync();
    }

    [Fact]
    public async Task LocalMidnightSeparatesClosingsAndCorrectionsWithoutChangingJune()
    {
        reportClock.Now = new DateTimeOffset(2026, 7, 1, 3, 59, 59, TimeSpan.Zero);
        var input = await HarvestDraft();
        var harvest = await Harvested(input);
        var sale = await SellDraft(harvest.Data.Lines[0].BalanceId!.Value, 5);
        await PostTrade<Trade<Sale>>($"/sales/{sale.Id}/confirm", version: 1);
        var cost = await PostTrade<Trade<CostEntry>>("/costs",
            new CostData("otro", 850, "DOP", WorkDay, "user-3", "Recibo", CycleId: input.CycleId));
        var query = $"?cycleId={input.CycleId}&from=2026-06-01&to=2026-06-30";
        var june = await Get<AgriculturalReport>("/dashboard" + query);
        Assert.Equal(1, Total(june, "activeCycles").Value);
        Assert.Equal(100, Total(june, "produced").Value);
        Assert.Equal(85, Total(june, "marketable").Value);
        Assert.Equal(10, Total(june, "rejectedPercent").Value);
        Assert.Equal(5, Total(june, "waste").Value);
        Assert.Equal(10, Total(june, "costPerMarketableUnit").Value);
        Assert.Equal(150, Total(june, "income").Value);
        Assert.Equal(80, Total(june, "closing").Value);
        Assert.Contains(cost.Id, Total(june, "costPerMarketableUnit").SourceIds);

        reportClock.Now = reportClock.Now.Value.AddSeconds(1);
        await PostTrade<Trade<Sale>>($"/sales/{sale.Id}/cancel", Correction, 2);
        await PostTrade<Trade<CostEntry>>($"/costs/{cost.Id}/reverse", Correction, 1);
        await PostTrade<Trade<Harvest>>($"/harvests/{harvest.Id}/void", Correction, 2);
        await Check(OK, Transitions(input.CycleId), new Transition(3, "cosechado"));
        await Check(OK, Transitions(input.CycleId), new Transition(4, "cerrado"));
        var prior = await Get<AgriculturalReport>("/dashboard" + query);
        Assert.Equal(june.Totals.Select(t => (t.Code, t.Value)), prior.Totals.Select(t => (t.Code, t.Value)));
        var july = await Get<AgriculturalReport>($"/dashboard?cycleId={input.CycleId}&from=2026-07-01");
        Assert.Equal(0, Total(july, "activeCycles").Value);
        Assert.Equal(-150, Total(july, "income").Value);
        Assert.Equal(-850, Total(july, "cost").Value);
        Assert.Equal(-85, Total(july, "marketable").Value);
        Assert.Equal(80, Total(july, "opening").Value);
        Assert.Equal(5, Total(july, "incoming").Value);
        Assert.Equal(85, Total(july, "outgoing").Value);
        Assert.Equal(0, Total(july, "closing").Value);
        var history = await Get<AgriculturalReport>($"/reports/history?cycleId={input.CycleId}");
        Assert.Contains(history.Rows, r => r.State == "cerrado");
        Assert.Contains(history.Rows, r => r.SourceId == sale.Id && r.Amount == -150 &&
            r.BusinessDate == WorkDay && r.At == reportClock.Now && r.ActorId != null && r.Reason == Correction.Reason);
    }

    [Fact]
    public async Task ManagerCannotReadCommercialDataOrBypassScopeByExporting()
    {
        var input = await HarvestDraft();
        var h = await Harvested(input);
        var sale = await SellDraft(h.Data.Lines[0].BalanceId!.Value, 5);
        await PostTrade<Trade<Sale>>($"/sales/{sale.Id}/confirm", version: 1);
        var other = await FarmAsync("Otra finca");
        await Check(Forbidden, "/dashboard", cookie: producer);
        await Check(Forbidden, "/reports/history/export?format=csv", cookie: producer);
        await Check(OK, "/memberships/membership-2/role", new { role = "farm_manager" }, method: HttpMethod.Put);
        await Check(OK, Scopes, new FarmScopes(0, [new(h.Data.FarmId)]), method: HttpMethod.Put);
        await Check(Forbidden, "/reports/sales", cookie: producer);
        await Check(Forbidden, "/reports/sales/export?format=pdf", cookie: producer);
        await Check(Forbidden, $"/dashboard?buyerId={sale.Data.SaleData.BuyerId}", cookie: producer);
        await Check(NotFound, $"/reports/history?farmId={other.Id}", cookie: producer);
        var panel = await Get<AgriculturalReport>("/dashboard", producer);
        Assert.DoesNotContain(panel.Totals, t => t.Code is "sold" or "income");
        var inventory = await Get<AgriculturalReport>($"/reports/inventory?cycleId={input.CycleId}", producer);
        var summary = Assert.Single(inventory.Rows);
        Assert.Equal(80, summary.Closing);
        Assert.Null(summary.LotId);
        Assert.Null(summary.ReferenceId);
        var history = await Get<AgriculturalReport>("/reports/history", producer);
        Assert.DoesNotContain(history.Rows, r => r.Source is "sale" or "movement" || r.BuyerId != null);
        var csv = Encoding.UTF8.GetString(await Download("history", "csv", actor: producer));
        Assert.DoesNotContain("Mercado", csv);
        Assert.DoesNotContain("Comprador", csv);
        Assert.DoesNotContain(sale.Id.ToString(), csv);
        Assert.Contains(h.Id.ToString(), csv);
        using var foreign = await GetOrganizationsAsync(client, $"/org-1/reports/production?cycleId={input.CycleId}", admin);
        Assert.Equal(NotFound, foreign.StatusCode);
        await Check(OK, Scopes, new FarmScopes(1, []), method: HttpMethod.Put);
        await Check(NotFound, $"/reports/inventory/export?format=xlsx&farmId={h.Data.FarmId}", cookie: producer);
        Assert.Empty((await Get<AgriculturalReport>("/reports/history", producer)).Rows);
    }

    [Fact]
    public async Task CommonCostIsNeverAllocatedToAnIndividualFarm()
    {
        var a = await FarmAsync();
        var b = await FarmAsync("Otra");
        var u = await UnitAsync(a.Id);
        var v = await UnitAsync(b.Id);
        var crop = await CropAsync();
        var cycle = await Create<CycleResponse>("/cycles", new CyclePlan("dos", "Dos fincas",
            [new(u.Id, [Planted(crop.Id)]), new(v.Id, [Planted(crop.Id)])]));
        await PostTrade<Trade<CostEntry>>("/costs",
            new CostData("otro", 850, "DOP", WorkDay, "user-3", "Común", CycleId: cycle.Id));
        foreach (var query in new[] { "", $"?cycleId={cycle.Id}" })
            Assert.Equal(850, Total(await Get<AgriculturalReport>("/reports/costs" + query), "cost").Value);
        foreach (var query in new[] { $"?farmId={a.Id}", $"?farmId={b.Id}", $"?unitId={v.Id}" })
        {
            var scoped = await Get<AgriculturalReport>("/reports/costs" + query);
            Assert.Empty(scoped.Rows);
            Assert.Single(scoped.Warnings);
            Assert.Null(Total(scoped, "costPerMarketableUnit").Value);
        }
        await Check(OK, "/memberships/membership-2/role", new { role = "farm_manager" }, method: HttpMethod.Put);
        await Check(OK, Scopes, new FarmScopes(0, [new(a.Id)]), method: HttpMethod.Put);
        await Check(NotFound, $"/reports/costs?cycleId={cycle.Id}", cookie: producer);
        Assert.Empty((await Get<AgriculturalReport>("/reports/cycles", producer)).Rows);
    }

    [Fact]
    public async Task ReportsKeepAssignmentDateAndCurrenciesDistinct()
    {
        reportClock.Now = WorkDay.AddDays(2);
        var input = await HarvestDraft();
        await Harvested(input);
        var cost = new CostData("otro", 170, "USD", WorkDay, "user-3", "Factura", UnitId: input.UnitId);
        var charge = await PostTrade<Trade<CostEntry>>("/costs", cost);
        await PostTrade<Trade<CostEntry>>("/costs", cost with { Currency = "DOP", Amount = 850, CycleId = input.CycleId });
        reportClock.Now = WorkDay.AddMonths(1);
        await PostTrade<Trade<CostEntry>>($"/costs/{charge.Id}/assign-cycle", new CostAssignment(input.CycleId, "Ajuste"), 1);
        var old = await Get<AgriculturalReport>($"/reports/costs?cycleId={input.CycleId}&to=2026-06-30");
        Assert.Equal("DOP", Assert.Single(old.Rows).Currency);
        var current = await Get<AgriculturalReport>($"/reports/costs?cycleId={input.CycleId}");
        Assert.Equal(2, current.Rows.Length);
        Assert.Contains(current.Totals, t => t.Unit == "USD/kg" && t.Value == 2);
        Assert.Contains(current.Totals, t => t.Unit == "DOP/kg" && t.Value == 10);
    }

    [Fact]
    public async Task DownloadsReconcileFilteredAmountsAndKeepSpreadsheetTextInert()
    {
        var input = await HarvestDraft();
        const string text = "=1+1";
        await PostTrade<Trade<CostEntry>>("/costs",
            new CostData("otro", 850, "DOP", WorkDay, "user-3", text, CycleId: input.CycleId));
        await PostTrade<Trade<CostEntry>>("/costs",
            new CostData("otro", 75, "USD", WorkDay, "user-3", "Excluido", CycleId: input.CycleId));
        var query = $"cycleId={input.CycleId}&currency=DOP";
        var report = await Get<AgriculturalReport>("/reports/costs?" + query);
        var row = Assert.Single(report.Rows);
        var bytes = await Download("costs", "csv", "&" + query);
        Assert.True(bytes.AsSpan().StartsWith(Encoding.UTF8.Preamble));
        var csv = Encoding.UTF8.GetString(bytes);
        Assert.Contains("'=1+1", csv);
        Assert.Contains(row.SourceId.ToString(), csv);
        Assert.Contains("850", csv);
        Assert.DoesNotContain("Excluido", csv);
        using var book = new XLWorkbook(new MemoryStream(await Download("costs", "xlsx", "&" + query)));
        var sheet = book.Worksheet("Datos");
        Assert.Equal(2, sheet.LastRowUsed()!.RowNumber());
        Assert.DoesNotContain(sheet.CellsUsed(), c => c.HasFormula);
        Assert.Contains(sheet.CellsUsed(), c => c.GetString() == text);
        Assert.Contains(sheet.CellsUsed(), c => c.DataType == XLDataType.Number && c.GetValue<decimal>() == row.Amount);
        Assert.Contains(book.Worksheet("Totales").CellsUsed(), c => c.DataType == XLDataType.Number &&
            c.GetValue<decimal>() == Total(report, "cost").Value);
        var pdf = await Download("costs", "pdf", "&" + query);
        using var document = PdfReader.Open(new MemoryStream(pdf), PdfDocumentOpenMode.Import);
        Assert.Contains("costs", document.Info.Title);
        Assert.True(document.PageCount > 1);
        var content = string.Join("\n", Enumerable.Range(0, document.PageCount)
            .Select(i => Encoding.Latin1.GetString(document.Pages[i].Contents.CreateSingleContent().Stream.UnfilteredValue)));
        Assert.Contains(row.SourceId.ToString(), content);
        Assert.Contains("850", content);
        Assert.Contains("DOP", content);
        Assert.DoesNotContain("Excluido", content);
    }

    [Fact]
    public async Task DiscountIsAllocatedAcrossProductsBeforeFilteringAndCancellation()
    {
        var input = await HarvestDraft();
        var first = input.Lots[0] with { Produced = 50, Marketable = 50, Rejected = 0, Waste = 0 };
        var second = await PostTrade<Resource<InventoryItem>>("/inventory/items",
            new InventoryItem("otro", "Otro", "producto_agricola", "grano", kg, input.CropId));
        var harvest = await Harvested(input with { Lots = [first, first with { Code = "B", ItemId = second.Id }] });
        var buyer = await PostTrade<Resource<Buyer>>("/buyers", new Buyer("local", "Comprador"));
        var a = harvest.Data.Lines[0].BalanceId!.Value;
        var b = harvest.Data.Lines[1].BalanceId!.Value;
        var draft = await PostTrade<Trade<Sale>>("/sales", new SaleData(buyer.Id, WorkDay, "DOP", "user-3",
            [new(a, 1, 11, 1), new(b, 1, 20)], 1));
        await PostTrade<Trade<Sale>>($"/sales/{draft.Id}/confirm", version: 1);
        var all = await Get<AgriculturalReport>("/reports/sales");
        Assert.Equal(29m, Total(all, "income").Value);
        var query = $"/reports/sales?itemId={second.Id}&buyerId={buyer.Id}";
        var filtered = Assert.Single((await Get<AgriculturalReport>(query)).Rows);
        Assert.Equal(0.6667m, filtered.HeaderDiscount);
        Assert.Equal(19.3333m, filtered.Amount);
        await PostTrade<Trade<Sale>>($"/sales/{draft.Id}/cancel", Correction, 2);
        Assert.Equal(0, Total(await Get<AgriculturalReport>(query), "income").Value);
    }

    [Fact]
    public async Task DashboardTracksPendingWorkAndConfirmedInputsOnce()
    {
        var (farm, unit, item) = await WorkSite();
        var work = await Create<FieldActivity>("/activities", Work(unit, new ActivityInput(item.Id, new(2, kg))));
        var query = $"?farmId={farm}&unitId={unit}";
        var pending = await Get<AgriculturalReport>("/dashboard" + query);
        Assert.Equal(1, Total(pending, "pendingActivities").Value);
        Assert.Empty((await Get<AgriculturalReport>("/reports/inputs" + query)).Rows);
        var command = new ConfirmActivity(1, Guid.NewGuid());
        await Check(OK, $"/activities/{work.Id}/confirm", command);
        await Check(OK, $"/activities/{work.Id}/confirm", command);
        var confirmed = await Get<AgriculturalReport>("/dashboard" + query);
        Assert.Equal(0, Total(confirmed, "pendingActivities").Value);
        Assert.Equal(1, Total(confirmed, "confirmedActivities").Value);
        var inputs = await Get<AgriculturalReport>("/reports/inputs" + query);
        Assert.Equal(2, Total(inputs, "consumed").Value);
        Assert.Equal(work.Id, Assert.Single(inputs.Rows).SourceId);
    }

    [Fact]
    public async Task EmptyDashboardAndBadFiltersDoNotManufactureValues()
    {
        var panel = await Get<AgriculturalReport>("/dashboard");
        Assert.NotEmpty(panel.Setup!.MissingSteps);
        Assert.Null(Total(panel, "produced").Value);
        Assert.NotNull(Total(panel, "income").Missing);
        Assert.Equal(0, Total(panel, "activeCycles").Value);
        await Check(BadRequest, "/reports/sales?from=2026-06-02&to=2026-06-01");
        await Check(BadRequest, $"/dashboard?itemId={Guid.NewGuid()}");
        await Check(BadRequest, $"/dashboard?buyerId={Guid.NewGuid()}");
        await Check(BadRequest, "/reports/history?currency=DOP");
        await Check(BadRequest, "/reports/production/export?format=html");
        await Check(NotFound, "/reports/margin");
    }
}

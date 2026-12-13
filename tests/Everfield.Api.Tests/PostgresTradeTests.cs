using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using static System.Net.HttpStatusCode;
using static Everfield.Api.Tests.SessionClient;

namespace Everfield.Api.Tests;

public sealed partial class IdentitySessionTests
{
    private static async Task VerifyTradesAsync(HttpClient browser, Npgsql.NpgsqlConnection owner, string org, string admin, string manager, Guid actor,
        Guid farm, Guid unit, Guid cycle, Guid crop, Guid kg, TestClock clock)
    {
        async Task<JsonNode> Read(string path, string? session = null, HttpStatusCode expected = OK)
        {
            using var response = await GetOrganizationsAsync(browser, $"/{org}/{path}", session ?? admin);
            Assert.Equal(expected, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        }

        async Task<JsonNode> Write(string path, object? body, HttpStatusCode expected = Created, int? version = null,
            string? key = null, HttpMethod? method = null)
        {
            using var csrf = await SendAsync(browser, HttpMethod.Get, "/csrf", admin);
            var (cookie, token) = await ReadCsrfAsync(csrf);
            using var request = new HttpRequestMessage(method ?? HttpMethod.Post, $"/api/v1/organizations/{org}/{path}");
            if (body != null) request.Content = JsonContent.Create(body);
            request.Headers.Add("Cookie", admin + "; " + cookie);
            request.Headers.Add("X-CSRF-Token", token);
            request.Headers.Add("Idempotency-Key", key ?? Guid.NewGuid().ToString());
            if (version.HasValue) request.Headers.Add("If-Match", $"\"{version}\"");
            using var response = await browser.SendAsync(request);
            var content = await response.Content.ReadAsStringAsync();
            Assert.True(expected == response.StatusCode, $"{path}: {response.StatusCode} {content}");
            return JsonNode.Parse(content)!;
        }

        using var session = await SendAsync(browser, HttpMethod.Get, "/session", admin);
        var profile = await session.Content.ReadFromJsonAsync<JsonNode>();
        Assert.True(profile!["canCreateOrganizations"]!.GetValue<bool>());
        Assert.NotEmpty(profile["displayName"]!.ToString());
        var member = await Write("memberships", new { username = "COLLEAGUE.DEMO", role = "farm_manager" });
        Assert.NotEmpty(member["displayName"]!.ToString());
        var scopes = $"memberships/{member["id"]}/farm-scopes";
        await Write(scopes, new { version = 0, farms = new[] { new { farmId = farm } } }, OK, method: HttpMethod.Put);
        Assert.Equal(farm, (await Read("production-units?active=true", manager))[0]!["farmId"]!.GetValue<Guid>());

        var supply = (await Read("inventory/balances"))[0]!;
        var balanceId = supply["id"]!.GetValue<Guid>();
        var locationId = supply["locationId"]!.GetValue<Guid>();
        var date = DateTimeOffset.Parse("2026-12-04T14:00:00Z");
        var destination = await Write("inventory/locations", new { farmId = farm, code = "qa3", name = "Reserva" });
        var transfer = new { type = "transferencia", balanceId, destinationId = destination["id"],
            reason = "Traslado", quantity = new { value = 2, unitId = kg } };
        var pair = await Write("inventory/movements", transfer, OK);
        var second = pair[1]!["balanceId"]!.GetValue<Guid>();
        Assert.Equal(7, pair[1]!["itemBalanceAfter"]!.GetValue<decimal>());
        var adjustment = await Write("inventory/movements", new { type = "ajuste_entrada", balanceId,
            quantity = new { value = 1, unitId = kg }, reason = "Prueba" }, OK);
        await Write($"inventory/movements/{adjustment[0]!["id"]}/reverse", new { reason = "Corrección" }, OK);
        var labor = new
        {
            unitId = unit, cycleId = cycle, type = "riego", state = "completado", responsibleUserId = actor, actualStart = date,
            inputs = new[] { new { itemId = balanceId, quantity = new { value = 1, unitId = kg } },
                new { itemId = second, quantity = new { value = 1, unitId = kg } } },
            workers = new[] { new { name = "Equipo", totalCost = 60, currency = "DOP" } }
        };
        var work = await Write("activities", labor, key: "labor-create");
        var activity = $"activities/{work["id"]}";
        Assert.True(JsonNode.DeepEquals(work, await Write("activities", labor, key: "labor-create")));
        var amended = await Write(activity, new { version = 1, data = work["data"] }, OK, method: HttpMethod.Put);
        Assert.Equal(2, amended["version"]!.GetValue<int>());
        var confirm = new { version = 2, idempotencyKey = Guid.NewGuid() };
        // Inject a late error after stock and labor writes. A failed receipt must roll everything back.
        await using var fail = new Npgsql.NpgsqlCommand("""
            CREATE FUNCTION public.fail_confirmation() RETURNS trigger LANGUAGE plpgsql AS $trigger$
            BEGIN RAISE EXCEPTION 'synthetic failure' USING ERRCODE='40001'; END $trigger$;
            CREATE TRIGGER fail_confirmation BEFORE INSERT ON public.claves_idempotencia
              FOR EACH ROW WHEN (NEW.operacion = 'labores.confirmar') EXECUTE FUNCTION public.fail_confirmation();
            """, owner);
        await fail.ExecuteNonQueryAsync();
        await Write(activity + "/confirm", confirm, Conflict);
        await using var recover = new Npgsql.NpgsqlCommand("""
            DROP TRIGGER fail_confirmation ON public.claves_idempotencia;
            DROP FUNCTION public.fail_confirmation();
            """, owner);
        await recover.ExecuteNonQueryAsync();
        Assert.Empty((await Read("costs")).AsArray());
        Assert.Equal(7, (await Read("inventory/balances")).AsArray().Sum(b => b!["available"]!.GetValue<decimal>()));
        var submissions = await Task.WhenAll(Write(activity + "/confirm", confirm, OK), Write(activity + "/confirm", confirm, OK));
        Assert.True(JsonNode.DeepEquals(submissions[0], submissions[1]));
        Assert.Equal(2, (await Read(activity))["consumptions"]!.AsArray().Count);
        Assert.Single((await Read("costs")).AsArray());
        Assert.Equal(5, (await Read("inventory/balances")).AsArray().Sum(b => b!["available"]!.GetValue<decimal>()));

        var charge = await Write("costs", new { unitId = unit, category = "servicios", amount = 5, currency = "DOP",
            date, responsibleUserId = actor, source = "Servicio" });
        var chargePath = $"costs/{charge["id"]}";
        await Write(chargePath + "/assign-cycle", new { cycleId = cycle, reason = "Destino" }, OK, 1);
        await Write(chargePath + "/reverse", new { reason = "Corrección" }, OK, 2);

        var product = await Write("inventory/items", new { sku = "QA-P", name = "Producto", type = "producto_agricola",
            category = "fruta", unitId = kg, cropId = crop });
        var input = new { cycleId = cycle, unitId = unit, type = "parcial", date, responsibleUserId = actor,
            total = new { value = 10, unitId = kg },
            lots = new[] { new { itemId = product["id"], locationId, produced = 10, marketable = 10 } } };
        var draft = await Write("harvests", input);
        var harvest = $"harvests/{draft["id"]}";
        Assert.NotEmpty(draft["data"]!["harvestData"]!["lots"]![0]!["code"]!.ToString());
        await Write(harvest, input, OK, 1, method: HttpMethod.Put);
        Assert.Contains("stale-version", (await Write(harvest + "/confirm", null, PreconditionFailed, 1))["type"]!.ToString());
        var posted = await Write(harvest + "/confirm", null, OK, 2, "harvest-post");
        Assert.True(JsonNode.DeepEquals(posted, await Write(harvest + "/confirm", null, OK, 2, "harvest-post")));
        var stock = posted["data"]!["lines"]![0]!["balanceId"]!.GetValue<Guid>();
        Assert.Equal(6, (await Read($"cycles/{cycle}/cost-summary"))["costPerMarketableUnit"]!.GetValue<decimal>());

        var buyer = await Write("buyers", new { code = "qa2", name = "Mercado 2", type = "minorista" });
        object Sale(int quantity) => new { buyerId = buyer["id"], date, currency = "DOP", responsibleUserId = actor,
            lines = new[] { new { balanceId = stock, quantity, unitPrice = 4 } } };
        var sale = await Write("sales", Sale(11));
        var path = $"sales/{sale["id"]}";
        var reference = sale["data"]!["reference"]!.ToString();
        Assert.Matches("^V-[A-Z2-9]{8}$", reference);
        Assert.Contains("insufficient-stock", (await Write(path + "/confirm", null, Conflict, 1))["type"]!.ToString());
        Assert.Equal(reference, (await Write(path, Sale(3), OK, 1, method: HttpMethod.Put))["data"]!["reference"]!.ToString());
        await Write(path + "/confirm", null, OK, 2);
        var ledger = $"inventory/movements?balanceId={stock}";
        Assert.Single((await Read(ledger, manager)).AsArray());
        var dispatch = (await Read(ledger)).AsArray().Last()!;
        Assert.Equal(7, dispatch["itemBalanceAfter"]!.GetValue<decimal>());
        Assert.NotEmpty(dispatch["actorName"]!.ToString());
        await Read("sales", manager, Forbidden);
        await Read("buyers", manager, Forbidden);
        await Read("reports/sales", manager, Forbidden);
        await Read("dashboard", manager);
        using var export = await GetOrganizationsAsync(browser, $"/{org}/reports/inventory/export?format=csv", manager);
        Assert.Equal(OK, export.StatusCode);

        var now = clock.Now;
        var day = now.ToOffset(TimeSpan.FromHours(-4)).ToString("yyyy-MM-dd");
        var historical = $"reports/sales?to={day}";
        var rows = (await Read(historical))["rows"]!;
        Assert.NotEmpty(rows.AsArray());
        var reason = new { reason = "Corrección" };
        try
        {
            // Move the business clock past midnight while retaining a valid session.
            clock.Now = now.AddMinutes(2);
            await Write(path + "/cancel", reason, OK, 3);
            Assert.True(JsonNode.DeepEquals(rows, (await Read(historical))["rows"]));
        }
        finally { clock.Now = now; }
        Assert.Single((await Read(ledger, manager)).AsArray());
        await Write(harvest + "/void", reason, OK, 3);
        await Write(scopes, new { version = 1, farms = Array.Empty<object>() }, OK, method: HttpMethod.Put);
        Assert.Empty((await Read("inventory/movements", manager)).AsArray());
        Assert.Empty((await Read("production-units", manager)).AsArray());
    }
}

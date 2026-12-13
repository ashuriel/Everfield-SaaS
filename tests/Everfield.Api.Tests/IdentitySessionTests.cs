using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Everfield.Api.Infrastructure;
using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Infrastructure.Persistence.Entities;
using Everfield.Api.Modules.Identity;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Testcontainers.PostgreSql;
using static Everfield.Api.Tests.SessionClient;

namespace Everfield.Api.Tests;

public sealed partial class IdentitySessionTests
{
    private const string PostgresTestPassword = "Everfield-Local-284!";

    [Fact]
    public async Task GeneratedIdentityOpenApiDescribesSecurityAndResponses()
    {
        await using var app = await StartIntegrationAsync("Development", TestPassword);
        using var client = app.GetTestClient();
        var paths = (await client.GetFromJsonAsync<JsonElement>("/openapi/v1.json")).GetProperty("paths");
        var csrf = paths.GetProperty(BasePath + "/csrf").GetProperty("get");
        Assert.True(csrf.GetProperty("responses").TryGetProperty("200", out _));
        var login = paths.GetProperty(BasePath + "/login").GetProperty("post");
        Verify(login, false, true, "204", "400", "401", "409", "429");
        Assert.True(login.TryGetProperty("requestBody", out _));
        Verify(paths.GetProperty(BasePath + "/session").GetProperty("get"), true, false, "200", "401");
        Verify(paths.GetProperty(BasePath + "/logout").GetProperty("post"), true, true, "204", "400", "401");

        static void Verify(JsonElement operation, bool sessionRequired, bool csrfRequired, params string[] statuses)
        {
            var security = Assert.Single(operation.GetProperty("security").EnumerateArray());
            Assert.Equal(sessionRequired, security.TryGetProperty("sessionCookie", out _));
            Assert.Equal(csrfRequired, security.TryGetProperty("csrfCookie", out _));
            if (csrfRequired)
                Assert.Contains(operation.GetProperty("parameters").EnumerateArray(), parameter =>
                    parameter.GetProperty("name").GetString() == "X-CSRF-Token" &&
                    parameter.GetProperty("required").GetBoolean());
            foreach (var status in statuses)
                Assert.True(operation.GetProperty("responses").TryGetProperty(status, out _), status);
        }
    }

    [PostgresFact]
    public async Task PersistentIdentitySupportsLoginLockoutExpiryAndRevocation()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:17").WithDatabase("neondb").Build();
        await postgres.StartAsync();
        await using var owner = new NpgsqlConnection(postgres.GetConnectionString());
        await owner.OpenAsync();
        var passwords = await PostgresTestRoles.BootstrapAsync(owner);
        var connection = new NpgsqlConnectionStringBuilder(postgres.GetConnectionString())
        {
            Password = passwords.Migrator,
            Username = "migrador_bd"
        };
        await using (var migrations = new EverfieldDbContext(new DbContextOptionsBuilder<EverfieldDbContext>()
            .UseNpgsql(connection.ConnectionString, pg => pg.SetPostgresVersion(17, 0)).Options))
        {
            await migrations.Database.MigrateAsync();
        }

        connection.Username = "app_ejecucion";
        connection.Password = passwords.Application;
        var clock = new TestClock { Now = new DateTimeOffset(DateTime.UtcNow.Date.AddDays(1).AddHours(3).AddMinutes(59)) };
        // Reuse the key provider across hosts, as a deployment does with a shared key ring.
        var protection = new EphemeralDataProtectionProvider();
        string cookie;
        Guid userId;
        Guid colleagueId;
        await using (var app = await StartPostgresIdentityAsync(connection.ConnectionString, clock, protection))
        {
            await using var scope = app.Services.CreateAsyncScope();
            var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
            var alice = new User { Id = Guid.CreateVersion7(), NombreUsuario = "alice.demo", NombreVisible = "Alice" };
            userId = alice.Id;
            var locked = new User { NombreUsuario = "locked.demo", NombreVisible = "Locked" };
            var disabled = new User
            {
                NombreUsuario = "disabled.demo", NombreVisible = "Disabled", Estado = UserState.Disabled,
                FechaDeshabilitacion = clock.Now.UtcDateTime
            };
            var colleague = new User { Id = Guid.CreateVersion7(), NombreUsuario = "colleague.demo", NombreVisible = "Colleague" };
            colleagueId = colleague.Id;
            foreach (var account in new[] { alice, locked, disabled, colleague })
            {
                var created = await users.CreateAsync(account, PostgresTestPassword);
                Assert.True(created.Succeeded, string.Join(", ", created.Errors.Select(error => error.Code)));
            }

            using var client = app.GetTestClient();
            client.BaseAddress = new Uri("https://localhost");
            using var csrf = await SendAsync(client, HttpMethod.Get, "/csrf");
            var (csrfCookie, token) = await ReadCsrfAsync(csrf);
            for (var attempt = 0; attempt < 5; attempt++)
                await AssertRejectedAsync("locked.demo", "wrong-password");

            var database = scope.ServiceProvider.GetRequiredService<EverfieldDbContext>();
            Assert.True((await database.Usuarios.AsNoTracking()
                .SingleAsync(user => user.Id == locked.Id)).FinBloqueo > DateTime.UtcNow);
            await AssertRejectedAsync("locked.demo", PostgresTestPassword);
            await AssertRejectedAsync("unknown.demo", PostgresTestPassword);
            await AssertRejectedAsync("disabled.demo", PostgresTestPassword);
            Assert.Empty(await database.UserSessions.ToListAsync());

            cookie = await LoginAsync(client, "ALICE.DEMO", PostgresTestPassword);
            var session = await database.UserSessions.AsNoTracking().SingleAsync();
            Assert.Equal(userId, session.UsuarioId);
            Assert.Equal(32, session.HashToken.Length);
            Assert.True(session.TicketSesion.Length > 0);
            Assert.Equal(clock.Now.UtcDateTime.AddHours(8), session.FechaExpiracion);

            async Task AssertRejectedAsync(string username, string password)
            {
                using var response = await SendAsync(client, HttpMethod.Post, "/login", csrfCookie, token,
                    new { username, password });
                Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
                Assert.Equal("Invalid credentials.", (await response.Content.ReadFromJsonAsync<JsonElement>())
                    .GetProperty("detail").GetString());
                Assert.False(response.Headers.Contains("Set-Cookie"));
            }
        }

        await using var restarted = await StartPostgresIdentityAsync(connection.ConnectionString, clock, protection);
        using var browser = restarted.GetTestClient();
        browser.BaseAddress = new Uri("https://localhost");
        using var live = await SendAsync(browser, HttpMethod.Get, "/session", cookie);
        Assert.Equal(HttpStatusCode.OK, live.StatusCode);
        Assert.Equal(userId.ToString(), (await live.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("userId").GetString());
        var setupOrganization = await VerifyPersistentOrganizationsAsync(browser, owner, cookie, userId, colleagueId, clock);
        await using (var afterSetup = await StartPostgresIdentityAsync(connection.ConnectionString, clock, protection))
        {
            using var reloaded = afterSetup.GetTestClient();
            reloaded.BaseAddress = new Uri("https://localhost");
            using var persistedSetup = await GetOrganizationsAsync(reloaded, $"/{setupOrganization}/setup", cookie);
            Assert.Equal(HttpStatusCode.OK, persistedSetup.StatusCode);
            Assert.True((await persistedSetup.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("canRegisterActivities").GetBoolean());
            using var persistedCycles = await GetOrganizationsAsync(reloaded, $"/{setupOrganization}/cycles?state=activo", cookie);
            Assert.Equal(HttpStatusCode.OK, persistedCycles.StatusCode);
            Assert.Equal("activo", Assert.Single((await persistedCycles.Content.ReadFromJsonAsync<JsonElement>())
                .EnumerateArray()).GetProperty("state").GetString());
            using var persistedActivities = await GetOrganizationsAsync(reloaded, $"/{setupOrganization}/activities?state=confirmado", cookie);
            Assert.Equal(HttpStatusCode.OK, persistedActivities.StatusCode);
            var work = (await persistedActivities.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray().ToArray();
            Assert.Equal(2, work.Length);
            var savedActivity = Assert.Single(work, a => a.GetProperty("consumptions").GetArrayLength() == 2);
            using var persistedSales = await GetOrganizationsAsync(reloaded, $"/{setupOrganization}/sales", cookie);
            Assert.Equal("cancelado", Assert.Single((await persistedSales.Content.ReadFromJsonAsync<JsonElement>())
                .EnumerateArray()).GetProperty("state").GetString());
            Assert.Equal(new[] { "completado", "completado", "confirmado" },
                savedActivity.GetProperty("history").EnumerateArray().Select(row => row.GetProperty("state").GetString()));
        }
        clock.Now = clock.Now.AddHours(8);
        using var expired = await SendAsync(browser, HttpMethod.Get, "/session", cookie);
        Assert.Equal(HttpStatusCode.Unauthorized, expired.StatusCode);

        var newCookie = await LoginAsync(browser, "alice.demo", PostgresTestPassword);
        using var logoutCsrf = await SendAsync(browser, HttpMethod.Get, "/csrf", newCookie);
        var (logoutCookie, logoutToken) = await ReadCsrfAsync(logoutCsrf);
        using var logout = await SendAsync(browser, HttpMethod.Post, "/logout", newCookie + "; " + logoutCookie, logoutToken);
        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        using var replayed = await SendAsync(browser, HttpMethod.Get, "/session", newCookie);
        Assert.Equal(HttpStatusCode.Unauthorized, replayed.StatusCode);
        await using var inspection = restarted.Services.CreateAsyncScope();
        var sessions = inspection.ServiceProvider.GetRequiredService<EverfieldDbContext>().UserSessions
            .Where(session => session.UsuarioId == userId);
        Assert.Equal(2, await sessions.CountAsync());
        Assert.Equal(SessionRevocationReason.Logout,
            (await sessions.SingleAsync(session => session.FechaRevocacion != null)).MotivoRevocacion);

        var beforePasswordChange = await LoginAsync(browser, "alice.demo", PostgresTestPassword);
        var persistedUsers = inspection.ServiceProvider.GetRequiredService<UserManager<User>>();
        var persistedAlice = await persistedUsers.FindByIdAsync(userId.ToString());
        Assert.NotNull(persistedAlice);
        var change = await persistedUsers.ChangePasswordAsync(persistedAlice, PostgresTestPassword, "Changed-Local-192!");
        Assert.True(change.Succeeded);
        using var invalidated = await SendAsync(browser, HttpMethod.Get, "/session", beforePasswordChange);
        Assert.Equal(HttpStatusCode.Unauthorized, invalidated.StatusCode);
        Assert.Equal(1, await sessions.CountAsync(session =>
            session.MotivoRevocacion == SessionRevocationReason.PasswordChanged));
    }

    private static async Task<string> VerifyPersistentOrganizationsAsync(HttpClient browser, NpgsqlConnection owner,
        string alice, Guid aliceId, Guid colleagueId, TestClock clock)
    {
        using var denied = await SendOrganizationAsync(browser, HttpMethod.Post, "", alice, new { name = "No privilege" });
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        await using (var permissions = new NpgsqlCommand(
            "UPDATE public.usuarios SET puede_crear_organizaciones=true WHERE id IN (@alice,@colleague)", owner))
        {
            permissions.Parameters.AddWithValue("alice", aliceId);
            permissions.Parameters.AddWithValue("colleague", colleagueId);
            Assert.Equal(2, await permissions.ExecuteNonQueryAsync());
        }
        await using (var inject = new NpgsqlCommand("""
            CREATE FUNCTION public.fail_test_audit() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
              IF EXISTS (SELECT FROM public.organizaciones WHERE id=NEW.organizacion_id AND nombre='Rollback sample')
              THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF;
              RETURN NEW;
            END;
            $$;
            CREATE TRIGGER fail_test_audit BEFORE INSERT ON public.auditoria_membresias
              FOR EACH ROW EXECUTE FUNCTION public.fail_test_audit();
            """, owner))
            await inject.ExecuteNonQueryAsync();

        using var invalid = await SendOrganizationAsync(browser, HttpMethod.Post, "", alice, new { name = " " });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        using var failed = await SendOrganizationAsync(browser, HttpMethod.Post, "", alice, new { name = "Rollback sample" });
        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        await using (var verify = new NpgsqlCommand("SELECT count(*) FROM public.organizaciones", owner))
            Assert.Equal(0L, await verify.ExecuteScalarAsync());

        var colleague = await LoginAsync(browser, "colleague.demo", PostgresTestPassword);
        using var createA = await SendOrganizationAsync(browser, HttpMethod.Post, "", alice, new { name = "A" });
        Assert.Equal(HttpStatusCode.Created, createA.StatusCode);
        var orgA = (await createA.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString();
        using var createB = await SendOrganizationAsync(browser, HttpMethod.Post, "", colleague, new { name = "B" });
        Assert.Equal(HttpStatusCode.Created, createB.StatusCode);
        var orgB = (await createB.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString();
        await VerifyPersistentBuyersAsync(browser, orgA!, orgB!, alice, colleague);
        using var outside = await GetOrganizationsAsync(browser, $"/{orgB}", alice);
        Assert.Equal(HttpStatusCode.NotFound, outside.StatusCode);
        using var addToB = await SendOrganizationAsync(browser, HttpMethod.Post, $"/{orgB}/memberships", colleague,
            new { userId = aliceId, role = "member" });
        Assert.Equal(HttpStatusCode.Created, addToB.StatusCode);
        var bMember = (await addToB.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString();
        await using var createFarm = new NpgsqlCommand("""
            INSERT INTO public.fincas (organizacion_id, nombre, localidad, usuario_responsable_id)
            VALUES (@org, 'Finca PostgreSQL', 'La Vega', @actor)
            RETURNING id;
            """, owner);
        createFarm.Parameters.AddWithValue("org", Guid.Parse(orgB!));
        createFarm.Parameters.AddWithValue("actor", colleagueId);
        using var measures = await GetOrganizationsAsync(browser, $"/{orgA}/measurement-units", alice);
        Assert.Equal(HttpStatusCode.OK, measures.StatusCode);
        var catalog = (await measures.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray().ToArray();
        Assert.Equal(9, catalog.Length);
        var kg = catalog.Single(unit => unit.GetProperty("code").GetString() == "kg").GetProperty("id").GetGuid();
        var farmBody = new { name = "Finca PostgreSQL", locality = "La Vega", responsibleUserId = aliceId };
        using var missingCsrf = await SendOrganizationAsync(browser, HttpMethod.Post, $"/{orgA}/farms", alice, farmBody, includeCsrf: false);
        Assert.Equal(HttpStatusCode.BadRequest, missingCsrf.StatusCode);
        Assert.Contains("invalid-csrf", await missingCsrf.Content.ReadAsStringAsync());
        using var createdFarm = await SendOrganizationAsync(browser, HttpMethod.Post, $"/{orgA}/farms", alice, farmBody);
        Assert.Equal(HttpStatusCode.Created, createdFarm.StatusCode);
        var createdFarmData = await createdFarm.Content.ReadFromJsonAsync<JsonElement>();
        var farmId = createdFarmData.GetProperty("id").GetGuid();
        Assert.Equal(1, createdFarmData.GetProperty("version").GetInt32());
        using var farmList = await GetOrganizationsAsync(browser, $"/{orgA}/farms", alice);
        Assert.Equal(HttpStatusCode.OK, farmList.StatusCode);
        Assert.True(farmList.Headers.CacheControl?.NoStore);
        var farm = Assert.Single((await farmList.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray());
        Assert.Equal(farmId, farm.GetProperty("id").GetGuid());
        using var farmDetail = await GetOrganizationsAsync(browser, $"/{orgA}/farms/{farmId}", alice);
        Assert.Equal(HttpStatusCode.OK, farmDetail.StatusCode);
        Assert.Equal("Finca PostgreSQL", (await farmDetail.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("data").GetProperty("name").GetString());
        using var setup = await GetOrganizationsAsync(browser, $"/{orgA}/setup", alice);
        Assert.Equal(HttpStatusCode.OK, setup.StatusCode);
        var progress = await setup.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("borrador", progress.GetProperty("status").GetString());
        Assert.Equal(new[] { "productionUnit", "crop" }, progress.GetProperty("missingSteps")
            .EnumerateArray().Select(step => step.GetString()));
        Assert.False(progress.GetProperty("canRegisterActivities").GetBoolean());
        using var foreignSetup = await GetOrganizationsAsync(browser, $"/{orgA}/setup", colleague);
        Assert.Equal(HttpStatusCode.NotFound, foreignSetup.StatusCode);
        var unitPath = $"/{orgA}/farms/{farmId}/production-units";
        var unitBody = new { code = "parcela_qa", name = "Parcela QA", unitClass = "fisica", type = "parcela" };
        using var createdUnit = await SendOrganizationAsync(browser, HttpMethod.Post, unitPath, alice, unitBody);
        Assert.Equal(HttpStatusCode.Created, createdUnit.StatusCode);
        var unitId = (await createdUnit.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        using var readUnit = await GetOrganizationsAsync(browser, $"{unitPath}/{unitId}", alice);
        Assert.Equal(HttpStatusCode.OK, readUnit.StatusCode);
        using var duplicateUnit = await SendOrganizationAsync(browser, HttpMethod.Post, unitPath, alice, unitBody);
        Assert.Equal(HttpStatusCode.Conflict, duplicateUnit.StatusCode);
        var cropBody = new { code = "tomate_qa", name = "Tomate QA", productionUnitId = kg };
        using var foreignMeasure = await SendOrganizationAsync(browser, HttpMethod.Post, $"/{orgB}/crops", colleague, cropBody);
        Assert.Equal(HttpStatusCode.NotFound, foreignMeasure.StatusCode);
        using var createdCrop = await SendOrganizationAsync(browser, HttpMethod.Post, $"/{orgA}/crops", alice, cropBody);
        Assert.Equal(HttpStatusCode.Created, createdCrop.StatusCode);
        var cropId = (await createdCrop.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        await VerifyPersistentInventoryAsync(browser, owner, Guid.Parse(orgA!), Guid.Parse(orgB!), alice, colleague, aliceId, farmId, kg);
        var cyclePath = $"/{orgA}/cycles";
        var cycleBody = new
        {
            code = "ciclo_qa", name = "Ciclo QA", expectsHarvest = true,
            units = new[] { new
            {
                unitId, crops = new[] { new
                {
                    cropId, establishmentDate = "2026-12-01", method = "siembra_directa",
                    estimatedHarvestDate = "2027-03-01"
                } }
            } }
        };
        using var foreignUnitCycle = await SendOrganizationAsync(browser, HttpMethod.Post, $"/{orgB}/cycles", colleague, cycleBody);
        Assert.Equal(HttpStatusCode.NotFound, foreignUnitCycle.StatusCode);
        using var createdCycle = await SendOrganizationAsync(browser, HttpMethod.Post, cyclePath, alice, cycleBody);
        Assert.Equal(HttpStatusCode.Created, createdCycle.StatusCode);
        var draft = await createdCycle.Content.ReadFromJsonAsync<JsonElement>();
        var cycleId = draft.GetProperty("id").GetGuid();
        Assert.Equal("borrador", draft.GetProperty("state").GetString());
        var transitionPath = $"{cyclePath}/{cycleId}/transitions";
        using var plannedCycle = await SendOrganizationAsync(browser, HttpMethod.Post, transitionPath, alice,
            new { version = 1, target = "planificado" });
        Assert.Equal(HttpStatusCode.OK, plannedCycle.StatusCode);
        using var staleCycle = await SendOrganizationAsync(browser, HttpMethod.Post, transitionPath, alice,
            new { version = 1, target = "activo" });
        Assert.Equal(HttpStatusCode.Conflict, staleCycle.StatusCode);
        using var activeCycle = await SendOrganizationAsync(browser, HttpMethod.Post, transitionPath, alice,
            new { version = 2, target = "activo" });
        Assert.Equal(HttpStatusCode.OK, activeCycle.StatusCode);
        Assert.Equal("activo", (await activeCycle.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("state").GetString());
        var activityBody = new
        {
            cycleId, unitId, type = "riego", state = "completado", responsibleUserId = aliceId,
            actualStart = "2026-12-03T13:00:00-04:00", notes = "Riego QA"
        };
        using var foreignActivity = await SendOrganizationAsync(browser, HttpMethod.Post, $"/{orgB}/activities", colleague, activityBody);
        Assert.Equal(HttpStatusCode.NotFound, foreignActivity.StatusCode);
        using var createdActivity = await SendOrganizationAsync(browser, HttpMethod.Post, $"/{orgA}/activities", alice, activityBody);
        Assert.Equal(HttpStatusCode.Created, createdActivity.StatusCode);
        var activity = await createdActivity.Content.ReadFromJsonAsync<JsonElement>();
        var activityId = activity.GetProperty("id").GetGuid();
        var confirmPath = $"/{orgA}/activities/{activityId}/confirm";
        var confirmation = new { version = 1, idempotencyKey = Guid.NewGuid() };
        using var confirmedActivity = await SendOrganizationAsync(browser, HttpMethod.Post, confirmPath, alice, confirmation);
        Assert.Equal(HttpStatusCode.OK, confirmedActivity.StatusCode);
        var confirmed = await confirmedActivity.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("confirmado", confirmed.GetProperty("data").GetProperty("state").GetString());
        Assert.Equal(2, confirmed.GetProperty("version").GetInt32());
        using var replayedActivity = await SendOrganizationAsync(browser, HttpMethod.Post, confirmPath, alice, confirmation);
        Assert.Equal(HttpStatusCode.OK, replayedActivity.StatusCode);
        Assert.Equal(2, (await replayedActivity.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("version").GetInt32());
        using var activityList = await GetOrganizationsAsync(browser, $"/{orgA}/activities?cycleId={cycleId}&date=2026-12-03", alice);
        Assert.Equal(HttpStatusCode.OK, activityList.StatusCode);
        Assert.Equal(activityId, Assert.Single((await activityList.Content.ReadFromJsonAsync<JsonElement>())
            .EnumerateArray()).GetProperty("id").GetGuid());
        await VerifyTradesAsync(browser, owner, orgA!, alice, colleague, aliceId, farmId, unitId, cycleId, cropId, kg, clock);
        using var cycleList = await GetOrganizationsAsync(browser, $"/{orgA}/cycles?farmId={farmId}", alice);
        Assert.Equal(HttpStatusCode.OK, cycleList.StatusCode);
        var cycle = Assert.Single((await cycleList.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray());
        Assert.Equal(cycleId, cycle.GetProperty("id").GetGuid());
        var cycleUnit = Assert.Single(cycle.GetProperty("data").GetProperty("units").EnumerateArray());
        Assert.Equal(unitId, cycleUnit.GetProperty("unitId").GetGuid());
        Assert.Equal(cropId, Assert.Single(cycleUnit.GetProperty("crops").EnumerateArray()).GetProperty("cropId").GetGuid());
        using var cycleEvents = await GetOrganizationsAsync(browser, $"/{orgA}/cycles/{cycleId}/events", alice);
        Assert.Equal(HttpStatusCode.OK, cycleEvents.StatusCode);
        Assert.Equal(new[] { "borrador", "planificado", "activo" }, (await cycleEvents.Content.ReadFromJsonAsync<JsonElement>())
            .EnumerateArray().Select(row => row.GetProperty("target").GetString()));
        using var foreignCycle = await GetOrganizationsAsync(browser, $"/{orgB}/cycles/{cycleId}", colleague);
        Assert.Equal(HttpStatusCode.NotFound, foreignCycle.StatusCode);
        using var foundCrop = await GetOrganizationsAsync(browser, $"/{orgA}/crops?search=TOMATE", alice);
        Assert.Equal(HttpStatusCode.OK, foundCrop.StatusCode);
        Assert.Equal(cropId, Assert.Single((await foundCrop.Content.ReadFromJsonAsync<JsonElement>())
            .EnumerateArray()).GetProperty("id").GetGuid());
        using var finishedSetup = await GetOrganizationsAsync(browser, $"/{orgA}/setup", alice);
        Assert.Equal(HttpStatusCode.OK, finishedSetup.StatusCode);
        Assert.Empty((await finishedSetup.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("missingSteps").EnumerateArray());
        using var otherOrgFarm = await GetOrganizationsAsync(browser, $"/{orgB}/farms/{farmId}", colleague);
        Assert.Equal(HttpStatusCode.NotFound, otherOrgFarm.StatusCode);
        using var memberWithoutFarmAccess = await GetOrganizationsAsync(browser, $"/{orgB}/farms", alice);
        Assert.Equal(HttpStatusCode.Forbidden, memberWithoutFarmAccess.StatusCode);
        using var list = await GetOrganizationsAsync(browser, "", alice);
        Assert.Collection((await list.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray(),
            a => Assert.Equal("admin", a.GetProperty("role").GetString()),
            b => Assert.Equal("member", b.GetProperty("role").GetString()));
        using var forbidden = await GetOrganizationsAsync(browser, $"/{orgB}/memberships", alice);
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        using var wrongScope = await GetOrganizationsAsync(browser, $"/{orgA}/memberships/{bMember}", alice);
        Assert.Equal(HttpStatusCode.NotFound, wrongScope.StatusCode);
        using var wrongWrite = await SendOrganizationAsync(browser, HttpMethod.Put, $"/{orgA}/memberships/{bMember}/role",
            alice, new { role = "admin" });
        Assert.Equal(HttpStatusCode.NotFound, wrongWrite.StatusCode);
        using var unchanged = await GetOrganizationsAsync(browser, $"/{orgB}/memberships/{bMember}", colleague);
        Assert.Equal("member", (await unchanged.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("role").GetString());
        var farmB = Assert.IsType<Guid>(await createFarm.ExecuteScalarAsync());
        await using var provisionManager = new NpgsqlCommand("""
            UPDATE public.membresias_organizacion SET rol_id = (SELECT id FROM public.roles WHERE codigo = 'farm_manager')
             WHERE organizacion_id = @org AND id = @member;
            """, owner);
        provisionManager.Parameters.AddWithValue("org", Guid.Parse(orgB!));
        provisionManager.Parameters.AddWithValue("member", Guid.Parse(bMember!));
        Assert.Equal(1, await provisionManager.ExecuteNonQueryAsync());
        var scopesPath = $"/{orgB}/memberships/{bMember}/farm-scopes";
        using var unassigned = await GetOrganizationsAsync(browser, $"/{orgB}/farms/{farmB}", alice);
        Assert.Equal(HttpStatusCode.NotFound, unassigned.StatusCode);
        var assignment = new { version = 0, farms = new[] { new { farmId = farmB, canReopen = true } } };
        using var crossScope = await SendOrganizationAsync(browser, HttpMethod.Put, scopesPath, colleague,
            new { version = 0, farms = new[] { new { farmId, canReopen = true } } });
        Assert.Equal(HttpStatusCode.NotFound, crossScope.StatusCode);
        using var assigned = await SendOrganizationAsync(browser, HttpMethod.Put, scopesPath, colleague, assignment);
        Assert.Equal(HttpStatusCode.OK, assigned.StatusCode);
        Assert.Equal(1, (await assigned.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("version").GetInt32());
        using var stale = await SendOrganizationAsync(browser, HttpMethod.Put, scopesPath, colleague, assignment);
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        using var assignedAccess = await GetOrganizationsAsync(browser, $"/{orgB}/farms/{farmB}", alice);
        Assert.Equal(HttpStatusCode.OK, assignedAccess.StatusCode);
        using var assignedSetup = await GetOrganizationsAsync(browser, $"/{orgB}/setup", alice);
        Assert.Equal(HttpStatusCode.OK, assignedSetup.StatusCode);
        Assert.DoesNotContain("farm", (await assignedSetup.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("missingSteps").EnumerateArray().Select(step => step.GetString()));
        await using var scopeAudit = new NpgsqlCommand("""
            SELECT count(*) FROM public.auditoria_alcances_finca
             WHERE membresia_id = @member AND usuario_actor_id = @actor AND version_nueva = 1
               AND permisos_anteriores = '[]'::jsonb AND permisos_nuevos->0->>'canReopen' = 'true';
            """, owner);
        scopeAudit.Parameters.AddWithValue("member", Guid.Parse(bMember!));
        scopeAudit.Parameters.AddWithValue("actor", colleagueId);
        Assert.Equal(1L, await scopeAudit.ExecuteScalarAsync());
        using var promoted = await SendOrganizationAsync(browser, HttpMethod.Put, $"/{orgB}/memberships/{bMember}/role",
            colleague, new { role = "admin" });
        Assert.Equal(HttpStatusCode.OK, promoted.StatusCode);
        using var remove = await SendOrganizationAsync(browser, HttpMethod.Delete, $"/{orgB}/memberships/{bMember}", colleague);
        Assert.Equal(HttpStatusCode.NoContent, remove.StatusCode);
        using var inaccessible = await GetOrganizationsAsync(browser, $"/{orgB}", alice);
        Assert.Equal(HttpStatusCode.NotFound, inaccessible.StatusCode);
        using var revokedFarm = await GetOrganizationsAsync(browser, $"/{orgB}/farms/{farmB}", alice);
        Assert.Equal(HttpStatusCode.NotFound, revokedFarm.StatusCode);
        using var filtered = await GetOrganizationsAsync(browser, "", alice);
        Assert.Single((await filtered.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray());
        await using var audit = new NpgsqlCommand("""
            SELECT string_agg(accion, ',' ORDER BY fecha_ocurrencia,id)
            FROM public.auditoria_membresias WHERE membresia_id=@id
            """, owner);
        audit.Parameters.AddWithValue("id", Guid.Parse(bMember!));
        // The fake clock and UUIDv7 resolution can tie, so compare the set.
        var actions = Assert.IsType<string>(await audit.ExecuteScalarAsync()).Split(',');
        Assert.Equal(new[] {"cambio_rol", "creado", "desactivado"}, actions.Order(StringComparer.Ordinal));
        return orgA!;
    }

    private static async Task VerifyPersistentBuyersAsync(HttpClient browser, string orgA, string orgB,
        string alice, string colleague)
    {
        var path = $"/api/v1/organizations/{orgA}/buyers";
        var buyer = new { code = "mercado_qa", name = "Mercado QA", type = "minorista", active = true };
        const string key = "buy-qa-retry-key";
        using var created = await WriteBuyerAsync(HttpMethod.Post, path, buyer, "Idempotency-Key", key);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        Assert.Equal("\"1\"", created.Headers.ETag?.Tag);
        using var replay = await WriteBuyerAsync(HttpMethod.Post, path, buyer, "Idempotency-Key", key);
        Assert.Equal(HttpStatusCode.Created, replay.StatusCode);
        Assert.Equal(id, (await replay.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid());
        Assert.Equal(created.Headers.Location, replay.Headers.Location);
        using var reused = await WriteBuyerAsync(HttpMethod.Post, path, buyer with { name = "Otro" }, "Idempotency-Key", key);
        Assert.Equal(HttpStatusCode.Conflict, reused.StatusCode);
        using var foreign = await GetOrganizationsAsync(browser, $"/{orgB}/buyers/{id}", colleague);
        Assert.Equal(HttpStatusCode.NotFound, foreign.StatusCode);
        using var deactivated = await WriteBuyerAsync(HttpMethod.Put, $"{path}/{id}", buyer with { active = false }, "If-Match", "\"1\"");
        Assert.Equal(HttpStatusCode.OK, deactivated.StatusCode);
        Assert.Equal("\"2\"", deactivated.Headers.ETag?.Tag);
        using var stale = await WriteBuyerAsync(HttpMethod.Put, $"{path}/{id}", buyer, "If-Match", "\"1\"");
        Assert.Equal(HttpStatusCode.PreconditionFailed, stale.StatusCode);
        using var list = await GetOrganizationsAsync(browser, $"/{orgA}/buyers?active=true", alice);
        Assert.Equal(HttpStatusCode.OK, list.StatusCode);
        Assert.Empty((await list.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray());

        async Task<HttpResponseMessage> WriteBuyerAsync(HttpMethod method, string url, object body, string header, string value)
        {
            using var csrf = await SendAsync(browser, HttpMethod.Get, "/csrf", alice);
            var (cookie, token) = await ReadCsrfAsync(csrf);
            using var request = new HttpRequestMessage(method, url) { Content = JsonContent.Create(body) };
            request.Headers.Add("Cookie", alice + "; " + cookie);
            request.Headers.Add("X-CSRF-Token", token);
            request.Headers.Add(header, value);
            return await browser.SendAsync(request);
        }
    }

    private static async Task VerifyPersistentInventoryAsync(HttpClient browser, NpgsqlConnection owner,
        Guid orgA, Guid orgB, string alice, string colleague, Guid actor, Guid farm, Guid measure)
    {
        using var locations = await GetOrganizationsAsync(browser, $"/{orgA}/inventory/locations?farmId={farm}", alice);
        Assert.Equal(HttpStatusCode.OK, locations.StatusCode);
        Assert.Equal("Principal", Assert.Single((await locations.Content.ReadFromJsonAsync<JsonElement>())
            .EnumerateArray()).GetProperty("data").GetProperty("name").GetString());
        var itemBody = new { sku = "INSUMO-QA", name = "Insumo QA", type = "insumo", category = "general", unitId = measure };
        var itemPath = $"/api/v1/organizations/{orgA}/inventory/items";
        using var created = await CreateItemAsync();
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var itemId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        using var replay = await CreateItemAsync();
        Assert.Equal(HttpStatusCode.Created, replay.StatusCode);
        Assert.Equal(itemId, (await replay.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid());
        await using var seed = new NpgsqlCommand("""
            WITH location AS (
                INSERT INTO public.ubicaciones_inventario (organizacion_id, finca_id, codigo, nombre, creado_por_usuario_id)
                VALUES (@org, @farm, 'almacen_qa', 'Almacén QA', @actor) RETURNING id
            )
            INSERT INTO public.saldos_inventario
                (organizacion_id, articulo_catalogo_id, ubicacion_id, unidad_medida_id, cantidad_existencia, cantidad_reservada)
            SELECT @org, @item, location.id, @measure, 10, 3 FROM location;
            """, owner);
        seed.Parameters.AddWithValue("org", orgA);
        seed.Parameters.AddWithValue("farm", farm);
        seed.Parameters.AddWithValue("actor", actor);
        seed.Parameters.AddWithValue("measure", measure);
        seed.Parameters.AddWithValue("item", itemId);
        await seed.ExecuteNonQueryAsync();

        using var items = await GetOrganizationsAsync(browser, $"/{orgA}/inventory/items", alice);
        Assert.Equal(HttpStatusCode.OK, items.StatusCode);
        var item = Assert.Single((await items.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray());
        Assert.Equal("INSUMO-QA", item.GetProperty("data").GetProperty("sku").GetString());
        using var balances = await GetOrganizationsAsync(browser, $"/{orgA}/inventory/balances?farmId={farm}", alice);
        Assert.Equal(HttpStatusCode.OK, balances.StatusCode);
        var balance = Assert.Single((await balances.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray());
        Assert.Equal(7, balance.GetProperty("available").GetDecimal());
        var location = balance.GetProperty("locationId").GetGuid();
        using var readLocation = await GetOrganizationsAsync(browser, $"/{orgA}/inventory/locations/{location}", alice);
        Assert.Equal(HttpStatusCode.OK, readLocation.StatusCode);
        using var outsideLocation = await GetOrganizationsAsync(browser, $"/{orgB}/inventory/locations/{location}", colleague);
        Assert.Equal(HttpStatusCode.NotFound, outsideLocation.StatusCode);
        using var outsideBalance = await GetOrganizationsAsync(browser, $"/{orgB}/inventory/balances?farmId={farm}", colleague);
        Assert.Equal(HttpStatusCode.NotFound, outsideBalance.StatusCode);

        async Task<HttpResponseMessage> CreateItemAsync()
        {
            using var csrf = await SendAsync(browser, HttpMethod.Get, "/csrf", alice);
            var (cookie, token) = await ReadCsrfAsync(csrf);
            using var request = new HttpRequestMessage(HttpMethod.Post, itemPath) { Content = JsonContent.Create(itemBody) };
            request.Headers.Add("Cookie", alice + "; " + cookie);
            request.Headers.Add("X-CSRF-Token", token);
            request.Headers.Add("Idempotency-Key", "stock-item-qa-replay");
            return await browser.SendAsync(request);
        }
    }

    private static async Task<WebApplication> StartPostgresIdentityAsync(
        string connection, TimeProvider clock, IDataProtectionProvider protection)
    {
        var builder = ApiHost.CreateBuilder(
            ["--PostgresIdentity:Enabled=true", $"--ConnectionStrings:Everfield={connection}"], "Testing");
        builder.Services.AddSingleton(clock);
        builder.Services.AddSingleton(protection);
        builder.WebHost.UseTestServer();
        var application = builder.Build();
        ApiHost.Configure(application);
        await application.StartAsync();
        return application;
    }

    [Fact]
    public async Task OrganizationMembershipChangesUseCurrentScopedPermissionsAndAreAudited()
    {
        await using var app = await StartIntegrationAsync("Development", TestPassword);
        using var client = app.GetTestClient();
        client.BaseAddress = new Uri("https://localhost");
        var producer = await LoginAsync(client, "productor.demo");
        var administrator = await LoginAsync(client, "administrador.demo");
        var empty = await LoginAsync(client, "sin-organizaciones.demo");
        var input = new { userId = "user-2", role = "member" };

        using var unauthenticated = await client.GetAsync("/api/v1/organizations/org-1/memberships");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthenticated.StatusCode);
        using var noCsrf = await SendOrganizationAsync(client, HttpMethod.Post, "/org-1/memberships", producer,
            input, includeCsrf: false);
        Assert.Equal(HttpStatusCode.BadRequest, noCsrf.StatusCode);
        using var forbidden = await SendOrganizationAsync(client, HttpMethod.Post, "/org-2/memberships", producer, input);
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        Assert.Equal("application/problem+json", forbidden.Content.Headers.ContentType?.MediaType);

        using var added = await SendOrganizationAsync(client, HttpMethod.Post, "/org-1/memberships", producer, input);
        Assert.Equal(HttpStatusCode.Created, added.StatusCode);
        var id = (await added.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString();
        Assert.Equal($"/api/v1/organizations/org-1/memberships/{id}", added.Headers.Location?.OriginalString);
        using var changed = await SendOrganizationAsync(client, HttpMethod.Put,
            $"/org-1/memberships/{id}/role", producer, new { role = "admin" });
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        Assert.Equal("admin", (await changed.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("role").GetString());
        using var before = await GetOrganizationsAsync(client, "/org-1", empty);
        Assert.Equal(HttpStatusCode.OK, before.StatusCode);
        using var deactivated = await SendOrganizationAsync(client, HttpMethod.Delete, $"/org-1/memberships/{id}", producer);
        Assert.Equal(HttpStatusCode.NoContent, deactivated.StatusCode);
        using var session = await SendAsync(client, HttpMethod.Get, "/session", empty);
        Assert.Equal(HttpStatusCode.OK, session.StatusCode);
        using var after = await GetOrganizationsAsync(client, "/org-1", empty);
        Assert.Equal(HttpStatusCode.NotFound, after.StatusCode);
        using var list = await GetOrganizationsAsync(client, "", empty);
        Assert.Empty((await list.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray());

        var audits = app.Services.GetRequiredService<DevelopmentOrganizations>().AuditSnapshot();
        Assert.Equal(new[] { "add", "changeRole", "deactivate" }, audits.Select(entry => entry.Action));
        Assert.All(audits, entry =>
        {
            Assert.Equal("org-1", entry.OrganizationId);
            Assert.Equal("user-1", entry.Actor);
            Assert.Equal(id, entry.MembershipId);
            Assert.NotEqual(default, entry.At);
            Assert.Equal(TimeSpan.Zero, entry.At.Offset);
        });

        // An already-issued cookie also observes a role change on its next request.
        using var promoted = await SendOrganizationAsync(client, HttpMethod.Put,
            "/org-2/memberships/membership-2/role", administrator, new { role = "admin" });
        Assert.Equal(HttpStatusCode.OK, promoted.StatusCode);
        using var nowAllowed = await GetOrganizationsAsync(client, "/org-2/memberships", producer);
        Assert.Equal(HttpStatusCode.OK, nowAllowed.StatusCode);
    }

    [Fact]
    public async Task OrganizationScopeHidesForeignOrganizationsAndResourcesWithoutChangingThem()
    {
        await using var app = await StartIntegrationAsync("Development", TestPassword);
        using var client = app.GetTestClient();
        client.BaseAddress = new Uri("https://localhost");
        var producer = await LoginAsync(client, "productor.demo");
        var administrator = await LoginAsync(client, "administrador.demo");
        using var foreignList = await GetOrganizationsAsync(client, "/org-1/memberships", administrator);
        using var foreignAdd = await SendOrganizationAsync(client, HttpMethod.Post, "/org-1/memberships", administrator,
            new { userId = "user-2", role = "member" });
        using var wrongScopeRead = await GetOrganizationsAsync(client, "/org-1/memberships/membership-2", producer);
        using var wrongScopeWrite = await SendOrganizationAsync(client, HttpMethod.Put,
            "/org-1/memberships/membership-2/role", producer, new { role = "admin" });
        using var wrongScopeDelete = await SendOrganizationAsync(client, HttpMethod.Delete,
            "/org-1/memberships/membership-2", producer);
        using var missingResource = await GetOrganizationsAsync(client, "/org-1/memberships/missing", producer);
        using var inactiveOrganization = await GetOrganizationsAsync(client, "/org-inactive/memberships", producer);
        foreach (var denied in new[] { foreignList, foreignAdd, wrongScopeRead, wrongScopeWrite, wrongScopeDelete,
                     missingResource, inactiveOrganization })
        {
            Assert.Equal(HttpStatusCode.NotFound, denied.StatusCode);
            var problem = await denied.Content.ReadFromJsonAsync<JsonElement>();
            Assert.False(problem.TryGetProperty("userId", out _));
            Assert.False(problem.TryGetProperty("role", out _));
        }
        using var foreign = await GetOrganizationsAsync(client, "/org-2/memberships/membership-2", administrator);
        var unchanged = await foreign.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("member", unchanged.GetProperty("role").GetString());
        Assert.True(unchanged.GetProperty("active").GetBoolean());
        Assert.Empty(app.Services.GetRequiredService<DevelopmentOrganizations>().AuditSnapshot());
    }

    [Fact]
    public async Task GeneratedOpenApiDocumentsMembershipOperations()
    {
        await using var app = await StartIntegrationAsync("Development", TestPassword);
        using var client = app.GetTestClient();
        var document = await client.GetFromJsonAsync<JsonElement>("/openapi/v1.json");
        const string memberships = "/api/v1/organizations/{organizationId}/memberships";
        var paths = document.GetProperty("paths");
        foreach (var (path, method, status) in new[]
                 {
                     (memberships, "get", "200"), (memberships, "post", "201"),
                     (memberships + "/{membershipId}", "get", "200"),
                     (memberships + "/{membershipId}", "delete", "204"),
                     (memberships + "/{membershipId}/role", "put", "200")
                 })
        {
            var operation = paths.GetProperty(path).GetProperty(method);
            var responses = operation.GetProperty("responses");
            foreach (var code in new[] { status, "401", "403", "404" })
                Assert.True(responses.TryGetProperty(code, out _), $"{method} {path}: {code}");
            var security = Assert.Single(operation.GetProperty("security").EnumerateArray());
            Assert.True(security.TryGetProperty("sessionCookie", out _));
            if (method != "get")
            {
                Assert.True(security.TryGetProperty("csrfCookie", out _));
                Assert.Contains(operation.GetProperty("parameters").EnumerateArray(),
                    parameter => parameter.GetProperty("name").GetString() == "X-CSRF-Token"
                                 && parameter.GetProperty("required").GetBoolean());
            }
        }
    }

    [Fact]
    public async Task DevelopmentHostSupportsTheFrontendFlow()
    {
        await using var app = await StartIntegrationAsync("Development", TestPassword);
        using var client = app.GetTestClient();
        client.BaseAddress = new Uri("https://localhost");

        using var unauthenticated = await client.GetAsync("/api/v1/organizations");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthenticated.StatusCode);
        Assert.Equal("application/problem+json", unauthenticated.Content.Headers.ContentType?.MediaType);

        var producer = await LoginAsync(client, "productor.demo");
        using var list = await GetOrganizationsAsync(client, "", producer);
        var organizations = await list.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Collection(organizations.EnumerateArray(),
            organization => Assert.Equal("admin", organization.GetProperty("role").GetString()),
            organization => Assert.Equal("member", organization.GetProperty("role").GetString()));
        using var detail = await GetOrganizationsAsync(client, "/org-2", producer);
        Assert.Equal("org-2", (await detail.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString());

        var emptyAccount = await LoginAsync(client, "sin-organizaciones.demo");
        using var emptyList = await GetOrganizationsAsync(client, "", emptyAccount);
        Assert.Equal(0, (await emptyList.Content.ReadFromJsonAsync<JsonElement>()).GetArrayLength());
        using var unavailable = await GetOrganizationsAsync(client, "/org-2", emptyAccount);
        using var missing = await GetOrganizationsAsync(client, "/missing", emptyAccount);
        Assert.Equal(HttpStatusCode.NotFound, unavailable.StatusCode);
        Assert.Equal(unavailable.StatusCode, missing.StatusCode);
        Assert.Equal("application/problem+json", unavailable.Content.Headers.ContentType?.MediaType);
        Assert.False(string.IsNullOrEmpty((await unavailable.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("traceId").GetString()));

        using var csrf = await SendAsync(client, HttpMethod.Get, "/csrf", producer);
        var (csrfCookie, token) = await ReadCsrfAsync(csrf);
        using var logout = await SendAsync(client, HttpMethod.Post, "/logout", producer + "; " + csrfCookie, token);
        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        using var revoked = await GetOrganizationsAsync(client, "", producer);
        Assert.Equal(HttpStatusCode.Unauthorized, revoked.StatusCode);

        var openApi = await client.GetFromJsonAsync<JsonElement>("/openapi/v1.json");
        var paths = openApi.GetProperty("paths");
        foreach (var path in new[] { "/identity/csrf", "/identity/login", "/identity/session", "/identity/logout",
                     "/organizations", "/organizations/{organizationId}" })
        {
            Assert.True(paths.TryGetProperty("/api/v1" + path, out _), path);
        }
    }

    [Theory]
    [InlineData("Development", null)]
    [InlineData("Production", TestPassword)]
    public async Task DemoRoutesRequireDevelopmentAndExplicitConfiguration(string environment, string? password)
    {
        await using var app = await StartIntegrationAsync(environment, password);
        using var client = app.GetTestClient();
        using var organization = await client.GetAsync("/api/v1/organizations");
        using var identity = await client.GetAsync(BasePath + "/csrf");
        Assert.Equal(HttpStatusCode.NotFound, organization.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, identity.StatusCode);
    }

    [Fact]
    public async Task LogoutRevokesPreviouslyIssuedCookie()
    {
        var accounts = new TestAccounts();
        await using var app = await StartAsync(accounts);
        using var client = app.GetTestClient();
        client.BaseAddress = new Uri("https://localhost");
        using var anonymous = await client.GetAsync(BasePath + "/session");
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        var cookie = await LoginAsync(client);
        using var session = await SendAsync(client, HttpMethod.Get, "/session", cookie);
        Assert.Equal("user-1", (await session.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("userId").GetString());

        using var csrf = await SendAsync(client, HttpMethod.Get, "/csrf", cookie);
        var (csrfCookie, token) = await ReadCsrfAsync(csrf);
        using var denied = await SendAsync(client, HttpMethod.Post, "/logout", cookie);
        Assert.Equal(HttpStatusCode.BadRequest, denied.StatusCode);
        using var logout = await SendAsync(client, HttpMethod.Post, "/logout", cookie + "; " + csrfCookie, token);
        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        using var revoked = await SendAsync(client, HttpMethod.Get, "/session", cookie);
        Assert.Equal(HttpStatusCode.Unauthorized, revoked.StatusCode);
    }

    [Fact]
    public async Task ExpiredAndDisabledSessionsAreRejected()
    {
        var accounts = new TestAccounts();
        var clock = new TestClock();
        await using var app = await StartAsync(accounts, clock);
        using var client = app.GetTestClient();
        client.BaseAddress = new Uri("https://localhost");

        var oldCookie = await LoginAsync(client);
        clock.Now = clock.Now.AddHours(9);
        using var expired = await SendAsync(client, HttpMethod.Get, "/session", oldCookie);
        Assert.Equal(HttpStatusCode.Unauthorized, expired.StatusCode);

        var cookie = await LoginAsync(client);
        accounts.Enabled = false;
        using var disabled = await SendAsync(client, HttpMethod.Get, "/session", cookie);
        Assert.Equal(HttpStatusCode.Unauthorized, disabled.StatusCode);
    }

    [Fact]
    public async Task LoginRequiresCsrfAndRejectsInvalidCredentialsGenerically()
    {
        await using var app = await StartAsync(new TestAccounts());
        using var client = app.GetTestClient();
        client.BaseAddress = new Uri("https://localhost");
        var login = new { username = "tester", password = "incorrect" };

        using var noToken = await SendAsync(client, HttpMethod.Post, "/login", body: login);
        Assert.Equal(HttpStatusCode.BadRequest, noToken.StatusCode);

        using var csrf = await SendAsync(client, HttpMethod.Get, "/csrf");
        var (cookie, token) = await ReadCsrfAsync(csrf);
        foreach (var username in new[] { "tester", "unknown" })
        {
            using var denied = await SendAsync(client, HttpMethod.Post, "/login", cookie, token,
                new { username, login.password });
            Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);
            Assert.Equal("Invalid credentials.", (await denied.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("detail").GetString());
            Assert.False(denied.Headers.Contains("Set-Cookie"));
        }
    }

    private static async Task<WebApplication> StartAsync(TestAccounts accounts, TestClock? clock = null)
    {
        var builder = ApiHost.CreateBuilder([], "Testing");
        builder.WebHost.UseTestServer();
        builder.Services.AddSingleton<IIdentityAccounts>(accounts);
        builder.Services.AddSingleton<ITicketStore, TestTicketStore>();
        builder.Services.AddIdentitySessions();
        if (clock is not null)
            builder.Services.PostConfigureAll<CookieAuthenticationOptions>(options => options.TimeProvider = clock);

        var app = builder.Build();
        ApiHost.Configure(app);
        app.UseRateLimiter();
        app.MapIdentitySessions();
        await app.StartAsync();
        return app;
    }

    private sealed class TestAccounts : IIdentityAccounts
    {
        public bool Enabled { get; set; } = true;
        public Task<VerifiedAccount?> VerifyAsync(string username, string password, CancellationToken cancellationToken) =>
            Task.FromResult<VerifiedAccount?>(Enabled && username == "tester" && password == "test-only-password" ? new("user-1") : null);
        public Task<bool> IsEnabledAsync(string userId, CancellationToken cancellationToken) =>
            Task.FromResult(Enabled && userId == "user-1");
    }

    private sealed class TestClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class TestTicketStore : ITicketStore
    {
        private readonly ConcurrentDictionary<string, AuthenticationTicket> tickets = new();

        public Task<string> StoreAsync(AuthenticationTicket ticket)
        {
            var key = Guid.NewGuid().ToString("N");
            tickets[key] = ticket;
            return Task.FromResult(key);
        }

        public Task RenewAsync(string key, AuthenticationTicket ticket)
        {
            if (tickets.TryGetValue(key, out var current))
                tickets.TryUpdate(key, ticket, current);
            return Task.CompletedTask;
        }

        public Task<AuthenticationTicket?> RetrieveAsync(string key) =>
            Task.FromResult(tickets.GetValueOrDefault(key));

        public Task RemoveAsync(string key)
        {
            tickets.TryRemove(key, out _);
            return Task.CompletedTask;
        }
    }
}

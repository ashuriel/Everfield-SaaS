using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Everfield.Api.Infrastructure;
using Everfield.Api.Modules.Agriculture;
using Everfield.Api.Modules.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;

namespace Everfield.Api.Tests;

internal static class SessionClient
{
    internal const string BasePath = "/api/v1/identity";
    internal const string TestPassword = "test-only-password";

    internal static async Task<string> LoginAsync(HttpClient client, string username = "tester", string password = TestPassword)
    {
        using var csrf = await SendAsync(client, HttpMethod.Get, "/csrf");
        var (cookie, token) = await ReadCsrfAsync(csrf);
        using var response = await SendAsync(client, HttpMethod.Post, "/login", cookie, token,
            new { username, password });
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var header = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        Assert.Contains("; secure", header, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("; httponly", header, StringComparison.OrdinalIgnoreCase);
        return header.Split(';', 2)[0];
    }

    internal static async Task<HttpResponseMessage> GetOrganizationsAsync(HttpClient client, string path, string cookie)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/organizations" + path);
        request.Headers.Add("Cookie", cookie);
        return await client.SendAsync(request);
    }

    internal static async Task<HttpResponseMessage> SendOrganizationAsync(HttpClient client, HttpMethod method,
        string path, string cookie, object? body = null, bool includeCsrf = true)
    {
        using var request = new HttpRequestMessage(method, "/api/v1/organizations" + path);
        if (includeCsrf)
        {
            using var csrf = await SendAsync(client, HttpMethod.Get, "/csrf", cookie);
            var (csrfCookie, token) = await ReadCsrfAsync(csrf);
            cookie += "; " + csrfCookie;
            request.Headers.Add("X-CSRF-Token", token);
        }
        request.Headers.Add("Cookie", cookie);
        if (body is not null)
            request.Content = JsonContent.Create(body);
        return await client.SendAsync(request);
    }

    internal static async Task<WebApplication> StartIntegrationAsync(string environment, string? password,
        TimeProvider? agriculturalClock = null)
    {
        var builder = ApiHost.CreateBuilder(["--DevelopmentIntegration:Password=" + password], environment);
        if (agriculturalClock != null)
            builder.Services.AddSingleton<IAgriculturalSession>(services =>
                new DevelopmentAgriculture(services.GetRequiredService<DevelopmentOrganizations>(), agriculturalClock));
        builder.WebHost.UseTestServer();
        var app = builder.Build();
        ApiHost.Configure(app);
        await app.StartAsync();
        return app;
    }

    internal static async Task<(string Cookie, string Token)> ReadCsrfAsync(HttpResponseMessage response)
    {
        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie")).Split(';', 2)[0];
        var token = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;
        return (cookie, token);
    }

    internal static async Task<HttpResponseMessage> SendAsync(HttpClient client, HttpMethod method,
        string path, string? cookie = null, string? csrf = null, object? body = null)
    {
        using var request = new HttpRequestMessage(method, BasePath + path);
        if (cookie is not null)
            request.Headers.Add("Cookie", cookie);
        if (csrf is not null)
            request.Headers.Add("X-CSRF-Token", csrf);
        if (body is not null)
            request.Content = JsonContent.Create(body);
        return await client.SendAsync(request);
    }
}

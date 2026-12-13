using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Everfield.Api.Modules.Identity;

internal sealed class DevelopmentIntegration(string password) : IIdentityAccounts
{
    internal const string ProducerId = "user-1";
    internal const string EmptyAccountId = "user-2";
    internal const string AdministratorId = "user-3";
    internal static readonly IReadOnlyDictionary<string, (string Username, string DisplayName)> Profiles =
        new Dictionary<string, (string, string)>
        {
            [ProducerId] = ("productor.demo", "Productor demo"),
            [EmptyAccountId] = ("sin-organizaciones.demo", "Cuenta sin organización"),
            [AdministratorId] = ("administrador.demo", "Administrador demo")
        };

    internal static string? FindAccount(string? username) => Profiles.FirstOrDefault(pair =>
        string.Equals(pair.Value.Username, username?.Trim(), StringComparison.OrdinalIgnoreCase)).Key;

    private readonly byte[] passwordHash = SHA256.HashData(Encoding.UTF8.GetBytes(password));


    public static void Add(IServiceCollection services, string password)
    {
        if (password.Length is < 12 or > 256 || string.IsNullOrWhiteSpace(password))
        {
            throw new InvalidOperationException("The development password must contain 12 to 256 characters.");
        }
        services.AddSingleton(new DevelopmentIntegration(password));
        services.AddSingleton<IIdentityAccounts>(provider => provider.GetRequiredService<DevelopmentIntegration>());
        services.AddSingleton<ITicketStore, DevelopmentTicketStore>();
        services.AddSingleton<DevelopmentOrganizations>();
        services.AddIdentitySessions();
    }

    public Task<VerifiedAccount?> VerifyAsync(string username, string suppliedPassword, CancellationToken cancellationToken)
    {
        var matches = CryptographicOperations.FixedTimeEquals(
            passwordHash, SHA256.HashData(Encoding.UTF8.GetBytes(suppliedPassword)));
        return Task.FromResult<VerifiedAccount?>(matches ? username switch
        {
            "productor.demo" => new(ProducerId),
            "sin-organizaciones.demo" => new(EmptyAccountId),
            "administrador.demo" => new(AdministratorId),
            _ => null
        } : null);
    }

    public Task<bool> IsEnabledAsync(string userId, CancellationToken cancellationToken) =>
        Task.FromResult(AccountExists(userId));

    internal static bool AccountExists(string userId) =>
        userId is ProducerId or EmptyAccountId or AdministratorId;

    private sealed class DevelopmentTicketStore : ITicketStore, IDisposable
    {
        private readonly MemoryCache tickets = new(new MemoryCacheOptions { SizeLimit = 1024 });

        public Task<string> StoreAsync(AuthenticationTicket ticket)
        {
            var key = Guid.NewGuid().ToString("N");
            tickets.Set(key, ticket, new MemoryCacheEntryOptions
            {
                AbsoluteExpiration = ticket.Properties.ExpiresUtc,
                Size = 1
            });
            return Task.FromResult(key);
        }

        // Sliding expiration is disabled for this module.
        public Task RenewAsync(string key, AuthenticationTicket ticket) => Task.CompletedTask;

        public Task<AuthenticationTicket?> RetrieveAsync(string key) =>
            Task.FromResult(tickets.Get<AuthenticationTicket>(key));

        public Task RemoveAsync(string key)
        {
            tickets.Remove(key);
            return Task.CompletedTask;
        }

        public void Dispose() => tickets.Dispose();
    }
}

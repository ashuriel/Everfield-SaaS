using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Infrastructure.Persistence.Entities;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Identity;

internal sealed class PostgresTicketStore(
    IDbContextFactory<EverfieldDbContext> databases, IDataProtectionProvider protection, TimeProvider clock)
    : ITicketStore
{
    private readonly IDataProtector protector = protection.CreateProtector("Everfield.PostgresSessionTicket.v1");

    public async Task<string> StoreAsync(AuthenticationTicket ticket)
    {
        var key = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var now = clock.GetUtcNow();
        var expires = Expiration(ticket, now.AddHours(8));
        var userId = Guid.Parse(ticket.Principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
        await using var database = await databases.CreateDbContextAsync();
        database.UserSessions.Add(new UserSession
        {
            Id = Guid.CreateVersion7(),
            UsuarioId = userId,
            HashToken = Hash(key),
            TicketSesion = Protect(ticket),
            FechaCreacion = now.UtcDateTime,
            FechaExpiracion = expires.UtcDateTime
        });
        await database.SaveChangesAsync();
        return key;
    }

    public async Task<AuthenticationTicket?> RetrieveAsync(string key)
    {
        var hash = Hash(key);
        var now = clock.GetUtcNow().UtcDateTime;
        await using var database = await databases.CreateDbContextAsync();
        var session = await database.UserSessions
            .Where(item => item.HashToken == hash && item.FechaRevocacion == null && item.FechaExpiracion > now &&
                item.User.Estado == UserState.Active && !item.User.MfaHabilitado)
            .Select(item => new { item.TicketSesion, item.User.SelloSeguridad })
            .SingleOrDefaultAsync();
        if (session is null)
            return null;

        try
        {
            var ticket = TicketSerializer.Default.Deserialize(protector.Unprotect(session.TicketSesion));
            return ticket?.Principal.FindFirstValue(IdentitySessions.SecurityStampClaim) == session.SelloSeguridad
                ? ticket : null;
        }
        catch (CryptographicException)
        {
            return null;
        }
    }

    public async Task RenewAsync(string key, AuthenticationTicket ticket)
    {
        var hash = Hash(key);
        var now = clock.GetUtcNow().UtcDateTime;
        await using var database = await databases.CreateDbContextAsync();
        var active = database.UserSessions.Where(item =>
            item.HashToken == hash && item.FechaRevocacion == null && item.FechaExpiracion > now);
        var created = await active.Select(item => (DateTime?)item.FechaCreacion).SingleOrDefaultAsync();
        if (created is null)
            return;

        var expires = Expiration(ticket, new DateTimeOffset(created.Value).AddHours(8)).UtcDateTime;
        var protectedTicket = Protect(ticket);
        await active.ExecuteUpdateAsync(update => update
            .SetProperty(item => item.TicketSesion, protectedTicket)
            .SetProperty(item => item.FechaExpiracion, expires)
            .SetProperty(item => item.FechaUltimaRenovacion, now));
    }

    public async Task RemoveAsync(string key)
    {
        var hash = Hash(key);
        var now = clock.GetUtcNow().UtcDateTime;
        await using var database = await databases.CreateDbContextAsync();
        await database.UserSessions.Where(item =>
                item.HashToken == hash && item.FechaRevocacion == null && item.FechaExpiracion > now)
            .ExecuteUpdateAsync(update => update
                .SetProperty(item => item.FechaRevocacion, now)
                .SetProperty(item => item.MotivoRevocacion, SessionRevocationReason.Logout));
    }

    private byte[] Protect(AuthenticationTicket ticket) => protector.Protect(TicketSerializer.Default.Serialize(ticket));
    private static byte[] Hash(string key) => SHA256.HashData(Encoding.UTF8.GetBytes(key));

    private static DateTimeOffset Expiration(AuthenticationTicket ticket, DateTimeOffset limit)
    {
        var expiration = ticket.Properties.ExpiresUtc is { } expires && expires < limit ? expires : limit;
        ticket.Properties.ExpiresUtc = expiration;
        return expiration;
    }
}

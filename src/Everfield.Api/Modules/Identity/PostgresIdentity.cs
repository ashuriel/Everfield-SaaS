using System.Security.Cryptography;
using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Infrastructure.Persistence.Entities;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Identity;

internal sealed class PostgresIdentity(
    EverfieldDbContext database, UserManager<User> users, TimeProvider clock) : IIdentityAccounts
{
    private static readonly string DummyHash = new PasswordHasher<User>()
        .HashPassword(new User(), Convert.ToHexString(RandomNumberGenerator.GetBytes(32)));

    internal static void Add(IServiceCollection services)
    {
        services.AddIdentityCore<User>(options => options.Password.RequiredLength = 12)
            .AddUserStore<PostgresUserStore>();
        services.AddScoped<IIdentityAccounts, PostgresIdentity>();
        services.AddSingleton<ITicketStore, PostgresTicketStore>();
        services.AddIdentitySessions();
    }

    public async Task<VerifiedAccount?> VerifyAsync(string username, string password, CancellationToken cancellationToken)
    {
        // Serialize credential checks for one account so parallel attempts cannot lose lockout increments.
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var user = await users.FindByNameAsync(username);
        if (user is null || user.Estado != UserState.Active || user.MfaHabilitado ||
            user.HashContrasena is null || await users.IsLockedOutAsync(user))
        {
            users.PasswordHasher.VerifyHashedPassword(user ?? new User(), DummyHash, password);
            return null;
        }

        var valid = await users.CheckPasswordAsync(user, password);
        if (!valid)
        {
            RequireSuccess(await users.AccessFailedAsync(user));
            await transaction.CommitAsync(cancellationToken);
            return null;
        }

        RequireSuccess(await users.ResetAccessFailedCountAsync(user));
        user.FechaUltimoAcceso = clock.GetUtcNow().UtcDateTime;
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new(user.Id.ToString(), user.SelloSeguridad);
    }

    public Task<bool> IsEnabledAsync(string userId, CancellationToken cancellationToken) =>
        Guid.TryParse(userId, out var id)
            ? database.Usuarios.AnyAsync(user => user.Id == id && user.Estado == UserState.Active, cancellationToken)
            : Task.FromResult(false);

    private static void RequireSuccess(IdentityResult result)
    {
        if (!result.Succeeded)
            throw new InvalidOperationException("Unable to update the account authentication state.");
    }
}

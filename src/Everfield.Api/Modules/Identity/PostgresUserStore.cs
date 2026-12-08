using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Infrastructure.Persistence.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Everfield.Api.Modules.Identity;

internal sealed class PostgresUserStore(EverfieldDbContext database, TimeProvider clock) :
    IUserPasswordStore<User>, IUserLockoutStore<User>, IUserSecurityStampStore<User>,
    IUserEmailStore<User>, IUserTwoFactorStore<User>
{
    public async Task<IdentityResult> CreateAsync(User user, CancellationToken cancellationToken)
    {
        database.Usuarios.Add(user);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
            return IdentityResult.Success;
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException
               { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "uq_usuarios__nombre_usuario_normalizado" })
        {
            database.Entry(user).State = EntityState.Detached;
            return IdentityResult.Failed(new IdentityErrorDescriber().DuplicateUserName(user.NombreUsuario));
        }
    }

    public async Task<IdentityResult> UpdateAsync(User user, CancellationToken cancellationToken)
    {
        database.ChangeTracker.DetectChanges();
        var entry = database.Entry(user);
        SessionRevocationReason? reason = entry.Property(item => item.Estado).IsModified && user.Estado == UserState.Disabled
            ? SessionRevocationReason.UserDisabled
            : entry.Property(item => item.HashContrasena).IsModified ? SessionRevocationReason.PasswordChanged : null;
        if (reason == SessionRevocationReason.UserDisabled)
            user.SelloSeguridad = Guid.NewGuid().ToString("N");

        await using var transaction = reason.HasValue && database.Database.CurrentTransaction is null
            ? await database.Database.BeginTransactionAsync(cancellationToken) : null;
        try
        {
            await database.SaveChangesAsync(cancellationToken);
            if (reason.HasValue)
            {
                var now = clock.GetUtcNow().UtcDateTime;
                await database.UserSessions.Where(session => session.UsuarioId == user.Id &&
                        session.FechaRevocacion == null && session.FechaExpiracion > now)
                    .ExecuteUpdateAsync(update => update
                        .SetProperty(session => session.FechaRevocacion, now)
                        .SetProperty(session => session.MotivoRevocacion, reason), cancellationToken);
            }
            if (transaction is not null)
                await transaction.CommitAsync(cancellationToken);
            return IdentityResult.Success;
        }
        catch (DbUpdateConcurrencyException) when (database.Database.CurrentTransaction is null || transaction is not null)
        {
            return IdentityResult.Failed(new IdentityErrorDescriber().ConcurrencyFailure());
        }
    }

    public Task<IdentityResult> DeleteAsync(User user, CancellationToken cancellationToken) =>
        Task.FromResult(IdentityResult.Failed(new IdentityError
        {
            Code = "AccountDeletionUnsupported",
            Description = "This store supports disabling accounts."
        }));

    public Task<User?> FindByIdAsync(string userId, CancellationToken cancellationToken) =>
        Guid.TryParse(userId, out var id)
            ? database.Usuarios.SingleOrDefaultAsync(user => user.Id == id, cancellationToken)
            : Task.FromResult<User?>(null);

    public Task<User?> FindByNameAsync(string normalizedUserName, CancellationToken cancellationToken) =>
        database.Database.CurrentTransaction is null
            ? database.Usuarios.SingleOrDefaultAsync(user => user.NombreUsuarioNormalizado == normalizedUserName, cancellationToken)
            : database.Usuarios.FromSql($"""
                SELECT * FROM public.usuarios WHERE nombre_usuario_normalizado = {normalizedUserName} FOR UPDATE
                """).SingleOrDefaultAsync(cancellationToken);

    public Task<string> GetUserIdAsync(User user, CancellationToken cancellationToken) => Task.FromResult(user.Id.ToString());
    public Task<string?> GetUserNameAsync(User user, CancellationToken cancellationToken) => Task.FromResult<string?>(user.NombreUsuario);
    public Task<string?> GetNormalizedUserNameAsync(User user, CancellationToken cancellationToken) => Task.FromResult<string?>(user.NombreUsuarioNormalizado);
    public Task SetUserNameAsync(User user, string? userName, CancellationToken cancellationToken)
    {
        user.NombreUsuario = userName ?? string.Empty;
        return Task.CompletedTask;
    }

    public Task SetNormalizedUserNameAsync(User user, string? normalizedName, CancellationToken cancellationToken)
    {
        user.NombreUsuarioNormalizado = normalizedName ?? string.Empty;
        return Task.CompletedTask;
    }

    public Task SetPasswordHashAsync(User user, string? passwordHash, CancellationToken cancellationToken)
    {
        user.HashContrasena = passwordHash;
        return Task.CompletedTask;
    }

    public Task<string?> GetPasswordHashAsync(User user, CancellationToken cancellationToken) => Task.FromResult(user.HashContrasena);
    public Task<bool> HasPasswordAsync(User user, CancellationToken cancellationToken) => Task.FromResult(user.HashContrasena is not null);
    public Task SetSecurityStampAsync(User user, string stamp, CancellationToken cancellationToken)
    {
        user.SelloSeguridad = stamp;
        return Task.CompletedTask;
    }

    public Task<string?> GetSecurityStampAsync(User user, CancellationToken cancellationToken) => Task.FromResult<string?>(user.SelloSeguridad);
    public Task<DateTimeOffset?> GetLockoutEndDateAsync(User user, CancellationToken cancellationToken) =>
        Task.FromResult(user.FinBloqueo is { } end ? (DateTimeOffset?)new DateTimeOffset(end) : null);

    public Task SetLockoutEndDateAsync(User user, DateTimeOffset? lockoutEnd, CancellationToken cancellationToken)
    {
        user.FinBloqueo = lockoutEnd?.UtcDateTime;
        return Task.CompletedTask;
    }

    public Task<int> IncrementAccessFailedCountAsync(User user, CancellationToken cancellationToken) =>
        Task.FromResult(++user.ConteoIntentosFallidos);

    public Task ResetAccessFailedCountAsync(User user, CancellationToken cancellationToken)
    {
        user.ConteoIntentosFallidos = 0;
        return Task.CompletedTask;
    }

    public Task<int> GetAccessFailedCountAsync(User user, CancellationToken cancellationToken) => Task.FromResult(user.ConteoIntentosFallidos);
    public Task<bool> GetLockoutEnabledAsync(User user, CancellationToken cancellationToken) => Task.FromResult(user.BloqueoHabilitado);
    public Task SetLockoutEnabledAsync(User user, bool enabled, CancellationToken cancellationToken)
    {
        user.BloqueoHabilitado = enabled;
        return Task.CompletedTask;
    }

    public Task SetEmailAsync(User user, string? email, CancellationToken cancellationToken)
    {
        user.Correo = email;
        return Task.CompletedTask;
    }

    public Task<string?> GetEmailAsync(User user, CancellationToken cancellationToken) => Task.FromResult(user.Correo);
    public Task<bool> GetEmailConfirmedAsync(User user, CancellationToken cancellationToken) => Task.FromResult(user.CorreoConfirmado);
    public Task SetEmailConfirmedAsync(User user, bool confirmed, CancellationToken cancellationToken)
    {
        user.CorreoConfirmado = confirmed;
        return Task.CompletedTask;
    }

    public Task<User?> FindByEmailAsync(string normalizedEmail, CancellationToken cancellationToken) =>
        database.Usuarios.SingleOrDefaultAsync(user => user.CorreoNormalizado == normalizedEmail, cancellationToken);

    public Task<string?> GetNormalizedEmailAsync(User user, CancellationToken cancellationToken) => Task.FromResult(user.CorreoNormalizado);
    public Task SetNormalizedEmailAsync(User user, string? normalizedEmail, CancellationToken cancellationToken)
    {
        user.CorreoNormalizado = normalizedEmail;
        return Task.CompletedTask;
    }

    public Task SetTwoFactorEnabledAsync(User user, bool enabled, CancellationToken cancellationToken)
    {
        user.MfaHabilitado = enabled;
        return Task.CompletedTask;
    }

    public Task<bool> GetTwoFactorEnabledAsync(User user, CancellationToken cancellationToken) => Task.FromResult(user.MfaHabilitado);
    public void Dispose() { }
}

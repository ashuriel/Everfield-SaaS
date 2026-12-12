using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Testcontainers.PostgreSql;

namespace Everfield.Api.Tests;

public sealed class PostgresMigrationTests
{
    [PostgresFact]
    public async Task InitialMigrationCreatesTheIdentitySchemaAndEnforcesTenantConstraints()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:17").WithDatabase("neondb").Build();
        await postgres.StartAsync();
        await using var owner = new NpgsqlConnection(postgres.GetConnectionString());
        await owner.OpenAsync();
        await PostgresTestRoles.BootstrapAsync(owner);
        await ExecuteAsync(owner, "SET ROLE migrador_bd;");

        var options = new DbContextOptionsBuilder<EverfieldDbContext>()
            .UseNpgsql(owner, pg => pg.SetPostgresVersion(17, 0)).Options;
        await using var db = new EverfieldDbContext(options);
        Assert.False(db.Database.HasPendingModelChanges());
        var migrator = db.GetService<IMigrator>();
        const string initialIdentity = "20261205214256_InitialIdentity";
        await db.Database.MigrateAsync(initialIdentity);
        Assert.Single(await db.Database.GetAppliedMigrationsAsync());
        await migrator.MigrateAsync(Migration.InitialDatabase);
        var script = migrator.GenerateScript(toMigration: initialIdentity,
            options: MigrationsSqlGenerationOptions.Idempotent);
        await ExecuteAsync(owner, script);
        await ExecuteAsync(owner, script);
        Assert.Equal(2, await db.Roles.CountAsync());

        await ExecuteAsync(owner, """
            RESET ROLE;
            SET ROLE app_ejecucion;
            INSERT INTO usuarios (id, nombre_usuario, nombre_usuario_normalizado, nombre_visible)
            VALUES ('00000000-0000-0000-0000-000000000001', 'tester', 'TESTER', 'Test User');
            INSERT INTO organizaciones (id, nombre, creado_por_usuario_id) VALUES
              ('00000000-0000-0000-0000-000000000002', 'A', '00000000-0000-0000-0000-000000000001'),
              ('00000000-0000-0000-0000-000000000003', 'B', '00000000-0000-0000-0000-000000000001');
            INSERT INTO membresias_organizacion (id, organizacion_id, usuario_id, rol_id, fecha_activacion)
            VALUES ('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000002',
                    '00000000-0000-0000-0000-000000000001', '0193a000-0000-7000-8000-000000000001', now());
            """);
        await AssertSqlStateAsync(owner, PostgresErrorCodes.UniqueViolation, """
            INSERT INTO membresias_organizacion (organizacion_id, usuario_id, rol_id, fecha_activacion)
            SELECT organizacion_id, usuario_id, rol_id, fecha_activacion FROM membresias_organizacion;
            """);
        await AssertSqlStateAsync(owner, PostgresErrorCodes.ForeignKeyViolation, """
            INSERT INTO auditoria_membresias (organizacion_id, membresia_id, usuario_actor_id, accion, estado_nuevo)
            SELECT '00000000-0000-0000-0000-000000000003', id, usuario_id, 'creado', estado
            FROM membresias_organizacion;
            """);
        await ExecuteAsync(owner, """
            BEGIN;
            UPDATE membresias_organizacion SET fecha_activacion = now();
            INSERT INTO auditoria_membresias (organizacion_id, membresia_id, usuario_actor_id, accion, estado_nuevo)
            SELECT organizacion_id, id, usuario_id, 'creado', estado FROM membresias_organizacion;
            ROLLBACK;
            """);
        Assert.Equal(1, (await db.Memberships.SingleAsync()).VersionFila);
        Assert.Empty(await db.AuditoriaMembresias.ToListAsync());
        var membership = await db.Memberships.SingleAsync();
        Assert.Equal(MembershipState.Active, membership.Estado);
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            membership.Estado = MembershipState.Inactive;
            membership.FechaDesactivacion = DateTime.UtcNow;
            db.AuditoriaMembresias.Add(new MembershipAudit
            {
                OrganizacionId = membership.OrganizacionId,
                MembresiaId = membership.Id,
                UsuarioActorId = membership.UsuarioId,
                Accion = MembershipAction.Deactivated,
                EstadoPrevio = MembershipState.Active,
                EstadoNuevo = MembershipState.Inactive
            });
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }
        Assert.Equal(2, membership.VersionFila);
        var audit = await db.AuditoriaMembresias.AsNoTracking().SingleAsync();
        Assert.Equal(MembershipAction.Deactivated, audit.Accion);
        Assert.Equal(MembershipState.Active, audit.EstadoPrevio);
        Assert.Equal(MembershipState.Inactive, audit.EstadoNuevo);
        await using var privileges = new NpgsqlCommand("""
            SELECT bool_or(has_function_privilege(current_user, signature, 'EXECUTE'))
            FROM (VALUES ('public.actualizar_fila()'), ('public.actualizar_fecha_modificacion()'),
                         ('public.impedir_mutacion()')) AS functions(signature);
            """, owner);
        Assert.Equal(false, await privileges.ExecuteScalarAsync());
        await AssertSqlStateAsync(owner, PostgresErrorCodes.InsufficientPrivilege,
            "UPDATE auditoria_membresias SET motivo = 'changed';");
        await AssertSqlStateAsync(owner, PostgresErrorCodes.InsufficientPrivilege,
            "DELETE FROM auditoria_membresias;");
        var invitation = new Membership
        {
            OrganizacionId = Guid.Parse("00000000-0000-0000-0000-000000000003"),
            UsuarioId = membership.UsuarioId,
            RolId = membership.RolId,
            Estado = MembershipState.Invited
        };
        db.Memberships.Add(invitation);
        await db.SaveChangesAsync();
        Assert.True(await db.Memberships.AsNoTracking().AnyAsync(
            item => item.Id == invitation.Id && item.Estado == MembershipState.Invited));

        await ExecuteAsync(owner, "RESET ROLE; SET ROLE migrador_bd;");
        await AssertSqlStateAsync(owner, PostgresErrorCodes.InsufficientPrivilege,
            "TRUNCATE auditoria_membresias;");
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }

    private static async Task AssertSqlStateAsync(NpgsqlConnection connection, string sqlState, string sql)
    {
        var error = await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(connection, sql));
        Assert.Equal(sqlState, error.SqlState);
    }

}

internal sealed class PostgresFactAttribute : FactAttribute
{
    public PostgresFactAttribute()
    {
        if (Environment.GetEnvironmentVariable("EVERFIELD_TEST_POSTGRES") != "1")
            Skip = "Set EVERFIELD_TEST_POSTGRES=1 with Docker running.";
    }
}

internal static class PostgresTestRoles
{
    public static async Task<(string Migrator, string Application)> BootstrapAsync(NpgsqlConnection owner)
    {
        var migrator = Guid.NewGuid().ToString("N");
        var application = Guid.NewGuid().ToString("N");
        var roles = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "00_roles_neon.sql"));
        await using var command = new NpgsqlCommand(roles, owner);
        await command.ExecuteNonQueryAsync();
        // Generated hexadecimal passwords are safe as SQL literals in these utility statements.
        command.CommandText = $"""
            ALTER ROLE migrador_bd LOGIN PASSWORD '{migrator}';
            ALTER ROLE app_ejecucion LOGIN PASSWORD '{application}';
            """;
        await command.ExecuteNonQueryAsync();
        return (migrator, application);
    }
}

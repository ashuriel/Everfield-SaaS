using Everfield.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Testcontainers.PostgreSql;

namespace Everfield.Api.Tests;

public sealed class FunctionalAlphaBaselineTests
{
    [PostgresFact]
    public async Task InitialMigrationSupportsRepeatableTwoOrganizationFixtures()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:17").WithDatabase("everfield_qa").Build();
        await postgres.StartAsync();
        await using var owner = new NpgsqlConnection(postgres.GetConnectionString());
        await owner.OpenAsync();
        var passwords = await PostgresTestRoles.BootstrapAsync(owner);
        var connection = new NpgsqlConnectionStringBuilder(postgres.GetConnectionString())
        {
            Username = "migrador_bd",
            Password = passwords.Migrator
        };
        var options = new DbContextOptionsBuilder<EverfieldDbContext>()
            .UseNpgsql(connection.ConnectionString, postgresOptions => postgresOptions.SetPostgresVersion(17, 0)).Options;
        await using var database = new EverfieldDbContext(options);
        await database.Database.MigrateAsync("20261205214256_InitialIdentity");
        Assert.Equal(new[] { "20261205214256_InitialIdentity" }, await database.Database.GetAppliedMigrationsAsync());

        connection.Username = "app_ejecucion";
        connection.Password = passwords.Application;
        await using var application = new NpgsqlConnection(connection.ConnectionString);
        await application.OpenAsync();
        await using var command = application.CreateCommand();
        command.CommandText = """
            SELECT array_agg(tablename::text ORDER BY tablename)
              FROM pg_tables WHERE schemaname = 'public' AND tablename <> '__EFMigrationsHistory';
            """;
        Assert.Equal(
            new[] { "auditoria_membresias", "membresias_organizacion", "organizaciones", "permisos",
                "permisos_rol", "roles", "sesiones_usuario", "usuarios" },
            Assert.IsType<string[]>(await command.ExecuteScalarAsync()));

        command.CommandText = TwoOrganizationSeed;
        await command.ExecuteNonQueryAsync();
        await command.ExecuteNonQueryAsync();

        command.CommandText = """
            SELECT array_agg(u.nombre_usuario || ':' || o.nombre || ':' || r.codigo
                             ORDER BY u.nombre_usuario, o.nombre)
              FROM public.membresias_organizacion m
              JOIN public.usuarios u ON u.id = m.usuario_id
              JOIN public.organizaciones o ON o.id = m.organizacion_id
              JOIN public.roles r ON r.id = m.rol_id
             WHERE m.estado = 'activo' AND o.estado = 'activo';
            """;
        Assert.Equal(new[] { "qa.alice:QA A:admin", "qa.alice:QA B:miembro", "qa.bob:QA B:admin" },
            Assert.IsType<string[]>(await command.ExecuteScalarAsync()));
    }

    private const string TwoOrganizationSeed = """
        INSERT INTO public.usuarios (id, nombre_usuario, nombre_usuario_normalizado, nombre_visible)
        VALUES ('00000000-0000-4000-8000-000000000001', 'qa.alice', 'QA.ALICE', 'QA Alice'),
               ('00000000-0000-4000-8000-000000000002', 'qa.bob', 'QA.BOB', 'QA Bob')
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO public.organizaciones (id, nombre, creado_por_usuario_id)
        VALUES ('00000000-0000-4000-8000-000000000011', 'QA A', '00000000-0000-4000-8000-000000000001'),
               ('00000000-0000-4000-8000-000000000012', 'QA B', '00000000-0000-4000-8000-000000000002')
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO public.membresias_organizacion (organizacion_id, usuario_id, rol_id, fecha_activacion)
        SELECT fixture.organization_id::uuid, fixture.user_id::uuid, role.id, now()
          FROM (VALUES
            ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'admin'),
            ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 'miembro'),
            ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000002', 'admin')
          ) AS fixture(organization_id, user_id, role_code)
          JOIN public.roles role ON role.codigo = fixture.role_code
        ON CONFLICT (organizacion_id, usuario_id) DO NOTHING;
        """;
}

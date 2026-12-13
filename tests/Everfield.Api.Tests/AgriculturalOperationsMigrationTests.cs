using Everfield.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Testcontainers.PostgreSql;

namespace Everfield.Api.Tests;

public sealed class AgriculturalOperationsMigrationTests
{
    private const string IdentityMigration = "20261205214256_InitialIdentity";
    private const string AgricultureMigration = "20261211200000_AgriculturalOperations";
    private const string HarvestExpectationMigration = "20261212090000_CycleHarvestExpectation";
    private const string ReferenceIntegrityMigration = "20261212100000_AgriculturalReferenceIntegrity";
    private const string FieldWorkResponsibleMigration = "20261212110000_FieldWorkResponsibleMember";
    private const string FarmScopeMigration = "20261212120000_FarmScopeAssignments";
    private const string TransactionKeysMigration = "20261212130000_TransactionIdempotencyKeys";
    private const string TransactionsMigration = "20261212140000_AgriculturalTransactions";
    private const string Fixtures = """
        INSERT INTO public.usuarios (id, nombre_usuario, nombre_usuario_normalizado, nombre_visible)
        VALUES ('00000000-0000-4000-8000-000000000001', 'qa.migracion', 'QA.MIGRACION', 'Existing QA user');
        INSERT INTO public.organizaciones (id, nombre, creado_por_usuario_id)
        VALUES ('00000000-0000-4000-8000-000000000011', 'Existing QA A', '00000000-0000-4000-8000-000000000001'),
               ('00000000-0000-4000-8000-000000000012', 'Existing QA B', '00000000-0000-4000-8000-000000000001');
        """;

    [PostgresFact]
    public Task InstallsFromEmptyAndCanRollBackToIdentity() => VerifyMigrationAsync(upgrading: false);

    [PostgresFact]
    public Task UpgradesIdentityAndPreservesExistingOrganizations() => VerifyMigrationAsync(upgrading: true);

    [PostgresFact]
    public async Task UpgradesTransactionSchemaAndRollsBackWithoutRemovingOrganizations()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:17").WithDatabase("everfield_qa").Build();
        await postgres.StartAsync();
        await using var owner = new NpgsqlConnection(postgres.GetConnectionString());
        await owner.OpenAsync();
        var passwords = await PostgresTestRoles.BootstrapAsync(owner);
        var connection = new NpgsqlConnectionStringBuilder(postgres.GetConnectionString())
        {
            Username = "migrador_bd", Password = passwords.Migrator
        };
        await using var migratorConnection = new NpgsqlConnection(connection.ConnectionString);
        await migratorConnection.OpenAsync();
        var options = new DbContextOptionsBuilder<EverfieldDbContext>()
            .UseNpgsql(migratorConnection, builder => builder.SetPostgresVersion(17, 0)).Options;
        await using var database = new EverfieldDbContext(options);
        await database.Database.MigrateAsync(TransactionKeysMigration);
        await ExecuteAsync(migratorConnection, Fixtures);
        var script = database.GetService<IMigrator>().GenerateScript(TransactionKeysMigration, TransactionsMigration,
            MigrationsSqlGenerationOptions.Idempotent);
        await ExecuteAsync(migratorConnection, script);
        await ExecuteAsync(migratorConnection, script);
        Assert.Contains(TransactionsMigration, await database.Database.GetAppliedMigrationsAsync());
        Assert.Equal(6L, await ScalarAsync(migratorConnection, """
            SELECT count(*) FROM pg_constraint WHERE convalidated AND conname IN (
                'fk_insumos_labor_articulo_catalogo_id', 'fk_insumos_labor_movimiento_inventario_id',
                'fk_insumos_labor_saldo', 'fk_detalles_venta_saldo', 'fk_costos_operativos_linea_labor',
                'ck_lotes_cosecha_disposicion_requerida');
            """));

        connection.Username = "app_ejecucion";
        connection.Password = passwords.Application;
        await using var application = new NpgsqlConnection(connection.ConnectionString);
        await application.OpenAsync();
        const string buyer = """
            INSERT INTO public.compradores (organizacion_id, codigo_comprador, nombre_visible, creado_por_usuario_id)
            VALUES ('00000000-0000-4000-8000-000000000011', 'comprador_qa', 'Comprador QA',
                    '00000000-0000-4000-8000-000000000001');
            """;
        await ExecuteAsync(application, buyer);
        await RejectAsync(application, PostgresErrorCodes.UniqueViolation, buyer);
        Assert.Equal(true, await ScalarAsync(application, """
            SELECT has_table_privilege(current_user, 'public.movimientos_inventario', 'INSERT')
               AND NOT has_table_privilege(current_user, 'public.movimientos_inventario', 'UPDATE')
               AND NOT has_table_privilege(current_user, 'public.movimientos_inventario', 'DELETE');
            """));
        const string auditMigration = "20261212150000_FarmScopeAudit";
        const string measuresMigration = "20261212160000_ProvisionOrganizationMeasures";
        await database.Database.MigrateAsync(auditMigration);
        var measuresScript = database.GetService<IMigrator>().GenerateScript(auditMigration, measuresMigration,
            MigrationsSqlGenerationOptions.Idempotent);
        await ExecuteAsync(migratorConnection, measuresScript);
        await ExecuteAsync(migratorConnection, measuresScript);
        Assert.Equal(18L, await ScalarAsync(application, "SELECT count(*) FROM public.unidades_medida;"));
        const string baseline = "20261212180000_ProvisionFarmStockLocations";
        await database.Database.MigrateAsync(baseline);
        var historyScript = database.GetService<IMigrator>().GenerateScript(baseline, "20261213090000_TransactionalHistory",
            MigrationsSqlGenerationOptions.Idempotent);
        await ExecuteAsync(migratorConnection, historyScript);
        await ExecuteAsync(migratorConnection, historyScript);
        Assert.Equal(true, await ScalarAsync(application, """
            SELECT has_table_privilege(current_user, 'public.eventos_transaccion', 'INSERT')
               AND NOT has_table_privilege(current_user, 'public.eventos_transaccion', 'UPDATE')
               AND NOT has_table_privilege(current_user, 'public.eventos_transaccion', 'DELETE');
            """));
        await application.CloseAsync();
        await database.Database.MigrateAsync(TransactionKeysMigration);
        Assert.Equal(true, await ScalarAsync(migratorConnection, "SELECT to_regclass('public.ventas') IS NULL;"));
        Assert.Equal(0L, await ScalarAsync(migratorConnection, """
            SELECT count(*) FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'insumos_labor' AND column_name = 'saldo_inventario_id';
            """));
        Assert.Equal(2, await database.Organizaciones.CountAsync());
    }

    [PostgresFact]
    public async Task LoadsRepeatableAgriculturalFixturesAndRejectsForeignReferences()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:17").WithDatabase("everfield_qa").Build();
        await postgres.StartAsync();
        await using var owner = new NpgsqlConnection(postgres.GetConnectionString());
        await owner.OpenAsync();
        var passwords = await PostgresTestRoles.BootstrapAsync(owner);
        var connection = new NpgsqlConnectionStringBuilder(postgres.GetConnectionString())
        {
            Username = "migrador_bd", Password = passwords.Migrator
        };
        var options = new DbContextOptionsBuilder<EverfieldDbContext>()
            .UseNpgsql(connection.ConnectionString, builder => builder.SetPostgresVersion(17, 0)).Options;
        await using var database = new EverfieldDbContext(options);
        await database.Database.MigrateAsync(AgricultureMigration);

        connection.Username = "app_ejecucion";
        connection.Password = passwords.Application;
        await using var application = new NpgsqlConnection(connection.ConnectionString);
        await application.OpenAsync();
        var seed = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Fixtures", "FunctionalAlphaOperations.sql"));
        await ExecuteAsync(application, seed);
        await ExecuteAsync(application, seed);
        await database.Database.MigrateAsync(HarvestExpectationMigration);
        var migrator = database.GetService<IMigrator>();
        var referenceUpgrade = migrator.GenerateScript(HarvestExpectationMigration, ReferenceIntegrityMigration,
            MigrationsSqlGenerationOptions.Idempotent);
        await using var migrationConnection = new NpgsqlConnection(database.Database.GetConnectionString());
        await migrationConnection.OpenAsync();
        await ExecuteAsync(migrationConnection, referenceUpgrade);
        await ExecuteAsync(migrationConnection, referenceUpgrade);
        await database.Database.MigrateAsync(FieldWorkResponsibleMigration);

        var applicationOptions = new DbContextOptionsBuilder<EverfieldDbContext>()
            .UseNpgsql(application, builder => builder.SetPostgresVersion(17, 0)).Options;
        await using (var agriculturalData = new EverfieldDbContext(applicationOptions))
        {
            var organizationId = Guid.Parse("00000000-0000-4000-8000-000000000102");
            var structure = await (
                from planting in agriculturalData.Set<AgriculturalCyclePlantingRow>()
                join cycleUnit in agriculturalData.Set<AgriculturalCycleUnitRow>()
                    on new { planting.OrganizationId, Id = planting.CycleUnitId }
                    equals new { cycleUnit.OrganizationId, cycleUnit.Id }
                join unit in agriculturalData.Set<AgriculturalProductionUnitRow>()
                    on new { cycleUnit.OrganizationId, Id = cycleUnit.ProductionUnitId }
                    equals new { unit.OrganizationId, unit.Id }
                join farm in agriculturalData.Set<AgriculturalFarmRow>()
                    on new { unit.OrganizationId, Id = unit.FarmId }
                    equals new { farm.OrganizationId, farm.Id }
                join crop in agriculturalData.Set<AgriculturalCropRow>()
                    on new { planting.OrganizationId, Id = planting.CropId }
                    equals new { crop.OrganizationId, crop.Id }
                join variety in agriculturalData.Set<AgriculturalCropVarietyRow>()
                    on new { planting.OrganizationId, planting.CropId, Id = planting.VarietyId }
                    equals new { variety.OrganizationId, variety.CropId, Id = (Guid?)variety.Id }
                where planting.OrganizationId == organizationId
                select new { Farm = farm, unit.UnitClass, crop.Code, Variety = variety.Code, planting.AllocatedArea }
            ).SingleAsync();
            Assert.Equal("Finca QA", structure.Farm.Name);
            Assert.Equal("fisica", structure.UnitClass);
            Assert.Equal("tomate_qa", structure.Code);
            Assert.Equal("variedad_qa", structure.Variety);
            Assert.Equal(2m, structure.AllocatedArea);
            var version = structure.Farm.Version;
            structure.Farm.Latitude = 19.2m;
            structure.Farm.Longitude = -70.5m;
            await agriculturalData.SaveChangesAsync();
            Assert.Equal(version + 1, structure.Farm.Version);

            var activity = await agriculturalData.Set<AgriculturalActivityRow>()
                .SingleAsync(row => row.OrganizationId == organizationId);
            var input = await agriculturalData.Set<AgriculturalActivityInputRow>()
                .SingleAsync(row => row.OrganizationId == organizationId && row.ActivityId == activity.Id);
            Assert.Null(activity.ProductionUnitId);
            Assert.NotNull(activity.CycleUnitId);
            Assert.Equal(12.5m, input.Quantity);
            Assert.Null(activity.ResponsibleUserId);
            activity.ResponsibleUserId = activity.ActorId;
            await agriculturalData.SaveChangesAsync();
            await agriculturalData.Entry(activity).ReloadAsync();
            Assert.Equal(activity.ActorId, activity.ResponsibleUserId);
            activity.ResponsibleUserId = Guid.Parse("00000000-0000-4000-8000-000000000201");
            var foreignMember = await Assert.ThrowsAsync<DbUpdateException>(() => agriculturalData.SaveChangesAsync());
            Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, Assert.IsType<PostgresException>(foreignMember.InnerException).SqlState);
            await agriculturalData.Entry(activity).ReloadAsync();

            var incident = new AgriculturalIncidentRow
            {
                OrganizationId = organizationId, CycleUnitId = activity.CycleUnitId, Kind = "otro",
                OccurredAt = DateTimeOffset.UtcNow, AuthorId = activity.ActorId, Description = "Nota QA"
            };
            var attachment = new AgriculturalAttachmentRow
            {
                OrganizationId = organizationId, Purpose = "evidencia", Container = "qa-evidencia",
                StorageKey = $"{organizationId}/qa.jpg", OriginalFileName = "qa.jpg",
                ContentType = "image/jpeg", SizeInBytes = 64, UploadedBy = activity.ActorId
            };
            agriculturalData.AddRange(incident, attachment, new AgriculturalActivityLaborRow
            {
                OrganizationId = organizationId, ActivityId = activity.Id, ParticipantName = "Cuadrilla QA",
                WorkerCount = 2, PersonHours = 4, TotalCost = 850, Currency = "DOP"
            });
            await agriculturalData.SaveChangesAsync();
            var evidence = new AgriculturalEvidenceRow
            {
                OrganizationId = organizationId, IncidentId = incident.Id, AttachmentId = attachment.Id,
                LinkedBy = activity.ActorId
            };
            agriculturalData.Add(evidence);
            await agriculturalData.SaveChangesAsync();

            agriculturalData.ChangeTracker.Clear();
            Assert.Equal(850m, await agriculturalData.Set<AgriculturalActivityLaborRow>()
                .Where(row => row.OrganizationId == organizationId && row.ActivityId == activity.Id)
                .Select(row => row.TotalCost).SingleAsync());
            var storedEvidence = await agriculturalData.Set<AgriculturalEvidenceRow>()
                .SingleAsync(row => row.OrganizationId == organizationId && row.Id == evidence.Id);
            Assert.Equal(incident.Id, storedEvidence.IncidentId);
            Assert.Equal(attachment.Id, storedEvidence.AttachmentId);
            agriculturalData.Add(new AgriculturalEvidenceRow
            {
                OrganizationId = organizationId, ActivityId = activity.Id, IncidentId = incident.Id,
                AttachmentId = attachment.Id, LinkedBy = activity.ActorId
            });
            var invalidEvidence = await Assert.ThrowsAsync<DbUpdateException>(() => agriculturalData.SaveChangesAsync());
            Assert.Equal(PostgresErrorCodes.CheckViolation, Assert.IsType<PostgresException>(invalidEvidence.InnerException).SqlState);
        }

        Assert.Equal(new[] { "qa.agro.100:QA Agrícola 100:admin", "qa.agro.100:QA Agrícola 200:miembro",
            "qa.agro.200:QA Agrícola 200:admin" }, Assert.IsType<string[]>(await ScalarAsync(application, """
            SELECT array_agg(u.nombre_usuario || ':' || o.nombre || ':' || r.codigo ORDER BY u.nombre_usuario, o.nombre)
              FROM public.membresias_organizacion m
              JOIN public.usuarios u ON u.id = m.usuario_id
              JOIN public.organizaciones o ON o.id = m.organizacion_id
              JOIN public.roles r ON r.id = m.rol_id
             WHERE m.estado = 'activo';
            """)));
        Assert.Equal(new[] { 9L, 9L }, Assert.IsType<long[]>(await ScalarAsync(application, """
            SELECT array_agg(units ORDER BY organizacion_id)
              FROM (SELECT organizacion_id, count(*) AS units FROM public.unidades_medida GROUP BY organizacion_id) catalogs;
            """)));
        const string trace = """
            SELECT array_agg(o.nombre || ':' || v.codigo || ':' || i.cantidad::text || ':' || medida.codigo ORDER BY o.nombre)
              FROM public.insumos_labor i
              JOIN public.labores_campo l ON (l.organizacion_id, l.id) = (i.organizacion_id, i.labor_campo_id)
              JOIN public.unidades_ciclo uc ON (uc.organizacion_id, uc.id) = (l.organizacion_id, l.unidad_ciclo_id)
              JOIN public.ciclos_produccion c ON (c.organizacion_id, c.id) = (uc.organizacion_id, uc.ciclo_produccion_id)
              JOIN public.unidades_productivas u ON (u.organizacion_id, u.id) = (uc.organizacion_id, uc.unidad_productiva_id)
              JOIN public.fincas f ON (f.organizacion_id, f.id) = (u.organizacion_id, u.finca_id)
              JOIN public.cultivos_unidad_ciclo cc ON (cc.organizacion_id, cc.unidad_ciclo_id) = (uc.organizacion_id, uc.id)
              JOIN public.variedades_cultivo v ON (v.organizacion_id, v.cultivo_id, v.id) =
                                                (cc.organizacion_id, cc.cultivo_id, cc.variedad_cultivo_id)
              JOIN public.organizaciones o ON o.id = i.organizacion_id
              JOIN public.unidades_medida medida ON (medida.organizacion_id, medida.id) = (i.organizacion_id, i.unidad_medida_id)
             WHERE c.estado = 'activo';
            """;
        var expected = new[] { "QA Agrícola 100:variedad_qa:12.5000:kg", "QA Agrícola 200:variedad_qa:12.5000:kg" };
        Assert.Equal(expected, Assert.IsType<string[]>(await ScalarAsync(application, trace)));

        await ExecuteAsync(application, """
            INSERT INTO public.fincas (id, organizacion_id, nombre, localidad, usuario_responsable_id)
            SELECT '00000000-0000-4000-8000-000000000111', organizacion_id, 'Segunda finca QA', localidad, usuario_responsable_id
              FROM public.fincas WHERE id='00000000-0000-4000-8000-000000000103';
            INSERT INTO public.cultivos (id, organizacion_id, codigo, nombre, unidad_produccion_id)
            SELECT '00000000-0000-4000-8000-000000000112', organizacion_id, 'segundo_cultivo', 'Segundo cultivo QA', unidad_produccion_id
              FROM public.cultivos WHERE id='00000000-0000-4000-8000-000000000105';
            """);
        await RejectAsync(application, PostgresErrorCodes.ForeignKeyViolation, """
            INSERT INTO public.unidades_productivas (organizacion_id, finca_id, unidad_padre_id, codigo, nombre, clase_unidad, tipo_unidad)
            VALUES ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000111',
                    '00000000-0000-4000-8000-000000000104', 'hija_ajena', 'Hija ajena', 'fisica', 'parcela');
            """);
        await RejectAsync(application, PostgresErrorCodes.ForeignKeyViolation, """
            UPDATE public.cultivos_unidad_ciclo SET cultivo_id='00000000-0000-4000-8000-000000000112'
             WHERE unidad_ciclo_id='00000000-0000-4000-8000-000000000108';
            """);
        await ExecuteAsync(application, """
            INSERT INTO public.cultivos_unidad_ciclo (organizacion_id, unidad_ciclo_id, cultivo_id)
            VALUES ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000108',
                    '00000000-0000-4000-8000-000000000112');
            """);
        await database.Database.MigrateAsync(FarmScopeMigration);
        await VerifyFarmScopeAsync(application, applicationOptions);
        await database.Database.MigrateAsync(TransactionKeysMigration);
        const string reserveKey = """
            INSERT INTO public.claves_idempotencia
                (organizacion_id, operacion, clave_idempotencia, hash_solicitud, solicitado_por_usuario_id, bloqueado_hasta)
            VALUES ('00000000-0000-4000-8000-000000000102', 'ventas.confirmar', repeat('k', 255),
                    decode(repeat('ab', 32), 'hex'), '00000000-0000-4000-8000-000000000101', now() + interval '1 minute');
            """;
        await ExecuteAsync(application, reserveKey);
        await RejectAsync(application, PostgresErrorCodes.UniqueViolation, reserveKey);
        await RejectAsync(application, PostgresErrorCodes.CheckViolation, reserveKey.Replace("repeat('k', 255)", "'bad,key,format'"));
        Assert.Equal(true, await ScalarAsync(application, """
            SELECT fecha_expiracion - fecha_creacion = interval '7 days' FROM public.claves_idempotencia;
            """));
        await RejectAsync(application, PostgresErrorCodes.InsufficientPrivilege, "DELETE FROM public.claves_idempotencia;");
        await database.Database.MigrateAsync(HarvestExpectationMigration);
        Assert.Equal(expected, Assert.IsType<string[]>(await ScalarAsync(application, trace)));
        await RejectAsync(application, PostgresErrorCodes.ForeignKeyViolation, """
            UPDATE public.insumos_labor SET labor_campo_id = '00000000-0000-4000-8000-000000000209'
             WHERE id = '00000000-0000-4000-8000-000000000110';
            """);
        await RejectAsync(application, PostgresErrorCodes.CheckViolation, """
            UPDATE public.insumos_labor SET cantidad = 0 WHERE id = '00000000-0000-4000-8000-000000000110';
            """);
        await RejectAsync(application, PostgresErrorCodes.CheckViolation, """
            UPDATE public.ciclos_produccion SET estado = 'suspendido' WHERE id = '00000000-0000-4000-8000-000000000107';
            """);
        Assert.Equal(expected, Assert.IsType<string[]>(await ScalarAsync(application, trace)));
        Assert.Equal(2L, await ScalarAsync(application, """
            SELECT count(*) FROM public.eventos_estado_ciclo e
              JOIN public.organizaciones o ON o.id = e.organizacion_id
             WHERE e.estado_anterior = 'planificado' AND e.estado_destino = 'activo'
               AND e.usuario_actor_id = o.creado_por_usuario_id;
            """));
    }

    private static async Task VerifyFarmScopeAsync(
        NpgsqlConnection application, DbContextOptions<EverfieldDbContext> options)
    {
        const string membership = """
            organizacion_id='00000000-0000-4000-8000-000000000102'
            AND usuario_id='00000000-0000-4000-8000-000000000101'
            """;
        await ExecuteAsync(application, $"""
            INSERT INTO public.alcances_finca_membresia (organizacion_id, membresia_id)
            SELECT organizacion_id, id FROM public.membresias_organizacion WHERE {membership};
            """);
        const string grant = """
            INSERT INTO public.permisos_finca_membresia (organizacion_id, membresia_id, finca_id, puede_reabrir)
            SELECT organizacion_id, membresia_id, '00000000-0000-4000-8000-000000000103', true
              FROM public.alcances_finca_membresia;
            """;
        await RejectAsync(application, PostgresErrorCodes.CheckViolation, grant);
        await ExecuteAsync(application, $"""
            UPDATE public.membresias_organizacion SET rol_id=(SELECT id FROM public.roles WHERE codigo='farm_manager')
             WHERE {membership};
            """);
        await RejectAsync(application, PostgresErrorCodes.ForeignKeyViolation, grant.Replace("000000000103", "000000000203"));
        await ExecuteAsync(application, grant);
        await using var data = new EverfieldDbContext(options);
        Assert.True((await data.Set<AgriculturalFarmGrantRow>().AsNoTracking().SingleAsync()).CanReopen);
        Assert.Equal(1, (await data.Set<AgriculturalFarmScopeRow>().AsNoTracking().SingleAsync()).Version);

        await ExecuteAsync(application, $"""
            UPDATE public.membresias_organizacion SET estado='inactivo', fecha_desactivacion=now()
             WHERE {membership};
            UPDATE public.membresias_organizacion SET estado='activo', fecha_desactivacion=NULL
             WHERE {membership};
            """);
        Assert.Empty(await data.Set<AgriculturalFarmGrantRow>().AsNoTracking().ToListAsync());
        Assert.Equal(2, (await data.Set<AgriculturalFarmScopeRow>().AsNoTracking().SingleAsync()).Version);
        await ExecuteAsync(application, grant);
        await ExecuteAsync(application, $"""
            UPDATE public.membresias_organizacion SET rol_id=(SELECT id FROM public.roles WHERE codigo='admin')
             WHERE {membership};
            """);
        Assert.Empty(await data.Set<AgriculturalFarmGrantRow>().AsNoTracking().ToListAsync());
        Assert.Equal(3, (await data.Set<AgriculturalFarmScopeRow>().AsNoTracking().SingleAsync()).Version);
    }

    private static async Task VerifyMigrationAsync(bool upgrading)
    {
        await using var postgres = new PostgreSqlBuilder("postgres:17").WithDatabase("everfield_qa").Build();
        await postgres.StartAsync();
        await using var owner = new NpgsqlConnection(postgres.GetConnectionString());
        await owner.OpenAsync();
        var passwords = await PostgresTestRoles.BootstrapAsync(owner);
        var connection = new NpgsqlConnectionStringBuilder(postgres.GetConnectionString())
        {
            Username = "migrador_bd", Password = passwords.Migrator
        };
        await using var migratorConnection = new NpgsqlConnection(connection.ConnectionString);
        await migratorConnection.OpenAsync();
        var options = new DbContextOptionsBuilder<EverfieldDbContext>()
            .UseNpgsql(migratorConnection, builder => builder.SetPostgresVersion(17, 0)).Options;
        await using var database = new EverfieldDbContext(options);
        var migrator = database.GetService<IMigrator>();

        if (upgrading)
        {
            await database.Database.MigrateAsync(IdentityMigration);
            await ExecuteAsync(migratorConnection, Fixtures);
        }
        var script = migrator.GenerateScript(upgrading ? IdentityMigration : Migration.InitialDatabase,
            AgricultureMigration, MigrationsSqlGenerationOptions.Idempotent);
        await ExecuteAsync(migratorConnection, script);
        await ExecuteAsync(migratorConnection, script);
        Assert.Equal(new[] { IdentityMigration, AgricultureMigration }, await database.Database.GetAppliedMigrationsAsync());
        Assert.Equal(upgrading ? 2 : 0, await database.Organizaciones.CountAsync());
        if (!upgrading)
            await ExecuteAsync(migratorConnection, Fixtures);

        connection.Username = "app_ejecucion";
        connection.Password = passwords.Application;
        await using var application = new NpgsqlConnection(connection.ConnectionString);
        await application.OpenAsync();
        Assert.Equal(25L, await ScalarAsync(application, """
            SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND tablename <> '__EFMigrationsHistory';
            """));
        Assert.Equal(9L, await ScalarAsync(application, "SELECT count(*) FROM public.estandares_medida;"));
        Assert.Equal(upgrading ? 18L : 0L, await ScalarAsync(application, "SELECT count(*) FROM public.unidades_medida;"));
        await ExecuteAsync(application, "SELECT public.aprovisionar_unidades_estandar(id) FROM public.organizaciones;");
        Assert.Equal(18L, await ScalarAsync(application, "SELECT count(*) FROM public.unidades_medida;"));
        Assert.Equal(2L, await ScalarAsync(application, """
            SELECT count(*) FROM pg_indexes WHERE schemaname='public'
              AND indexname IN ('ix_unidades_productivas__finca_activas_nombre',
                               'ix_labores_campo__unidad_ciclo_fecha_real');
            """));

        await ExecuteAsync(application, """
            INSERT INTO public.fincas (id, organizacion_id, nombre, localidad, usuario_responsable_id)
            VALUES ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000011',
                    'Finca A', 'La Vega', '00000000-0000-4000-8000-000000000001');
            INSERT INTO public.ciclos_produccion (organizacion_id, codigo, nombre, usuario_estado_id)
            VALUES ('00000000-0000-4000-8000-000000000011', 'ciclo_a', 'Ciclo A',
                    '00000000-0000-4000-8000-000000000001');
            UPDATE public.ciclos_produccion SET estado='activo' WHERE codigo='ciclo_a';
            """);
        Assert.Equal(1L, await ScalarAsync(application, """
            SELECT count(*) FROM public.eventos_estado_ciclo
             WHERE estado_anterior='planificado' AND estado_destino='activo'
               AND usuario_actor_id='00000000-0000-4000-8000-000000000001';
            """));
        await RejectAsync(application, PostgresErrorCodes.CheckViolation, """
            UPDATE public.ciclos_produccion SET estado='suspendido' WHERE codigo='ciclo_a';
            """);
        await RejectAsync(application, PostgresErrorCodes.ForeignKeyViolation, """
            INSERT INTO public.unidades_productivas (organizacion_id, finca_id, codigo, nombre, clase_unidad, tipo_unidad)
            VALUES ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000021',
                    'parcela_b', 'Ajena', 'fisica', 'parcela');
            """);
        await RejectAsync(application, PostgresErrorCodes.InsufficientPrivilege,
            "UPDATE public.eventos_estado_ciclo SET motivo='changed';");

        var harvestUpgrade = migrator.GenerateScript(AgricultureMigration, HarvestExpectationMigration,
            MigrationsSqlGenerationOptions.Idempotent);
        await ExecuteAsync(migratorConnection, harvestUpgrade);
        await ExecuteAsync(migratorConnection, harvestUpgrade);
        Assert.Equal(true, await ScalarAsync(application,
            "SELECT espera_cosecha FROM public.ciclos_produccion WHERE codigo='ciclo_a';"));
        await RejectAsync(application, PostgresErrorCodes.CheckViolation,
            "UPDATE public.ciclos_produccion SET estado='cerrado' WHERE codigo='ciclo_a';");
        await ExecuteAsync(application, """
            INSERT INTO public.ciclos_produccion (organizacion_id, codigo, nombre, usuario_estado_id, espera_cosecha)
            VALUES ('00000000-0000-4000-8000-000000000011', 'sin_cosecha', 'Ciclo sin cosecha',
                    '00000000-0000-4000-8000-000000000001', false);
            UPDATE public.ciclos_produccion SET estado='activo' WHERE codigo='sin_cosecha';
            """);
        await RejectAsync(application, PostgresErrorCodes.CheckViolation,
            "UPDATE public.ciclos_produccion SET estado='en_cosecha' WHERE codigo='sin_cosecha';");
        await ExecuteAsync(application, """
            UPDATE public.ciclos_produccion SET estado='cerrado' WHERE codigo='sin_cosecha';
            UPDATE public.ciclos_produccion SET estado='cosechado' WHERE codigo='ciclo_a';
            UPDATE public.ciclos_produccion SET estado='cerrado' WHERE codigo='ciclo_a';
            """);
        Assert.Equal(2L, await ScalarAsync(application,
            "SELECT count(*) FROM public.eventos_estado_ciclo WHERE estado_destino='cerrado';"));
        Assert.Equal(0L, await ScalarAsync(application,
            "SELECT count(*) FROM public.eventos_estado_ciclo WHERE estado_destino='en_cosecha';"));

        var applicationOptions = new DbContextOptionsBuilder<EverfieldDbContext>()
            .UseNpgsql(application, builder => builder.SetPostgresVersion(17, 0)).Options;
        await using (var firstContext = new EverfieldDbContext(applicationOptions))
        {
            var cycle = await firstContext.AgriculturalCycles.SingleAsync(row => row.Code == "sin_cosecha");
            Assert.False(cycle.ExpectsHarvest);
            var version = cycle.Version;
            await using var secondContext = new EverfieldDbContext(applicationOptions);
            var current = await secondContext.AgriculturalCycles.SingleAsync(row => row.Id == cycle.Id);
            current.State = "activo";
            current.StateReason = "Reapertura QA";
            await secondContext.SaveChangesAsync();
            Assert.Equal(version + 1, current.Version);
            cycle.Notes = "Actualización obsoleta";
            await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => firstContext.SaveChangesAsync());
            var audit = await secondContext.AgriculturalCycleEvents.SingleAsync(row =>
                row.OrganizationId == current.OrganizationId && row.CycleId == current.Id && row.Version == current.Version);
            Assert.Equal("cerrado", audit.PreviousState);
            Assert.Equal("activo", audit.State);
            Assert.Equal(current.StateActorId, audit.ActorId);
            Assert.Equal(current.StateReason, audit.Reason);
        }
        await ExecuteAsync(application, "UPDATE public.ciclos_produccion SET estado='cerrado' WHERE codigo='sin_cosecha';");
        await application.CloseAsync();

        await database.Database.MigrateAsync(AgricultureMigration);
        Assert.Equal(new[] { IdentityMigration, AgricultureMigration }, await database.Database.GetAppliedMigrationsAsync());
        Assert.Equal(2L, await ScalarAsync(migratorConnection,
            "SELECT count(*) FROM public.ciclos_produccion WHERE estado='cerrado';"));

        if (!upgrading)
        {
            await database.Database.MigrateAsync(IdentityMigration);
            Assert.Equal(new[] { IdentityMigration }, await database.Database.GetAppliedMigrationsAsync());
            Assert.Equal(2, await database.Organizaciones.CountAsync());
        }
    }

    private static async Task<object?> ScalarAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        return await command.ExecuteScalarAsync();
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }

    private static async Task RejectAsync(NpgsqlConnection connection, string state, string sql)
    {
        var error = await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(connection, sql));
        Assert.Equal(state, error.SqlState);
    }
}

using Everfield.Api.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Metadata.Conventions;

namespace Everfield.Api.Infrastructure.Persistence;

public partial class EverfieldDbContext : DbContext
{
    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        // KAN-23 defines indexes explicitly, including which foreign keys are indexed.
        configurationBuilder.Conventions.Remove(typeof(ForeignKeyIndexConvention));
    }

    public EverfieldDbContext(DbContextOptions<EverfieldDbContext> options)
        : base(options)
    {
    }

    public virtual DbSet<MembershipAudit> AuditoriaMembresias { get; set; }

    public virtual DbSet<Membership> Memberships { get; set; }

    public virtual DbSet<Organization> Organizaciones { get; set; }

    public virtual DbSet<Permission> Permisos { get; set; }

    public virtual DbSet<RolePermission> RolePermissions { get; set; }

    public virtual DbSet<Role> Roles { get; set; }

    public virtual DbSet<UserSession> UserSessions { get; set; }

    public virtual DbSet<User> Usuarios { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<MembershipAudit>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("pk_auditoria_membresias");

            entity.ToTable("auditoria_membresias");

            entity.HasIndex(e => new { e.OrganizacionId, e.MembresiaId, e.FechaOcurrencia }, "ix_auditoria_membresias__membership_fecha_ocurrencia").IsDescending(false, false, true);

            entity.HasIndex(e => e.UsuarioActorId, "ix_auditoria_membresias__usuario_actor_id");

            entity.HasAlternateKey(e => new { e.OrganizacionId, e.Id }).HasName("uq_auditoria_membresias__organizacion_id_id");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.Accion).HasConversion(PersistenceEnumConverters.MembershipAction).HasColumnName("accion");
            entity.Property(e => e.EstadoNuevo).HasConversion(PersistenceEnumConverters.MembershipState)
                .HasSentinel(MembershipState.Active).HasColumnName("estado_nuevo");
            entity.Property(e => e.EstadoPrevio).HasConversion(PersistenceEnumConverters.MembershipState)
                .HasSentinel(MembershipState.Active).HasColumnName("estado_previo");
            entity.Property(e => e.FechaOcurrencia)
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_ocurrencia");
            entity.Property(e => e.IdCorrelacion).HasColumnName("id_correlacion");
            entity.Property(e => e.MembresiaId).HasColumnName("membresia_id");
            entity.Property(e => e.Motivo).HasColumnName("motivo");
            entity.Property(e => e.OrganizacionId).HasColumnName("organizacion_id");
            entity.Property(e => e.RolAnteriorId).HasColumnName("rol_anterior_id");
            entity.Property(e => e.RolNuevoId).HasColumnName("rol_nuevo_id");
            entity.Property(e => e.UsuarioActorId).HasColumnName("usuario_actor_id");

            entity.HasOne(d => d.RolAnterior).WithMany(p => p.AuditoriaMembresiaRolAnteriors)
                .HasForeignKey(d => d.RolAnteriorId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_auditoria_membresias__roles_previous");

            entity.HasOne(d => d.RolNuevo).WithMany(p => p.AuditoriaMembresiaRolNuevos)
                .HasForeignKey(d => d.RolNuevoId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_auditoria_membresias__rol_nuevo");

            entity.HasOne(d => d.UsuarioActor).WithMany(p => p.MembershipAudit)
                .HasForeignKey(d => d.UsuarioActorId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_auditoria_membresias__usuarios_actor");

            entity.HasOne(d => d.Membership).WithMany(p => p.MembershipAudit)
                .HasPrincipalKey(p => new { p.OrganizacionId, p.Id })
                .HasForeignKey(d => new { d.OrganizacionId, d.MembresiaId })
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_auditoria_membresias__membresias_organizacion");
        });

        modelBuilder.Entity<Membership>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("pk_membresias_organizacion");

            entity.ToTable("membresias_organizacion", tb => tb.HasComment("Membresía usuario-organización con rol y estado; una por usuario y organización (FR-001, FR-003, FR-004)."));

            entity.HasIndex(e => e.RolId, "ix_membresias_organizacion__rol_id");

            entity.HasIndex(e => new { e.UsuarioId, e.OrganizacionId }, "ix_membresias_organizacion__usuario_id_activo").HasFilter("(estado = 'activo'::text)");

            entity.HasAlternateKey(e => new { e.OrganizacionId, e.Id }).HasName("uq_membresias_organizacion__organizacion_id_id");

            entity.HasAlternateKey(e => new { e.OrganizacionId, e.UsuarioId }).HasName("uq_membresias_organizacion__organizacion_id_usuario_id");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.DesactivadoPorUsuarioId).HasColumnName("desactivado_por_usuario_id");
            entity.Property(e => e.Estado).HasConversion(PersistenceEnumConverters.MembershipState)
                .HasSentinel(MembershipState.Active)
                .HasDefaultValueSql("'activo'::text")
                .HasColumnName("estado");
            entity.Property(e => e.FechaActivacion).HasColumnName("fecha_activacion");
            entity.Property(e => e.FechaCreacion)
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_creacion");
            entity.Property(e => e.FechaDesactivacion).HasColumnName("fecha_desactivacion");
            entity.Property(e => e.FechaModificacion)
                .ValueGeneratedOnAddOrUpdate()
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_modificacion");
            entity.Property(e => e.InvitadoPorUsuarioId).HasColumnName("invitado_por_usuario_id");
            entity.Property(e => e.OrganizacionId).HasColumnName("organizacion_id");
            entity.Property(e => e.RolId).HasColumnName("rol_id");
            entity.Property(e => e.UsuarioId).HasColumnName("usuario_id");
            entity.Property(e => e.VersionFila)
                .IsConcurrencyToken().ValueGeneratedOnAddOrUpdate()
                .HasDefaultValue(1)
                .HasColumnName("version_fila");

            entity.HasOne(d => d.DesactivadoPorUsuario).WithMany(p => p.MembresiasOrganizacionDesactivadoPorUsuarios)
                .HasForeignKey(d => d.DesactivadoPorUsuarioId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_membresias_organizacion__usuarios_desact_por");

            entity.HasOne(d => d.InvitadoPorUsuario).WithMany(p => p.MembresiasOrganizacionInvitadoPorUsuarios)
                .HasForeignKey(d => d.InvitadoPorUsuarioId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_membresias_organizacion__usuarios_inv_por");

            entity.HasOne(d => d.Organizacion).WithMany(p => p.Memberships)
                .HasForeignKey(d => d.OrganizacionId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_membresias_organizacion__organizaciones");

            entity.HasOne(d => d.Rol).WithMany(p => p.Memberships)
                .HasForeignKey(d => d.RolId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_membresias_organizacion__roles");

            entity.HasOne(d => d.User).WithMany(p => p.MembresiasOrganizacionUsuarios)
                .HasForeignKey(d => d.UsuarioId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_membresias_organizacion__usuarios");
        });

        modelBuilder.Entity<Organization>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("pk_organizaciones");

            entity.ToTable("organizaciones", tb => tb.HasComment("Directorio de tenants: estado, tipo, setup mínimo y ubicación lógica de datos (FR-002, FR-007, SAD §6)."));

            entity.HasIndex(e => e.CreadoPorUsuarioId, "ix_organizaciones__creado_por_usuario_id");

            entity.HasIndex(e => e.UbicacionDatos, "ix_organizaciones__ubicacion_datos_silo").HasFilter("(modo_tenancy = 'dedicado'::text)");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.CodigoPais)
                .HasMaxLength(2)
                .HasDefaultValueSql("'DO'::bpchar")
                .IsFixedLength()
                .HasColumnName("codigo_pais");
            entity.Property(e => e.CodigoPlan).HasColumnName("codigo_plan").Metadata.SetBeforeSaveBehavior(PropertySaveBehavior.Ignore);
            entity.Property(e => e.CreadoPorUsuarioId).HasColumnName("creado_por_usuario_id");
            entity.Property(e => e.Estado).HasConversion(PersistenceEnumConverters.OrganizationState)
                .HasSentinel(OrganizationState.Active)
                .HasDefaultValueSql("'activo'::text")
                .HasColumnName("estado");
            entity.Property(e => e.EstadoConfiguracion).HasConversion(PersistenceEnumConverters.OrganizationSetupState)
                .HasSentinel(OrganizationSetupState.Draft)
                .HasDefaultValueSql("'borrador'::text")
                .HasColumnName("estado_configuracion");
            entity.Property(e => e.FechaCierre).HasColumnName("fecha_cierre");
            entity.Property(e => e.FechaConfiguracionCompletada).HasColumnName("fecha_configuracion_completada");
            entity.Property(e => e.FechaCreacion)
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_creacion");
            entity.Property(e => e.FechaModificacion)
                .ValueGeneratedOnAddOrUpdate()
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_modificacion");
            entity.Property(e => e.FechaSuspension).HasColumnName("fecha_suspension");
            entity.Property(e => e.ModoTenancy).HasConversion(PersistenceEnumConverters.TenancyMode)
                .HasSentinel(TenancyMode.Shared)
                .HasDefaultValueSql("'compartido'::text")
                .HasColumnName("modo_tenancy").Metadata.SetBeforeSaveBehavior(PropertySaveBehavior.Ignore);
            entity.Property(e => e.MonedaPredeterminada)
                .HasMaxLength(3)
                .HasDefaultValueSql("'DOP'::bpchar")
                .IsFixedLength()
                .HasColumnName("moneda_predeterminada");
            entity.Property(e => e.Nombre).HasColumnName("nombre");
            entity.Property(e => e.TipoOrganizacion).HasConversion(PersistenceEnumConverters.OrganizationType)
                .HasSentinel(OrganizationType.Producer)
                .HasDefaultValueSql("'productor'::text")
                .HasColumnName("tipo_organizacion");
            entity.Property(e => e.UbicacionDatos)
                .HasDefaultValueSql("'compartido-base'::text")
                .HasComment("Clave lógica resuelta por el Tenant Resolver contra el gestor de secretos. Nunca una cadena de conexión.")
                .HasColumnName("ubicacion_datos").Metadata.SetBeforeSaveBehavior(PropertySaveBehavior.Ignore);
            entity.Property(e => e.VersionEsquema).HasColumnName("version_esquema").Metadata.SetBeforeSaveBehavior(PropertySaveBehavior.Ignore);
            entity.Property(e => e.VersionFila)
                .IsConcurrencyToken().ValueGeneratedOnAddOrUpdate()
                .HasDefaultValue(1)
                .HasColumnName("version_fila");
            entity.Property(e => e.ZonaHoraria)
                .HasDefaultValueSql("'America/Santo_Domingo'::text")
                .HasColumnName("zona_horaria");

            entity.HasOne(d => d.CreadoPorUsuario).WithMany(p => p.Organizaciones)
                .HasForeignKey(d => d.CreadoPorUsuarioId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_organizaciones__usuarios_creado_por");
        });

        modelBuilder.Entity<Permission>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("pk_permisos");

            entity.ToTable("permisos");

            entity.HasIndex(e => e.Codigo, "uq_permisos__codigo").IsUnique();

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.Codigo).HasColumnName("codigo");
            entity.Property(e => e.Descripcion).HasColumnName("descripcion");
            entity.Property(e => e.FechaCreacion)
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_creacion");
            entity.Property(e => e.Modulo).HasColumnName("modulo");
        });

        modelBuilder.Entity<RolePermission>(entity =>
        {
            entity.HasKey(e => new { e.RolId, e.PermisoId }).HasName("pk_permisos_rol");

            entity.ToTable("permisos_rol");

            entity.HasIndex(e => e.PermisoId, "ix_permisos_rol__permiso_id");

            entity.Property(e => e.RolId).HasColumnName("rol_id");
            entity.Property(e => e.PermisoId).HasColumnName("permiso_id");
            entity.Property(e => e.FechaCreacion)
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_creacion");

            entity.HasOne(d => d.Permission).WithMany(p => p.RolePermissions)
                .HasForeignKey(d => d.PermisoId)
                .HasConstraintName("fk_permisos_rol__permisos");

            entity.HasOne(d => d.Rol).WithMany(p => p.RolePermissions)
                .HasForeignKey(d => d.RolId)
                .HasConstraintName("fk_permisos_rol__roles");
        });

        modelBuilder.Entity<Role>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("pk_roles");

            entity.ToTable("roles");

            entity.HasIndex(e => e.Codigo, "uq_roles__codigo").IsUnique();

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.Codigo).HasColumnName("codigo");
            entity.Property(e => e.Descripcion).HasColumnName("descripcion");
            entity.Property(e => e.EsAsignable)
                .HasDefaultValue(true)
                .HasColumnName("es_asignable");
            entity.Property(e => e.FechaCreacion)
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_creacion");
            entity.Property(e => e.FechaModificacion)
                .ValueGeneratedOnAddOrUpdate()
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_modificacion");
            entity.Property(e => e.Nombre).HasColumnName("nombre");
        });

        modelBuilder.Entity<UserSession>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("pk_sesiones_usuario");

            entity.ToTable("sesiones_usuario", tb => tb.HasComment("Sesiones revocables en servidor (ITicketStore de la cookie __Host-Everfield.Session)."));

            entity.HasIndex(e => e.FechaExpiracion, "ix_sesiones_usuario__fecha_expiracion");

            entity.HasIndex(e => e.UsuarioId, "ix_sesiones_usuario__usuario_id_activo").HasFilter("(fecha_revocacion IS NULL)");

            entity.HasIndex(e => e.HashToken, "uq_sesiones_usuario__hash_token").IsUnique();

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.AgenteUsuario).HasColumnName("agente_usuario");
            entity.Property(e => e.FechaCreacion)
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_creacion");
            entity.Property(e => e.FechaExpiracion).HasColumnName("fecha_expiracion");
            entity.Property(e => e.FechaRevocacion).HasColumnName("fecha_revocacion");
            entity.Property(e => e.FechaUltimaRenovacion).HasColumnName("fecha_ultima_renovacion");
            entity.Property(e => e.HashToken).HasColumnName("hash_token");
            entity.Property(e => e.IpCliente).HasColumnName("ip_cliente");
            entity.Property(e => e.MotivoRevocacion).HasConversion(PersistenceEnumConverters.SessionRevocationReason).HasColumnName("motivo_revocacion");
            entity.Property(e => e.TicketSesion).HasColumnName("ticket_sesion");
            entity.Property(e => e.UsuarioId).HasColumnName("usuario_id");

            entity.HasOne(d => d.User).WithMany(p => p.UserSessions)
                .HasForeignKey(d => d.UsuarioId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_sesiones_usuario__usuarios");
        });

        modelBuilder.Entity<User>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("pk_usuarios");

            entity.ToTable("usuarios", tb => tb.HasComment("Identidad global del usuario, independiente de las organizaciones (FR-001, SEC-001)."));

            entity.HasIndex(e => e.CorreoNormalizado, "uq_usuarios__correo_normalizado")
                .IsUnique()
                .HasFilter("(correo_normalizado IS NOT NULL)");

            entity.HasIndex(e => e.NombreUsuarioNormalizado, "uq_usuarios__nombre_usuario_normalizado").IsUnique();

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.BloqueoHabilitado)
                .HasDefaultValue(true)
                .HasColumnName("bloqueo_habilitado");
            entity.Property(e => e.ConteoIntentosFallidos).HasColumnName("conteo_intentos_fallidos");
            entity.Property(e => e.Correo).HasColumnName("correo");
            entity.Property(e => e.CorreoConfirmado).HasColumnName("correo_confirmado");
            entity.Property(e => e.CorreoNormalizado).HasColumnName("correo_normalizado");
            var platformStaff = entity.Property(e => e.EsPersonalPlataforma)
                .HasDefaultValue(false).HasColumnName("es_personal_plataforma").Metadata;
            platformStaff.SetBeforeSaveBehavior(PropertySaveBehavior.Ignore);
            platformStaff.SetAfterSaveBehavior(PropertySaveBehavior.Throw);
            entity.Property(e => e.Estado).HasConversion(PersistenceEnumConverters.UserState)
                .HasSentinel(UserState.Active)
                .HasDefaultValueSql("'activo'::text")
                .HasColumnName("estado");
            entity.Property(e => e.FechaCreacion)
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_creacion");
            entity.Property(e => e.FechaDeshabilitacion).HasColumnName("fecha_deshabilitacion");
            entity.Property(e => e.FechaModificacion)
                .ValueGeneratedOnAddOrUpdate()
                .HasDefaultValueSql("now()")
                .HasColumnName("fecha_modificacion");
            entity.Property(e => e.FechaUltimoAcceso).HasColumnName("fecha_ultimo_acceso");
            entity.Property(e => e.FinBloqueo).HasColumnName("fin_bloqueo");
            entity.Property(e => e.HashContrasena).HasColumnName("hash_contrasena");
            entity.Property(e => e.MfaHabilitado).HasColumnName("mfa_habilitado");
            entity.Property(e => e.NombreUsuario).HasColumnName("nombre_usuario");
            entity.Property(e => e.NombreUsuarioNormalizado).HasColumnName("nombre_usuario_normalizado");
            entity.Property(e => e.NombreVisible).HasColumnName("nombre_visible");
            entity.Property(e => e.NumeroTelefono).HasColumnName("numero_telefono");
            var canCreateOrganizations = entity.Property(e => e.PuedeCrearOrganizaciones)
                .HasDefaultValue(false).HasColumnName("puede_crear_organizaciones").Metadata;
            canCreateOrganizations.SetBeforeSaveBehavior(PropertySaveBehavior.Ignore);
            canCreateOrganizations.SetAfterSaveBehavior(PropertySaveBehavior.Throw);
            entity.Property(e => e.SelloSeguridad)
                .HasDefaultValueSql("(gen_random_uuid())::text")
                .HasColumnName("sello_seguridad");
            entity.Property(e => e.TelefonoConfirmado).HasColumnName("telefono_confirmado");
            entity.Property(e => e.VersionFila)
                .IsConcurrencyToken().ValueGeneratedOnAddOrUpdate()
                .HasDefaultValue(1)
                .HasColumnName("version_fila");
        });

        ConfigureCheckConstraints(modelBuilder);
        ConfigureAgriculturalCycles(modelBuilder);
        ConfigureAgriculturalStructure(modelBuilder);
        ConfigureAgriculturalFieldWork(modelBuilder);
    }


}

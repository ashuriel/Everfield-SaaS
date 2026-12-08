using Everfield.Api.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Infrastructure.Persistence;

public partial class EverfieldDbContext
{
    private static void ConfigureCheckConstraints(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<MembershipAudit>().ToTable(table =>
        {
            table.HasCheckConstraint("ck_auditoria_membresias__accion", "(accion = ANY (ARRAY['creado'::text, 'invitado'::text, 'aceptado'::text, 'cambio_rol'::text, 'desactivado'::text, 'reactivado'::text]))");
            table.HasCheckConstraint("ck_auditoria_membresias__estado_nuevo", "(estado_nuevo = ANY (ARRAY['invitado'::text, 'activo'::text, 'inactivo'::text]))");
            table.HasCheckConstraint("ck_auditoria_membresias__estado_previo", "((estado_previo IS NULL) OR (estado_previo = ANY (ARRAY['invitado'::text, 'activo'::text, 'inactivo'::text])))");
            table.HasCheckConstraint("ck_auditoria_membresias__id_correlacion", "((id_correlacion IS NULL) OR (length(id_correlacion) <= 128))");
            table.HasCheckConstraint("ck_auditoria_membresias__motivo", "((motivo IS NULL) OR (length(motivo) <= 1000))");
            table.HasCheckConstraint("ck_auditoria_membresias__rol_change", "((accion <> 'cambio_rol'::text) OR ((rol_anterior_id IS NOT NULL) AND (rol_nuevo_id IS NOT NULL) AND (rol_anterior_id <> rol_nuevo_id)))");
        });

        modelBuilder.Entity<Membership>().ToTable(table =>
        {
            table.HasCheckConstraint("ck_membresias_organizacion__desact_por", "((desactivado_por_usuario_id IS NULL) OR (fecha_desactivacion IS NOT NULL))");
            table.HasCheckConstraint("ck_membresias_organizacion__estado", "(estado = ANY (ARRAY['invitado'::text, 'activo'::text, 'inactivo'::text]))");
            table.HasCheckConstraint("ck_membresias_organizacion__fecha_activacion", "((estado <> 'activo'::text) OR (fecha_activacion IS NOT NULL))");
            table.HasCheckConstraint("ck_membresias_organizacion__fecha_desactivacion", "((estado = 'inactivo'::text) = (fecha_desactivacion IS NOT NULL))");
            table.HasCheckConstraint("ck_membresias_organizacion__version_fila", "(version_fila >= 1)");
        });

        modelBuilder.Entity<Organization>().ToTable(table =>
        {
            table.HasCheckConstraint("ck_organizaciones__codigo_pais", "(codigo_pais ~ '^[A-Z]{2}$'::text)");
            table.HasCheckConstraint("ck_organizaciones__codigo_plan", "((codigo_plan IS NULL) OR (codigo_plan ~ '^[a-z][a-z0-9_]{1,62}$'::text))");
            table.HasCheckConstraint("ck_organizaciones__estado", "(estado = ANY (ARRAY['activo'::text, 'suspendido'::text, 'cerrado'::text]))");
            table.HasCheckConstraint("ck_organizaciones__estado_configuracion", "(estado_configuracion = ANY (ARRAY['borrador'::text, 'completado'::text]))");
            table.HasCheckConstraint("ck_organizaciones__fecha_cierre", "((estado <> 'cerrado'::text) OR (fecha_cierre IS NOT NULL))");
            table.HasCheckConstraint("ck_organizaciones__fecha_configuracion_completada", "((estado_configuracion = 'completado'::text) = (fecha_configuracion_completada IS NOT NULL))");
            table.HasCheckConstraint("ck_organizaciones__fecha_suspension", "((estado <> 'suspendido'::text) OR (fecha_suspension IS NOT NULL))");
            table.HasCheckConstraint("ck_organizaciones__modo_tenancy", "(modo_tenancy = ANY (ARRAY['compartido'::text, 'dedicado'::text]))");
            table.HasCheckConstraint("ck_organizaciones__moneda_predeterminada", "(moneda_predeterminada ~ '^[A-Z]{3}$'::text)");
            table.HasCheckConstraint("ck_organizaciones__nombre", "(((length(nombre) >= 1) AND (length(nombre) <= 200)) AND (nombre = btrim(nombre)))");
            table.HasCheckConstraint("ck_organizaciones__tipo_organizacion", "(tipo_organizacion = ANY (ARRAY['productor'::text, 'agroempresa'::text, 'asociacion'::text, 'cooperativa'::text, 'distribuidor'::text]))");
            table.HasCheckConstraint("ck_organizaciones__ubicacion_datos", "(ubicacion_datos ~ '^[a-z0-9][a-z0-9-]{1,62}$'::text)");
            table.HasCheckConstraint("ck_organizaciones__version_fila", "(version_fila >= 1)");
            table.HasCheckConstraint("ck_organizaciones__zona_horaria", "((length(zona_horaria) >= 1) AND (length(zona_horaria) <= 64))");
        });

        modelBuilder.Entity<Permission>().ToTable(table =>
        {
            table.HasCheckConstraint("ck_permisos__codigo", "((codigo ~ '^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+$'::text) AND (length(codigo) <= 128))");
            table.HasCheckConstraint("ck_permisos__descripcion", "((descripcion IS NULL) OR (length(descripcion) <= 1000))");
            table.HasCheckConstraint("ck_permisos__modulo", "(modulo ~ '^[a-z][a-z0-9_]{1,62}$'::text)");
        });

        modelBuilder.Entity<Role>().ToTable(table =>
        {
            table.HasCheckConstraint("ck_roles__codigo", "(codigo ~ '^[a-z][a-z0-9_]{1,62}$'::text)");
            table.HasCheckConstraint("ck_roles__descripcion", "((descripcion IS NULL) OR (length(descripcion) <= 1000))");
            table.HasCheckConstraint("ck_roles__nombre", "((length(nombre) >= 1) AND (length(nombre) <= 100))");
        });

        modelBuilder.Entity<UserSession>().ToTable(table =>
        {
            table.HasCheckConstraint("ck_sesiones_usuario__agente_usuario_length", "((agente_usuario IS NULL) OR (length(agente_usuario) <= 512))");
            table.HasCheckConstraint("ck_sesiones_usuario__expiry", "(fecha_expiracion > fecha_creacion)");
            table.HasCheckConstraint("ck_sesiones_usuario__largo_hash_token", "(octet_length(hash_token) = 32)");
            table.HasCheckConstraint("ck_sesiones_usuario__motivo_revocacion", "((motivo_revocacion IS NULL) OR (motivo_revocacion = ANY (ARRAY['cierre_sesion'::text, 'usuario_deshabilitado'::text, 'cambio_contrasena'::text, 'revocado_admin'::text, 'evento_seguridad'::text])))");
            table.HasCheckConstraint("ck_sesiones_usuario__revocation_pairing", "((fecha_revocacion IS NULL) = (motivo_revocacion IS NULL))");
            table.HasCheckConstraint("ck_sesiones_usuario__ticket_sesion_length", "((octet_length(ticket_sesion) >= 1) AND (octet_length(ticket_sesion) <= 16384))");
        });

        modelBuilder.Entity<User>().ToTable(table =>
        {
            table.HasCheckConstraint("ck_usuarios__conteo_intentos_fallidos", "(conteo_intentos_fallidos >= 0)");
            table.HasCheckConstraint("ck_usuarios__correo_format", "((correo IS NULL) OR ((length(correo) <= 320) AND (POSITION(('@'::text) IN (correo)) > 1)))");
            table.HasCheckConstraint("ck_usuarios__correo_normalizado_pairing", "((correo IS NULL) = (correo_normalizado IS NULL))");
            table.HasCheckConstraint("ck_usuarios__estado", "(estado = ANY (ARRAY['activo'::text, 'deshabilitado'::text]))");
            table.HasCheckConstraint("ck_usuarios__fecha_deshabilitacion", "((estado = 'deshabilitado'::text) = (fecha_deshabilitacion IS NOT NULL))");
            table.HasCheckConstraint("ck_usuarios__nombre_usuario_format", "(((length(nombre_usuario) >= 3) AND (length(nombre_usuario) <= 256)) AND (nombre_usuario ~ '^[A-Za-z0-9._@+-]+$'::text))");
            table.HasCheckConstraint("ck_usuarios__nombre_usuario_normalizado_not_blank", "((length(nombre_usuario_normalizado) >= 3) AND (length(nombre_usuario_normalizado) <= 256))");
            table.HasCheckConstraint("ck_usuarios__nombre_visible", "(((length(nombre_visible) >= 1) AND (length(nombre_visible) <= 200)) AND (nombre_visible = btrim(nombre_visible)))");
            table.HasCheckConstraint("ck_usuarios__sello_seguridad_not_blank", "(length(sello_seguridad) > 0)");
            table.HasCheckConstraint("ck_usuarios__staff_requires_mfa", "((NOT es_personal_plataforma) OR mfa_habilitado)");
            table.HasCheckConstraint("ck_usuarios__telefono_e164", "((numero_telefono IS NULL) OR (numero_telefono ~ '^\\+[1-9][0-9]{6,14}$'::text))");
            table.HasCheckConstraint("ck_usuarios__version_fila", "(version_fila >= 1)");
        });

    }
}

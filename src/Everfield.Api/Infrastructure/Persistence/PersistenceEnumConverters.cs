using Everfield.Api.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Everfield.Api.Infrastructure.Persistence;

internal static class PersistenceEnumConverters
{
    public static readonly ValueConverter<UserState, string> UserState = Create<UserState>(
        (Entities.UserState.Active, "activo"),
        (Entities.UserState.Disabled, "deshabilitado"));

    public static readonly ValueConverter<OrganizationState, string> OrganizationState = Create<OrganizationState>(
        (Entities.OrganizationState.Active, "activo"),
        (Entities.OrganizationState.Suspended, "suspendido"),
        (Entities.OrganizationState.Closed, "cerrado"));

    public static readonly ValueConverter<OrganizationType, string> OrganizationType = Create<OrganizationType>(
        (Entities.OrganizationType.Producer, "productor"),
        (Entities.OrganizationType.Agribusiness, "agroempresa"),
        (Entities.OrganizationType.Association, "asociacion"),
        (Entities.OrganizationType.Cooperative, "cooperativa"),
        (Entities.OrganizationType.Distributor, "distribuidor"));

    public static readonly ValueConverter<OrganizationSetupState, string> OrganizationSetupState = Create<OrganizationSetupState>(
        (Entities.OrganizationSetupState.Draft, "borrador"),
        (Entities.OrganizationSetupState.Completed, "completado"));

    public static readonly ValueConverter<TenancyMode, string> TenancyMode = Create<TenancyMode>(
        (Entities.TenancyMode.Shared, "compartido"),
        (Entities.TenancyMode.Dedicated, "dedicado"));

    public static readonly ValueConverter<MembershipState, string> MembershipState = Create<MembershipState>(
        (Entities.MembershipState.Invited, "invitado"),
        (Entities.MembershipState.Active, "activo"),
        (Entities.MembershipState.Inactive, "inactivo"));

    public static readonly ValueConverter<MembershipAction, string> MembershipAction = Create<MembershipAction>(
        (Entities.MembershipAction.Created, "creado"),
        (Entities.MembershipAction.Invited, "invitado"),
        (Entities.MembershipAction.Accepted, "aceptado"),
        (Entities.MembershipAction.RoleChanged, "cambio_rol"),
        (Entities.MembershipAction.Deactivated, "desactivado"),
        (Entities.MembershipAction.Reactivated, "reactivado"));

    public static readonly ValueConverter<SessionRevocationReason, string> SessionRevocationReason = Create<SessionRevocationReason>(
        (Entities.SessionRevocationReason.Logout, "cierre_sesion"),
        (Entities.SessionRevocationReason.UserDisabled, "usuario_deshabilitado"),
        (Entities.SessionRevocationReason.PasswordChanged, "cambio_contrasena"),
        (Entities.SessionRevocationReason.AdminRevoked, "revocado_admin"),
        (Entities.SessionRevocationReason.SecurityEvent, "evento_seguridad"));

    private static ValueConverter<T, string> Create<T>(params (T Value, string Code)[] values) where T : struct, Enum
    {
        var codes = values.ToDictionary(item => item.Value, item => item.Code);
        var enumValues = values.ToDictionary(item => item.Code, item => item.Value, StringComparer.Ordinal);
        return new(value => codes[value], code => enumValues[code]);
    }
}

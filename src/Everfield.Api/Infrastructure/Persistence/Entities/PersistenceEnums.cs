namespace Everfield.Api.Infrastructure.Persistence.Entities;

public enum UserState
{
    Active,
    Disabled
}

public enum OrganizationState
{
    Active,
    Suspended,
    Closed
}

public enum OrganizationType
{
    Producer,
    Agribusiness,
    Association,
    Cooperative,
    Distributor
}

public enum OrganizationSetupState
{
    Draft,
    Completed
}

public enum TenancyMode
{
    Shared,
    Dedicated
}

public enum MembershipState
{
    Invited,
    Active,
    Inactive
}

public enum MembershipAction
{
    Created,
    Invited,
    Accepted,
    RoleChanged,
    Deactivated,
    Reactivated
}

public enum SessionRevocationReason
{
    Logout,
    UserDisabled,
    PasswordChanged,
    AdminRevoked,
    SecurityEvent
}

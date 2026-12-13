namespace Everfield.Api;

internal static class ProblemTypes
{
    internal const string Stock = "urn:everfield:problem:insufficient-stock";
    internal const string Version = "urn:everfield:problem:stale-version";
    internal const string Csrf = "urn:everfield:problem:invalid-csrf";
}

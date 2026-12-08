using System.Text;
using System.Text.RegularExpressions;
using Everfield.Api.Infrastructure;
using Everfield.Api.Infrastructure.Persistence.Entities;
using Microsoft.AspNetCore.Identity;

namespace Everfield.Api.Modules.Identity;

internal static partial class TestAccountProvisioning
{
    public static async Task<int> RunAsync(string username)
    {
        if (!UsernamePattern().IsMatch(username) || Console.IsInputRedirected)
        {
            Console.Error.WriteLine("Use a username of 3 to 256 permitted characters and an interactive console.");
            return 1;
        }

        var builder = ApiHost.CreateBuilder(["--PostgresIdentity:Enabled=true"], Environments.Development);
        await using var app = builder.Build();
        await using var scope = app.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        Console.Write("Test account password: ");
        var input = new StringBuilder();
        while (true)
        {
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter)
                break;
            if (key.Key == ConsoleKey.Backspace && input.Length > 0)
                input.Length--;
            else if (!char.IsControl(key.KeyChar))
                input.Append(key.KeyChar);
        }
        Console.WriteLine();
        if (input.Length > 256)
        {
            Console.Error.WriteLine("Use a password of 256 characters or fewer.");
            return 1;
        }

        var result = await users.CreateAsync(new User
        {
            Id = Guid.CreateVersion7(),
            NombreUsuario = username,
            NombreVisible = username
        }, input.ToString());
        if (result.Succeeded)
        {
            Console.WriteLine("Test account created.");
            return 0;
        }

        foreach (var error in result.Errors)
            Console.Error.WriteLine(error.Description);
        return 1;
    }

    [GeneratedRegex("\\A[A-Za-z0-9._@+\\-]{3,256}\\z")]
    private static partial Regex UsernamePattern();
}

using Everfield.Api.Infrastructure;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;

if (args is ["--create-test-user", var username])
{
    Environment.ExitCode = await TestAccountProvisioning.RunAsync(username);
    return;
}

if (args is ["--check-postgres"])
{
    var builder = ApiHost.CreateBuilder([], Environments.Development);
    var connectionString = builder.Configuration.GetConnectionString("Everfield");
    if (string.IsNullOrWhiteSpace(connectionString))
    {
        Console.Error.WriteLine("Configure ConnectionStrings:Everfield in .NET User Secrets.");
        Environment.ExitCode = 1;
        return;
    }

    var options = new DbContextOptionsBuilder().UseNpgsql(connectionString).Options;
    await using var database = new DbContext(options);
    var result = await database.Database.SqlQuery<int>($"SELECT 1 AS \"Value\"").SingleAsync();
    Console.WriteLine($"PostgreSQL connectivity check: SELECT 1 = {result}");
    return;
}

var app = ApiHost.CreateBuilder(args).Build();
ApiHost.Configure(app);

app.Run();

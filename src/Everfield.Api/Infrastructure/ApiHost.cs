using System.Diagnostics;
using Everfield.Api.Modules.Agriculture;
using Everfield.Api.Modules.Identity;
using Everfield.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.OpenApi;

namespace Everfield.Api.Infrastructure;

public static class ApiHost
{
    public static WebApplicationBuilder CreateBuilder(string[] args, string? environmentName = null)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            Args = args,
            ApplicationName = typeof(ApiHost).Assembly.GetName().Name,
            EnvironmentName = environmentName
        });

        builder.Logging.ClearProviders();
        builder.Logging.AddJsonConsole();
        builder.Services.AddControllers();
        if (builder.Configuration.GetConnectionString("Everfield") is { Length: > 0 } connectionString)
        {
            builder.Services.AddDbContextFactory<EverfieldDbContext>(options =>
                options.UseNpgsql(connectionString, postgres => postgres.SetPostgresVersion(17, 0)));
        }
        builder.Services.AddOpenApi("v1", options => options.AddOperationTransformer((operation, context, _) =>
        {
            if (context.Document is not { } document || context.Description.RelativePath is not { } path ||
                !(path.StartsWith("api/v1/organizations", StringComparison.Ordinal) ||
                  path.StartsWith("api/v1/identity/", StringComparison.Ordinal)))
                return Task.CompletedTask;

            if (path == "api/v1/identity/csrf")
            {
                operation.Security = [];
                return Task.CompletedTask;
            }
            document.Components ??= new OpenApiComponents();
            document.Components.SecuritySchemes ??= new Dictionary<string, IOpenApiSecurityScheme>();
            document.Components.SecuritySchemes.TryAdd("sessionCookie", new OpenApiSecurityScheme
            {
                Type = SecuritySchemeType.ApiKey,
                In = ParameterLocation.Cookie,
                Name = "__Host-Everfield.Session"
            });
            var requirement = new OpenApiSecurityRequirement();
            if (path != "api/v1/identity/login")
                requirement[new OpenApiSecuritySchemeReference("sessionCookie", document)] = [];
            if (context.Description.HttpMethod is "POST" or "PUT" or "DELETE")
            {
                document.Components.SecuritySchemes.TryAdd("csrfCookie", new OpenApiSecurityScheme
                {
                    Type = SecuritySchemeType.ApiKey,
                    In = ParameterLocation.Cookie,
                    Name = "__Host-Everfield.Csrf"
                });
                requirement[new OpenApiSecuritySchemeReference("csrfCookie", document)] = [];
                operation.Parameters ??= [];
                operation.Parameters.Add(new OpenApiParameter
                {
                    Name = "X-CSRF-Token",
                    In = ParameterLocation.Header,
                    Required = true,
                    Schema = new OpenApiSchema { Type = JsonSchemaType.String }
                });
            }
            operation.Security = [requirement];
            return Task.CompletedTask;
        }));
        builder.Services.AddProblemDetails(options =>
        {
            options.CustomizeProblemDetails = context =>
            {
                context.ProblemDetails.Extensions["traceId"] =
                    Activity.Current?.Id ?? context.HttpContext.TraceIdentifier;
            };
        });
        builder.Services.AddExceptionHandler<ApiExceptionHandler>();
        if (builder.Configuration.GetValue<bool>("PostgresIdentity:Enabled"))
        {
            if (string.IsNullOrWhiteSpace(builder.Configuration.GetConnectionString("Everfield")))
                throw new InvalidOperationException("PostgresIdentity requires ConnectionStrings:Everfield.");
            PostgresIdentity.Add(builder.Services);
            builder.Services.AddScoped<PostgresOrganizationAccess>();
            builder.Services.AddScoped<PostgresOrganizations>();
            builder.Services.AddScoped<PostgresAgriculturalFarms>();
            builder.Services.AddScoped<PostgresFarmScopes>();
        }
        else if (builder.Environment.IsDevelopment() &&
            builder.Configuration["DevelopmentIntegration:Password"] is { Length: > 0 } password)
        {
            DevelopmentIntegration.Add(builder.Services, password);
            builder.Services.AddSingleton<IAgriculturalSession, DevelopmentAgriculture>();
        }
        return builder;
    }

    public static void Configure(WebApplication app)
    {
        app.UseExceptionHandler();
        app.UseStatusCodePages();
        app.MapControllers();
        if (app.Environment.IsDevelopment())
            app.MapOpenApi();
        var demoEnabled = app.Services.GetService<DevelopmentIntegration>() is not null;
        if (demoEnabled || app.Configuration.GetValue<bool>("PostgresIdentity:Enabled"))
        {
            app.UseAuthentication();
            app.UseRateLimiter();
            app.UseAuthorization();
            app.MapIdentitySessions();
        }
        if (demoEnabled)
        {
            DevelopmentOrganizations.Map(app);
            AgricultureEndpoints.Map(app);
        }
        else if (app.Configuration.GetValue<bool>("PostgresIdentity:Enabled"))
        {
            PostgresOrganizations.Map(app);
            AgricultureEndpoints.MapPostgresStructure(app);
        }
    }
}

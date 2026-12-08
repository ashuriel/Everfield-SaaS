using System.Net;

namespace Everfield.Api.Infrastructure.Persistence.Entities;

/// <summary>
/// Sesiones revocables en servidor (ITicketStore de la cookie __Host-Everfield.Session).
/// </summary>
public partial class UserSession
{
    public Guid Id { get; set; }

    public Guid UsuarioId { get; set; }

    public byte[] HashToken { get; set; } = null!;

    public byte[] TicketSesion { get; set; } = null!;

    public DateTime FechaCreacion { get; set; }

    public DateTime? FechaUltimaRenovacion { get; set; }

    public DateTime FechaExpiracion { get; set; }

    public DateTime? FechaRevocacion { get; set; }

    public SessionRevocationReason? MotivoRevocacion { get; set; }

    public IPAddress? IpCliente { get; set; }

    public string? AgenteUsuario { get; set; }

    public virtual User User { get; set; } = null!;
}

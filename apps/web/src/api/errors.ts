/** Problem Details (RFC 9457) tal como lo devuelve la API de Everfield. */
export interface ProblemDetails {
  type?: string
  title?: string
  status: number
  detail?: string
  instance?: string
  traceId?: string
  errors?: Record<string, string[]>
  /** Propiedades de extensión (por ejemplo `available` en insufficient-stock). */
  [extension: string]: unknown
}

/** Respuesta no 2xx convertida en error. */
export class ApiError extends Error {
  readonly kind = 'http' as const
  readonly status: number
  readonly problem: ProblemDetails | null
  readonly traceId: string | null
  /** Segundos indicados por `Retry-After` (429), si vienen. */
  readonly retryAfter: number | null

  constructor(status: number, problem: ProblemDetails | null, retryAfter: number | null = null) {
    super(problem?.title ?? `HTTP ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.problem = problem
    this.traceId = typeof problem?.traceId === 'string' ? problem.traceId : null
    this.retryAfter = retryAfter
  }

  /** Errores por campo de un 400, si los hay. */
  get fieldErrors(): Record<string, string[]> {
    return this.problem?.errors ?? {}
  }
}

/** La solicitud no llegó al servidor (sin conexión, DNS, CORS, servidor caído). */
export class OfflineError extends Error {
  readonly kind = 'offline' as const

  constructor(cause?: unknown) {
    super('Sin conexión', { cause })
    this.name = 'OfflineError'
  }
}

export type ClientError = ApiError | OfflineError

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

export function isOfflineError(error: unknown): error is OfflineError {
  return error instanceof OfflineError
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)
  const date = Date.parse(value)
  if (Number.isNaN(date)) return null
  return Math.max(0, Math.ceil((date - Date.now()) / 1000))
}

/** Convierte una respuesta no 2xx en `ApiError`, leyendo Problem Details si los hay. */
export async function toApiError(response: Response): Promise<ApiError> {
  let problem: ProblemDetails | null = null
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('json')) {
    try {
      const body: unknown = await response.json()
      if (body && typeof body === 'object') {
        problem = { ...(body as Record<string, unknown>), status: response.status } as ProblemDetails
      }
    } catch {
      problem = null
    }
  }
  return new ApiError(response.status, problem, parseRetryAfter(response.headers.get('retry-after')))
}

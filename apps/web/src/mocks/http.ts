import { HttpResponse } from 'msw'
import type { MockMode } from './types.ts'

/** Raíz de la API simulada: mismas rutas relativas que usa el cliente. */
export const API = '/api/v1'

/** Tipos de Problem Details propios de la simulación (documentados en el contrato borrador). */
export const PROBLEM_TYPES = {
  insufficientStock: 'https://everfield.app/problems/insufficient-stock',
  stockChanged: 'https://everfield.app/problems/stock-changed',
  csrf: 'https://everfield.app/problems/csrf',
} as const

function randomHex(bytes: number): string {
  const values = crypto.getRandomValues(new Uint8Array(bytes))
  return Array.from(values, (value) => value.toString(16).padStart(2, '0')).join('')
}

/** traceId con el formato W3C que devuelve ASP.NET Core. */
export function traceId(): string {
  return `00-${randomHex(16)}-${randomHex(8)}-01`
}

const DEFAULT_TITLES: Record<number, string> = {
  400: 'One or more validation errors occurred.',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  412: 'Precondition Failed',
  429: 'Too Many Requests',
  500: 'An error occurred while processing your request.',
}

export function problem(
  status: number,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): HttpResponse<Record<string, unknown>> {
  return HttpResponse.json(
    { type: undefined, title: DEFAULT_TITLES[status] ?? 'Error', status, traceId: traceId(), ...extra },
    {
      status,
      headers: { 'Content-Type': 'application/problem+json', 'Cache-Control': 'no-store', ...headers },
    },
  )
}

export function validation(errors: Record<string, string[]>): HttpResponse<Record<string, unknown>> {
  return problem(400, { errors })
}

/** JSON con las cabeceras de una respuesta autenticada. */
export function json<T extends object | unknown[]>(body: T, init: { status?: number; headers?: Record<string, string> } = {}) {
  return HttpResponse.json(body as never, {
    status: init.status ?? 200,
    headers: { 'Cache-Control': 'no-store', ...init.headers },
  })
}

export function noContent() {
  return new HttpResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
}

/**
 * Tokens CSRF emitidos por la simulación completa. En el modo `farm` el token lo
 * emite la API real y la simulación solo comprueba que la cabecera esté presente.
 */
const issuedCsrfTokens = new Set<string>()

export function issueCsrfToken(): string {
  const token = randomHex(24)
  issuedCsrfTokens.add(token)
  return token
}

export function resetCsrfTokens(): void {
  issuedCsrfTokens.clear()
}

export function hasValidCsrf(request: Request, mode: MockMode): boolean {
  const token = request.headers.get('X-CSRF-Token')?.trim()
  if (!token) return false
  return mode === 'farm' || issuedCsrfTokens.has(token)
}

export function csrfProblem() {
  return problem(400, { type: PROBLEM_TYPES.csrf, title: 'Invalid antiforgery token.', detail: 'Missing or invalid X-CSRF-Token.' })
}

/** Lee el cuerpo JSON sin lanzar; null si no es un objeto. */
export async function readBody<T>(request: Request): Promise<Partial<T> | null> {
  try {
    const body: unknown = await request.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Partial<T>) : null
  } catch {
    return null
  }
}

export function newId(prefix: string): string {
  return `${prefix}-${randomHex(6)}`
}

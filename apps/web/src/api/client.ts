import createClient from 'openapi-fetch'
import type { paths as AgriculturePaths } from './generated/agriculture.ts'
import type { paths as IdentityPaths } from './generated/identity.ts'
import { ApiError, OfflineError, toApiError } from './errors.ts'

/** Única base de la API: ruta relativa del mismo origen (el proxy de Vite la reenvía en desarrollo). */
export const API_BASE_PATH = '/api/v1'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Resuelve la ruta relativa contra el origen de la página. En el navegador equivale
 * a `/api/v1`; en Node (pruebas) `Request` exige una URL absoluta.
 */
function baseUrl(): string {
  return `${globalThis.location.origin}${API_BASE_PATH}`
}

async function send(request: Request): Promise<Response> {
  try {
    return await fetch(request)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new OfflineError(error)
  }
}

/** Pide un token CSRF para la sesión vigente. Se llama justo antes de cada escritura. */
export async function fetchCsrfToken(): Promise<string> {
  const response = await send(
    new Request(`${baseUrl()}/identity/csrf`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    }),
  )
  if (!response.ok) throw await toApiError(response)
  const body = (await response.json()) as { token?: unknown }
  if (typeof body.token !== 'string' || !body.token) {
    throw new ApiError(response.status, null)
  }
  return body.token
}

/**
 * `fetch` del cliente: añade el token CSRF a toda escritura, convierte las respuestas
 * no 2xx en `ApiError` y los fallos de red en `OfflineError`. Nunca toca document.cookie.
 */
export async function apiFetch(input: Request): Promise<Response> {
  let request = input
  if (!SAFE_METHODS.has(request.method.toUpperCase())) {
    const token = await fetchCsrfToken()
    const headers = new Headers(request.headers)
    headers.set('X-CSRF-Token', token)
    request = new Request(request, { headers })
  }
  const response = await send(request)
  if (!response.ok) throw await toApiError(response)
  return response
}

function create<Paths extends object>(base = baseUrl()) {
  return createClient<Paths>({
    baseUrl: base,
    credentials: 'same-origin',
    fetch: apiFetch,
  })
}

let identity: ReturnType<typeof create<IdentityPaths>> | null = null
let agriculture: ReturnType<typeof create<AgriculturePaths>> | null = null

/** Cliente tipado de identidad, organizaciones y membresías (contrato de Backend). */
export function identityClient() {
  identity ??= create<IdentityPaths>()
  return identity
}

/**
 * Cliente tipado de estructura y operaciones agrícolas (docs/openapi/agriculture.v1.json).
 * Las rutas de ese contrato ya incluyen /api/v1, así que la base es solo el origen.
 */
export function agricultureClient() {
  agriculture ??= create<AgriculturePaths>(globalThis.location.origin)
  return agriculture
}

/**
 * Cabecera CSRF para las escrituras: el contrato la declara obligatoria, pero el valor
 * real lo pone `apiFetch` justo antes de enviar. El valor vacío nunca sale a la red.
 */
export function csrfHeader(): { 'X-CSRF-Token': string } {
  return { 'X-CSRF-Token': '' }
}

/** Cabeceras de una escritura idempotente (cosechas, ventas, inventario). */
export function idempotentHeaders(idempotencyKey: string): { 'X-CSRF-Token': string; 'Idempotency-Key': string } {
  return { ...csrfHeader(), 'Idempotency-Key': idempotencyKey }
}

/** Cabeceras de una escritura idempotente sobre un recurso con versión (ETag con comillas). */
export function versionedHeaders(
  idempotencyKey: string,
  etag: string,
): { 'X-CSRF-Token': string; 'Idempotency-Key': string; 'If-Match': string } {
  return { ...idempotentHeaders(idempotencyKey), 'If-Match': etag }
}

/** ETag de una respuesta; si falta, el de la versión del cuerpo ("<version>"). */
export function etagOf(response: Response, version: number | string): string {
  return response.headers.get('ETag') ?? `"${version}"`
}

/** Clave nueva por intento de registro; se reutiliza en sus reintentos. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID()
}

/**
 * Devuelve `data` de una respuesta de openapi-fetch. Las respuestas no 2xx ya llegan
 * como excepción desde `apiFetch`, así que aquí solo queda el caso 2xx.
 */
export function unwrap<T>(result: { data?: T; response: Response }): T {
  return result.data as T
}

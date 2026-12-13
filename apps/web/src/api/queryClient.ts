import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { clearDrafts } from '../lib/drafts.ts'
import { isApiError, isOfflineError } from './errors.ts'

/**
 * Claves de consulta (D5). Todo dato de una organización empieza por ["org", id];
 * así `clear()` y las invalidaciones nunca mezclan organizaciones.
 */
export const queryKeys = {
  session: ['session'] as const,
  organizations: ['organizations'] as const,
  org: (organizationId: string) => ['org', organizationId] as const,
  organization: (organizationId: string) => ['org', organizationId, 'organization'] as const,
  memberships: (organizationId: string) => ['org', organizationId, 'memberships'] as const,
  scoped: (organizationId: string, ...parts: (string | number | Record<string, unknown> | undefined)[]) =>
    ['org', organizationId, ...parts] as const,
}

/** Reintentos (D5): nunca para 4xx; como mucho uno para red y 5xx. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isApiError(error) && error.status < 500) return false
  if (isOfflineError(error) || isApiError(error)) return failureCount < 1
  return false
}

export interface QueryClientOptions {
  /** Se llama cuando cualquier consulta o escritura responde 401 (sesión vencida). */
  onUnauthorized?: () => void
}

/** Cliente de TanStack Query. Solo en memoria: sin persistidor (spec web-api-client). */
export function createQueryClient({ onUnauthorized }: QueryClientOptions = {}): QueryClient {
  const handleError = (error: unknown) => {
    if (isApiError(error) && error.status === 401) onUnauthorized?.()
  }
  return new QueryClient({
    queryCache: new QueryCache({ onError: handleError }),
    mutationCache: new MutationCache({ onError: handleError }),
    defaultOptions: {
      queries: {
        retry: shouldRetry,
        staleTime: 30_000,
        refetchOnWindowFocus: false,
      },
      mutations: {
        // Las escrituras se reintentan solo a petición de la persona (misma Idempotency-Key).
        retry: false,
      },
    },
  })
}

/** Al cambiar de organización: descarta toda la caché antes de navegar (D5). */
export function clearForOrganizationChange(queryClient: QueryClient): void {
  queryClient.cancelQueries()
  queryClient.clear()
}

/** Al cerrar sesión: descarta la caché y los borradores de formularios (D5, D7). */
export function clearSessionData(queryClient: QueryClient): void {
  queryClient.cancelQueries()
  queryClient.clear()
  clearDrafts()
}

import { isApiError, isOfflineError } from '../api/errors.ts'
import type { PageStateKind } from '../design-system/components/pageStateText.ts'

/** Estado de página que corresponde a un error del cliente. */
export function pageStateKindFor(error: unknown): Exclude<PageStateKind, 'loading' | 'empty'> {
  if (isOfflineError(error)) return 'offline'
  if (isApiError(error)) {
    if (error.status === 403) return 'forbidden'
    if (error.status === 404) return 'notFound'
    if (error.status === 409 || error.status === 412) return 'conflict'
  }
  return 'error'
}

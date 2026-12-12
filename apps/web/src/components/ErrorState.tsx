import type { ReactNode } from 'react'
import { isApiError } from '../api/errors.ts'
import { messageFor, type ApiOperation } from '../api/messages.ts'
import { PageState } from '../design-system/components/PageState.tsx'
import { pageStateKindFor } from './errorKind.ts'

export interface ErrorStateProps {
  error: unknown
  onRetry?: () => void
  retrying?: boolean
  operation?: ApiOperation
  /** Acción para 404 (por ejemplo "Cambiar de organización"). */
  notFoundAction?: ReactNode
}

/** Estado de página común para el error de una consulta (spec web-app-shell). */
export function ErrorState({ error, onRetry, retrying, operation, notFoundAction }: ErrorStateProps) {
  const kind = pageStateKindFor(error)
  const traceId = isApiError(error) ? (error.traceId ?? undefined) : undefined
  const message = kind === 'error' ? messageFor(error, operation) : null
  return (
    <PageState
      kind={kind}
      title={message?.title}
      description={message?.description}
      onRetry={onRetry}
      retrying={retrying}
      traceId={traceId}
      action={kind === 'notFound' ? notFoundAction : undefined}
    />
  )
}

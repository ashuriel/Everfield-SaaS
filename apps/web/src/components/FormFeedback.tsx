import { isApiError, isOfflineError } from '../api/errors.ts'
import { messageFor, type ApiOperation } from '../api/messages.ts'
import { Button } from '../design-system/components/Button.tsx'
import { Notice } from '../design-system/components/Notice.tsx'

/** Aviso de error de una escritura: mensaje en español, traceId plegado y reintento si procede. */
export function FormError({ error, operation, onRetry }: { error: unknown; operation: ApiOperation; onRetry?: () => void }) {
  const message = messageFor(error, operation)
  const offline = isOfflineError(error)
  return (
    <Notice
      tone={offline || (isApiError(error) && error.status >= 500) ? 'error' : 'warning'}
      title={message.title}
      traceId={isApiError(error) ? (error.traceId ?? undefined) : undefined}
      action={
        message.retry && onRetry ? (
          <Button variant="secondary" icon="reintentar" onClick={onRetry}>
            Reintentar
          </Button>
        ) : undefined
      }
    >
      {message.description}
    </Notice>
  )
}

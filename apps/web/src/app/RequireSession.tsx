import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { isApiError } from '../api/errors.ts'
import { ErrorState } from '../components/ErrorState.tsx'
import { PageState } from '../design-system/components/PageState.tsx'
import { useSession } from '../features/session/api.ts'
import { loginPathWithReturn } from './paths.ts'

/**
 * Si cualquier consulta o escritura responde 401, descarta la caché (los borradores
 * se conservan en la pestaña) y lleva a iniciar sesión recordando la ruta (D6).
 */
function useUnauthorizedRedirect() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const currentPath = `${location.pathname}${location.search}`

  useEffect(() => {
    let handled = false
    const handle = (error: unknown) => {
      if (handled || !isApiError(error) || error.status !== 401) return
      handled = true
      queueMicrotask(() => {
        queryClient.clear()
        navigate(loginPathWithReturn(currentPath), { replace: true })
      })
    }
    const offQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') handle(event.action.error)
    })
    const offMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') handle(event.action.error)
    })
    return () => {
      offQueries()
      offMutations()
    }
  }, [queryClient, navigate, currentPath])
}

/** Guarda de sesión: protege todo salvo /iniciar-sesion (D6). */
export function RequireSession() {
  const location = useLocation()
  const session = useSession()
  useUnauthorizedRedirect()

  if (session.isPending) return <PageState kind="loading" loadingLabel="Comprobando la sesión…" />
  if (session.isError) {
    if (isApiError(session.error) && session.error.status === 401) {
      return <Navigate to={loginPathWithReturn(`${location.pathname}${location.search}`)} replace />
    }
    return (
      <main className="app-centered">
        <ErrorState error={session.error} onRetry={() => session.refetch()} retrying={session.isFetching} operation="session" />
      </main>
    )
  }
  return <Outlet />
}

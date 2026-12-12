import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Link, Outlet, useParams } from 'react-router'
import { isApiError } from '../api/errors.ts'
import { ErrorState } from '../components/ErrorState.tsx'
import { queryKeys } from '../api/queryClient.ts'
import type { OrganizationView } from '../domain/models.ts'
import { catalogQuery } from '../features/farm/api.ts'
import { useOrganization, useSession } from '../features/session/api.ts'
import { AppShell } from '../features/shell/AppShell.tsx'
import { OrganizationContext, type OrganizationContextValue } from './organizationContext.ts'
import { OrganizationLoading } from './OrganizationLoading.tsx'
import { ORGANIZATIONS_PATH } from './paths.ts'

export function ChangeOrganizationLink() {
  return (
    <Link to={`${ORGANIZATIONS_PATH}?cambiar=1`} className="app-button-link">
      Cambiar de organización
    </Link>
  )
}

/** Tiempo mínimo de la pantalla de carga (D15); en Vitest no se espera. */
const MIN_LOADING_MS = import.meta.env.MODE === 'test' ? 0 : 600

function useMinimumElapsed(ms: number): boolean {
  const [elapsed, setElapsed] = useState(ms <= 0)
  useEffect(() => {
    if (ms <= 0) return
    const timer = setTimeout(() => setElapsed(true), ms)
    return () => clearTimeout(timer)
  }, [ms])
  return elapsed
}

/** Guarda de organización (GET /organizations/{id}) con el rol propio en contexto (D6). */
function OrganizationGuard({ organizationId }: { organizationId: string }) {
  const organization = useOrganization(organizationId)
  const session = useSession()
  const queryClient = useQueryClient()
  // Datos iniciales: el catálogo agrícola que usan casi todas las pantallas. Un error
  // (por ejemplo 403 para `member`) no bloquea la entrada: cada pantalla lo explica.
  // Sin reintento aquí: es solo la precarga; cada pantalla aplica su propia política (D5).
  const catalog = useQuery({ ...catalogQuery(organizationId), enabled: organization.isSuccess, retry: false })
  const elapsed = useMinimumElapsed(MIN_LOADING_MS)
  // Una vez dentro, la pantalla de carga no vuelve aunque una pantalla recargue el catálogo.
  const [entered, setEntered] = useState(false)
  const catalogSettled = catalog.isSuccess || catalog.isError
  const canEnter = Boolean(organization.data && session.data) && catalogSettled && elapsed
  if (canEnter && !entered) setEntered(true)

  const value = useMemo<OrganizationContextValue | null>(() => {
    if (!organization.data || !session.data) return null
    return {
      organization: organization.data,
      userId: session.data.userId,
      draftScope: { userId: session.data.userId, organizationId: organization.data.id },
    }
  }, [organization.data, session.data])

  if (organization.isError) {
    const notFound = isApiError(organization.error) && organization.error.status === 404
    return (
      <main className="app-centered">
        <ErrorState
          error={organization.error}
          operation="organization"
          onRetry={notFound ? undefined : () => organization.refetch()}
          retrying={organization.isFetching}
          notFoundAction={<ChangeOrganizationLink />}
        />
      </main>
    )
  }
  if (!value || !(entered || canEnter)) {
    const known = organization.data ?? queryClient.getQueryData<OrganizationView[]>(queryKeys.organizations)?.find((row) => row.id === organizationId)
    return (
      <OrganizationLoading
        name={known?.name ?? null}
        roleLabel={known?.roleLabel ?? null}
        locality={catalog.data?.farms[0]?.data.locality ?? null}
        done={[session.isSuccess, organization.isSuccess, catalogSettled].filter(Boolean).length}
        total={3}
      />
    )
  }

  return (
    <OrganizationContext.Provider value={value}>
      <AppShell>
        <Outlet />
      </AppShell>
    </OrganizationContext.Provider>
  )
}

/** Cada organización se monta con su propia `key`: nada del árbol anterior sobrevive (D5). */
export function OrganizationLayout() {
  const { organizationId = '' } = useParams()
  return <OrganizationGuard key={organizationId} organizationId={organizationId} />
}

import { useMemo } from 'react'
import { Link, Outlet, useParams } from 'react-router'
import { isApiError } from '../api/errors.ts'
import { ErrorState } from '../components/ErrorState.tsx'
import { PageState } from '../design-system/components/PageState.tsx'
import { useOrganization, useSession } from '../features/session/api.ts'
import { AppShell } from '../features/shell/AppShell.tsx'
import { OrganizationContext, type OrganizationContextValue } from './organizationContext.ts'
import { ORGANIZATIONS_PATH } from './paths.ts'

export function ChangeOrganizationLink() {
  return (
    <Link to={`${ORGANIZATIONS_PATH}?cambiar=1`} className="app-button-link">
      Cambiar de organización
    </Link>
  )
}

/** Guarda de organización (GET /organizations/{id}) con el rol propio en contexto (D6). */
function OrganizationGuard({ organizationId }: { organizationId: string }) {
  const organization = useOrganization(organizationId)
  const session = useSession()

  const value = useMemo<OrganizationContextValue | null>(() => {
    if (!organization.data || !session.data) return null
    return {
      organization: organization.data,
      userId: session.data.userId,
      draftScope: { userId: session.data.userId, organizationId: organization.data.id },
    }
  }, [organization.data, session.data])

  if (organization.isPending || session.isPending) {
    return (
      <main className="app-centered">
        <PageState kind="loading" loadingLabel="Abriendo la organización…" />
      </main>
    )
  }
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
  if (!value) return null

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

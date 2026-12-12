import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { clearForOrganizationChange } from '../../api/queryClient.ts'
import { LOGIN_PATH, orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Logo } from '../../components/Logo.tsx'
import { Button } from '../../design-system/components/Button.tsx'
import { Notice } from '../../design-system/components/Notice.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { Icon } from '../../design-system/icons/Icon.tsx'
import { messageFor } from '../../api/messages.ts'
import { useLogout, useOrganizations } from './api.ts'
import styles from './OrganizationsPage.module.css'

/** Selector de organización (M02, M03, D02). */
export function OrganizationsPage() {
  const organizations = useOrganizations()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const logout = useLogout()
  const [params] = useSearchParams()
  const switching = params.has('cambiar')
  const location = useLocation()
  const mustClear = (location.state as { clearCache?: boolean } | null)?.clearCache === true

  // Al llegar tras perder el acceso a una organización: descartar su caché (D5).
  useEffect(() => {
    if (!mustClear) return
    clearForOrganizationChange(queryClient)
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
  }, [mustClear, queryClient, navigate, location.pathname, location.search])

  function choose(organizationId: string) {
    // D5: descartar toda la caché antes de entrar a otra organización.
    clearForOrganizationChange(queryClient)
    navigate(orgPath(organizationId))
  }

  async function signOut() {
    await logout.mutateAsync()
    navigate(LOGIN_PATH, { replace: true })
  }

  let content
  if (organizations.isPending) {
    content = <PageState kind="loading" loadingLabel="Cargando tus organizaciones…" />
  } else if (organizations.isError) {
    content = (
      <ErrorState
        error={organizations.error}
        onRetry={() => organizations.refetch()}
        retrying={organizations.isFetching}
        operation="organizations"
      />
    )
  } else if (organizations.data.length === 0) {
    content = (
      <section className={styles.empty} aria-labelledby="sin-organizaciones">
        <span className={styles.emptyIcon}>
          <Icon name="org" size={32} />
        </span>
        <h1 id="sin-organizaciones" className={styles.title}>
          Sin organizaciones
        </h1>
        <p className={styles.text}>
          Tu cuenta todavía no pertenece a ninguna organización. Para entrar, pide a quien administra la organización que te
          añada como miembro.
        </p>
      </section>
    )
  } else if (organizations.data.length === 1 && !switching) {
    return <Navigate to={orgPath(organizations.data[0]!.id)} replace />
  } else {
    content = (
      <>
        <h1 className={styles.title}>Elige una organización</h1>
        <p className={styles.text}>Los datos que veas y registres serán de la organización que elijas.</p>
        <ul className={styles.list} aria-label="Organizaciones">
          {organizations.data.map((organization) => (
            <li key={organization.id}>
              <button type="button" className={styles.card} onClick={() => choose(organization.id)}>
                <span className={styles.cardIcon}>
                  <Icon name="finca" />
                </span>
                <span className={styles.cardText}>
                  <span className={styles.cardName}>{organization.name}</span>
                  <span className={styles.cardRole}>Rol: {organization.roleLabel}</span>
                </span>
                <Icon name="chev" />
              </button>
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        <Logo onDark />
      </header>
      <main className={styles.main}>
        {content}
        {logout.isError ? (
          <Notice tone="error" title={messageFor(logout.error, 'logout').title}>
            {messageFor(logout.error, 'logout').description}
          </Notice>
        ) : null}
        <div className={styles.footer}>
          <Button variant="text" icon="salir" onClick={signOut} loading={logout.isPending} loadingText="Cerrando sesión…">
            Cerrar sesión
          </Button>
        </div>
      </main>
    </div>
  )
}

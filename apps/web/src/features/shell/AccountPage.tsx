import { Link, useNavigate } from 'react-router'
import { messageFor } from '../../api/messages.ts'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { LOGIN_PATH, ORGANIZATIONS_PATH, orgPath } from '../../app/paths.ts'
import { Card, PageHeader } from '../../components/Page.tsx'
import { Button } from '../../design-system/components/Button.tsx'
import { Notice } from '../../design-system/components/Notice.tsx'
import { Icon } from '../../design-system/icons/Icon.tsx'
import { useLogout } from '../session/api.ts'
import styles from './AccountPage.module.css'

/** Cuenta y organización (M21, D19). */
export function AccountPage() {
  const { organization, userId } = useActiveOrganization()
  const logout = useLogout()
  const navigate = useNavigate()

  async function signOut() {
    try {
      await logout.mutateAsync()
      navigate(LOGIN_PATH, { replace: true })
    } catch {
      // El aviso de error se muestra abajo; la sesión sigue abierta.
    }
  }

  return (
    <div className="app-stack">
      <PageHeader eyebrow="Cuenta" title="Tu cuenta" />
      <Card title="Organización activa">
        <p className={styles.orgName}>{organization.name}</p>
        <p className="app-muted">Tu rol: {organization.roleLabel}</p>
        <ul className={styles.actions}>
          <li>
            <Link to={`${ORGANIZATIONS_PATH}?cambiar=1`} className={styles.action}>
              <Icon name="org" />
              <span>Cambiar de organización</span>
              <Icon name="chev" />
            </Link>
          </li>
          {organization.role === 'admin' ? (
            <li>
              <Link to={orgPath(organization.id, 'miembros')} className={styles.action}>
                <Icon name="usuario" />
                <span>Miembros</span>
                <Icon name="chev" />
              </Link>
            </li>
          ) : null}
        </ul>
      </Card>
      <Card title="Sesión">
        <dl className={styles.details}>
          <dt>Usuario</dt>
          <dd>{userId}</dd>
        </dl>
        {logout.isError ? (
          <Notice tone="error" title={messageFor(logout.error, 'logout').title}>
            {messageFor(logout.error, 'logout').description}
          </Notice>
        ) : null}
        <div>
          <Button variant="secondary" icon="salir" onClick={signOut} loading={logout.isPending} loadingText="Cerrando sesión…">
            Cerrar sesión
          </Button>
        </div>
      </Card>
    </div>
  )
}

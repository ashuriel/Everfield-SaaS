import { useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { ORGANIZATIONS_PATH, orgPath } from '../../app/paths.ts'
import { Logo } from '../../components/Logo.tsx'
import { Button } from '../../design-system/components/Button.tsx'
import { Sheet } from '../../design-system/components/Sheet.tsx'
import { Icon, type IconName } from '../../design-system/icons/Icon.tsx'
import styles from './AppShell.module.css'

interface Section {
  label: string
  shortLabel: string
  icon: IconName
  segment: string
}

/** Secciones de este corte (Reportes queda fuera del cambio). */
const SECTIONS: Section[] = [
  { label: 'Inicio', shortLabel: 'Inicio', icon: 'inicio', segment: '' },
  { label: 'Finca y ciclos', shortLabel: 'Finca', icon: 'finca', segment: 'finca' },
  { label: 'Inventario', shortLabel: 'Inventario', icon: 'inventario', segment: 'inventario' },
  { label: 'Ventas', shortLabel: 'Ventas', icon: 'ventas', segment: 'ventas' },
]

/** Las rutas de detalle activan su sección (fincas/… y ciclos/… pertenecen a Finca). */
function sectionFor(pathname: string, organizationId: string): string {
  const rest = pathname.slice(orgPath(organizationId).length).split('/').filter(Boolean)[0] ?? ''
  if (rest === 'fincas' || rest === 'ciclos' || rest === 'finca') return 'finca'
  if (rest === 'inventario' || rest === 'ventas') return rest
  return rest === '' ? '' : rest
}

const REGISTER_ACTIONS: { label: string; description: string; icon: IconName; segment: string }[] = [
  { label: 'Labor', description: 'Fertilización, riego, siembra y otras tareas con sus insumos.', icon: 'labor', segment: 'registrar/labor' },
  { label: 'Cosecha', description: 'Lo producido y su reparto: comercializable, rechazo y merma.', icon: 'cosecha', segment: 'registrar/cosecha' },
  { label: 'Venta', description: 'Producto del inventario, cantidad, precio y comprador.', icon: 'ventas', segment: 'ventas/nueva' },
]

export function RegisterActions({ onChoose }: { onChoose: () => void }) {
  const { organization } = useActiveOrganization()
  return (
    <ul className={styles.registerList}>
      {REGISTER_ACTIONS.map((action) => (
        <li key={action.segment}>
          <Link to={orgPath(organization.id, ...action.segment.split('/'))} className={styles.registerAction} onClick={onChoose}>
            <span className={styles.registerIcon}>
              <Icon name={action.icon} />
            </span>
            <span className={styles.registerText}>
              <span className={styles.registerLabel}>{action.label}</span>
              <span className={styles.registerDescription}>{action.description}</span>
            </span>
            <Icon name="chev" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/**
 * Estructura de la organización activa: barra superior (organización sobre vaina en
 * móvil; pestañas, "Registrar" y cuenta desde 1024 px) y barra inferior por debajo de 1024 px.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { organization } = useActiveOrganization()
  const { pathname } = useLocation()
  const [registerOpen, setRegisterOpen] = useState(false)
  const active = sectionFor(pathname, organization.id)
  const home = orgPath(organization.id)
  const sectionTo = (segment: string) => (segment ? orgPath(organization.id, segment) : home)

  return (
    <div className={styles.shell}>
      <a href="#contenido" className={styles.skip}>
        Ir al contenido
      </a>
      <header className={styles.topBar}>
        <div className={styles.topInner}>
          <Link to={home} className={styles.logo} aria-label="Everfield, inicio">
            <Logo onDark />
          </Link>
          {/* Sin aria-label: el nombre accesible debe contener el texto visible (WCAG 2.5.3). */}
          <Link to={`${ORGANIZATIONS_PATH}?cambiar=1`} className={styles.org}>
            <span className={styles.orgEyebrow}>Organización</span>{' '}
            <span className={styles.orgName}>
              {organization.name}
              <Icon name="chevD" size={20} />
            </span>
            <span className="visually-hidden">. Cambiar de organización</span>
          </Link>
          <nav className={styles.tabs} aria-label="Navegación principal">
            {SECTIONS.map((section) => (
              <Link
                key={section.segment}
                to={sectionTo(section.segment)}
                className={styles.tab}
                aria-current={active === section.segment ? 'page' : undefined}
              >
                {section.label}
              </Link>
            ))}
          </nav>
          <div className={styles.topActions}>
            <span className={styles.desktopOnly}>
              <Button icon="mas" onClick={() => setRegisterOpen(true)}>
                Registrar
              </Button>
            </span>
            <Link to={orgPath(organization.id, 'cuenta')} className={styles.account} aria-label="Tu cuenta">
              <Icon name="usuario" />
            </Link>
          </div>
        </div>
      </header>

      <main id="contenido" className={styles.main} tabIndex={-1}>
        {children}
      </main>

      <nav className={styles.bottomNav} aria-label="Navegación inferior">
        {SECTIONS.slice(0, 2).map((section) => (
          <BottomItem key={section.segment} section={section} to={sectionTo(section.segment)} active={active === section.segment} />
        ))}
        <button type="button" className={styles.registerButton} onClick={() => setRegisterOpen(true)}>
          <span className={styles.registerBlock}>
            <Icon name="mas" />
          </span>
          Registrar
        </button>
        {SECTIONS.slice(2).map((section) => (
          <BottomItem key={section.segment} section={section} to={sectionTo(section.segment)} active={active === section.segment} />
        ))}
      </nav>

      <Sheet open={registerOpen} onClose={() => setRegisterOpen(false)} title="¿Qué quieres registrar?">
        <RegisterActions onChoose={() => setRegisterOpen(false)} />
      </Sheet>
    </div>
  )
}

function BottomItem({ section, to, active }: { section: Section; to: string; active: boolean }) {
  return (
    <Link to={to} className={styles.bottomItem} aria-current={active ? 'page' : undefined}>
      <Icon name={section.icon} />
      {section.shortLabel}
    </Link>
  )
}

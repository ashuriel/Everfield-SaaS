import { Link, useParams } from 'react-router'
import { ORGANIZATIONS_PATH, orgPath } from '../../app/paths.ts'
import { PageState } from '../../design-system/components/PageState.tsx'

/** Ruta desconocida: "No encontrado" con vuelta al inicio de la organización o al selector. */
export function NotFoundPage() {
  const { organizationId } = useParams()
  const target = organizationId ? orgPath(organizationId) : ORGANIZATIONS_PATH
  const content = (
    <PageState
      kind="notFound"
      title="No encontrado"
      description="Esta dirección no existe en Everfield. Puede que el enlace esté incompleto."
      action={
        <Link to={target} className="app-button-link" data-variant="primary">
          {organizationId ? 'Volver al inicio' : 'Ir a mis organizaciones'}
        </Link>
      }
    />
  )
  return organizationId ? content : <main className="app-centered">{content}</main>
}

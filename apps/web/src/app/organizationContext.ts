import { createContext, useContext } from 'react'
import type { OrganizationView } from '../domain/models.ts'
import type { DraftScope } from '../lib/drafts.ts'

export interface OrganizationContextValue {
  organization: OrganizationView
  userId: string
  /** Ámbito de los borradores de formulario de esta persona en esta organización. */
  draftScope: DraftScope
}

export const OrganizationContext = createContext<OrganizationContextValue | null>(null)

/** Organización activa (confirmada con GET /organizations/{id}) y rol propio. */
export function useActiveOrganization(): OrganizationContextValue {
  const value = useContext(OrganizationContext)
  if (!value) throw new Error('useActiveOrganization debe usarse dentro de la ruta /o/:organizationId')
  return value
}

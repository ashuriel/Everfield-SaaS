/**
 * Semillas de identidad de la simulación (pruebas y escenarios): mismas cuentas, IDs,
 * organizaciones y membresías que DevelopmentOrganizations del perfil integration.
 */
import type { MembershipRole } from './types.ts'

/** Usuarios de la simulación completa: mismos IDs que el perfil integration del backend. */
export const DEMO_USERS = {
  'productor.demo': 'user-1',
  'sin-organizaciones.demo': 'user-2',
  'administrador.demo': 'user-3',
} as const

export interface OrganizationIdentitySeed {
  id: string
  name: string
  memberships: { id: string; userId: string; role: MembershipRole; active: boolean }[]
}

export function seedIdentity(): OrganizationIdentitySeed[] {
  return [
    {
      id: 'org-1',
      name: 'Finca Los Pinos',
      memberships: [{ id: 'membership-1', userId: 'user-1', role: 'admin', active: true }],
    },
    {
      id: 'org-2',
      name: 'Cooperativa del Valle',
      memberships: [
        { id: 'membership-2', userId: 'user-1', role: 'member', active: true },
        { id: 'membership-3', userId: 'user-3', role: 'admin', active: true },
      ],
    },
  ]
}

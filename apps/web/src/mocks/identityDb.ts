/**
 * Identidad, organizaciones y membresías de la simulación completa (modo `all`),
 * con las cuentas e IDs del perfil integration del backend.
 *
 * Reglas de la simulación (no hay contraseñas reales en el repositorio):
 * - Las tres cuentas demo aceptan cualquier contraseña no vacía, salvo
 *   `incorrecta`, que responde 401 como una credencial inválida.
 * - Cinco 401 seguidos bloquean el inicio de sesión 30 segundos (429 + Retry-After).
 * - Con una sesión ya abierta, un nuevo inicio de sesión responde 409.
 * La sesión vive en memoria y en sessionStorage de la pestaña para sobrevivir a una recarga.
 */
import { newId } from './http.ts'
import { DEMO_USERS, seedIdentity, type OrganizationIdentitySeed } from './seeds.ts'
import type { MembershipRole } from './types.ts'

export const WRONG_PASSWORD = 'incorrecta'
export const MAX_FAILED_LOGINS = 5
export const LOCKOUT_SECONDS = 30
const SESSION_KEY = 'everfield.simulacion.sesion'

interface IdentityState {
  organizations: OrganizationIdentitySeed[]
  sessionUserId: string | null
  failedLogins: number
  lockedUntil: number
}

function storedSession(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(SESSION_KEY) ?? null
  } catch {
    return null
  }
}

function persistSession(userId: string | null): void {
  try {
    if (userId) globalThis.sessionStorage?.setItem(SESSION_KEY, userId)
    else globalThis.sessionStorage?.removeItem(SESSION_KEY)
  } catch {
    // sessionStorage no disponible: la sesión queda solo en memoria.
  }
}

function createState(): IdentityState {
  return { organizations: seedIdentity(), sessionUserId: storedSession(), failedLogins: 0, lockedUntil: 0 }
}

let state = createState()

export function resetIdentityDb(): void {
  persistSession(null)
  state = createState()
}

export function sessionUserId(): string | null {
  return state.sessionUserId
}

export function knownUserIds(): string[] {
  return Object.values(DEMO_USERS)
}

export type LoginResult =
  | { ok: true; userId: string }
  | { ok: false; status: 400 | 401 | 409 }
  | { ok: false; status: 429; retryAfter: number }

export function login(username: unknown, password: unknown, now = Date.now()): LoginResult {
  if (typeof username !== 'string' || !username.trim() || typeof password !== 'string' || !password) {
    return { ok: false, status: 400 }
  }
  if (state.lockedUntil > now) return { ok: false, status: 429, retryAfter: Math.ceil((state.lockedUntil - now) / 1000) }
  if (state.sessionUserId) return { ok: false, status: 409 }
  const userId = DEMO_USERS[username.trim() as keyof typeof DEMO_USERS]
  if (!userId || password === WRONG_PASSWORD) {
    state.failedLogins += 1
    if (state.failedLogins >= MAX_FAILED_LOGINS) {
      state.failedLogins = 0
      state.lockedUntil = now + LOCKOUT_SECONDS * 1000
    }
    return { ok: false, status: 401 }
  }
  state.failedLogins = 0
  state.sessionUserId = userId
  persistSession(userId)
  return { ok: true, userId }
}

export function logout(): void {
  state.sessionUserId = null
  persistSession(null)
}

function findOrganization(organizationId: string) {
  return state.organizations.find((organization) => organization.id === organizationId) ?? null
}

/** Membresía activa de la persona en la organización, o null (→ 404). */
export function activeMembership(organizationId: string, userId: string | null) {
  if (!userId) return null
  return findOrganization(organizationId)?.memberships.find((membership) => membership.userId === userId && membership.active) ?? null
}

export function organizationsFor(userId: string) {
  return state.organizations.flatMap((organization) => {
    const membership = organization.memberships.find((candidate) => candidate.userId === userId && candidate.active)
    return membership ? [{ id: organization.id, name: organization.name, role: membership.role }] : []
  })
}

export function organizationFor(organizationId: string, userId: string) {
  const organization = findOrganization(organizationId)
  const membership = activeMembership(organizationId, userId)
  return organization && membership ? { id: organization.id, name: organization.name, role: membership.role } : null
}

export function listMemberships(organizationId: string) {
  return findOrganization(organizationId)?.memberships.map((membership) => ({ ...membership })) ?? []
}

export function getMembership(organizationId: string, membershipId: string) {
  return findOrganization(organizationId)?.memberships.find((membership) => membership.id === membershipId) ?? null
}

export type MembershipWriteResult =
  | { ok: true; status: 200 | 201 | 204; membership?: OrganizationIdentitySeed['memberships'][number] }
  | { ok: false; status: 400; errors: Record<string, string[]> }
  | { ok: false; status: 404 | 409 }

/** Roles asignables en la API en memoria: farm_manager es solo de demostración. */
function validRole(role: unknown): role is MembershipRole {
  return role === 'admin' || role === 'member' || role === 'farm_manager'
}

/** Alta o reactivación, como DevelopmentOrganizations.AddAsync del backend. */
export function addMembership(organizationId: string, userId: unknown, role: unknown): MembershipWriteResult {
  const organization = findOrganization(organizationId)
  if (!organization) return { ok: false, status: 404 }
  if (!validRole(role)) return { ok: false, status: 400, errors: { role: ['Role must be admin, member or farm_manager.'] } }
  if (typeof userId !== 'string' || !knownUserIds().includes(userId)) {
    return { ok: false, status: 400, errors: { userId: ['An existing user is required.'] } }
  }
  const existing = organization.memberships.find((membership) => membership.userId === userId)
  if (existing?.active) return { ok: false, status: 409 }
  if (existing) {
    existing.active = true
    existing.role = role
    return { ok: true, status: 201, membership: { ...existing } }
  }
  const membership = { id: newId('membership'), userId, role, active: true }
  organization.memberships.push(membership)
  return { ok: true, status: 201, membership: { ...membership } }
}

export function changeRole(organizationId: string, membershipId: string, role: unknown): MembershipWriteResult {
  const membership = getMembership(organizationId, membershipId)
  if (!membership || !membership.active) return { ok: false, status: 404 }
  if (!validRole(role)) return { ok: false, status: 400, errors: { role: ['Role must be admin, member or farm_manager.'] } }
  membership.role = role
  return { ok: true, status: 200, membership: { ...membership } }
}

export function deactivateMembership(organizationId: string, membershipId: string): MembershipWriteResult {
  const membership = getMembership(organizationId, membershipId)
  if (!membership) return { ok: false, status: 404 }
  membership.active = false
  return { ok: true, status: 204 }
}

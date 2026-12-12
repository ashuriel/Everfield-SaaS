/** Handlers de identidad, organizaciones y membresías (solo en la simulación completa). */
import { http } from 'msw'
import { API, csrfProblem, hasValidCsrf, issueCsrfToken, json, noContent, problem, readBody, validation } from './http.ts'
import {
  activeMembership,
  addMembership,
  changeRole,
  deactivateMembership,
  getMembership,
  listMemberships,
  login,
  logout,
  organizationFor,
  organizationsFor,
  sessionUserId,
  type MembershipWriteResult,
} from './identityDb.ts'

const ORG = `${API}/organizations/:organizationId`

/** 401 sin sesión; 404 sin membresía activa; 403 si no es admin. */
function adminGuard(organizationId: string): Response | null {
  const userId = sessionUserId()
  if (!userId) return problem(401)
  const membership = activeMembership(organizationId, userId)
  if (!membership) return problem(404)
  if (membership.role !== 'admin') return problem(403)
  return null
}

function membershipResponse(result: MembershipWriteResult, organizationId: string): Response {
  if (!result.ok) {
    if (result.status === 400) return validation(result.errors)
    if (result.status === 409) return problem(409, { detail: 'This user already has an active membership.' })
    return problem(result.status)
  }
  if (result.status === 204) return noContent()
  const headers: Record<string, string> =
    result.status === 201 && result.membership
      ? { Location: `${API}/organizations/${organizationId}/memberships/${result.membership.id}` }
      : {}
  return json(result.membership ?? {}, { status: result.status, headers })
}

export function identityHandlers() {
  return [
    http.get(`${API}/identity/csrf`, () => json({ token: issueCsrfToken() })),

    http.post(`${API}/identity/login`, async ({ request }) => {
      if (!hasValidCsrf(request, 'all')) return csrfProblem()
      const body = await readBody<{ username: string; password: string }>(request)
      const result = login(body?.username, body?.password)
      if (result.ok) return noContent()
      if (result.status === 400) {
        return validation({
          ...(body?.username ? {} : { username: ['The username field is required.'] }),
          ...(body?.password ? {} : { password: ['The password field is required.'] }),
        })
      }
      if (result.status === 429) return problem(429, {}, { 'Retry-After': String(result.retryAfter) })
      return problem(result.status)
    }),

    http.get(`${API}/identity/session`, () => {
      const userId = sessionUserId()
      return userId ? json({ userId }) : problem(401)
    }),

    http.post(`${API}/identity/logout`, ({ request }) => {
      if (!sessionUserId()) return problem(401)
      if (!hasValidCsrf(request, 'all')) return csrfProblem()
      logout()
      return noContent()
    }),

    http.get(`${API}/organizations`, () => {
      const userId = sessionUserId()
      return userId ? json(organizationsFor(userId)) : problem(401)
    }),

    http.get(ORG, ({ params }) => {
      const userId = sessionUserId()
      if (!userId) return problem(401)
      const organization = organizationFor(String(params.organizationId), userId)
      return organization ? json(organization) : problem(404)
    }),

    http.get(`${ORG}/memberships`, ({ params }) => {
      const organizationId = String(params.organizationId)
      return adminGuard(organizationId) ?? json(listMemberships(organizationId))
    }),

    http.post(`${ORG}/memberships`, async ({ params, request }) => {
      const organizationId = String(params.organizationId)
      const denied = adminGuard(organizationId)
      if (denied) return denied
      if (!hasValidCsrf(request, 'all')) return csrfProblem()
      const body = await readBody<{ userId: string; role: string }>(request)
      return membershipResponse(addMembership(organizationId, body?.userId, body?.role), organizationId)
    }),

    http.get(`${ORG}/memberships/:membershipId`, ({ params }) => {
      const organizationId = String(params.organizationId)
      const denied = adminGuard(organizationId)
      if (denied) return denied
      const membership = getMembership(organizationId, String(params.membershipId))
      return membership ? json({ ...membership }) : problem(404)
    }),

    http.put(`${ORG}/memberships/:membershipId/role`, async ({ params, request }) => {
      const organizationId = String(params.organizationId)
      const denied = adminGuard(organizationId)
      if (denied) return denied
      if (!hasValidCsrf(request, 'all')) return csrfProblem()
      const body = await readBody<{ role: string }>(request)
      return membershipResponse(changeRole(organizationId, String(params.membershipId), body?.role), organizationId)
    }),

    http.delete(`${ORG}/memberships/:membershipId`, ({ params, request }) => {
      const organizationId = String(params.organizationId)
      const denied = adminGuard(organizationId)
      if (denied) return denied
      if (!hasValidCsrf(request, 'all')) return csrfProblem()
      return membershipResponse(deactivateMembership(organizationId, String(params.membershipId)), organizationId)
    }),
  ]
}

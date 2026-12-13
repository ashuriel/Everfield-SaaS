/** Adaptador de identidad y organizaciones (API real de Backend o simulación completa). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { csrfHeader, fetchCsrfToken, identityClient, unwrap } from '../../api/client.ts'
import { isApiError } from '../../api/errors.ts'
import type { components } from '../../api/generated/identity.ts'
import { clearSessionData, queryKeys } from '../../api/queryClient.ts'
import { ROLE_LABELS } from '../../domain/labels.ts'
import type { OrganizationView } from '../../domain/models.ts'
import { clearDraftsExcept } from '../../lib/drafts.ts'

type OrganizationDto = components['schemas']['Organization']

export interface SessionView {
  userId: string
}

export function toOrganizationView(dto: OrganizationDto): OrganizationView {
  return { id: dto.id, name: dto.name, role: dto.role, roleLabel: ROLE_LABELS[dto.role] }
}

export function useSession() {
  return useQuery({
    queryKey: queryKeys.session,
    queryFn: async (): Promise<SessionView> => {
      const session = unwrap(await identityClient().GET('/identity/session'))
      return { userId: session.userId }
    },
    staleTime: 60_000,
  })
}

export function useOrganizations() {
  return useQuery({
    queryKey: queryKeys.organizations,
    queryFn: async () => unwrap(await identityClient().GET('/organizations')).map(toOrganizationView),
  })
}

export function useOrganization(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.organization(organizationId),
    queryFn: async () =>
      toOrganizationView(unwrap(await identityClient().GET('/organizations/{organizationId}', { params: { path: { organizationId } } }))),
  })
}

export interface Credentials {
  username: string
  password: string
}

/**
 * Inicio de sesión: csrf → login → csrf. Un 409 (sesión ya activa) cuenta como éxito y se
 * vuelve a consultar la sesión (D6). El token CSRF se renueva tras el login porque el de la
 * sesión anónima deja de valer (identity-organizations.v1.yaml, paso 4). Devuelve la sesión.
 */
export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ username, password }: Credentials): Promise<SessionView> => {
      try {
        await identityClient().POST('/identity/login', { params: { header: csrfHeader() }, body: { username, password } })
      } catch (error) {
        if (!(isApiError(error) && error.status === 409)) throw error
      }
      await fetchCsrfToken()
      queryClient.removeQueries({ queryKey: queryKeys.session })
      const session = await queryClient.fetchQuery({
        queryKey: queryKeys.session,
        queryFn: async () => ({ userId: unwrap(await identityClient().GET('/identity/session')).userId }),
      })
      clearDraftsExcept(session.userId)
      return session
    },
  })
}

/** Cierre de sesión: csrf → logout, y siempre limpia caché y borradores (D5, D7). */
export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      try {
        await identityClient().POST('/identity/logout', { params: { header: csrfHeader() } })
      } catch (error) {
        // Un 401 significa que la sesión ya no existe: el cierre se completa igual.
        if (!(isApiError(error) && error.status === 401)) throw error
      }
    },
    onSuccess: () => clearSessionData(queryClient),
  })
}

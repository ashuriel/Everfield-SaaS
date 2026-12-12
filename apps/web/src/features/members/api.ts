/** Adaptador de membresías (API real de Backend). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { csrfHeader, identityClient, unwrap } from '../../api/client.ts'
import type { components } from '../../api/generated/identity.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { ROLE_LABELS } from '../../domain/labels.ts'
import type { MembershipRole } from '../../domain/contract.ts'
import type { MembershipView } from '../../domain/models.ts'

type MembershipDto = components['schemas']['Membership']

export function toMembershipView(dto: MembershipDto): MembershipView {
  return { id: dto.id, userId: dto.userId, role: dto.role, roleLabel: ROLE_LABELS[dto.role], active: dto.active }
}

/** Activas primero; dentro de cada grupo, por identificador de usuario. */
export function sortMemberships(memberships: MembershipView[]): MembershipView[] {
  return [...memberships].sort((a, b) => Number(b.active) - Number(a.active) || a.userId.localeCompare(b.userId, 'es'))
}

export function useMemberships(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.memberships(organizationId),
    queryFn: async () => {
      const list = unwrap(
        await identityClient().GET('/organizations/{organizationId}/memberships', { params: { path: { organizationId } } }),
      )
      return sortMemberships(list.map(toMembershipView))
    },
  })
}

function useInvalidateMemberships(organizationId: string) {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.memberships(organizationId) })
}

export function useAddMembership(organizationId: string) {
  const invalidate = useInvalidateMemberships(organizationId)
  return useMutation({
    mutationFn: async (input: { userId: string; role: MembershipRole }) =>
      toMembershipView(
        unwrap(
          await identityClient().POST('/organizations/{organizationId}/memberships', {
            params: { path: { organizationId }, header: csrfHeader() },
            body: input,
          }),
        ),
      ),
    onSuccess: invalidate,
  })
}

export function useChangeRole(organizationId: string) {
  const invalidate = useInvalidateMemberships(organizationId)
  return useMutation({
    mutationFn: async ({ membershipId, role }: { membershipId: string; role: MembershipRole }) =>
      toMembershipView(
        unwrap(
          await identityClient().PUT('/organizations/{organizationId}/memberships/{membershipId}/role', {
            params: { path: { organizationId, membershipId }, header: csrfHeader() },
            body: { role },
          }),
        ),
      ),
    onSettled: invalidate,
  })
}

export function useDeactivateMembership(organizationId: string) {
  const invalidate = useInvalidateMemberships(organizationId)
  return useMutation({
    mutationFn: async (membershipId: string) => {
      await identityClient().DELETE('/organizations/{organizationId}/memberships/{membershipId}', {
        params: { path: { organizationId, membershipId }, header: csrfHeader() },
      })
    },
    onSettled: invalidate,
  })
}

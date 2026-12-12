import { afterEach, describe, expect, it, vi } from 'vitest'
import { draftKey, loadDraft, saveDraft } from '../lib/drafts.ts'
import { ApiError, OfflineError } from './errors.ts'
import { clearForOrganizationChange, clearSessionData, createQueryClient, queryKeys, shouldRetry } from './queryClient.ts'

afterEach(() => sessionStorage.clear())

describe('claves de consulta', () => {
  it('todo dato de organización empieza por ["org", id]', () => {
    expect(queryKeys.memberships('org-1')).toEqual(['org', 'org-1', 'memberships'])
    expect(queryKeys.scoped('org-1', 'cycles', { farmId: 'f-1' })).toEqual(['org', 'org-1', 'cycles', { farmId: 'f-1' }])
    expect(queryKeys.session).toEqual(['session'])
    expect(queryKeys.organizations).toEqual(['organizations'])
  })
})

describe('reintentos', () => {
  it('no reintenta 4xx', () => {
    for (const status of [400, 401, 403, 404, 409, 412, 429]) {
      expect(shouldRetry(0, new ApiError(status, null))).toBe(false)
    }
  })

  it('reintenta una vez red y 5xx', () => {
    expect(shouldRetry(0, new OfflineError())).toBe(true)
    expect(shouldRetry(1, new OfflineError())).toBe(false)
    expect(shouldRetry(0, new ApiError(503, null))).toBe(true)
    expect(shouldRetry(1, new ApiError(500, null))).toBe(false)
  })
})

describe('limpieza', () => {
  function seeded() {
    const client = createQueryClient()
    client.setQueryData(queryKeys.scoped('org-1', 'cycles'), [{ id: 'c-1', name: 'Plátano 2026' }])
    client.setQueryData(queryKeys.memberships('org-1'), [{ id: 'm-1' }])
    client.setQueryData(queryKeys.organizations, [{ id: 'org-1' }, { id: 'org-2' }])
    return client
  }

  it('tras cambiar de organización no queda ninguna consulta de org-1', () => {
    const client = seeded()
    clearForOrganizationChange(client)
    expect(client.getQueryCache().findAll({ queryKey: queryKeys.org('org-1') })).toHaveLength(0)
    expect(client.getQueryCache().getAll()).toHaveLength(0)
  })

  it('al cerrar sesión se borran la caché y los borradores', () => {
    const client = seeded()
    const scope = { userId: 'user-1', organizationId: 'org-1' }
    saveDraft(scope, 'venta', { quantity: '3' })
    sessionStorage.setItem('otra.app', 'se conserva')
    expect(loadDraft(scope, 'venta')).toEqual({ quantity: '3' })

    clearSessionData(client)

    expect(client.getQueryCache().findAll({ queryKey: queryKeys.org('org-1') })).toHaveLength(0)
    expect(sessionStorage.getItem(draftKey(scope, 'venta'))).toBeNull()
    expect(sessionStorage.getItem('otra.app')).toBe('se conserva')
  })

  it('un 401 en cualquier consulta avisa de la sesión vencida', async () => {
    const onUnauthorized = vi.fn()
    const client = createQueryClient({ onUnauthorized })
    await client
      .fetchQuery({
        queryKey: queryKeys.session,
        queryFn: () => Promise.reject(new ApiError(401, { status: 401 })),
      })
      .catch(() => undefined)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('no usa almacenamiento persistente', () => {
    const client = seeded()
    expect(client).toBeDefined()
    expect(localStorage.length).toBe(0)
  })
})

describe('borradores', () => {
  it('la clave separa usuario, organización y formulario', () => {
    expect(draftKey({ userId: 'user-1', organizationId: 'org-2' }, 'cosecha')).toBe('everfield.borrador.user-1.org-2.cosecha')
  })

  it('un borrador corrupto se descarta', () => {
    const scope = { userId: 'u', organizationId: 'o' }
    sessionStorage.setItem(draftKey(scope, 'labor'), '{no es json')
    expect(loadDraft(scope, 'labor')).toBeNull()
    expect(sessionStorage.getItem(draftKey(scope, 'labor'))).toBeNull()
  })
})

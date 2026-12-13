import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'
import { sortMemberships } from './api.ts'

const server = setupMockApi('all')

async function openMembers(path = '/o/org-1/miembros') {
  await signIn('productor.demo')
  const view = renderApp(path)
  return view
}

describe('Miembros', () => {
  it('ordena las activas primero', () => {
    const sorted = sortMemberships([
      { id: 'a', userId: 'user-9', role: 'member', roleLabel: 'Miembro', active: false },
      { id: 'b', userId: 'user-3', role: 'admin', roleLabel: 'Administrador', active: true },
    ])
    expect(sorted.map((member) => member.id)).toEqual(['b', 'a'])
  })

  it('lista usuario, rol y estado con texto', async () => {
    server.use(
      http.get('/api/v1/organizations/:organizationId/memberships', () =>
        HttpResponse.json([
          { id: 'm-old', userId: 'user-2', role: 'member', active: false },
          { id: 'membership-1', userId: 'user-1', role: 'admin', active: true },
        ]),
      ),
    )
    await openMembers()
    const list = await screen.findByRole('list', { name: 'Membresías' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent(/user-1.*Administrador.*Activa/)
    expect(rows[1]).toHaveTextContent(/user-2.*Miembro.*Desactivada/)
    expect(within(rows[1]!).queryByRole('button', { name: /Cambiar rol/ })).toBeNull()
  })

  it('con rol member, el 403 muestra "Sin permiso para esta acción" sin reintentar', async () => {
    await openMembers('/o/org-2/miembros')
    expect(await screen.findByRole('heading', { name: 'Sin permiso para esta acción' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })

  it('añade user-2 como Miembro y aparece activo', async () => {
    const user = userEvent.setup()
    await openMembers()
    await user.click(await screen.findByRole('button', { name: 'Añadir miembro' }))
    expect(screen.getByText(/No se envían invitaciones por correo/)).toBeInTheDocument()
    await user.type(screen.getByLabelText(/Identificador de usuario/), 'user-2')
    await user.click(screen.getByRole('button', { name: 'Añadir miembro' }))
    expect(await screen.findByText('user-2 se añadió como Miembro.')).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Membresías' })
    await waitFor(() => expect(within(list).getByText('user-2').closest('li')).toHaveTextContent('Activa'))
  })

  it('409 explica que ya es miembro y conserva lo escrito', async () => {
    const user = userEvent.setup()
    await openMembers()
    await user.click(await screen.findByRole('button', { name: 'Añadir miembro' }))
    await user.type(screen.getByLabelText(/Identificador de usuario/), 'user-1')
    await user.click(screen.getByRole('button', { name: 'Añadir miembro' }))
    expect(await screen.findByText('Ya es miembro o hubo un cambio simultáneo')).toBeInTheDocument()
    expect(screen.getByLabelText(/Identificador de usuario/)).toHaveValue('user-1')
  })

  it('400 de usuario inexistente aparece junto al campo', async () => {
    const user = userEvent.setup()
    await openMembers()
    await user.click(await screen.findByRole('button', { name: 'Añadir miembro' }))
    await user.type(screen.getByLabelText(/Identificador de usuario/), 'user-99')
    await user.click(screen.getByRole('button', { name: 'Añadir miembro' }))
    const field = screen.getByLabelText(/Identificador de usuario/)
    await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'))
    expect(field).toHaveAccessibleDescription(/No se puede añadir ese identificador/)
  })

  it('cambia el rol tras confirmar', async () => {
    const user = userEvent.setup()
    await signIn('productor.demo')
    await fetch('/api/v1/identity/csrf')
      .then((response) => response.json())
      .then(({ token }: { token: string }) =>
        fetch('/api/v1/organizations/org-1/memberships', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
          body: JSON.stringify({ userId: 'user-2', role: 'member' }),
        }),
      )
    renderApp('/o/org-1/miembros')
    await user.click(await screen.findByRole('button', { name: 'Cambiar rol de user-2' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cambiar rol' })
    expect(dialog).toHaveTextContent('user-2 pasará de Miembro a Administrador.')
    await user.click(within(dialog).getByRole('button', { name: 'Cambiar rol' }))
    expect(await screen.findByText('user-2 ahora es Administrador.')).toBeInTheDocument()
  })

  it('un 409 al cambiar el rol avisa y recarga la lista', async () => {
    const user = userEvent.setup()
    let listCalls = 0
    server.use(
      http.get('/api/v1/organizations/:organizationId/memberships', () => {
        listCalls += 1
        return HttpResponse.json([{ id: 'membership-1', userId: 'user-1', role: 'admin', active: true }])
      }),
      http.put('/api/v1/organizations/:organizationId/memberships/:membershipId/role', () =>
        HttpResponse.json({ status: 409, traceId: 't' }, { status: 409, headers: { 'Content-Type': 'application/problem+json' } }),
      ),
    )
    await openMembers()
    await user.click(await screen.findByRole('button', { name: 'Cambiar rol de user-1' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Cambiar rol' })).getByRole('button', { name: 'Cambiar rol' }))
    expect(await screen.findByText('La membresía cambió mientras la veías')).toBeInTheDocument()
    await waitFor(() => expect(listCalls).toBeGreaterThan(1))
  })

  it('desactivar la propia membresía advierte, limpia la caché y lleva a /organizaciones', async () => {
    const user = userEvent.setup()
    const { router, queryClient } = await openMembers()
    await user.click(await screen.findByRole('button', { name: 'Desactivar a user-1' }))
    const dialog = await screen.findByRole('dialog', { name: 'Desactivar tu propia membresía' })
    expect(dialog).toHaveTextContent('Perderás el acceso a esta organización')
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/organizaciones'))
    await waitFor(() => expect(queryClient.getQueryCache().findAll({ queryKey: ['org', 'org-1'] })).toHaveLength(0))
  })
})

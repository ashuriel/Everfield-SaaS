import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Button } from './Button.tsx'
import { Dialog } from './Dialog.tsx'
import { Sheet } from './Sheet.tsx'

function SheetHarness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Registrar</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="¿Qué quieres registrar?">
        <a href="#labor">Labor</a>
      </Sheet>
    </>
  )
}

describe('Sheet', () => {
  it('se abre, se cierra con Escape y devuelve el foco al disparador', async () => {
    const user = userEvent.setup()
    render(<SheetHarness />)
    const trigger = screen.getByRole('button', { name: 'Registrar' })
    await user.click(trigger)
    expect(screen.getByRole('dialog', { name: '¿Qué quieres registrar?' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Labor' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it('el botón cerrar tiene nombre accesible y cierra la hoja', async () => {
    const user = userEvent.setup()
    render(<SheetHarness />)
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

function DialogHarness({ onConfirm, loading = false }: { onConfirm: (reason?: string) => void; loading?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Suspender ciclo</Button>
      <Dialog
        open={open}
        title="Suspender el ciclo"
        description="El ciclo deja de aceptar registros hasta reactivarlo."
        confirmLabel="Suspender"
        tone="danger"
        reason={{ label: 'Motivo' }}
        loading={loading}
        onConfirm={onConfirm}
        onCancel={() => setOpen(false)}
      />
    </>
  )
}

describe('Dialog', () => {
  it('con el motivo vacío no confirma y marca el campo', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<DialogHarness onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'Suspender ciclo' }))
    await user.click(screen.getByRole('button', { name: 'Suspender' }))
    expect(onConfirm).not.toHaveBeenCalled()
    const reason = screen.getByRole('textbox', { name: /Motivo/ })
    expect(reason).toHaveAttribute('aria-invalid', 'true')
    expect(reason).toHaveAccessibleDescription('Escribe el motivo para continuar.')
    expect(reason).toHaveFocus()
  })

  it('con motivo confirma y entrega el texto', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<DialogHarness onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'Suspender ciclo' }))
    await user.type(screen.getByRole('textbox', { name: /Motivo/ }), '  Sequía prolongada  ')
    await user.click(screen.getByRole('button', { name: 'Suspender' }))
    expect(onConfirm).toHaveBeenCalledWith('Sequía prolongada')
  })

  it('Escape cancela y devuelve el foco', async () => {
    const user = userEvent.setup()
    render(<DialogHarness onConfirm={() => {}} />)
    const trigger = screen.getByRole('button', { name: 'Suspender ciclo' })
    await user.click(trigger)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it('mientras confirma, Escape no lo cierra', async () => {
    const user = userEvent.setup()
    function Open() {
      return (
        <Dialog
          open
          title="Desactivar membresía"
          confirmLabel="Desactivar"
          tone="danger"
          loading
          onConfirm={() => {}}
          onCancel={() => {}}
        />
      )
    }
    render(<Open />)
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Desactivar membresía' })).toBeVisible()
  })
})

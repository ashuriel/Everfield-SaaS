import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button } from './Button.tsx'
import { PageState } from './PageState.tsx'
import { PAGE_STATE_TEXT, type PageStateKind } from './pageStateText.ts'

describe('PageState', () => {
  it('la carga muestra un esqueleto accesible y ninguna cifra', () => {
    const { container } = render(<PageState kind="loading" />)
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/\d/)
  })

  it.each<Exclude<PageStateKind, 'loading'>>(['empty', 'error', 'forbidden', 'notFound', 'conflict', 'offline'])(
    'el estado %s muestra su título en español',
    (kind) => {
      render(<PageState kind={kind} onRetry={() => {}} />)
      expect(screen.getByRole('heading', { name: PAGE_STATE_TEXT[kind].title })).toBeInTheDocument()
    },
  )

  it('error y sin conexión ofrecen Reintentar', async () => {
    const onRetry = vi.fn()
    const { rerender } = render(<PageState kind="error" onRetry={onRetry} traceId="t-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(screen.getByText('t-1')).not.toBeVisible()

    rerender(<PageState kind="offline" onRetry={onRetry} />)
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })

  it('"Sin permiso" y "No encontrado o sin acceso" no ofrecen reintentar', () => {
    const { rerender } = render(<PageState kind="forbidden" onRetry={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Sin permiso para esta acción' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()

    rerender(<PageState kind="notFound" onRetry={() => {}} />)
    expect(screen.getByRole('heading', { name: 'No encontrado o sin acceso' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })

  it('el estado vacío ofrece la acción principal', () => {
    render(
      <PageState
        kind="empty"
        title="Aún no hay ventas"
        description="Las ventas que registres aparecerán aquí."
        action={<Button>Registrar venta</Button>}
      />,
    )
    expect(screen.getByRole('button', { name: 'Registrar venta' })).toBeInTheDocument()
  })
})

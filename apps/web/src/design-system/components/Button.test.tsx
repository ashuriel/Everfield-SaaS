import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Icon } from '../icons/Icon.tsx'
import { Button } from './Button.tsx'

const css = readFileSync(resolve(process.cwd(), 'src/design-system/components/Button.module.css'), 'utf8')

describe('Button', () => {
  it('mide 56 px de alto mediante el token de control', () => {
    const rule = css.match(/\.button\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toMatch(/height:\s*var\(--control-height\)/)
    expect(rule).toMatch(/min-width:\s*var\(--touch-min\)/)
  })

  it('el primario usa flamboyán y cambia a #A92D18 al pasar el puntero', () => {
    expect(css).toMatch(/\.primary\s*\{[^}]*var\(--color-action-primary\)/)
    expect(css).toMatch(/\.primary:hover[^{]*\{[^}]*var\(--color-action-primary-hover\)/)
  })

  it('ejecuta la acción al pulsar', async () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Guardar</Button>)
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('en estado cargando ignora nuevas pulsaciones y lo anuncia', async () => {
    const onClick = vi.fn()
    render(
      <Button loading loadingText="Guardando…" onClick={onClick}>
        Confirmar venta
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Guardando…' })
    expect(button).toHaveAttribute('aria-busy', 'true')
    await userEvent.click(button)
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('un botón de envío en estado cargando no vuelve a enviar el formulario', async () => {
    const onSubmit = vi.fn((event: Event) => event.preventDefault())
    render(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <Button type="submit" loading>
          Confirmar
        </Button>
      </form>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('el ícono del botón es decorativo y el nombre accesible es el texto', () => {
    render(<Button icon="mas">Registrar</Button>)
    const button = screen.getByRole('button', { name: 'Registrar' })
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('Icon', () => {
  it('con etiqueta tiene nombre accesible', () => {
    render(<Icon name="cerrar" label="Cerrar" />)
    expect(screen.getByRole('img', { name: 'Cerrar' })).toBeInTheDocument()
  })

  it('sin etiqueta se oculta a los lectores de pantalla', () => {
    const { container } = render(<Icon name="inicio" />)
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})

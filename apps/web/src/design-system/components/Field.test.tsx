import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { Field, SelectField } from './Field.tsx'

const css = readFileSync(resolve(process.cwd(), 'src/design-system/components/Field.module.css'), 'utf8')

describe('Field', () => {
  it('mide 56 px y usa el borde de campo de 5.1:1', () => {
    const rule = css.match(/\.input\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toMatch(/height:\s*var\(--control-height\)/)
    expect(rule).toMatch(/border:\s*2px solid var\(--color-border-input\)/)
    expect(rule).toMatch(/font-size:\s*var\(--text-body-m-size\)/)
  })

  it('asocia la etiqueta visible con el campo', () => {
    render(<Field label="Usuario" autoComplete="username" />)
    expect(screen.getByLabelText('Usuario')).toHaveAttribute('type', 'text')
  })

  it('la contraseña usa el tipo password', () => {
    render(<Field label="Contraseña" type="password" />)
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password')
  })

  it('muestra la unidad junto a la cantidad y la nombra para lectores de pantalla', () => {
    render(<Field label="Cantidad producida" type="quantity" unit="quintal_do" />)
    const input = screen.getByLabelText('Cantidad producida (quintales)')
    expect(input).toHaveAttribute('inputmode', 'decimal')
    expect(screen.getByText('qq')).toBeVisible()
  })

  it('el error queda asociado al campo y lo marca como inválido', () => {
    render(<Field label="Usuario" error="Escribe tu usuario." required />)
    const input = screen.getByRole('textbox', { name: /Usuario/ })
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Escribe tu usuario.')
    expect(input).toBeRequired()
  })

  it('la ayuda también describe el campo', () => {
    render(<Field label="Fecha" type="date" hint="Por defecto, hoy." />)
    expect(screen.getByLabelText('Fecha')).toHaveAccessibleDescription('Por defecto, hoy.')
  })

  it('acepta escritura', async () => {
    render(<Field label="Usuario" />)
    const input = screen.getByLabelText('Usuario')
    await userEvent.type(input, 'productor.demo')
    expect(input).toHaveValue('productor.demo')
  })
})

describe('SelectField', () => {
  it('ofrece las opciones con etiqueta y error asociados', async () => {
    render(
      <SelectField
        label="Tipo de cosecha"
        placeholder="Elige una opción"
        error="Elige el tipo de cosecha."
        options={[
          { value: 'parcial', label: 'Parcial' },
          { value: 'final', label: 'Final' },
        ]}
      />,
    )
    const select = screen.getByRole('combobox', { name: 'Tipo de cosecha' })
    expect(select).toHaveAccessibleDescription('Elige el tipo de cosecha.')
    await userEvent.selectOptions(select, 'final')
    expect(select).toHaveValue('final')
  })
})

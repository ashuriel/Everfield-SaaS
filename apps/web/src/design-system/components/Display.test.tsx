import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { Figure } from './Figure.tsx'
import { Notice } from './Notice.tsx'
import { StatusTag, type StatusTone } from './StatusTag.tsx'

describe('StatusTag', () => {
  it.each<StatusTone>(['success', 'warning', 'error', 'neutral', 'earth', 'brand'])('el tono %s lleva texto e ícono', (tone) => {
    const { container } = render(<StatusTag tone={tone}>Activo</StatusTag>)
    expect(screen.getByText('Activo')).toBeInTheDocument()
    expect(container.querySelector('svg')).not.toBeNull()
  })
})

describe('Figure', () => {
  it('un valor nulo muestra "Datos insuficientes" y el motivo, sin ningún 0', () => {
    const { container } = render(
      <Figure label="Costo por quintal" value={null} format="money" missingReason="Falta registrar una cosecha" />,
    )
    expect(screen.getByText('Datos insuficientes')).toBeInTheDocument()
    expect(screen.getByText('Falta registrar una cosecha')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/0/)
  })

  it('un 0 conocido se muestra con su unidad', () => {
    render(<Figure label="Disponible" value={0} format="quantity" unit="quintal_do" />)
    expect(screen.getByText('0 qq')).toBeInTheDocument()
    expect(screen.queryByText('Datos insuficientes')).toBeNull()
  })

  it('muestra la fórmula y el rótulo parcial', () => {
    render(<Figure label="Margen" value="320" format="money" formula="Ingresos − costos" qualifier="parcial" />)
    expect(screen.getByText('RD$ 320.00')).toBeInTheDocument()
    expect(screen.getByText('Ingresos − costos')).toBeInTheDocument()
    expect(screen.getByText(/parcial/)).toBeInTheDocument()
  })
})

describe('Notice', () => {
  it('el error se anuncia y el traceId queda plegado hasta abrir el detalle', async () => {
    render(
      <Notice tone="error" title="No pudimos guardar la cosecha" traceId="00-abc-123">
        Inténtalo de nuevo.
      </Notice>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos guardar la cosecha')
    const trace = screen.getByText('00-abc-123')
    expect(trace).not.toBeVisible()
    await userEvent.click(screen.getByText('Detalle técnico'))
    expect(trace).toBeVisible()
  })

  it('los demás tonos usan una región de estado cortés', () => {
    render(<Notice tone="success" title="Venta registrada" />)
    expect(screen.getByRole('status')).toHaveTextContent('Venta registrada')
  })
})

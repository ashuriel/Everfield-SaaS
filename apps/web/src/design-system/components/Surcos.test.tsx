import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Isotipo } from '../../components/Isotipo.tsx'
import { OrganizationLoading } from '../../app/OrganizationLoading.tsx'
import { Surcos } from './Surcos.tsx'

describe('Surcos', () => {
  it.each(['oscuro', 'claro'] as const)('tono %s: 40 surcos decorativos de 1.5 px generados por código', (tono) => {
    const { container } = render(<Surcos tono={tono} />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('data-surcos', tono)
    const paths = svg.querySelectorAll('path')
    expect(paths).toHaveLength(40)
    for (const path of paths) {
      expect(path).toHaveAttribute('stroke-width', '1.5')
      expect(path.getAttribute('d')).toMatch(/^M[-\d.]+ [-\d.]+ Q.+ T/)
    }
  })
})

describe('Isotipo', () => {
  it('usa src/assets/isotipo.svg, decorativo por defecto y con disco claro sobre fondo oscuro', () => {
    const { container, rerender } = render(<Isotipo size={24} />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toMatch(/isotipo\.svg/)
    expect(img).toHaveAttribute('alt', '')
    expect(img).toHaveAttribute('width', '24')
    expect(container.querySelector('svg')).toBeNull()
    rerender(<Isotipo size={32} onDark />)
    expect(container.firstElementChild!.tagName.toLowerCase()).toBe('span')
  })
})

describe('Pantalla de carga de la organización', () => {
  it('anuncia la entrada con role="status" y muestra el progreso', () => {
    const { getByRole } = render(<OrganizationLoading name="Finca Los Pinos" locality="Jarabacoa" roleLabel="Administrador" done={2} total={3} />)
    expect(getByRole('status')).toHaveTextContent('Entrando a Finca Los Pinos')
    expect(getByRole('status')).toHaveTextContent('Jarabacoa · Administrador')
    expect(getByRole('progressbar', { name: 'Progreso de la carga' })).toHaveAttribute('aria-valuenow', '67')
  })

  it('sin nombre todavía dice "Entrando a la organización"', () => {
    const { getByRole } = render(<OrganizationLoading name={null} locality={null} roleLabel={null} done={0} total={3} />)
    expect(getByRole('status')).toHaveTextContent('Entrando a la organización')
  })
})

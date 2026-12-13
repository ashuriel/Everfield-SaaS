// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')
const base = readFileSync(new URL('./base.css', import.meta.url), 'utf8')
const entry = readFileSync(new URL('./index.css', import.meta.url), 'utf8')

function token(name: string): string | undefined {
  const match = tokens.match(new RegExp(`${name}:\\s*([^;]+);`))
  return match?.[1]?.trim().toLowerCase()
}

describe('tokens del modo Vaina (B) con marca y superficies D18', () => {
  it.each([
    ['--color-bg-app', '#fafaf9'],
    ['--color-bg-surface', '#ffffff'],
    ['--color-vaina', '#3a2417'],
    ['--color-bg-subtle', '#f6efe6'],
    ['--color-bg-dark', '#1e1a17'],
    ['--color-text-primary', '#2a1c14'],
    ['--color-text-secondary', '#5a4a40'],
    ['--color-text-on-dark-muted', '#ebd9c7'],
    ['--color-border-default', '#e7e5e4'],
    ['--color-border-input', '#7a6a5e'],
    ['--color-action-primary', '#c9361e'],
    ['--color-action-primary-hover', '#a92d18'],
    ['--color-chart-highlight', '#f2c14e'],
    ['--color-chart-2', '#7a9e4f'],
    ['--color-feedback-error-fg', '#a61b1b'],
    ['--control-height', '56px'],
    ['--touch-min', '48px'],
    ['--text-body-m-size', '17px'],
    ['--font-ui', 'var(--font-atkinson)'],
  ])('%s = %s', (name, value) => {
    expect(token(name)).toBe(value)
  })

  it('el cuerpo usa la fuente de interfaz de 17 px y desactiva cursivas sintéticas', () => {
    expect(base).toMatch(/font-size:\s*var\(--text-body-m-size\)/)
    expect(base).toMatch(/font-synthesis:\s*none/)
    expect(base).not.toMatch(/font-style:\s*italic/)
  })

  it('el foco es visible', () => {
    expect(base).toMatch(/:focus-visible\s*\{[^}]*outline:/)
  })

  it('las fuentes se sirven desde la aplicación, sin dominios externos', () => {
    expect(entry).toContain('@fontsource/atkinson-hyperlegible-next')
    expect(entry).toContain('@fontsource/montserrat')
    expect(`${entry}${tokens}${base}`).not.toMatch(/https?:\/\//)
  })
})

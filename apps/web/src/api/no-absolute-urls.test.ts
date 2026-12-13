// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * La aplicación solo llama a la API con rutas relativas /api/v1 (spec web-api-client).
 * Busca URLs http:// y https:// en src/, salvo la simulación, los tipos generados y las
 * pruebas (que usan URLs ajenas como entrada maliciosa, p. ej. ?volver=https://…).
 */
const SRC = resolve(process.cwd(), 'src')
const EXCLUDED_DIRS = new Set(['mocks', 'generated'])
const SELF = resolve(SRC, 'api/no-absolute-urls.test.ts')
const ABSOLUTE_URL = /https?:\/\/[^\s'"`)]+/g

function scan(root: string): string[] {
  const findings: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry)
      if (statSync(path).isDirectory()) {
        if (!EXCLUDED_DIRS.has(entry)) walk(path)
        continue
      }
      if (!/\.(ts|tsx|css|html)$/.test(entry) || /\.test\.tsx?$/.test(entry) || resolve(path) === SELF) continue
      const lines = readFileSync(path, 'utf8').split('\n')
      lines.forEach((line, index) => {
        for (const match of line.matchAll(ABSOLUTE_URL)) {
          findings.push(`${relative(root, path).replaceAll('\\', '/')}:${index + 1} ${match[0]}`)
        }
      })
    }
  }
  walk(root)
  return findings
}

describe('rutas de la API', () => {
  it('src/ no contiene URLs absolutas (fuera de mocks/ y generated/)', () => {
    expect(scan(SRC)).toEqual([])
  })
})

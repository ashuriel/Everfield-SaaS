#!/usr/bin/env node
/**
 * Genera los tipos de la API con openapi-typescript.
 *   npm run api:types   → escribe src/api/generated/*.ts
 *   npm run api:check   → regenera en memoria y falla si los archivos difieren
 *
 * Fuentes:
 *   - ../../docs/openapi/identity-organizations.v1.yaml (contrato de Backend, solo lectura)
 *   - ../../docs/openapi/agriculture.v1.json (contrato de Backend, solo lectura)
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import openapiTS, { astToString } from 'openapi-typescript'

const here = dirname(fileURLToPath(import.meta.url))
const webRoot = resolve(here, '..')
const outDir = resolve(webRoot, 'src/api/generated')

const SOURCES = [
  { input: resolve(webRoot, '../../docs/openapi/identity-organizations.v1.yaml'), output: 'identity.ts' },
  { input: resolve(webRoot, '../../docs/openapi/agriculture.v1.json'), output: 'agriculture.ts' },
]

const checkOnly = process.argv.includes('--check')

async function generate({ input }) {
  const ast = await openapiTS(pathToFileURL(input), {
    alphabetize: false,
    exportType: true,
    defaultNonNullable: false,
  })
  const source = relative(webRoot, input).replaceAll('\\', '/')
  const header =
    `/**\n * Generado por "npm run api:types" desde ${source}.\n * No editar a mano: cambia el contrato y vuelve a generar.\n */\n\n`
  return header + astToString(ast)
}

let stale = 0
for (const entry of SOURCES) {
  const content = await generate(entry)
  const target = resolve(outDir, entry.output)
  if (checkOnly) {
    const current = existsSync(target) ? readFileSync(target, 'utf8').replaceAll('\r\n', '\n') : null
    if (current !== content) {
      stale += 1
      console.error(`✗ ${relative(webRoot, target)} no corresponde a su contrato.`)
    } else {
      console.log(`✓ ${relative(webRoot, target)}`)
    }
  } else {
    mkdirSync(outDir, { recursive: true })
    writeFileSync(target, content)
    console.log(`→ ${relative(webRoot, target)}`)
  }
}

if (stale) {
  console.error('\nEjecuta "npm run api:types" para regenerar los tipos.')
  process.exit(1)
}

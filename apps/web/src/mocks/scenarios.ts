/**
 * Escenarios forzados (D9): `?escenario=<valor>` en la URL de la página o
 * `localStorage["everfield.escenario"]`. Solo afectan a rutas simuladas con ámbito
 * de organización: las agrícolas siempre y las de membresías en el modo `all`.
 */
import { delay, http, HttpResponse } from 'msw'
import { API, json, problem } from './http.ts'
import type { MockMode } from './types.ts'

export const SCENARIOS = ['403', '404', '412', '500', 'sin-conexion', 'vacio', 'lento'] as const
export type Scenario = (typeof SCENARIOS)[number]

export const SCENARIO_STORAGE_KEY = 'everfield.escenario'
export const SLOW_DELAY_MS = 2_000

export const SCENARIO_LABELS: Record<Scenario, string> = {
  '403': 'Sin permiso (403)',
  '404': 'No encontrado (404)',
  '412': 'Conflicto de versión en escrituras (412)',
  '500': 'Error del servidor (500)',
  'sin-conexion': 'Sin conexión',
  vacio: 'Listas vacías',
  lento: 'Respuestas lentas (2 s)',
}

function isScenario(value: string | null | undefined): value is Scenario {
  return (SCENARIOS as readonly string[]).includes(value ?? '')
}

export function currentScenario(): Scenario | null {
  try {
    const fromUrl = new URL(globalThis.location.href).searchParams.get('escenario')
    if (isScenario(fromUrl)) return fromUrl
    const stored = globalThis.localStorage?.getItem(SCENARIO_STORAGE_KEY)
    return isScenario(stored) ? stored : null
  } catch {
    return null
  }
}

export function setStoredScenario(scenario: Scenario | null): void {
  if (scenario) globalThis.localStorage.setItem(SCENARIO_STORAGE_KEY, scenario)
  else globalThis.localStorage.removeItem(SCENARIO_STORAGE_KEY)
}

const LIST_PATH = /\/(farms|production-units|crops|cycles|field-activities|harvests|items|movements|buyers|sales|memberships|units-of-measure)$/

const EMPTY_DASHBOARD = {
  periodStart: null,
  periodEnd: new Date().toISOString().slice(0, 10),
  activeCycle: null,
  indicators: [],
}

/**
 * Handler que va antes que los demás: aplica el escenario o devuelve `undefined`
 * para que la solicitud siga al handler normal.
 */
export function scenarioHandler(mode: MockMode) {
  return http.all(`${API}/organizations/:organizationId/*`, async ({ request }) => {
    const scenario = currentScenario()
    if (!scenario) return undefined
    const path = new URL(request.url).pathname
    if (mode === 'farm' && path.includes('/memberships')) return undefined
    const isRead = request.method === 'GET'

    switch (scenario) {
      case '403':
        return problem(403, { detail: 'Escenario forzado: sin permiso.' })
      case '404':
        return problem(404, { detail: 'Escenario forzado: no encontrado.' })
      case '500':
        return problem(500, { detail: 'Escenario forzado: error del servidor.' })
      case 'sin-conexion':
        return HttpResponse.error()
      case '412':
        return isRead ? undefined : problem(412, { detail: 'Escenario forzado: el recurso cambió.', available: '0.0000' })
      case 'vacio':
        if (!isRead) return undefined
        if (LIST_PATH.test(path)) return json([])
        if (path.endsWith('/dashboard')) return json(EMPTY_DASHBOARD)
        return undefined
      case 'lento':
        await delay(SLOW_DELAY_MS)
        return undefined
    }
  })
}

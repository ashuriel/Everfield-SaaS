import { http, HttpResponse } from 'msw'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { farmClient, farmWriteHeaders, identityClient, csrfHeader, newIdempotencyKey, unwrap } from '../api/client.ts'
import { ApiError } from '../api/errors.ts'
import { createMockServer, resetMockData } from './node.ts'

/** Modo farm: la identidad sería la API real; aquí un token CSRF de prueba la sustituye. */
const server = createMockServer('farm')
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  server.resetHandlers()
  resetMockData()
})
afterAll(() => server.close())

function withCsrf() {
  server.use(http.get('/api/v1/identity/csrf', () => HttpResponse.json({ token: 'tok-real' })))
}

const org1 = { organizationId: 'org-1' }
const api = () => farmClient()

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.catch((caught: unknown) => caught)
  expect(error).toBeInstanceOf(ApiError)
  return error as ApiError
}

describe('consultas de estructura', () => {
  it('lista fincas, unidades físicas y lógicas, cultivos y ciclos de org-1', async () => {
    const farms = unwrap(await api().GET('/organizations/{organizationId}/farms', { params: { path: org1 } }))
    expect(farms.map((farm) => farm.name)).toEqual(['Los Pinos'])
    expect(farms[0]?.area).toEqual({ value: '40.0000', unit: 'tarea_do' })

    const units = unwrap(
      await api().GET('/organizations/{organizationId}/farms/{farmId}/production-units', {
        params: { path: { ...org1, farmId: 'farm-los-pinos' } },
      }),
    )
    expect(units.map((unit) => [unit.code, unit.unitClass, unit.unitType])).toEqual([
      ['parcela_norte', 'fisica', 'parcela'],
      ['vivero', 'logica', 'vivero'],
    ])

    const crops = unwrap(await api().GET('/organizations/{organizationId}/crops', { params: { path: org1 } }))
    expect(crops.map((crop) => [crop.code, crop.productionUnit])).toEqual([
      ['platano', 'quintal_do'],
      ['aguacate', 'unidad'],
    ])

    const cycles = unwrap(await api().GET('/organizations/{organizationId}/cycles', { params: { path: org1 } }))
    expect(cycles).toHaveLength(1)
    expect(cycles[0]).toMatchObject({ code: 'platano_2026', status: 'activo', farmIds: ['farm-los-pinos'] })
  })

  it('org-2 tiene sus propios datos', async () => {
    const farms = unwrap(await api().GET('/organizations/{organizationId}/farms', { params: { path: { organizationId: 'org-2' } } }))
    expect(farms.map((farm) => farm.name)).toEqual(['El Valle'])
  })

  it('org-2 recibe 404 al pedir el ciclo de org-1', async () => {
    const error = await errorOf(
      api().GET('/organizations/{organizationId}/cycles/{cycleId}', {
        params: { path: { organizationId: 'org-2', cycleId: 'cycle-platano-2026' } },
      }),
    )
    expect(error.status).toBe(404)
  })

  it('una organización desconocida recibe 404', async () => {
    const error = await errorOf(api().GET('/organizations/{organizationId}/farms', { params: { path: { organizationId: 'org-x' } } }))
    expect(error.status).toBe(404)
  })

  it('el ciclo y el artículo devuelven ETag', async () => {
    const result = await api().GET('/organizations/{organizationId}/inventory/items/{itemId}', {
      params: { path: { ...org1, itemId: 'item-platano' } },
    })
    expect(result.response.headers.get('ETag')).toBe('"1"')
  })

  it('el panel no convierte en 0 lo que no puede calcular', async () => {
    const panel = unwrap(await api().GET('/organizations/{organizationId}/dashboard', { params: { path: org1 } }))
    const income = panel.indicators.find((indicator) => indicator.key === 'income')
    expect(income).toMatchObject({ value: null, completeness: 'insufficient' })
    expect(income?.missingReason).toBeTruthy()
    const costPerUnit = panel.indicators.find((indicator) => indicator.key === 'costPerUnit')
    expect(costPerUnit?.value).toBe('284.6154')
  })
})

describe('escrituras', () => {
  it('400 sin X-CSRF-Token', async () => {
    const response = await fetch('/api/v1/organizations/org-1/harvests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': newIdempotencyKey() },
      body: '{}',
    })
    expect(response.status).toBe(400)
    const body = (await response.json()) as { traceId?: string }
    expect(body.traceId).toBeTruthy()
  })

  it('la cosecha crea una entrada_cosecha con la parte comercializable', async () => {
    withCsrf()
    const harvest = unwrap(
      await api().POST('/organizations/{organizationId}/harvests', {
        params: { path: org1, header: farmWriteHeaders(newIdempotencyKey()) },
        body: {
          cycleUnitId: 'cu-parcela-norte-2026',
          harvestType: 'parcial',
          harvestedOn: '2026-12-12',
          unit: 'quintal_do',
          produced: '10',
          marketable: '8.5',
          rejected: '1',
          waste: '0.5',
          rejectedReason: 'Fruta pequeña',
          wasteReason: 'Golpes',
        },
      }),
    )
    expect(harvest.status).toBe('confirmado')
    const movements = unwrap(
      await api().GET('/organizations/{organizationId}/inventory/items/{itemId}/movements', {
        params: { path: { ...org1, itemId: 'item-platano' } },
      }),
    )
    expect(movements[0]).toMatchObject({
      movementType: 'entrada_cosecha',
      quantity: '8.5000',
      balanceAfter: '20.5000',
      sourceType: 'lote_cosecha',
      sourceId: harvest.id,
    })
  })

  it('la cosecha rechaza con 400 si producido ≠ comercializable + rechazo + merma o falta el motivo', async () => {
    withCsrf()
    const error = await errorOf(
      api().POST('/organizations/{organizationId}/harvests', {
        params: { path: org1, header: farmWriteHeaders(newIdempotencyKey()) },
        body: {
          cycleUnitId: 'cu-parcela-norte-2026',
          harvestType: 'parcial',
          harvestedOn: '2026-12-12',
          unit: 'quintal_do',
          produced: '10',
          marketable: '8',
          rejected: '1',
          waste: '0',
        },
      }),
    )
    expect(error.status).toBe(400)
    expect(Object.keys(error.fieldErrors)).toEqual(expect.arrayContaining(['produced', 'rejectedReason']))
  })

  it('la venta crea un despacho_venta y descuenta existencias', async () => {
    withCsrf()
    const sale = unwrap(
      await api().POST('/organizations/{organizationId}/sales', {
        params: { path: org1, header: farmWriteHeaders(newIdempotencyKey()) },
        body: {
          buyerId: 'buyer-mercado-jarabacoa',
          soldOn: '2026-12-12',
          lines: [{ itemId: 'item-platano', quantity: '5', unitPrice: '1500' }],
        },
      }),
    )
    expect(sale).toMatchObject({ code: 'V-0001', status: 'confirmado', documentClass: 'interno_no_fiscal', total: { amount: '7500.0000' } })
    const item = unwrap(
      await api().GET('/organizations/{organizationId}/inventory/items/{itemId}', { params: { path: { ...org1, itemId: 'item-platano' } } }),
    )
    expect(item.onHand).toBe('7.0000')
    const movements = unwrap(
      await api().GET('/organizations/{organizationId}/inventory/items/{itemId}/movements', {
        params: { path: { ...org1, itemId: 'item-platano' } },
      }),
    )
    expect(movements[0]).toMatchObject({ movementType: 'despacho_venta', quantity: '5.0000', sourceType: 'detalle_venta' })
  })

  it('una venta repetida con la misma Idempotency-Key se registra una vez', async () => {
    withCsrf()
    const key = newIdempotencyKey()
    const send = () =>
      api().POST('/organizations/{organizationId}/sales', {
        params: { path: org1, header: farmWriteHeaders(key) },
        body: { buyerId: 'buyer-mercado-jarabacoa', soldOn: '2026-12-12', lines: [{ itemId: 'item-platano', quantity: '2', unitPrice: '1500' }] },
      })
    const first = unwrap(await send())
    const second = unwrap(await send())
    expect(second.id).toBe(first.id)
    const sales = unwrap(await api().GET('/organizations/{organizationId}/sales', { params: { path: org1 } }))
    expect(sales).toHaveLength(1)
    const item = unwrap(
      await api().GET('/organizations/{organizationId}/inventory/items/{itemId}', { params: { path: { ...org1, itemId: 'item-platano' } } }),
    )
    expect(item.onHand).toBe('10.0000')
  })

  it('la venta responde 409 con el disponible si no alcanza', async () => {
    withCsrf()
    const error = await errorOf(
      api().POST('/organizations/{organizationId}/sales', {
        params: { path: org1, header: farmWriteHeaders(newIdempotencyKey()) },
        body: { buyerId: 'buyer-mercado-jarabacoa', soldOn: '2026-12-12', lines: [{ itemId: 'item-platano', quantity: '50', unitPrice: '1500' }] },
      }),
    )
    expect(error.status).toBe(409)
    expect(error.problem).toMatchObject({ available: '12.0000', unit: 'quintal_do', itemId: 'item-platano' })
  })

  it('la venta responde 412 si el saldo cambió desde el ETag mostrado', async () => {
    withCsrf()
    const error = await errorOf(
      api().POST('/organizations/{organizationId}/sales', {
        params: { path: org1, header: { ...farmWriteHeaders(newIdempotencyKey()), 'If-Match': '"0"' } },
        body: { buyerId: 'buyer-mercado-jarabacoa', soldOn: '2026-12-12', lines: [{ itemId: 'item-platano', quantity: '1', unitPrice: '1500' }] },
      }),
    )
    expect(error.status).toBe(412)
    expect(error.problem?.available).toBe('12.0000')
  })

  it('la labor crea un consumo por insumo', async () => {
    withCsrf()
    const activity = unwrap(
      await api().POST('/organizations/{organizationId}/field-activities', {
        params: { path: org1, header: farmWriteHeaders(newIdempotencyKey()) },
        body: {
          activityType: 'fertilizacion',
          cycleUnitId: 'cu-parcela-norte-2026',
          performedOn: '2026-12-12',
          inputs: [{ itemId: 'item-fertilizante-15', quantity: '3', unit: 'saco' }],
        },
      }),
    )
    const movements = unwrap(
      await api().GET('/organizations/{organizationId}/inventory/items/{itemId}/movements', {
        params: { path: { ...org1, itemId: 'item-fertilizante-15' } },
      }),
    )
    expect(movements[0]).toMatchObject({ movementType: 'consumo', quantity: '3.0000', balanceAfter: '15.0000', sourceId: activity.id })
  })

  it('la labor exige exactamente una ubicación y responde 409 si un insumo no alcanza', async () => {
    withCsrf()
    const both = await errorOf(
      api().POST('/organizations/{organizationId}/field-activities', {
        params: { path: org1, header: farmWriteHeaders(newIdempotencyKey()) },
        body: { activityType: 'riego', cycleUnitId: 'cu-parcela-norte-2026', productionUnitId: 'pu-vivero', performedOn: '2026-12-12', inputs: [] },
      }),
    )
    expect(both.status).toBe(400)
    const short = await errorOf(
      api().POST('/organizations/{organizationId}/field-activities', {
        params: { path: org1, header: farmWriteHeaders(newIdempotencyKey()) },
        body: {
          activityType: 'fertilizacion',
          productionUnitId: 'pu-vivero',
          performedOn: '2026-12-12',
          inputs: [{ itemId: 'item-fertilizante-15', quantity: '100', unit: 'saco' }],
        },
      }),
    )
    expect(short.status).toBe(409)
    expect(short.problem?.available).toBe('18.0000')
  })

  it('en modo farm la identidad no se simula', async () => {
    const error = await identityClient()
      .POST('/identity/logout', { params: { header: csrfHeader() } })
      .catch((caught: unknown) => caught)
    // Sin handler de identidad, la solicitud no la responde la simulación.
    expect(error).toBeInstanceOf(Error)
  })
})

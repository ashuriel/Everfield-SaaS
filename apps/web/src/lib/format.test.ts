import { describe, expect, it } from 'vitest'
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatQuantity,
  isKnown,
  todayIsoDate,
  toNumber,
  unitLabel,
} from './format.ts'

describe('valor desconocido nunca es 0', () => {
  it.each([null, undefined, '', '   ', 'abc', Number.NaN, Number.POSITIVE_INFINITY])('%s → null', (value) => {
    expect(toNumber(value)).toBeNull()
    expect(isKnown(value)).toBe(false)
    expect(formatNumber(value)).toBeNull()
    expect(formatMoney(value)).toBeNull()
    expect(formatQuantity(value, 'quintal_do')).toBeNull()
  })

  it('un 0 conocido sí se muestra', () => {
    expect(formatNumber(0)).toBe('0')
    expect(formatMoney(0)).toBe('RD$ 0.00')
    expect(formatQuantity('0', 'lb')).toBe('0 lb')
  })
})

describe('números y montos en es-DO', () => {
  it('monto con separador de miles y dos decimales', () => {
    expect(formatMoney(15200)).toBe('RD$ 15,200.00')
    expect(formatMoney('15200.0000')).toBe('RD$ 15,200.00')
  })

  it('números con hasta dos decimales', () => {
    expect(formatNumber(1234567.891)).toBe('1,234,567.89')
    expect(formatNumber('12.5')).toBe('12.5')
  })
})

describe('unidades del DDL', () => {
  it('quintal_do y tarea_do se muestran como qq y tareas', () => {
    expect(formatQuantity(12, 'quintal_do')).toBe('12 qq')
    expect(formatQuantity('40', 'tarea_do')).toBe('40 tareas')
  })

  it('singular para exactamente 1', () => {
    expect(formatQuantity(1, 'tarea_do')).toBe('1 tarea')
    expect(formatQuantity(1, 'saco')).toBe('1 saco')
    expect(unitLabel('unidad', 3)).toBe('unidades')
  })

  it('una unidad desconocida se muestra tal cual', () => {
    expect(formatQuantity(2, 'racimo')).toBe('2 racimo')
  })
})

describe('fechas', () => {
  it('fecha civil corta', () => {
    expect(formatDate('2026-12-10')).toBe('10 dic 2026')
  })

  it('fecha desconocida o inválida → null', () => {
    expect(formatDate(null)).toBeNull()
    expect(formatDate('')).toBeNull()
    expect(formatDate('no-es-fecha')).toBeNull()
  })

  it('hoy en formato ISO local', () => {
    expect(todayIsoDate(new Date(2026, 11, 3, 23, 30))).toBe('2026-12-03')
  })
})

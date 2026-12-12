/**
 * Etiquetas en español de los valores del contrato (literales del DDL).
 * Cada tabla se tipa con `Record<Unión, …>`: si el contrato añade o quita un valor,
 * la compilación falla hasta actualizar la etiqueta.
 */
import type { StatusTone } from '../design-system/components/StatusTag.tsx'
import { UNIT_LABELS } from '../lib/format.ts'
import type {
  BuyerType,
  CycleStatus,
  FieldActivityStatus,
  FieldActivityType,
  HarvestStatus,
  HarvestType,
  InventoryItemType,
  InventoryMovementType,
  InventorySourceType,
  MembershipRole,
  ProductionUnitClass,
  SaleStatus,
  UnitCode,
} from './contract.ts'

/** Estados del ciclo. «Cosecha» y «Completado» según first-block-contract.md. */
export const CYCLE_STATUS_LABELS: Record<CycleStatus, string> = {
  borrador: 'Borrador',
  planificado: 'Planificado',
  programado: 'Programado',
  activo: 'Activo',
  en_cosecha: 'Cosecha',
  cosechado: 'Cosechado',
  suspendido: 'Suspendido',
  cerrado: 'Completado',
  archivado: 'Archivado',
  cancelado: 'Cancelado',
}

/** Tono de la etiqueta de estado (siempre acompañado de texto e ícono). */
export const CYCLE_STATUS_TONES: Record<CycleStatus, StatusTone> = {
  borrador: 'neutral',
  planificado: 'neutral',
  programado: 'neutral',
  activo: 'success',
  en_cosecha: 'brand',
  cosechado: 'earth',
  suspendido: 'warning',
  cerrado: 'earth',
  archivado: 'neutral',
  cancelado: 'error',
}

export const UNIT_CLASS_LABELS: Record<ProductionUnitClass, string> = {
  fisica: 'Física',
  logica: 'Lógica',
}

/** `tipo_unidad` es texto libre en el DDL: etiquetas de los valores conocidos. */
export const KNOWN_UNIT_TYPE_LABELS: Readonly<Record<string, string>> = {
  parcela: 'Parcela',
  lote: 'Lote',
  sector: 'Sector',
  vivero: 'Vivero',
  invernadero: 'Invernadero',
  bloque: 'Bloque',
}

export function unitTypeLabel(unitType: string): string {
  const known = KNOWN_UNIT_TYPE_LABELS[unitType]
  if (known) return known
  const text = unitType.replaceAll('_', ' ').trim()
  return text ? text.charAt(0).toLocaleUpperCase('es-DO') + text.slice(1) : 'Sin tipo'
}

export const ACTIVITY_TYPE_LABELS: Record<FieldActivityType, string> = {
  siembra: 'Siembra',
  riego: 'Riego',
  fertilizacion: 'Fertilización',
  proteccion_cultivo: 'Protección del cultivo',
  inspeccion: 'Inspección',
  mantenimiento: 'Mantenimiento',
  cosecha: 'Cosecha',
  general: 'Labor general',
}

export const ACTIVITY_STATUS_LABELS: Record<FieldActivityStatus, string> = {
  planificado: 'Planificada',
  en_progreso: 'En curso',
  completado: 'Completada',
  confirmado: 'Confirmada',
  cancelado: 'Cancelada',
}

export const HARVEST_TYPE_LABELS: Record<HarvestType, string> = {
  parcial: 'Parcial',
  final: 'Final',
}

export const HARVEST_STATUS_LABELS: Record<HarvestStatus, string> = {
  borrador: 'Borrador',
  pendiente_aprobacion: 'Pendiente de aprobación',
  confirmado: 'Confirmada',
  anulado: 'Anulada',
}

export const ITEM_TYPE_LABELS: Record<InventoryItemType, string> = {
  insumo: 'Insumo',
  producto_agricola: 'Producto agrícola',
  doble_proposito: 'Doble propósito',
}

export const MOVEMENT_TYPE_LABELS: Record<InventoryMovementType, string> = {
  entrada: 'Entrada',
  entrada_cosecha: 'Entrada por cosecha',
  consumo: 'Consumo en labor',
  despacho_venta: 'Salida por venta',
  merma: 'Merma',
  ajuste_entrada: 'Ajuste de entrada',
  ajuste_salida: 'Ajuste de salida',
  transferencia_entrada: 'Transferencia recibida',
  transferencia_salida: 'Transferencia enviada',
  devolucion_entrada: 'Devolución recibida',
  devolucion_salida: 'Devolución enviada',
  reversion: 'Reversión',
}

/** Sentido del movimiento sobre el saldo (restricción ck_movimientos_inventario_delta_signo). */
export const MOVEMENT_DIRECTION: Record<InventoryMovementType, 'in' | 'out' | 'either'> = {
  entrada: 'in',
  entrada_cosecha: 'in',
  ajuste_entrada: 'in',
  transferencia_entrada: 'in',
  devolucion_entrada: 'in',
  consumo: 'out',
  despacho_venta: 'out',
  merma: 'out',
  ajuste_salida: 'out',
  transferencia_salida: 'out',
  devolucion_salida: 'out',
  reversion: 'either',
}

export const SOURCE_TYPE_LABELS: Record<InventorySourceType, string> = {
  lote_cosecha: 'Lote de cosecha',
  labor_campo: 'Labor de campo',
  detalle_venta: 'Venta',
  recepcion_compra: 'Recepción de compra',
  conteo_inventario: 'Conteo de inventario',
  transferencia: 'Transferencia',
  devolucion: 'Devolución',
  ajuste_manual: 'Ajuste manual',
  reversion: 'Reversión',
}

export const BUYER_TYPE_LABELS: Record<BuyerType, string> = {
  individual: 'Persona',
  mayorista: 'Mayorista',
  minorista: 'Minorista',
  cooperativa: 'Cooperativa',
  agroindustria: 'Agroindustria',
  exportador: 'Exportador',
  otro: 'Otro',
}

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  borrador: 'Borrador',
  confirmado: 'Confirmada',
  cancelado: 'Cancelada',
}

/** Nombre completo de cada unidad (la abreviatura sale de lib/format). */
export const UNIT_CODE_LABELS: Record<UnitCode, string> = Object.fromEntries(
  Object.entries(UNIT_LABELS).map(([code, label]) => [code, label.name]),
) as Record<UnitCode, string>

export const ROLE_LABELS: Record<MembershipRole, string> = {
  admin: 'Administrador',
  member: 'Miembro',
}

/**
 * Datos sembrados de la simulación (D9), tipados con el contrato generado: si un
 * dato usa un estado o un código de unidad que el contrato no declara, la
 * compilación falla. Los IDs son opacos y únicos entre organizaciones.
 */
import type {
  Buyer,
  Crop,
  Cycle,
  Farm,
  FieldActivity,
  Harvest,
  InventoryItem,
  InventoryMovement,
  ProductionUnit,
  Sale,
  UnitOfMeasure,
} from './types.ts'

/** Datos de una organización. `unitCosts` no forma parte del contrato: alimenta el panel. */
export interface OrganizationSeed {
  farms: Farm[]
  productionUnits: ProductionUnit[]
  crops: Crop[]
  cycles: Cycle[]
  activities: FieldActivity[]
  harvests: Harvest[]
  items: InventoryItem[]
  movements: InventoryMovement[]
  buyers: Buyer[]
  sales: Sale[]
  /** Costo unitario de cada insumo (DOP por unidad del artículo). */
  unitCosts: Record<string, string>
}

export const UNITS_OF_MEASURE: UnitOfMeasure[] = [
  { code: 'm2', name: 'Metro cuadrado', dimension: 'area' },
  { code: 'ha', name: 'Hectárea', dimension: 'area' },
  { code: 'tarea_do', name: 'Tarea', dimension: 'area' },
  { code: 'kg', name: 'Kilogramo', dimension: 'masa' },
  { code: 'lb', name: 'Libra', dimension: 'masa' },
  { code: 'quintal_do', name: 'Quintal', dimension: 'masa' },
  { code: 'l', name: 'Litro', dimension: 'volumen' },
  { code: 'unidad', name: 'Unidad', dimension: 'conteo' },
  { code: 'saco', name: 'Saco', dimension: 'conteo' },
]

/** Usuarios de la simulación completa: mismos IDs que el perfil integration del backend. */
export const DEMO_USERS = {
  'productor.demo': 'user-1',
  'sin-organizaciones.demo': 'user-2',
  'administrador.demo': 'user-3',
} as const

export const DEMO_USER_NAMES: Record<string, string> = {
  'user-1': 'Productor demo',
  'user-2': 'Persona sin organizaciones',
  'user-3': 'Administrador demo',
}

function orgOne(): OrganizationSeed {
  return {
    farms: [
      {
        id: 'farm-los-pinos',
        name: 'Los Pinos',
        locality: 'Jarabacoa, La Vega',
        responsibleUserId: 'user-1',
        area: { value: '40.0000', unit: 'tarea_do' },
        location: { latitude: 19.1167, longitude: -70.6333 },
        active: true,
        productionUnitCount: 2,
        activeCycleCount: 1,
      },
    ],
    productionUnits: [
      {
        id: 'pu-parcela-norte',
        farmId: 'farm-los-pinos',
        parentUnitId: null,
        code: 'parcela_norte',
        name: 'Parcela Norte',
        unitClass: 'fisica',
        unitType: 'parcela',
        area: { value: '25.0000', unit: 'tarea_do' },
        active: true,
        activeCycleCount: 1,
      },
      {
        id: 'pu-vivero',
        farmId: 'farm-los-pinos',
        parentUnitId: null,
        code: 'vivero',
        name: 'Vivero',
        unitClass: 'logica',
        unitType: 'vivero',
        area: null,
        active: true,
        activeCycleCount: 0,
      },
    ],
    crops: [
      {
        id: 'crop-platano',
        code: 'platano',
        name: 'Plátano',
        scientificName: 'Musa × paradisiaca',
        productionUnit: 'quintal_do',
        active: true,
        varieties: [{ id: 'var-barahonero', code: 'barahonero', name: 'Barahonero' }],
      },
      {
        id: 'crop-aguacate',
        code: 'aguacate',
        name: 'Aguacate',
        scientificName: 'Persea americana',
        productionUnit: 'unidad',
        active: true,
        varieties: [{ id: 'var-semil-34', code: 'semil_34', name: 'Semil 34' }],
      },
    ],
    cycles: [
      {
        id: 'cycle-platano-2026',
        code: 'platano_2026',
        name: 'Plátano 2026',
        status: 'activo',
        statusReason: null,
        plannedStartDate: '2026-03-01',
        plannedEndDate: '2027-02-28',
        notes: null,
        version: 3,
        units: [
          {
            cycleUnitId: 'cu-parcela-norte-2026',
            productionUnitId: 'pu-parcela-norte',
            productionUnitName: 'Parcela Norte',
            unitClass: 'fisica',
            farmId: 'farm-los-pinos',
            farmName: 'Los Pinos',
            crops: [
              {
                cycleUnitCropId: 'cuc-platano-parcela-norte',
                cropId: 'crop-platano',
                cropName: 'Plátano',
                varietyId: 'var-barahonero',
                varietyName: 'Barahonero',
                allocatedArea: { value: '25.0000', unit: 'tarea_do' },
                allocatedFraction: '1.0000',
                establishmentDate: '2026-03-05',
                expectedHarvestDate: '2026-12-15',
              },
            ],
          },
        ],
        totals: {
          harvested: { value: '12.0000', unit: 'quintal_do' },
          costs: { amount: '3700.0000', currency: 'DOP' },
          income: null,
          harvestCount: 1,
          activityCount: 1,
        },
      },
    ],
    activities: [
      {
        id: 'act-fertilizacion-1',
        activityType: 'fertilizacion',
        status: 'completado',
        cycleId: 'cycle-platano-2026',
        cycleUnitId: 'cu-parcela-norte-2026',
        productionUnitId: null,
        performedOn: '2026-11-20',
        responsibleUserId: 'user-1',
        notes: 'Abonado de mantenimiento.',
        inputs: [{ itemId: 'item-fertilizante-15', itemName: 'Fertilizante 15-15-15', quantity: { value: '2.0000', unit: 'saco' } }],
        createdAt: '2026-11-20T14:00:00Z',
      },
    ],
    harvests: [
      {
        id: 'harv-platano-1',
        cycleId: 'cycle-platano-2026',
        cycleUnitId: 'cu-parcela-norte-2026',
        harvestType: 'parcial',
        status: 'confirmado',
        harvestedOn: '2026-12-01',
        produced: { value: '13.0000', unit: 'quintal_do' },
        marketable: '12.0000',
        rejected: '0.5000',
        waste: '0.5000',
        rejectedReason: 'Racimos pequeños',
        wasteReason: 'Daño por manipulación',
        inventoryItemId: 'item-platano',
        inventoryMovementId: 'mov-platano-1',
        createdAt: '2026-12-01T16:30:00Z',
      },
    ],
    items: [
      {
        id: 'item-platano',
        sku: 'PLT-BAR',
        name: 'Plátano barahonero',
        itemType: 'producto_agricola',
        unit: 'quintal_do',
        onHand: '12.0000',
        cropId: 'crop-platano',
        version: 1,
      },
      {
        id: 'item-aguacate',
        sku: 'AGU-S34',
        name: 'Aguacate Semil 34',
        itemType: 'producto_agricola',
        unit: 'unidad',
        onHand: null,
        cropId: 'crop-aguacate',
        version: 1,
      },
      {
        id: 'item-fertilizante-15',
        sku: 'FER-151515',
        name: 'Fertilizante 15-15-15',
        itemType: 'insumo',
        unit: 'saco',
        onHand: '18.0000',
        cropId: null,
        version: 2,
      },
    ],
    movements: [
      {
        id: 'mov-fert-entrada',
        itemId: 'item-fertilizante-15',
        movementType: 'entrada',
        quantity: '20.0000',
        unit: 'saco',
        balanceAfter: '20.0000',
        occurredAt: '2026-11-02T13:00:00Z',
        actorUserId: 'user-1',
        actorName: 'Productor demo',
        reason: 'Compra en agroveterinaria',
        sourceType: 'recepcion_compra',
        sourceId: null,
      },
      {
        id: 'mov-fert-consumo-1',
        itemId: 'item-fertilizante-15',
        movementType: 'consumo',
        quantity: '2.0000',
        unit: 'saco',
        balanceAfter: '18.0000',
        occurredAt: '2026-11-20T14:00:00Z',
        actorUserId: 'user-1',
        actorName: 'Productor demo',
        reason: null,
        sourceType: 'labor_campo',
        sourceId: 'act-fertilizacion-1',
      },
      {
        id: 'mov-platano-1',
        itemId: 'item-platano',
        movementType: 'entrada_cosecha',
        quantity: '12.0000',
        unit: 'quintal_do',
        balanceAfter: '12.0000',
        occurredAt: '2026-12-01T16:30:00Z',
        actorUserId: 'user-1',
        actorName: 'Productor demo',
        reason: null,
        sourceType: 'lote_cosecha',
        sourceId: 'harv-platano-1',
      },
    ],
    buyers: [
      {
        id: 'buyer-mercado-jarabacoa',
        code: 'mercado_jarabacoa',
        name: 'Mercado de Jarabacoa',
        buyerType: 'minorista',
        identificationType: null,
        contactName: 'Ramona Peralta',
        phone: '809-555-0142',
      },
      {
        id: 'buyer-distribuidora-cibao',
        code: 'distribuidora_cibao',
        name: 'Distribuidora del Cibao',
        buyerType: 'mayorista',
        identificationType: 'rnc',
        contactName: null,
        phone: null,
      },
    ],
    sales: [],
    unitCosts: { 'item-fertilizante-15': '1850.0000' },
  }
}

function orgTwo(): OrganizationSeed {
  return {
    farms: [
      {
        id: 'farm-el-valle',
        name: 'El Valle',
        locality: 'Constanza, La Vega',
        responsibleUserId: 'user-3',
        area: { value: '12.0000', unit: 'ha' },
        location: null,
        active: true,
        productionUnitCount: 2,
        activeCycleCount: 1,
      },
    ],
    productionUnits: [
      {
        id: 'pu-terraza-alta',
        farmId: 'farm-el-valle',
        parentUnitId: null,
        code: 'terraza_alta',
        name: 'Terraza Alta',
        unitClass: 'fisica',
        unitType: 'lote',
        area: { value: '4.0000', unit: 'ha' },
        active: true,
        activeCycleCount: 1,
      },
      {
        id: 'pu-sector-semillero',
        farmId: 'farm-el-valle',
        parentUnitId: 'pu-terraza-alta',
        code: 'sector_semillero',
        name: 'Sector semillero',
        unitClass: 'logica',
        unitType: 'sector',
        area: null,
        active: true,
        activeCycleCount: 0,
      },
    ],
    crops: [
      {
        id: 'crop-papa',
        code: 'papa',
        name: 'Papa',
        scientificName: 'Solanum tuberosum',
        productionUnit: 'quintal_do',
        active: true,
        varieties: [{ id: 'var-granola', code: 'granola', name: 'Granola' }],
      },
    ],
    cycles: [
      {
        id: 'cycle-papa-2026',
        code: 'papa_2026',
        name: 'Papa invierno 2026',
        status: 'en_cosecha',
        statusReason: null,
        plannedStartDate: '2026-08-15',
        plannedEndDate: '2026-12-31',
        notes: null,
        version: 5,
        units: [
          {
            cycleUnitId: 'cu-terraza-alta-2026',
            productionUnitId: 'pu-terraza-alta',
            productionUnitName: 'Terraza Alta',
            unitClass: 'fisica',
            farmId: 'farm-el-valle',
            farmName: 'El Valle',
            crops: [
              {
                cycleUnitCropId: 'cuc-papa-terraza-alta',
                cropId: 'crop-papa',
                cropName: 'Papa',
                varietyId: 'var-granola',
                varietyName: 'Granola',
                allocatedArea: { value: '4.0000', unit: 'ha' },
                allocatedFraction: '1.0000',
                establishmentDate: '2026-08-20',
                expectedHarvestDate: '2026-12-10',
              },
            ],
          },
        ],
        totals: { harvested: null, costs: null, income: null, harvestCount: 0, activityCount: 0 },
      },
    ],
    activities: [],
    harvests: [],
    items: [
      {
        id: 'item-papa',
        sku: 'PAP-GRA',
        name: 'Papa granola',
        itemType: 'producto_agricola',
        unit: 'quintal_do',
        onHand: '0.0000',
        cropId: 'crop-papa',
        version: 1,
      },
      {
        id: 'item-fungicida',
        sku: 'FUN-MAN',
        name: 'Fungicida mancozeb',
        itemType: 'insumo',
        unit: 'kg',
        onHand: '25.0000',
        cropId: null,
        version: 1,
      },
    ],
    movements: [
      {
        id: 'mov-fungicida-entrada',
        itemId: 'item-fungicida',
        movementType: 'entrada',
        quantity: '25.0000',
        unit: 'kg',
        balanceAfter: '25.0000',
        occurredAt: '2026-09-01T12:00:00Z',
        actorUserId: 'user-3',
        actorName: 'Administrador demo',
        reason: null,
        sourceType: 'recepcion_compra',
        sourceId: null,
      },
    ],
    buyers: [
      {
        id: 'buyer-supermercado-valle',
        code: 'supermercado_valle',
        name: 'Supermercado del Valle',
        buyerType: 'minorista',
        identificationType: 'rnc',
        contactName: null,
        phone: null,
      },
    ],
    sales: [],
    unitCosts: { 'item-fungicida': '420.0000' },
  }
}

/** Organizaciones con datos agrícolas. Se recrean al recargar la página. */
export function seedFarmData(): Record<string, OrganizationSeed> {
  return { 'org-1': orgOne(), 'org-2': orgTwo() }
}

/** Organizaciones y membresías: mismos IDs que DevelopmentOrganizations del backend. */
export interface OrganizationIdentitySeed {
  id: string
  name: string
  memberships: { id: string; userId: string; role: 'admin' | 'member'; active: boolean }[]
}

export function seedIdentity(): OrganizationIdentitySeed[] {
  return [
    {
      id: 'org-1',
      name: 'Finca Los Pinos',
      memberships: [{ id: 'membership-1', userId: 'user-1', role: 'admin', active: true }],
    },
    {
      id: 'org-2',
      name: 'Cooperativa del Valle',
      memberships: [
        { id: 'membership-2', userId: 'user-1', role: 'member', active: true },
        { id: 'membership-3', userId: 'user-3', role: 'admin', active: true },
      ],
    },
  ]
}

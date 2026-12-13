import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { isApiError } from '../../api/errors.ts'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { FormError } from '../../components/FormFeedback.tsx'
import { Card, PageHeader } from '../../components/Page.tsx'
import { Button } from '../../design-system/components/Button.tsx'
import { Field, SelectField } from '../../design-system/components/Field.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { StatusTag } from '../../design-system/components/StatusTag.tsx'
import { BUYER_TYPES, PRODUCTION_UNIT_CLASSES, PRODUCTION_UNIT_TYPES, type BuyerType, type ProductionUnitClass, type UnitCode } from '../../domain/contract.ts'
import { BUYER_TYPE_LABELS, UNIT_CLASS_LABELS, unitTypeLabel } from '../../domain/labels.ts'
import { DECIMAL_HINT, parseScaled, toContractDecimal } from '../../lib/decimalInput.ts'
import { todayIsoDate, unitName } from '../../lib/format.ts'
import { unitIdOf } from '../farm/api.ts'
import {
  useCreateActiveCycle,
  useCreateBuyer,
  useCreateCrop,
  useCreateFarm,
  useCreateProduct,
  useCreateProductionUnit,
  useSetup,
  type DemoStep,
  type SetupView,
} from './api.ts'

const STEP_TITLES: Record<DemoStep, string> = {
  farm: 'Finca',
  productionUnit: 'Unidad productiva',
  crop: 'Cultivo',
  product: 'Producto de inventario',
  cycle: 'Ciclo activo',
  buyer: 'Comprador',
}

const PRODUCTION_UNITS: UnitCode[] = ['quintal_do', 'kg', 'lb', 'unidad', 'saco']
const METHODS = [
  { value: 'siembra_directa', label: 'Siembra directa' },
  { value: 'trasplante', label: 'Trasplante' },
  { value: 'propagacion_vegetativa', label: 'Propagación vegetativa' },
]

/** Error de un 400 o 409 junto al campo indicado; cualquier otro, como aviso del formulario. */
function useWriteError() {
  const [failure, setFailure] = useState<unknown>(null)
  function fieldMessage(error: unknown): string | null {
    if (isApiError(error) && error.status === 409) return error.problem?.detail ? String(error.problem.detail) : 'Ya existe un registro con ese nombre.'
    if (isApiError(error) && error.status === 400) return Object.values(error.fieldErrors)[0]?.[0] ?? null
    return null
  }
  return { failure, setFailure, fieldMessage }
}

function StepCard({ step, done, summary, children }: { step: DemoStep; done: boolean; summary?: ReactNode; children?: ReactNode }) {
  return (
    <Card
      title={STEP_TITLES[step]}
      action={done ? <StatusTag tone="success">Listo</StatusTag> : <StatusTag tone="warning">Pendiente</StatusTag>}
    >
      {done ? <p className="app-muted">{summary}</p> : children}
    </Card>
  )
}

function areaOf(setup: SetupView, value: string) {
  const unitId = unitIdOf(setup.catalog, 'tarea_do')
  return value.trim() && unitId ? { value: toContractDecimal(value), unitId } : undefined
}

const optionalArea = (value: string) => (!value.trim() || (parseScaled(value) ?? 0) > 0 ? true : DECIMAL_HINT)

function FarmForm({ setup }: { setup: SetupView }) {
  const { organization, userId } = useActiveOrganization()
  const create = useCreateFarm(organization.id)
  const { failure, setFailure, fieldMessage } = useWriteError()
  const { register, handleSubmit, setError, formState } = useForm({ defaultValues: { name: '', locality: '', area: '' } })
  const submit = handleSubmit(async (values) => {
    setFailure(null)
    try {
      await create.mutateAsync({ name: values.name.trim(), locality: values.locality.trim(), responsibleUserId: userId, area: areaOf(setup, values.area) })
    } catch (error) {
      const message = fieldMessage(error)
      if (message) setError('name', { message }, { shouldFocus: true })
      else setFailure(error)
    }
  })
  return (
    <form className="app-form" onSubmit={submit} noValidate aria-label="Nueva finca">
      {failure ? <FormError error={failure} operation="default" /> : null}
      <Field label="Nombre de la finca" required {...register('name', { validate: (v) => (v.trim() ? true : 'Escribe el nombre de la finca.') })} error={formState.errors.name?.message} />
      <Field label="Localidad" required {...register('locality', { validate: (v) => (v.trim() ? true : 'Escribe la localidad.') })} error={formState.errors.locality?.message} />
      <Field label="Área (opcional)" type="quantity" unit="tareas" {...register('area', { validate: optionalArea })} error={formState.errors.area?.message} />
      <div className="app-form-actions">
        <Button type="submit" loading={create.isPending} loadingText="Guardando…">
          Crear finca
        </Button>
      </div>
    </form>
  )
}

function UnitForm({ setup }: { setup: SetupView }) {
  const { organization } = useActiveOrganization()
  const create = useCreateProductionUnit(organization.id)
  const { failure, setFailure, fieldMessage } = useWriteError()
  const { register, handleSubmit, setError, formState } = useForm({
    defaultValues: { farmId: setup.catalog.farms[0]?.id ?? '', name: '', unitClass: 'fisica' as ProductionUnitClass, type: 'parcela', area: '' },
  })
  const submit = handleSubmit(async (values) => {
    setFailure(null)
    try {
      await create.mutateAsync({ farmId: values.farmId, name: values.name.trim(), unitClass: values.unitClass, type: values.type, area: areaOf(setup, values.area) })
    } catch (error) {
      const message = fieldMessage(error)
      if (message) setError('name', { message }, { shouldFocus: true })
      else setFailure(error)
    }
  })
  return (
    <form className="app-form" onSubmit={submit} noValidate aria-label="Nueva unidad productiva">
      {failure ? <FormError error={failure} operation="default" /> : null}
      <SelectField label="Finca" options={setup.catalog.farms.map((farm) => ({ value: farm.id, label: farm.data.name }))} {...register('farmId', { required: 'Elige la finca.' })} error={formState.errors.farmId?.message} />
      <Field label="Nombre de la unidad" required {...register('name', { validate: (v) => (v.trim() ? true : 'Escribe el nombre de la unidad.') })} error={formState.errors.name?.message} />
      <SelectField label="Clase" options={PRODUCTION_UNIT_CLASSES.map((value) => ({ value, label: UNIT_CLASS_LABELS[value] }))} {...register('unitClass')} />
      <SelectField label="Tipo" options={PRODUCTION_UNIT_TYPES.map((value) => ({ value, label: unitTypeLabel(value) }))} {...register('type')} />
      <Field label="Área (opcional)" type="quantity" unit="tareas" {...register('area', { validate: optionalArea })} error={formState.errors.area?.message} />
      <div className="app-form-actions">
        <Button type="submit" loading={create.isPending} loadingText="Guardando…">
          Crear unidad productiva
        </Button>
      </div>
    </form>
  )
}

function CropForm({ setup }: { setup: SetupView }) {
  const { organization } = useActiveOrganization()
  const inventoryAvailable = !setup.unavailable.includes('product')
  const create = useCreateCrop(organization.id, inventoryAvailable)
  const { failure, setFailure, fieldMessage } = useWriteError()
  const units = PRODUCTION_UNITS.flatMap((code) => {
    const id = unitIdOf(setup.catalog, code)
    return id ? [{ value: id, label: unitName(code) }] : []
  })
  const { register, handleSubmit, setError, formState } = useForm({ defaultValues: { name: '', productionUnitId: units[0]?.value ?? '' } })
  const submit = handleSubmit(async (values) => {
    setFailure(null)
    try {
      await create.mutateAsync({ name: values.name.trim(), productionUnitId: values.productionUnitId })
    } catch (error) {
      const message = fieldMessage(error)
      if (message) setError('name', { message }, { shouldFocus: true })
      else setFailure(error)
    }
  })
  return (
    <form className="app-form" onSubmit={submit} noValidate aria-label="Nuevo cultivo">
      {failure ? <FormError error={failure} operation="default" /> : null}
      <Field label="Nombre del cultivo" required {...register('name', { validate: (v) => (v.trim() ? true : 'Escribe el nombre del cultivo.') })} error={formState.errors.name?.message} />
      <SelectField label="Unidad de producción" hint={inventoryAvailable ? 'Se usa para cosechar y vender. Se crea también el producto de inventario.' : 'Se usa para registrar la producción del cultivo.'} options={units} {...register('productionUnitId', { required: 'Elige la unidad.' })} error={formState.errors.productionUnitId?.message} />
      <div className="app-form-actions">
        <Button type="submit" loading={create.isPending} loadingText="Guardando…">
          Crear cultivo
        </Button>
      </div>
    </form>
  )
}

function ProductForm({ setup }: { setup: SetupView }) {
  const { organization } = useActiveOrganization()
  const create = useCreateProduct(organization.id)
  const [failure, setFailure] = useState<unknown>(null)
  return (
    <div className="app-stack">
      {failure ? <FormError error={failure} operation="default" /> : null}
      <p>La cosecha entra al inventario como producto. Falta el producto de: {setup.cropsWithoutProduct.map((crop) => crop.name).join(', ')}.</p>
      <div className="app-form-actions">
        <Button
          loading={create.isPending}
          loadingText="Creando…"
          onClick={async () => {
            setFailure(null)
            try {
              for (const crop of setup.cropsWithoutProduct) await create.mutateAsync(crop)
            } catch (error) {
              setFailure(error)
            }
          }}
        >
          Crear productos
        </Button>
      </div>
    </div>
  )
}

function CycleForm({ setup }: { setup: SetupView }) {
  const { organization } = useActiveOrganization()
  const create = useCreateActiveCycle(organization.id)
  const { failure, setFailure, fieldMessage } = useWriteError()
  const today = todayIsoDate()
  const { register, handleSubmit, setError, getValues, formState } = useForm({
    defaultValues: {
      name: '',
      unitId: setup.catalog.units[0]?.id ?? '',
      cropId: setup.catalog.crops[0]?.id ?? '',
      establishmentDate: today,
      method: METHODS[0]!.value,
      estimatedHarvestDate: today,
    },
  })
  const submit = handleSubmit(async (values) => {
    setFailure(null)
    try {
      await create.mutateAsync({ ...values, name: values.name.trim() })
    } catch (error) {
      const message = fieldMessage(error)
      if (message) setError('name', { message }, { shouldFocus: true })
      else setFailure(error)
    }
  })
  const farmName = (farmId: string) => setup.catalog.farms.find((farm) => farm.id === farmId)?.data.name ?? ''
  return (
    <form className="app-form" onSubmit={submit} noValidate aria-label="Nuevo ciclo">
      {failure ? <FormError error={failure} operation="default" /> : null}
      <Field label="Nombre del ciclo" required {...register('name', { validate: (v) => (v.trim() ? true : 'Escribe el nombre del ciclo.') })} error={formState.errors.name?.message} />
      <SelectField label="Unidad productiva" options={setup.catalog.units.map((unit) => ({ value: unit.id, label: `${unit.data.name} · ${farmName(unit.farmId)}` }))} {...register('unitId', { required: 'Elige la unidad.' })} error={formState.errors.unitId?.message} />
      <SelectField label="Cultivo" options={setup.catalog.crops.map((crop) => ({ value: crop.id, label: crop.data.name }))} {...register('cropId', { required: 'Elige el cultivo.' })} error={formState.errors.cropId?.message} />
      <SelectField label="Método de establecimiento" options={METHODS} {...register('method')} />
      <Field label="Fecha de establecimiento" type="date" required max={today} {...register('establishmentDate', { required: 'Escribe la fecha.' })} error={formState.errors.establishmentDate?.message} />
      <Field
        label="Fecha estimada de cosecha"
        type="date"
        required
        {...register('estimatedHarvestDate', {
          validate: (v) => (v && v >= getValues('establishmentDate') ? true : 'Debe ser igual o posterior al establecimiento.'),
        })}
        error={formState.errors.estimatedHarvestDate?.message}
      />
      <div className="app-form-actions">
        <Button type="submit" loading={create.isPending} loadingText="Activando…">
          Crear y activar ciclo
        </Button>
      </div>
    </form>
  )
}

function BuyerForm() {
  const { organization } = useActiveOrganization()
  const create = useCreateBuyer(organization.id)
  const { failure, setFailure, fieldMessage } = useWriteError()
  const { register, handleSubmit, setError, formState } = useForm({ defaultValues: { name: '', type: 'minorista' as BuyerType } })
  const submit = handleSubmit(async (values) => {
    setFailure(null)
    try {
      await create.mutateAsync({ name: values.name.trim(), type: values.type })
    } catch (error) {
      const message = fieldMessage(error)
      if (message) setError('name', { message }, { shouldFocus: true })
      else setFailure(error)
    }
  })
  return (
    <form className="app-form" onSubmit={submit} noValidate aria-label="Nuevo comprador">
      {failure ? <FormError error={failure} operation="default" /> : null}
      <Field label="Nombre del comprador" required {...register('name', { validate: (v) => (v.trim() ? true : 'Escribe el nombre del comprador.') })} error={formState.errors.name?.message} />
      <SelectField label="Tipo de comprador" options={BUYER_TYPES.map((value) => ({ value, label: BUYER_TYPE_LABELS[value] }))} {...register('type')} />
      <div className="app-form-actions">
        <Button type="submit" loading={create.isPending} loadingText="Guardando…">
          Crear comprador
        </Button>
      </div>
    </form>
  )
}

/** Configuración inicial: muestra lo que falta (GET /setup) y crea lo mínimo para el recorrido. */
export function SetupPage() {
  const { organization } = useActiveOrganization()
  const setup = useSetup(organization.id)
  const header = (
    <PageHeader
      eyebrow={organization.name}
      title="Configuración inicial"
      back={{ to: orgPath(organization.id), label: 'Inicio' }}
      description="Lo mínimo para registrar labores, cosechas y ventas."
    />
  )
  if (setup.isPending) return <PageState kind="loading" loadingLabel="Consultando la configuración…" />
  if (setup.isError) {
    return (
      <>
        {header}
        <ErrorState error={setup.error} onRetry={() => setup.refetch()} retrying={setup.isFetching} />
      </>
    )
  }
  const data = setup.data
  const missing = new Set(data.missing)
  const admin = organization.role === 'admin'
  const unavailable = data.unavailable.filter((step) => admin || step !== 'buyer')
  const names = (rows: { data: { name: string } }[]) => rows.map((row) => row.data.name).join(', ')
  const adminOnly = <p className="app-muted">Lo crea quien administra la organización.</p>

  return (
    <div className="app-stack">
      {header}
      {data.missing.length === 0 && unavailable.length === 0 ? (
        <Card>
          <p>Todo listo. Ya puedes registrar labores, cosechas y ventas.</p>
          <div className="app-form-actions">
            <Link to={orgPath(organization.id)} className="app-button-link" data-variant="primary">
              Ir al inicio
            </Link>
          </div>
        </Card>
      ) : null}
      {unavailable.length > 0 ? (
        <p className="app-muted">Por ahora no están disponibles en este entorno: {unavailable.map((step) => STEP_TITLES[step]).join(', ')}.</p>
      ) : null}
      <StepCard step="farm" done={!missing.has('farm')} summary={names(data.catalog.farms)}>
        {admin ? <FarmForm setup={data} /> : adminOnly}
      </StepCard>
      <StepCard step="productionUnit" done={!missing.has('productionUnit')} summary={names(data.catalog.units)}>
        {missing.has('farm') ? <p className="app-muted">Primero crea la finca.</p> : <UnitForm setup={data} />}
      </StepCard>
      <StepCard step="crop" done={!missing.has('crop')} summary={names(data.catalog.crops)}>
        {admin ? <CropForm setup={data} /> : adminOnly}
      </StepCard>
      {missing.has('product') ? (
        <StepCard step="product" done={false}>
          {admin ? <ProductForm setup={data} /> : adminOnly}
        </StepCard>
      ) : null}
      {data.unavailable.includes('cycle') ? null : <StepCard step="cycle" done={!missing.has('cycle')} summary={data.activeCycleName}>
        {missing.has('productionUnit') || missing.has('crop') ? <p className="app-muted">Primero crea la unidad productiva y el cultivo.</p> : <CycleForm setup={data} />}
      </StepCard>}
      {admin && !data.unavailable.includes('buyer') ? (
        <StepCard step="buyer" done={!missing.has('buyer')} summary={data.buyerNames.join(', ')}>
          <BuyerForm />
        </StepCard>
      ) : null}
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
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
import { Icon } from '../../design-system/icons/Icon.tsx'
import type { FieldActivityType } from '../../domain/contract.ts'
import { ACTIVITY_TYPE_LABELS } from '../../domain/labels.ts'
import type { FieldActivityView } from '../../domain/models.ts'
import { DECIMAL_HINT, parseScaled, toContractDecimal } from '../../lib/decimalInput.ts'
import { removeDraft } from '../../lib/drafts.ts'
import { businessInstant, formatQuantity, todayIsoDate } from '../../lib/format.ts'
import { initialValues, useDraftAutosave } from '../../lib/useDraft.ts'
import { openCycles, useCatalog, useCycles } from '../farm/api.ts'
import { availableFrom } from '../inventory/api.ts'
import { useActivityCycleUnits, useActivitySupplies, useCreateActivity, type PendingActivity } from './api.ts'
import styles from './ActivityPage.module.css'

interface ActivityFormValues {
  activityType: FieldActivityType | ''
  cycleId: string
  cycleUnitId: string
  performedOn: string
  responsibleUserId: string
  notes: string
  inputs: { itemId: string; quantity: string }[]
}

const defaults = (): ActivityFormValues => ({
  activityType: '',
  cycleId: '',
  cycleUnitId: '',
  performedOn: todayIsoDate(),
  responsibleUserId: '',
  notes: '',
  inputs: [],
})

const TYPE_OPTIONS = (Object.keys(ACTIVITY_TYPE_LABELS) as FieldActivityType[]).map((value) => ({ value, label: ACTIVITY_TYPE_LABELS[value] }))

/** Registrar labor (M11, M11b, D14) con insumos. */
export function ActivityPage() {
  const { organization, draftScope, userId } = useActiveOrganization()
  const cycles = useCycles(organization.id)
  const catalog = useCatalog(organization.id)
  const create = useCreateActivity(organization.id)
  // Labor creada y pendiente de confirmar: un reintento la confirma en lugar de crear otra.
  const pending = useRef<PendingActivity | null>(null)
  const [done, setDone] = useState<FieldActivityView | null>(null)
  const [failure, setFailure] = useState<unknown>(null)
  const sending = useRef(false)
  const doneRef = useRef<HTMLHeadingElement>(null)

  const { register, control, handleSubmit, watch, setValue, getValues, setError, reset, formState } = useForm<ActivityFormValues>({
    defaultValues: initialValues(draftScope, 'labor', defaults()),
  })
  const { errors } = formState
  const { fields, append, remove } = useFieldArray({ control, name: 'inputs' })
  useDraftAutosave(draftScope, 'labor', watch, !done)

  const open = useMemo(() => (cycles.data ? openCycles(cycles.data) : []), [cycles.data])
  const cycleId = watch('cycleId')
  const cycle = useActivityCycleUnits(organization.id, cycleId || undefined)
  const farmId = catalog.data?.units.find((row) => row.id === watch('cycleUnitId'))?.farmId
  const supplyQuery = useActivitySupplies(organization.id, farmId)
  const supplies = useMemo(() => supplyQuery.data ?? [], [supplyQuery.data])

  useEffect(() => {
    const first = open[0]
    if (first && !open.some((item) => item.id === getValues('cycleId'))) setValue('cycleId', first.id)
  }, [open, getValues, setValue])
  useEffect(() => {
    const units = cycle.data ?? []
    const firstUnit = units[0]
    if (firstUnit && !units.includes(getValues('cycleUnitId'))) setValue('cycleUnitId', firstUnit)
  }, [cycle.data, getValues, setValue])
  useEffect(() => {
    if (done) doneRef.current?.focus()
  }, [done])

  if (cycles.isPending || catalog.isPending) return <PageState kind="loading" loadingLabel="Preparando el formulario…" />
  if (cycles.isError) return <ErrorState error={cycles.error} onRetry={() => cycles.refetch()} />
  if (catalog.isError) return <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
  if (cycle.isError) return <ErrorState error={cycle.error} onRetry={() => cycle.refetch()} />

  const header = <PageHeader eyebrow="Registrar" title="Nueva labor" back={{ to: orgPath(organization.id), label: 'Inicio' }} />
  const another = () => {
    reset({ ...defaults(), cycleId: getValues('cycleId'), cycleUnitId: getValues('cycleUnitId') })
    setDone(null)
    setFailure(null)
  }

  if (open.length === 0) {
    return (
      <>
        {header}
        <PageState kind="empty" title="No hay ciclos activos" description="Para registrar una labor hace falta un ciclo activo o en cosecha." />
      </>
    )
  }

  if (done) {
    return (
      <>
        {header}
        <Card>
          <div className="app-stack">
            <h2 ref={doneRef} tabIndex={-1}>
              Labor registrada
            </h2>
            <p>
              {done.activityTypeLabel} del {done.performedOn}
              {done.inputs.length
                ? `, con ${done.inputs.map((input) => `${formatQuantity(input.quantity.value, input.quantity.unit)} de ${input.itemName}`).join(' y ')}.`
                : ', sin insumos.'}
            </p>
            <div className="app-form-actions">
              <Button onClick={another} icon="mas">
                Registrar otra
              </Button>
              <Link to={orgPath(organization.id)} className="app-button-link">
                Ir al inicio
              </Link>
            </div>
          </div>
        </Card>
      </>
    )
  }

  const submit = handleSubmit(async (values) => {
    if (sending.current) return
    const unavailableInput = values.inputs.findIndex((input) => !supplies.some((supply) => supply.id === input.itemId))
    if (unavailableInput >= 0) {
      setError(`inputs.${unavailableInput}.itemId`, { message: 'Selecciona un insumo disponible o elimina la línea.' })
      return
    }
    sending.current = true
    setFailure(null)
    try {
      const activity = await create.mutateAsync({
        pending,
        input: {
          activityType: values.activityType as FieldActivityType,
          cycleId: values.cycleId,
          unitId: values.cycleUnitId,
          performedAt: businessInstant(values.performedOn),
          responsibleUserId: values.responsibleUserId.trim() || userId,
          notes: values.notes.trim() || undefined,
          inputs: values.inputs.map((input) => {
            const supply = supplies.find((item) => item.id === input.itemId)!
            return { supplyId: input.itemId, quantity: toContractDecimal(input.quantity), unitId: supply.unitId }
          }),
        },
      })
      removeDraft(draftScope, 'labor')
      setDone(activity)
    } catch (error) {
      if (isApiError(error) && error.status === 409 && typeof error.problem?.itemId === 'string') {
        const index = values.inputs.findIndex((input) => input.itemId === error.problem?.itemId)
        const supply = supplies.find((item) => item.id === error.problem?.itemId)
        const available = availableFrom(error.problem)
        if (index >= 0) {
          setError(
            `inputs.${index}.quantity`,
            { message: `Solo hay ${formatQuantity(available, supply?.unit ?? '') ?? 'existencias insuficientes'} disponibles.` },
            { shouldFocus: true },
          )
        } else {
          setFailure(error)
        }
      } else {
        setFailure(error)
      }
    } finally {
      sending.current = false
    }
  })

  return (
    <div className="app-stack">
      {header}
      {failure ? <FormError error={failure} operation="activity" onRetry={() => submit()} /> : null}
      <form className="app-form" onSubmit={submit} noValidate aria-label="Nueva labor">
        <SelectField
          label="Tipo de labor"
          placeholder="Elige el tipo"
          options={TYPE_OPTIONS}
          required
          {...register('activityType', { required: 'Elige el tipo de labor.' })}
          error={errors.activityType?.message}
        />
        <SelectField
          label="Ciclo"
          options={open.map((item) => ({ value: item.id, label: `${item.name} · ${item.statusLabel}` }))}
          {...register('cycleId', { required: 'Elige el ciclo.' })}
          error={errors.cycleId?.message}
        />
        <SelectField
          label="Unidad del ciclo"
          placeholder={cycle.isPending ? 'Cargando unidades…' : 'Elige la unidad'}
          options={(cycle.data ?? []).map((id) => ({ value: id, label: catalog.data.units.find((unit) => unit.id === id)?.data.name ?? 'Unidad sin nombre' }))}
          {...register('cycleUnitId', { required: 'Elige la unidad del ciclo.' })}
          error={errors.cycleUnitId?.message}
        />
        <Field label="Fecha" type="date" required {...register('performedOn', { required: 'Escribe la fecha de la labor.' })} error={errors.performedOn?.message} />
        <Field
          label="Responsable"
          hint="Identificador de usuario. Si lo dejas vacío, quedas tú como responsable."
          autoCapitalize="none"
          {...register('responsibleUserId')}
        />

        <fieldset className={styles.inputs}>
          <legend className={styles.legend}>Insumos</legend>
          {fields.length === 0 ? <p className="app-muted">Sin insumos. Añade los que usaste, si aplica.</p> : null}
          {fields.map((field, index) => {
            const supply = supplies.find((item) => item.id === watch(`inputs.${index}.itemId`))
            return (
              <div key={field.id} className={styles.inputRow}>
                <SelectField
                  label={`Insumo ${index + 1}`}
                  options={supplies.map((item) => ({
                    value: item.id,
                    label: `${item.name} · ${item.available === null ? 'sin saldo' : formatQuantity(item.available, item.unit)}`,
                  }))}
                  {...register(`inputs.${index}.itemId`, { required: 'Elige el insumo.' })}
                  error={errors.inputs?.[index]?.itemId?.message}
                />
                <Field
                  label={`Cantidad del insumo ${index + 1}`}
                  type="quantity"
                  unit={supply?.unit}
                  required
                  {...register(`inputs.${index}.quantity`, {
                    validate: (value) => {
                      const scaled = parseScaled(value)
                      if (scaled === null) return value.trim() ? DECIMAL_HINT : 'Escribe la cantidad.'
                      return scaled > 0 ? true : 'Debe ser mayor que 0.'
                    },
                  })}
                  error={errors.inputs?.[index]?.quantity?.message}
                />
                <Button variant="text" icon="cerrar" onClick={() => remove(index)}>
                  Quitar insumo {index + 1}
                </Button>
              </div>
            )
          })}
          {supplies.length ? (
            <div>
              <Button variant="secondary" icon="mas" onClick={() => append({ itemId: supplies[0]!.id, quantity: '' })}>
                Añadir insumo
              </Button>
            </div>
          ) : (
            <p className="app-muted">
              <Icon name="info" /> No hay insumos en el inventario.
            </p>
          )}
        </fieldset>

        <Field label="Notas" {...register('notes')} />

        <div className="app-form-actions">
          <Button type="submit" icon="labor" loading={create.isPending} loadingText="Registrando…">
            Guardar labor
          </Button>
          <Button
            variant="text"
            onClick={() => {
              removeDraft(draftScope, 'labor')
              another()
            }}
          >
            Descartar
          </Button>
        </div>
      </form>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router'
import { newIdempotencyKey } from '../../api/client.ts'
import { isApiError } from '../../api/errors.ts'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { FormError } from '../../components/FormFeedback.tsx'
import { Card, PageHeader } from '../../components/Page.tsx'
import { Button } from '../../design-system/components/Button.tsx'
import { Field, SelectField } from '../../design-system/components/Field.tsx'
import { Notice } from '../../design-system/components/Notice.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { Icon } from '../../design-system/icons/Icon.tsx'
import { HARVEST_DISPOSITIONS, type HarvestDisposition, type HarvestType, type UnitCode } from '../../domain/contract.ts'
import { HARVEST_DISPOSITION_LABELS, HARVEST_TYPE_LABELS } from '../../domain/labels.ts'
import type { HarvestView } from '../../domain/models.ts'
import { DECIMAL_HINT, parseScaled, scaledToNumber, toContractDecimal } from '../../lib/decimalInput.ts'
import { removeDraft } from '../../lib/drafts.ts'
import { businessInstant, formatQuantity, todayIsoDate } from '../../lib/format.ts'
import { initialValues, useDraftAutosave } from '../../lib/useDraft.ts'
import { openCycles, useCatalog, useCrops, useCycle, useCycles } from '../farm/api.ts'
import { useCreateHarvest, useInventoryItems, useLocations, type TwoStepKeys } from '../inventory/api.ts'
import styles from './HarvestPage.module.css'

export interface HarvestFormValues {
  cycleId: string
  cycleUnitId: string
  harvestedOn: string
  harvestType: HarvestType | ''
  produced: string
  marketable: string
  rejected: string
  waste: string
  rejectedReason: string
  wasteReason: string
  disposition: HarvestDisposition
}

const newKeys = (): TwoStepKeys => ({ create: newIdempotencyKey(), confirm: newIdempotencyKey() })

const FIELDS: (keyof HarvestFormValues)[] = ['cycleUnitId', 'harvestedOn', 'harvestType', 'produced', 'marketable', 'rejected', 'waste', 'rejectedReason', 'wasteReason']

const defaults = (): HarvestFormValues => ({
  cycleId: '',
  cycleUnitId: '',
  harvestedOn: todayIsoDate(),
  harvestType: 'parcial',
  produced: '',
  marketable: '',
  rejected: '0',
  waste: '0',
  rejectedReason: '',
  wasteReason: '',
  disposition: 'descartado',
})

const decimalRule = (label: string, positive = false) => (value: string) => {
  const scaled = parseScaled(value)
  if (scaled === null) return value.trim() ? DECIMAL_HINT : `Escribe ${label}.`
  if (positive && scaled <= 0) return 'Debe ser mayor que 0.'
  return true
}

function HarvestDone({ harvest, unit, onAnother }: { harvest: HarvestView; unit: UnitCode; onAnother: () => void }) {
  const { organization } = useActiveOrganization()
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])
  const movementLink =
    harvest.inventoryItemId && harvest.inventoryMovementId
      ? `${orgPath(organization.id, 'inventario', harvest.inventoryItemId)}#mov-${harvest.inventoryMovementId}`
      : null
  return (
    <Card>
      <div className={styles.done}>
        <span className={styles.doneIcon}>
          <Icon name="exito" size={32} />
        </span>
        <h2 ref={headingRef} tabIndex={-1} className={styles.doneTitle}>
          Entró al inventario
        </h2>
        <p>
          {harvest.marketable && harvest.marketable > 0
            ? `${formatQuantity(harvest.marketable, unit)} comercializables entraron al inventario.`
            : 'La cosecha quedó registrada sin cantidad comercializable.'}
        </p>
        <div className="app-form-actions">
          {movementLink ? (
            <Link to={movementLink} className="app-button-link" data-variant="primary">
              Ver la entrada por cosecha
            </Link>
          ) : null}
          <Button variant="secondary" onClick={onAnother}>
            Registrar otra cosecha
          </Button>
        </div>
      </div>
    </Card>
  )
}

/** Registrar cosecha (M12, M12b, M13, D06) con reparto y merma. */
export function HarvestPage() {
  const { organization, draftScope, userId } = useActiveOrganization()
  const cycles = useCycles(organization.id)
  const crops = useCrops(organization.id)
  const catalog = useCatalog(organization.id)
  const items = useInventoryItems(organization.id)
  const create = useCreateHarvest(organization.id)
  // Claves del borrador y de su confirmación: se reutilizan si hay que reintentar.
  const [keys, setKeys] = useState(newKeys)
  const [done, setDone] = useState<HarvestView | null>(null)
  const [failure, setFailure] = useState<unknown>(null)
  const sending = useRef(false)

  const form = useForm<HarvestFormValues>({ defaultValues: initialValues(draftScope, 'cosecha', defaults()) })
  const { register, handleSubmit, watch, setValue, getValues, setError, setFocus, reset, formState } = form
  const { errors } = formState
  useDraftAutosave(draftScope, 'cosecha', watch, !done)

  const open = useMemo(() => (cycles.data ? openCycles(cycles.data) : []), [cycles.data])
  const cycleId = useWatch({ control: form.control, name: 'cycleId' })
  const cycle = useCycle(organization.id, cycleId || undefined)

  // Preselección: el ciclo activo más reciente y su primera unidad.
  useEffect(() => {
    const first = open[0]
    if (first && !open.some((item) => item.id === getValues('cycleId'))) setValue('cycleId', first.id)
  }, [open, getValues, setValue])
  useEffect(() => {
    const units = cycle.data?.units ?? []
    const firstUnit = units[0]
    if (firstUnit && !units.some((unit) => unit.cycleUnitId === getValues('cycleUnitId'))) setValue('cycleUnitId', firstUnit.cycleUnitId)
  }, [cycle.data, getValues, setValue])

  const cycleUnitId = useWatch({ control: form.control, name: 'cycleUnitId' })
  const unitCrop = cycle.data?.units.find((unit) => unit.cycleUnitId === cycleUnitId)?.crops[0]
  const unit: UnitCode | undefined = crops.data?.find((crop) => crop.id === unitCrop?.cropId)?.productionUnit
  const farmId = catalog.data?.units.find((row) => row.id === cycleUnitId)?.farmId
  const totalUnitId = catalog.data?.crops.find((crop) => crop.id === unitCrop?.cropId)?.data.productionUnitId
  const locations = useLocations(organization.id, farmId)
  const location = locations.data?.[0]
  const product = items.data?.find((item) => item.cropId === unitCrop?.cropId && item.itemType !== 'insumo')
  const missingSetup = Boolean(cycleUnitId && unitCrop && items.data && locations.data && (!product || !location))

  const [produced, marketable, rejected, waste] = useWatch({
    control: form.control, name: ['produced', 'marketable', 'rejected', 'waste'],
  })
  const parts = [marketable, rejected, waste].map(parseScaled)
  const producedScaled = parseScaled(produced)
  const difference =
    producedScaled !== null && parts.every((part) => part !== null)
      ? producedScaled - parts.reduce<number>((total, part) => total + (part ?? 0), 0)
      : null
  const rejectedScaled = parseScaled(rejected) ?? 0
  const wasteScaled = parseScaled(waste) ?? 0

  if (cycles.isPending || crops.isPending || catalog.isPending || items.isPending) return <PageState kind="loading" loadingLabel="Preparando el formulario…" />
  if (cycles.isError) return <ErrorState error={cycles.error} onRetry={() => cycles.refetch()} />
  if (crops.isError) return <ErrorState error={crops.error} onRetry={() => crops.refetch()} />
  if (catalog.isError) return <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
  if (items.isError) return <ErrorState error={items.error} onRetry={() => items.refetch()} />

  const header = <PageHeader eyebrow="Registrar" title="Nueva cosecha" back={{ to: orgPath(organization.id), label: 'Inicio' }} />

  if (open.length === 0) {
    return (
      <>
        {header}
        <PageState
          kind="empty"
          title="No hay ciclos activos"
          description="Para registrar una cosecha hace falta un ciclo activo o en cosecha."
          action={
            <Link to={orgPath(organization.id, 'configurar')} className="app-button-link" data-variant="primary">
              Completar la configuración
            </Link>
          }
        />
      </>
    )
  }

  if (done && unit) {
    return (
      <>
        {header}
        <HarvestDone
          harvest={done}
          unit={unit}
          onAnother={() => {
            reset({ ...defaults(), cycleId: getValues('cycleId'), cycleUnitId: getValues('cycleUnitId') })
            setDone(null)
          }}
        />
      </>
    )
  }

  const submit = async (values: HarvestFormValues) => {
    if (sending.current || !unit || !unitCrop || !product || !location || !totalUnitId) return
    if (difference !== 0) {
      setError('produced', { message: 'El reparto debe sumar lo producido: revisa comercializable, rechazo y merma.' })
      setFocus('produced')
      return
    }
    sending.current = true
    setFailure(null)
    try {
      // La API guarda un único motivo por lote para el rechazo y la merma.
      const reason = [
        rejectedScaled > 0 ? `Rechazo: ${values.rejectedReason.trim()}` : null,
        wasteScaled > 0 ? `Merma: ${values.wasteReason.trim()}` : null,
      ]
        .filter(Boolean)
        .join('. ')
      const harvest = await create.mutateAsync({
        keys,
        input: {
          cycleId: values.cycleId,
          unitId: values.cycleUnitId,
          cropId: unitCrop.cropId,
          harvestType: values.harvestType as HarvestType,
          date: businessInstant(values.harvestedOn),
          responsibleUserId: userId,
          totalUnitId,
          lot: {
            // Código de lote único y estable entre reintentos.
            code: `cos_${values.harvestedOn.replaceAll('-', '')}_${keys.create.replaceAll('-', '').slice(0, 8)}`,
            itemId: product.id,
            locationId: location.id,
            produced: toContractDecimal(values.produced),
            marketable: toContractDecimal(values.marketable),
            rejected: toContractDecimal(values.rejected),
            waste: toContractDecimal(values.waste),
            ...(reason ? { reason, disposition: values.disposition } : {}),
          },
        },
      })
      removeDraft(draftScope, 'cosecha')
      setKeys(newKeys())
      setDone(harvest)
    } catch (error) {
      // Un 4xx obliga a cambiar los datos: el siguiente envío es otra solicitud con claves nuevas.
      if (isApiError(error) && error.status < 500) setKeys(newKeys())
      const fieldErrors = isApiError(error) && error.status === 400 ? Object.entries(error.fieldErrors) : []
      const known = fieldErrors.filter(([key]) => (FIELDS as string[]).includes(key))
      known.forEach(([key, messages], index) => {
        setError(key as keyof HarvestFormValues, { message: messages[0] ?? 'Revisa este campo.' }, { shouldFocus: index === 0 })
      })
      if (known.length === 0 || known.length < fieldErrors.length) setFailure(error)
    } finally {
      sending.current = false
    }
  }

  const unitText = unit ? formatQuantity(1, unit)?.replace(/^1 /, '') : ''
  const differenceText =
    difference === null
      ? null
      : difference === 0
        ? 'El reparto cuadra con lo producido.'
        : difference > 0
          ? `Faltan ${formatQuantity(scaledToNumber(difference), unit ?? '')} por repartir.`
          : `El reparto supera lo producido en ${formatQuantity(scaledToNumber(-difference), unit ?? '')}.`

  return (
    <div className="app-stack">
      {header}
      {failure ? <FormError error={failure} operation="harvest" onRetry={() => handleSubmit(submit)()} /> : null}
      <form className="app-form" onSubmit={(event) => void handleSubmit(submit)(event)} noValidate aria-label="Nueva cosecha">
        <SelectField
          label="Ciclo"
          options={open.map((item) => ({ value: item.id, label: `${item.name} · ${item.statusLabel}` }))}
          {...register('cycleId', { required: 'Elige el ciclo.' })}
          error={errors.cycleId?.message}
        />
        <SelectField
          label="Unidad del ciclo"
          placeholder={cycle.isPending ? 'Cargando unidades…' : 'Elige la unidad'}
          options={(cycle.data?.units ?? []).map((item) => ({
            value: item.cycleUnitId,
            label: `${item.productionUnitName} · ${item.crops.map((crop) => crop.cropName).join(', ')}`,
          }))}
          {...register('cycleUnitId', { required: 'Elige la unidad del ciclo.' })}
          error={errors.cycleUnitId?.message}
        />
        <Field label="Fecha de cosecha" type="date" required {...register('harvestedOn', { required: 'Escribe la fecha de cosecha.' })} error={errors.harvestedOn?.message} />
        <SelectField
          label="Tipo de cosecha"
          options={(Object.keys(HARVEST_TYPE_LABELS) as HarvestType[]).map((value) => ({ value, label: HARVEST_TYPE_LABELS[value] }))}
          {...register('harvestType', { required: 'Elige el tipo de cosecha.' })}
          error={errors.harvestType?.message}
        />
        <Field
          label="Cantidad producida"
          type="quantity"
          unit={unit}
          required
          hint={unitText ? `En ${unitText}.` : undefined}
          {...register('produced', { validate: decimalRule('la cantidad producida', true) })}
          error={errors.produced?.message}
        />

        <fieldset className={styles.split}>
          <legend className={styles.legend}>Reparto de lo producido</legend>
          <Field label="Comercializable" type="quantity" unit={unit} required {...register('marketable', { validate: decimalRule('la cantidad comercializable') })} error={errors.marketable?.message} />
          <Field label="Rechazo" type="quantity" unit={unit} {...register('rejected', { validate: decimalRule('el rechazo') })} error={errors.rejected?.message} />
          {rejectedScaled > 0 ? (
            <Field
              label="Motivo del rechazo"
              required
              {...register('rejectedReason', {
                validate: (value) => ((parseScaled(getValues('rejected')) ?? 0) > 0 && !value.trim() ? 'Indica el motivo del rechazo.' : true),
              })}
              error={errors.rejectedReason?.message}
            />
          ) : null}
          <Field label="Merma" type="quantity" unit={unit} {...register('waste', { validate: decimalRule('la merma') })} error={errors.waste?.message} />
          {wasteScaled > 0 ? (
            <Field
              label="Motivo de la merma"
              required
              {...register('wasteReason', {
                validate: (value) => ((parseScaled(getValues('waste')) ?? 0) > 0 && !value.trim() ? 'Indica el motivo de la merma.' : true),
              })}
              error={errors.wasteReason?.message}
            />
          ) : null}
          {rejectedScaled > 0 || wasteScaled > 0 ? (
            <SelectField
              label="Destino del rechazo y la merma"
              options={HARVEST_DISPOSITIONS.map((value) => ({ value, label: HARVEST_DISPOSITION_LABELS[value] }))}
              {...register('disposition')}
            />
          ) : null}
          {differenceText ? (
            <p className={`${styles.difference} ${difference === 0 ? styles.ok : styles.off}`} role="status">
              <Icon name={difference === 0 ? 'exito' : 'alerta'} />
              {differenceText}
            </p>
          ) : null}
        </fieldset>

        {!unit && cycleUnitId ? (
          <Notice tone="warning" title="Falta la unidad de producción">
            El cultivo de esta unidad no tiene unidad de producción en el catálogo.
          </Notice>
        ) : null}
        {missingSetup ? (
          <Notice
            tone="warning"
            title="Falta el producto o la ubicación de inventario"
            action={
              <Link to={orgPath(organization.id, 'configurar')} className="app-button-link">
                Completar la configuración
              </Link>
            }
          >
            La parte comercializable entra al inventario como producto del cultivo, en una ubicación de la finca.
          </Notice>
        ) : null}

        <div className="app-form-actions">
          <Button type="submit" icon="cosecha" loading={create.isPending} loadingText="Registrando…">
            Confirmar cosecha
          </Button>
          <Button
            variant="text"
            onClick={() => {
              removeDraft(draftScope, 'cosecha')
              reset({ ...defaults(), cycleId: getValues('cycleId'), cycleUnitId: getValues('cycleUnitId') })
              setFailure(null)
            }}
          >
            Descartar
          </Button>
        </div>
      </form>
    </div>
  )
}

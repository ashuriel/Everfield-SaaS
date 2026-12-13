import { useEffect, useRef, useState } from 'react'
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
import { Figure } from '../../design-system/components/Figure.tsx'
import { Notice } from '../../design-system/components/Notice.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { Icon } from '../../design-system/icons/Icon.tsx'
import type { SaleView } from '../../domain/models.ts'
import { DECIMAL_HINT, multiplyInputs, parseScaled, toContractDecimal } from '../../lib/decimalInput.ts'
import { removeDraft } from '../../lib/drafts.ts'
import { businessInstant, formatMoney, formatQuantity, todayIsoDate } from '../../lib/format.ts'
import { initialValues, useDraftAutosave } from '../../lib/useDraft.ts'
import { availableFrom, useInventoryItem, useInventoryItems, type TwoStepKeys } from '../inventory/api.ts'
import { allocateToBalances, useBuyers, useCreateSale } from './api.ts'
import { INTERNAL_RECEIPT } from './receipt.ts'
import styles from './SalesPage.module.css'

interface SaleFormValues {
  itemId: string
  quantity: string
  unitPrice: string
  soldOn: string
  buyerId: string
}

const newKeys = (): TwoStepKeys => ({ create: newIdempotencyKey(), confirm: newIdempotencyKey() })

const defaults = (): SaleFormValues => ({ itemId: '', quantity: '', unitPrice: '', soldOn: todayIsoDate(), buyerId: '' })

function SaleDone({ sale, onAnother }: { sale: SaleView; onAnother: () => void }) {
  const { organization } = useActiveOrganization()
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])
  const line = sale.lines[0]
  return (
    <Card>
      <div className="app-stack">
        <h2 ref={headingRef} tabIndex={-1}>
          Venta registrada
        </h2>
        <p>
          {line ? `${formatQuantity(line.quantity.value, line.quantity.unit)} de ${line.itemName} a ${sale.buyerName}. ` : ''}
          Ingreso: <strong>{formatMoney(sale.total)}</strong>. El inventario bajó una vez con una salida por venta.
        </p>
        <p className={styles.receipt}>
          <Icon name="info" /> {INTERNAL_RECEIPT} · {sale.code}
        </p>
        <div className="app-form-actions">
          <Link to={orgPath(organization.id, 'ventas')} className="app-button-link" data-variant="primary">
            Ver ventas
          </Link>
          <Button variant="secondary" onClick={onAnother}>
            Registrar otra venta
          </Button>
        </div>
      </div>
    </Card>
  )
}

/** Nueva venta (M18, M19, D09): disponible y total antes de confirmar, If-Match y 412. */
export function NewSalePage() {
  const { organization, draftScope, userId } = useActiveOrganization()
  const items = useInventoryItems(organization.id)
  const buyers = useBuyers(organization.id)
  const create = useCreateSale(organization.id)
  // Claves del borrador y de su confirmación: se reutilizan al reintentar tras un fallo de red.
  const [keys, setKeys] = useState(newKeys)
  const [done, setDone] = useState<SaleView | null>(null)
  const [failure, setFailure] = useState<unknown>(null)
  const [conflict, setConflict] = useState<{ available: number | null } | null>(null)
  const sending = useRef(false)

  const { control, register, handleSubmit, watch, setValue, getValues, setError, reset, formState } = useForm<SaleFormValues>({
    defaultValues: initialValues(draftScope, 'venta', defaults()),
  })
  const { errors } = formState
  useDraftAutosave(draftScope, 'venta', watch, !done)

  const products = (items.data ?? []).filter((item) => item.itemType !== 'insumo')
  const itemId = useWatch({ control, name: 'itemId' })
  const [quantity, unitPrice] = useWatch({ control, name: ['quantity', 'unitPrice'] })
  const selected = useInventoryItem(organization.id, itemId || undefined)

  useEffect(() => {
    const first = products.find((item) => (item.onHand.value ?? 0) > 0) ?? products[0]
    if (first && !getValues('itemId')) setValue('itemId', first.id)
  }, [products, getValues, setValue])
  useEffect(() => {
    const first = buyers.data?.[0]
    if (first && !getValues('buyerId')) setValue('buyerId', first.id)
  }, [buyers.data, getValues, setValue])

  if (items.isPending || buyers.isPending) return <PageState kind="loading" loadingLabel="Preparando el formulario…" />
  if (items.isError) return <ErrorState error={items.error} onRetry={() => items.refetch()} />
  if (buyers.isError) return <ErrorState error={buyers.error} onRetry={() => buyers.refetch()} />

  const header = <PageHeader eyebrow="Registrar" title="Nueva venta" back={{ to: orgPath(organization.id, 'ventas'), label: 'Ventas' }} />

  const startOver = () => {
    removeDraft(draftScope, 'venta')
    reset({ ...defaults(), itemId: getValues('itemId'), buyerId: getValues('buyerId') })
    setFailure(null)
    setConflict(null)
    setKeys(newKeys())
  }

  if (done) {
    return (
      <>
        {header}
        <SaleDone
          sale={done}
          onAnother={() => {
            startOver()
            setDone(null)
          }}
        />
      </>
    )
  }
  if (products.length === 0) {
    return (
      <>
        {header}
        <PageState kind="empty" title="No hay productos para vender" description="Los productos aparecen en el inventario al registrar una cosecha." />
      </>
    )
  }
  if (buyers.data.length === 0) {
    return (
      <>
        {header}
        <PageState
          kind="empty"
          title="No hay compradores"
          description="Para registrar una venta hace falta al menos un comprador activo."
          action={
            <Link to={orgPath(organization.id, 'configurar')} className="app-button-link" data-variant="primary">
              Completar la configuración
            </Link>
          }
        />
      </>
    )
  }

  const item = selected.data?.item
  const available = item?.onHand.value ?? null
  const unit = item?.onHand.unit
  const total = multiplyInputs(quantity, unitPrice)

  const submit = async (values: SaleFormValues) => {
    if (sending.current || !selected.data) return
    // La venta descuenta de saldos concretos (finca, ubicación y lote): se reparte entre ellos.
    const lines = allocateToBalances(selected.data.balances, (parseScaled(values.quantity) ?? 0) / 10_000)
    if (!lines) {
      setError('quantity', { message: `Solo hay ${formatQuantity(available, unit ?? '') ?? 'existencias insuficientes'} disponibles.` }, { shouldFocus: true })
      return
    }
    sending.current = true
    setFailure(null)
    setConflict(null)
    try {
      const sale = await create.mutateAsync({
        keys,
        input: {
          buyerId: values.buyerId,
          date: businessInstant(values.soldOn),
          responsibleUserId: userId,
          lines: lines.map((line) => ({
            balanceId: line.balanceId,
            quantity: toContractDecimal(String(line.quantity)),
            unitPrice: toContractDecimal(values.unitPrice),
          })),
        },
      })
      removeDraft(draftScope, 'venta')
      setKeys(newKeys())
      setDone(sale)
    } catch (error) {
      // Un 4xx obliga a cambiar los datos: el siguiente envío es otra solicitud con claves nuevas.
      if (isApiError(error) && error.status < 500) setKeys(newKeys())
      if (isApiError(error) && error.status === 412) {
        setConflict({ available: availableFrom(error.problem) })
      } else if (isApiError(error) && error.status === 409 && error.problem?.available !== undefined) {
        const now = availableFrom(error.problem)
        setError('quantity', { message: `Solo hay ${formatQuantity(now, unit ?? '') ?? 'existencias insuficientes'} disponibles.` }, { shouldFocus: true })
        void selected.refetch()
      } else if (isApiError(error) && error.status === 400 && Object.keys(error.fieldErrors).length) {
        const map: Record<string, keyof SaleFormValues> = { buyerId: 'buyerId', 'lines[0]': 'quantity', discount: 'unitPrice' }
        let mapped = 0
        for (const [key, messages] of Object.entries(error.fieldErrors)) {
          const field = map[key]
          if (field) {
            setError(field, { message: messages[0] ?? 'Revisa este campo.' }, { shouldFocus: mapped === 0 })
            mapped += 1
          }
        }
        if (!mapped) setFailure(error)
      } else {
        setFailure(error)
      }
    } finally {
      sending.current = false
    }
  }

  return (
    <div className="app-stack">
      {header}
      {conflict ? (
        <Notice
          tone="warning"
          title="Las existencias cambiaron"
          action={
            <div className="app-form-actions">
              <Button
                variant="secondary"
                icon="reintentar"
                onClick={async () => {
                  await selected.refetch()
                  setConflict(null)
                }}
              >
                Revisar y reenviar
              </Button>
              <Button variant="text" onClick={startOver}>
                Descartar mis cambios
              </Button>
            </div>
          }
        >
          {`El disponible cambió desde que abriste el formulario. Ahora hay ${
            conflict.available !== null ? formatQuantity(conflict.available, unit ?? '') : 'una cantidad distinta'
          }. Tus datos se conservan: revisa la cantidad antes de volver a confirmar.`}
        </Notice>
      ) : null}
      {failure ? <FormError error={failure} operation="sale" onRetry={() => handleSubmit(submit)()} /> : null}

      <form className="app-form" onSubmit={(event) => void handleSubmit(submit)(event)} noValidate aria-label="Nueva venta">
        <SelectField
          label="Producto"
          options={products.map((product) => ({
            value: product.id,
            label: `${product.name} · ${product.onHand.value === null ? 'sin saldo' : formatQuantity(product.onHand.value, product.onHand.unit)}`,
          }))}
          {...register('itemId', { required: 'Elige el producto.' })}
          error={errors.itemId?.message}
        />
        <Field
          label="Cantidad"
          type="quantity"
          unit={unit}
          required
          hint={available !== null && unit ? `Disponible: ${formatQuantity(available, unit)}.` : 'Sin saldo registrado.'}
          {...register('quantity', {
            validate: (value) => {
              const scaled = parseScaled(value)
              if (scaled === null) return value.trim() ? DECIMAL_HINT : 'Escribe la cantidad.'
              if (scaled <= 0) return 'Debe ser mayor que 0.'
              if (available === null) return 'Este producto no tiene existencias registradas.'
              if (scaled / 10_000 > available) return `Solo hay ${formatQuantity(available, unit ?? '')} disponibles.`
              return true
            },
          })}
          error={errors.quantity?.message}
        />
        <Field
          label="Precio por unidad (RD$)"
          type="quantity"
          unit="RD$"
          required
          {...register('unitPrice', {
            validate: (value) => (parseScaled(value) === null ? (value.trim() ? DECIMAL_HINT : 'Escribe el precio por unidad.') : true),
          })}
          error={errors.unitPrice?.message}
        />
        <Field label="Fecha de la venta" type="date" required {...register('soldOn', { required: 'Escribe la fecha de la venta.' })} error={errors.soldOn?.message} />
        <SelectField
          label="Comprador"
          placeholder={buyers.data.length ? undefined : 'No hay compradores'}
          options={buyers.data.map((buyer) => ({ value: buyer.id, label: `${buyer.name} · ${buyer.buyerTypeLabel}` }))}
          {...register('buyerId', { required: 'Elige el comprador.' })}
          error={errors.buyerId?.message}
        />

        <div className={styles.summary} aria-live="polite">
          <Figure label="Disponible" value={available} format="quantity" unit={unit} size="m" missingReason="Sin saldo registrado." />
          <Figure label="Total" value={total} format="money" size="m" missingReason="Escribe cantidad y precio." />
        </div>
        <p className={styles.receipt}>
          <Icon name="info" /> {INTERNAL_RECEIPT}
        </p>

        <div className="app-form-actions">
          <Button type="submit" icon="ventas" loading={create.isPending} loadingText="Registrando…" disabled={!selected.data}>
            Confirmar venta
          </Button>
          <Button variant="text" onClick={startOver}>
            Descartar
          </Button>
        </div>
      </form>
    </div>
  )
}

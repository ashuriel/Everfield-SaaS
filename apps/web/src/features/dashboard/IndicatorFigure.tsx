import { Figure } from '../../design-system/components/Figure.tsx'
import type { IndicatorView } from '../../domain/models.ts'

function money(indicator: IndicatorView | undefined) {
  return indicator?.unit === 'DOP'
}

/** Cifra de un indicador del panel: "Datos insuficientes" con motivo si no hay valor. */
export function IndicatorFigure({
  label,
  indicator,
  onDark,
  accent,
  size,
}: {
  label: string
  indicator: IndicatorView | undefined
  onDark?: boolean
  accent?: boolean
  size?: 'l' | 'm'
}) {
  const partial = indicator?.completeness === 'partial'
  return (
    <Figure
      label={label}
      value={indicator?.value ?? null}
      format={money(indicator) ? 'money' : 'quantity'}
      unit={money(indicator) ? undefined : indicator?.unit}
      formula={indicator?.formula ?? undefined}
      missingReason={indicator?.missingReason ?? 'El indicador no está disponible.'}
      qualifier={partial ? `parcial: ${indicator?.missingReason ?? 'faltan datos'}` : undefined}
      onDark={onDark}
      accent={accent}
      size={size}
    />
  )
}

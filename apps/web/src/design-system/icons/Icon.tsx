import type { SVGProps } from 'react'
import { ICONS, type IconName } from './glyphs.tsx'

export type { IconName }

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  name: IconName
  /** Texto para lectores de pantalla. Sin él, el ícono es decorativo y se oculta. */
  label?: string
  size?: number
}

export function Icon({ name, label, size = 24, ...rest }: IconProps) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true, focusable: false }
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...a11y}
      {...rest}
    >
      {ICONS[name]}
    </svg>
  )
}

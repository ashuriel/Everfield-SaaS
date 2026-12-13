import styles from './Surcos.module.css'

/**
 * Patrón "surcos": líneas onduladas paralelas, diagonales y suaves, como terreno labrado.
 * Se genera por código (no es un SVG externo) y es decorativo: aria-hidden.
 * El contenedor necesita la clase global `surcos-host` (posición y apilado) y su propio fondo:
 * vaina (#3A2417) para `oscuro`, crema para `claro`.
 */
const SURCOS_LINES = 40

const SIZE = 1000
const SPAN = 1800 // el patrón se dibuja más grande que la vista para cubrirla al girarlo
const WAVELENGTH = 240
const AMPLITUDE = 9
const ANGLE = -24

function furrow(index: number): string {
  const gap = SPAN / SURCOS_LINES
  const y = -400 + index * gap + gap / 2
  // Cada surco se desfasa un poco para que el conjunto no parezca mecánico.
  const phase = ((index * 37) % 100) / 100
  const start = -400 - phase * WAVELENGTH
  const quarter = WAVELENGTH / 4
  const amplitude = AMPLITUDE * (0.75 + ((index * 13) % 10) / 20)
  let d = `M${start.toFixed(1)} ${y.toFixed(1)} Q${(start + quarter).toFixed(1)} ${(y - amplitude).toFixed(1)} ${(start + 2 * quarter).toFixed(1)} ${y.toFixed(1)}`
  for (let x = start + 2 * quarter; x < -400 + SPAN + WAVELENGTH; x += 2 * quarter) {
    d += ` T${(x + 2 * quarter).toFixed(1)} ${y.toFixed(1)}`
  }
  return d
}

const PATHS = Array.from({ length: SURCOS_LINES }, (_, index) => furrow(index))

export function Surcos({ tono }: { tono: 'oscuro' | 'claro' }) {
  return (
    <svg
      className={`${styles.surcos} ${tono === 'oscuro' ? styles.oscuro : styles.claro}`}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      data-surcos={tono}
    >
      <g transform={`rotate(${ANGLE} ${SIZE / 2} ${SIZE / 2})`}>
        <g className={styles.drift}>
          {PATHS.map((d, index) => (
            <path key={index} d={d} fill="none" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
          ))}
        </g>
      </g>
    </svg>
  )
}

import { useCallback, useSyncExternalStore } from 'react'

/** Punto de corte de escritorio (D2): 64rem = 1024 px. */
export const DESKTOP_QUERY = '(min-width: 64rem)'

/**
 * Coincidencia de una media query. Sin `matchMedia` (jsdom en Vitest) devuelve false:
 * las pruebas ven la composición móvil, que es la base mobile-first.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
      const list = window.matchMedia(query)
      list.addEventListener('change', notify)
      return () => list.removeEventListener('change', notify)
    },
    [query],
  )
  const snapshot = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false)
  return useSyncExternalStore(subscribe, snapshot, () => false)
}

/** Composición de escritorio (≥ 1024 px). */
export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_QUERY)
}

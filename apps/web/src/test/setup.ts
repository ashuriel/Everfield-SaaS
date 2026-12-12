import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
})

/*
 * jsdom no implementa showModal()/close() de <dialog>. Esta simulación reproduce
 * lo que hace el navegador y que usan Sheet y Dialog: abrir, cerrar con el evento
 * "close" y, con Escape, disparar "cancel" (cancelable) y cerrar si nadie lo impide.
 */
if (typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
    const focusable = this.querySelector<HTMLElement>('[autofocus], button, input, select, textarea, [href], [tabindex]')
    focusable?.focus()
  }
  HTMLDialogElement.prototype.show = HTMLDialogElement.prototype.showModal
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement, returnValue?: string) {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    if (returnValue !== undefined) this.returnValue = returnValue
    this.dispatchEvent(new Event('close'))
  }
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]')
    const top = dialogs[dialogs.length - 1]
    if (!top) return
    const cancel = new Event('cancel', { cancelable: true })
    if (top.dispatchEvent(cancel)) top.close()
  })
}

/*
 * Viewport de Vitest: 390 px (móvil). jsdom evalúa las media queries con 1024 px de
 * ancho, que ya es escritorio; las pruebas de pantallas describen la composición móvil
 * (mobile-first) y la de escritorio se comprueba en Playwright (proyecto `escritorio`).
 * `globalThis.__VIEWPORT_WIDTH__` permite que una prueba pida otro ancho.
 */
declare global {
  var __VIEWPORT_WIDTH__: number | undefined
}

function matchesQuery(query: string, width: number): boolean {
  const toPx = (value: string, unit: string) => Number(value) * (unit === 'rem' || unit === 'em' ? 16 : 1)
  return query.split(/\s+and\s+/).every((part) => {
    const min = /min-width:\s*([\d.]+)(px|rem|em)/.exec(part)
    if (min) return width >= toPx(min[1]!, min[2]!)
    const max = /max-width:\s*([\d.]+)(px|rem|em)/.exec(part)
    if (max) return width <= toPx(max[1]!, max[2]!)
    return /prefers-reduced-motion:\s*reduce/.test(part) ? false : true
  })
}

if (typeof window !== 'undefined') {
  window.matchMedia = (query: string) =>
    ({
      matches: matchesQuery(query, globalThis.__VIEWPORT_WIDTH__ ?? 390),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
}

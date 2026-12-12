import { useEffect, useRef } from 'react'

/**
 * Abre y cierra un <dialog> nativo con showModal(), que atrapa el foco y vuelve
 * inerte el resto de la página. Al cerrar devuelve el foco al control que lo abrió.
 */
export function useModalDialog(open: boolean) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) {
      returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    function restoreFocus() {
      const target = returnFocusRef.current
      returnFocusRef.current = null
      if (target && target.isConnected) target.focus()
    }
    dialog.addEventListener('close', restoreFocus)
    return () => dialog.removeEventListener('close', restoreFocus)
  }, [])

  return dialogRef
}

import { useSyncExternalStore } from 'react'

function subscribe(callback: () => void) {
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => {
    window.removeEventListener('online', callback)
    window.removeEventListener('offline', callback)
  }
}

const getOnline = () => navigator.onLine
const getServerOnline = () => true

/** Estado de conexión del navegador (eventos online/offline). */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, getOnline, getServerOnline)
}

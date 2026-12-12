import type { IconName } from '../icons/glyphs.tsx'

export type PageStateKind = 'loading' | 'empty' | 'error' | 'forbidden' | 'notFound' | 'conflict' | 'offline'

interface StateText {
  title: string
  description: string
  icon: IconName
}

/** Textos comunes de los estados de página (spec web-app-shell). */
export const PAGE_STATE_TEXT: Record<Exclude<PageStateKind, 'loading'>, StateText> = {
  empty: {
    title: 'Todavía no hay registros',
    description: 'Cuando registres el primero, aparecerá aquí.',
    icon: 'info',
  },
  error: {
    title: 'No pudimos cargar esta información',
    description: 'Ocurrió un problema en el servidor. Inténtalo de nuevo en unos segundos.',
    icon: 'alerta',
  },
  forbidden: {
    title: 'Sin permiso para esta acción',
    description: 'Tu rol en esta organización no permite ver o cambiar esta información. Pide acceso a quien administra la organización.',
    icon: 'candado',
  },
  notFound: {
    title: 'No encontrado o sin acceso',
    description: 'Lo que buscas no existe o no está disponible para tu cuenta en esta organización.',
    icon: 'buscar',
  },
  conflict: {
    title: 'Este registro cambió',
    description: 'Otra persona lo modificó mientras lo editabas. Revisa el valor actual antes de volver a enviar.',
    icon: 'conflicto',
  },
  offline: {
    title: 'Sin conexión',
    description: 'No hay conexión a internet. Lo que escribiste se conserva; vuelve a intentarlo cuando regrese la señal.',
    icon: 'sin-conexion',
  },
}


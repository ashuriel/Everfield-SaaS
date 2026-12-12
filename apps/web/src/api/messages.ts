import { isApiError, isOfflineError } from './errors.ts'

/** Operaciones con mensajes propios. El resto usa los mensajes por estado. */
export type ApiOperation =
  | 'default'
  | 'login'
  | 'logout'
  | 'session'
  | 'organizations'
  | 'organization'
  | 'memberships'
  | 'membershipWrite'
  | 'farmRead'
  | 'activity'
  | 'harvest'
  | 'sale'

export interface UserMessage {
  title: string
  description: string
  /** Si la interfaz debe ofrecer "Reintentar". */
  retry: boolean
}

type StatusKey = 400 | 401 | 403 | 404 | 409 | 412 | 429 | 500 | 'offline'

const BY_STATUS: Record<StatusKey, UserMessage> = {
  400: {
    title: 'Revisa los datos',
    description: 'Hay campos con valores que no se pueden guardar.',
    retry: false,
  },
  401: {
    title: 'Tu sesión terminó',
    description: 'Vuelve a iniciar sesión para continuar.',
    retry: false,
  },
  403: {
    title: 'Sin permiso para esta acción',
    description: 'Tu rol en esta organización no lo permite. Pide acceso a quien administra la organización.',
    retry: false,
  },
  404: {
    title: 'No encontrado o sin acceso',
    description: 'Lo que buscas no existe o no está disponible para tu cuenta en esta organización.',
    retry: false,
  },
  409: {
    title: 'No se pudo completar',
    description: 'La acción choca con el estado actual de los datos. Revisa y vuelve a intentarlo.',
    retry: false,
  },
  412: {
    title: 'Este registro cambió',
    description: 'Otra persona lo modificó mientras lo veías. Revisa el valor actual antes de volver a enviar.',
    retry: false,
  },
  429: {
    title: 'Demasiados intentos',
    description: 'Espera un momento antes de volver a intentarlo.',
    retry: false,
  },
  500: {
    title: 'No pudimos completar la solicitud',
    description: 'Ocurrió un problema en el servidor. Inténtalo de nuevo en unos segundos.',
    retry: true,
  },
  offline: {
    title: 'Sin conexión',
    description: 'No hay conexión con el servidor. Lo que escribiste se conserva; vuelve a intentarlo cuando regrese la señal.',
    retry: true,
  },
}

const BY_OPERATION: Partial<Record<ApiOperation, Partial<Record<StatusKey, Partial<UserMessage>>>>> = {
  login: {
    400: { title: 'Escribe tu usuario y tu contraseña', description: 'Los dos campos son obligatorios.' },
    401: {
      title: 'No pudimos iniciar sesión',
      description: 'El usuario o la contraseña no son correctos, o la cuenta no está disponible.',
    },
    409: {
      title: 'Ya hay una sesión abierta',
      description: 'Este navegador ya tiene una sesión activa. Continúa con ella o ciérrala antes de entrar con otra cuenta.',
    },
    429: {
      title: 'Demasiados intentos',
      description: 'Por seguridad, espera antes de volver a intentarlo.',
    },
  },
  logout: {
    500: { title: 'No pudimos cerrar la sesión', description: 'Inténtalo de nuevo en unos segundos.' },
  },
  organizations: {
    500: { title: 'No pudimos cargar tus organizaciones' },
  },
  organization: {
    404: {
      title: 'No encontrado o sin acceso',
      description: 'Esta organización no existe o ya no tienes acceso a ella.',
    },
  },
  membershipWrite: {
    403: { description: 'Solo quien administra la organización puede gestionar miembros.' },
    409: {
      title: 'Ya es miembro',
      description: 'Esa persona ya tiene una membresía activa en esta organización.',
    },
    412: {
      title: 'La membresía cambió',
      description: 'Alguien la modificó mientras la veías. Recarga la lista y vuelve a intentarlo.',
    },
  },
  harvest: {
    400: { title: 'Revisa la cosecha', description: 'Producido debe ser igual a comercializable + rechazo + merma.' },
    409: {
      title: 'No se pudo registrar la cosecha',
      description: 'Falta completar la configuración inicial de la finca o del ciclo.',
    },
  },
  sale: {
    409: {
      title: 'No hay existencias suficientes',
      description: 'La cantidad supera lo disponible en inventario.',
    },
    412: {
      title: 'Las existencias cambiaron',
      description: 'El disponible cambió desde que abriste el formulario. Revisa la cantidad antes de confirmar.',
    },
  },
  activity: {
    409: {
      title: 'No se pudo registrar la labor',
      description: 'Falta configuración inicial o un insumo no tiene existencias suficientes.',
    },
  },
}

function statusKey(status: number): StatusKey {
  if (status === 400 || status === 401 || status === 403 || status === 404) return status
  if (status === 409 || status === 412 || status === 429) return status
  if (status >= 500) return 500
  if (status === 422) return 400
  return 500
}

/** Mensaje en español para un error del cliente. El `detail` del servidor nunca es el texto principal. */
export function messageFor(error: unknown, operation: ApiOperation = 'default'): UserMessage {
  let key: StatusKey = 500
  if (isOfflineError(error)) key = 'offline'
  else if (isApiError(error)) key = statusKey(error.status)
  return { ...BY_STATUS[key], ...BY_OPERATION[operation]?.[key] }
}

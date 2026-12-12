/**
 * Borradores de formularios en sessionStorage (D7): sobreviven a una recarga de la
 * pestaña, no a cerrarla. Clave: everfield.borrador.<userId>.<organizationId>.<formulario>.
 * Se borran al confirmar, al descartar y al cerrar sesión.
 */
export const DRAFT_PREFIX = 'everfield.borrador.'

export type DraftForm = 'labor' | 'cosecha' | 'venta'

export interface DraftScope {
  userId: string
  organizationId: string
}

export function draftKey({ userId, organizationId }: DraftScope, form: DraftForm): string {
  return `${DRAFT_PREFIX}${userId}.${organizationId}.${form}`
}

function storage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}

export function saveDraft<T>(scope: DraftScope, form: DraftForm, values: T): void {
  try {
    storage()?.setItem(draftKey(scope, form), JSON.stringify(values))
  } catch {
    // Almacenamiento lleno o bloqueado: el borrador es una ayuda, no un requisito.
  }
}

export function loadDraft<T>(scope: DraftScope, form: DraftForm): T | null {
  const raw = storage()?.getItem(draftKey(scope, form))
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    storage()?.removeItem(draftKey(scope, form))
    return null
  }
}

export function removeDraft(scope: DraftScope, form: DraftForm): void {
  storage()?.removeItem(draftKey(scope, form))
}

/** Borra todos los borradores de Everfield de esta pestaña (cierre de sesión). */
export function clearDrafts(): void {
  const store = storage()
  if (!store) return
  const keys: string[] = []
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index)
    if (key?.startsWith(DRAFT_PREFIX)) keys.push(key)
  }
  for (const key of keys) store.removeItem(key)
}

/** Tras iniciar sesión: descarta los borradores de cualquier otra cuenta de esta pestaña. */
export function clearDraftsExcept(userId: string): void {
  const store = storage()
  if (!store) return
  const own = `${DRAFT_PREFIX}${userId}.`
  const keys: string[] = []
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index)
    if (key?.startsWith(DRAFT_PREFIX) && !key.startsWith(own)) keys.push(key)
  }
  for (const key of keys) store.removeItem(key)
}

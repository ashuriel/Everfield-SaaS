/** Rutas de la aplicación (D6) y saneamiento del parámetro ?volver=. */

export const LOGIN_PATH = '/iniciar-sesion'
export const ORGANIZATIONS_PATH = '/organizaciones'

export const orgPath = (organizationId: string, ...segments: string[]) =>
  ['', 'o', encodeURIComponent(organizationId), ...segments].join('/').replace(/\/$/, '') || '/'

/**
 * Solo acepta rutas internas que empiezan por /o/ u /organizaciones. Rechaza URLs
 * absolutas, rutas con protocolo relativo (//host) y barras invertidas.
 */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value) return null
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null
  if (!(value.startsWith('/o/') || value === ORGANIZATIONS_PATH || value.startsWith(`${ORGANIZATIONS_PATH}?`))) return null
  try {
    const origin = globalThis.location.origin
    const url = new URL(value, origin)
    if (url.origin !== origin) return null
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return null
  }
}

export function loginPathWithReturn(currentPath: string): string {
  const back = safeReturnPath(currentPath)
  return back ? `${LOGIN_PATH}?volver=${encodeURIComponent(back)}` : LOGIN_PATH
}

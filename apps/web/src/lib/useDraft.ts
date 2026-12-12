import { useEffect } from 'react'
import type { FieldValues, UseFormWatch } from 'react-hook-form'
import { loadDraft, saveDraft, type DraftForm, type DraftScope } from './drafts.ts'

/** Valores iniciales: los del borrador de la pestaña, si existe, sobre los predeterminados. */
export function initialValues<T extends object>(scope: DraftScope, form: DraftForm, defaults: T): T {
  const draft = loadDraft<Partial<T>>(scope, form)
  return draft ? { ...defaults, ...draft } : defaults
}

/** Guarda en sessionStorage cada cambio del formulario (D7). */
export function useDraftAutosave<T extends FieldValues>(scope: DraftScope, form: DraftForm, watch: UseFormWatch<T>, enabled = true) {
  const { userId, organizationId } = scope
  useEffect(() => {
    if (!enabled) return
    const subscription = watch((values) => saveDraft({ userId, organizationId }, form, values))
    return () => subscription.unsubscribe()
  }, [watch, userId, organizationId, form, enabled])
}

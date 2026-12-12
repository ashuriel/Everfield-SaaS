import { useCallback, useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { isApiError, isOfflineError } from '../../api/errors.ts'
import { messageFor } from '../../api/messages.ts'
import { ORGANIZATIONS_PATH, safeReturnPath } from '../../app/paths.ts'
import { Logo } from '../../components/Logo.tsx'
import { Button } from '../../design-system/components/Button.tsx'
import { Field } from '../../design-system/components/Field.tsx'
import { Notice } from '../../design-system/components/Notice.tsx'
import { useLogin, useSession, type Credentials } from './api.ts'
import styles from './LoginPage.module.css'

const DEFAULT_LOCKOUT_SECONDS = 30

type Failure =
  | { kind: 'credentials' | 'offline' | 'error'; error: unknown }
  | { kind: 'locked'; error: unknown; seconds: number; attempt: number }

/** Cuenta atrás del 429: avisa al terminar para volver a habilitar "Entrar". */
function LockCountdown({ seconds, onExpire }: { seconds: number; onExpire: () => void }) {
  const [remaining, setRemaining] = useState(seconds)
  useEffect(() => {
    if (remaining <= 0) {
      onExpire()
      return
    }
    const timer = setTimeout(() => setRemaining((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [remaining, onExpire])
  return (
    <>
      {remaining > 0
        ? `Podrás intentarlo de nuevo en ${remaining} ${remaining === 1 ? 'segundo' : 'segundos'}.`
        : 'Ya puedes volver a intentarlo.'}
    </>
  )
}

/** Inicio de sesión (M01, M01b, D01) con "Usuario" y "Contraseña". */
export function LoginPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const destination = safeReturnPath(params.get('volver')) ?? ORGANIZATIONS_PATH
  const session = useSession()
  const login = useLogin()
  const [failure, setFailure] = useState<Failure | null>(null)
  const noticeRef = useRef<HTMLDivElement>(null)
  const [expiredAttempt, setExpiredAttempt] = useState(0)
  const locked = failure?.kind === 'locked' && expiredAttempt !== failure.attempt
  const lockAttempt = failure?.kind === 'locked' ? failure.attempt : 0
  const expireLock = useCallback(() => setExpiredAttempt(lockAttempt), [lockAttempt])

  const {
    register,
    handleSubmit,
    setError,
    resetField,
    setFocus,
    formState: { errors },
  } = useForm<Credentials>({ defaultValues: { username: '', password: '' } })

  useEffect(() => {
    if (failure) noticeRef.current?.focus()
  }, [failure])

  if (session.isSuccess) return <Navigate to={destination} replace />

  const submit = handleSubmit(async (values) => {
    if (locked) return
    setFailure(null)
    try {
      await login.mutateAsync({ username: values.username.trim(), password: values.password })
      navigate(destination, { replace: true })
    } catch (error) {
      if (isOfflineError(error)) {
        setFailure({ kind: 'offline', error })
      } else if (isApiError(error) && error.status === 401) {
        resetField('password', { defaultValue: '' })
        setFailure({ kind: 'credentials', error })
        setFocus('password')
      } else if (isApiError(error) && error.status === 429) {
        setFailure({ kind: 'locked', error, seconds: error.retryAfter ?? DEFAULT_LOCKOUT_SECONDS, attempt: lockAttempt + 1 })
      } else if (isApiError(error) && error.status === 400 && Object.keys(error.fieldErrors).length) {
        for (const [key, messages] of Object.entries(error.fieldErrors)) {
          const field = key.toLowerCase() === 'username' ? 'username' : key.toLowerCase() === 'password' ? 'password' : null
          if (field) setError(field, { message: field === 'username' ? 'Escribe tu usuario.' : 'Escribe tu contraseña.' })
          else setFailure({ kind: 'error', error: messages })
        }
      } else {
        setFailure({ kind: 'error', error })
      }
    }
  })

  const message = failure ? messageFor(failure.error, 'login') : null
  const traceId = failure && isApiError(failure.error) ? (failure.error.traceId ?? undefined) : undefined

  return (
    <div className={styles.page}>
      <section className={styles.band} aria-label="Everfield">
        <Logo onDark />
        <div className={styles.claim}>
          <p className={styles.eyebrow}>Registro agrícola</p>
          <p className={styles.headline}>
            La actividad de hoy.
            <br />
            La huella de mañana.
          </p>
        </div>
      </section>

      <main className={styles.main}>
        <form className={styles.form} onSubmit={submit} noValidate aria-labelledby="login-title">
          <h1 id="login-title" className={styles.title}>
            Iniciar sesión
          </h1>
          <p className={styles.intro}>Entra con el usuario que te dio tu organización.</p>

          {failure && message ? (
            <div ref={noticeRef} tabIndex={-1} className={styles.notice}>
              {failure.kind === 'locked' ? (
                <Notice tone="warning" title={message.title} traceId={traceId}>
                  <LockCountdown key={failure.attempt} seconds={failure.seconds} onExpire={expireLock} />
                </Notice>
              ) : failure.kind === 'offline' ? (
                <Notice
                  tone="error"
                  title="Sin conexión"
                  action={
                    <Button variant="secondary" icon="reintentar" onClick={() => submit()}>
                      Reintentar
                    </Button>
                  }
                >
                  {message.description}
                </Notice>
              ) : (
                <Notice tone="error" title={message.title} traceId={traceId}>
                  {message.description}
                </Notice>
              )}
            </div>
          ) : null}

          <Field
            label="Usuario"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            error={errors.username?.message}
            {...register('username', {
              validate: (value) => (value.trim().length > 0 ? true : 'Escribe tu usuario.'),
              maxLength: { value: 256, message: 'El usuario admite hasta 256 caracteres.' },
            })}
          />
          <Field
            label="Contraseña"
            type="password"
            autoComplete="current-password"
            required
            error={errors.password?.message}
            {...register('password', {
              required: 'Escribe tu contraseña.',
              maxLength: { value: 256, message: 'La contraseña admite hasta 256 caracteres.' },
            })}
          />
          <Button type="submit" fullWidth loading={login.isPending} loadingText="Entrando…" disabled={locked}>
            Entrar
          </Button>
          <p className={styles.help}>¿No tienes cuenta? Pídela a quien administra tu organización.</p>
        </form>
      </main>
    </div>
  )
}

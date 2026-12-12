import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { isApiError } from '../../api/errors.ts'
import { messageFor } from '../../api/messages.ts'
import { ChangeOrganizationLink } from '../../app/OrganizationLayout.tsx'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { ORGANIZATIONS_PATH, orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Card, List, ListRow, PageHeader } from '../../components/Page.tsx'
import { Button } from '../../design-system/components/Button.tsx'
import { Dialog } from '../../design-system/components/Dialog.tsx'
import { Field, SelectField } from '../../design-system/components/Field.tsx'
import { Notice } from '../../design-system/components/Notice.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { StatusTag } from '../../design-system/components/StatusTag.tsx'
import type { MembershipRole } from '../../domain/contract.ts'
import { ROLE_LABELS } from '../../domain/labels.ts'
import type { MembershipView } from '../../domain/models.ts'
import { useAddMembership, useChangeRole, useDeactivateMembership, useMemberships } from './api.ts'

const ROLE_OPTIONS = (Object.keys(ROLE_LABELS) as MembershipRole[]).map((role) => ({ value: role, label: ROLE_LABELS[role] }))

interface AddForm {
  userId: string
  role: MembershipRole
}

type Feedback = { tone: 'success' | 'warning' | 'error'; title: string; text?: string; traceId?: string } | null

function AddMemberForm({ organizationId, onDone, onCancel }: { organizationId: string; onDone: (member: MembershipView) => void; onCancel: () => void }) {
  const add = useAddMembership(organizationId)
  const [conflict, setConflict] = useState<Feedback>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AddForm>({ defaultValues: { userId: '', role: 'member' } })

  const submit = handleSubmit(async (values) => {
    setConflict(null)
    try {
      const member = await add.mutateAsync({ userId: values.userId.trim(), role: values.role })
      onDone(member)
    } catch (error) {
      if (isApiError(error) && (error.status === 400 || error.status === 404)) {
        const roleError = error.fieldErrors.role ?? error.fieldErrors.Role
        if (roleError) setError('role', { message: 'Elige un rol válido.' })
        else setError('userId', { message: 'No se puede añadir ese identificador. Revisa que esté bien escrito.' })
      } else {
        const message = messageFor(error, 'membershipWrite')
        setConflict({
          tone: isApiError(error) && error.status === 409 ? 'warning' : 'error',
          title: isApiError(error) && error.status === 409 ? 'Ya es miembro o hubo un cambio simultáneo' : message.title,
          text:
            isApiError(error) && error.status === 409
              ? 'Ese usuario ya tiene una membresía activa en esta organización, o alguien la cambió a la vez. Revisa la lista.'
              : message.description,
          traceId: isApiError(error) ? (error.traceId ?? undefined) : undefined,
        })
      }
    }
  })

  return (
    <Card title="Añadir miembro">
      <form className="app-form" onSubmit={submit} noValidate>
        <Notice tone="info" title="Se añade por identificador">
          Por ahora se indica el identificador del usuario (por ejemplo, user-2). No se envían invitaciones por correo.
        </Notice>
        {conflict ? (
          <Notice tone={conflict.tone} title={conflict.title} traceId={conflict.traceId}>
            {conflict.text}
          </Notice>
        ) : null}
        <Field
          label="Identificador de usuario"
          autoCapitalize="none"
          spellCheck={false}
          required
          error={errors.userId?.message}
          {...register('userId', { validate: (value) => (value.trim() ? true : 'Escribe el identificador del usuario.') })}
        />
        <SelectField
          label="Rol"
          options={ROLE_OPTIONS}
          required
          hint="Encargado de finca gestiona unidades, ciclos, labores y cosechas de sus fincas asignadas. Por ahora solo lo admite la API en memoria."
          error={errors.role?.message}
          {...register('role')}
        />
        <div className="app-form-actions">
          <Button type="submit" icon="mas" loading={add.isPending} loadingText="Añadiendo…">
            Añadir miembro
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      </form>
    </Card>
  )
}

/** Miembros (M22, M22b, D17, D17b) sobre la API real de membresías. */
export function MembersPage() {
  const { organization, userId } = useActiveOrganization()
  const memberships = useMemberships(organization.id)
  const changeRole = useChangeRole(organization.id)
  const deactivate = useDeactivateMembership(organization.id)
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [roleTarget, setRoleTarget] = useState<MembershipView | null>(null)
  const [deactivateTarget, setDeactivateTarget] = useState<MembershipView | null>(null)

  const header = (
    <PageHeader
      eyebrow={organization.name}
      title="Miembros"
      back={{ to: orgPath(organization.id, 'cuenta'), label: 'Cuenta' }}
      actions={
        memberships.isSuccess && !adding ? (
          <Button icon="mas" onClick={() => setAdding(true)}>
            Añadir miembro
          </Button>
        ) : null
      }
    />
  )

  if (memberships.isPending) {
    return (
      <>
        {header}
        <PageState kind="loading" loadingLabel="Cargando miembros…" />
      </>
    )
  }
  if (memberships.isError) {
    const forbidden = isApiError(memberships.error) && memberships.error.status === 403
    return (
      <>
        {header}
        <ErrorState
          error={memberships.error}
          operation="memberships"
          onRetry={forbidden ? undefined : () => memberships.refetch()}
          retrying={memberships.isFetching}
          notFoundAction={<ChangeOrganizationLink />}
        />
      </>
    )
  }

  const errorFeedback = (error: unknown, conflictTitle: string): Feedback => {
    const message = messageFor(error, 'membershipWrite')
    const conflict = isApiError(error) && error.status === 409
    return {
      tone: conflict ? 'warning' : 'error',
      title: conflict ? conflictTitle : message.title,
      text: conflict ? 'Alguien la modificó a la vez. Recargamos la lista: revisa el estado actual.' : message.description,
      traceId: isApiError(error) ? (error.traceId ?? undefined) : undefined,
    }
  }

  async function confirmRole() {
    if (!roleTarget) return
    const role: MembershipRole = roleTarget.role === 'admin' ? 'member' : 'admin'
    try {
      const updated = await changeRole.mutateAsync({ membershipId: roleTarget.id, role })
      setFeedback({ tone: 'success', title: `${updated.userId} ahora es ${updated.roleLabel}.` })
    } catch (error) {
      setFeedback(errorFeedback(error, 'La membresía cambió mientras la veías'))
    }
    setRoleTarget(null)
  }

  async function confirmDeactivate() {
    if (!deactivateTarget) return
    const own = deactivateTarget.userId === userId
    try {
      await deactivate.mutateAsync(deactivateTarget.id)
      setDeactivateTarget(null)
      if (own) {
        // El selector descarta la caché al montarse, cuando ya no queda ninguna pantalla de esta organización.
        navigate(ORGANIZATIONS_PATH, { replace: true, state: { clearCache: true } })
        return
      }
      setFeedback({ tone: 'success', title: `Se desactivó la membresía de ${deactivateTarget.userId}.` })
    } catch (error) {
      setDeactivateTarget(null)
      setFeedback(errorFeedback(error, 'La membresía cambió mientras la veías'))
    }
  }

  const ownTarget = deactivateTarget?.userId === userId

  return (
    <div className="app-stack">
      {header}
      {feedback ? (
        <Notice tone={feedback.tone} title={feedback.title} traceId={feedback.traceId}>
          {feedback.text}
        </Notice>
      ) : null}
      {adding ? (
        <AddMemberForm
          organizationId={organization.id}
          onCancel={() => setAdding(false)}
          onDone={(member) => {
            setAdding(false)
            setFeedback({ tone: 'success', title: `${member.userId} se añadió como ${member.roleLabel}.` })
          }}
        />
      ) : null}
      <Card title={`${memberships.data.length} ${memberships.data.length === 1 ? 'membresía' : 'membresías'}`}>
        <p className="app-muted">Por ahora cada persona se identifica por su identificador de usuario.</p>
        <List label="Membresías">
          {memberships.data.map((member) => (
            <ListRow
              key={member.id}
              trailing={
                member.active ? (
                  <>
                    <Button variant="text" onClick={() => setRoleTarget(member)} aria-label={`Cambiar rol de ${member.userId}`}>
                      Cambiar rol
                    </Button>
                    <Button variant="text" onClick={() => setDeactivateTarget(member)} aria-label={`Desactivar a ${member.userId}`}>
                      Desactivar
                    </Button>
                  </>
                ) : null
              }
            >
              <span>
                <span className="app-muted">Usuario </span>
                <strong>{member.userId}</strong>
                {member.userId === userId ? <span className="app-muted"> (tú)</span> : null}
              </span>
              <span>
                {member.roleLabel} ·{' '}
                {member.active ? (
                  <StatusTag tone="success">Activa</StatusTag>
                ) : (
                  <StatusTag tone="neutral" icon="cerrar">
                    Desactivada
                  </StatusTag>
                )}
              </span>
            </ListRow>
          ))}
        </List>
      </Card>

      <Dialog
        open={roleTarget !== null}
        title="Cambiar rol"
        description={
          roleTarget
            ? `${roleTarget.userId} pasará de ${roleTarget.roleLabel} a ${ROLE_LABELS[roleTarget.role === 'admin' ? 'member' : 'admin']}.`
            : undefined
        }
        confirmLabel="Cambiar rol"
        loading={changeRole.isPending}
        onConfirm={confirmRole}
        onCancel={() => setRoleTarget(null)}
      />
      <Dialog
        open={deactivateTarget !== null}
        tone="danger"
        title={ownTarget ? 'Desactivar tu propia membresía' : 'Desactivar membresía'}
        description={
          ownTarget
            ? 'Perderás el acceso a esta organización de inmediato y volverás al selector de organizaciones.'
            : `${deactivateTarget?.userId ?? ''} perderá el acceso a esta organización de inmediato, aunque tenga una sesión abierta.`
        }
        confirmLabel="Desactivar"
        loading={deactivate.isPending}
        onConfirm={confirmDeactivate}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  )
}

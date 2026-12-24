import { useState, type FormEvent } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { isEmailAddress, type AccountDelivery, type AccountDeliveryResult } from '@betel/shared'
import { api, type User } from '../api/client'
import { authErrorMessage } from '../auth-messages'
import { useToast } from '../context/ToastContext'
import { EMAIL_REASONS } from '../labels'
import Dialog, { DialogBody, DialogFooter } from '../components/ui/Dialog'
import { BUTTON_PRIMARY, BUTTON_QUIET, Choice } from '../components/ui/form'

const ROLES = ['admin', 'super-admin'] as const
const USERS = ['admin-users']

const ROW_ACTION = 'text-xs font-content text-(--muted) transition-colors shrink-0 disabled:opacity-40'
const errorText = (err: unknown) => authErrorMessage(err, {
  400: 'Cererea nu este validă.',
  404: 'Utilizatorul nu mai există.',
  409: 'Cererea nu mai este posibilă. Reîncarcă pagina.',
})
const notSent = (r: AccountDeliveryResult) => `Emailul nu a putut fi trimis. ${r.kind ? EMAIL_REASONS[r.kind] : ''}`.trim()

type TempPassword = { email: string; tempPassword: string; created: boolean }

export default function UsersPage() {
  const qc = useQueryClient()
  const { toast } = useToast()
  const { data, isLoading } = useQuery({ queryKey: USERS, queryFn: api.users.list })
  // Emails can be sent only while the connector is on; without it everything uses temporary passwords.
  const { data: options } = useQuery({ queryKey: ['auth-options'], queryFn: api.auth.options, staleTime: 0 })
  const emailOn = options?.passwordReset ?? false
  const [creating, setCreating] = useState(false)
  const [resetting, setResetting] = useState<User | null>(null)
  const [temp, setTemp] = useState<TempPassword | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: USERS })

  const deleteMut = useMutation({
    mutationFn: api.users.remove,
    onSuccess: () => { refresh(); toast('Utilizator șters') },
    onError: err => toast(errorText(err), 'error'),
  })

  const inviteMut = useMutation({
    mutationFn: (user: User) => api.users.invite(user.id),
    onSuccess: (r, user) => (r.emailSent ? toast(`Invitație trimisă la ${user.email}`) : toast(notSent(r), 'error')),
    onError: err => toast(errorText(err), 'error'),
    onSettled: refresh,
  })

  const resetMut = useMutation({
    mutationFn: ({ user, delivery }: { user: User; delivery: AccountDelivery }) => api.users.resetPassword(user.id, delivery),
    onSuccess: (r, { user }) => {
      setResetting(null)
      if (r.tempPassword) setTemp({ email: user.email, tempPassword: r.tempPassword, created: false })
      else if (r.emailSent) toast(`Link de resetare trimis la ${user.email}`)
      else toast(notSent(r), 'error')
    },
    onError: err => toast(errorText(err), 'error'),
    onSettled: refresh,
  })

  const askTempPassword = (user: User, question: string) => {
    if (confirm(question)) resetMut.mutate({ user, delivery: 'temp_password' })
  }

  const users = data?.users ?? []

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Utilizatori</h1>
        <button
          onClick={() => { setTemp(null); setCreating(true) }}
          data-testid="create-user-btn"
          className="px-4 py-2 theme-secondary text-xs tracking-widest uppercase font-content
                     hover:bg-(--surface-3) hover:text-(--accent) transition-colors">
          + Adaugă
        </button>
      </div>

      {creating && (
        <CreateUserForm
          emailOn={emailOn}
          onClose={() => setCreating(false)}
          onCreated={user => {
            refresh()
            setCreating(false)
            if (user.tempPassword) setTemp({ email: user.email, tempPassword: user.tempPassword, created: true })
            else if (user.emailSent) toast(`Invitație trimisă la ${user.email}`)
            else toast(`Contul a fost creat. ${notSent(user)}`, 'error')
          }}
        />
      )}

      {temp && <TempPasswordCard temp={temp} onClose={() => setTemp(null)} />}

      {isLoading && <p className="text-(--muted) font-content text-sm">Se încarcă…</p>}

      <ul className="space-y-2" data-testid="users-list">
        {users.map(user => (
          <li key={user.id}
              data-testid={`user-row-${user.id}`}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 theme-card px-4 py-3">
            <span className="flex-1 min-w-48 text-sm font-content break-words">{user.email}</span>
            <span className="text-xs tracking-widest uppercase font-content text-(--muted) shrink-0">
              {user.role}
            </span>
            {user.invitePending
              ? <span className="text-xs font-content text-(--warning) shrink-0">invitație trimisă</span>
              : user.mustChangePassword && <span className="text-xs font-content text-(--warning) shrink-0">parolă temp</span>}
            {user.invitePending && (<>
              {emailOn && (
                <button onClick={() => inviteMut.mutate(user)} disabled={inviteMut.isPending}
                  data-testid={`invite-btn-${user.id}`} className={`${ROW_ACTION} hover:text-(--text)`}>
                  Retrimite invitația
                </button>
              )}
              <button
                onClick={() => askTempPassword(user, `Generezi o parolă temporară pentru ${user.email}? Invitația trimisă nu va mai funcționa.`)}
                disabled={resetMut.isPending}
                data-testid={`temp-password-btn-${user.id}`} className={`${ROW_ACTION} hover:text-(--warning)`}>
                Generează parolă temporară
              </button>
            </>)}
            {user.role === 'admin' && !user.invitePending && (
              <button
                onClick={() => { if (emailOn) setResetting(user); else askTempPassword(user, `Resetezi parola pentru ${user.email}?`) }}
                disabled={resetMut.isPending}
                data-testid={`reset-password-btn-${user.id}`}
                className={`${ROW_ACTION} hover:text-(--warning)`}>
                Resetează parola
              </button>
            )}
            <button
              onClick={() => { if (confirm(`Ștergi utilizatorul ${user.email}?`)) deleteMut.mutate(user.id) }}
              className={`${ROW_ACTION} hover:text-(--danger)`}>
              Șterge
            </button>
          </li>
        ))}
      </ul>

      {resetting && (
        <ResetDialog user={resetting} busy={resetMut.isPending} onClose={() => setResetting(null)}
          onConfirm={delivery => resetMut.mutate({ user: resetting, delivery })} />
      )}
    </div>
  )
}

function ResetDialog({ user, busy, onClose, onConfirm }: {
  user: User; busy: boolean; onClose: () => void; onConfirm: (delivery: AccountDelivery) => void
}) {
  const [delivery, setDelivery] = useState<AccountDelivery>('email')
  return (
    <Dialog testId="reset-dialog" title="Resetează parola" description={user.email} onRequestClose={onClose} closeDisabled={busy}>
      <form className="contents" onSubmit={e => { e.preventDefault(); onConfirm(delivery) }}>
        <DialogBody className="space-y-4">
          <Choice type="radio" name="delivery" checked={delivery === 'email'} onChange={() => setDelivery('email')}
            data-testid="reset-by-email" label="Trimite link de resetare"
            hint="Parola actuală rămâne valabilă până când utilizatorul alege alta." />
          <Choice type="radio" name="delivery" checked={delivery === 'temp_password'} onChange={() => setDelivery('temp_password')}
            data-testid="reset-by-temp-password" label="Generează parolă temporară"
            hint="Parola actuală este blocată imediat și utilizatorul este deconectat de peste tot. Îi transmiți tu parola nouă." />
        </DialogBody>
        <DialogFooter>
          <button type="button" onClick={onClose} disabled={busy} className={BUTTON_QUIET}>Anulează</button>
          <button type="submit" disabled={busy} data-testid="reset-confirm" className={BUTTON_PRIMARY}>
            {delivery === 'email' ? 'Trimite linkul' : 'Generează parola'}
          </button>
        </DialogFooter>
      </form>
    </Dialog>
  )
}

function TempPasswordCard({ temp, onClose }: { temp: TempPassword; onClose: () => void }) {
  const id = temp.created ? 'temp-password' : 'reset-password'
  return (
    <div className="theme-card p-4 mb-6 space-y-4" data-testid={`${id}-display`} role="status">
      <p className="text-sm font-content text-(--success)">
        {temp.created ? 'Utilizator creat: ' : 'Parola a fost resetată pentru '}<strong>{temp.email}</strong>.
      </p>
      <div className="space-y-1">
        <p className="text-xs font-content text-(--muted) uppercase tracking-widest">Parolă temporară</p>
        <p className="font-mono text-lg tracking-wider theme-card px-4 py-2 bg-(--surface) select-all" data-testid={`${id}-value`}>
          {temp.tempPassword}
        </p>
        <p className="text-xs font-content text-(--muted)">
          Transmite această parolă utilizatorului. Va fi obligat să o schimbe la următoarea conectare.
        </p>
      </div>
      <button onClick={onClose}
        className="px-4 py-2 theme-secondary text-xs tracking-widest uppercase font-content
                   hover:bg-(--surface-3) transition-colors">
        Gata
      </button>
    </div>
  )
}

function CreateUserForm({ emailOn, onClose, onCreated }: {
  emailOn: boolean; onClose: () => void; onCreated: (user: User & AccountDeliveryResult) => void
}) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<string>('admin')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isEmailAddress(email.trim())) { setError('Adresa de email nu este validă.'); return }
    setBusy(true); setError('')
    try {
      onCreated(await api.users.create(email.trim(), role, emailOn ? 'email' : 'temp_password'))
    } catch (err: any) {
      setError(err?.data?.error === 'a user with this email already exists' ? 'Există deja un utilizator cu această adresă.' : errorText(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="theme-card p-4 mb-6 space-y-3" data-testid="create-user-form">
      {error && <p role="alert" className="text-(--danger) text-sm font-content" data-testid="create-user-error">{error}</p>}
      <input
        value={email} onChange={e => setEmail(e.target.value)}
        placeholder="Email" aria-label="Email"
        type="email" autoComplete="off"
        data-testid="create-user-email"
        className="w-full bg-(--field) px-3 py-2 text-base font-content" />
      <select value={role} onChange={e => setRole(e.target.value)} aria-label="Rol"
        data-testid="create-user-role"
        className="bg-(--field) px-3 py-2 text-base font-content">
        {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
      </select>
      <p className="text-xs font-content text-(--muted)">
        {emailOn ? 'Primește pe email un link cu care își alege parola. Linkul este valabil 7 zile.' : 'Vei primi o parolă temporară, pe care i-o transmiți tu.'}
      </p>
      <div className="flex gap-3">
        <button type="submit" disabled={busy || !email}
          data-testid="create-user-submit"
          className="px-4 py-2 theme-secondary text-xs tracking-widest uppercase font-content
                     hover:bg-(--surface-3) transition-colors disabled:opacity-40">
          {busy ? (emailOn ? 'Se trimite…' : 'Se creează…') : (emailOn ? 'Trimite invitația' : 'Creează')}
        </button>
        <button type="button" onClick={onClose}
          className="px-4 py-2 text-xs tracking-widest uppercase font-content text-(--muted)">
          Anulează
        </button>
      </div>
    </form>
  )
}

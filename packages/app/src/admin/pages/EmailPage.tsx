import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isEmailAddress, type EmailErrorKind, type EmailKind, type EmailSettings, type EmailSettingsInput, type EmailTestResult } from '@betel/shared'
import { Switch } from '../../ui/Switch'
import { api } from '../api/client'
import { authErrorMessage } from '../auth-messages'
import { BUTTON_DANGER, BUTTON_PRIMARY, FIELD, FIELD_HINT, FieldLabel } from '../components/ui/form'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useUnsavedChanges } from '../context/UnsavedChangesContext'

const SETTINGS = ['admin-email-settings']
const LOG = ['admin-email-log']

const REASONS: Record<EmailErrorKind, string> = {
  invalid_key: 'Cheia API nu este validă sau a fost dezactivată.',
  ip_blocked: 'Furnizorul blochează adresa IP a serverului. Autorizeaz-o în contul Brevo.',
  sender_not_verified: 'Domeniul expeditorului nu este verificat la furnizor.',
  quota: 'Limita de emailuri a contului Brevo a fost atinsă.',
  rate_limited: 'Furnizorul nu răspunde momentan. Încearcă din nou.',
  unavailable: 'Furnizorul nu răspunde momentan. Încearcă din nou.',
  rejected: 'Furnizorul a refuzat mesajul.',
}

const KINDS: Record<EmailKind, string> = { test: 'Test', reset: 'Resetare parolă', invite: 'Invitație' }

const formatTime = (iso: string) => new Date(iso).toLocaleString('ro-RO', { dateStyle: 'short', timeStyle: 'short' })
const errorText = (err: unknown) => authErrorMessage(err, {
  400: 'Verifică datele introduse.',
  409: 'Setările s-au schimbat între timp. Reîncarcă pagina.',
})

/** Super-admin page for the email connector (FR-145, FR-146). */
export default function EmailPage() {
  const { data: settings, isError, refetch } = useQuery({ queryKey: SETTINGS, queryFn: api.email.settings })

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-2">Email</h1>
      <p className="mb-6 text-sm font-content text-(--muted) max-w-prose">
        Contul prin care aplicația trimite emailuri administratorilor.
      </p>
      {isError && (
        <p role="alert" className="text-sm font-content text-(--danger)">
          Setările nu au putut fi încărcate.{' '}
          <button type="button" onClick={() => refetch()} className="underline">Reîncearcă</button>
        </p>
      )}
      {!settings && !isError && <p className="text-(--muted) font-content text-sm">Se încarcă…</p>}
      {settings && !settings.encryptionReady && (
        <Notice testId="email-no-encryption">
          Lipsește cheia de criptare a serverului. Setează variabila <code>EMAIL_SETTINGS_KEY</code> și repornește
          aplicația; până atunci nu se poate salva nimic.
        </Notice>
      )}
      {settings?.encryptionReady && !settings.keyReadable && (
        <Notice testId="email-key-unreadable">Cheia salvată nu poate fi citită. Introdu-o din nou.</Notice>
      )}
      {settings && <Settings settings={settings} />}
      <RecentMessages />
    </div>
  )
}

function Notice({ testId, children }: { testId: string; children: ReactNode }) {
  return <p role="status" data-testid={testId} className="theme-card p-4 mb-6 text-sm font-content text-(--warning)">{children}</p>
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="theme-card p-5 mb-6">
      <h2 className="text-base font-bold mb-4">{title}</h2>
      {children}
    </section>
  )
}

const formOf = (s: EmailSettings) => ({ apiKey: '', fromName: s.fromName, fromEmail: s.fromEmail, replyTo: s.replyTo ?? '' })

function Settings({ settings }: { settings: EmailSettings }) {
  const qc = useQueryClient()
  const { toast } = useToast()
  const [form, setForm] = useState(() => formOf(settings))
  const [error, setError] = useState('')
  const saved = formOf(settings)
  const dirty = (Object.keys(form) as (keyof typeof form)[]).some(k => form[k].trim() !== saved[k])

  const unsaved = useUnsavedChanges(dirty, {
    onBlocked: () => {
      if (confirm('Ai modificări nesalvate. Dacă pleci, se pierd. Renunți la ele?')) unsaved.release()
      else unsaved.keepEditing()
    },
  })

  const update = useMutation({
    mutationFn: api.email.update,
    onSuccess: next => { qc.setQueryData(SETTINGS, next); setForm(formOf(next)); setError('') },
  })

  const save = (e: FormEvent) => {
    e.preventDefault()
    const [apiKey, fromName, fromEmail, replyTo] = [form.apiKey, form.fromName, form.fromEmail, form.replyTo].map(v => v.trim())
    if (!isEmailAddress(fromEmail)) { setError('Adresa expeditorului nu este validă.'); return }
    if (replyTo && !isEmailAddress(replyTo)) { setError('Adresa pentru răspunsuri nu este validă.'); return }
    const body: EmailSettingsInput = { fromName, fromEmail, replyTo: replyTo || null, ...(apiKey && { apiKey }) }
    const wasOn = settings.enabled
    update.mutate(body, {
      onSuccess: next => toast(wasOn && !next.enabled ? 'Setări salvate. Trimiterea este oprită până la un nou test reușit.' : 'Setări salvate'),
      onError: err => setError(errorText(err)),
    })
  }

  const removeKey = () => {
    if (!confirm('Ștergi cheia API? Aplicația nu va mai putea trimite emailuri.')) return
    update.mutate({ apiKey: null }, { onSuccess: () => toast('Cheie ștearsă'), onError: err => setError(errorText(err)) })
  }

  const field = (key: keyof typeof form) => ({
    id: `email-${key}`, 'data-testid': `email-${key}`, value: form[key], className: FIELD, disabled: !settings.encryptionReady,
    onChange: (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value })),
  })

  return (<>
    <form onSubmit={save} data-testid="email-form" noValidate>
      <Section title="Serviciu">
        <FieldLabel htmlFor="email-apiKey">Cheie API Brevo</FieldLabel>
        <input {...field('apiKey')} type="password" autoComplete="off" aria-describedby="email-apiKey-hint"
          placeholder={settings.apiKeyHint ? `•••• ${settings.apiKeyHint}` : ''} />
        <p id="email-apiKey-hint" className={FIELD_HINT}>
          {settings.apiKeyHint ? 'Cheia salvată nu mai poate fi afișată. Completează doar dacă vrei să o înlocuiești.' : 'Folosește o cheie creată doar pentru această aplicație.'}
        </p>
        {settings.apiKeyHint && settings.encryptionReady && (
          <button type="button" onClick={removeKey} disabled={update.isPending} data-testid="email-remove-key" className={`${BUTTON_DANGER} -ml-4 mt-1`}>
            Șterge cheia
          </button>
        )}
      </Section>

      <Section title="Expeditor">
        <div className="space-y-4">
          <div>
            <FieldLabel htmlFor="email-fromName">Nume</FieldLabel>
            <input {...field('fromName')} required maxLength={100} placeholder="ex. Betel Admin" />
          </div>
          <div>
            <FieldLabel htmlFor="email-fromEmail">Adresă</FieldLabel>
            <input {...field('fromEmail')} type="email" required autoComplete="off" />
          </div>
          <div>
            <FieldLabel htmlFor="email-replyTo" note="(opțional)">Adresă pentru răspunsuri</FieldLabel>
            <input {...field('replyTo')} type="email" autoComplete="off" />
          </div>
        </div>
        {error && <p role="alert" data-testid="email-error" className="mt-4 text-sm font-content text-(--danger)">{error}</p>}
        <button type="submit" data-testid="email-save" className={`${BUTTON_PRIMARY} mt-5`}
          disabled={!settings.encryptionReady || !dirty || update.isPending || !form.fromName.trim() || !form.fromEmail.trim()}>
          {update.isPending ? 'Se salvează…' : 'Salvează'}
        </button>
      </Section>
    </form>

    <Sending settings={settings} dirty={dirty} busy={update.isPending}
      onToggle={enabled => update.mutate({ enabled }, {
        onSuccess: () => toast(enabled ? 'Trimiterea este pornită' : 'Trimiterea este oprită'),
        onError: err => { toast(errorText(err), 'error'); qc.invalidateQueries({ queryKey: SETTINGS }) },
      })} />
  </>)
}

function Sending({ settings, dirty, busy, onToggle }: {
  settings: EmailSettings; dirty: boolean; busy: boolean; onToggle: (enabled: boolean) => void
}) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const [result, setResult] = useState<EmailTestResult | { ok: false; message: string } | null>(null)
  // A result says nothing about settings saved after it.
  useEffect(() => { setResult(null) }, [settings.apiKeyHint, settings.fromEmail, settings.fromName])

  const test = useMutation({
    mutationFn: api.email.test,
    onSuccess: setResult,
    onError: err => setResult({ ok: false, message: errorText(err) }),
    onSettled: () => { qc.invalidateQueries({ queryKey: SETTINGS }); qc.invalidateQueries({ queryKey: LOG }) },
  })

  const usable = settings.encryptionReady && settings.keyReadable
  const complete = usable && !!settings.apiKeyHint && !!settings.fromEmail && !!settings.fromName
  const canTurnOn = usable && !!settings.testedAt && !dirty

  return (
    <Section title="Test și pornire">
      <p className="text-sm font-content text-(--muted)" data-testid="email-tested">
        {settings.testedAt ? `Ultimul test reușit: ${formatTime(settings.testedAt)}.` : 'Setările actuale nu au fost testate încă.'}
        {' '}Mesajul de test ajunge la {user?.email}.
      </p>
      <button type="button" onClick={() => { setResult(null); test.mutate() }} disabled={!complete || dirty || busy || test.isPending}
        data-testid="email-test" className={`${BUTTON_PRIMARY} mt-4`}>
        {test.isPending ? 'Se trimite…' : 'Trimite email de test'}
      </button>
      {dirty && <p className={FIELD_HINT}>Salvează modificările înainte de test.</p>}
      <div role="status" data-testid="email-test-result" className="mt-3 text-sm font-content empty:hidden">
        {result?.ok === true && (<>
          <p className="text-(--success)">Mesajul a fost trimis. Verifică dacă a ajuns.</p>
          {!result.domainChecked && (
            <p className="mt-1 text-(--muted)">
              Cheia nu are acces la lista de domenii, deci aplicația nu a putut verifica domeniul expeditorului.
              Confirmă în contul Brevo că este autentificat.
            </p>
          )}
        </>)}
        {result?.ok === false && (<>
          <p className="text-(--danger)">{'kind' in result ? REASONS[result.kind] : result.message}</p>
          {'kind' in result && result.detail && <p className="mt-1 text-xs text-(--muted) break-words">{result.detail}</p>}
        </>)}
      </div>

      <div className="mt-6 flex items-center gap-3">
        <Switch checked={settings.enabled && usable} onCheckedChange={onToggle} aria-label="Trimite emailuri" data-testid="email-enabled"
          disabled={busy || test.isPending || (!settings.enabled && !canTurnOn)} />
        <span className="text-sm font-content" aria-hidden="true">Trimite emailuri</span>
      </div>
      {!settings.enabled && !settings.testedAt && <p className={FIELD_HINT}>Se poate porni după un test reușit.</p>}
    </Section>
  )
}

function RecentMessages() {
  const { data, isError } = useQuery({ queryKey: LOG, queryFn: api.email.log })
  return (
    <Section title="Mesaje recente">
      {isError && <p className="text-sm font-content text-(--danger)">Lista nu a putut fi încărcată.</p>}
      {data?.log.length === 0 && <p className="text-sm font-content text-(--muted)">Nu s-a trimis niciun mesaj.</p>}
      <ul className="space-y-3" data-testid="email-log">
        {data?.log.map(m => (
          <li key={m.id} className="font-content text-sm">
            <p className="break-words">{KINDS[m.kind] ?? m.kind} → {m.recipient}</p>
            <p className="text-xs text-(--muted)">
              {formatTime(m.createdAt)} ·{' '}
              {m.status === 'sent'
                ? <span className="text-(--success)">trimis</span>
                : <span className="text-(--danger)">eșuat: {m.errorKind ? REASONS[m.errorKind] : 'motiv necunoscut'}</span>}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  )
}

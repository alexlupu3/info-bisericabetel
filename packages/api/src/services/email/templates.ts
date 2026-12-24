// The texts of account emails, in Romanian (spec 16 §6.9). Pure functions.

export interface EmailContent { subject: string; html: string; text: string }

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
}

/** Every value is plain text; it is escaped here. */
function render(subject: string, paragraphs: string[], button?: { label: string; url: string }, after: string[] = []): EmailContent {
  const p = (html: string) => `<p style="margin:0 0 16px">${html}</p>`
  // The address is also shown as text, to be checked or copied: the service rewrites real links.
  // The empty spans keep mail apps from turning that text into another link.
  const shown = button && escapeHtml(button.url).replace('://', '://<span></span>').replace(/\./g, '.<span></span>')
  const html = `<!DOCTYPE html>
<html lang="ro"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#ffffff;color:#111113;font:16px/1.5 Arial,sans-serif"><div style="max-width:520px">
${paragraphs.map(t => p(escapeHtml(t))).join('\n')}
${button ? `${p(`<a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 20px;background:#111113;color:#ffffff;text-decoration:none">${escapeHtml(button.label)}</a>`)}
<p style="margin:0 0 16px;font-size:13px;color:#62626a;word-break:break-all">${shown}</p>` : ''}
${after.map(t => p(escapeHtml(t))).join('\n')}
</div></body></html>`
  const text = [...paragraphs, ...(button ? [`${button.label}: ${button.url}`] : []), ...after].join('\n\n')
  return { subject, html, text }
}

export const testEmail = (): EmailContent =>
  render('Test: emailurile funcționează', ['Acesta este un email de test trimis din Betel Info Hub.'])

export const resetEmail = ({ email, url }: { email: string; url: string }): EmailContent =>
  render(
    'Resetează parola pentru Betel Info Hub',
    [`Am primit o cerere de resetare a parolei pentru contul de administrator Betel Info Hub cu adresa ${email}. Alege o parolă nouă:`],
    { label: 'Resetează parola', url },
    ['Linkul este valabil o oră și poate fi folosit o singură dată.',
      'Dacă nu ai cerut tu resetarea, ignoră acest email; parola ta rămâne neschimbată.'],
  )

export const inviteEmail = ({ email, url }: { email: string; url: string }): EmailContent =>
  render(
    'Invitație: administrator Betel Info Hub',
    ['Ai primit o invitație de a deveni administrator al Betel Info Hub.',
      `Contul tău folosește adresa ${email}. Alege-ți parola pentru a-l activa:`],
    { label: 'Activează contul', url },
    ['Linkul este valabil 7 zile și poate fi folosit o singură dată.',
      'Dacă nu te așteptai la această invitație, ignoră acest email.'],
  )

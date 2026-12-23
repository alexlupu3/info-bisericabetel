import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

/** The shared look of admin dialog forms: labels, fields, hints, choices and footer buttons (spec 14). */

/** Text inputs, selects, date and time. The fill, bottom line and focus line come from index.css. */
export const FIELD = 'w-full px-3 py-2 text-base font-content'
/** A select that is only as wide as its options need, except on phones. */
export const FIELD_SELECT = `${FIELD} sm:w-auto sm:min-w-52`
export const FIELD_HINT = 'mt-1.5 text-xs font-content text-(--muted)'
/** A row of checkboxes or radios that wraps. */
export const CHOICES = 'flex flex-wrap gap-x-6'

const BUTTON = 'min-h-10 py-2 text-xs tracking-widest uppercase font-content transition-colors disabled:opacity-40'
export const BUTTON_PRIMARY = `${BUTTON} px-5 bg-(--text) text-(--bg) hover:bg-(--accent) hover:text-(--on-accent) disabled:pointer-events-none`
export const BUTTON_QUIET = `${BUTTON} px-4 text-(--muted) hover:text-(--text)`
export const BUTTON_DANGER = `${BUTTON} px-4 text-(--danger) hover:opacity-80`

const LABEL = 'block mb-1.5 text-sm font-content text-(--text)'

/** A field's name, with an optional quiet note such as "(opțional)". Without `htmlFor` it is plain text. */
export function FieldLabel({ htmlFor, note, children }: { htmlFor?: string; note?: string; children: ReactNode }) {
  const content = <>{children}{note && <span className="text-(--muted)"> {note}</span>}</>
  return htmlFor
    ? <label htmlFor={htmlFor} className={LABEL}>{content}</label>
    : <span className={LABEL}>{content}</span>
}

/** A group of choices under one name; an optional quiet note follows the name. */
export function ChoiceGroup({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="text-sm font-content text-(--text)">
        {label}{note && <span className="text-(--muted)"> {note}</span>}
      </legend>
      <div className={CHOICES}>{children}</div>
    </fieldset>
  )
}

/** A checkbox or radio with its name, and optionally a hint under it. The whole row is the target. */
export function Choice({ label, hint, hintId, type = 'checkbox', ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> & {
  label: ReactNode
  hint?: ReactNode
  hintId?: string
  type?: 'checkbox' | 'radio'
}) {
  const id = useId()
  const describedBy = hintId ?? `${id}-hint`
  return (
    <label className={`flex gap-2.5 min-h-10 sm:min-h-8 cursor-pointer font-content text-sm ${hint ? 'items-start' : 'items-center'}`}>
      {/* Named by the title alone: the hint is inside the label too, and would be read twice. */}
      <input {...input} type={type}
        aria-labelledby={hint ? `${id}-name` : undefined} aria-describedby={hint ? describedBy : undefined}
        className={`size-4 shrink-0 accent-(--accent) ${hint ? 'mt-0.5' : ''}`} />
      {hint ? (
        <span>
          <span id={`${id}-name`} className="block">{label}</span>
          <span id={describedBy} className="block mt-0.5 text-xs text-(--muted)">{hint}</span>
        </span>
      ) : <span>{label}</span>}
    </label>
  )
}

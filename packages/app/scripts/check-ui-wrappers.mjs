/**
 * Keeps hand-written popups from coming back (FR-136, ADR-035). Outside `src/ui/`, code may not
 * import `@ui-sdk/*` or write the roles our wrappers provide: use `Menu`, `Select`, `Switch` or
 * `Tooltip` from `src/ui/`, or add a wrapper there. Runs in `pnpm lint`.
 *
 * Only `.ts` and `.tsx` files are read; `index.css` may name the roles in selectors.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROLES = 'menu|menuitem|listbox|option|switch|tooltip|combobox'

/** Roles a file may still write. The check fails once an entry is no longer needed. */
const EXCEPTIONS = [
  // Remove when spec 11 ships: it moves the series list to the shared Menu.
  { file: 'src/admin/components/series/SeriesPicker.tsx', roles: ['listbox', 'option'] },
]

const IMPORT = /['"]@ui-sdk\/[^'"]*['"]/g
// role="menu", role={'menu'}, role={open ? 'menu' : undefined}, { role: 'menu' }
const ROLE = new RegExp(`\\brole\\s*(?:=\\s*(?:\\{[^}]*?)?|:\\s*)(['"\`])(${ROLES})\\1`, 'g')

const files = readdirSync(path.join(APP, 'src'), { recursive: true })
  .map(f => `src/${f.split(path.sep).join('/')}`)
  .filter(f => /\.tsx?$/.test(f) && !f.startsWith('src/ui/'))

const problems = []
const used = new Set()

for (const file of files) {
  const text = readFileSync(path.join(APP, file), 'utf8')
  const at = index => `${file}:${text.slice(0, index).split('\n').length}`
  for (const m of text.matchAll(IMPORT)) problems.push(`${at(m.index)} imports ${m[0]}`)
  for (const m of text.matchAll(ROLE)) {
    const role = m[2]
    if (EXCEPTIONS.some(e => e.file === file && e.roles.includes(role))) used.add(`${file} ${role}`)
    else problems.push(`${at(m.index)} writes role="${role}"`)
  }
}

for (const { file, roles } of EXCEPTIONS) {
  for (const role of roles) {
    if (!used.has(`${file} ${role}`)) {
      problems.push(`${file} no longer writes role="${role}": remove its exception from scripts/check-ui-wrappers.mjs`)
    }
  }
}

if (problems.length) {
  console.error(`Use the shared components in packages/app/src/ui/ (ADR-035):\n${problems.map(p => `  ${p}`).join('\n')}`)
  process.exit(1)
}

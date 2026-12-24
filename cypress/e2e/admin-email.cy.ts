/** Spec 16 — email connector page (FR-145, FR-146). */
import { stubAdmin, visitAdmin } from '../support/helpers/admin'

const EMPTY = {
  provider: 'brevo', fromName: '', fromEmail: '', replyTo: null, enabled: false, testedAt: null,
  apiKeyHint: null, encryptionReady: true, keyReadable: true,
}
const SAVED = { ...EMPTY, fromName: 'Betel Admin', fromEmail: 'noreply@example.com', apiKeyHint: '1a2b' }
const TESTED = { ...SAVED, testedAt: '2026-12-23T10:00:00.000Z' }
const byId = (id: string) => cy.get(`[data-testid="${id}"]`)

function open(settings: object, log: object[] = []) {
  const state = { settings }
  stubAdmin({ role: 'super-admin' })
  cy.intercept('GET', '/api/admin/email/settings', req => req.reply(state.settings))
  cy.intercept('GET', '/api/admin/email/log', { body: { log } }) // a bare `log` key is a Cypress option
  cy.intercept('PUT', '/api/admin/email/settings', req => {
    const { apiKey, ...rest } = req.body
    state.settings = { ...state.settings, ...rest, ...(apiKey && { apiKeyHint: apiKey.slice(-4) }) }
    req.reply(state.settings)
  }).as('save')
  visitAdmin('/admin/email')
  return state
}

describe('Email page', () => {
  it('saves the key and sender; the key is never shown again', () => {
    open(EMPTY)
    byId('email-test').should('be.disabled')
    byId('email-enabled').should('be.disabled')
    byId('email-apiKey').should('have.attr', 'type', 'password').type('xkeysib-secret-1a2b')
    byId('email-fromName').type('Betel Admin')
    byId('email-fromEmail').type('noreply@')
    byId('email-save').click()
    byId('email-error').should('contain', 'Adresa expeditorului nu este validă')
    byId('email-fromEmail').type('example.com')
    byId('email-save').click()
    cy.wait('@save').its('request.body').should('deep.equal', {
      apiKey: 'xkeysib-secret-1a2b', fromName: 'Betel Admin', fromEmail: 'noreply@example.com', replyTo: null,
    })
    byId('email-apiKey').should('have.value', '').and('have.attr', 'placeholder', '•••• 1a2b')
    byId('email-save').should('be.disabled')
  })

  it('explains a failed test; a successful one unlocks the switch', () => {
    const state = open(SAVED)
    cy.intercept('POST', '/api/admin/email/test', { ok: false, kind: 'ip_blocked', detail: '401 unauthorized' })
    byId('email-test').click()
    byId('email-test-result').should('contain', 'blochează adresa IP')
    byId('email-enabled').should('be.disabled')
    cy.intercept('POST', '/api/admin/email/test', req => { state.settings = TESTED; req.reply({ ok: true, domainChecked: false }) })
    byId('email-test').click()
    byId('email-test-result').should('contain', 'Mesajul a fost trimis').and('contain', 'nu a putut verifica domeniul')
    byId('email-enabled').should('not.be.disabled').click()
    cy.wait('@save').its('request.body').should('deep.equal', { enabled: true })
    byId('email-enabled').should('have.attr', 'aria-checked', 'true')
  })

  it('unsaved changes block the test and ask before leaving', () => {
    open(TESTED)
    byId('email-fromName').type(' 2')
    byId('email-test').should('be.disabled')
    const answers = [false, true]
    cy.on('window:confirm', () => answers.shift())
    cy.contains('nav a', 'Utilizatori').click()
    cy.location('pathname').should('eq', '/admin/email')
    byId('email-fromName').should('have.value', 'Betel Admin 2')
    cy.intercept('GET', '/api/admin/users', { users: [] })
    cy.contains('nav a', 'Utilizatori').click()
    cy.location('pathname').should('eq', '/admin/users')
  })

  it('turning email off keeps what is typed; an error goes away with the next edit', () => {
    open({ ...TESTED, enabled: true })
    byId('email-fromEmail').clear().type('noreply@')
    cy.contains('button', 'Salvează').click()
    cy.contains('Adresa expeditorului nu este validă.').should('be.visible')
    byId('email-fromEmail').type('example.org')
    cy.contains('Adresa expeditorului nu este validă.').should('not.exist')
    byId('email-enabled').click()
    cy.wait('@save').its('request.body').should('deep.equal', { enabled: false })
    byId('email-enabled').should('have.attr', 'aria-checked', 'false')
    byId('email-fromEmail').should('have.value', 'noreply@example.org')
  })

  it('says what is missing when a key cannot be stored or read', () => {
    open({ ...EMPTY, encryptionReady: false })
    byId('email-no-encryption').should('contain', 'EMAIL_SETTINGS_KEY')
    byId('email-apiKey').should('be.disabled')
    open({ ...TESTED, enabled: true, keyReadable: false })
    byId('email-key-unreadable').should('contain', 'Introdu-o din nou')
    byId('email-enabled').should('have.attr', 'aria-checked', 'false')
    byId('email-test').should('be.disabled')
  })

  it('lists recent messages with the reason of a failure', () => {
    open(TESTED, [
      { id: '1', kind: 'invite', recipient: 'nou@example.com', status: 'failed', errorKind: 'quota', createdAt: '2026-12-23T10:00:00Z' },
      { id: '2', kind: 'test', recipient: 'super@betel.ro', status: 'sent', errorKind: null, createdAt: '2026-12-23T09:00:00Z' },
    ])
    byId('email-log').find('li').should('have.length', 2).first()
      .should('contain', 'Invitație → nou@example.com').and('contain', 'Limita de emailuri')
  })

  it('a regular admin has no such page', () => {
    stubAdmin()
    visitAdmin('/admin/email')
    cy.location('pathname').should('eq', '/admin/content')
    cy.contains('nav a', 'Email').should('not.exist')
  })
})

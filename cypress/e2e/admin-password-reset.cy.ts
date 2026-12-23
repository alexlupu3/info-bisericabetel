/** Spec 16 — forgotten password and the page behind account links (FR-147, FR-148). */
import { ADMIN_TOKEN, adminUser } from '../support/helpers/admin'

const byId = (id: string) => cy.get(`[data-testid="${id}"]`)
const LINK = '/admin/set-password#token=abc_DEF-123'

function signedOut(passwordReset = true) {
  cy.intercept('POST', '/api/auth/refresh', { statusCode: 401, body: {} })
  cy.intercept('GET', '/api/auth/options', { passwordReset })
}

describe('Forgotten password', () => {
  it('is offered only while email is on', () => {
    signedOut(false)
    cy.visit('/admin/')
    byId('login-form').should('be.visible')
    byId('forgot-link').should('not.exist')
  })

  it('gives the same answer for any address, and the wait after too many requests', () => {
    signedOut()
    cy.intercept('POST', '/api/auth/forgot-password', { statusCode: 429, body: { error: 'x', retryAfterSeconds: 60 } })
    cy.visit('/admin/')
    byId('forgot-link').click()
    byId('forgot-email').type('cineva@example.com')
    byId('forgot-submit').click()
    byId('forgot-error').should('contain', 'peste 1 minut')
    cy.intercept('POST', '/api/auth/forgot-password', { statusCode: 202, body: { ok: true } }).as('forgot')
    byId('forgot-submit').click()
    cy.wait('@forgot').its('request.body').should('deep.equal', { email: 'cineva@example.com' })
    byId('forgot-done').should('contain', 'Dacă există un cont cu această adresă')
  })
})

describe('Set password page', () => {
  it('hides the token, checks the passwords and saves', () => {
    signedOut()
    cy.intercept('POST', '/api/auth/reset-password/check', { email: 'nou@example.com', purpose: 'invite' }).as('check')
    cy.intercept('POST', '/api/auth/reset-password', { statusCode: 204 }).as('save')
    cy.visit(LINK)
    cy.wait('@check').its('request.body').should('deep.equal', { token: 'abc_DEF-123' })
    cy.location('href').should('match', /\/admin\/set-password$/)
    byId('set-password-email').should('have.value', 'nou@example.com').and('have.attr', 'readonly')
    byId('set-password-new').type('parola-noua')
    byId('set-password-confirm').type('altceva-aici')
    byId('set-password-submit').click()
    byId('set-password-error').should('contain', 'nu coincid')
    byId('set-password-confirm').clear().type('parola-noua')
    byId('set-password-submit').click()
    cy.wait('@save').its('request.body').should('deep.equal', { token: 'abc_DEF-123', password: 'parola-noua' })
    byId('set-password-login').click()
    byId('login-form').should('be.visible')
  })

  it('an expired link says so before anything is typed', () => {
    signedOut()
    cy.intercept('POST', '/api/auth/reset-password/check', { statusCode: 400, body: { error: 'invalid_token' } })
    cy.visit(LINK)
    byId('set-password-invalid').should('contain', 'A expirat')
    byId('set-password-form').should('not.exist')
    byId('set-password-request').click()
    byId('forgot-form').should('be.visible')
  })

  it('a link used up meanwhile, and a server error', () => {
    signedOut()
    cy.intercept('POST', '/api/auth/reset-password/check', { statusCode: 503, body: {} })
    cy.visit(LINK)
    byId('set-password-error').should('be.visible')
    cy.intercept('POST', '/api/auth/reset-password/check', { email: 'a@example.com', purpose: 'reset' })
    cy.contains('button', 'Reîncearcă').click()
    cy.intercept('POST', '/api/auth/reset-password', { statusCode: 400, body: { error: 'invalid_token' } })
    byId('set-password-new').type('parola-noua')
    byId('set-password-confirm').type('parola-noua{enter}')
    byId('set-password-invalid').should('be.visible')
  })

  it('works while someone else is signed in, and signs them out', () => {
    signedOut()
    cy.intercept('GET', '/api/auth/me', adminUser())
    cy.intercept('POST', '/api/auth/reset-password/check', { email: 'altul@example.com', purpose: 'reset' })
    cy.intercept('POST', '/api/auth/reset-password', { statusCode: 204 })
    cy.visit(LINK, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', ADMIN_TOKEN) } })
    byId('set-password-new').type('parola-noua')
    byId('set-password-confirm').type('parola-noua{enter}')
    byId('set-password-done').should('be.visible')
    cy.window().then(win => expect(win.localStorage.getItem('betel-admin-token')).to.eq(null))
    byId('set-password-login').click()
    byId('login-form').should('be.visible')
  })

  it('from an expired link, a new one can be asked for while someone else is signed in', () => {
    signedOut()
    cy.intercept('GET', '/api/auth/me', adminUser())
    cy.intercept('POST', '/api/auth/reset-password/check', { statusCode: 400, body: { error: 'invalid_token' } })
    cy.visit(LINK, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', ADMIN_TOKEN) } })
    byId('set-password-request').click()
    byId('forgot-form').should('be.visible')
  })
})

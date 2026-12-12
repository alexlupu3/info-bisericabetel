/**
 * Admin sessions (ADR-030): short access token, refresh cookie, and no logout on
 * transient errors while restoring the session.
 */
import { ADMIN_TOKEN, adminUser, stubAdmin } from '../support/helpers/admin'

const FRESH_TOKEN = 'fresh-jwt-token'

function visitWithToken(token: string | null = ADMIN_TOKEN) {
  cy.visit('/admin/content', {
    onBeforeLoad(win) { if (token) win.localStorage.setItem('betel-admin-token', token) },
  })
}

describe('Admin — session refresh', () => {
  it('renews an expired access token and retries the request', () => {
    stubAdmin()
    cy.intercept('GET', '/api/auth/me', req => {
      req.reply(req.headers.authorization === `Bearer ${FRESH_TOKEN}`
        ? { body: adminUser() }
        : { statusCode: 401, body: { error: 'Unauthorized' } })
    }).as('me')
    cy.intercept('POST', '/api/auth/refresh', { token: FRESH_TOKEN, user: adminUser() }).as('refresh')

    visitWithToken()
    cy.wait('@refresh')
    cy.get('[data-testid="nav-logout"]').should('exist')
    cy.window().then(win => expect(win.localStorage.getItem('betel-admin-token')).to.eq(FRESH_TOKEN))
  })

  it('restores the session from the refresh cookie when no access token is stored', () => {
    stubAdmin()
    cy.intercept('POST', '/api/auth/refresh', { token: FRESH_TOKEN, user: adminUser() }).as('refresh')

    visitWithToken(null)
    cy.wait('@refresh')
    cy.wait('@me').its('request.headers.authorization').should('eq', `Bearer ${FRESH_TOKEN}`)
    cy.get('[data-testid="nav-logout"]').should('exist')
  })

  it('shows the login page when the session is refused', () => {
    cy.intercept('GET', '/api/auth/me', { statusCode: 401, body: { error: 'Unauthorized' } })
    cy.intercept('POST', '/api/auth/refresh', { statusCode: 401, body: { error: 'Session expired' } }).as('refresh')

    visitWithToken()
    cy.wait('@refresh')
    cy.get('[data-testid="login-form"]').should('be.visible')
    cy.window().then(win => expect(win.localStorage.getItem('betel-admin-token')).to.be.null)
  })

  it('renews the token for a request made mid-session', () => {
    stubAdmin()
    // /me still accepts the old token; the content list is the first call to find it expired.
    const seen: string[] = []
    cy.intercept('GET', '/api/admin/content', req => {
      const auth = String(req.headers.authorization)
      seen.push(auth)
      req.reply(auth === `Bearer ${FRESH_TOKEN}`
        ? { body: { items: [] } }
        : { statusCode: 401, body: { error: 'Unauthorized' } })
    })
    cy.intercept('POST', '/api/auth/refresh', { token: FRESH_TOKEN, user: adminUser() }).as('refresh')

    visitWithToken()
    cy.wait('@refresh')
    cy.wrap(seen).should('include', `Bearer ${ADMIN_TOKEN}`).and('include', `Bearer ${FRESH_TOKEN}`)
    cy.get('[data-testid="nav-logout"]').should('exist')
    cy.get('[data-testid="login-form"]').should('not.exist')
  })
})

describe('Admin — session check failures (regression)', () => {
  it('keeps the session when the server cannot be reached', () => {
    stubAdmin()
    cy.intercept('GET', '/api/auth/me', { forceNetworkError: true }).as('meDown')

    visitWithToken()
    cy.get('[data-testid="auth-offline"]').should('be.visible')
    cy.get('[data-testid="login-form"]').should('not.exist')
    cy.window().then(win => expect(win.localStorage.getItem('betel-admin-token')).to.eq(ADMIN_TOKEN))

    cy.intercept('GET', '/api/auth/me', adminUser()).as('me')
    cy.get('[data-testid="auth-retry"]').click()
    cy.wait('@me')
    cy.get('[data-testid="nav-logout"]').should('exist')
  })

  it('keeps the session on a server error', () => {
    cy.intercept('GET', '/api/auth/me', { statusCode: 502, body: { error: 'Bad Gateway' } })

    visitWithToken()
    cy.get('[data-testid="auth-offline"]').should('be.visible')
    cy.window().then(win => expect(win.localStorage.getItem('betel-admin-token')).to.eq(ADMIN_TOKEN))
  })
})

describe('Admin — change password with an expired access token (regression)', () => {
  it('refreshes and retries instead of failing with 401', () => {
    const mustChange = { ...adminUser(), mustChangePassword: true }
    cy.intercept('GET', '/api/auth/me', mustChange)
    cy.intercept('POST', '/api/auth/change-password', req => {
      req.reply(req.headers.authorization === `Bearer ${FRESH_TOKEN}`
        ? { body: { ok: true } }
        : { statusCode: 401, body: { error: 'Unauthorized' } })
    }).as('change')
    cy.intercept('POST', '/api/auth/refresh', { token: FRESH_TOKEN, user: mustChange }).as('refresh')

    visitWithToken()
    cy.get('[data-testid="change-password-form"]').should('be.visible')
    cy.get('input[placeholder="Parola actuală"]').type('old-password')
    cy.get('input[placeholder^="Parola nouă"]').type('new-password-123')
    cy.get('[data-testid="change-password-form"] button[type="submit"]').click()
    cy.wait('@refresh')
    cy.get('[data-testid="change-success"]').should('be.visible')
  })
})

describe('Admin — logout', () => {
  it('revokes the session on the server and shows the login page', () => {
    stubAdmin()
    cy.intercept('POST', '/api/auth/logout', { statusCode: 204 }).as('logout')

    visitWithToken()
    cy.wait('@me')
    cy.get('[data-testid="nav-logout"]').click()
    cy.wait('@logout')
    cy.get('[data-testid="login-form"]').should('be.visible')
    cy.window().then(win => expect(win.localStorage.getItem('betel-admin-token')).to.be.null)
  })

  it('stays signed in and says so when the server cannot end the session (regression)', () => {
    stubAdmin()
    cy.intercept('POST', '/api/auth/logout', { statusCode: 500, body: { error: 'Internal Server Error' } }).as('logout')

    visitWithToken()
    cy.wait('@me')
    cy.get('[data-testid="nav-logout"]').click()
    cy.wait('@logout')
    cy.get('[data-testid="toast"]').should('contain', 'Ieșirea nu a reușit')
    cy.get('[data-testid="login-form"]').should('not.exist')
    cy.get('[data-testid="nav-logout"]').should('exist')
    cy.window().then(win => expect(win.localStorage.getItem('betel-admin-token')).to.eq(ADMIN_TOKEN))

    cy.intercept('POST', '/api/auth/logout', { statusCode: 204 }).as('logoutOk')
    cy.get('[data-testid="nav-logout"]').click()
    cy.wait('@logoutOk')
    cy.get('[data-testid="login-form"]').should('be.visible')
  })
})

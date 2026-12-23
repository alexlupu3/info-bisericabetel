/**
 * Increment 5 — Super-admin user management
 */
const ADMIN_URL = '/admin/'

const mockSuperAdmin = { id: 'u1', email: 'superadmin@betel.ro', role: 'super-admin', mustChangePassword: false }
const mockToken = 'mock-jwt-token'
const mockSites = [{ slug: 'centru', name: 'Centru', accent: '#3b82f6' }]

function loginAsSuperAdmin() {
  cy.intercept('GET', '/api/auth/me', mockSuperAdmin).as('me')
  cy.intercept('GET', '/api/admin/content', { items: [] }).as('content')
  cy.intercept('GET', '/api/admin/groups', { groups: [] }).as('groups')
  cy.intercept('GET', '/api/sites', { sites: mockSites }).as('sites')
  cy.intercept('GET', '/api/admin/users', {
    users: [
      { id: 'u1', email: 'superadmin@betel.ro', role: 'super-admin', mustChangePassword: false },
      { id: 'u2', email: 'admin@betel.ro',      role: 'admin',       mustChangePassword: true  },
    ],
  }).as('users')
}

describe('Admin — users (super-admin only)', () => {
  beforeEach(() => {
    loginAsSuperAdmin()
    cy.visit(ADMIN_URL, {
      onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) },
    })
    cy.wait('@me')
  })

  it('shows Utilizatori nav link for super-admin', () => {
    cy.contains('Utilizatori').should('be.visible')
  })

  it('shows the users list', () => {
    cy.contains('Utilizatori').click()
    cy.wait('@users')
    cy.get('[data-testid="users-list"]').should('exist')
    cy.get('[data-testid="user-row-u2"]').should('exist')
    cy.get('[data-testid="user-row-u2"]').contains('parolă temp')
  })

  it('creates a new user and shows the temp password', () => {
    cy.intercept('POST', '/api/admin/users', {
      statusCode: 201,
      body: { id: 'u3', email: 'nou@betel.ro', role: 'admin', mustChangePassword: true, tempPassword: 'abc123xyz' },
    }).as('createUser')

    cy.contains('Utilizatori').click()
    cy.wait('@users')
    cy.get('[data-testid="create-user-btn"]').click()
    cy.get('[data-testid="create-user-form"]').should('be.visible')
    cy.get('[data-testid="create-user-email"]').type('nou@betel.ro')
    cy.get('[data-testid="create-user-role"]').select('admin')
    cy.get('[data-testid="create-user-submit"]').click()
    cy.wait('@createUser')
    cy.get('[data-testid="temp-password-display"]').should('be.visible')
    cy.get('[data-testid="temp-password-value"]').should('contain', 'abc123xyz')
  })

  it('resets password for admin user and shows temp password', () => {
    cy.intercept('POST', '/api/admin/users/u2/reset-password', {
      statusCode: 200,
      body: { tempPassword: 'reset123xy' },
    }).as('resetPassword')

    cy.contains('Utilizatori').click()
    cy.wait('@users')
    cy.get('[data-testid="reset-password-btn-u2"]').should('be.visible')
    cy.get('[data-testid="reset-password-btn-u2"]').click()
    cy.wait('@resetPassword')
    cy.get('[data-testid="reset-password-display"]').should('be.visible')
    cy.get('[data-testid="reset-password-value"]').should('contain', 'reset123xy')
  })

  it('does not show reset password button for super-admin users', () => {
    cy.contains('Utilizatori').click()
    cy.wait('@users')
    cy.get('[data-testid="user-row-u1"]').find('[data-testid^="reset-password-btn"]').should('not.exist')
  })

  it('hides Utilizatori nav link for regular admin', () => {
    const regularAdmin = { id: 'u2', email: 'admin@betel.ro', role: 'admin', mustChangePassword: false }
    cy.intercept('GET', '/api/auth/me', regularAdmin)
    cy.reload()
    cy.contains('Utilizatori').should('not.exist')
  })
})

describe('Admin — users with email on (FR-148)', () => {
  const pending = { id: 'u3', email: 'nou@betel.ro', role: 'admin', mustChangePassword: false, invitePending: true }
  const active = { id: 'u2', email: 'admin@betel.ro', role: 'admin', mustChangePassword: false, invitePending: false }
  const byId = (id: string) => cy.get(`[data-testid="${id}"]`)

  beforeEach(() => {
    loginAsSuperAdmin()
    cy.intercept('GET', '/api/auth/options', { passwordReset: true })
    cy.intercept('GET', '/api/admin/users', { users: [active, pending] })
    cy.visit('/admin/users', { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
    byId('user-row-u3').should('contain', 'invitație trimisă')
  })

  it('invites a new user without showing a password; a duplicate is explained', () => {
    cy.intercept('POST', '/api/admin/users', { statusCode: 409, body: { error: 'a user with this email already exists' } })
    byId('create-user-btn').click()
    byId('create-user-email').type('alt@betel.ro')
    byId('create-user-submit').should('have.text', 'Trimite invitația').click()
    byId('create-user-error').should('contain', 'Există deja')
    cy.intercept('POST', '/api/admin/users', { statusCode: 201, body: { ...pending, id: 'u4', email: 'alt@betel.ro', emailSent: true } }).as('create')
    byId('create-user-submit').click()
    cy.wait('@create').its('request.body').should('deep.equal', { email: 'alt@betel.ro', role: 'admin', delivery: 'email' })
    cy.contains('Invitație trimisă la alt@betel.ro')
    byId('temp-password-display').should('not.exist')
  })

  it('a failed invitation keeps the account and leaves both ways on', () => {
    cy.intercept('POST', '/api/admin/users/u3/invite', { emailSent: false, kind: 'quota' })
    byId('invite-btn-u3').click()
    cy.contains('Limita de emailuri')
    cy.intercept('POST', '/api/admin/users/u3/reset-password', { tempPassword: 'temp999' }).as('temp')
    byId('temp-password-btn-u3').click()
    cy.wait('@temp').its('request.body').should('deep.equal', { delivery: 'temp_password' })
    byId('reset-password-value').should('contain', 'temp999')
  })

  it('a reset offers a link or a temporary password', () => {
    cy.intercept('POST', '/api/admin/users/u2/reset-password', req => {
      req.reply(req.body.delivery === 'email' ? { emailSent: true } : { tempPassword: 'temp111' })
    }).as('reset')
    byId('reset-password-btn-u2').click()
    byId('reset-dialog').should('contain', 'blocată imediat')
    byId('reset-confirm').click()
    cy.wait('@reset').its('request.body').should('deep.equal', { delivery: 'email' })
    cy.contains('Link de resetare trimis')
    byId('reset-password-btn-u2').click()
    byId('reset-by-temp-password').check()
    byId('reset-confirm').click()
    byId('reset-password-value').should('contain', 'temp111')
  })
})

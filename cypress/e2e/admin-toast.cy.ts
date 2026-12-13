/**
 * Toast notifications
 */
const ADMIN_URL = '/admin/'
const mockUser = { id: 'u1', email: 'admin@betel.ro', role: 'admin', mustChangePassword: false }
const mockToken = 'mock-jwt-token'
const mockSites = [{ slug: 'centru', name: 'Centru', accent: '#3b82f6' }]

function setup() {
  cy.intercept('GET', '/api/auth/me', mockUser).as('me')
  cy.intercept('GET', '/api/admin/content', { items: [] })
  cy.intercept('GET', '/api/admin/groups', { groups: [] })
  cy.intercept('GET', '/api/sites', { sites: mockSites })
  cy.visit(ADMIN_URL, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
  cy.wait('@me')
}

describe('Toast notifications', () => {
  beforeEach(setup)

  it('shows a success toast after creating content', () => {
    const newItem = {
      id: 'c1', type: 'richtext', state: 'draft', sites: [],
      orderPosition: 0, groupId: null, expiresAt: null,
      data: { body: 'hello' }, createdAt: '', updatedAt: '',
    }
    cy.intercept('POST', '/api/admin/content', { statusCode: 201, body: newItem }).as('create')
    cy.intercept('GET', '/api/admin/content', { items: [newItem] })

    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('richtext')
    cy.get('[data-testid="create-body-input"]').type('hello')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@create')
    // The toast is shown once the dialog has closed (spec 09, FR-112)
    cy.get('[data-testid="content-dialog"]').should('not.exist')
    cy.get('[data-testid="toast"]').should('be.visible').and('contain', 'Element creat')
  })

  it('shows a success toast after publishing content', () => {
    const item = {
      id: 'c1', type: 'richtext', state: 'draft', sites: [],
      orderPosition: 0, groupId: null, expiresAt: null,
      data: { body: 'hello' }, createdAt: '', updatedAt: '',
    }
    cy.intercept('GET', '/api/admin/content', { items: [item] })
    cy.intercept('POST', '/api/admin/content/c1/publish', { statusCode: 200, body: { ...item, state: 'published' } }).as('publish')
    cy.reload()
    cy.wait('@me')

    cy.get('[data-testid="item-menu-trigger-c1"]').click()
    cy.get('[data-testid="item-menu-publish-c1"]').click()
    cy.wait('@publish')
    cy.get('[data-testid="toast"]').should('be.visible').and('contain', 'Publicat')
  })

  it('shows a success toast after deleting content', () => {
    const item = {
      id: 'c1', type: 'richtext', state: 'draft', sites: [],
      orderPosition: 0, groupId: null, expiresAt: null,
      data: { body: 'hello' }, createdAt: '', updatedAt: '',
    }
    cy.intercept('GET', '/api/admin/content', { items: [item] })
    cy.intercept('DELETE', '/api/admin/content/c1', { statusCode: 204 }).as('delete')
    cy.reload()
    cy.wait('@me')

    cy.on('window:confirm', () => true)
    cy.get('[data-testid="item-menu-trigger-c1"]').click()
    cy.get('[data-testid="item-menu-delete-c1"]').click()
    cy.wait('@delete')
    cy.get('[data-testid="toast"]').should('be.visible').and('contain', 'șters')
  })

  it('a success toast leaves on its own', () => {
    const item = {
      id: 'c1', type: 'richtext', state: 'draft', sites: [],
      orderPosition: 0, groupId: null, expiresAt: null,
      data: { body: 'hello' }, createdAt: '', updatedAt: '',
    }
    cy.intercept('GET', '/api/admin/content', { items: [item] })
    cy.intercept('POST', '/api/admin/content/c1/publish', { statusCode: 200, body: { ...item, state: 'published' } }).as('publish')
    cy.reload()
    cy.wait('@me')
    cy.get('[data-testid="publish-toggle-c1"]').click()
    cy.wait('@publish')
    cy.get('[data-testid="toast"]').should('have.attr', 'role', 'status')
    cy.get('[data-testid="toast-close"]').should('not.exist')
    cy.get('[data-testid="toast"]', { timeout: 6000 }).should('not.exist')
  })

  // Regression (FR-132): error toasts used to vanish after 3 s like success toasts.
  it('an error toast stays until it is closed', () => {
    cy.visit('/admin/content?edit=missing', { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
    cy.get('[data-testid="toast"]').should('have.attr', 'role', 'alert').and('contain', 'Elementul nu mai există')
    cy.wait(3500)
    cy.get('[data-testid="toast"]').should('be.visible')
    cy.get('[data-testid="toast-close"]').should('have.attr', 'aria-label', 'Închide mesajul').click()
    cy.get('[data-testid="toast"]').should('not.exist')
  })
})

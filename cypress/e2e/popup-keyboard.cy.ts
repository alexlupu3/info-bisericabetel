/// <reference types="cypress" />
import { pressKey } from '../support/keyboard'

// FR-133: menus and the site switcher work from the keyboard and give focus back.

const SITES = [
  { slug: 'nord', name: 'Nord', accent: '#17d3c3' },
  { slug: 'sud', name: 'Sud', accent: '#ffd000' },
]
const byId = (id: string) => cy.get(`[data-testid="${id}"]`)

// A list ignores keys for roughly the first 20 ms after it opens and has no attribute that says when
// it is ready. People are slower than that; a scripted key press is not.
const waitForList = () => cy.wait(100)

describe('Site switcher by keyboard', () => {
  beforeEach(() => {
    cy.intercept('GET', '/api/sites', { sites: SITES })
    cy.intercept('GET', '/api/content*', { site: null, items: [] })
    cy.intercept('GET', '/api/languages', { languages: [] })
    cy.intercept('GET', '/api/translations*', { locale: 'ro', translations: {} })
    cy.visit('/')
    byId('site-switcher-trigger').should('have.attr', 'role', 'combobox').focus()
  })

  it('opens on the current site, moves with the arrows and chooses with Enter', () => {
    pressKey('Enter')
    byId('site-tab-all').should('have.focus').and('have.attr', 'aria-selected', 'true')
    waitForList()
    pressKey('ArrowDown')
    byId('site-tab-nord').should('have.focus')
    pressKey('End')
    byId('site-tab-sud').should('have.focus')
    pressKey('Enter')
    cy.location('pathname').should('eq', '/sud')
    byId('site-switcher-trigger').should('have.focus').and('contain', 'Sud')
  })

  it('closes on Escape without choosing and returns focus', () => {
    pressKey('Enter')
    byId('site-tab-all').should('have.focus')
    waitForList()
    pressKey('ArrowDown')
    byId('site-tab-nord').should('have.focus')
    pressKey('Escape')
    byId('site-switcher-trigger').should('have.focus')
    byId('site-tab-nord').should('not.be.visible')
    cy.location('pathname').should('eq', '/')
  })
})

describe('Content page menus by keyboard', () => {
  const item = {
    id: 'a', type: 'card', state: 'draft', sites: [], exclusiveSite: null, orderPosition: 0,
    groupId: null, groupTitle: null, pinnedInGroup: false, expiresAt: null, createdAt: '', updatedAt: '',
    data: { title: 'Concert' },
  }

  beforeEach(() => {
    cy.intercept('GET', '/api/auth/me', { id: 'u1', email: 'a@example.com', role: 'admin', mustChangePassword: false })
    cy.intercept('GET', '/api/admin/content', { items: [item] })
    cy.intercept('GET', '/api/admin/groups', { groups: [{ id: 'g', title: 'Tabere', sites: [], orderPosition: 1, sectionPreview: false }] })
    cy.intercept('GET', '/api/sites', { sites: SITES })
    cy.visit('/admin/', { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', 'token') } })
  })

  it('names each menu button for its row', () => {
    byId('item-menu-trigger-a').should('have.attr', 'aria-label', 'Opțiuni: Concert').and('have.attr', 'aria-haspopup', 'menu')
    byId('group-menu-trigger-g').should('have.attr', 'aria-label', 'Opțiuni grup: Tabere')
  })

  it('moves with the arrows and closes on Escape', () => {
    byId('item-menu-trigger-a').focus()
    pressKey('Enter')
    byId('item-menu-publish-a').should('have.focus').and('have.attr', 'role', 'menuitem')
    pressKey('ArrowUp')
    byId('item-menu-delete-a').should('have.focus')
    pressKey('Escape')
    byId('item-menu-trigger-a').should('have.focus')
    cy.get('[role="menu"]').should('not.exist')
  })

  it('returns focus to the row menu button after the edit dialog closes', () => {
    byId('item-menu-trigger-a').focus()
    pressKey('Enter')
    byId('item-menu-publish-a').should('have.focus')
    pressKey('ArrowDown')
    byId('item-menu-edit-a').should('have.focus')
    pressKey('Enter')
    cy.get('dialog[open]').should('be.visible').find('[data-testid="create-title-input"]').should('have.focus')
    pressKey('Escape')
    cy.get('dialog[open]').should('not.exist')
    byId('item-menu-trigger-a').should('have.focus')
  })

  it('returns focus to the group menu button after the group dialog closes', () => {
    byId('group-menu-trigger-g').click()
    byId('group-menu-edit-g').click()
    cy.get('dialog[open]').should('be.visible')
    pressKey('Escape')
    cy.get('dialog[open]').should('not.exist')
    byId('group-menu-trigger-g').should('have.focus')
  })

  it('Escape handled by a ui-sdk control inside a dialog leaves the dialog open; the next one closes it', () => {
    byId('item-menu-trigger-a').click()
    byId('item-menu-edit-a').click()
    // No dialog holds a ui-sdk popup yet, so a field stands in for one.
    byId('create-title-input').should('have.focus').then($input => {
      $input.attr('data-slot', 'select-content')
      $input[0].addEventListener('keydown', e => e.preventDefault(), { once: true })
    })
    pressKey('Escape')
    cy.wait(200)
    cy.get('dialog[open]').should('exist')
    pressKey('Escape')
    cy.get('dialog[open]').should('not.exist')
  })

  it('Escape in the Markdown editor closes the dialog', () => {
    byId('item-menu-trigger-a').click()
    byId('item-menu-edit-a').click()
    cy.get('dialog[open] .markdown-editor-content').first().click().should('have.focus')
    pressKey('Escape')
    cy.get('dialog[open]').should('not.exist')
  })
})

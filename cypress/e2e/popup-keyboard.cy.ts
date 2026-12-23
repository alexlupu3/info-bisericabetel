/// <reference types="cypress" />
import { pressKey } from '../support/keyboard'

// FR-133, FR-135: menus and the site switcher work from the keyboard and give focus back.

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

  it('Escape in the Markdown editor closes the dialog', () => {
    byId('item-menu-trigger-a').click()
    byId('item-menu-edit-a').click()
    cy.get('dialog[open] .markdown-editor-content').first().click().should('have.focus')
    pressKey('Escape')
    cy.get('dialog[open]').should('not.exist')
  })
})

describe('Menus inside a dialog by keyboard', () => {
  const series = (id: string, name: string, state = 'published') => ({
    id, slug: id, name, description: '', coverImage: null, link: null, ctaText: null, state,
    firstPublishedAt: null, createdAt: '', updatedAt: '', itemCount: 0, upcomingCount: 0, assignmentCount: 0,
  })
  const item = {
    id: 'a', type: 'card', state: 'draft', sites: [], exclusiveSite: null, orderPosition: 0,
    groupId: null, groupTitle: null, pinnedInGroup: false, expiresAt: null, createdAt: '', updatedAt: '',
    data: { title: 'Concert', description: 'Despre seara de colinde' }, seriesIds: [],
  }
  const openForm = (list: unknown[]) => {
    cy.intercept('GET', '/api/auth/me', { id: 'u1', email: 'a@example.com', role: 'admin', mustChangePassword: false })
    cy.intercept('GET', '/api/admin/content', { items: [item] })
    cy.intercept('GET', '/api/admin/groups', { groups: [] })
    cy.intercept('GET', '/api/admin/series', { series: list }).as('series')
    cy.intercept('GET', '/api/sites', { sites: SITES })
    cy.visit('/admin/', { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', 'token') } })
    byId('content-name-a').click()
    cy.wait('@series')
    byId('create-title-input').should('have.focus')
  }
  // Leaves no unsaved form behind: the browser's leave-page prompt would hang the next test.
  const discard = () => {
    pressKey('Escape')
    byId('discard-confirm-discard').click()
    cy.get('dialog[open]').should('not.exist')
  }

  it('series: Escape closes only the list; the next one closes the dialog', () => {
    openForm([series('girls', 'Girls Gathering'), series('yp', 'Young Professionals', 'draft')])
    byId('series-add-btn').should('have.attr', 'aria-haspopup', 'menu').focus()
    pressKey('ArrowDown')
    byId('series-option-girls').should('have.focus').and('have.attr', 'role', 'menuitem')
    waitForList()
    pressKey('End')
    byId('series-option-yp').should('have.focus').and('have.text', 'Young Professionals (ciornă)')
    pressKey('Escape')
    byId('series-options').should('not.exist')
    byId('series-add-btn').should('have.focus')
    cy.get('dialog[open]').should('exist')
    cy.get('[data-testid^="series-chip-"]').should('not.exist')
    pressKey('Escape')
    cy.get('dialog[open]').should('not.exist')
  })

  it('series: focus follows adding and removing', () => {
    openForm([series('girls', 'Girls Gathering'), series('familii', 'Familii'), series('yp', 'Young Professionals')])
    byId('series-add-btn').focus()
    pressKey('Enter')
    byId('series-option-girls').should('have.focus')
    waitForList()
    pressKey('Enter')
    byId('series-chip-girls').should('exist')
    byId('series-options').should('not.exist')
    byId('series-add-btn').should('have.focus')

    // The second series is the last one allowed: the add button goes away.
    pressKey('Space')
    byId('series-option-familii').should('have.focus')
    waitForList()
    pressKey('ArrowDown')
    byId('series-option-yp').should('have.focus')
    pressKey('Enter')
    byId('series-add-btn').should('not.exist')
    cy.get('[role="menu"]').should('not.exist')
    byId('series-chip-remove-yp').should('have.focus')

    pressKey('Enter')
    byId('series-chip-yp').should('not.exist')
    byId('series-add-btn').should('have.focus')
    discard()
  })

  it('series: an empty list says so in an item that takes focus', () => {
    openForm([])
    byId('series-add-btn').focus()
    pressKey('Enter')
    cy.focused().should('have.text', 'Nicio serie creată încă.').and('have.attr', 'aria-disabled', 'true')
    waitForList()
    pressKey('Escape')
    byId('series-add-btn').should('have.focus')
  })

  it('heading: marks the current style, returns to the text with the selection kept; Escape returns to the button', () => {
    openForm([])
    const text = () => cy.get('dialog[open] .markdown-editor-content')
    const selected = () => cy.window().then(win => win.getSelection()!.toString())
    // The sticky toolbar can cover the field's middle, where Cypress would click.
    text().focus().type('{selectall}', { force: true })
    selected().should('eq', 'Despre seara de colinde')

    byId('markdown-heading-menu').focus()
    pressKey('Enter')
    byId('markdown-heading-option-0').should('have.focus').and('have.attr', 'aria-checked', 'true')
    cy.get('[role="menuitemradio"][aria-checked="true"]').should('have.length', 1)
    waitForList()
    pressKey('Escape')
    cy.get('[role="menu"]').should('not.exist')
    byId('markdown-heading-menu').should('have.focus')
    cy.get('dialog[open]').should('exist')

    pressKey('Enter')
    byId('markdown-heading-option-0').should('have.focus')
    waitForList()
    pressKey('ArrowDown')
    pressKey('ArrowDown')
    byId('markdown-heading-option-2').should('have.focus')
    pressKey('Enter')
    cy.get('[role="menu"]').should('not.exist')
    text().should('have.focus').find('h2').should('have.text', 'Despre seara de colinde')
    selected().should('eq', 'Despre seara de colinde')
    byId('markdown-heading-menu').should('have.text', 'Titlu 2')

    // Choosing the style it already has changes nothing and still goes back to the text.
    byId('markdown-heading-menu').click()
    byId('markdown-heading-option-2').should('have.attr', 'aria-checked', 'true').click()
    cy.get('[role="menu"]').should('not.exist')
    text().should('have.focus').find('h2').should('exist')
    discard()
  })

  it('heading: "Text normal" applies to a selection of a heading and a paragraph', () => {
    openForm([])
    const text = () => cy.get('dialog[open] .markdown-editor-content')
    text().focus().type('{selectall}', { force: true })
    byId('markdown-heading-menu').click()
    byId('markdown-heading-option-2').click()
    text().type('{moveToEnd}{enter}Corp', { force: true })
    text().find('h2').should('have.length', 1)
    text().type('{selectall}', { force: true })
    byId('markdown-heading-menu').click()
    cy.get('[role="menuitemradio"][aria-checked="true"]').should('not.exist')
    byId('markdown-heading-option-0').click()
    text().find('h2').should('not.exist')
    text().should('contain', 'Despre seara de colinde').and('contain', 'Corp')
    discard()
  })
})

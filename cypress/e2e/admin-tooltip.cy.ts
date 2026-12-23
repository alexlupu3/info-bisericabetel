/// <reference types="cypress" />
import { pressKey } from '../support/keyboard'

// FR-136: icon-only admin buttons show their name on hover and keyboard focus; Escape hides the
// tooltip and nothing else.

const SITES = [
  { slug: 'nord', name: 'Nord', accent: '#17d3c3' },
  { slug: 'sud', name: 'Sud', accent: '#ffd000' },
]
const base = {
  state: 'draft', sites: [] as string[], exclusiveSite: null as string | null, orderPosition: 0, groupId: null,
  groupTitle: null, pinnedInGroup: false, expiresAt: null, createdAt: '', updatedAt: '',
}
const ITEMS = [
  { ...base, id: 'a', type: 'richtext', sites: ['nord', 'sud'], data: { title: 'Program', body: 'Text' } },
  { ...base, id: 'b', type: 'poster', exclusiveSite: 'sud', orderPosition: 1, data: { name: 'Afiș' } },
]
const byId = (id: string) => cy.get(`[data-testid="${id}"]`)
/** The tooltip that is open now, if any. */
const openTooltip = () => cy.get('[role="tooltip"]:popover-open')

/** A real mouse move: the pointer rests on the element. */
function hover(selector: string) {
  cy.get(selector).scrollIntoView().then($el => {
    const rect = $el[0].getBoundingClientRect()
    const frame = window.top!.document.querySelector<HTMLIFrameElement>('iframe.aut-iframe')!
    const outer = frame.getBoundingClientRect()
    const scale = outer.width / frame.offsetWidth
    const move = (dx: number) => Cypress.automation('remote:debugger:protocol', {
      command: 'Input.dispatchMouseEvent',
      params: {
        type: 'mouseMoved',
        x: outer.left + (rect.left + rect.width / 2 + dx) * scale,
        y: outer.top + (rect.top + rect.height / 2) * scale,
      },
    })
    return move(-1).then(() => move(0))
  })
}

beforeEach(() => {
  cy.viewport(1280, 800)
  cy.intercept('GET', '/api/auth/me', { id: 'u1', email: 'a@example.com', role: 'admin', mustChangePassword: false })
  cy.intercept('GET', '/api/admin/content', { items: ITEMS })
  cy.intercept('GET', '/api/admin/groups', { groups: [{ id: 'g', title: 'Tabere', sites: ['nord'], orderPosition: 2, sectionPreview: false }] })
  cy.intercept('GET', '/api/sites', { sites: SITES })
  cy.visit('/admin/', { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', 'token') } })
  byId('content-row-a').should('be.visible')
})

describe('Admin tooltips', () => {
  it('shows the name on keyboard focus; Escape hides it and focus stays', () => {
    byId('group-sort-chronological-g').focus()
    pressKey('Tab')
    byId('group-add-content-g').should('have.focus')
    openTooltip().should('have.length', 1).and('have.text', 'Adaugă conținut în grup')
    pressKey('Escape')
    openTooltip().should('not.exist')
    byId('group-add-content-g').should('have.focus')
  })

  it('a tooltip that repeats the name is not also a description', () => {
    byId('group-add-content-g')
      .should('have.attr', 'aria-label', 'Adaugă conținut în grup')
      .and('not.have.attr', 'aria-describedby')
    byId('group-add-content-g').should('not.have.attr', 'title')
    byId('publish-toggle-a').invoke('attr', 'aria-describedby').then(id => {
      cy.get(`[id="${id}"]`).should('have.text', 'Nepublicat — apasă pentru a publica')
    })
  })

  it('inside a dialog, Escape hides a focused button\'s tooltip first and closes the dialog next', () => {
    byId('content-name-a').click()
    cy.get('dialog[open]').should('be.visible')
    cy.get('[aria-label="Îngroșat (Ctrl+B)"]').focus()
    pressKey('Tab')
    cy.get('[aria-label="Cursiv (Ctrl+I)"]').should('have.focus')
    openTooltip().should('have.text', 'Cursiv (Ctrl+I)')
    pressKey('Escape')
    openTooltip().should('not.exist')
    cy.get('dialog[open]').should('be.visible')
    cy.get('[aria-label="Cursiv (Ctrl+I)"]').should('have.focus')
    pressKey('Escape')
    cy.get('dialog[open]').should('not.exist')
  })

  it('inside a dialog, Escape hides a hovered tooltip while the focus is in the editor', () => {
    byId('content-name-a').click()
    cy.get('dialog[open] .markdown-editor-content').first().click().should('have.focus')
    hover('[aria-label="Citat"]')
    openTooltip().should('have.text', 'Citat')
    pressKey('Escape')
    openTooltip().should('not.exist')
    cy.get('dialog[open]').should('be.visible')
    pressKey('Escape')
    cy.get('dialog[open]').should('not.exist')
  })

  it('a toolbar button with a tooltip still keeps the editor selection', () => {
    byId('content-name-a').click()
    cy.get('dialog[open] .markdown-editor-content').first().click().type('{selectall}')
    cy.get('[aria-label="Îngroșat (Ctrl+B)"]').click().should('have.attr', 'aria-pressed', 'true')
    cy.get('dialog[open] .markdown-editor-content').first().should('have.focus').find('strong').should('exist')
    // Leave nothing unsaved: after real key presses the browser would hold the page open to ask.
    cy.get('dialog[open] [aria-label="Închide"]').click()
    byId('discard-confirm-discard').click()
    cy.get('dialog[open]').should('not.exist')
  })
})

describe('Content rows say their type and sites as text', () => {
  // What a screen reader gets: text that is rendered and not aria-hidden.
  const spokenText = (id: string) => byId(id).then($row => {
    const clone = $row[0].cloneNode(true) as HTMLElement
    clone.querySelectorAll('[aria-hidden="true"], [role="tooltip"]').forEach(el => el.remove())
    return clone.textContent
  })

  for (const [name, width] of [['phone', 375], ['desktop', 1280]] as const) {
    it(`at ${name} width`, () => {
      cy.viewport(width, 800)
      byId('content-row-a').contains('.sr-only', 'Text').should('not.have.css', 'display', 'none')
      spokenText('content-row-a').should('contain', 'Text').and('contain', 'Locații: Nord, Sud')
      spokenText('content-row-b').should('contain', 'Poster').and('contain', 'Exclusiv Sud')
      spokenText('group-block-g').should('contain', 'Locație: Nord')
      // Site names are visible now: they are said once, not again in a hidden copy.
      spokenText('content-row-a').then(text => expect(text!.split('Nord')).to.have.length(2))
    })
  }
})

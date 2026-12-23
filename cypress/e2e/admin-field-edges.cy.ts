/// <reference types="cypress" />
/**
 * Admin form fields show their place at rest with a bottom line of at least 3:1 against the surface
 * around them and against their own fill, in both themes; focus replaces it with a 2 px accent line
 * (spec 14, FR-138).
 */
import { contrastRatio } from '../../packages/shared/src/accent'
import { contentItem, stubAdmin, visitAdmin } from '../support/helpers/admin'

const hex = (rgb: string) => '#' + rgb.match(/\d+(\.\d+)?/g)!.slice(0, 3)
  .map(c => Math.round(Number(c)).toString(16).padStart(2, '0')).join('')

function backgroundOf(el: Element | null): string {
  for (let node = el; node; node = node.parentElement) {
    const bg = getComputedStyle(node).backgroundColor
    if (bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return hex(bg)
  }
  return '#ffffff'
}

function checkEdge(selector: string) {
  cy.get(selector).first().should($el => {
    const el = $el[0]
    const shadow = getComputedStyle(el).boxShadow
    expect(shadow, `${selector} line`).to.match(/0px -1px 0px 0px inset$/)
    const line = hex(shadow)
    expect(contrastRatio(line, backgroundOf(el.parentElement)), `${selector} against its surface`).to.be.at.least(3)
    expect(contrastRatio(line, backgroundOf(el)), `${selector} against its fill`).to.be.at.least(3)
  })
}

for (const theme of ['light', 'dark'] as const) {
  describe(`Admin field edges, ${theme}`, () => {
    it('content form: text, date, select and the Markdown editor', () => {
      stubAdmin({ items: [contentItem('a', 'Card')] })
      visitAdmin('/admin/content?new=1', { theme })
      cy.get('dialog[open]').should('be.visible')
      cy.get('html').should('have.attr', 'data-theme', theme)
      cy.get('[data-testid="create-title-input"]').focus()
      for (const s of ['create-type-select', 'create-link-input', 'create-date-input']) checkEdge(`[data-testid="${s}"]`)
      checkEdge('dialog[open] .markdown-editor')
      cy.get('[data-testid="create-title-input"]').should($el => {
        expect(getComputedStyle($el[0]).boxShadow).to.match(/0px -2px 0px 0px inset$/)
      })
      // Checkboxes keep their native look.
      cy.get('[data-testid="exclusive-toggle"]').should('have.css', 'box-shadow', 'none')
    })

    it('login, on the page background', () => {
      cy.visit('/admin/', { onBeforeLoad(win) { win.localStorage.setItem('theme', theme) } })
      cy.get('html').should('have.attr', 'data-theme', theme)
      checkEdge('[data-testid="login-form"] input[type="password"]')
    })

    it('a series address reads as one field', () => {
      stubAdmin()
      visitAdmin('/admin/series', { theme })
      cy.get('[data-testid="create-series-btn"]').click()
      cy.get('dialog[open]').should('be.visible')
      cy.get('[data-testid="series-name-input"]').type('Fete')
      cy.get('[data-testid="series-slug-edit"]').click()
      cy.get('[data-testid="series-slug-input"]').should('be.focused').should($el => {
        expect(getComputedStyle($el[0]).boxShadow).to.eq('none')
        expect(getComputedStyle($el[0].parentElement!).boxShadow).to.match(/0px -2px 0px 0px inset$/)
      })
      cy.get('[data-testid="series-name-input"]').focus()
      checkEdge('dialog[open] .field-frame')
    })
  })
}

describe('Public fields', () => {
  it('keep their plain fill', () => {
    cy.intercept('GET', '/api/sites', { sites: [] })
    cy.intercept('GET', '/api/content*', { site: null, items: [] })
    cy.intercept('GET', '/api/translations*', { locale: 'ro', translations: {} })
    cy.intercept('GET', '/api/languages', { languages: [
      { code: 'ro', name: 'Română', isDefault: true, enabled: true }, { code: 'en', name: 'English', isDefault: false, enabled: true },
      { code: 'hu', name: 'Magyar', isDefault: false, enabled: true },
    ] })
    cy.visit('/')
    cy.get('select[data-testid="language-switcher"]').should('have.css', 'box-shadow', 'none')
  })
})

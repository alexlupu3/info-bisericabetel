/**
 * Popup motion (FR-137): menus and lists open and close with a short transition, and with none
 * under prefers-reduced-motion.
 */
import { stubPublicBasics } from '../support/helpers/public'

const trigger = () => cy.get('[data-testid="site-switcher-trigger"]')

/** Emulates prefers-reduced-motion through the browser's debugging protocol. */
const reducedMotion = (value: 'reduce' | '') => cy.wrap(null, { log: false }).then(() =>
  Cypress.automation('remote:debugger:protocol', {
    command: 'Emulation.setEmulatedMedia',
    params: { features: [{ name: 'prefers-reduced-motion', value }] },
  }))

const longest = (value: string) => Math.max(...value.split(',').map(v => parseFloat(v) * (v.includes('ms') ? 1 : 1000)))

describe('Popup motion', () => {
  beforeEach(() => {
    stubPublicBasics()
    cy.intercept('GET', '/api/content*', { site: null, items: [] })
  })
  afterEach(() => { reducedMotion('') })

  it('transitions for at most 180 ms and is hidden once the exit ends', () => {
    cy.visit('/')
    trigger().click()
    cy.get('[role="listbox"]').should('be.visible').should($list => {
      const style = getComputedStyle($list[0])
      expect(style.transitionProperty).to.contain('opacity')
      expect(longest(style.transitionDuration)).to.be.within(1, 180)
      expect(style.opacity).to.eq('1')
    })
    cy.get('[data-testid="site-tab-vest"]').click()
    cy.location('pathname').should('eq', '/vest')
    cy.get('[role="listbox"]').should('not.be.visible')
    cy.get('[role="listbox"][data-ending-style]').should('not.exist')
  })

  it('does not move under prefers-reduced-motion', () => {
    reducedMotion('reduce')
    cy.visit('/')
    trigger().click()
    cy.get('[role="listbox"]').should('be.visible').should($list => {
      expect($list[0].ownerDocument.defaultView!.matchMedia('(prefers-reduced-motion: reduce)').matches).to.eq(true)
      expect(longest(getComputedStyle($list[0]).transitionDuration)).to.eq(0)
    })
  })
})

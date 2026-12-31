/**
 * One-time announcements (spec 18, FR-153) through their first use, the New Year 2027 greeting
 * (FR-154). `support/e2e.ts` marks announcements as seen in every spec but this one.
 */
import { baseItem, stubPublicBasics } from '../support/helpers/public'
import { pressKey } from '../support/keyboard'

const ID = 'new-year-2027'
const KEY = `betel-announcement:${ID}`
const DIALOG = '[data-testid="announcement"]'
const DURING = '2027-01-05T12:00:00+02:00'

/** Longer than the opening delay plus loading the code. */
const SETTLE_MS = 2500

const at = (iso: string) => cy.clock(Date.parse(iso), ['Date'])

function visit(path = '/', before?: (win: Cypress.AUTWindow) => void) {
  cy.visit(path, { onBeforeLoad: before })
  cy.get('h1').should('be.visible')
}

function expectHidden() {
  cy.wait(SETTLE_MS)
  cy.get(DIALOG).should('not.exist')
  cy.get('h1').should('be.visible')
}

describe('One-time announcements', () => {
  beforeEach(() => {
    stubPublicBasics()
    cy.intercept('GET', '/api/content*', { site: null, items: [] })
  })

  for (const [moment, shown] of [
    ['2026-12-31T23:59:59+02:00', false],
    ['2027-01-01T00:00:00+02:00', true],
    ['2027-01-10T23:59:59+02:00', true],
    ['2027-01-11T00:00:00+02:00', false],
  ] as const) {
    it(`${shown ? 'shows' : 'stays hidden'} at ${moment}`, () => {
      at(moment)
      visit()
      if (shown) cy.get(DIALOG).should('be.visible').and('contain', 'binecuvântat!').and('contain', 'Echipa Betel Info').and('contain', 'Mergi la site')
      else expectHidden()
    })
  }

  it('shows on a site page, takes focus, closes with its button and never returns', () => {
    at(DURING)
    visit('/centru')
    cy.get(DIALOG).should('be.visible')
    cy.focused().should('have.attr', 'data-testid', 'announcement-close').click()
    cy.get(DIALOG).should('not.exist')
    cy.document().its('documentElement.style.overflow').should('eq', '')
    visit('/centru')
    expectHidden()
  })

  it('stays hidden when its window closes while the code is loading', () => {
    at('2027-01-10T23:59:59+02:00')
    let loading = false
    cy.intercept('GET', '**/new-year-2027/NewYear2027*', req => {
      loading = true
      req.continue(res => { res.setDelay(2500) })
    }).as('code')
    visit()
    cy.wrap(null).should(() => expect(loading, 'the code is on its way').to.eq(true))
    cy.clock().invoke('setSystemTime', Date.parse('2027-01-11T00:00:00+02:00'))
    cy.wait('@code')
    expectHidden()
    cy.window().then(win => expect(win.localStorage.getItem(KEY)).to.eq(null))
  })

  it('counts as shown once it appears, even when the page is reloaded', () => {
    at(DURING)
    visit()
    cy.get(DIALOG).should('be.visible')
    cy.reload()
    expectHidden()
  })

  it('stays open on a background tap and closes on Escape', () => {
    at(DURING)
    visit()
    cy.get(DIALOG).should('be.visible').click('topLeft')
    cy.get(DIALOG).should('be.visible')
    pressKey('Escape')
    cy.get(DIALOG).should('not.exist')
  })

  it('shows when the visitor returns to a page left open over midnight', () => {
    at('2026-12-31T23:59:00+02:00')
    visit()
    expectHidden()
    cy.clock().invoke('setSystemTime', Date.parse('2027-01-01T08:00:00+02:00'))
    cy.document().trigger('visibilitychange')
    cy.get(DIALOG).should('be.visible')
  })

  it('replays with ?announce= on any date, also when seen, and records nothing', () => {
    at('2027-03-15T12:00:00+02:00')
    visit(`/?announce=${ID}`, win => win.localStorage.setItem(KEY, 'earlier'))
    cy.get(DIALOG).should('be.visible')
    cy.window().then(win => expect(win.localStorage.getItem(KEY)).to.eq('earlier'))
    cy.clearLocalStorage()
    cy.reload()
    cy.get(DIALOG).should('be.visible')
    cy.window().then(win => expect(win.localStorage.getItem(KEY)).to.eq(null))
  })

  it('ignores an unknown id', () => {
    at('2027-03-15T12:00:00+02:00')
    visit('/?announce=unknown')
    expectHidden()
  })

  it('does not show when the device cannot remember it', () => {
    at(DURING)
    visit('/', win => {
      cy.stub(win.Storage.prototype, 'setItem').throws(new Error('storage is blocked'))
    })
    expectHidden()
  })

  it('leaves item, series and admin pages alone', () => {
    at(DURING)
    cy.intercept('GET', '/api/content/i1*', { item: { ...baseItem, id: 'i1', type: 'card', data: { title: 'Eveniment' } } })
    for (const path of ['/i/i1', '/serie/x', '/admin/login']) {
      cy.visit(path)
      cy.get('#root').should('not.be.empty')
      cy.wait(SETTLE_MS)
      cy.get(DIALOG).should('not.exist')
    }
  })

  for (const reduced of [false, true]) {
    it(`${reduced ? 'has no fireworks under' : 'draws fireworks without'} reduced motion`, () => {
      visit(`/?announce=${ID}`, win => {
        const real = win.matchMedia.bind(win)
        cy.stub(win, 'matchMedia').callsFake((query: string) =>
          query.includes('prefers-reduced-motion')
            ? { matches: query.includes('no-preference') ? !reduced : reduced, media: query, addEventListener() {}, removeEventListener() {} }
            : real(query))
      })
      cy.get(DIALOG).should('be.visible')
      if (reduced) cy.wait(1000)
      cy.get(`${DIALOG} canvas`).should($canvas => {
        const canvas = $canvas[0] as HTMLCanvasElement
        const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
        expect(pixels.some(value => value > 0), 'something is drawn').to.eq(!reduced)
      })
    })
  }

  for (const [width, height] of [[320, 568], [667, 375], [1280, 800]]) {
    it(`fits at ${width} × ${height}`, () => {
      cy.viewport(width, height)
      visit(`/?announce=${ID}`)
      cy.document().then(doc => doc.fonts.ready)
      cy.get(DIALOG).should('be.visible').should($d => {
        expect($d[0].scrollWidth, 'no sideways scroll').to.be.at.most($d[0].clientWidth)
        for (const el of $d[0].querySelectorAll('h2, h2 span, p, button')) {
          const box = el.getBoundingClientRect()
          expect(box.left, 'left').to.be.at.least(0)
          expect(box.right, 'right').to.be.at.most(width)
          expect(box.top, 'top').to.be.at.least(0)
          expect(box.bottom, 'bottom').to.be.at.most(height)
        }
      })
    })
  }
})

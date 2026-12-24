/**
 * Spec 15 — series page look and featured content, public side (FR-139, FR-141, FR-144):
 * cover proportions and frame, page colours per mode, normal cards on a themed page, and the
 * "Recomandate" group.
 */
import { baseItem, stubPublicBasics } from '../support/helpers/public'
import { pressKey } from '../support/keyboard'

const THEME = { light: { background: '#1b5e3c', text: '#f5e6c8' }, dark: { background: '#ffd000', text: '#111111' } }
const rgb = (hex: string) => `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
const CARD = { light: { background: '#ffffff', text: '#111113' }, dark: { background: '#1f1f23', text: '#f4f4f5' } }

const SERIES = {
  slug: 'tineret', name: 'Tineret', description: 'Pentru tineri. `cod`', link: 'https://example.com', ctaText: null,
  coverImage: null as string | null, coverWidth: null as number | null, coverHeight: null as number | null, coverTransparent: false,
  theme: null as typeof THEME | null,
}
const card = (id: string, data: object, extra: object = {}) =>
  ({ ...baseItem, id, type: 'card', series: ['tineret'], data: { title: id, link: `https://example.com/${id}`, ...data }, ...extra })

function open(series: Partial<typeof SERIES>, content: object = {}, mode?: 'light' | 'dark') {
  stubPublicBasics()
  cy.intercept('GET', /\/api\/series(\?.*)?$/, { series: [SERIES] })
  cy.intercept('GET', /\/api\/series\/tineret(\?.*)?$/, { series: { ...SERIES, ...series }, events: [], featured: [], items: [], ...content })
  cy.visit('/serie/tineret', { onBeforeLoad(win) { if (mode) win.localStorage.setItem('theme', mode) } })
  cy.get('[data-testid="series-name"]').should('be.visible')
}

/** An SVG of the given size, so no fixture files are needed. */
function stubCover(width: number, height: number) {
  cy.intercept('GET', '/uploads/cover.webp', {
    headers: { 'content-type': 'image/svg+xml' },
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#888"/></svg>`,
  }).as('cover')
}
const cover = (coverWidth: number, coverHeight: number, coverTransparent = false) =>
  ({ coverImage: '/uploads/cover.webp', coverWidth, coverHeight, coverTransparent })
const box = () => cy.get('[data-testid="series-cover"]').then($c => $c[0].getBoundingClientRect())

describe('Series cover (FR-139)', () => {
  beforeEach(() => cy.viewport(1200, 800))

  it('a slim banner fills the column at its own proportions', () => {
    stubCover(1600, 200)
    open(cover(1600, 200))
    box().then(r => {
      expect(r.width / r.height).to.be.closeTo(8, 0.05)
      cy.get('[data-testid="series-header"]').then($h => expect(r.width).to.be.closeTo($h[0].getBoundingClientRect().width, 1))
    })
  })

  it('a tall poster gets narrower instead of being cut; a small image is not enlarged', () => {
    stubCover(1000, 2000)
    open(cover(1000, 2000))
    box().then(r => {
      expect(r.height).to.be.closeTo(560, 1)   // 70svh
      expect(r.width).to.be.closeTo(280, 1)
    })
    stubCover(200, 100)
    open(cover(200, 100))
    box().then(r => { expect(r.width).to.be.closeTo(200, 1); expect(r.height).to.be.closeTo(100, 1) })
  })

  it('is centred on the page, whatever its proportions', () => {
    for (const width of [1280, 390]) {
      cy.viewport(width, 800)
      for (const [w, h] of [[900, 1600], [500, 500], [1600, 400], [200, 100]]) {
        stubCover(w, h)
        open(cover(w, h))
        cy.document().then(doc => box().then(r => {
          expect(r.left + r.width / 2, `${w}x${h} at ${width}`).to.be.closeTo(doc.documentElement.clientWidth / 2, 1)
        }))
      }
    }
  })

  it('its space is reserved before the image loads', () => {
    cy.intercept('GET', '/uploads/cover.webp', { statusCode: 404, body: '' })
    open(cover(1600, 400))
    box().then(r => expect(r.width / r.height).to.be.closeTo(4, 0.05))
  })

  it('only a transparent cover loses the frame', () => {
    stubCover(800, 200)
    open(cover(800, 200, true))
    cy.get('[data-testid="series-cover"]').should('not.have.class', 'theme-card')
      .and('have.css', 'box-shadow', 'none').and('have.css', 'background-color', 'rgba(0, 0, 0, 0)')
    open(cover(800, 200))
    cy.get('[data-testid="series-cover"]').should('have.class', 'theme-card')
  })

  it('an image of unknown size takes the full width at its natural height', () => {
    stubCover(400, 200)
    open({ coverImage: '/uploads/cover.webp' })
    cy.get('[data-testid="series-cover"] img').should($i => {
      const r = $i[0].getBoundingClientRect()
      expect(r.width / r.height).to.be.closeTo(2, 0.05)
      expect(r.width).to.be.greaterThan(700)
    })
  })
})

describe('Series colours (FR-141)', () => {
  const content = { events: [card('e1', { startDate: '2099-03-01' }, { exclusiveSite: 'centru' })] }

  function expectLook(mode: 'light' | 'dark') {
    const page = THEME[mode]
    cy.get('[data-series-theme]').should('have.css', 'background-color', rgb(page.background))
    cy.get('html').should('have.css', 'background-color', rgb(page.background))
    for (const sel of ['[data-testid="series-name"]', '[data-testid="series-upcoming"] h2', '[data-testid="brand-signoff"] p']) {
      cy.get(sel).first().should('have.css', 'color', rgb(page.text))
    }
    cy.get('[data-testid="series-cta"]').should('have.css', 'background-color', rgb(page.text)).and('have.css', 'color', rgb(page.background))
    // Cards and code keep the normal look.
    cy.get('article[data-item-id="e1"]').should('have.css', 'background-color', rgb(CARD[mode].background)).and('have.css', 'color', rgb(CARD[mode].text))
    cy.get('[data-testid="series-description"] code').should('have.css', 'color', rgb(CARD[mode].text))
    // Light text gets the white logo, dark text the black one, whatever the mode.
    cy.get('[data-testid="brand-signoff"] img').should('have.css', 'filter', mode === 'light' ? 'none' : 'invert(1)')
  }

  it('each mode has its own pair, the toggle switches at once, leaving restores the normal look', () => {
    open({ theme: THEME }, content, 'light')
    expectLook('light')
    // The site's name on a card keeps its shade; the site's bar on the page takes the text colour.
    cy.get('article[data-item-id="e1"] [data-testid="site-label"] > span').should('have.css', 'color').and('not.eq', rgb(CARD.light.text))
    cy.get('[data-testid="site-address-centru"] .accent-scope').should('have.css', 'background-color', rgb(THEME.light.text))
    cy.get('[data-testid="theme-toggle"]').click()
    expectLook('dark')

    cy.intercept('GET', '/api/content*', { site: null, items: [] })
    cy.get('[data-testid="series-back-link"]').click()
    cy.location('pathname').should('eq', '/')
    cy.get('html').should('have.css', 'background-color', rgb('#070708')).and('not.have.attr', 'data-series-page')
  })

  it('follows a change of the system setting', () => {
    const media = (value: string) => cy.then(() => Cypress.automation('remote:debugger:protocol', {
      command: 'Emulation.setEmulatedMedia', params: { features: [{ name: 'prefers-color-scheme', value }] },
    }))
    media('light')
    open({ theme: THEME }, content)
    expectLook('light')
    media('dark')
    expectLook('dark')
    media('')
  })

  it('a choice that cannot be stored still beats a change of the system setting', () => {
    const media = (value: string) => cy.then(() => Cypress.automation('remote:debugger:protocol', {
      command: 'Emulation.setEmulatedMedia', params: { features: [{ name: 'prefers-color-scheme', value }] },
    }))
    media('dark')
    open({ theme: THEME }, content)
    expectLook('dark')
    cy.window().then(win => { cy.stub(win.Storage.prototype, 'setItem').throws(new Error('no storage')) })
    cy.get('[data-testid="theme-toggle"]').first().click()
    expectLook('light')
    media('light')
    media('dark')
    expectLook('light')
    media('')
  })

  it('the focus ring around a card is drawn in the page\'s colour', () => {
    const inverse = { light: { background: '#0b0b0c', text: '#ffffff' }, dark: THEME.dark }
    open({ theme: inverse }, content, 'light')
    cy.get('[data-testid="series-cta"]').focus()
    pressKey('Tab')
    cy.focused().should('have.class', 'betel-stretched-link')
    cy.get('article[data-item-id="e1"]').should('have.css', 'outline-style', 'solid').and('have.css', 'outline-color', rgb('#ffffff'))
  })

  it('a stored theme that breaks a rule is ignored', () => {
    open({ theme: { ...THEME, light: { background: '#ffffff', text: '#000000' } } }, content, 'light')
    cy.get('[data-series-theme]').should('not.exist')
    cy.get('html').should('have.css', 'background-color', rgb('#e6e6ea'))
  })

  it('three languages: the list keeps its normal colours', () => {
    stubPublicBasics()
    open({ theme: THEME }, content, 'light')
    cy.intercept('GET', '/api/languages', { languages: ['ro', 'en', 'hu'].map(code => ({ code, name: code, isDefault: code === 'ro', enabled: true })) })
    cy.reload()
    cy.get('select[data-testid="language-switcher"]').should('have.css', 'color', rgb('#62626a')).and('have.css', 'background-color', rgb('#eeeef1'))
  })
})

describe('Featured content (FR-144)', () => {
  it('sits between the two groups, events first, naming its own series and site', () => {
    stubPublicBasics()
    open({}, {
      events: [card('e1', { startDate: '2099-03-01' })],
      featured: [card('f-ev', { startDate: '2099-01-01' }, { series: [], sites: ['vest'] }), card('f-info', {}, { series: [] })],
      items: [card('i1', {})],
    })
    cy.get('main section h2').then($h => expect([...$h].map(h => h.textContent)).to.deep.equal(['Urmează', 'Recomandate', 'Mai multe din serie']))
    cy.get('[data-testid="series-featured"] article').then($a =>
      expect([...$a].map(a => a.getAttribute('data-item-id'))).to.deep.equal(['f-ev', 'f-info']))
    cy.get('article[data-item-id="f-ev"] [data-testid="site-label"]').should('have.text', 'Betel Vest')
  })

  it('only featured items: no empty message; an older answer without the list still works', () => {
    open({}, { featured: [card('f1', {}, { series: [] })] })
    cy.get('[data-testid="series-featured"]').should('exist')
    cy.get('[data-testid="series-empty"]').should('not.exist')
    open({}, { featured: undefined })
    cy.get('[data-testid="series-featured"]').should('not.exist')
    cy.get('[data-testid="series-empty"]').should('exist')
  })
})

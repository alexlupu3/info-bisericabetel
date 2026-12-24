/**
 * Public hero (FR-137): the one-line brand title, the quiet site switcher, the large
 * subtitle and the contrast of the website link.
 */
import { contrastRatio } from '../../packages/shared/src/accent'
import { LANGUAGES_FIXTURE, SITES_FIXTURE, stubPublicBasics } from '../support/helpers/public'

const LONG = { slug: 'nord', name: 'Cluj-Napoca Mănăștur Nord', accent: '#ffd000', address: null }
const WIDE = { slug: 'wide', name: 'WWW MMM WWW', accent: '#17d3c3', address: null }
const SITES = [...SITES_FIXTURE.sites, LONG, WIDE]
const PAGES = ['/', '/centru', '/nord', '/wide']

/** `rgb(r, g, b)` → `#rrggbb`. */
const hex = (rgb: string) => '#' + rgb.match(/\d+/g)!.slice(0, 3).map(c => Number(c).toString(16).padStart(2, '0')).join('')

function visit(path: string, theme: 'light' | 'dark' = 'light') {
  cy.visit(path, { onBeforeLoad(win) {
    win.localStorage.removeItem('betel-site')   // `/` would reopen the last site
    win.localStorage.setItem('theme', theme)
  } })
  cy.get('[data-testid="content-empty"]').should('exist')
  cy.get('footer li').should('exist')   // the sites load on their own request
}

/** The drawn letters (not just their box) stay on one line inside the page column. */
function expectOneLine(root: Document, label: string) {
  const h1 = root.querySelector('h1')!
  const column = h1.parentElement!.getBoundingClientRect()
  const range = root.createRange()
  range.selectNodeContents(h1)
  const text = range.getBoundingClientRect()
  const size = parseFloat(getComputedStyle(h1).fontSize)
  expect(h1.getBoundingClientRect().height, `${label}: one line`).to.be.closeTo(size, 1)
  expect(text.right, `${label}: right edge`).to.be.at.most(column.right + 0.5)
  expect(root.documentElement.scrollWidth, `${label}: no sideways scroll`).to.be.at.most(root.documentElement.clientWidth)
  return size
}

describe('Public hero', () => {
  beforeEach(() => {
    stubPublicBasics()
    cy.intercept('GET', '/api/sites', { sites: SITES })
    cy.intercept('GET', '/api/content*', { site: null, items: [] })
  })

  for (const width of [320, 375, 1280]) {
    it(`keeps the brand title on one line at ${width} px, whatever the site is called`, () => {
      cy.viewport(width, 800)
      for (const path of PAGES) {
        visit(path)
        cy.document().then(doc => doc.fonts.ready)
        cy.document().should(doc => {
          const size = expectOneLine(doc, `${path} at ${width}px`)
          if (path === '/' || path === '/centru') expect(size, 'larger than the former 36px').to.be.greaterThan(width === 320 ? 34 : 40)
        })
      }
    })
  }

  it('fits on one line before the brand fonts load', () => {
    cy.intercept('GET', '/fonts/*', { statusCode: 404 })
    cy.viewport(320, 800)
    for (const path of PAGES) {
      visit(path)
      cy.document().should(doc => { expectOneLine(doc, path) })
    }
  })

  for (const theme of ['light', 'dark'] as const) {
    it(`the subtitle and website link clear 4.5:1 in ${theme} mode`, () => {
      visit('/', theme)
      for (const id of ['hero-subtitle', 'footer-website-link']) {
        cy.get(`[data-testid="${id}"]`).should($el => {
          const style = getComputedStyle($el[0])
          expect(style.opacity).to.eq('1')
          const page = getComputedStyle($el[0].ownerDocument.body).backgroundColor
          expect(contrastRatio(hex(style.color), hex(page)), id).to.be.at.least(4.5)
        })
      }
    })
  }

  for (const theme of ['light', 'dark'] as const) {
    it(`the empty state and the footer clear 4.5:1, with 44 px footer buttons, in ${theme} mode`, () => {
      visit('/centru', theme)
      cy.get('[data-testid="content-empty"] p, footer p, footer li span:not([aria-hidden]), footer li a').should($all => {
        expect($all.length).to.be.at.least(5)
        for (const el of Array.from($all)) {
          expect(getComputedStyle(el).opacity).to.eq('1')
          const page = getComputedStyle(el.ownerDocument.body).backgroundColor
          expect(contrastRatio(hex(getComputedStyle(el).color), hex(page)), el.textContent ?? '').to.be.at.least(4.5)
        }
      })
      cy.get('footer button').should('have.length', 2).each($b => {
        expect($b[0].getBoundingClientRect().height).to.be.at.least(44)
        expect($b[0].getBoundingClientRect().width).to.be.at.least(44)
      })
    })
  }

  it('the site switcher names the current site in plain muted text, at least 44 px tall', () => {
    for (const width of [320, 1280]) {
      cy.viewport(width, 800)
      for (const [path, name] of [['/', 'Toate locațiile'], ['/centru', 'Centru'], ['/nord', LONG.name]]) {
        visit(path)
        cy.get('header nav [data-testid="site-switcher-trigger"]').should('contain', name).should($el => {
          const box = $el[0].getBoundingClientRect()
          expect(box.height).to.be.at.least(44)
          expect(box.width).to.be.at.least(44)
          expect(box.right).to.be.at.most(width)
          const style = getComputedStyle($el[0])
          expect(style.backgroundColor, 'no block').to.eq('rgba(0, 0, 0, 0)')
          expect(style.boxShadow, 'no shadow').to.eq('none')
          const page = getComputedStyle($el[0].ownerDocument.body).backgroundColor
          expect(contrastRatio(hex(style.color), hex(page))).to.be.at.least(4.5)
          expect($el[0].scrollWidth, 'name not cut off').to.be.at.most($el[0].clientWidth)
        })
      }
    }
  })

  it('the subtitle is large on the hub and site pages', () => {
    for (const [width, min] of [[320, 22], [1280, 32]]) {
      cy.viewport(width, 800)
      for (const path of ['/', '/centru']) {
        visit(path)
        cy.get('[data-testid="hero-subtitle"]').should($el => {
          expect(parseFloat(getComputedStyle($el[0]).fontSize), `${path} at ${width}px`).to.be.at.least(min)
        })
      }
    }
  })

  it('the server snapshot draws the hero, empty state and footer at the same size, so nothing moves when the app starts', () => {
    const boxes = (doc: Document) => ['header', 'header img', '.betel-switcher', 'h1', 'header p', '.betel-website-link', 'main', 'main p', 'footer', 'footer li'].map(sel => {
      const r = doc.querySelector(sel)!.getBoundingClientRect()
      return `${sel} ${[r.x, r.y, r.width, r.height].map(n => Math.round(n)).join(' ')}`
    })
    for (const width of [320, 1280]) {
      cy.viewport(width, 800)
      for (const [path, siteSlug] of [['/', null], ['/nord', 'nord']] as const) {
        visit(path)
        cy.document().then(doc => doc.fonts.ready)
        cy.document().then(doc => {
          const app = boxes(doc)
          cy.task<string>('renderSnapshot', {
            kind: siteSlug ? 'site' : 'hub', path, siteSlug, sites: SITES, languages: LANGUAGES_FIXTURE.languages, items: [],
          }).then(html => {
            const root = doc.querySelector('#root')!.cloneNode(false) as HTMLElement
            root.innerHTML = html
            doc.querySelector('#root')!.replaceWith(root)
            expect(boxes(doc), `${path} at ${width}px`).to.deep.equal(app)
            expect(Array.from(root.querySelectorAll('header nav a')).map(a => a.getAttribute('href'))).to.deep.equal(['/', ...SITES.map(s => `/${s.slug}`)])
          })
        })
      }
    }
  })
})

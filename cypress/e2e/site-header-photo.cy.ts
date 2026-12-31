/**
 * A site's photo behind the top of its page (spec 17, FR-150): where it shows, its sizes, the
 * fade that keeps the title readable, and the same drawing in the server snapshot.
 */
import { LANGUAGES_FIXTURE, baseItem, stubPublicBasics } from '../support/helpers/public'
import { SITES_WITH_PHOTO } from '../support/helpers/header-photo'

const PHOTO = '[data-testid="hero-photo"]'

function visit(path: string, theme: 'light' | 'dark' = 'light') {
  cy.visit(path, { onBeforeLoad(win) {
    win.localStorage.removeItem('betel-site')
    win.localStorage.setItem('theme', theme)
  } })
  cy.get('footer li').should('exist')
}

describe('Site header photo', () => {
  beforeEach(() => {
    stubPublicBasics()
    cy.intercept('GET', '/api/sites', { sites: SITES_WITH_PHOTO }).as('sites')
    cy.intercept('GET', '/api/content*', { site: null, items: [] })
  })

  it('shows on the page of a site that has one, with every size, and nowhere else', () => {
    visit('/centru')
    cy.get(PHOTO).should('be.visible').should($img => {
      const srcset = $img.attr('srcset')!
      for (const width of [640, 960, 1440, 1920, 2400]) expect(srcset).to.contain(` ${width}w`)
      expect($img.attr('alt')).to.eq('')
    })

    const item = { ...baseItem, id: 'i1', type: 'card', exclusiveSite: 'centru', data: { title: 'Eveniment' } }
    cy.intercept('GET', '/api/content/i1*', { item })
    for (const path of ['/', '/vest', '/i/i1']) {
      visit(path)
      cy.get('h1').should('be.visible')
      cy.get(PHOTO).should('not.exist')
      cy.get('.betel-hero-with-photo').should('not.exist')
    }
  })

  it('comes and goes with the site switcher', () => {
    visit('/centru')
    cy.get(PHOTO).should('exist')
    cy.get('[data-testid="site-switcher-trigger"]').click()
    cy.get('[data-testid="site-tab-vest"]').click()
    cy.get('h1').should('contain', 'VEST')
    cy.get(PHOTO).should('not.exist')
  })

  for (const width of [320, 375, 768, 1280, 1920, 2560]) {
    it(`fades before the text and never widens the page at ${width} px`, () => {
      cy.viewport(width, 900)
      for (const theme of ['light', 'dark'] as const) {
        visit('/centru', theme)
        cy.document().then(doc => doc.fonts.ready)
        cy.get(PHOTO).should($img => {
          const doc = $img[0].ownerDocument
          const box = $img[0].getBoundingClientRect()
          const title = doc.querySelector('h1')!.getBoundingClientRect()
          expect(doc.documentElement.scrollWidth, 'no sideways scroll').to.be.at.most(doc.documentElement.clientWidth)
          expect(Math.abs(box.left) + Math.abs(box.top), 'starts in the corner').to.eq(0)
          expect(box.width, 'full width').to.eq(doc.documentElement.clientWidth)
          expect(box.bottom, 'gone before the feed').to.be.at.most(doc.querySelector('main')!.getBoundingClientRect().top)

          // The stop from which the photo is at most 15 %. Older Chromes give it as a calc():
          // an element of that height turns it into pixels.
          const mask = getComputedStyle($img[0]).getPropertyValue('-webkit-mask-image')
          const stop = /rgba\(0, 0, 0, 0\.15\) (.+), rgba\(0, 0, 0, 0\) 100%\)$/.exec(mask)
          expect(stop, mask).to.not.eq(null)
          const ruler = doc.body.appendChild(doc.createElement('div'))
          ruler.style.cssText = `position: absolute; height: ${stop![1]}`
          const faded = ruler.getBoundingClientRect().height
          ruler.remove()
          expect(faded, 'a real length').to.be.greaterThan(100)
          expect(faded, 'faded above the title').to.be.at.most(title.top - 16)

          // The logo and switcher are white over a light shade, in any theme, without blocks.
          const switcher = getComputedStyle(doc.querySelector('.betel-switcher')!)
          expect(switcher.color).to.eq('rgb(255, 255, 255)')
          expect(switcher.backgroundColor).to.eq('rgba(0, 0, 0, 0)')
          expect(getComputedStyle(doc.querySelector('.betel-logo')!).filter).to.not.contain('invert')
          const shade = getComputedStyle(doc.querySelector('.betel-hero-with-photo')!, '::after')
          expect(shade.backgroundImage).to.contain('linear-gradient')
          expect(shade.pointerEvents, 'never blocks the photo or the menu').to.eq('none')

          // The photo gets the room: the title starts near its lower edge.
          const photo = $img[0].getBoundingClientRect()
          expect(photo.height).to.be.at.least(288)
          expect(title.top).to.be.within(photo.bottom - 60, photo.bottom)
        })
      }
    })
  }

  it('the server snapshot draws the same hero', () => {
    const draw = (doc: Document) => {
      const img = doc.querySelector('.betel-hero-image')!
      return {
        attributes: ['src', 'srcset', 'sizes', 'width', 'height', 'alt', 'fetchpriority', 'decoding', 'class'].map(a => `${a}=${img.getAttribute(a)}`),
        boxes: ['header', '.betel-hero-image', '.betel-logo', '.betel-switcher', 'h1', 'header p', 'main'].map(sel => {
          const r = doc.querySelector(sel)!.getBoundingClientRect()
          return `${sel} ${[r.x, r.y, r.width, r.height].map(n => Math.round(n)).join(' ')}`
        }),
      }
    }
    for (const width of [375, 1280]) {
      cy.viewport(width, 800)
      visit('/centru')
      cy.get('[data-testid="content-empty"]').should('exist')
      cy.document().then(doc => doc.fonts.ready)
      cy.document().then(doc => {
        const app = draw(doc)
        cy.task<string>('renderSnapshot', {
          kind: 'site', path: '/centru', siteSlug: 'centru', sites: SITES_WITH_PHOTO, languages: LANGUAGES_FIXTURE.languages, items: [],
        }).then(html => {
          const root = doc.querySelector('#root')!.cloneNode(false) as HTMLElement
          root.innerHTML = html
          doc.querySelector('#root')!.replaceWith(root)
          expect(draw(doc)).to.deep.equal(app)
        })
      })
    }
    for (const [kind, siteSlug] of [['hub', null], ['site', 'vest']] as const) {
      cy.task<string>('renderSnapshot', {
        kind, path: `/${siteSlug ?? ''}`, siteSlug, sites: SITES_WITH_PHOTO, languages: LANGUAGES_FIXTURE.languages, items: [],
      }).should('not.contain', 'betel-hero-image')
    }
  })

  it('keeps a remembered site that the list from the last visit does not know', () => {
    const [centru, vest] = [SITES_WITH_PHOTO.find(x => x.slug === 'centru')!, SITES_WITH_PHOTO.find(x => x.slug === 'vest')!]
    const open = (sites: object[]) => {
      cy.intercept('GET', '/api/sites', { delay: 1000, body: { sites } }).as('late')
      cy.visit('/', { onBeforeLoad(win) {
        win.localStorage.setItem('betel-site', 'centru')
        win.localStorage.setItem('betel-sites', JSON.stringify([vest]))
      } })
      cy.wait('@late')
    }
    open([centru, vest])
    cy.get('h1').should('contain', 'CENTRU')
    cy.window().then(win => expect(win.localStorage.getItem('betel-site')).to.eq('centru'))

    open([vest])   // the server confirms that it is gone
    cy.window().should(win => expect(win.localStorage.getItem('betel-site')).to.eq(null))
  })

  it('a returning visitor sees the photo before the sites arrive, and a new list replaces it', () => {
    visit('/centru')
    cy.get(PHOTO).should('exist')
    const none = SITES_WITH_PHOTO.map(s => ({ ...s, headerImage: null }))
    cy.intercept('GET', '/api/sites', { delay: 1500, body: { sites: none } }).as('late')
    cy.visit('/centru')
    cy.get(PHOTO).should('exist')
    cy.wait('@late')
    cy.get(PHOTO).should('not.exist')
  })
})

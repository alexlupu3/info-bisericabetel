/**
 * Visual hierarchy of the feed (FR-137): group headings over card titles, and cards without an
 * image, which open with an accent rule and a larger title.
 */
import { accentShades } from '../../packages/shared/src/accent'
import { SITES_FIXTURE, baseItem, stubPublicBasics } from '../support/helpers/public'

const IMG = '/icons/icon-512.png'
const item = (id: string, data: object, over: object = {}) => ({ ...baseItem, id, type: 'card', data, ...over })
const group = { groupId: 'g', groupTitle: 'Evenimente' }

const items = [
  item('image', { title: 'Cu imagine', thumbnail: IMG }, group),
  item('site', { title: 'Al unui site', link: 'https://example.com' }, { ...group, sites: ['centru'] }),
  item('all', { title: 'Pentru toți', startDate: '2099-05-01' }, group),
]

const size = ($el: JQuery) => parseFloat(getComputedStyle($el[0]).fontSize)
const rgb = (hex: string) => `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
const card = (id: string) => cy.get(`[data-item-id="${id}"]`)

function visit(path: string, list: object[] = items) {
  cy.intercept('GET', '/api/content*', { site: null, items: list })
  cy.visit(path, { onBeforeLoad(win) { win.localStorage.setItem('theme', 'light') } })
  cy.get('[data-testid="content-list"]').should('exist')
}

describe('Feed hierarchy', () => {
  beforeEach(() => stubPublicBasics())

  for (const width of [375, 1280]) {
    it(`a group heading is larger than its card titles, in normal case, with a quieter count, at ${width} px`, () => {
      cy.viewport(width, 800)
      visit('/')
      cy.get('section h2').should($h2 => {
        expect($h2.text()).to.eq('Evenimente · 3')
        expect(getComputedStyle($h2[0]).textTransform).to.eq('none')
        for (const title of Array.from($h2[0].closest('section')!.querySelectorAll('h3'))) {
          expect(size($h2) / parseFloat(getComputedStyle(title).fontSize)).to.be.at.least(1.25)
        }
        const count = $h2.find('.betel-group-count')
        expect(size(count)).to.be.lessThan(size($h2))
        expect(getComputedStyle(count[0]).color).not.to.eq(getComputedStyle($h2[0]).color)
      })
    })
  }

  it('a card without an image has a top rule and a larger title; a card with one does not', () => {
    visit('/')
    const ink = rgb(accentShades(SITES_FIXTURE.sites[0].accent)!.inkLight)
    card('image').should($c => expect(getComputedStyle($c[0]).boxShadow).not.to.contain('0px 3px 0px 0px inset'))
    // All sites: the item's own site shade, or monochrome without a single site.
    card('site').should($c => expect(getComputedStyle($c[0]).boxShadow).to.contain(`${ink} 0px 3px 0px 0px inset`))
    card('all').should($c => expect(getComputedStyle($c[0]).boxShadow).to.contain('rgb(17, 17, 19) 0px 3px 0px 0px inset'))
    card('image').find('h3').then($with => {
      card('site').find('h3').should($without => expect(size($without)).to.be.greaterThan(size($with)))
    })
  })

  it('on a site page every rule is in the site shade', () => {
    visit('/centru')
    const ink = rgb(accentShades(SITES_FIXTURE.sites[0].accent)!.inkLight)
    for (const id of ['site', 'all']) {
      card(id).should($c => expect(getComputedStyle($c[0]).boxShadow).to.contain(`${ink} 0px 3px 0px 0px inset`))
    }
  })

  it('the rule leaves the date cover of a phone tile whole', () => {
    cy.viewport(375, 800)
    visit('/', [1, 2, 3, 4].map(n => item(`t${n}`, { title: `Seara ${n}`, startDate: `2099-05-0${n}` }, group)))
    card('t1').find('[data-tile="cover"]').should('be.visible').should($cover => {
      const article = $cover[0].closest('article')!
      // The cover starts at the very top of the card and paints over the inset rule.
      expect(($cover[0] as HTMLElement).offsetTop).to.eq(0)
      expect(($cover[0] as HTMLElement).offsetWidth).to.eq(article.offsetWidth)
      expect(getComputedStyle($cover[0]).backgroundImage).to.contain('linear-gradient')
    })
  })
})

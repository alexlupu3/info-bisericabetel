/**
 * Accessibility smoke checks (FR-132, ADR-033): readable site accents, visible focus rings,
 * labelled public controls and a well-named publish switch.
 */
import { contrastRatio } from '../../packages/shared/src/accent'
import { stubI18nRoutes } from '../support/helpers/i18n'

const SITES = {
  sites: [
    { slug: 'manastur', name: 'Mănăștur', accent: '#17d3c3' },
    { slug: 'centru',   name: 'Centru',   accent: '#ff6200' },
    { slug: 'vest',     name: 'Vest',     accent: '#a0384b' },
    { slug: 'est',      name: 'Est',      accent: '#ffd000' },
  ],
}

const base = {
  state: 'published' as const, exclusiveSite: null, orderPosition: 0, groupId: null, groupTitle: null,
  pinnedInGroup: false, expiresAt: null, createdAt: '', updatedAt: '',
}

const ITEMS = SITES.sites.map(s => ({ ...base, id: `c-${s.slug}`, type: 'card', sites: [s.slug], data: { title: `Card ${s.name}` } }))

/** `rgb(r, g, b)` → `#rrggbb` (alpha ignored). */
function hex(rgb: string): string {
  const [r, g, b] = rgb.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number)
  return '#' + [r, g, b].map(c => Math.round(c).toString(16).padStart(2, '0')).join('')
}

/** The nearest painted background behind an element. */
function backgroundOf(el: Element): string {
  for (let node: Element | null = el; node; node = node.parentElement) {
    const bg = getComputedStyle(node).backgroundColor
    if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return hex(bg)
  }
  return '#ffffff'
}

function visitPublic(path: string, theme: 'light' | 'dark', items: object[] = ITEMS) {
  cy.intercept('GET', '/api/sites', SITES).as('sites')
  cy.intercept('GET', '/api/content*', { site: null, items }).as('content')
  cy.intercept('POST', '/api/events', { statusCode: 204 })
  stubI18nRoutes()
  cy.visit(path, { onBeforeLoad(win) { win.localStorage.setItem('theme', theme) } })
  cy.get('html').should('have.attr', 'data-theme', theme)
}

describe('Site accents stay readable (ADR-033)', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`every site label clears 4.5:1 in ${theme} mode`, () => {
      visitPublic('/', theme)
      cy.get('[data-testid="site-label"] .betel-site-signature').should('have.length', SITES.sites.length).each($span => {
        const color = hex(getComputedStyle($span[0]).color)
        const ratio = contrastRatio(color, backgroundOf($span[0]))
        expect(ratio, `${$span.text()} ${color}`).to.be.at.least(4.5)
      })
    })
  }

  it('the light-mode Est label is the derived ink shade, not the raw yellow', () => {
    visitPublic('/', 'light')
    cy.contains('[data-testid="site-label"] .betel-site-signature', 'Est').should($span => {
      expect(hex(getComputedStyle($span[0]).color)).to.eq('#7a6400')
    })
  })

  it('a site page paints every site-coloured element in one colour (ADR-034)', () => {
    visitPublic('/est', 'light', [])   // empty: the empty-state hairline is the ornament
    cy.get('[data-testid="content-empty"]').should('be.visible')
    cy.get('h1 .betel-title-condensed').should($name => {
      const ink = hex(getComputedStyle($name[0]).color)
      expect(ink).to.eq('#7a6400')
      const html = getComputedStyle(document.documentElement)
      expect(html.getPropertyValue('--accent-ring').trim(), 'focus ring').to.eq(html.getPropertyValue('--accent-ink').trim())
      const hairline = $name[0].ownerDocument.querySelector('[data-testid="content-empty"] > span')!
      expect(hex(getComputedStyle(hairline).backgroundColor), 'hairline').to.eq(ink)
      const switcher = $name[0].ownerDocument.querySelector('[data-testid="site-switcher-trigger"] span')!
      expect(hex(getComputedStyle(switcher).color), 'switcher').to.eq(ink)
    })
  })

  it('the hub label reads "Betel <site>" in the site ink, the bold and condensed parts alike', () => {
    visitPublic('/', 'light')
    cy.contains('[data-testid="site-label"]', 'Est').should('have.text', 'Betel Est').find('span').should($parts => {
      const bold = $parts.filter('.betel-title-bold')[0]
      const name = $parts.filter('.betel-title-condensed')[0]
      expect(hex(getComputedStyle(bold).color)).to.eq('#7a6400')
      expect(hex(getComputedStyle(name).color)).to.eq('#7a6400')
    })
  })

  // Programmatic focus does not reliably match :focus-visible, so read the ring colour the
  // global focus rule uses (outline: 2px solid var(--accent-ring)) instead of the painted outline.
  const ringOf = (el: Element) => getComputedStyle(el).getPropertyValue('--accent-ring').trim()

  for (const theme of ['light', 'dark'] as const) {
    it(`on every site page the focus ring clears 3:1 in ${theme} mode`, () => {
      for (const site of SITES.sites) {
        visitPublic(`/${site.slug}`, theme, ITEMS.filter(i => i.sites[0] === site.slug))
        cy.get('[data-testid="site-switcher-trigger"]').should($el => {
          const ring = ringOf($el[0])
          expect(ring, site.slug).to.match(/^#[0-9a-f]{6}$/)
          expect(contrastRatio(ring, backgroundOf($el[0])), `${site.slug} ring ${ring}`).to.be.at.least(3)
        })
      }
    })
  }

  it('without a site, the ring and the ink fall back to --text', () => {
    visitPublic('/', 'light')
    cy.get('html').should($html => {
      const style = getComputedStyle($html[0])
      const text = style.getPropertyValue('--text').trim()
      expect(style.getPropertyValue('--accent-ring').trim()).to.eq(text)
      expect(style.getPropertyValue('--accent-ink').trim()).to.eq(text)
    })
  })
})

describe('Public controls are labelled and visible', () => {
  it('the 3+ language select has a translated label', () => {
    cy.intercept('GET', '/api/sites', SITES)
    cy.intercept('GET', '/api/content*', { site: null, items: [] })
    cy.intercept('GET', '/api/languages', { languages: [
      { code: 'ro', name: 'Română', isDefault: true, enabled: true },
      { code: 'en', name: 'English', isDefault: false, enabled: true },
      { code: 'hu', name: 'Magyar', isDefault: false, enabled: true },
    ] })
    cy.intercept('GET', '/api/translations*', { locale: 'ro', translations: {} })
    cy.visit('/')
    cy.get('select[data-testid="language-switcher"]').should('have.attr', 'aria-label', 'Alege limba')
  })

  for (const theme of ['light', 'dark'] as const) {
    it(`the footer theme toggle and language switcher clear 3:1 in ${theme} mode`, () => {
      cy.intercept('GET', '/api/sites', SITES)
      cy.intercept('GET', '/api/content*', { site: null, items: [] })
      cy.intercept('GET', '/api/languages', { languages: [
        { code: 'ro', name: 'Română', isDefault: true, enabled: true },
        { code: 'en', name: 'English', isDefault: false, enabled: true },
      ] })
      cy.intercept('GET', '/api/translations*', { locale: 'ro', translations: {} })
      cy.visit('/', { onBeforeLoad(win) { win.localStorage.setItem('theme', theme) } })
      for (const sel of ['[data-testid="language-switcher"]', '[data-testid="theme-toggle"]']) {
        cy.get(sel).should('have.length', 1).should($el => {
          const style = getComputedStyle($el[0])
          expect(style.opacity).to.eq('1')
          expect(contrastRatio(hex(style.color), backgroundOf($el[0]))).to.be.at.least(3)
        })
      }
    })
  }
})

describe('Admin publish switch', () => {
  it('keeps a stable name while its state changes', () => {
    const item = { ...base, id: 'p1', type: 'card', state: 'draft', sites: [], data: { title: 'Seară de rugăciune' } }
    cy.intercept('GET', '/api/auth/me', { id: 'u1', email: 'admin@betel.ro', role: 'admin', mustChangePassword: false }).as('me')
    cy.intercept('GET', '/api/admin/content', { items: [item] }).as('list')
    cy.intercept('GET', '/api/admin/groups', { groups: [] })
    cy.intercept('GET', '/api/sites', SITES)
    cy.intercept('POST', '/api/admin/content/p1/publish', { ...item, state: 'published' }).as('publish')
    cy.visit('/admin/', { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', 'mock-token') } })
    cy.wait('@me')
    cy.get('[data-testid="publish-toggle-p1"]')
      .should('have.attr', 'aria-label', 'Publicat: Seară de rugăciune')
      .and('have.attr', 'aria-checked', 'false')
    cy.intercept('GET', '/api/admin/content', { items: [{ ...item, state: 'published' }] })
    cy.get('[data-testid="publish-toggle-p1"]').click()
    cy.wait('@publish')
    cy.get('[data-testid="publish-toggle-p1"]')
      .should('have.attr', 'aria-checked', 'true')
      .and('have.attr', 'aria-label', 'Publicat: Seară de rugăciune')
  })

  // Review fix: a richtext may carry title "" — the switch must still be named by its text.
  it('names the switch of an item with an empty title by its text', () => {
    const item = { ...base, id: 'r1', type: 'richtext', state: 'draft', sites: [], data: { title: '', body: 'Program de vară' } }
    cy.intercept('GET', '/api/auth/me', { id: 'u1', email: 'admin@betel.ro', role: 'admin', mustChangePassword: false }).as('me')
    cy.intercept('GET', '/api/admin/content', { items: [item] })
    cy.intercept('GET', '/api/admin/groups', { groups: [] })
    cy.intercept('GET', '/api/sites', SITES)
    cy.visit('/admin/', { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', 'mock-token') } })
    cy.wait('@me')
    cy.get('[data-testid="publish-toggle-r1"]').should('have.attr', 'aria-label', 'Publicat: Program de vară')
    cy.get('[data-testid="content-name-r1"]').should('have.text', 'Program de vară')
  })
})

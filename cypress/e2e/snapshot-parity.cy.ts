/**
 * Spec 03 §9.2 — the server-rendered HTML snapshot (packages/api/src/services/seo/
 * render-snapshot.ts) and the SPA must show the same items: same (title, date, link)
 * (+ location row, spec 07) per item, in the same order, for the same data. Guards the two renderers from drifting.
 * Spec 08: both also print the same group heading counts and deck slots (data-slot, data-under, data-depth).
 */
import { SITES_FIXTURE, LANGUAGES_FIXTURE, baseItem, stubPublicBasics } from '../support/helpers/public'

const items = [
  { ...baseItem, id: 'p-card', type: 'card', data: { title: 'Seară de rugăciune', startDate: '2099-03-01', startTime: '19:30', link: 'https://example.com/rugaciune', cta: 'Detalii' } },
  { ...baseItem, id: 'p-range', type: 'card', data: { title: 'Conferință', startDate: '2099-04-10', endDate: '2099-04-12', location: 'Sala mare, etaj 1' } },
  { ...baseItem, id: 'p-group-1', type: 'card', groupId: 'g', groupTitle: 'Grupuri', sites: ['centru'], data: { title: 'Grup de tineri', link: 'https://example.com/tineri', siteLinks: { centru: 'https://example.com/tineri-centru' } } },
  { ...baseItem, id: 'p-group-2', type: 'richtext', groupId: 'g', groupTitle: 'Grupuri', data: { title: 'Program', body: 'Duminică **10:00**' } },
  // A group of 4 (spec 08): collapses on phones; the pinned item tops the deck.
  ...['1', '2', '3', '4'].map(n => ({
    ...baseItem, id: `p-ev-${n}`, type: 'card', groupId: 'ev', groupTitle: 'Evenimente', pinnedInGroup: n === '3',
    data: { title: `Eveniment ${n}`, startDate: `2099-05-0${n}`, link: `https://example.com/ev-${n}` },
  })),
  { ...baseItem, id: 'p-poster', type: 'poster', data: { imageUrl: '/icons/icon-512.png', alt: 'Afiș concert', link: 'https://example.com/afis' } },
  { ...baseItem, id: 'p-video', type: 'video', data: { title: 'Predica', url: 'https://youtu.be/dQw4w9WgXcQ' } },
]

type Tuple = { id: string; title: string; date: string; location: string; link: string }

function tuples(root: ParentNode): Tuple[] {
  return Array.from(root.querySelectorAll('article[data-item-id]')).map(article => {
    const heading = article.querySelector('h2, h3')
    const img = article.querySelector('img')
    const time = article.querySelector('time')
    const dateLine = article.querySelector('p.text-\\[10px\\]:not([data-testid="event-location"])')
    const location = article.querySelector('[data-testid="event-location"]')
    return {
      id: article.getAttribute('data-item-id') ?? '',
      title: (heading?.textContent ?? img?.getAttribute('alt') ?? '').trim(),
      date: time ? `${time.getAttribute('datetime')}|${time.textContent}` : (dateLine?.textContent ?? '').trim(),
      location: (location?.textContent ?? '').trim(),
      // Spec 10: a card's link is on its title (stretched over the card), a poster's wraps its image only.
      link: article.querySelector(':scope > a, h2 > a, h3 > a')?.getAttribute('href') ?? '',
    }
  })
}

/** Group heading texts and each item's deck slot (spec 08, FR-097 / FR-101). */
function groupMarkup(root: ParentNode) {
  return {
    headings: Array.from(root.querySelectorAll('section h2')).map(h => (h.textContent ?? '').replace(/\s+/g, ' ').trim()),
    slots: Array.from(root.querySelectorAll('li[data-slot], li[data-under]')).map(li => `${li.querySelector('article')?.getAttribute('data-item-id')}=${li.getAttribute('data-slot') ?? `${li.getAttribute('data-under')}-${li.getAttribute('data-depth') ?? ''}`}`),
    preview: Array.from(root.querySelectorAll('section[data-preview]')).map(s => s.id),
  }
}

/** The look of each card, group heading and title: its classes (FR-137). */
function looks(root: ParentNode) {
  const classes = (el: Element | null) => Array.from(el?.classList ?? []).sort().join(' ')
  return {
    cards: Array.from(root.querySelectorAll<HTMLElement>('article[data-item-id]')).map(a =>
      `${a.dataset.itemId}: ${classes(a)} | ${classes(a.querySelector('h2, h3'))}`),
    headings: Array.from(root.querySelectorAll('section h2')).map(classes),
    // The snapshot has no iframe, but keeps the player's space.
    players: Array.from(root.querySelectorAll('article[data-tile="text"] .aspect-video')).map(classes),
    blocks: Array.from(root.querySelectorAll('main .space-y-8 > div')).map(classes),
  }
}

function compare(path: string, siteSlug: string | null) {
  const kind = siteSlug ? 'site' : 'hub'
  cy.task<string>('renderSnapshot', {
    kind, path, siteSlug, sites: SITES_FIXTURE.sites, languages: LANGUAGES_FIXTURE.languages, items,
  }).then(html => {
    const parsed = new DOMParser().parseFromString(html, 'text/html')
    const snapshot = tuples(parsed)
    expect(snapshot.map(t => t.id)).to.deep.equal(items.map(i => i.id))
    const snapshotGroups = groupMarkup(parsed)
    const snapshotLooks = looks(parsed)
    expect(snapshotLooks.players).to.have.length(1)
    expect(snapshotGroups.headings).to.deep.equal(['Grupuri · 2', 'Evenimente · 4'])
    expect(snapshotGroups.slots).to.deep.equal(['p-ev-1=1', 'p-ev-2=next-1', 'p-ev-3=0', 'p-ev-4=next-2'])

    cy.visit(path)
    cy.get('[data-testid="content-list"]').should('exist')
    // Retried: the site labels and shades come with /api/sites, which may answer after the items.
    cy.document().should(doc => {
      expect(tuples(doc)).to.deep.equal(snapshot)
      expect(groupMarkup(doc)).to.deep.equal(snapshotGroups)
      expect(looks(doc)).to.deep.equal(snapshotLooks)
    })
  })
}

describe('Snapshot parity — server snapshot vs SPA', () => {
  beforeEach(() => {
    stubPublicBasics()
    cy.intercept('GET', '/api/content*', { site: null, items }).as('content')
  })

  it('renders the same items on the hub', () => compare('/', null))

  it('renders the same items on a site page (per-site link overrides)', () => compare('/centru', 'centru'))
})

describe('Snapshot parity — series page (spec 15)', () => {
  const series = {
    slug: 'tineret', name: 'Tineret', description: 'Pentru tineri.', link: 'https://example.com', ctaText: null,
    coverImage: '/icons/icon-512.png', coverWidth: 512, coverHeight: 512, coverTransparent: true,
    theme: { light: { background: '#1b5e3c', text: '#f5e6c8' }, dark: { background: '#2f6b4a', text: '#ffffff' } },
  }
  const card = (id: string, data: object, extra: object = {}) =>
    ({ ...baseItem, id, type: 'card', series: ['tineret'], data: { link: `https://example.com/${id}`, ...data }, ...extra })
  const content = {
    events: [card('s-ev', { title: 'Seară de tineret', startDate: '2099-03-01' }, { exclusiveSite: 'centru' })],
    featured: [card('s-conf', { title: 'Conferință', startDate: '2099-04-01' }, { series: ['familii'], sites: ['vest'] })],
    items: [card('s-info', { title: 'Despre noi' })],
  }
  const names = [series, { ...series, slug: 'familii', name: 'Familii' }]

  /** What the page itself prints: colours, cover box and frame, sections, series named on items. */
  const page = (root: ParentNode) => {
    const wrapper = root.querySelector<HTMLElement>('[data-series-theme]')
    const cover = root.querySelector<HTMLElement>('[data-testid="series-cover"]')
    return {
      theme: Array.from(wrapper?.style ?? []).map(name => `${name}:${wrapper!.style.getPropertyValue(name)}`).sort(),
      cover: [cover?.className, cover?.style.width, cover?.style.aspectRatio, cover?.querySelector('img')?.className,
        cover?.querySelector('img')?.getAttribute('width'), cover?.querySelector('img')?.getAttribute('height')],
      sections: Array.from(root.querySelectorAll('main section')).map(s => `${s.getAttribute('data-testid')}: ${s.querySelector('h2')?.textContent}`),
      named: Array.from(root.querySelectorAll('[data-tile="series"]')).map(p => p.textContent),
    }
  }

  it('prints the same page', () => {
    stubPublicBasics()
    cy.intercept('GET', /\/api\/series(\?.*)?$/, { series: names })
    cy.intercept('GET', /\/api\/series\/tineret(\?.*)?$/, { series, ...content })
    cy.task<string>('renderSnapshot', {
      kind: 'series', path: '/serie/tineret', sites: SITES_FIXTURE.sites, languages: LANGUAGES_FIXTURE.languages,
      series, seriesContent: content, seriesNames: Object.fromEntries(names.map(s => [s.slug, s.name])),
    }).then(html => {
      const parsed = new DOMParser().parseFromString(html, 'text/html')
      const expected = page(parsed)
      expect(expected.theme).to.have.length(8)
      expect(expected.sections).to.deep.equal(['series-upcoming: Urmează', 'series-featured: Recomandate', 'series-more: Mai multe din serie'])
      expect(expected.named).to.deep.equal(['Serie: Familii'])
      cy.visit('/serie/tineret')
      cy.document().should(doc => {
        expect(page(doc)).to.deep.equal(expected)
        expect(tuples(doc)).to.deep.equal(tuples(parsed))
        expect(looks(doc).cards).to.deep.equal(looks(parsed).cards)
      })
    })
  })
})

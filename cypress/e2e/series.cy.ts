/**
 * Spec 10 — Series, public side (FR-120 – FR-122, FR-128, §6.4 / §6.4.1):
 * - hub card: series line right under the title, stretched title link, no nested links,
 *   the FR-122 reading order; title prefix stripping;
 * - series page `/serie/:slug`: header, "Urmează" and "Mai multe din serie" in the given order,
 *   resolved site labels, omitted sections, empty and not-found states, current series left out;
 * - poster / video collar variants; collapsed phone deck tiles show plain text;
 * - item page names the series; series_visit analytics.
 */
import { baseItem, isoDay, stubPublicBasics } from '../support/helpers/public'

const GG = { slug: 'girls-gathering', name: 'Girls Gathering', description: 'Seri pentru **fete**.\nÎn fiecare lună.', coverImage: '/icons/icon-512.png', link: 'https://chat.example.com/gg', ctaText: 'Intră în grupul de WhatsApp' }
const FS = { slug: 'fiicele-sarei', name: 'Fiicele Sarei', description: '', coverImage: null, link: null, ctaText: null }
const THUMB = '/icons/icon-192.png'

type Item = Record<string, unknown>

const card = (id: string, data: Record<string, unknown>, extra: Record<string, unknown> = {}): Item =>
  ({ ...baseItem, series: [], ...extra, id, type: 'card', data })
const poster = (id: string, extra: Record<string, unknown> = {}, data: Record<string, unknown> = {}): Item =>
  ({ ...baseItem, series: [], ...extra, id, type: 'poster', data: { imageUrl: THUMB, alt: `Afiș ${id}`, link: `https://example.com/${id}`, ...data } })
const video = (id: string, extra: Record<string, unknown> = {}): Item =>
  ({ ...baseItem, series: [], ...extra, id, type: 'video', data: { title: `Video ${id}`, url: 'https://youtu.be/dQw4w9WgXcQ' } })

function stubSeriesList(series = [GG, FS]) {
  cy.intercept('GET', /\/api\/series(\?.*)?$/, { series }).as('seriesList')
}

function stubSeriesPage(slug: string, body: object, statusCode = 200) {
  cy.intercept('GET', new RegExp(`/api/series/${slug}(\\?.*)?$`), { statusCode, body }).as(`series-${slug}`)
}

function visitHub(items: Item[], path = '/') {
  cy.intercept('GET', '/api/content*', { site: null, items }).as('content')
  cy.visit(path)
  cy.wait('@content')
}

/** Records the link a click would open (and stays on the page). */
function recordClicks() {
  cy.document().then(doc => {
    doc.addEventListener('click', e => {
      const a = (e.target as Element | null)?.closest('a')
      ;(doc as unknown as { lastHref?: string | null }).lastHref = a?.getAttribute('href') ?? null
      if (a?.getAttribute('target') === '_blank') e.preventDefault()
    })
  })
}
const lastHref = () => cy.document().its('lastHref')

describe('Series — hub card', () => {
  beforeEach(() => {
    stubPublicBasics()
    stubSeriesList()
  })

  it('shows the series under the title; a click on it opens the series page, elsewhere the card link', () => {
    stubSeriesPage('girls-gathering', { series: GG, events: [], items: [] })
    visitHub([card('c1', { title: 'O seară de închinare', description: 'Vino cu prietenele.', link: 'https://example.com/c1' }, { series: ['girls-gathering'] })])

    cy.get('article[data-item-id="c1"]').within(() => {
      cy.get('h2').next().should('match', 'p[data-tile="series"]')
        .and('contain.text', 'Girls Gathering')
      cy.get('[data-tile="series"] .sr-only').should('have.text', 'Serie: ')
      // The heading holds the title alone.
      cy.get('h2').should('have.text', 'O seară de închinare')
      cy.get('h2 > a.betel-stretched-link').should('have.attr', 'href', 'https://example.com/c1')
    })
    cy.get('a a').should('not.exist')
    cy.get('article[data-item-id="c1"]').parents('a').should('have.length', 0)

    // The series link is a tap target of at least 24 px and sits above the stretched link.
    cy.get('[data-tile="series"] a').should($a => {
      expect($a[0].getBoundingClientRect().height).to.be.at.least(24)
      const r = $a[0].getBoundingClientRect()
      expect($a[0].ownerDocument.elementFromPoint(r.left + 4, r.top + r.height / 2)).to.equal($a[0])
    })

    // Elsewhere on the card (the stretched ::after is on top there): the card's link.
    recordClicks()
    cy.get('article[data-item-id="c1"]').click('bottomLeft')
    lastHref().should('equal', 'https://example.com/c1')
    cy.location('pathname').should('equal', '/')

    cy.get('[data-tile="series"] a').should('have.attr', 'href', '/serie/girls-gathering').click()
    cy.location('pathname').should('equal', '/serie/girls-gathering')
    cy.get('[data-testid="series-name"]').should('have.text', 'Girls Gathering')
  })

  it('reads title → series → location → date · time → site → description → CTA', () => {
    visitHub([card('c2', {
      title: 'Seară de rugăciune', startDate: '2099-03-01', startTime: '19:30', location: 'Sala mare',
      description: 'Descriere', link: 'https://example.com/c2', cta: 'Detalii',
    }, { series: ['girls-gathering', 'fiicele-sarei'], sites: ['centru'] })])

    // Retries until every row is there (the series names and sites load separately).
    cy.get('article[data-item-id="c2"]').should($article => {
      const article = $article[0]
      const order = [
        article.querySelector('h2'),
        article.querySelector('[data-tile="series"]'),
        article.querySelector('[data-testid="event-location"]'),
        article.querySelector('time')?.closest('p') ?? null,
        article.querySelector('[data-testid="site-label"]'),
        article.querySelector('[data-tile="desc"]'),
        Array.from(article.querySelectorAll('span')).find(s => s.textContent === 'Detalii'),
      ]
      order.forEach(el => expect(el, 'row present').to.exist)
      for (let i = 1; i < order.length; i++) {
        expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `row ${i}`).to.be.greaterThan(0)
      }
    })
    // Two series, joined by a muted middle dot.
    cy.get('[data-tile="series"]').should('contain.text', 'Girls Gathering · Fiicele Sarei')
    cy.get('[data-tile="series"] a').should('have.length', 2)
  })

  it('a link in the description opens itself, above the card link', () => {
    visitHub([card('c1', { title: 'Seară', description: 'Detalii pe [site](https://example.com/detalii).', link: 'https://example.com/c1' })])
    cy.get('article[data-item-id="c1"] [data-tile="desc"] a').should($a => {
      const r = $a[0].getBoundingClientRect()
      const hit = $a[0].ownerDocument.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      expect(hit).to.equal($a[0])
    })
  })

  it('a card with only a title shows just the title, without a link overlay', () => {
    visitHub([card('c3', { title: 'Doar titlu' })])
    cy.get('article[data-item-id="c3"]').should('not.have.class', 'betel-card-link').within(() => {
      cy.get('a').should('not.exist')
      cy.get('[data-tile="series"]').should('not.exist')
    })
  })

  it('unknown or unpublished slugs render nothing', () => {
    visitHub([card('c4', { title: 'Fără serie cunoscută' }, { series: ['nu-exista'] })])
    cy.wait('@seriesList')
    cy.get('[data-tile="series"]').should('not.exist')
  })

  it('strips a leading series name from the title on the hub, keeps it whole on that series page', () => {
    const item = card('c5', { title: 'Fiicele Sarei: O femeie după inima Lui', link: 'https://example.com/c5' }, { series: ['fiicele-sarei'] })
    stubSeriesPage('fiicele-sarei', { series: FS, events: [], items: [item] })
    visitHub([item])
    cy.wait('@seriesList')
    cy.get('article[data-item-id="c5"] h2').should('have.text', 'O femeie după inima Lui')

    cy.get('[data-tile="series"] a').click()
    cy.get('[data-testid="series-more"] article[data-item-id="c5"] h3').should('have.text', 'Fiicele Sarei: O femeie după inima Lui')
    // The current series is not repeated on its own page.
    cy.get('[data-testid="series-more"] [data-tile="series"]').should('not.exist')
  })

  it('names the series in the selected language', () => {
    cy.intercept('GET', '/api/series?locale=en', { series: [{ ...GG, name: 'Girls Gathering EN' }] }).as('seriesEn')
    cy.intercept('GET', '/api/content*', { site: null, items: [card('c6', { title: 'Worship night' }, { series: ['girls-gathering'] })] }).as('content')
    cy.visit('/', { onBeforeLoad(win) { win.localStorage.setItem('betel-lang', 'en') } })
    cy.wait('@seriesEn')
    cy.get('[data-tile="series"]').should('contain.text', 'Girls Gathering EN')
  })
})

describe('Series — page', () => {
  const events = [
    card('e1', { title: 'Întâlnirea de martie', startDate: '2099-03-01', link: 'https://example.com/e1' }, { exclusiveSite: 'centru', series: ['girls-gathering'] }),
    card('e2', { title: 'Întâlnirea de aprilie', startDate: '2099-04-01' }, { sites: ['vest'], series: ['girls-gathering', 'fiicele-sarei'] }),
    card('e3', { title: 'Întâlnirea de mai', startDate: '2099-05-01' }, { sites: ['centru', 'vest'], series: ['girls-gathering'] }),
  ]
  const items = [
    poster('i1', { sites: ['centru'], series: ['girls-gathering'] }),
    { ...baseItem, id: 'i2', type: 'richtext', series: ['girls-gathering'], data: { title: 'Despre serie', body: 'Text' } },
    video('i3', { series: ['girls-gathering'] }),
  ]

  beforeEach(() => {
    stubPublicBasics()
    stubSeriesList()
  })

  it('shows the header, then the upcoming events and the other items in the given order, each with its own site', () => {
    stubSeriesPage('girls-gathering', { series: GG, events, items })
    cy.visit('/serie/girls-gathering')

    cy.get('[data-testid="series-header"]').within(() => {
      cy.get('[data-testid="series-cover"] img').should('have.attr', 'src', GG.coverImage)
      cy.get('[data-testid="series-name"]').should('have.text', 'Girls Gathering')
      cy.get('[data-testid="series-description"] strong').should('have.text', 'fete')
      cy.get('[data-testid="series-description"] p').should('have.length', 2)
      cy.get('[data-testid="series-cta"]').should('have.text', 'Intră în grupul de WhatsApp')
        .and('have.attr', 'href', GG.link).and('have.attr', 'target', '_blank')
    })
    cy.title().should('match', /^Girls Gathering – /)

    // No hero: a slim back link, the series name as the only <h1>, the brand at the bottom.
    cy.get('[data-testid="hero-subtitle"]').should('not.exist')
    cy.get('h1').should('have.length', 1).and('have.attr', 'data-testid', 'series-name')
    cy.get('[data-testid="series-nav"]').then($nav => {
      expect($nav[0].getBoundingClientRect().height, 'slim top bar').to.be.lessThan(60)
    })
    cy.get('[data-testid="series-cover"]').then($cover => {
      expect($cover[0].getBoundingClientRect().top, 'cover near the top').to.be.lessThan(90)
    })
    cy.get('[data-testid="brand-signoff"]').should('contain', 'BISERICA').then($brand => {
      const main = Cypress.$('main')[0]
      const footer = Cypress.$('footer')[0]
      expect(main.compareDocumentPosition($brand[0]) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0)
      expect($brand[0].compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0)
    })

    cy.get('[data-testid="series-upcoming"] h2').should('have.text', 'Urmează')
    cy.get('[data-testid="series-more"] h2').should('have.text', 'Mai multe din serie')
    cy.get('[data-testid="series-upcoming"]').then($s => {
      const $more = Cypress.$('[data-testid="series-more"]')
      expect($s[0].compareDocumentPosition($more[0]) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0)
    })
    cy.get('[data-testid="series-upcoming"] article[data-item-id]').then($a => {
      expect($a.toArray().map(a => a.getAttribute('data-item-id'))).to.deep.equal(['e1', 'e2', 'e3'])
    })
    cy.get('[data-testid="series-more"] article[data-item-id]').then($a => {
      expect($a.toArray().map(a => a.getAttribute('data-item-id'))).to.deep.equal(['i1', 'i2', 'i3'])
    })

    // Site label: the single resolvable site (exclusive, or one sites[] entry), else none.
    cy.get('article[data-item-id="e1"] [data-testid="site-label"]').should('have.text', 'Betel Centru')
    cy.get('article[data-item-id="e2"] [data-testid="site-label"]').should('have.text', 'Betel Vest')
    cy.get('article[data-item-id="e3"] [data-testid="site-label"]').should('not.exist')
    cy.get('article[data-item-id="i1"] [data-testid="media-collar"] [data-testid="site-label"]').should('have.text', 'Betel Centru')

    // The current series is left out; another one still shows.
    cy.get('article[data-item-id="e1"] [data-tile="series"]').should('not.exist')
    cy.get('article[data-item-id="e2"] [data-tile="series"]').should('have.text', 'Serie: Fiicele Sarei')
    cy.get('article[data-item-id="i1"] [data-testid="media-collar"] [data-tile="series"]').should('not.exist')
    cy.get('article[data-item-id="i3"] [data-testid="media-collar"]').should('not.exist')

    // The footer shows the addresses of the sites of the upcoming Event rich results.
    cy.get('footer').should('contain.text', 'Str. Centrală 1')
  })

  it('omits a section without items and uses the default button text', () => {
    stubSeriesPage('girls-gathering', { series: { ...GG, ctaText: null }, events: [], items })
    cy.visit('/serie/girls-gathering')
    cy.get('[data-testid="series-more"]').should('exist')
    cy.get('[data-testid="series-upcoming"]').should('not.exist')
    cy.get('[data-testid="series-empty"]').should('not.exist')
    cy.get('[data-testid="series-cta"]').should('have.text', 'Află mai multe')
  })

  it('shows the description and the empty message when nothing is published', () => {
    stubSeriesPage('fiicele-sarei', { series: { ...FS, description: 'O serie pentru femei.' }, events: [], items: [] })
    cy.visit('/serie/fiicele-sarei')
    cy.get('[data-testid="series-description"]').should('contain.text', 'O serie pentru femei.')
    cy.get('[data-testid="series-cover"]').should('not.exist')
    cy.get('[data-testid="series-cta"]').should('not.exist')
    cy.get('[data-testid="series-upcoming"]').should('not.exist')
    cy.get('[data-testid="series-more"]').should('not.exist')
    cy.get('[data-testid="series-empty"]').should('contain.text', 'Nu este nimic publicat momentan în această serie.')
  })

  it('renders a heading in the description below the page h1', () => {
    stubSeriesPage('fiicele-sarei', { series: { ...FS, description: '# Detalii\nO serie pentru femei.' }, events: [], items: [] })
    cy.visit('/serie/fiicele-sarei')
    cy.get('[data-testid="series-description"] h2').should('have.text', 'Detalii')
    cy.get('h1').should('have.length', 1).and('have.attr', 'data-testid', 'series-name')
  })

  it('shows the not-found state for an unknown or draft slug', () => {
    stubSeriesPage('nu-exista', { error: 'not found' }, 404)
    cy.visit('/serie/nu-exista')
    cy.get('[data-testid="series-not-found"]').should('contain.text', 'Seria nu a fost găsită.')
    cy.get('[data-testid="series-header"]').should('not.exist')
    cy.title().should('contain', 'Seria nu a fost găsită')
  })

  it('goes back to the hub in the remembered site view', () => {
    stubSeriesPage('girls-gathering', { series: GG, events: [], items: [] })
    cy.intercept('GET', '/api/content*', { site: 'vest', items: [] })
    cy.visit('/serie/girls-gathering', { onBeforeLoad(win) { win.localStorage.setItem('betel-site', 'vest') } })
    cy.get('[data-testid="series-back-link"]').should('have.attr', 'href', '/vest')
      .and('contain.text', 'Înapoi la pagina principală').click()
    cy.location('pathname').should('equal', '/vest')
  })

  it('records one series_visit per series per 30 minutes, with the remembered site', () => {
    stubSeriesPage('girls-gathering', { series: GG, events: [], items: [] })
    const visit = () => cy.visit('/serie/girls-gathering', {
      onBeforeLoad(win) {
        Object.defineProperty(win.navigator, 'webdriver', { get: () => false, configurable: true })
        win.localStorage.setItem('betel-site', 'centru')
      },
    })
    visit()
    cy.wait('@events').its('request.body').should('deep.equal', { type: 'series_visit', site: 'centru', url: '/serie/girls-gathering' })
    cy.window().then(win => expect(win.localStorage.getItem('betel-track-series-girls-gathering')).to.match(/^\d+$/))

    cy.intercept('POST', '/api/events', cy.spy().as('again'))
    visit()
    cy.get('[data-testid="series-name"]').should('be.visible')
    cy.get('@again').should('not.have.been.called')
  })
})

describe('Series — poster and video collar', () => {
  beforeEach(() => {
    stubPublicBasics()
    stubSeriesList()
  })

  it('a poster with series and site: collar under the image, outside the link', () => {
    stubSeriesPage('girls-gathering', { series: GG, events: [], items: [] })
    visitHub([poster('p1', { sites: ['centru'], series: ['girls-gathering'] })])
    cy.get('article[data-item-id="p1"]').should('have.class', 'theme-card')
    cy.get('article[data-item-id="p1"] > a').should('have.attr', 'href', 'https://example.com/p1').find('img').should('exist')
    cy.get('article[data-item-id="p1"] > a [data-testid="media-collar"]').should('not.exist')
    cy.get('article[data-item-id="p1"] > [data-testid="media-collar"]').should('have.attr', 'data-collar', 'both').within(() => {
      cy.get('[data-tile="series"]').should('contain.text', 'Girls Gathering')
      cy.get('[data-testid="site-label"]').should('have.text', 'Betel Centru')
    })
    // Collar right under the image, series left / site right on one line.
    cy.get('article[data-item-id="p1"]').then($article => {
      const img = $article[0].querySelector('img')!.getBoundingClientRect()
      const collar = $article[0].querySelector('[data-testid="media-collar"]')!.getBoundingClientRect()
      expect(Math.abs(collar.top - img.bottom)).to.be.lessThan(1.5)
      const series = $article[0].querySelector('[data-tile="series"]')!.getBoundingClientRect()
      const site = $article[0].querySelector('[data-testid="site-label"]')!.getBoundingClientRect()
      expect(site.left).to.be.greaterThan(series.right)
    })
    cy.get('a a').should('not.exist')

    recordClicks()
    cy.get('article[data-item-id="p1"] img').click()
    lastHref().should('equal', 'https://example.com/p1')

    cy.get('[data-testid="media-collar"] [data-tile="series"] a').should('have.attr', 'href', '/serie/girls-gathering').click()
    cy.location('pathname').should('equal', '/serie/girls-gathering')
  })

  it('a poster with only a series, only a site, or neither', () => {
    visitHub([
      poster('p2', { series: ['girls-gathering'] }),
      poster('p3', { sites: ['vest'] }, { link: undefined }),
      poster('p4'),
    ])
    cy.get('article[data-item-id="p2"] [data-testid="media-collar"]').should('have.attr', 'data-collar', 'series')
      .and('have.css', 'box-shadow', 'none')
      .find('[data-testid="site-label"]').should('not.exist')
    // With a site: an 8px bar in the site's accent on the collar's left edge.
    cy.get('article[data-item-id="p3"] [data-testid="media-collar"]').should($collar => {
      const css = getComputedStyle($collar[0])
      expect(css.boxShadow).to.match(/8px 0px 0px 0px inset/)
      expect(css.boxShadow).to.not.match(/^rgba\(0, 0, 0, 0\)/)
      expect(parseFloat(css.paddingLeft)).to.be.at.least(20)
    })
    cy.get('article[data-item-id="p3"] [data-testid="media-collar"]').should('have.attr', 'data-collar', 'site')
      .within(() => {
        cy.get('[data-tile="series"]').should('not.exist')
        cy.get('[data-testid="site-label"]').should('have.text', 'Betel Vest')
      })
    cy.get('article[data-item-id="p4"]').should('not.have.class', 'theme-card')
      .find('[data-testid="media-collar"]').should('not.exist')
    // Site views show no site label, as before: a site-only poster loses its collar.
    cy.intercept('GET', '/api/content*', { site: 'vest', items: [poster('p3', { sites: ['vest'] })] }).as('vest')
    cy.visit('/vest')
    cy.wait('@vest')
    cy.get('article[data-item-id="p3"] [data-testid="media-collar"]').should('not.exist')
  })

  it('a video: title above, collar under the player in one frame, and its variants', () => {
    visitHub([
      video('v1', { sites: ['centru'], series: ['girls-gathering'] }),
      video('v2', { series: ['fiicele-sarei'] }),
      video('v3', { sites: ['vest'] }),
      video('v4'),
    ])
    cy.get('article[data-item-id="v1"] > h2').should('have.text', 'Video v1')
    cy.get('article[data-item-id="v1"] > .betel-media-frame > div > iframe').should('exist')
    cy.get('article[data-item-id="v1"] > .betel-media-frame > [data-testid="media-collar"]').should('have.attr', 'data-collar', 'both')
    cy.get('article[data-item-id="v2"] [data-testid="media-collar"]').should('have.attr', 'data-collar', 'series')
    cy.get('article[data-item-id="v3"] [data-testid="media-collar"]').should('have.attr', 'data-collar', 'site')
    cy.get('article[data-item-id="v4"]').within(() => {
      cy.get('.betel-media-frame').should('not.exist')
      cy.get('[data-testid="media-collar"]').should('not.exist')
      cy.get('iframe').should('exist')
    })
  })

  it('stacks series and site on a narrow column with two series', () => {
    cy.viewport(360, 740)
    visitHub([poster('p5', { sites: ['centru'], series: ['girls-gathering', 'fiicele-sarei'] })])
    // The series line and the site label appear once series names and sites have loaded,
    // possibly in separate renders: retry the whole check until both are there.
    cy.get('article[data-item-id="p5"]').should($article => {
      const seriesEl = $article[0].querySelector('[data-tile="series"]')
      const siteEl = $article[0].querySelector('[data-testid="site-label"]')
      expect(seriesEl, 'series line').to.exist
      expect(siteEl, 'site label').to.exist
      const series = seriesEl!.getBoundingClientRect()
      const site = siteEl!.getBoundingClientRect()
      expect(site.top).to.be.at.least(series.bottom - 1)
      expect(Math.abs(site.left - series.left)).to.be.lessThan(2)
      expect($article[0].scrollWidth).to.be.at.most($article[0].clientWidth)
    })
  })
})

describe('Series — phone deck tiles (regression)', () => {
  const G = { groupId: 'g', groupTitle: 'Serii' }

  beforeEach(() => {
    stubPublicBasics()
    stubSeriesList()
    cy.viewport(375, 812)
  })

  it('in a collapsed deck the series is plain text; it becomes a link once the group is expanded', () => {
    visitHub([
      card('T1', { title: 'Un titlu foarte lung care s-ar întinde pe mai multe rânduri în dală', startDate: isoDay(3), thumbnail: THUMB, link: 'https://example.com/T1' }, { ...G, series: ['girls-gathering'], pinnedInGroup: true }),
      poster('T2', { ...G, series: ['girls-gathering'], sites: ['centru'] }),
      card('T3', { title: 'Al treilea', startDate: isoDay(5), link: 'https://example.com/T3' }, { ...G }),
      card('T4', { title: 'Al patrulea', startDate: isoDay(6) }, { ...G }),
    ])
    cy.wait('@seriesList')
    cy.get('section#serii').should('have.attr', 'data-preview', 'hand')
    cy.get('section#serii [data-tile="series"]').should('have.length', 2).each($p => {
      expect($p.find('a')).to.have.length(0)
      expect($p.find('.betel-series-name')).to.have.length(1)
    })
    // One ellipsised line under a title clamped at 2 lines.
    cy.get('[data-item-id="T1"] [data-tile="series"]').should('be.visible')
      .and('have.css', 'white-space', 'nowrap').and('have.css', 'text-overflow', 'ellipsis')
    cy.get('[data-item-id="T1"] [data-tile="title"]').should('have.css', '-webkit-line-clamp', '2')
    cy.get('[data-item-id="T3"] [data-tile="title"]').should('have.css', '-webkit-line-clamp', '3')
    // The poster tile keeps its collar; the site name is hidden there.
    cy.get('[data-item-id="T2"] [data-testid="media-collar"] [data-testid="site-label"]').should('not.be.visible')
    // The top tile's own link still opens the item.
    cy.get('[data-item-id="T1"]').closest('li').should('have.attr', 'data-slot', '0')
    cy.get('[data-item-id="T1"] h3 > a').should('have.attr', 'href', 'https://example.com/T1')

    cy.contains('button', 'Vezi toate · 4').click()
    cy.get('section#serii').should('have.attr', 'data-preview', 'open')
    cy.get('section#serii [data-tile="series"] a[href="/serie/girls-gathering"]').should('have.length', 2)
  })

  it('a text-only card tile still shows its description under a series', () => {
    visitHub(['1', '2', '3', '4'].map(n => card(`N${n}`, {
      title: `Implicare ${n}`,
      description: 'Completează acest formular, iar cineva te va contacta.',
    }, { ...G, series: ['fiicele-sarei'] })))
    cy.wait('@seriesList')
    cy.get('[data-item-id="N1"] [data-tile="series"]').should('be.visible').find('a').should('not.exist')
    cy.get('[data-item-id="N1"] [data-tile="desc"]').should('be.visible')
  })

  it('on desktop the series in a group are links', () => {
    cy.viewport(1280, 900)
    visitHub(['1', '2', '3', '4'].map(n => card(`D${n}`, { title: `Desktop ${n}` }, { ...G, series: ['girls-gathering'] })))
    cy.get('[data-item-id="D1"] [data-tile="series"] a').should('have.attr', 'href', '/serie/girls-gathering')
  })
})

describe('Series — item page', () => {
  beforeEach(() => {
    stubPublicBasics()
    stubSeriesList()
  })

  it('names the series and the single resolvable site of the item', () => {
    const item = card('it1', { title: 'Girls Gathering — Seara de rugăciune', startDate: '2099-03-01' }, { exclusiveSite: 'vest', series: ['girls-gathering'] })
    cy.intercept('GET', '/api/content/it1*', { item }).as('item')
    cy.visit('/i/it1')
    cy.wait('@item')
    cy.get('article[data-item-id="it1"]').within(() => {
      cy.get('h2').should('have.text', 'Seara de rugăciune')
      cy.get('[data-tile="series"] a').should('have.attr', 'href', '/serie/girls-gathering')
      cy.get('[data-testid="site-label"]').should('have.text', 'Betel Vest')
    })
  })
})

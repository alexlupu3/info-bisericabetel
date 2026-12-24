/**
 * Spec 15 — series form: "Culori proprii" (FR-142), "Recomandate" (FR-143) and the cover preview (FR-139).
 */
import { contentItem, stubAdmin, visitAdmin } from '../support/helpers/admin'

const base = {
  id: 's1', slug: 'tineret', name: 'Tineret', description: '', coverImage: null as string | null, coverWidth: null, coverHeight: null,
  coverTransparent: false, theme: null as object | null, link: null, ctaText: null, state: 'draft', firstPublishedAt: null,
  createdAt: '', updatedAt: '', itemCount: 0, upcomingCount: 0, assignmentCount: 0, featuredItemIds: [] as string[],
}

function edit(extra: Partial<typeof base> = {}, items: object[] = []) {
  stubAdmin({ items })
  const s = { ...base, ...extra }
  cy.intercept('GET', '/api/admin/series', { series: [s] })
  cy.intercept('GET', '/api/admin/series/s1/translations', { translations: [] })
  cy.intercept('PATCH', '/api/admin/series/s1', req => req.reply({ ...s, ...req.body })).as('patch')
  visitAdmin('/admin/series')
  cy.get('[data-testid="series-edit-s1"]').click()
}
const field = (name: string) => cy.get(`[data-testid="series-theme-${name}"]`)
const fill = (name: string, value: string) => field(name).focus().invoke('select').type(value)
const save = () => cy.get('[data-testid="series-submit-btn"]').click()

describe('Series form — colours', () => {
  it('proposes the dark colours, keeps them once edited, and saves only the theme', () => {
    edit()
    cy.get('[data-testid="series-theme-light"]').should('not.exist')
    cy.get('[data-testid="series-theme-switch"]').click()
    fill('light-background', '#1B5E3C')
    fill('light-text', '#f5e6c8')
    field('dark-text').should('have.value', '#f5e6c8')
    field('dark-background').invoke('val').then(proposed => {
      expect(proposed).to.match(/^#[0-9a-f]{6}$/).and.not.equal('#1b5e3c')
      fill('dark-background', '#000000')
      fill('light-background', '#1b2a49')
      field('dark-background').should('have.value', '#000000')
      fill('light-background', '#1b5e3c')
      cy.get('[data-testid="series-theme-propose"]').click()
      field('dark-background').should('have.value', proposed)
      save()
      cy.wait('@patch').its('request.body').should('deep.equal', {
        theme: { light: { background: '#1b5e3c', text: '#f5e6c8' }, dark: { background: proposed, text: '#f5e6c8' } },
      })
    })
  })

  it('explains a failing colour, blocks saving, and offers the closest one', () => {
    edit()
    cy.get('[data-testid="series-theme-switch"]').click()
    fill('dark-background', '#1b2a49')
    field('dark-background-error').should('contain', 'prea apropiat de culoarea cardurilor')
    field('dark-background').should('have.attr', 'aria-invalid', 'true')
    save()
    cy.get('[data-testid="series-form-error"]').should('contain', 'modul întunecat')
    cy.get('@patch.all').should('have.length', 0)
    field('dark-background-fix').click()
    field('dark-background').should('have.value', '#202e4d')
    cy.get('[data-testid^="series-theme-"][data-testid$="-error"]').should('have.length.at.most', 1)
    cy.get('body').then($b => { if ($b.find('[data-testid="series-theme-dark-text-fix"]').length) field('dark-text-fix').click() })
    cy.get('[data-testid^="series-theme-"][data-testid$="-error"]').should('not.exist')
    save()
    cy.wait('@patch').its('request.body.theme.dark.background').should('eq', '#202e4d')
  })

  it('a half-typed colour is an error without a suggestion', () => {
    edit()
    cy.get('[data-testid="series-theme-switch"]').click()
    fill('light-background', '#12')
    field('light-background-error').should('contain', '#rrggbb')
    field('light-background-fix').should('not.exist')
  })

  it('turning the switch off clears the theme; the cover preview is whole, on the theme\'s background', () => {
    edit({
      coverImage: '/icons/icon-512.png',
      theme: { light: { background: '#1b5e3c', text: '#f5e6c8' }, dark: { background: '#2f6b4a', text: '#ffffff' } },
    })
    cy.get('html').invoke('attr', 'data-theme').then(mode => {
      cy.get('[data-testid="series-cover-input"]').should('have.css', 'opacity', '1').and('have.css', 'object-fit', 'fill')
        .parent().should('have.css', 'background-color', mode === 'dark' ? 'rgb(47, 107, 74)' : 'rgb(27, 94, 60)')
    })
    cy.get('[data-testid="series-theme-switch"]').click()
    save()
    cy.wait('@patch').its('request.body').should('deep.equal', { theme: null })
  })
})

describe('Series form — featured content', () => {
  const items = [
    contentItem('conf', 'Conferința națională', { state: 'published', data: { title: 'Conferința națională', startDate: '2099-05-12' } }),
    contentItem('draft', 'Conferință de tineret'),
    contentItem('member', 'Conferința seriei', { state: 'published', seriesIds: ['s1'] }),
    contentItem('ended', 'Conferința veche', { state: 'published', data: { title: 'Conferința veche', startDate: '2020-01-01' } }),
    contentItem('info', 'Donații', { state: 'published' }),
  ]

  it('searches without diacritics, offers what can be featured, adds and removes', () => {
    edit({ featuredItemIds: ['info'] }, items)
    cy.get('[data-testid="series-featured-item-info"]').should('contain', 'Donații')
    cy.get('[data-testid="series-featured-search"]').type('nationala')
    cy.get('[data-testid="series-featured-results"] li').should('have.length', 1)
    cy.get('[data-testid="series-featured-search"]').clear().type('conferinta')
    cy.get('[data-testid="series-featured-results"] li').should('have.length', 2)
    cy.get('[data-testid="series-featured-results"]').should('contain', 'Card · 12 mai 2099').and('contain', 'ciornă')
      .and('not.contain', 'Conferința seriei').and('not.contain', 'Conferința veche')
    cy.get('[data-testid="series-featured-add-conf"]').click()
    cy.get('[data-testid="series-featured-item-conf"]').should('exist')
    cy.focused().should('have.attr', 'data-testid', 'series-featured-search')
    cy.get('[data-testid="series-featured-remove-info"]').click()
    cy.get('[data-testid="series-featured-item-info"]').should('not.exist')
    save()
    cy.wait('@patch').its('request.body').should('deep.equal', { featuredItemIds: ['conf'] })
  })

  it('stops at 12 and says so; an API error is shown in Romanian', () => {
    const many = Array.from({ length: 13 }, (_, i) => contentItem(`n${i}`, `Element ${i}`, { state: 'published' }))
    edit({ featuredItemIds: many.slice(0, 11).map(i => i.id) }, many)
    cy.intercept('PATCH', '/api/admin/series/s1', { statusCode: 400, body: { error: 'unknown featured item' } }).as('refused')
    cy.get('[data-testid="series-featured-search"]').type('element 1')
    cy.get('[data-testid="series-featured-add-n11"]').click()
    cy.get('[data-testid="series-featured-status"]').should('contain', 'Ai ales deja 12')
    cy.get('[data-testid="series-featured-results"]').should('not.exist')
    save()
    cy.wait('@refused')
    cy.get('[data-testid="series-form-error"]').should('contain', 'nu mai există')
  })
})

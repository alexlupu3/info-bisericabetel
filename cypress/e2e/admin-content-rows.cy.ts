/// <reference types="cypress" />
/**
 * The Content page's rows and group headers (spec 14, FR-138): state, expiry and sites as text at
 * every width, group summaries, touch targets, long names, the draft edge and the drag preview.
 */
import { countLabel } from '../../packages/app/src/admin/labels'
import { contentItem, group, stubAdmin, visitAdmin } from '../support/helpers/admin'

const LONG = 'Conferința națională de tineret „Rădăcini adânci” — înscrieri, program detaliat și informații despre cazare'
const UNBROKEN = 'https://example.com/' + 'foarte-lung'.repeat(20)

const ITEMS = [
  contentItem('live', LONG, { state: 'published', sites: ['centru', 'vest'], data: { title: LONG, startDate: '2020-01-01' } }),
  contentItem('draft', 'Colectă', { orderPosition: 1 }),
  contentItem('old', 'Anunț vechi', { orderPosition: 2, state: 'archived' }),
  contentItem('only', UNBROKEN, { orderPosition: 3, state: 'published', type: 'video', exclusiveSite: 'vest', data: { url: UNBROKEN } }),
  contentItem('in-1', LONG, { groupId: 'g', sites: ['centru', 'vest'] }),
  contentItem('in-2', 'Tabără', { groupId: 'g', orderPosition: 1, state: 'published', pinnedInGroup: true }),
]
const GROUPS = [
  group('g', 'Tabere de vară pentru copii, adolescenți și familii', { orderPosition: 4, sites: ['vest'] }),
  group('empty', 'Resurse', { orderPosition: 5 }),
]
const byId = (id: string) => cy.get(`[data-testid="${id}"]`)

function visit(width: number) {
  cy.viewport(width, 800)
  stubAdmin({ items: ITEMS, groups: GROUPS })
  // The colours below are the light theme's, whatever the computer's own setting.
  visitAdmin('/admin/content', { theme: 'light' })
  byId('content-row-live').should('be.visible')
}

describe('Romanian counts', () => {
  it('uses the singular, the plural and "de"', () => {
    const count = (n: number) => countLabel(n, 'element', 'elemente')
    expect([0, 1, 2, 19, 20, 21, 100, 101, 119, 120].map(count)).to.deep.equal([
      '0 elemente', '1 element', '2 elemente', '19 elemente', '20 de elemente', '21 de elemente',
      '100 de elemente', '101 elemente', '119 elemente', '120 de elemente',
    ])
    expect(countLabel(20, 'ciornă', 'ciorne')).to.eq('20 de ciorne')
  })
})

for (const width of [320, 375, 1280]) {
  describe(`Content rows at ${width} px`, () => {
    beforeEach(() => visit(width))

    it('say state, expiry and sites in visible Romanian text', () => {
      byId('content-state-live').should('be.visible').and('have.text', 'Publicat')
      byId('content-state-draft').should('be.visible').and('have.text', 'Ciornă')
      byId('content-state-old').should('be.visible').and('have.text', 'Arhivat')
      byId('past-badge-live').should('be.visible').and('have.text', 'Expirat')
      byId('past-badge-draft').should('not.exist')
      byId('content-row-live').contains('span', 'Centru').should('be.visible')
      byId('content-row-live').contains('span', 'Vest').should('be.visible')
      byId('exclusive-badge-vest').should('be.visible').and('have.text', 'Exclusiv Vest')
    })

    it('group headers summarise their items, open or closed', () => {
      byId('content-row-in-1').should('not.exist')
      byId('group-summary-g').should('be.visible').and('contain', '2 elemente').and('contain', '1 ciornă').and('contain', 'Vest')
      byId('group-summary-empty').should('contain', '0 elemente').and('not.contain', 'ciorn')
      byId('collapse-toggle-g').click()
      byId('content-row-in-1').should('be.visible')
      byId('group-summary-g').should('be.visible').and('contain', '2 elemente')
    })

    it('fit very long names without sideways overflow', () => {
      byId('collapse-toggle-g').click()
      byId('content-row-in-1').should('be.visible')
      cy.document().should(doc => {
        for (const row of Array.from(doc.querySelectorAll<HTMLElement>('.admin-row'))) {
          const label = row.dataset.testid ?? 'group header'
          expect(row.scrollWidth, `${label} content`).to.be.at.most(row.clientWidth)
          const box = row.getBoundingClientRect()
          expect(box.right, `${label} right edge`).to.be.at.most(width)
          for (const button of Array.from(row.querySelectorAll('button'))) {
            expect(button.getBoundingClientRect().right, `${label} button`).to.be.at.most(box.right)
          }
        }
      })
    })

    if (width < 640) {
      it('every control answers to a touch target of at least 40 px', () => {
        byId('collapse-toggle-g').click()
        byId('content-row-in-1').should('be.visible')
        for (const id of [
          'drag-handle-draft', 'publish-toggle-draft', 'item-menu-trigger-draft', 'content-name-draft',
          'drag-handle-in-1', 'pin-toggle-in-1', 'publish-toggle-in-1', 'item-menu-trigger-in-1',
          'collapse-toggle-g', 'group-name-g', 'group-sort-chronological-g', 'group-add-content-g', 'group-menu-trigger-g',
        ]) {
          byId(id).should($el => {
            const el = $el[0]
            // Away from the floating menu button at the bottom.
            el.scrollIntoView({ block: 'center' })
            const { left, right, top, bottom } = el.getBoundingClientRect()
            const x = (left + right) / 2
            const y = (top + bottom) / 2
            // What a finger hits 19.5 px from the centre in each direction is still this control.
            for (const [dx, dy] of [[-19.5, 0], [19.5, 0], [0, -19.5], [0, 19.5]]) {
              const hit = el.ownerDocument.elementFromPoint(x + dx, y + dy)
              expect(el.contains(hit), `${id} at ${dx}, ${dy}`).to.eq(true)
            }
          })
        }
      })
    }
  })
}

describe('Rows that are not live', () => {
  const edge = (el: Element) => getComputedStyle(el, '::before')

  it('carry a painted dashed edge and a muted name; published rows do not', () => {
    visit(1280)
    byId('content-row-draft').should($row => {
      expect(edge($row[0]).width).to.eq('3px')
      expect(edge($row[0]).backgroundImage).to.contain('rgb(161, 92, 0)') // --warning, light
      expect(getComputedStyle($row[0]).borderLeftWidth).to.eq('0px')
    })
    byId('content-row-old').should($row => expect(edge($row[0]).backgroundImage).to.contain('rgb(98, 98, 106)'))
    byId('content-row-live').should($row => expect(edge($row[0]).content).to.eq('none'))
    byId('content-name-draft').should('have.css', 'color', 'rgb(98, 98, 106)')
    byId('content-name-live').should('have.css', 'color', 'rgb(17, 17, 19)')
  })

  it('keep the edge beside the after-save highlight', () => {
    visit(1280)
    cy.intercept('PATCH', '/api/admin/content/draft', { ...ITEMS[1] })
    byId('content-name-draft').click()
    byId('create-submit-btn').click()
    byId('content-row-draft').should('have.attr', 'data-highlight', 'true').should($row => {
      expect(edge($row[0]).left).to.eq('5px')
      expect(edge($row[0]).width).to.eq('3px')
    })
  })
})

describe('Drag preview', () => {
  it('shows the name and the same facts as the row', () => {
    visit(1280)
    byId('drag-handle-draft').then($handle => {
      const { left, top } = $handle[0].getBoundingClientRect()
      const at = (y: number) => ({ clientX: left + 8, clientY: top + 8 + y, button: 0, isPrimary: true, pointerId: 1, force: true, eventConstructor: 'PointerEvent' })
      cy.wrap($handle).trigger('pointerdown', at(0))
      cy.document().trigger('pointermove', at(4)).trigger('pointermove', at(12))
      byId('drag-preview').should('be.visible').and('contain', 'Colectă').and('contain', 'Ciornă')
      cy.document().trigger('pointerup', at(0))
      byId('drag-preview').should('not.exist')
    })
  })
})

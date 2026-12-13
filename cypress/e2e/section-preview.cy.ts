/**
 * Spec 08 — section preview (swipeable pair of tiles) on phones: FR-096 – FR-103.
 * Below 640 px a group with 4+ visible items collapses into 2 small preview tiles (pinned
 * items first) that swipe through the whole group, with "Vezi toate · N" / "Arată mai
 * puțin"; a group can opt out; every group heading shows its item count.
 */
import { baseItem, isoDay, stubPublicBasics } from '../support/helpers/public'

const EV = { groupId: 'g-ev', groupTitle: 'Evenimente' }
const CO = { groupId: 'g-co', groupTitle: 'Comunitate' }
const THUMB = '/icons/icon-192.png'

const card = (id: string, group: object, data: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({ ...baseItem, ...group, ...extra, id, type: 'card', data: { link: `https://example.com/${id}`, ...data } })

/** Evenimente A–E (E pinned, B without thumbnail), Comunitate ×3, one ungrouped richtext. */
function feed(pins: Record<string, boolean> = { E: true }) {
  return [
    ...['A', 'B', 'C', 'D', 'E'].map((id, i) => card(id, EV, {
      title: `Eveniment ${id}`,
      startDate: isoDay(i + 3),
      ...(id === 'B' ? {} : { thumbnail: THUMB }),
    }, { pinnedInGroup: !!pins[id] })),
    ...['X', 'Y', 'Z'].map(id => card(id, CO, { title: `Comunitate ${id}` })),
    { ...baseItem, id: 'R', type: 'richtext', data: { title: 'Program', body: 'Duminică **10:00**' } },
  ]
}

const li = (id: string) => cy.get(`[data-item-id="${id}"]`).closest('li')
const section = (slug: string) => cy.get(`section#${slug}`)

/**
 * A horizontal (or, with `dy`, diagonal) touch drag across the deck: an ordinary swipe, held a
 * moment before release so it does not count as a decisive fling (which deals two cards).
 */
function drag(slug: string, dx: number, dy = 0) {
  section(slug).find('ul[data-preview-list]').then($ul => {
    const r = $ul[0].getBoundingClientRect()
    const x0 = r.left + r.width / 2
    const y0 = r.top + Math.min(120, r.height / 2)
    const at = (f: number) => ({ eventConstructor: 'PointerEvent', pointerId: 7, isPrimary: true, pointerType: 'touch', clientX: x0 + dx * f, clientY: y0 + dy * f, force: true })
    cy.wrap($ul)
      .trigger('pointerdown', at(0))
      .trigger('pointermove', at(0.1))
      .trigger('pointermove', at(0.6))
      .trigger('pointermove', at(1))
      .wait(150)
      .trigger('pointerup', at(1))
  })
  // Settled: no swipe styles left on any card.
  section(slug).find('li[style*="transform"], li[style*="opacity"]').should('not.exist')
}

function visitWith(items: object[]) {
  cy.intercept('GET', '/api/content*', { site: null, items }).as('content')
  cy.visit('/')
  cy.wait('@content')
}

describe('Section preview — phone pair of tiles', () => {
  beforeEach(() => {
    stubPublicBasics()
    cy.viewport(375, 812)
  })

  it('collapses a long group into 2 tiles with the pinned item on top', () => {
    visitWith(feed())
    section('evenimente').should('have.attr', 'data-preview', 'hand')
    section('evenimente').find('h2').should('have.text', 'Evenimente · 5')
    section('evenimente').find('[data-testid="deck-count"]').should('have.text', '1 / 5').and('have.attr', 'aria-hidden', 'true')
    li('E').should('have.attr', 'data-slot', '0').and('be.visible').and('not.have.attr', 'aria-hidden')
    li('A').should('have.attr', 'data-slot', '1').and('be.visible').and('have.attr', 'aria-hidden', 'true')
    // B and C lie under the back tile (next in the deck) with their edge showing; D waits
    // hidden under the same pile.
    li('B').should('have.attr', 'data-under', 'next').and('have.attr', 'data-depth', '1').and('have.attr', 'aria-hidden', 'true').and('not.have.attr', 'data-slot')
    li('B').find('a').should('have.attr', 'tabindex', '-1')
    li('C').should('have.attr', 'data-under', 'next').and('have.attr', 'data-depth', '2')
    li('C').should('have.css', 'visibility', 'visible')
    li('D').should('have.attr', 'data-under', 'next').and('not.have.attr', 'data-depth')
    li('D').should('not.have.attr', 'data-slot')
    li('D').should('not.be.visible')
    // One tab stop for the top tile, then the button: the back tile's link is out of the tab order.
    li('A').find('a').should('have.attr', 'tabindex', '-1')
    section('evenimente').then($s => {
      const stops = $s.find('a[href], button').filter((_, el) =>
        el.getAttribute('tabindex') !== '-1' && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden')
      expect(stops.map((_, el) => el.getAttribute('href') ?? el.textContent?.trim()).get()).to.deep.equal(['https://example.com/E', 'Vezi toate · 5'])
    })
    // A tile: image (or date cover) and a clamped title; the date row, description and CTA hidden.
    li('E').find('[data-tile="title"]').should('have.css', '-webkit-line-clamp', '3')
    li('E').find('[data-tile="meta"]').should('be.visible').and('contain.text', ' ')
    li('E').find('[data-tile="cover"]').should('not.exist')
    li('B').find('[data-tile="cover"]').should('exist').and('have.attr', 'aria-hidden', 'true')
  })

  it('every tile is as tall as the group\'s tallest tile, so the pair keeps one size (regression)', () => {
    visitWith(feed())
    section('evenimente').find('li').then($lis => {
      const heights = $lis.map((_, el) => el.offsetHeight).get()
      expect(new Set(heights).size).to.equal(1)
    })
    li('D').should('have.css', 'visibility', 'hidden')
    drag('evenimente', -100)
    drag('evenimente', -100)
    drag('evenimente', -100)
    li('D').should('have.attr', 'data-slot', '1').and('have.css', 'visibility', 'visible')
  })

  it('a swipe left lays the back tile on the top pile; right takes it back; the deck ends at the last card', () => {
    visitWith(feed())
    li('B').should('have.attr', 'data-under', 'next').and('have.attr', 'data-depth', '1').and('have.attr', 'aria-hidden', 'true')
    section('evenimente').find('li[data-under="pile"]').should('not.exist')
    drag('evenimente', -100)
    li('A').should('have.attr', 'data-slot', '0').and('not.have.attr', 'aria-hidden')
    li('B').should('have.attr', 'data-slot', '1').and('have.attr', 'aria-hidden', 'true')
    // The old top tile now lies under the new one; the next-but-one under the back tile.
    li('E').should('have.attr', 'data-under', 'pile').and('have.attr', 'data-depth', '1').and('have.attr', 'aria-hidden', 'true')
    li('E').find('a').should('have.attr', 'tabindex', '-1')
    li('C').should('have.attr', 'data-under', 'next').and('have.attr', 'data-depth', '1')
    li('D').should('have.attr', 'data-under', 'next').and('have.attr', 'data-depth', '2')
    li('A').find('a').should('not.have.attr', 'tabindex')
    section('evenimente').find('[data-testid="deck-count"]').should('have.text', '2 / 5')
    drag('evenimente', 200)
    li('E').should('have.attr', 'data-slot', '0').and('not.have.attr', 'data-under')
    li('A').should('have.attr', 'data-slot', '1')
    li('B').should('have.attr', 'data-under', 'next').and('have.attr', 'data-depth', '1')
    section('evenimente').find('[data-testid="deck-count"]').should('have.text', '1 / 5')
    // Nothing under the first tile: a drag right springs back.
    drag('evenimente', 200)
    li('E').should('have.attr', 'data-slot', '0')
    section('evenimente').find('[data-testid="deck-count"]').should('have.text', '1 / 5')
    ;[0, 1].forEach(() => drag('evenimente', -100))
    // One card left after the back tile: the right pile shows exactly one layer under it…
    li('B').should('have.attr', 'data-slot', '0')
    li('C').should('have.attr', 'data-slot', '1')
    section('evenimente').find('li[data-under="next"][data-depth]').should('have.length', 1)
    li('D').should('have.attr', 'data-depth', '1')
    // …and the left pile two (B's predecessors A and E), the rest parked hidden under it.
    li('A').should('have.attr', 'data-under', 'pile').and('have.attr', 'data-depth', '1')
    li('E').should('have.attr', 'data-under', 'pile').and('have.attr', 'data-depth', '2')
    drag('evenimente', -100)
    li('C').should('have.attr', 'data-slot', '0')
    li('D').should('have.attr', 'data-slot', '1')
    // The back tile is the last card: nothing peeks out under it.
    section('evenimente').find('li[data-under="next"]').should('not.exist')
    li('E').should('have.attr', 'data-under', 'pile').and('not.have.attr', 'data-depth')
    // A tile that left the deck stays parked in the top tile's pose, under it, on its own
    // layer (regression: one frame drawn unrotated as it went hidden).
    li('E').should('have.css', 'visibility', 'hidden').then($e => li('C').then($c => {
      const [e, c] = [getComputedStyle($e[0]), getComputedStyle($c[0])]
      expect(e.transform).to.not.equal('none')
      expect(e.transform).to.equal(c.transform)
      expect(e.willChange).to.equal('transform')
      expect(Number(e.zIndex)).to.be.lessThan(Number(c.zIndex))
    }))
    // The last card goes onto the left pile: nothing is left on the right and the walk ends.
    drag('evenimente', -100)
    li('D').should('have.attr', 'data-slot', '0')
    li('C').should('have.attr', 'data-under', 'pile').and('have.attr', 'data-depth', '1')
    section('evenimente').find('li[data-slot="1"], li[data-under="next"]').should('not.exist')
    section('evenimente').find('[data-testid="deck-count"]').should('have.text', '5 / 5')
    drag('evenimente', -100)
    li('D').should('have.attr', 'data-slot', '0')
    section('evenimente').find('[data-testid="deck-count"]').should('have.text', '5 / 5')
    // …and a swipe right still walks back.
    drag('evenimente', 200)
    li('C').should('have.attr', 'data-slot', '0')
    li('D').should('have.attr', 'data-slot', '1')
    section('evenimente').find('[data-testid="deck-count"]').should('have.text', '4 / 5')
    // Swiping never opens a card's link.
    cy.get('@events.all').then(calls => {
      const clicks = (calls as unknown as Array<{ request: { body: { type?: string } } }>).filter(c => c.request.body?.type === 'link_click')
      expect(clicks).to.have.length(0)
    })
    section('evenimente').should('have.attr', 'data-preview', 'hand')
  })

  it('during a swipe only the moving tile moves: the tile under it is already in place', () => {
    visitWith(feed())
    section('evenimente').find('ul[data-preview-list]').then($ul => {
      const r = $ul[0].getBoundingClientRect()
      const at = (dx: number) => ({ eventConstructor: 'PointerEvent', pointerId: 9, isPrimary: true, pointerType: 'touch', clientX: r.left + r.width / 2 + dx, clientY: r.top + 60, force: true })
      cy.wrap($ul).trigger('pointerdown', at(0)).trigger('pointermove', at(-20)).trigger('pointermove', at(-90))
      li('A').should($li => {
        expect($li[0].style.transform).to.contain('translate(-90px')
        expect($li[0].style.zIndex).to.equal('10')
      })
      ;['E', 'B'].forEach(id => li(id).should($li => expect($li[0].style.transform).to.equal('')))
      li('B').should('have.css', 'visibility', 'visible')
      // Optimistic: picked up, the deck already took its new roles under the finger.
      li('A').should('have.attr', 'data-slot', '0')
      li('B').should('have.attr', 'data-slot', '1')
      li('E').should('have.attr', 'data-under', 'pile').and('have.attr', 'data-depth', '1')
      section('evenimente').find('[data-testid="deck-count"]').should('have.text', '2 / 5')
      cy.wait(150)
      cy.wrap($ul).trigger('pointerup', at(-90))
    })
    li('A').should('have.attr', 'data-slot', '0')
    section('evenimente').find('li[style*="transform"]').should('not.exist')
  })

  it('on expand the cards peeking under the piles fade out with the deck tiles (regression)', () => {
    visitWith(feed())
    drag('evenimente', -100)
    drag('evenimente', -100)
    cy.contains('button', 'Vezi toate · 5').click()
    // Every copy of a card under the piles is fading out, not left over the open list.
    cy.get('[data-hand-ghost] li[data-depth]').should('have.length.at.least', 2).each($copy => {
      expect(($copy[0] as HTMLElement).style.opacity).to.equal('0')
    })
    cy.get('[data-hand-ghost]').should('not.exist')
  })

  it('a decisive fling deals two cards onto the left pile', () => {
    visitWith(feed())
    section('evenimente').find('ul[data-preview-list]').then($ul => {
      const r = $ul[0].getBoundingClientRect()
      const at = (dx: number) => ({ eventConstructor: 'PointerEvent', pointerId: 13, isPrimary: true, pointerType: 'touch', clientX: r.left + r.width * 0.75 + dx, clientY: r.top + 60, force: true })
      cy.wrap($ul).trigger('pointerdown', at(0)).trigger('pointermove', at(-20)).trigger('pointermove', at(-120)).trigger('pointerup', at(-120))
    })
    li('B').should('have.attr', 'data-slot', '0')
    li('A').should('have.attr', 'data-under', 'pile').and('have.attr', 'data-depth', '1')
    li('C').should('have.attr', 'data-slot', '1')
    section('evenimente').find('[data-testid="deck-count"]').should('have.text', '3 / 5')
    section('evenimente').find('li[style*="transform"]').should('not.exist')
  })

  it('a new swipe during a landing finishes it at once: quick swipes in a row all count', () => {
    visitWith(feed())
    section('evenimente').find('ul[data-preview-list]').then($ul => {
      const r = $ul[0].getBoundingClientRect()
      const at = (dx: number) => ({ eventConstructor: 'PointerEvent', pointerId: 14, isPrimary: true, pointerType: 'touch', clientX: r.left + r.width * 0.75 + dx, clientY: r.top + 60, force: true })
      ;[0, 1, 2].forEach(() => {
        cy.wrap($ul).trigger('pointerdown', at(0)).trigger('pointermove', at(-20)).trigger('pointermove', at(-80)).wait(100).trigger('pointerup', at(-80))
      })
    })
    section('evenimente').find('[data-testid="deck-count"]').should('have.text', '4 / 5')
    li('C').should('have.attr', 'data-slot', '0')
    li('D').should('have.attr', 'data-slot', '1')
    section('evenimente').find('li[style*="transform"]').should('not.exist')
  })

  it('a swipe left dropped short goes back with the swipe-right tuck', () => {
    visitWith(feed())
    section('evenimente').find('ul[data-preview-list]').then($ul => {
      const r = $ul[0].getBoundingClientRect()
      const at = (dx: number) => ({ eventConstructor: 'PointerEvent', pointerId: 12, isPrimary: true, pointerType: 'touch', clientX: r.left + r.width / 2 + dx, clientY: r.top + 60, force: true })
      cy.wrap($ul).trigger('pointerdown', at(0)).trigger('pointermove', at(-12)).trigger('pointermove', at(-20))
      li('A').should('have.attr', 'data-slot', '0')
      // Released short of the commit distance, after a pause (no fling).
      cy.wait(150)
      cy.wrap($ul).trigger('pointerup', at(-20))
    })
    // The deck steps back at once and the tile tucks under the top tile onto the right pile.
    li('E').should('have.attr', 'data-slot', '0')
    li('A').should('have.attr', 'data-slot', '1')
    li('A').should($li => {
      const frames = $li[0].getAnimations().flatMap(a => (a.effect as KeyframeEffect).getKeyframes())
      expect(frames.some(f => String(f.transform ?? '').includes('translate(96%'))).to.equal(true)
    })
    section('evenimente').find('[data-testid="deck-count"]').should('have.text', '1 / 5')
    section('evenimente').find('li[style*="transform"]').should('not.exist')
  })

  it('a swipe right slides the tile past the right pile, then tucks it under the top tile', () => {
    visitWith(feed())
    drag('evenimente', -100)
    li('A').should('have.attr', 'data-slot', '0')
    section('evenimente').find('ul[data-preview-list]').then($ul => {
      const r = $ul[0].getBoundingClientRect()
      const at = (dx: number) => ({ eventConstructor: 'PointerEvent', pointerId: 11, isPrimary: true, pointerType: 'touch', clientX: r.left + r.width / 3 + dx, clientY: r.top + 60, force: true })
      cy.wrap($ul).trigger('pointerdown', at(0)).trigger('pointermove', at(20)).trigger('pointermove', at(150))
      // Mid-drag the revealed left-pile tile (E) stays over the right pile's back tile (B);
      // only the tile under the finger is above it.
      section('evenimente').should($s => {
        const z = (id: string) => Number(getComputedStyle($s.find(`[data-item-id="${id}"]`).closest('li')[0]).zIndex)
        expect(z('A'), 'dragged tile above all').to.be.greaterThan(z('E'))
        expect(z('E'), 'left pile over the right pile').to.be.greaterThan(z('B'))
        expect(z('B'), 'back tile over its own layers').to.be.greaterThan(z('C'))
      })
      cy.wrap($ul).trigger('pointerup', at(150))
    })
    // The deck changes at once; one continuous keyframe path carries the tile past the right
    // pile, above everything, then (its stacking stepped down to the back tile's) back under
    // the new top tile into its slot.
    li('A').should($li => {
      expect($li[0].dataset.slot).to.equal('1')
      expect($li[0].style.zIndex).to.equal('')
      const [animation] = $li[0].getAnimations()
      expect(animation, 'tuck animation').to.exist
      const frames = (animation.effect as KeyframeEffect).getKeyframes()
      const out = frames.find(f => String(f.transform).includes('translate(96%'))
      expect(out, 'overshoot keyframe').to.exist
      expect(Number(out!.zIndex)).to.be.greaterThan(4)
      const last = frames[frames.length - 1]
      expect(String(last.transform)).to.contain('translate(68%')
      expect(Number(last.zIndex)).to.be.lessThan(4)
    })
    li('E').should('have.attr', 'data-slot', '0')
    section('evenimente').should($s => {
      const z = (id: string) => Number(getComputedStyle($s.find(`[data-item-id="${id}"]`).closest('li')[0]).zIndex)
      expect(z('E'), 'top tile over the tucked tile').to.be.greaterThan(z('A'))
    })
    section('evenimente').find('li[style*="transform"]').should('not.exist')
    li('A').should($li => expect($li[0].getAnimations()).to.be.empty)
    li('A').should('have.css', 'will-change', 'transform')
  })

  it('a short or vertical drag leaves the deck as it was', () => {
    visitWith(feed())
    // Short of the commit distance, and too short to count as a fling.
    drag('evenimente', -25)
    li('E').should('have.attr', 'data-slot', '0')
    drag('evenimente', 30, 200)
    li('E').should('have.attr', 'data-slot', '0')
    section('evenimente').find('ul').should('have.css', 'touch-action', 'pan-y')
  })

  it('expands with the button and collapses with the floating "Arată mai puțin"', () => {
    visitWith(feed())
    cy.contains('button', 'Vezi toate · 5')
      .should('have.attr', 'aria-expanded', 'false')
      .and('have.attr', 'aria-controls')
    cy.contains('button', 'Vezi toate · 5').click()
    section('evenimente').should('have.attr', 'data-preview', 'open')
    ;['A', 'B', 'C', 'D', 'E'].forEach(id => li(id).should('be.visible').and('not.have.attr', 'aria-hidden'))
    section('evenimente').find('li article').then($a => {
      expect($a.map((_, el) => el.getAttribute('data-item-id')).get()).to.deep.equal(['A', 'B', 'C', 'D', 'E'])
    })
    cy.focused().should('have.attr', 'href', 'https://example.com/A')
    cy.get('[data-testid="section-live"]').should('have.text', 'Evenimente: se afișează toate cele 5')
    cy.contains('button', 'Vezi toate').should('not.exist')
    section('evenimente').find('[data-testid="deck-count"]').should('not.exist')
    cy.contains('button', 'Arată mai puțin').should('have.attr', 'aria-expanded', 'true')
    li('A').find('a').should('not.have.attr', 'tabindex')

    // Taps are ignored while the cards fly (busy flag); wait until the FLIP styles are gone.
    section('evenimente').find('li[style*="transform"]').should('not.exist')
    // The end of the group is below the fold: the button floats inside the viewport (sticky).
    li('A').then($li => cy.window().then(win => win.scrollTo(0, $li.offset()!.top - 100)))
    cy.contains('button', 'Arată mai puțin').should($b => {
      const rect = $b[0].getBoundingClientRect()
      expect(rect.bottom).to.be.lessThan(812)
      expect(rect.top).to.be.greaterThan(600)
    })
    cy.contains('button', 'Arată mai puțin').click()
    section('evenimente').should('have.attr', 'data-preview', 'hand')
    li('D').should('not.be.visible')
    cy.focused().should('have.text', 'Vezi toate · 5')
    cy.get('[data-testid="section-live"]').should('have.text', 'Evenimente: se afișează 2 din 5')
  })

  it('the deck never makes the page scroll sideways (regression)', () => {
    visitWith(feed())
    section('evenimente').find('li[data-slot], li[data-depth]').each($li => {
      const rect = $li[0].getBoundingClientRect()
      expect(rect.left).to.be.at.least(0)
      expect(rect.right).to.be.at.most(375)
    })
    cy.document().should(doc => {
      expect(doc.documentElement.scrollWidth).to.be.at.most(375)
    })
    // The cards peeking out under the back tile are real tiles, each a little further out
    // than the one above it, with the plain drop shadow (no drawn sheets); the button has no dash.
    const soft = /0px 1px 2px.*(?:0px 4px 14px -2px|0px 6px 18px -4px)/
    ;['A', 'B', 'C'].forEach(id => li(id).should('have.css', 'box-shadow').and('match', soft))
    li('A').then($a => li('B').then($b => li('C').then($c => {
      const right = ($li: JQuery<HTMLElement>) => $li[0].getBoundingClientRect().right
      expect(right($b)).to.be.greaterThan(right($a))
      expect(right($c)).to.be.greaterThan(right($b))
    })))
    cy.contains('button', 'Vezi toate · 5').then($b => {
      expect(getComputedStyle($b[0], '::before').content).to.be.oneOf(['none', 'normal'])
    })
  })

  it('a tile shows its date and place on one line each, cut with an ellipsis', () => {
    const items = feed()
    const e = items.find(i => i.id === 'E') as { data: Record<string, unknown> }
    e.data.location = 'Sala mare de conferințe a Casei de Cultură a Sindicatelor, etajul 2'
    visitWith(items)
    li('E').find('[data-tile="meta"]').should('have.length', 2).each($row => {
      const row = $row[0] as HTMLElement
      expect(row.offsetHeight).to.be.lessThan(20) // layout height: the tile is tilted
      expect(getComputedStyle(row).whiteSpace).to.equal('nowrap')
    })
    li('E').find('[data-testid="event-location"] > span:last-child').should($span => {
      const el = $span[0]
      expect(getComputedStyle(el).textOverflow).to.equal('ellipsis')
      expect(el.scrollWidth).to.be.greaterThan(el.clientWidth)
    })
    // The rows stay within the tile, under the title (spec 10 reading order).
    li('E').then($li => {
      const loc = $li[0].querySelector<HTMLElement>('[data-testid="event-location"]')!
      const title = $li[0].querySelector('[data-tile="title"]')!
      expect(loc.scrollWidth).to.be.at.most(loc.clientWidth + 1)
      expect(loc.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_PRECEDING).to.be.greaterThan(0)
    })
  })

  it('a tile with neither image nor date shows its title at the top, then its description', () => {
    const NI = { groupId: 'g-ni', groupTitle: 'Implicare' }
    visitWith(['1', '2', '3', '4'].map(n => card(`N${n}`, NI, {
      title: `Implicare ${n}`,
      description: 'Completează acest formular, iar cineva te va contacta.',
    })))
    li('N1').find('[data-tile="title"]').then($t => {
      const article = $t[0].closest('article')!.getBoundingClientRect()
      const title = $t[0].getBoundingClientRect()
      expect(title.top - article.top).to.be.lessThan(40)
    })
    li('N1').find('[data-tile="desc"]').should('be.visible').and('have.css', '-webkit-line-clamp', '5')
    cy.contains('button', 'Vezi toate · 4').click()
    li('N1').find('[data-tile="desc"]').should('have.css', 'font-size', '14px')
  })

  it('a date cover shows the day over the full month, tinted by the card\'s own site', () => {
    const items = feed().map(i => (i.id === 'B' ? { ...i, sites: ['vest'] } : i))
    visitWith(items)
    drag('evenimente', -100)
    li('B').should('have.attr', 'data-slot', '1')
    li('B').find('[data-tile="cover"]').should('be.visible').and('have.attr', 'style').and('contain', '--tile-tint: #a0384b')
    li('B').find('[data-tile="cover"] > span').then($s => {
      expect($s).to.have.length(2)
      expect($s.eq(1).text()).to.match(/^[a-zăâîșț]{4,}$/) // full month, no abbreviation dot
      const [day, month] = [$s[0], $s[1]]
      expect(month.offsetTop).to.be.at.least(day.offsetTop + day.offsetHeight - 2) // under the day
      expect(Math.abs((day.offsetLeft + day.offsetWidth / 2) - (month.offsetLeft + month.offsetWidth / 2))).to.be.lessThan(2) // centred
    })
    li('B').find('[data-tile="cover"]').should('have.css', 'background-image').and('match', /^linear-gradient/)
  })

  it('a date cover without a single site uses the neutral wash', () => {
    visitWith(feed())
    li('B').find('[data-tile="cover"]').should('not.have.attr', 'style')
    li('B').find('[data-tile="cover"]').should('have.css', 'background-image').and('match', /^linear-gradient/)
  })

  it('the top tile keeps its own link', () => {
    visitWith(feed())
    cy.document().then(doc => {
      doc.addEventListener('click', e => {
        ;(doc as unknown as { lastClickPrevented?: boolean }).lastClickPrevented = e.defaultPrevented
        e.preventDefault() // stay on the page
      })
    })
    li('E').find('a').click()
    cy.document().its('lastClickPrevented').should('equal', false)
    section('evenimente').should('have.attr', 'data-preview', 'hand')
  })

  it('a tap on a top tile without a link opens the group at that item', () => {
    const NI = { groupId: 'g-ni', groupTitle: 'Implicare' }
    visitWith(['1', '2', '3', '4', '5', '6'].map(n => card(`N${n}`, NI, {
      title: `Implicare ${n}`, link: undefined,
      description: 'Completează acest formular, iar cineva te va contacta. '.repeat(n === '5' ? 6 : 1),
    })))
    drag('implicare', -100)
    drag('implicare', -100)
    drag('implicare', -100)
    drag('implicare', -100)
    li('N5').should('have.attr', 'data-slot', '0').find('h3').click()
    section('implicare').should('have.attr', 'data-preview', 'open')
    section('implicare').find('li[style*="transform"]').should('not.exist')
    li('N5').should($li => {
      const rect = $li[0].getBoundingClientRect()
      expect(rect.top).to.be.at.least(0)
      expect(rect.top).to.be.lessThan(812)
    })
    cy.focused().closest('li').find('[data-item-id]').should('have.attr', 'data-item-id', 'N5')
  })

  it('a tap on the back tile opens the group and scrolls to it instead of following its link', () => {
    visitWith(feed())
    // Inside the visible right part of the tilted back tile (its box corners fall outside it).
    li('A').find('[data-hand-expand]').then($o => {
      const { width, height } = $o[0].getBoundingClientRect()
      cy.wrap($o).click(width - 30, height / 2)
    })
    section('evenimente').should('have.attr', 'data-preview', 'open')
    section('evenimente').find('li[style*="transform"]').should('not.exist')
    li('A').should($li => {
      const rect = $li[0].getBoundingClientRect()
      expect(rect.top).to.be.at.least(0)
      expect(rect.bottom).to.be.at.most(812)
    })
    cy.focused().should('have.attr', 'href', 'https://example.com/A')
    cy.get('@events.all').then(calls => {
      const clicks = (calls as unknown as Array<{ request: { body: { type?: string } } }>).filter(c => c.request.body?.type === 'link_click')
      expect(clicks).to.have.length(0)
    })
    // Open: the overlay no longer intercepts, the link is clickable again.
    li('A').find('[data-hand-expand]').should('have.css', 'pointer-events', 'none')
    li('A').find('a').should('not.have.attr', 'tabindex')
  })

  it('keeps the deck stacking while the tiles fly out, then clears it (regression: flicker)', () => {
    visitWith(feed())
    cy.contains('button', 'Vezi toate · 5').click()
    const z = ($li: JQuery<HTMLElement>) => Number(getComputedStyle($li[0]).zIndex)
    li('E').then($e => li('A').then($a => li('B').then($b => {
      expect(z($e)).to.be.greaterThan(z($a))
      expect(z($a)).to.be.greaterThan(z($b))
    })))
    li('A').should('have.attr', 'style').and('contain', 'box-shadow')
    section('evenimente').find('li[style*="transform"]').should('not.exist')
    ;['A', 'B', 'C', 'E'].forEach(id => li(id).should($li => {
      expect($li[0].style.zIndex).to.equal('')
      expect($li[0].style.boxShadow).to.equal('')
    }))
  })

  it('a pinned last item tops the deck and leaves it at once (regression)', () => {
    const items = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((id, i) => card(id, EV, {
      title: `Eveniment ${id}`, startDate: isoDay(i + 3), thumbnail: THUMB,
    }, { pinnedInGroup: id === 'G' }))
    visitWith(items)
    li('G').should('have.attr', 'data-slot', '0')
    li('A').should('have.attr', 'data-slot', '1')
    cy.contains('button', 'Vezi toate · 7').click()
    const delay = (id: string) => li(id).then($li => parseFloat(getComputedStyle($li[0]).transitionDelay))
    delay('G').should('equal', 0)
    delay('A').should('be.lessThan', 0.05)
    delay('B').should('be.at.least', 0.05)
    // Cross-fade: inert copies of the two deck tiles fly with the cards, then go away.
    cy.get('[data-hand-ghost]').should('have.attr', 'aria-hidden', 'true').and('have.prop', 'inert', true)
    cy.get('[data-hand-ghost] li[data-slot]').should('have.length', 2)
    cy.get('[data-hand-ghost] [data-item-id], [data-hand-ghost] [data-hand-expand]').should('not.exist')
    section('evenimente').find('li[style*="transform"]').should('not.exist')
    cy.get('[data-hand-ghost]').should('not.exist')
    li('G').should('have.css', 'opacity', '1')
  })

  it('small groups, opted-out groups and ungrouped items are never collapsed (regression)', () => {
    const OFF = { groupId: 'g-off', groupTitle: 'Anunțuri', groupPreview: false }
    visitWith([...feed(), ...['1', '2', '3', '4', '5'].map(n => card(`O${n}`, OFF, { title: `Anunț ${n}` }))])
    section('comunitate').should('not.have.attr', 'data-preview')
    section('comunitate').find('h2').should('have.text', 'Comunitate · 3')
    section('comunitate').find('li').should('have.length', 3).each($li => cy.wrap($li).should('be.visible'))
    section('comunitate').find('button').should('not.exist')
    section('anunturi').should('not.have.attr', 'data-preview')
    section('anunturi').find('h2').should('have.text', 'Anunțuri · 5')
    section('anunturi').find('li').should('have.length', 5).each($li => cy.wrap($li).should('be.visible').and('not.have.attr', 'data-slot'))
    section('anunturi').find('button, [data-testid="deck-count"]').should('not.exist')
    cy.get('[data-item-id="R"]').should('be.visible').closest('section').should('not.exist')
    cy.get('[data-item-id="R"] h2').should('have.text', 'Program')
  })

  it('shows the full grid on desktop with the count and no buttons (regression)', () => {
    cy.viewport(1000, 800)
    visitWith(feed())
    section('evenimente').find('h2').should('have.text', 'Evenimente · 5')
    ;['A', 'B', 'C', 'D', 'E'].forEach(id => li(id).should('be.visible').and('not.have.attr', 'aria-hidden'))
    li('A').find('a').should('not.have.attr', 'tabindex')
    cy.contains('button', 'Vezi toate').should('not.be.visible')
    section('evenimente').find('[data-testid="deck-count"]').should('not.be.visible')
    // The date cover belongs to phone tiles only; a desktop card without image shows none.
    li('B').find('[data-tile="cover"]').should('exist').and('not.be.visible')
  })

  it('switches layouts when crossing 640 px while collapsed (regression)', () => {
    visitWith(feed())
    li('D').should('not.be.visible')
    cy.viewport(1000, 800)
    ;['A', 'B', 'C', 'D', 'E'].forEach(id => li(id).should('be.visible'))
    li('A').should('not.have.attr', 'aria-hidden')
    cy.viewport(375, 812)
    li('D').should('not.be.visible')
    li('A').should('have.attr', 'aria-hidden', 'true')
    section('evenimente').should('have.attr', 'data-preview', 'hand')
  })

  it('with several pins the pinned items lead in group order (regression)', () => {
    visitWith(feed({ B: true, C: true, D: true, E: true }))
    li('B').should('have.attr', 'data-slot', '0')
    li('C').should('have.attr', 'data-slot', '1')
    drag('evenimente', -100)
    drag('evenimente', -100)
    li('D').should('have.attr', 'data-slot', '0')
    li('E').should('have.attr', 'data-slot', '1')
    drag('evenimente', -100)
    li('A').should('have.attr', 'data-slot', '1')
  })

  it('treats items without pinnedInGroup (old API) as unpinned (regression)', () => {
    visitWith(feed().map(({ pinnedInGroup: _p, ...rest }) => rest))
    li('A').should('have.attr', 'data-slot', '0')
    li('B').should('have.attr', 'data-slot', '1')
  })

  it('crops a poster to its tile and restores its own aspect when expanded (regression)', () => {
    const PO = { groupId: 'g-po', groupTitle: 'Afișe' }
    visitWith(['1', '2', '3', '4'].map(n => ({
      ...baseItem, ...PO, id: `P${n}`, type: 'poster', data: { imageUrl: '/icons/icon-512.png', alt: `Afiș ${n}` },
    })))
    li('P1').find('img').should('have.css', 'object-fit', 'cover').and($img => {
      const img = $img[0] as HTMLImageElement
      expect(img.naturalWidth).to.be.greaterThan(0)
      // The image fills its tile (offset sizes ignore the slot rotation).
      const tile = img.closest('li')!
      expect(img.offsetHeight).to.be.closeTo(tile.offsetHeight, 1)
    })
    cy.contains('button', 'Vezi toate · 4').click()
    li('P1').find('img').should($img => {
      const img = $img[0] as HTMLImageElement
      expect(img.offsetHeight / img.offsetWidth).to.be.closeTo(1, 0.02)
    })
  })
})

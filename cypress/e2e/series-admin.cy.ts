/**
 * Series admin (spec 10, FR-116 – FR-118): the Serii page (create, slug prefill and lock,
 * publish, delete confirmation) and the "Serii" field of the content dialog.
 */
import { beforeUnloadPrevented, contentItem, stubAdmin, visitAdmin } from '../support/helpers/admin'
import { pressKey } from '../support/keyboard'

function series(id: string, name: string, extra: Record<string, unknown> = {}) {
  return {
    id, slug: id, name, description: '', coverImage: null, link: null, ctaText: null,
    state: 'draft', firstPublishedAt: null, createdAt: '', updatedAt: '',
    itemCount: 0, upcomingCount: 0, assignmentCount: 0, ...extra,
  }
}

const PUBLISHED_AT = '2026-11-20T10:00:00.000Z'

describe('Serii page', () => {
  beforeEach(() => stubAdmin())

  it('is in the menu after Conținut for a regular admin', () => {
    cy.viewport(1280, 800)
    visitAdmin('/admin/content')
    cy.get('nav[aria-label="Navigare admin"] a[data-testid^="nav-"]').then($a => {
      const ids = [...$a].map(a => a.getAttribute('data-testid'))
      expect(ids.slice(0, 2)).to.deep.equal(['nav-content', 'nav-series'])
    })
    cy.get('[data-testid="nav-series"]').click()
    cy.location('pathname').should('eq', '/admin/series')
    cy.get('h1').should('have.text', 'Serii')
  })

  it('happy flow: create → slug prefilled → save draft → publish → slug locked', () => {
    cy.intercept('GET', '/api/admin/series', { series: [] }).as('list')
    visitAdmin('/admin/series')
    cy.get('[data-testid="series-empty"]').should('be.visible')

    cy.get('[data-testid="create-series-btn"]').click()
    cy.get('[data-testid="series-dialog"]').should('be.visible').and('contain', 'Serie nouă')
    cy.focused().should('have.attr', 'data-testid', 'series-name-input')
    cy.get('[data-testid="series-name-input"]').type('Fiicele Sării')
    // The address is a preview until "Editează" reveals the input.
    cy.get('[data-testid="series-slug-input"]').should('not.exist')
    cy.get('[data-testid="series-slug-url"]').should('contain', '/serie/fiicele-sarii')
    beforeUnloadPrevented().should('eq', true)
    cy.get('[data-testid="series-slug-edit"]').click()
    cy.get('[data-testid="series-slug-input"]').should('have.value', 'fiicele-sarii').and('be.focused')
    cy.get('[data-testid="series-slug-hint"]').should('contain', 'Se poate schimba până la prima publicare')

    // Once edited by hand, the slug no longer follows the name.
    cy.get('[data-testid="series-slug-input"]').clear().type('fiicele')
    cy.get('[data-testid="series-name-input"]').type(' Mănăștur')
    cy.get('[data-testid="series-slug-input"]').should('have.value', 'fiicele')
    cy.get('[data-testid="series-description-input"]').type('Întâlniri pentru femei.')
    cy.get('[data-testid="series-link-input"]').type('https://chat.whatsapp.com/x')
    cy.get('[data-testid="series-cta-input"]').type('Intră în grup')

    const created = series('s1', 'Fiicele Sării Mănăștur', { slug: 'fiicele', description: 'Întâlniri pentru femei.', link: 'https://chat.whatsapp.com/x', ctaText: 'Intră în grup' })
    cy.intercept('POST', '/api/admin/series', { statusCode: 201, body: created }).as('create')
    cy.intercept('GET', '/api/admin/series', { series: [created] }).as('list2')
    cy.get('[data-testid="series-submit-btn"]').should('contain', 'Salvează ciorna').click()
    cy.wait('@create').its('request.body').should('deep.equal', {
      slug: 'fiicele', name: 'Fiicele Sării Mănăștur', description: 'Întâlniri pentru femei.',
      coverImage: null, link: 'https://chat.whatsapp.com/x', ctaText: 'Intră în grup',
    })
    cy.get('[data-testid="series-dialog"]').should('not.exist')
    cy.get('[data-testid="toast"]').should('contain', 'Serie creată')
    cy.get('[data-testid="series-state-s1"]').should('have.text', 'Ciornă')
    cy.get('[data-testid="series-view-s1"]').should('not.exist')

    const published = { ...created, state: 'published', firstPublishedAt: PUBLISHED_AT, itemCount: 3, upcomingCount: 1 }
    cy.intercept('POST', '/api/admin/series/s1/publish', published).as('publish')
    cy.intercept('GET', '/api/admin/series', { series: [published] }).as('list3')
    cy.get('[data-testid="series-publish-s1"]').click()
    cy.wait('@publish')
    cy.get('[data-testid="series-state-s1"]').should('have.text', 'Publicată')
    cy.get('[data-testid="series-counts-s1"]').should('have.text', '3 elemente · 1 eveniment urmează')
    cy.get('[data-testid="series-unpublish-s1"]').should('be.visible')
    cy.get('[data-testid="series-view-s1"]')
      .should('have.attr', 'href', '/serie/fiicele')
      .and('have.attr', 'target', '_blank')

    // Published: no edit button, an info icon explains why (BR-068).
    cy.get('[data-testid="series-edit-s1"]').click()
    cy.get('[data-testid="series-slug-url"]').should('contain', '/serie/fiicele')
    cy.get('[data-testid="series-slug-edit"]').should('not.exist')
    cy.get('[data-testid="series-slug-input"]').should('not.exist')
    cy.get('[data-testid="series-slug-locked-tooltip"]')
      .should('have.text', 'Link-ul seriei nu mai poate fi modificat după prima publicare.')
      .and('not.be.visible')
    // A press opens it, so it also works on a touch screen; Escape hides it, not the dialog (FR-136).
    cy.get('[data-testid="series-slug-locked-info"]').should('have.attr', 'aria-label', 'Informații despre link').click()
    cy.get('[data-testid="series-slug-locked-tooltip"]').should('be.visible')
    pressKey('Escape')
    cy.get('[data-testid="series-slug-locked-tooltip"]').should('not.be.visible')
    cy.get('[data-testid="series-dialog"]').should('be.visible')

    // Saving after publish never sends the slug.
    cy.intercept('PATCH', '/api/admin/series/s1', { ...published, name: 'Fiicele Sarei' }).as('patch')
    cy.get('[data-testid="series-name-input"]').clear().type('Fiicele Sarei')
    cy.get('[data-testid="series-slug-url"]').should('contain', '/serie/fiicele')
    cy.get('[data-testid="series-submit-btn"]').click()
    cy.wait('@patch').its('request.body').should('deep.equal', { name: 'Fiicele Sarei' })
    cy.get('[data-testid="series-dialog"]').should('not.exist')
  })

  it('an invalid slug is caught before saving; an API error is shown in the dialog', () => {
    visitAdmin('/admin/series')
    cy.get('[data-testid="create-series-btn"]').click()
    cy.get('[data-testid="series-name-input"]').type('El-Betel')
    cy.get('[data-testid="series-slug-edit"]').click()
    cy.get('[data-testid="series-slug-input"]').should('have.value', 'el-betel').clear().type('el--betel')
    cy.get('[data-testid="series-submit-btn"]').click()
    cy.get('[data-testid="series-form-error"]').should('contain', 'litere mici, cifre și cratime simple')

    cy.intercept('POST', '/api/admin/series', { statusCode: 400, body: { error: 'slug already in use' } }).as('create')
    cy.get('[data-testid="series-slug-input"]').clear().type('el-betel')
    cy.get('[data-testid="series-submit-btn"]').click()
    cy.wait('@create')
    cy.get('[data-testid="series-form-error"]').should('have.text', 'Adresa este deja folosită de altă serie.')
    cy.get('[data-testid="series-dialog"]').should('be.visible')
  })

  it('a slug error opens the address input by itself', () => {
    cy.intercept('POST', '/api/admin/series', { statusCode: 400, body: { error: 'slug already in use' } }).as('create')
    visitAdmin('/admin/series')
    cy.get('[data-testid="create-series-btn"]').click()
    cy.get('[data-testid="series-name-input"]').type('Girls Gathering')
    cy.get('[data-testid="series-slug-input"]').should('not.exist')
    cy.get('[data-testid="series-submit-btn"]').click()
    cy.wait('@create')
    cy.get('[data-testid="series-form-error"]').should('have.text', 'Adresa este deja folosită de altă serie.')
    cy.get('[data-testid="series-slug-input"]').should('have.value', 'girls-gathering')
  })

  it('the description uses the visual editor and sends Markdown; the raw view edits the same text', () => {
    const created = series('s1', 'Mom to Mom', { slug: 'mom-to-mom' })
    cy.intercept('POST', '/api/admin/series', { statusCode: 201, body: created }).as('create')
    visitAdmin('/admin/series')
    cy.get('[data-testid="create-series-btn"]').click()
    cy.get('[data-testid="series-name-input"]').type('Mom to Mom')
    cy.get('[data-testid="series-description-input"]').should('have.attr', 'contenteditable', 'true')
      .type('Pentru mame ')
    cy.get('button[aria-label="Îngroșat (Ctrl+B)"]').click()
    cy.get('[data-testid="series-description-input"]').type('cu copii mici')
    cy.get('[data-testid="series-description-input"] strong').should('have.text', 'cu copii mici')

    cy.get('[data-testid="series-description-input-mode-raw"]').click()
    cy.get('textarea[data-testid="series-description-input"]').should('have.value', 'Pentru mame **cu copii mici**')
      .type('{enter}A doua linie.')
    cy.get('[data-testid="series-description-input-mode-visual"]').click()
    cy.get('[data-testid="series-description-input"] p').should('have.length', 2).last().should('have.text', 'A doua linie.')

    cy.get('[data-testid="series-submit-btn"]').click()
    cy.wait('@create').its('request.body.description').should('eq', 'Pentru mame **cu copii mici**\nA doua linie.')
  })

  it('the heading menu offers normal text and all six levels; Esc closes only the menu', () => {
    const created = series('s1', 'Mom to Mom', { slug: 'mom-to-mom' })
    cy.intercept('POST', '/api/admin/series', { statusCode: 201, body: created }).as('create')
    visitAdmin('/admin/series')
    cy.get('[data-testid="create-series-btn"]').click()
    cy.get('[data-testid="series-name-input"]').type('Mom to Mom')
    cy.get('[data-testid="series-description-input"]').type('Despre grup')
    cy.get('[data-testid="markdown-heading-menu"]').should('have.text', 'Text normal').click()
    ;[0, 1, 2, 3, 4, 5, 6].forEach(l => cy.get(`[data-testid="markdown-heading-option-${l}"]`).should('be.visible'))
    cy.get('[data-testid="series-description-input"]').type('{esc}', { force: true })
    cy.get('[data-testid="markdown-heading-option-1"]').should('not.exist')
    cy.get('[data-testid="series-dialog"]').should('be.visible')

    cy.get('[data-testid="markdown-heading-menu"]').click()
    cy.get('[data-testid="markdown-heading-option-4"]').click()
    cy.get('[data-testid="series-description-input"] h4').should('have.text', 'Despre grup')
    cy.get('[data-testid="markdown-heading-menu"]').should('have.text', 'Titlu 4')
    cy.get('[data-testid="series-submit-btn"]').click()
    cy.wait('@create').its('request.body.description').should('eq', '#### Despre grup')
  })

  it('a changed form asks before closing (BR-060)', () => {
    visitAdmin('/admin/series')
    cy.get('[data-testid="create-series-btn"]').click()
    cy.get('[data-testid="series-name-input"]').type('Mom to Mom')
    cy.get('[data-testid="series-dialog-close"]').click()
    cy.get('[data-testid="discard-confirm"]').should('be.visible')
    cy.get('[data-testid="discard-confirm-discard"]').click()
    cy.get('[data-testid="series-dialog"]').should('not.exist')
  })

  describe('translations', () => {
    const LANGS = [
      { code: 'ro', name: 'Română', isDefault: true, enabled: true },
      { code: 'en', name: 'English', isDefault: false, enabled: true },
      { code: 'hu', name: 'Magyar', isDefault: false, enabled: true },
    ]
    const editSeries = (extra: Record<string, unknown>) => {
      const s = series('s1', 'Mom to Mom', { slug: 'mom-to-mom', link: 'https://example.com', ...extra })
      cy.intercept('GET', '/api/admin/languages', { languages: LANGS })
      cy.intercept('GET', '/api/admin/series', { series: [s] })
      cy.intercept('GET', '/api/admin/series/s1/translations', {
        translations: [{ id: 't1', seriesId: 's1', locale: 'en', name: 'Mom to Mom EN', description: 'About', ctaText: null }],
      })
      visitAdmin('/admin/series')
      cy.get('[data-testid="series-edit-s1"]').click()
    }

    it('offers a translated CTA text only when the Romanian one exists', () => {
      editSeries({ ctaText: null })
      cy.get('[data-testid="series-locale-select"]').select('en')
      cy.get('[data-testid="series-trans-name"]').should('have.value', 'Mom to Mom EN')
      cy.get('[data-testid="series-trans-ctaText"]').should('not.exist')
    })

    it('asks before switching language with unsaved translation edits, and keeps them on cancel', () => {
      editSeries({ ctaText: 'Înscrie-te' })
      cy.get('[data-testid="series-trans-ctaText"]').should('not.exist')
      cy.get('[data-testid="series-locale-select"]').select('en')
      cy.get('[data-testid="series-trans-ctaText"]').should('exist')
      cy.get('[data-testid="series-trans-name"]').clear().type('Moms together')

      const asked: string[] = []
      cy.on('window:confirm', text => { asked.push(text); return false })
      cy.get('[data-testid="series-locale-select"]').select('hu')
      cy.get('[data-testid="series-locale-select"]').should('have.value', 'en')
      cy.get('[data-testid="series-trans-name"]').should('have.value', 'Moms together')
      cy.then(() => expect(asked).to.deep.equal(['Ai modificări nesalvate în traducerea curentă. Renunți la ele?']))
    })

    it('switches language at once when the translation is unchanged', () => {
      editSeries({})
      cy.on('window:confirm', () => { throw new Error('should not ask') })
      cy.get('[data-testid="series-locale-select"]').select('en')
      cy.get('[data-testid="series-trans-name"]').should('have.value', 'Mom to Mom EN')
      cy.get('[data-testid="series-locale-select"]').select('hu')
      cy.get('[data-testid="series-trans-name"]').should('have.value', '')
    })
  })

  it('a description the visual editor cannot hold stays in the Markdown view', () => {
    const s = series('s1', 'Mom to Mom', { slug: 'mom-to-mom', description: 'Afiș: ![Program](/uploads/program.jpg) și `cod`' })
    cy.intercept('GET', '/api/admin/series', { series: [s] })
    visitAdmin('/admin/series')
    cy.get('[data-testid="series-edit-s1"]').click()
    cy.get('[data-testid="series-description-input-unsupported"]').should('be.visible')
    cy.get('textarea[data-testid="series-description-input"]').should('have.value', s.description)
    cy.get('[data-testid="series-description-input-mode-visual"]').click()
    cy.get('textarea[data-testid="series-description-input"]').should('have.value', s.description)
    // Without the image the visual view comes back, and inline code survives it.
    cy.get('textarea[data-testid="series-description-input"]').clear().type('Doar `cod` aici')
    cy.get('[data-testid="series-description-input-mode-visual"]').click()
    cy.get('[data-testid="series-description-input-unsupported"]').should('not.exist')
    cy.get('[data-testid="series-description-input"] code').should('have.text', 'cod')
  })

  it('an image whose address has no letters still keeps the Markdown view', () => {
    const s = series('s1', 'Mom to Mom', { slug: 'mom-to-mom', description: 'Afiș ![poster](/_)' })
    cy.intercept('GET', '/api/admin/series', { series: [s] })
    visitAdmin('/admin/series')
    cy.get('[data-testid="series-edit-s1"]').click()
    cy.get('[data-testid="series-description-input-unsupported"]').should('be.visible')
    cy.get('[data-testid="series-description-input-mode-visual"]').click()
    cy.get('textarea[data-testid="series-description-input"]').should('have.value', 'Afiș ![poster](/_)')
  })

  it('a horizontal rule left alone after its text is deleted is still saved', () => {
    const s = series('s1', 'Mom to Mom', { slug: 'mom-to-mom', description: 'Text\n\n---' })
    cy.intercept('GET', '/api/admin/series', { series: [s] })
    cy.intercept('PATCH', '/api/admin/series/s1', req => req.reply({ statusCode: 200, body: { ...s, ...req.body } })).as('patch')
    visitAdmin('/admin/series')
    cy.get('[data-testid="series-edit-s1"]').click()
    cy.get('[data-testid="series-description-input"] hr').should('exist')
    cy.get('[data-testid="series-description-input"] p').first().should('have.text', 'Text')
      .type('{end}{backspace}{backspace}{backspace}{backspace}')
    cy.get('[data-testid="series-description-input"] p').first().should('have.text', '')
    cy.get('[data-testid="series-submit-btn"]').click()
    cy.wait('@patch').its('request.body.description').should('eq', '---')
  })

  it('delete confirmation counts every assignment, drafts included', () => {
    // No visible item (itemCount 0), but two drafts are assigned.
    const s = series('s2', 'Young Professionals', { itemCount: 0, upcomingCount: 0, assignmentCount: 2 })
    cy.intercept('GET', '/api/admin/series', { series: [s] })
    cy.intercept('DELETE', '/api/admin/series/s2', { statusCode: 204 }).as('delete')
    visitAdmin('/admin/series')
    cy.get('[data-testid="series-counts-s2"]').should('have.text', '0 elemente · 0 evenimente urmează')

    const texts: string[] = []
    cy.on('window:confirm', text => { texts.push(text); return true })
    cy.get('[data-testid="series-delete-s2"]').click()
    cy.wait('@delete').then(() => {
      expect(texts).to.deep.equal(['Seria va fi ștearsă. Elementele asociate (2) rămân neschimbate.'])
    })
    cy.get('[data-testid="toast"]').should('contain', 'Serie ștearsă')
  })
})

describe('Content dialog — Serii field', () => {
  const girls = series('girls', 'Girls Gathering', { state: 'published', firstPublishedAt: PUBLISHED_AT })
  const families = series('familii', 'Familii', { state: 'published', firstPublishedAt: PUBLISHED_AT })
  const yp = series('yp', 'Young Professionals')

  it('assigns a series on create; the payload carries seriesIds; drafts are marked', () => {
    stubAdmin()
    cy.intercept('GET', '/api/admin/series', { series: [girls, yp] })
    cy.intercept('POST', '/api/admin/content', { statusCode: 201, body: contentItem('c-new', 'Seară', { seriesIds: ['girls'] }) }).as('create')
    visitAdmin()
    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-title-input"]').type('Seară de închinare')
    cy.get('[data-testid="series-field"]').should('contain', 'Elementul apare pe pagina fiecărei serii publicate, indiferent de locație.')
    cy.get('[data-testid="series-add-btn"]').click()
    cy.get('[data-testid="series-option-yp"]').should('have.text', 'Young Professionals (ciornă)')
    cy.get('[data-testid="series-option-girls"]').should('have.text', 'Girls Gathering').click()
    cy.get('[data-testid="series-chip-girls"]').should('contain', 'Girls Gathering')
    cy.get('[data-testid="series-options"]').should('not.exist')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@create').its('request.body.seriesIds').should('deep.equal', ['girls'])
  })

  it('every content type offers the field', () => {
    stubAdmin()
    visitAdmin()
    cy.get('[data-testid="create-content-btn"]').click()
    ;['card', 'richtext', 'poster', 'video'].forEach(type => {
      cy.get('[data-testid="create-type-select"]').select(type)
      cy.get('[data-testid="series-field"]').should('exist')
    })
  })

  it('an item with two series offers no third; editing keeps and sends its seriesIds; a 400 is shown', () => {
    const item = contentItem('c1', 'Seară comună', { seriesIds: ['girls', 'familii'] })
    stubAdmin({ items: [item] })
    cy.intercept('GET', '/api/admin/series', { series: [girls, families, yp] })
    cy.intercept('PATCH', '/api/admin/content/c1', {
      statusCode: 400, body: { error: 'an item can belong to at most 2 series' },
    }).as('patch')
    visitAdmin()
    cy.get('[data-testid="content-name-c1"]').click()
    cy.get('[data-testid="series-chip-girls"]').should('exist')
    cy.get('[data-testid="series-chip-familii"]').should('exist')
    cy.get('[data-testid="series-add-btn"]').should('not.exist')
    cy.get('[data-testid="series-full-hint"]').scrollIntoView().should('be.visible')

    // Freeing a slot offers the add button again; the draft series is listed.
    cy.get('[data-testid="series-chip-remove-familii"]').click()
    cy.get('[data-testid="series-add-btn"]').click()
    cy.get('[data-testid="series-option-girls"]').should('not.exist')
    cy.get('[data-testid="series-option-yp"]').click()
    cy.get('[data-testid="series-add-btn"]').should('not.exist')

    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@patch').its('request.body.seriesIds').should('deep.equal', ['girls', 'yp'])
    cy.get('[data-testid="content-dialog"]').should('contain', 'Un element poate face parte din cel mult 2 serii.')
  })
})

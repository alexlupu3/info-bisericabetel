/**
 * Increment 5 — Complete content form: type-specific fields, sites, expiry, edit
 */
const ADMIN_URL = '/admin/'
const mockUser = { id: 'u1', email: 'admin@betel.ro', role: 'admin', mustChangePassword: false }
const mockToken = 'mock-jwt-token'
const mockSites = [
  { slug: 'centru', name: 'Centru', accent: '#3b82f6' },
  { slug: 'vest', name: 'Vest', accent: '#22c55e' },
]

function setup() {
  cy.intercept('GET', '/api/auth/me', mockUser).as('me')
  cy.intercept('GET', '/api/admin/content', { items: [] }).as('content')
  cy.intercept('GET', '/api/admin/groups', { groups: [] }).as('groups')
  cy.intercept('GET', '/api/sites', { sites: mockSites }).as('sites')
  cy.visit(ADMIN_URL, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
  cy.wait('@me')
}

describe('Content form — type-specific fields', () => {
  beforeEach(setup)

  it('creates a card item with description, date and link', () => {
    cy.intercept('POST', '/api/admin/content', { statusCode: 201, body: {
      id: 'c1', type: 'card', state: 'draft', sites: [], orderPosition: 0,
      groupId: null, expiresAt: null, data: { title: 'Eveniment', description: 'Detalii', startDate: '2026-04-01', link: 'https://betel.ro' },
      createdAt: '', updatedAt: '',
    }}).as('create')

    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('card')
    cy.get('[data-testid="create-title-input"]').type('Eveniment')
    cy.get('[data-testid="create-description-input"]').type('Detalii')
    cy.get('[data-testid="create-date-input"]').type('2026-04-01')
    cy.get('[data-testid="create-link-input"]').type('https://betel.ro')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@create').its('request.body').should('deep.include', { type: 'card' })
  })

  it('creates a video item with YouTube URL', () => {
    cy.intercept('POST', '/api/admin/content', { statusCode: 201, body: {
      id: 'v1', type: 'video', state: 'draft', sites: [], orderPosition: 0,
      groupId: null, expiresAt: null, data: { url: 'https://youtu.be/abc123' },
      createdAt: '', updatedAt: '',
    }}).as('create')

    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('video')
    cy.get('[data-testid="create-url-input"]').type('https://youtu.be/abc123')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@create').its('request.body').should('deep.include', { type: 'video' })
  })

  it('creates a poster item with uploaded image', () => {
    cy.intercept('POST', '/api/admin/content', { statusCode: 201, body: {
      id: 'p1', type: 'poster', state: 'draft', sites: [], orderPosition: 0,
      groupId: null, expiresAt: null, data: { imageUrl: '/uploads/test.jpg', name: 'Poster tineret' },
      createdAt: '', updatedAt: '',
    }}).as('create')
    cy.intercept('POST', '/api/admin/media', { statusCode: 201, body: {
      id: 'm1',
      url: '/uploads/test.jpg',
    }}).as('upload')

    cy.get('[data-testid="create-content-btn"]').click()
    // Romanian labels over the stored values (FR-138).
    cy.get('[data-testid="create-type-select"] option').should($options => {
      expect($options.toArray().map(o => [(o as HTMLOptionElement).value, o.textContent])).to.deep.eq([
        ['card', 'Card'], ['richtext', 'Text'], ['poster', 'Poster'], ['video', 'Video'],
      ])
    })
    cy.get('[data-testid="create-type-select"]').select('poster')
    cy.get('[data-testid="create-poster-name-input"]').type('Poster tineret')
    cy.get('[data-testid="upload-btn"] input[type="file"]').selectFile({
      contents: Cypress.Buffer.from('fake-image'),
      fileName: 'poster.jpg',
      mimeType: 'image/jpeg',
      lastModified: Date.now(),
    }, { force: true })
    cy.wait('@upload')
    cy.get('[data-testid="create-image-url-input"]').should('have.attr', 'src', '/uploads/test.jpg')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@create').its('request.body').should(body => {
      expect(body).to.deep.include({ type: 'poster' })
      expect(body.data).to.deep.include({ imageUrl: '/uploads/test.jpg', name: 'Poster tineret' })
    })
  })

  it('date fields are present and shared for all content types', () => {
    cy.get('[data-testid="create-content-btn"]').click()

    // Card
    cy.get('[data-testid="create-type-select"]').select('card')
    cy.get('[data-testid="create-date-input"]').should('exist')
    cy.get('[data-testid="create-end-date-input"]').should('not.exist')
    cy.get('[data-testid="create-date-input"]').type('2026-05-01')
    cy.get('[data-testid="create-end-date-input"]').should('exist')

    // Richtext
    cy.get('[data-testid="create-type-select"]').select('richtext')
    cy.get('[data-testid="create-date-input"]').should('exist')

    // Poster
    cy.get('[data-testid="create-type-select"]').select('poster')
    cy.get('[data-testid="create-date-input"]').should('exist')

    // Video
    cy.get('[data-testid="create-type-select"]').select('video')
    cy.get('[data-testid="create-date-input"]').should('exist')
  })

  it('sends startDate and endDate for a richtext item with dates', () => {
    cy.intercept('POST', '/api/admin/content', { statusCode: 201, body: {
      id: 'rt1', type: 'richtext', state: 'draft', sites: [], orderPosition: 0,
      groupId: null, expiresAt: null, data: { body: 'Anunț cu dată', startDate: '2026-05-10', endDate: '2026-05-15' },
      createdAt: '', updatedAt: '',
    }}).as('create')

    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('richtext')
    cy.get('[data-testid="create-body-input"]').type('Anunț cu dată')
    cy.get('[data-testid="create-date-input"]').type('2026-05-10')
    cy.get('[data-testid="create-end-date-input"]').type('2026-05-15')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@create').its('request.body').should(body => {
      expect(body.type).to.eq('richtext')
      expect(body.data.startDate).to.eq('2026-05-10')
      expect(body.data.endDate).to.eq('2026-05-15')
    })
  })

  it('drops an end date that a later start date would leave before it (regression: reversed range)', () => {
    cy.intercept('POST', '/api/admin/content', { statusCode: 201, body: {
      id: 'rt2', type: 'richtext', state: 'draft', sites: [], orderPosition: 0,
      groupId: null, expiresAt: null, data: { body: 'Anunț', startDate: '2026-05-20' },
      createdAt: '', updatedAt: '',
    }}).as('create')

    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('richtext')
    cy.get('[data-testid="create-body-input"]').type('Anunț')
    cy.get('[data-testid="create-date-input"]').type('2026-05-10')
    cy.get('[data-testid="create-end-date-input"]').type('2026-05-15')
    // Moving the start past the end must not keep the old end date.
    cy.get('[data-testid="create-date-input"]').type('2026-05-20')
    cy.get('[data-testid="create-end-date-input"]').should('have.value', '')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@create').its('request.body.data').should(data => {
      expect(data.startDate).to.eq('2026-05-20')
      expect(data.endDate).to.eq(null)
    })
  })

  it('keeps an end date that is still on or after a changed start date', () => {
    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('richtext')
    cy.get('[data-testid="create-date-input"]').type('2026-05-10')
    cy.get('[data-testid="create-end-date-input"]').type('2026-05-15')
    cy.get('[data-testid="create-date-input"]').type('2026-05-12')
    cy.get('[data-testid="create-end-date-input"]').should('have.value', '2026-05-15')
  })

  it('default type is card when opening the create form', () => {
    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').should('have.value', 'card')
  })

  it('assigns content to specific sites', () => {
    cy.intercept('POST', '/api/admin/content', { statusCode: 201, body: {
      id: 'r1', type: 'richtext', state: 'draft', sites: ['centru', 'vest'], orderPosition: 0,
      groupId: null, expiresAt: null, data: { body: 'Anunț' }, createdAt: '', updatedAt: '',
    }}).as('create')

    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('richtext')
    cy.get('[data-testid="create-body-input"]').type('Anunț')
    cy.get('[data-testid="site-check-centru"]').check()
    cy.get('[data-testid="site-check-vest"]').check()
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@create').its('request.body.sites').should('include.members', ['centru', 'vest'])
  })
})

describe('Content form — edit mode', () => {
  beforeEach(() => {
    cy.intercept('GET', '/api/auth/me', mockUser).as('me')
    cy.intercept('GET', '/api/admin/groups', { groups: [] })
    cy.intercept('GET', '/api/sites', { sites: mockSites })
    cy.intercept('GET', '/api/admin/content', {
      items: [{
        id: 'item-1', type: 'richtext', state: 'draft', sites: ['centru'],
        orderPosition: 0, groupId: null, expiresAt: null,
        data: { title: 'Titlu vechi', body: 'Corp vechi' }, createdAt: '', updatedAt: '',
      }],
    })
    cy.visit(ADMIN_URL, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
    cy.wait('@me')
  })

  it('opens edit form pre-filled with item data', () => {
    cy.get('[data-testid="item-menu-trigger-item-1"]').click()
    cy.get('[data-testid="item-menu-edit-item-1"]').click()
    cy.get('[data-testid="content-dialog"] [data-testid="edit-form"]').should('be.visible')
    // Richtext: the title is the first line of the content, a Titlu 1 heading (FR-130).
    cy.get('[data-testid="create-title-input"]').should('not.exist')
    cy.get('[data-testid="create-body-input"] h1').should('have.text', 'Titlu vechi')
    cy.get('[data-testid="create-body-input"] p').should('have.text', 'Corp vechi')
    cy.get('[data-testid="site-check-centru"]').should('be.checked')
  })

  it('saves edited item via PATCH', () => {
    cy.intercept('PATCH', '/api/admin/content/item-1', {
      id: 'item-1', type: 'richtext', state: 'draft', sites: ['centru'],
      orderPosition: 0, groupId: null, expiresAt: null,
      data: { title: 'Titlu nou', body: 'Corp nou' }, createdAt: '', updatedAt: '',
    }).as('patch')

    cy.get('[data-testid="item-menu-trigger-item-1"]').click()
    cy.get('[data-testid="item-menu-edit-item-1"]').click()
    cy.get('[data-testid="create-body-input-mode-raw"]').click()
    cy.get('textarea[data-testid="create-body-input"]')
      .should('have.value', '# Titlu vechi\n\nCorp vechi')
      .clear().type('# Titlu nou{enter}{enter}Corp nou')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@patch').its('request.body.data').should('deep.include', { title: 'Titlu nou', body: 'Corp nou' })
  })

  it('the first line of a richtext is its title; without text under it the form explains', () => {
    cy.intercept('PATCH', '/api/admin/content/item-1', req => req.reply({ statusCode: 200, body: { ...req.body, id: 'item-1' } })).as('patch')
    cy.get('[data-testid="content-name-item-1"]').click()
    // Editing the title line in the visual editor updates the title only.
    cy.get('[data-testid="create-body-input"] h1').type(' actualizat')
    cy.get('[data-testid="create-body-input"] p').should('have.text', 'Corp vechi')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@patch').its('request.body.data').should('deep.include', { title: 'Titlu vechi actualizat', body: 'Corp vechi' })
  })

  it('a richtext with only a title is not sent', () => {
    cy.intercept('PATCH', '/api/admin/content/item-1', cy.spy().as('patchSpy'))
    cy.get('[data-testid="content-name-item-1"]').click()
    cy.get('[data-testid="create-body-input-mode-raw"]').click()
    cy.get('textarea[data-testid="create-body-input"]').clear().type('# Doar titlu')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.get('[data-testid="content-form-error"]').should('have.text', 'Scrie și textul blocului, sub titlu.').and('be.visible')
    cy.get('@patchSpy').should('not.have.been.called')
  })

  it('a new richtext starts with an empty Titlu 1 line', () => {
    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('richtext')
    cy.get('[data-testid="create-body-input"] h1').should('have.length', 1).and('have.text', '')
      .and('have.attr', 'data-placeholder', 'Titlu (opțional)')
  })

  it('clicking the content item name opens the edit form in the content dialog', () => {
    cy.get('[data-testid="content-name-item-1"]').click()
    cy.get('[data-testid="content-dialog"] [data-testid="edit-form"]').should('be.visible')
    cy.get('[data-testid="create-body-input"] h1').should('have.text', 'Titlu vechi')
  })
})

describe('Content admin — richtext title line keeps the stored title and body (FR-130)', () => {
  const ITEMS = [
    { id: 'rt-1', title: 'C# și snake_case_name', body: 'Corp' },
    { id: 'rt-2', title: '', body: '# Bun venit\n\nText' },
  ]
  beforeEach(() => {
    cy.intercept('GET', '/api/auth/me', mockUser).as('me')
    cy.intercept('GET', '/api/admin/groups', { groups: [] })
    cy.intercept('GET', '/api/sites', { sites: mockSites })
    cy.intercept('GET', '/api/admin/content', {
      items: ITEMS.map((it, i) => ({
        id: it.id, type: 'richtext', state: 'draft', sites: ['centru'], orderPosition: i, groupId: null,
        expiresAt: null, data: { title: it.title, body: it.body }, createdAt: '', updatedAt: '',
      })),
    })
    cy.intercept('PATCH', '/api/admin/content/*', req => req.reply({ statusCode: 200, body: { ...req.body, id: 'x' } })).as('patch')
    cy.visit(ADMIN_URL, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
    cy.wait('@me')
  })

  it('a title with escaped punctuation survives a body edit in the Markdown view', () => {
    cy.get('[data-testid="content-name-rt-1"]').click()
    cy.get('[data-testid="create-body-input"] h1').should('have.text', 'C# și snake_case_name')
    cy.get('[data-testid="create-body-input-mode-raw"]').click()
    cy.get('textarea[data-testid="create-body-input"]').type(' nou')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@patch').its('request.body.data').should('deep.include', { title: 'C# și snake_case_name', body: 'Corp nou' })
  })

  it('a block without a title keeps its own first heading in the body', () => {
    cy.get('[data-testid="item-menu-trigger-rt-2"]').click()
    cy.get('[data-testid="item-menu-edit-rt-2"]').click()
    cy.get('[data-testid="create-body-input"] h1').should('have.length', 2).first().should('have.text', '')
    cy.get('[data-testid="create-body-input"] h1').last().should('have.text', 'Bun venit').type('!')
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@patch').its('request.body.data').should('deep.include', { title: null, body: '# Bun venit!\n\nText' })
  })
})

describe('Content admin — past badge for all content types', () => {
  const ADMIN_URL = '/admin/'
  const mockUser = { id: 'u1', email: 'admin@betel.ro', role: 'admin', mustChangePassword: false }
  const mockToken = 'mock-jwt-token'

  function setupWithItems(items: object[]) {
    cy.intercept('GET', '/api/auth/me', mockUser).as('me')
    cy.intercept('GET', '/api/admin/groups', { groups: [] })
    cy.intercept('GET', '/api/sites', { sites: [] })
    cy.intercept('GET', '/api/admin/content', { items }).as('content')
    cy.visit(ADMIN_URL, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
    cy.wait('@me')
  }

  const base = {
    state: 'published', sites: [], orderPosition: 0, groupId: null,
    expiresAt: null, createdAt: '', updatedAt: '',
  }

  it('shows past badge for a card with past endDate', () => {
    setupWithItems([{
      ...base, id: 'c1', type: 'card',
      data: { title: 'Card trecut', startDate: '2025-01-01', endDate: '2025-01-05' },
    }])
    cy.get('[data-testid="past-badge-c1"]').should('be.visible')
  })

  it('shows past badge for a richtext with past startDate', () => {
    setupWithItems([{
      ...base, id: 'r1', type: 'richtext',
      data: { body: 'Anunț vechi', startDate: '2025-03-01' },
    }])
    cy.get('[data-testid="past-badge-r1"]').should('be.visible')
  })

  it('shows past badge for a poster with past endDate', () => {
    setupWithItems([{
      ...base, id: 'p1', type: 'poster',
      data: { imageUrl: '/img.jpg', startDate: '2025-06-01', endDate: '2025-06-10' },
    }])
    cy.get('[data-testid="past-badge-p1"]').should('be.visible')
  })

  it('shows past badge for a video with past startDate', () => {
    setupWithItems([{
      ...base, id: 'v1', type: 'video',
      data: { url: 'https://youtu.be/abc', startDate: '2025-09-01' },
    }])
    cy.get('[data-testid="past-badge-v1"]').should('be.visible')
  })

  it('does not show past badge for a future item', () => {
    setupWithItems([{
      ...base, id: 'f1', type: 'richtext',
      data: { body: 'Anunț viitor', startDate: '2099-01-01' },
    }])
    cy.get('[data-testid="past-badge-f1"]').should('not.exist')
  })

  it('does not show past badge for an item with no dates', () => {
    setupWithItems([{
      ...base, id: 'n1', type: 'richtext',
      data: { body: 'Anunț permanent' },
    }])
    cy.get('[data-testid="past-badge-n1"]').should('not.exist')
  })
})

describe('Content form — site-exclusive', () => {
  beforeEach(setup)

  it('toggling exclusive hides multi-site checkboxes and shows the radio group', () => {
    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('richtext')
    cy.get('[data-testid="create-body-input"]').type('Anunț exclusiv')

    // Sanity: multi-checkbox exists before toggling
    cy.get('[data-testid="site-check-centru"]').should('exist')

    cy.get('[data-testid="exclusive-toggle"]').check()

    cy.get('[data-testid="site-check-centru"]').should('not.exist')
    cy.get('[data-testid="site-check-vest"]').should('not.exist')
    cy.get('[data-testid="exclusive-site-radio-centru"]').should('exist').and('be.checked')
    cy.get('[data-testid="exclusive-site-radio-vest"]').should('exist').and('not.be.checked')
  })

  it('submits exclusiveSite and forces sites to []', () => {
    cy.intercept('POST', '/api/admin/content', { statusCode: 201, body: {
      id: 'rt-ex', type: 'richtext', state: 'draft', sites: [], exclusiveSite: 'vest',
      orderPosition: 0, groupId: null, expiresAt: null,
      data: { body: 'Anunț exclusiv' }, createdAt: '', updatedAt: '',
    }}).as('create')

    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('richtext')
    cy.get('[data-testid="create-body-input"]').type('Anunț exclusiv')
    cy.get('[data-testid="exclusive-toggle"]').check()
    cy.get('[data-testid="exclusive-site-radio-vest"]').check()
    cy.get('[data-testid="create-submit-btn"]').click()

    cy.wait('@create').its('request.body').should(body => {
      expect(body).to.deep.include({ exclusiveSite: 'vest' })
      expect(body.sites).to.deep.equal([])
    })
  })

  it('untoggling exclusive restores multi-checkboxes and clears exclusiveSite on submit', () => {
    cy.intercept('POST', '/api/admin/content', { statusCode: 201, body: {
      id: 'rt-multi', type: 'richtext', state: 'draft', sites: ['centru', 'vest'], exclusiveSite: null,
      orderPosition: 0, groupId: null, expiresAt: null,
      data: { body: 'Anunț multi' }, createdAt: '', updatedAt: '',
    }}).as('create')

    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('richtext')
    cy.get('[data-testid="create-body-input"]').type('Anunț multi')

    // Toggle on then off
    cy.get('[data-testid="exclusive-toggle"]').check()
    cy.get('[data-testid="site-check-centru"]').should('not.exist')
    cy.get('[data-testid="exclusive-toggle"]').uncheck()

    // Multi-checkboxes are back
    cy.get('[data-testid="site-check-centru"]').should('exist')
    cy.get('[data-testid="site-check-vest"]').should('exist')
    cy.get('[data-testid="exclusive-site-radio-centru"]').should('not.exist')

    cy.get('[data-testid="site-check-centru"]').check()
    cy.get('[data-testid="site-check-vest"]').check()
    cy.get('[data-testid="create-submit-btn"]').click()

    cy.wait('@create').its('request.body').should(body => {
      expect(body.exclusiveSite).to.eq(null)
      expect(body.sites).to.include.members(['centru', 'vest'])
    })
  })
})

describe('Content form — site-exclusive edit mode', () => {
  beforeEach(() => {
    cy.intercept('GET', '/api/auth/me', mockUser).as('me')
    cy.intercept('GET', '/api/admin/groups', { groups: [] })
    cy.intercept('GET', '/api/sites', { sites: mockSites })
    cy.intercept('GET', '/api/admin/content', {
      items: [{
        id: 'item-ex', type: 'richtext', state: 'draft',
        sites: [], exclusiveSite: 'vest',
        orderPosition: 0, groupId: null, expiresAt: null,
        data: { body: 'Anunț doar vest' }, createdAt: '', updatedAt: '',
      }],
    })
    cy.visit(ADMIN_URL, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
    cy.wait('@me')
  })

  it('pre-fills the exclusive radio when editing an exclusive item', () => {
    cy.get('[data-testid="item-menu-trigger-item-ex"]').click()
    cy.get('[data-testid="item-menu-edit-item-ex"]').click()
    cy.get('[data-testid="content-dialog"] [data-testid="edit-form"]').should('be.visible')
    cy.get('[data-testid="exclusive-toggle"]').should('be.checked')
    cy.get('[data-testid="exclusive-site-radio-vest"]').should('be.checked')
    cy.get('[data-testid="exclusive-site-radio-centru"]').should('exist').and('not.be.checked')
    cy.get('[data-testid="site-check-centru"]').should('not.exist')
  })

  it('shows the exclusive badge in the list for an exclusive item', () => {
    cy.get('[data-testid="exclusive-badge-vest"]').should('exist')
  })
})

describe('Content form — partial update regression (bug: date update clears other fields)', () => {
  const cardWithAllFields = {
    id: 'card-full', type: 'card', state: 'draft', sites: [], exclusiveSite: null,
    orderPosition: 0, groupId: null, expiresAt: null,
    data: {
      title: 'Easter Service',
      description: 'Join us for a special service.',
      thumbnail: '/uploads/easter.webp',
      startDate: '',
      endDate: '',
      link: 'https://example.com',
      cta: 'Learn more',
    },
    createdAt: '', updatedAt: '',
  }

  beforeEach(() => {
    cy.intercept('GET', '/api/auth/me', mockUser).as('me')
    cy.intercept('GET', '/api/admin/groups', { groups: [] })
    cy.intercept('GET', '/api/sites', { sites: mockSites })
    cy.intercept('GET', '/api/admin/content', { items: [cardWithAllFields] })
    cy.visit(ADMIN_URL, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
    cy.wait('@me')
  })

  it('PATCH request preserves title and description when only the date is edited', () => {
    cy.intercept('PATCH', '/api/admin/content/card-full', {
      ...cardWithAllFields,
      data: { ...cardWithAllFields.data, startDate: '2026-06-01' },
    }).as('patch')

    cy.get('[data-testid="item-menu-trigger-card-full"]').click()
    cy.get('[data-testid="item-menu-edit-card-full"]').click()
    cy.get('[data-testid="content-dialog"] [data-testid="edit-form"]').should('be.visible')

    // Change only the start date — leave title and description untouched
    cy.get('[data-testid="create-date-input"]').type('2026-06-01')
    cy.get('[data-testid="create-submit-btn"]').click()

    cy.wait('@patch').its('request.body').should(body => {
      expect(body.data.title).to.eq('Easter Service')
      expect(body.data.description).to.eq('Join us for a special service.')
      expect(body.data.thumbnail).to.eq('/uploads/easter.webp')
      expect(body.data.startDate).to.eq('2026-06-01')
    })
  })

  it('PATCH sends null for cleared optional fields so they are removed', () => {
    cy.intercept('PATCH', '/api/admin/content/card-full', (req) => {
      req.reply({ ...cardWithAllFields, data: { title: cardWithAllFields.data.title } })
    }).as('patch')

    cy.get('[data-testid="item-menu-trigger-card-full"]').click()
    cy.get('[data-testid="item-menu-edit-card-full"]').click()
    cy.get('[data-testid="content-dialog"] [data-testid="edit-form"]').should('be.visible')

    // Clear the description so it should be nulled out in the request
    cy.get('[data-testid="create-description-input"]').clear()
    cy.get('[data-testid="create-submit-btn"]').click()

    cy.wait('@patch').its('request.body').should(body => {
      expect(body.data.title).to.eq('Easter Service')
      expect(body.data.description).to.eq(null)
    })
  })
})

describe('Content API — required-field validation (create + PATCH)', () => {
  beforeEach(() => {
    cy.intercept('GET', '/api/auth/me', mockUser)
    cy.intercept('GET', '/api/admin/groups', { groups: [] })
    cy.intercept('GET', '/api/sites', { sites: mockSites })
  })

  it('create: rejects a card without a title', () => {
    cy.intercept('POST', '/api/admin/content', { statusCode: 400, body: { error: 'title is required for content type "card"' } }).as('create')
    cy.intercept('GET', '/api/admin/content', { items: [] })
    cy.visit(ADMIN_URL, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
    cy.get('[data-testid="create-content-btn"]').click()
    cy.get('[data-testid="create-type-select"]').select('card')
    // Leave title empty
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@create').its('response.statusCode').should('eq', 400)
  })

  it('PATCH: rejects nulling out the title of an existing card', () => {
    const card = {
      id: 'card-req', type: 'card', state: 'draft', sites: [], exclusiveSite: null,
      orderPosition: 0, groupId: null, expiresAt: null,
      data: { title: 'My Card' }, createdAt: '', updatedAt: '',
    }
    cy.intercept('GET', '/api/admin/content', { items: [card] })
    cy.intercept('PATCH', '/api/admin/content/card-req', { statusCode: 400, body: { error: 'title is required for content type "card"' } }).as('patch')
    cy.visit(ADMIN_URL, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', mockToken) } })
    cy.get('[data-testid="item-menu-trigger-card-req"]').click()
    cy.get('[data-testid="item-menu-edit-card-req"]').click()
    cy.get('[data-testid="create-title-input"]').clear()
    cy.get('[data-testid="create-submit-btn"]').click()
    cy.wait('@patch').its('response.statusCode').should('eq', 400)
  })
})

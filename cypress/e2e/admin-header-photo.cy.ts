/**
 * Adding, replacing and removing a site's header photo on the Locations page (spec 17, FR-151),
 * and its single entry in the media library (FR-152).
 */
import { pressKey } from '../support/keyboard'
import { SITES_WITH_PHOTO, headerImage, jpegFile, uploadedJpeg } from '../support/helpers/header-photo'

const centru = SITES_WITH_PHOTO[0]
const without = { ...centru, headerImage: null }
const card = '[data-testid="header-photo-centru"]'
const dialog = '[data-testid="header-photo-dialog"]'

function open(site: object, path = '/admin/locations') {
  cy.intercept('GET', '/api/auth/me', { id: 'u1', email: 'admin@betel.ro', role: 'super-admin', mustChangePassword: false }).as('me')
  cy.intercept('GET', '/api/admin/content', { items: [] })
  cy.intercept('GET', '/api/admin/groups', { groups: [] })
  cy.intercept('GET', '/api/admin/languages', { languages: [] })
  cy.intercept('GET', '/api/sites', { sites: [site] }).as('sites')
  cy.visit(path, { onBeforeLoad(win) { win.localStorage.setItem('betel-admin-token', 'mock') } })
  cy.wait('@me')
}

function choose(width: number, height: number, padTo = 0) {
  jpegFile(width, height, padTo).then(contents => {
    cy.get(`${card} [data-testid="header-photo-input"]`).selectFile({ contents, fileName: 'sala.jpg', mimeType: 'image/jpeg' }, { force: true })
  })
  cy.get(`${dialog} img`).should('exist')
  cy.get('[data-testid="header-photo-save"]').should('be.enabled')
}

describe('Admin — site header photo', () => {
  it('crops a file over the upload limit to 2400 × 1200 and shows it on the card', () => {
    open(without)
    cy.get(`${card} [data-testid="header-photo-current"]`).should('not.exist')
    let sent: ArrayBuffer | null = null
    cy.intercept('PUT', '/api/admin/sites/centru/header-image', req => {
      sent = req.body as ArrayBuffer
      req.reply(centru)
    }).as('put')

    choose(3200, 2400, 6 * 1024 * 1024)
    cy.get('[data-testid="header-photo-small"]').should('not.exist')
    cy.get('[data-testid="header-photo-zoom"]').should('have.focus')
    cy.intercept('GET', '/api/sites', { sites: [centru] })
    cy.get('[data-testid="header-photo-save"]').click()
    cy.wait('@put').then(async () => {
      expect(sent!.byteLength).to.be.lessThan(5 * 1024 * 1024)
      const image = await uploadedJpeg(sent!)
      expect([image.width, image.height]).to.deep.equal([2400, 1200])
    })
    cy.get(dialog).should('not.exist')
    cy.contains('Fotografie salvată').should('be.visible')
    cy.get(`${card} [data-testid="header-photo-current"]`).should('have.attr', 'src', headerImage().variants[0].url)
    cy.focused().should('contain', 'Înlocuiește')
  })

  it('saves the part that was dragged into the frame', () => {
    open(without)
    let sent: ArrayBuffer | null = null
    cy.intercept('PUT', '/api/admin/sites/centru/header-image', req => { sent = req.body as ArrayBuffer; req.reply(centru) }).as('put')
    choose(4000, 1000)   // red | blue, twice as wide as the frame
    cy.get('[data-testid="header-photo-frame"]').then($frame => {
      const box = $frame[0].getBoundingClientRect()
      const at = (x: number) => ({ clientX: box.left + x, clientY: box.top + 50, force: true })
      cy.get('[data-testid="container"]').trigger('mousedown', at(10))
      cy.document().trigger('mousemove', at(box.width)).trigger('mouseup', at(box.width))
    })
    cy.get('[data-testid="header-photo-save"]').click()
    cy.wait('@put').then(async () => {
      const image = await uploadedJpeg(sent!)
      const canvas = document.createElement('canvas')
      canvas.width = image.width; canvas.height = image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      const [r, , b] = ctx.getImageData(image.width - 20, 20, 1, 1).data
      expect(r, 'only the red half is left').to.be.greaterThan(200)
      expect(b).to.be.lessThan(60)
    })
  })

  it('warns about a small photo, asks before discarding, and keeps the dialog when saving fails', () => {
    open(centru)
    choose(900, 600)
    cy.get('[data-testid="header-photo-small"]').should('be.visible')

    cy.intercept('PUT', '/api/admin/sites/centru/header-image', { statusCode: 500, body: { error: 'x' } }).as('put')
    cy.get('[data-testid="header-photo-save"]').click()
    cy.wait('@put')
    cy.get('[data-testid="header-photo-error"]').should('be.visible')

    cy.get('[data-testid="header-photo-zoom"]').focus()
    pressKey('ArrowUp')
    cy.get('[data-testid="header-photo-zoom"]').should('not.have.value', '1')
    cy.get('[data-testid="header-photo-close"]').click()
    cy.get('[data-testid="discard-confirm-discard"]').click()
    cy.get(dialog).should('not.exist')
    cy.get(`${card} [data-testid="header-photo-current"]`).should('exist')
  })

  it('releases a photo that finishes loading after the page was left', () => {
    open(without)
    cy.intercept('GET', '/api/admin/media*', { media: [], items: [] })
    let finish = () => {}
    cy.window().then(win => {
      cy.stub(win.HTMLImageElement.prototype, 'decode').callsFake(() => new Promise<void>(resolve => { finish = resolve })).as('decode')
      cy.spy(win.URL, 'revokeObjectURL').as('revoke')
    })
    jpegFile(2400, 1200).then(contents => {
      cy.get(`${card} [data-testid="header-photo-input"]`).selectFile({ contents, fileName: 'sala.jpg', mimeType: 'image/jpeg' }, { force: true })
    })
    cy.get('@decode').should('have.been.calledOnce')
    cy.get('a[href="/admin/media"]').first().click({ force: true })
    cy.get(card).should('not.exist')
    cy.get('@revoke').should('not.have.been.called').then(() => finish())
    cy.get('@revoke').should('have.been.calledOnce')
  })

  it('refuses a file that is not a readable image', () => {
    open(without)
    cy.get(`${card} [data-testid="header-photo-input"]`)
      .selectFile({ contents: Cypress.Buffer.from('nope'), fileName: 'x.jpg', mimeType: 'image/jpeg' }, { force: true })
    cy.get(card).contains('Fișierul nu poate fi citit ca imagine').should('be.visible')
    cy.get(dialog).should('not.exist')
  })

  it('removes the photo after a confirmation', () => {
    open(centru)
    cy.intercept('DELETE', '/api/admin/sites/centru/header-image', without).as('delete')
    let answer = false
    cy.on('window:confirm', () => answer)
    cy.get(card).contains('Elimină').click()
    cy.get('@delete.all').should('have.length', 0)
    cy.then(() => { answer = true })
    cy.intercept('GET', '/api/sites', { sites: [without] })
    cy.get(card).contains('Elimină').click()
    cy.wait('@delete')
    cy.get(`${card} [data-testid="header-photo-current"]`).should('not.exist')
    cy.get(card).contains('Adaugă fotografie').should('be.visible')
  })

  it('is one library entry, named after its location and protected', () => {
    cy.intercept('GET', '/api/admin/media', { media: [{
      id: 'm1', url: '/uploads/a.webp', filename: 'a.webp', originalName: 'sala.jpg', size: 1, mimeType: 'image/webp', createdAt: '2026-12-31T00:00:00Z',
      variants: [640, 960, 1440, 1920, 2400].map(w => ({ filename: w === 2400 ? 'a.webp' : `a-w${w}.webp`, width: w, height: w / 2, size: 1 })),
      usedBy: [{ id: 'centru', type: 'site', name: 'Centru' }],
    }] })
    open(centru, '/admin/media')
    cy.get('[data-testid="media-card"]').should('have.length', 1).and('contain', 'Locație: Centru')
    cy.get('[data-testid="media-card"] img').should('have.attr', 'src', '/uploads/a-w640.webp')
    cy.get('[data-testid="delete-media-btn"]').should('not.exist')
  })
})

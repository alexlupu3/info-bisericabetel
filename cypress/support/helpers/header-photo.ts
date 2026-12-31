/** Header photos of sites (spec 17): a site with one, and image files made in the browser. */
import { SITES_FIXTURE } from './public'

const WIDTHS = [640, 960, 1440, 1920, 2400]
const file = (width: number, version: string) => `/icons/icon-512.png?${version}=${width}`

export const headerImage = (version = 'w') => ({
  url: file(2400, version), width: 2400, height: 1200,
  variants: WIDTHS.map(width => ({ url: file(width, version), width })),
})

/** Centru has a photo, Vest does not. */
export const SITES_WITH_PHOTO = SITES_FIXTURE.sites.map(s => ({ ...s, headerImage: s.slug === 'centru' ? headerImage() : null }))

/** A JPEG whose left half is red and right half blue; `padTo` makes the file at least that many bytes. */
export function jpegFile(width: number, height: number, padTo = 0): Cypress.Chainable<Cypress.Buffer> {
  return cy.window().then(async win => {
    const canvas = win.document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, width / 2, height)
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(width / 2, 0, width / 2, height)
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/jpeg', 0.9))
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const padded = new Uint8Array(Math.max(bytes.length, padTo))   // bytes after the image are ignored
    padded.set(bytes)
    return Cypress.Buffer.from(padded)
  })
}

/** The JPEG inside a multipart request body. */
export async function uploadedJpeg(body: ArrayBuffer): Promise<ImageBitmap> {
  const bytes = new Uint8Array(body)
  const start = bytes.findIndex((b, i) => b === 0xff && bytes[i + 1] === 0xd8)
  return createImageBitmap(new Blob([bytes.slice(start)], { type: 'image/jpeg' }))
}

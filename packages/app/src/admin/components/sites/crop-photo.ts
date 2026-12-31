import { HEADER_IMAGE_WIDTH } from '@betel/shared'

export interface CropArea { x: number; y: number; width: number; height: number }

/** A chosen file, decoded by the browser. Call `release()` when done with it. */
export interface LoadedPhoto {
  image: HTMLImageElement
  url: string
  name: string
  release: () => void
}

const MAX_UPLOAD = 5 * 1024 * 1024
const JPEG_QUALITIES = [0.92, 0.8, 0.65]

/** Rejects when the browser cannot read the file as an image. */
export async function loadPhoto(file: File): Promise<LoadedPhoto> {
  const url = URL.createObjectURL(file)
  const release = () => URL.revokeObjectURL(url)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('empty image')
    return { image, url, name: file.name, release }
  } catch (e) {
    release()
    throw e
  }
}

/** Draws the selected area at up to 2400 × 1200 px, never enlarged, as a JPEG under the upload limit. */
export async function cropPhoto(photo: LoadedPhoto, area: CropArea): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(2, Math.min(HEADER_IMAGE_WIDTH, Math.round(area.width)))
  canvas.height = Math.round(canvas.width / 2)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no 2d canvas')
  ctx.imageSmoothingQuality = 'high'
  // JPEG has no transparency; without this, clear pixels turn black.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(photo.image, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height)
  for (const quality of JPEG_QUALITIES) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!blob) break
    if (blob.size <= MAX_UPLOAD) return blob
  }
  throw new Error('could not encode the crop')
}

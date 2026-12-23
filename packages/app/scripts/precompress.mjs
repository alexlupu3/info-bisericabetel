/**
 * Writes a `.br` and a `.gz` next to every text file of the build, for the API to serve as they
 * are (ADR-013). Runs last in `pnpm build`, after the service worker's precache list is made, so
 * the copies are never precached.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const TEXT = /\.(js|css|svg|json|webmanifest|txt|xml)$/
/** Smaller files fit in one network packet anyway. */
const MIN_BYTES = 1024

const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile() && TEXT.test(f.name))
  .map(f => path.join(f.parentPath, f.name))

let before = 0, after = 0, count = 0
await Promise.all(files.map(async file => {
  const data = readFileSync(file)
  if (data.length < MIN_BYTES) return
  const [br, gz] = await Promise.all([
    promisify(brotliCompress)(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } }),
    promisify(gzip)(data, { level: 9 }),
  ])
  writeFileSync(`${file}.br`, br)
  writeFileSync(`${file}.gz`, gz)
  before += data.length
  after += br.length
  count++
}))
console.log(`precompressed ${count} files: ${Math.round(before / 1024)} kB → ${Math.round(after / 1024)} kB (brotli)`)

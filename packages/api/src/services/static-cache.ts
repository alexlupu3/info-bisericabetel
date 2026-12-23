import path from 'node:path'

/**
 * Cache-Control of a file of the built app (ADR-013). Judged by its path inside `root`: a folder
 * above the root may be called anything, `assets` included.
 */
export function staticCacheControl(root: string, filePath: string): string {
  // The compressed copy (`sw.js.br`) follows the rules of the file it stands for.
  const file = path.relative(root, filePath).split(path.sep).join('/').replace(/\.(br|gz)$/, '')
  // Vite hashes these filenames — safe to cache forever
  if (file.startsWith('assets/')) return 'public, max-age=31536000, immutable'
  // Always revalidate: entry point + service worker files must stay fresh
  if (/(\.html|sw\.js|registerSW\.js|\.webmanifest)$/.test(file) || file.includes('workbox-')) return 'no-cache'
  // Fonts, icons — stable but not hashed; cache for a day
  return 'public, max-age=86400'
}

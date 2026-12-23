/** Cache-Control of a file of the built app (ADR-013), from its path on disk. */
export function staticCacheControl(filePath: string): string {
  // The compressed copy (`sw.js.br`) follows the rules of the file it stands for.
  const file = filePath.replace(/\.(br|gz)$/, '')
  // Vite hashes these filenames — safe to cache forever
  if (file.includes('/assets/')) return 'public, max-age=31536000, immutable'
  // Always revalidate: entry point + service worker files must stay fresh
  if (/(\.html|sw\.js|registerSW\.js|\.webmanifest)$/.test(file) || file.includes('workbox-')) return 'no-cache'
  // Fonts, icons — stable but not hashed; cache for a day
  return 'public, max-age=86400'
}

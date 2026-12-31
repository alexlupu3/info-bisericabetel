// Global Cypress support file — loaded before every spec
import './commands'

// Catch-all for API calls a spec did not stub. Without it they fall through the Vite proxy to
// :3100: a 500 when no API runs, but live responses (401s that end the admin session) when
// `pnpm dev:api` is up. Registered in a root hook, so it is the oldest intercept of every test,
// and Cypress tries the newest first: any stub a spec defines still wins. A spec's spy-only
// intercept (no response) now ends here too, instead of at a server.
beforeEach(() => {
  cy.intercept({ pathname: /^\/api\// }, req => {
    Cypress.log({
      name: 'unstubbed',
      message: `${req.method} ${req.url} → 404`,
    })
    req.reply({ statusCode: 404, body: { error: 'Not stubbed in this Cypress spec' } })
  })
})

// A one-time announcement (FR-153) would cover the public pages while its window is open: every
// spec runs as a device that has already seen it, except the one that tests announcements.
const SEEN_ANNOUNCEMENTS = ['new-year-2027']
Cypress.on('window:before:load', win => {
  if (Cypress.spec.name === 'announcements.cy.ts') return
  for (const id of SEEN_ANNOUNCEMENTS) win.localStorage.setItem(`betel-announcement:${id}`, 'cypress')
})

import type { FastifyInstance } from 'fastify'
import { listSites } from '../services/sites.js'

export async function sitesRoutes(app: FastifyInstance) {
  app.get('/sites', async () => {
    return { sites: await listSites() }
  })
}

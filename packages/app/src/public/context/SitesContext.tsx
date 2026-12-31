import { createContext, useContext, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import { safeGet, safeSet } from '../utils/storage'
import type { Site } from '@betel/shared'

const SitesContext = createContext<Site[]>([])
const SitesConfirmedContext = createContext(false)

const STORAGE_KEY = 'betel-sites'

/**
 * The list from the last visit. The service worker's page knows no sites until /api/sites
 * answers; without this a site's photo would push the page down when it arrives (spec 17 §6.5).
 */
function readStoredSites(): { sites: Site[] } | undefined {
  try {
    const sites = JSON.parse(safeGet(STORAGE_KEY) ?? 'null') as Site[] | null
    if (Array.isArray(sites) && sites.length > 0 && sites.every(s => typeof s?.slug === 'string' && typeof s.name === 'string')) return { sites }
  } catch { /* written by something else: ignore it */ }
  return undefined
}

export function SitesProvider({ children }: { children: React.ReactNode }) {
  const [stored] = useState(readStoredSites)
  const { data, isPlaceholderData } = useQuery({
    queryKey: ['sites'],
    queryFn: api.sites,
    staleTime: Infinity,
    placeholderData: stored,   // still fetched
  })
  useEffect(() => {
    if (data && !isPlaceholderData) safeSet(STORAGE_KEY, JSON.stringify(data.sites))
  }, [data, isPlaceholderData])
  return (
    <SitesContext.Provider value={data?.sites ?? []}>
      <SitesConfirmedContext.Provider value={data !== undefined && !isPlaceholderData}>
        {children}
      </SitesConfirmedContext.Provider>
    </SitesContext.Provider>
  )
}

export function useSites() {
  return useContext(SitesContext)
}

/** False while the list is missing or from the last visit: a site absent from it may still exist. */
export function useSitesConfirmed() {
  return useContext(SitesConfirmedContext)
}

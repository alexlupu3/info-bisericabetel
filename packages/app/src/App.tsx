import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { SitesProvider } from './public/context/SitesContext'
import { LanguageProvider } from './public/context/LanguageContext'
import { SeriesProvider } from './public/context/SeriesContext'
import HomePage from './public/pages/HomePage'
import ItemPage from './public/pages/ItemPage'
import SeriesPage from './public/pages/SeriesPage'
import AnnouncementHost from './public/announcements/AnnouncementHost'
import ErrorBoundary from './ErrorBoundary'

const AdminApp = lazy(() => import('./admin/AdminApp'))

function SharedPublicRoute({ page = 'home' }: { page?: 'home' | 'item' | 'series' }) {
  return (
    <ErrorBoundary>
      <SitesProvider>
        <LanguageProvider>
          <SeriesProvider>
            {page === 'item' ? <ItemPage /> : page === 'series' ? <SeriesPage /> : <HomePage />}
          </SeriesProvider>
          {page === 'home' && <AnnouncementHost />}
        </LanguageProvider>
      </SitesProvider>
    </ErrorBoundary>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<SharedPublicRoute />} />
      <Route path="/:siteSlug" element={<SharedPublicRoute />} />
      {/* Per-item page (spec 03 FR-069): the canonical URL of one content item */}
      <Route path="/i/:itemId" element={<SharedPublicRoute page="item" />} />
      {/* Series page (spec 10 FR-121) */}
      <Route path="/serie/:seriesSlug" element={<SharedPublicRoute page="series" />} />
      <Route path="/admin/*" element={
        <Suspense fallback={null}>
          <AdminApp />
        </Suspense>
      } />
    </Routes>
  )
}

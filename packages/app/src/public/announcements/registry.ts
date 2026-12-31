import type { Announcement } from './types'

/** The first eligible one shows; at most one per page load. The list may be empty. */
export const ANNOUNCEMENTS: Announcement[] = [
  // Temporary: remove after 10 January 2027 (steps in memory/open-questions.md).
  {
    id: 'new-year-2027',
    from: '2027-01-01T00:00:00+02:00',
    until: '2027-01-11T00:00:00+02:00', // through 10 January, 23:59
    load: () => import('./new-year-2027/NewYear2027'),
  },
]

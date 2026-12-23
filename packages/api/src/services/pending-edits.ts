// Remembers which translated fields were edited by hand while a background translation job for
// the same entity was queued or running, so that job does not overwrite them. In-process only,
// like the queue it works with (keyed-queue.ts): a restart drops the jobs and the edits alike.

export interface PendingJob {
  /** True when `field` of `locale` was edited by hand after this job was registered. */
  isEdited(locale: string, field: string): boolean
  /** Forgets the job; call it once the job has finished. */
  end(): void
}

export interface PendingEdits {
  /** Registers a job for `key`. Call it when the job is queued, not when it starts. */
  begin(key: string): PendingJob
  /** Records a hand edit for every job of `key` that is still queued or running. */
  mark(key: string, locale: string, fields: string[]): void
  /** Keys with registered jobs (for tests). */
  size(): number
}

export function createPendingEdits(): PendingEdits {
  const jobs = new Map<string, Set<Set<string>>>()
  const id = (locale: string, field: string) => JSON.stringify([locale, field])
  return {
    begin(key) {
      const edited = new Set<string>()
      const active = jobs.get(key) ?? new Set()
      active.add(edited)
      jobs.set(key, active)
      return {
        isEdited: (locale, field) => edited.has(id(locale, field)),
        end() {
          active.delete(edited)
          if (active.size === 0 && jobs.get(key) === active) jobs.delete(key)
        },
      }
    },
    mark(key, locale, fields) {
      for (const edited of jobs.get(key) ?? []) for (const f of fields) edited.add(id(locale, f))
    },
    size: () => jobs.size,
  }
}

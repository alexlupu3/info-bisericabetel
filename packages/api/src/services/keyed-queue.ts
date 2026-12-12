// Runs async jobs one after another per key (for example per series), in the order they were
// queued; jobs of different keys run independently. In-process only: the API runs as a single
// process (one container, see docs/architecture/deployment.md).

export interface KeyedQueue {
  /** Queues `job` after every job already queued for `key`; resolves when it has run. */
  run(key: string, job: () => Promise<void>): Promise<void>
  /** Keys with queued or running jobs (for tests). */
  size(): number
}

export function createKeyedQueue(): KeyedQueue {
  const tails = new Map<string, Promise<void>>()
  return {
    run(key, job) {
      const previous = tails.get(key) ?? Promise.resolve()
      // A failed job does not stop the next one; each job handles its own errors.
      const next = previous.then(job).catch(() => {})
      tails.set(key, next)
      void next.then(() => { if (tails.get(key) === next) tails.delete(key) })
      return next
    },
    size: () => tails.size,
  }
}

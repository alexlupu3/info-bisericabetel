// Counts attempts per key in memory (FR-149). Counters are lost on restart, which is fine for the
// single container this runs in.

export interface AttemptLimiterOptions {
  max: number
  windowMs: number
  /** Oldest keys are dropped beyond this, so a flood cannot fill the memory. */
  maxEntries?: number
  now?: () => number
}

export class AttemptLimiter {
  private readonly entries = new Map<string, { count: number; endsAt: number }>()
  private readonly max: number
  private readonly windowMs: number
  private readonly maxEntries: number
  private readonly now: () => number

  constructor({ max, windowMs, maxEntries = 10_000, now = Date.now }: AttemptLimiterOptions) {
    this.max = max
    this.windowMs = windowMs
    this.maxEntries = maxEntries
    this.now = now
  }

  /**
   * Counts one attempt. Returns 0 when it may go ahead, otherwise the seconds left until the window
   * ends. Call it before checking the password, so parallel guesses cannot slip past the limit, and
   * `clear()` after a correct one.
   */
  take(key: string): number {
    const now = this.now()
    let entry = this.entries.get(key)
    if (!entry || entry.endsAt <= now) {
      this.entries.delete(key) // so the new window is also the newest entry
      entry = { count: 0, endsAt: now + this.windowMs }
      this.entries.set(key, entry)
      if (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!)
    }
    if (entry.count >= this.max) return Math.ceil((entry.endsAt - now) / 1000)
    entry.count += 1
    return 0
  }

  clear(key: string): void {
    this.entries.delete(key)
  }
}

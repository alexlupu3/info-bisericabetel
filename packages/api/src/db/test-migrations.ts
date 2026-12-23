import { sql } from './client.js'
import { runMigrations } from './migrate.js'

/** For tests only: the test files run in parallel processes, so one migrates while the others wait. */
export async function migrateTestDatabase(): Promise<void> {
  const lock = await sql.reserve()
  try {
    await lock`SELECT pg_advisory_lock(1900)`
    await runMigrations()
  } finally {
    await lock`SELECT pg_advisory_unlock(1900)`
    lock.release()
  }
}

/** For tests only: `email_settings` has one row, so the test files that change it take turns. */
export async function lockEmailSettings(): Promise<() => Promise<void>> {
  const lock = await sql.reserve()
  await lock`SELECT pg_advisory_lock(2000)`
  return async () => {
    await lock`SELECT pg_advisory_unlock(2000)`
    lock.release()
  }
}

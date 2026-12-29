import { ApiError, type ApiErrorKind, type ApiSettings, downloadDeliveries, sendScans } from './api.ts'
import { applyResults, type Database, getPendingScans, replaceDeliveries } from './db.ts'

let running: Promise<ApiErrorKind | null> | null = null
/** True when a sync was requested after the last download started, so that download may be out of date. */
let again = false
/** True when a sync was requested during the current attempt. */
let joined = false

/**
 * Sends the pending scans, then downloads the deliveries. Only one sync runs at a time. A call during a sync joins it,
 * and always gets deliveries downloaded after the call. If the sync it joined fails, there is one more attempt.
 * Returns what went wrong, or null. It rejects only when the local database fails.
 */
export function sync(db: Database, settings: ApiSettings): Promise<ApiErrorKind | null> {
  again = true
  if (running) joined = true
  running ??= attempt(db, settings).finally(() => {
    running = null
  })
  return running
}

/** A request can die while the app is in the background, and the call that finds it dying must not be lost. */
async function attempt(db: Database, settings: ApiSettings): Promise<ApiErrorKind | null> {
  let problem: ApiErrorKind | null
  do {
    joined = false
    problem = await run(db, settings)
  } while (problem && joined)
  return problem
}

async function run(db: Database, settings: ApiSettings): Promise<ApiErrorKind | null> {
  try {
    do {
      for (let batch = getPendingScans(db); batch.length > 0; batch = getPendingScans(db)) {
        const settled = applyResults(db, await sendScans(settings, batch))
        // Without this check, an answer that settles nothing would be asked for again forever.
        if (settled === 0) throw new ApiError('invalid_response')
      }
      again = false
      replaceDeliveries(db, await downloadDeliveries(settings), new Date().toISOString())
      // A scan saved during the download would otherwise wait for the next sync.
    } while (again || getPendingScans(db).length > 0)
    return null
  } catch (error) {
    if (error instanceof ApiError) return error.kind
    throw error
  }
}

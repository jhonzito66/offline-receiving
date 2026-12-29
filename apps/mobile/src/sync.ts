import type { Scan } from '@offline-receiving/shared'
import { ApiError, type ApiErrorKind, type ApiSettings, downloadDeliveries, sendScans } from './api.ts'
import { applyResults, type Database, getPendingScans, replaceDeliveries } from './db.ts'

let running: Promise<ApiErrorKind | null> | null = null

/**
 * Sends the pending scans, then downloads the deliveries. A call during a sync gets the result of that sync.
 * Returns what went wrong, or null. It rejects only when the local database fails.
 */
export function sync(db: Database, settings: ApiSettings): Promise<ApiErrorKind | null> {
  running ??= run(db, settings).finally(() => {
    running = null
  })
  return running
}

async function run(db: Database, settings: ApiSettings): Promise<ApiErrorKind | null> {
  // Scans the server cannot read. They stay pending, and this run does not send them again.
  // shortcut: 100 of them would fill every batch, so exclude them in getPendingScans if that can ever happen.
  const unreadable = new Set<string>()
  const nextBatch = () => getPendingScans(db).filter(({ id }) => !unreadable.has(id))
  try {
    do {
      for (let batch = nextBatch(); batch.length > 0; batch = nextBatch()) {
        // Without this check, an answer that settles nothing would be asked for again forever.
        if ((await send(db, settings, batch, unreadable)) === 0) throw new ApiError('invalid_response')
      }
      replaceDeliveries(db, await downloadDeliveries(settings), new Date().toISOString())
      // A scan saved during the download would otherwise wait for the next sync.
    } while (nextBatch().length > 0)
  } catch (error) {
    if (error instanceof ApiError) return error.kind
    throw error
  }
  return unreadable.size > 0 ? 'bad_request' : null
}

/**
 * Returns how many scans were settled or found unreadable.
 * One unreadable scan makes the server refuse the whole request, so a refused batch is halved until that scan is alone.
 */
async function send(db: Database, settings: ApiSettings, scans: Scan[], unreadable: Set<string>): Promise<number> {
  try {
    return applyResults(db, await sendScans(settings, scans))
  } catch (error) {
    if (!(error instanceof ApiError) || error.kind !== 'bad_request') throw error
  }
  const [first] = scans
  if (first && scans.length === 1) {
    unreadable.add(first.id)
    return 1
  }
  const half = Math.ceil(scans.length / 2)
  const settled = await send(db, settings, scans.slice(0, half), unreadable)
  return settled + (await send(db, settings, scans.slice(half), unreadable))
}

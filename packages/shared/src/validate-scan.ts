import type { Scan } from './types.ts'

// Lowercase only: PostgreSQL returns UUIDs in lowercase, and results are matched to scans by exact text.
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
// Printable ASCII, which Code 128 can encode, with no space at either end.
const CODE = /^[!-~]([ -~]*[!-~])?$/
// PostgreSQL has no year 0000.
const UTC_TIME = /^(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/

/**
 * Checks one item of a sync request.
 * `id` is null when it is not a UUID, so the item cannot be answered and the whole request is refused.
 * `scan` is null when any field is invalid. With an `id`, that scan alone is rejected as `invalid_scan`.
 */
export function validateScan(value: unknown): { id: string | null; scan: Scan | null } {
  const { id, deliveryId, barcode, scannedAt } = (value ?? {}) as Record<string, unknown>
  if (!matches(UUID, id)) return { id: null, scan: null }
  if (!matches(CODE, deliveryId) || !matches(CODE, barcode) || !isUtcTime(scannedAt)) return { id, scan: null }
  return { id, scan: { id, deliveryId, barcode, scannedAt } }
}

function matches(pattern: RegExp, value: unknown): value is string {
  return typeof value === 'string' && pattern.test(value)
}

function isUtcTime(value: unknown): value is string {
  if (!matches(UTC_TIME, value)) return false
  const time = new Date(value)
  // JavaScript may turn 30 February into 2 March, which PostgreSQL refuses.
  return !Number.isNaN(time.getTime()) && time.toISOString().startsWith(value.slice(0, 19))
}

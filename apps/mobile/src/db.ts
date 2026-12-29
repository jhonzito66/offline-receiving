import { MAX_SCANS_PER_SYNC } from '@offline-receiving/shared'
import type { Delivery, PackingListBox, Scan, ScanResult } from '@offline-receiving/shared'
import type { SQLiteDatabase } from 'expo-sqlite'

/**
 * Only synchronous calls: with the async API, a scan saved while another transaction is open becomes part of it, and is
 * lost if that transaction rolls back.
 */
export type Database = Pick<
  SQLiteDatabase,
  'execSync' | 'runSync' | 'getAllSync' | 'getFirstSync' | 'withTransactionSync'
>

export interface StoredScan extends Scan {
  status: 'pending' | 'synced' | 'rejected'
  /** The server's answer. Null unless the status is `rejected`. */
  rejection: Extract<ScanResult, { status: 'rejected' }> | null
}

export type SaveScanResult =
  | { status: 'saved'; box: PackingListBox }
  | { status: 'refused'; reason: 'empty_code' | 'not_on_packing_list' | 'delivery_closed' }
  /** `deliveryId` is where the box was scanned, which may be another delivery. */
  | { status: 'refused'; reason: 'already_scanned'; deliveryId: string }
  | { status: 'refused'; reason: 'already_received'; receivedAt: string }

/** Safe to call on every launch. */
export function createTables(db: Database) {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS deliveries (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS scans (
      id TEXT PRIMARY KEY NOT NULL,
      delivery_id TEXT NOT NULL,
      barcode TEXT NOT NULL,
      scanned_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'synced', 'rejected')),
      reject_reason TEXT,
      reject_detail TEXT,
      CHECK ((status = 'rejected') = (reject_reason IS NOT NULL))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS scans_active_barcode ON scans (barcode) WHERE status <> 'rejected';
  `)
}

/** Confirm the scan on screen only after this returns `saved`. It throws when the write fails. */
export function saveScan(db: Database, scan: Scan): SaveScanResult {
  const barcode = scan.barcode.trim()
  if (!barcode) return { status: 'refused', reason: 'empty_code' }

  const row = db.getFirstSync<{ data: string }>('SELECT data FROM deliveries WHERE id = ?', [scan.deliveryId])
  const delivery = row && (JSON.parse(row.data) as Delivery)
  const box = delivery?.boxes.find((item) => item.barcode === barcode)
  if (!delivery || !box) return { status: 'refused', reason: 'not_on_packing_list' }

  const earlier = db.getFirstSync<{ delivery_id: string }>(
    "SELECT delivery_id FROM scans WHERE barcode = ? AND status <> 'rejected'",
    [barcode],
  )
  if (earlier) return { status: 'refused', reason: 'already_scanned', deliveryId: earlier.delivery_id }
  if (box.receivedAt) return { status: 'refused', reason: 'already_received', receivedAt: box.receivedAt }
  if (delivery.status === 'closed') return { status: 'refused', reason: 'delivery_closed' }

  db.runSync("INSERT INTO scans (id, delivery_id, barcode, scanned_at, status) VALUES (?, ?, ?, ?, 'pending')", [
    scan.id,
    scan.deliveryId,
    barcode,
    scan.scannedAt,
  ])
  return { status: 'saved', box }
}

/** The next batch to send, in the order the scans were saved. */
export function getPendingScans(db: Database): Scan[] {
  return db.getAllSync<Scan>(
    `SELECT id, delivery_id AS deliveryId, barcode, scanned_at AS scannedAt
     FROM scans WHERE status = 'pending' ORDER BY rowid LIMIT ?`,
    [MAX_SCANS_PER_SYNC],
  )
}

/** Every scan in the order it was saved, so the last one for a barcode is its current state. */
export function getScans(db: Database): StoredScan[] {
  return db
    .getAllSync<Scan & Pick<StoredScan, 'status'> & { reason: string | null; detail: string | null }>(
      `SELECT id, delivery_id AS deliveryId, barcode, scanned_at AS scannedAt, status,
         reject_reason AS reason, reject_detail AS detail
       FROM scans ORDER BY rowid`,
    )
    .map(({ reason, detail, ...scan }) => ({
      ...scan,
      rejection: reason
        ? ({ id: scan.id, status: 'rejected', reason, ...JSON.parse(detail ?? '{}') } as StoredScan['rejection'])
        : null,
    }))
}

/** Applies every result or none. Returns how many scans were settled. */
export function applyResults(db: Database, results: ScanResult[]): number {
  let settled = 0
  db.withTransactionSync(() => {
    for (const result of results) {
      const rejection = result.status === 'accepted' ? null : result
      const detail =
        rejection?.reason === 'already_received'
          ? JSON.stringify({ receivedAt: rejection.receivedAt, deliveryId: rejection.deliveryId })
          : null
      settled += db.runSync(
        "UPDATE scans SET status = ?, reject_reason = ?, reject_detail = ? WHERE id = ? AND status = 'pending'",
        [rejection ? 'rejected' : 'synced', rejection?.reason ?? null, detail, result.id],
      ).changes
    }
  })
  return settled
}

/** Replaces the local copy and records the sync time. Scans are not touched. */
export function replaceDeliveries(db: Database, deliveries: Delivery[], syncedAt: string) {
  db.withTransactionSync(() => {
    // A delivery missing from the download stays while it has a pending or rejected scan, or that scan would be hidden.
    db.runSync("DELETE FROM deliveries WHERE id NOT IN (SELECT delivery_id FROM scans WHERE status <> 'synced')")
    for (const delivery of deliveries) {
      db.runSync('INSERT OR REPLACE INTO deliveries (id, data) VALUES (?, ?)', [delivery.id, JSON.stringify(delivery)])
    }
    db.runSync("INSERT OR REPLACE INTO meta (key, value) VALUES ('last_sync', ?)", [syncedAt])
  })
}

export function getDeliveries(db: Database): Delivery[] {
  return db
    .getAllSync<{ data: string }>('SELECT data FROM deliveries ORDER BY rowid')
    .map(({ data }) => JSON.parse(data) as Delivery)
}

/** Null until the first successful sync. */
export function getLastSync(db: Database): string | null {
  return db.getFirstSync<{ value: string }>("SELECT value FROM meta WHERE key = 'last_sync'")?.value ?? null
}

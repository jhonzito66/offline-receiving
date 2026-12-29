import type { Delivery, PackingListBox } from '@offline-receiving/shared'
import type { StoredScan } from './db.ts'

/** What the strip shows: the state of the stock. */
export type CellState = 'received' | 'pending' | 'rejected' | 'not_received'
/** What a row shows: the last scan on this phone. `received` means another phone received the box. */
export type BoxStatus = CellState | 'synced'

export interface Box {
  barcode: string
  /** Null when a scanned box is no longer on the packing list. It is still shown, because no scan may be hidden. */
  listed: PackingListBox | null
  cell: CellState
  status: BoxStatus
  /** The last rejection. With another status, it is an earlier one. */
  rejection: StoredScan['rejection']
}

/** In packing list order, then the scanned boxes that are no longer listed. `scans` may include other deliveries. */
export function getBoxes(delivery: Delivery, scans: StoredScan[]): Box[] {
  const own = Map.groupBy(
    scans.filter((scan) => scan.deliveryId === delivery.id),
    (scan) => scan.barcode,
  )
  const listed = new Map(delivery.boxes.map((box) => [box.barcode, box]))
  const barcodes = new Set([...listed.keys(), ...own.keys()])
  return [...barcodes].map((barcode) => {
    const box = listed.get(barcode) ?? null
    const boxScans = own.get(barcode) ?? []
    const status = boxScans.at(-1)?.status ?? (box?.receivedAt ? 'received' : 'not_received')
    const rejection = boxScans.findLast((scan) => scan.rejection)?.rejection ?? null
    // The answer to a scan can say it before the next download does.
    const receivedHere = rejection?.reason === 'already_received' && rejection.deliveryId === delivery.id
    return {
      barcode,
      listed: box,
      cell: box?.receivedAt || receivedHere || status === 'synced' ? 'received' : status,
      status,
      rejection,
    }
  })
}

export interface BoxCounts {
  received: number
  total: number
  pending: number
  rejected: number
  /** Only the empty cells, so not the pending and rejected boxes. Boxes missing from stock are `total - received`. */
  notReceived: number
}

/** A box received by another phone and rejected here counts in both, so that the rejection is never left out. */
export function countBoxes(boxes: Box[]): BoxCounts {
  const listed = boxes.filter((box) => box.listed)
  return {
    received: listed.filter((box) => box.cell === 'received').length,
    total: listed.length,
    pending: boxes.filter((box) => box.status === 'pending').length,
    rejected: boxes.filter((box) => box.status === 'rejected').length,
    notReceived: listed.filter((box) => box.cell === 'not_received').length,
  }
}

/** For the sync bar. A rejected box that was scanned again is no longer counted as rejected. */
export function countScans(scans: StoredScan[]) {
  const latest = [...new Map(scans.map((scan) => [`${scan.deliveryId}\n${scan.barcode}`, scan.status])).values()]
  return {
    pending: latest.filter((status) => status === 'pending').length,
    rejected: latest.filter((status) => status === 'rejected').length,
  }
}

/** Open deliveries first, then by expected date. */
export function sortDeliveries(deliveries: Delivery[]): Delivery[] {
  const key = ({ status, expectedOn, id }: Delivery) => `${status === 'open' ? 0 : 1} ${expectedOn} ${id}`
  // Hermes has no `toSorted`.
  return [...deliveries].sort((a, b) => (key(a) < key(b) ? -1 : 1))
}

/** Milliseconds each cell waits before it changes: left to right, all started within 600 ms. */
export function getCellDelays(before: CellState[], after: CellState[]): number[] {
  const changed = after.flatMap((state, index) => (state === before[index] ? [] : [index]))
  const step = Math.min(60, 600 / Math.max(1, changed.length - 1))
  return after.map((_, index) => Math.max(0, changed.indexOf(index)) * step)
}

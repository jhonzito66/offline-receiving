import type { PackingListBox } from '@offline-receiving/shared'
import type { ScanPanel } from './components/scan-result-panel.tsx'
import type { SaveScanResult, StoredScan } from './db.ts'
import { describeRejection, formatDateTime, formatWeight, join, NEXT_STEP, NEXT_STEP_COUNTED } from './text.ts'

/** How long a label must be out of view before reading it again counts as a new scan. */
const OUT_OF_VIEW_MS = 1500
/** Two reads of a code within this time belong together. For a listed code that is enough. */
const CONFIRM_MS = 1000
/** How long a code that is not on the packing list must be the only one read before it is refused. */
const ALONE_MS = 500
/** How long a `stop` panel stays before another label may replace it. */
export const STOP_MS = 1500

export interface Reads {
  /** When each code was last read. */
  seen: Map<string, number>
  /** When each answered code was last in view. */
  answered: Map<string, number>
  /** The latest code, and since when it is the only one read. */
  alone: { code: string; since: number }
}

export function noReads(): Reads {
  return { seen: new Map(), answered: new Map(), alone: { code: '', since: 0 } }
}

/**
 * True when a camera read needs an answer. `reads` is changed here: the camera reads a label many times a second, also
 * before React has rendered the first answer. It holds every code, so two labels in view do not take turns.
 * A moving label can be read as another code with the same check digit, several times in a row and mixed with the right
 * one. Such a code is almost never `listed`, so a code that is not listed must be the only one read for a moment.
 * While `paused`, a new label is left for later and one already answered stays answered.
 */
export function isNewRead(reads: Reads, code: string, now: number, listed: boolean, paused = false): boolean {
  const seen = reads.seen.get(code)
  const again = seen !== undefined && now - seen <= CONFIRM_MS
  reads.seen.set(code, now)
  if (reads.alone.code !== code || !again) reads.alone = { code, since: now }
  const answered = reads.answered.get(code)
  const repeated = answered !== undefined && now - answered < OUT_OF_VIEW_MS
  const accepted = !paused && again && (listed || now - reads.alone.since >= ALONE_MS)
  if (repeated || accepted) reads.answered.set(code, now)
  return !repeated && accepted
}

/** People type "box-000101". The camera reads exactly what is printed, so it does not need this. */
export function findTypedCode(code: string, boxes: PackingListBox[]): string {
  if (boxes.some((box) => box.barcode === code)) return code
  return boxes.find((box) => box.barcode.toLowerCase() === code.toLowerCase())?.barcode ?? code
}

export interface ScanAnswer {
  code: string
  typed: boolean
  /** `failed` means that nothing was saved. */
  result: SaveScanResult | { status: 'failed' }
}

/** `save` throws when the box was not saved. */
export function answerScan(code: string, typed: boolean, save: (code: string) => SaveScanResult): ScanAnswer {
  try {
    return { code, typed, result: save(code) }
  } catch {
    return { code, typed, result: { status: 'failed' } }
  }
}

/**
 * `stored` is the saved scan as it is now, after any sync. `deliveryId` is the delivery on screen, and `counted` says
 * that the box is received in it.
 */
export function describeScan(
  { code, typed, result }: ScanAnswer,
  stored: StoredScan | undefined,
  deliveryId: string,
  stacked: boolean,
  counted = false,
): ScanPanel {
  if (result.status === 'saved') {
    if (stored?.rejection) {
      return {
        tone: 'stop',
        mark: 'rejected',
        title: 'Rejected',
        code,
        detail: describeRejection(stored.rejection),
        next: counted ? NEXT_STEP_COUNTED : NEXT_STEP,
      }
    }
    const synced = stored?.status === 'synced'
    return {
      tone: 'saved',
      mark: synced ? 'synced' : 'pending',
      title: synced ? 'Saved. Synced' : 'Saved. Pending',
      code,
      detail: join([result.box.productName, formatWeight(result.box.weightGrams)], stacked),
    }
  }
  const stop = { tone: 'stop', mark: 'rejected', code, next: NEXT_STEP } as const
  if (result.status === 'failed') {
    const again = typed ? 'Try again.' : 'Move the camera away, then scan it again.'
    return {
      ...stop,
      title: 'Not saved',
      detail: `The phone could not save this box. ${again}`,
      next: 'If this repeats, tell your supervisor.',
    }
  }
  switch (result.reason) {
    case 'empty_code':
      return { tone: 'notice', title: 'No code entered', detail: 'Type the code printed on the box label.' }
    case 'already_scanned':
      if (result.deliveryId !== deliveryId) return { ...stop, title: `Already scanned for ${result.deliveryId}` }
      return { tone: 'notice', title: 'Already scanned', code, detail: 'You do not need to scan it again.' }
    case 'already_received':
      if (result.deliveryId !== deliveryId) return { ...stop, title: `Already received in ${result.deliveryId}` }
      return {
        tone: 'notice',
        title: 'Already received',
        code,
        detail: `Received on ${formatDateTime(result.receivedAt)}.`,
      }
    case 'not_on_packing_list': {
      const title = 'Not on this packing list'
      if (!typed) return { ...stop, title }
      return {
        ...stop,
        title,
        detail: 'Check the code.',
        next: 'If it is right, set this box aside and tell your supervisor.',
      }
    }
    case 'delivery_closed':
      return { ...stop, title: 'Delivery closed', detail: 'No more boxes can be added.' }
  }
}

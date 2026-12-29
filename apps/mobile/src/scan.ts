import type { PackingListBox } from '@offline-receiving/shared'
import type { ScanPanel } from './components/scan-result-panel.tsx'
import type { SaveScanResult, StoredScan } from './db.ts'
import { describeRejection, formatDateTime, formatWeight, join, NEXT_STEP, NEXT_STEP_COUNTED } from './text.ts'

/** How long a label must be out of view before reading it again counts as a new scan. */
const OUT_OF_VIEW_MS = 1500
/** How long a `stop` panel stays before another label may replace it. */
export const STOP_MS = 1500

/**
 * True when a camera read needs an answer. `lastReads` is changed here: the camera reads a label many times a second,
 * also before React has rendered the first answer. It holds every code, so two labels in view do not take turns.
 * While `paused`, a new label is left for later and one already answered stays answered.
 */
export function isNewRead(lastReads: Map<string, number>, code: string, now: number, paused = false): boolean {
  const last = lastReads.get(code)
  const repeated = last !== undefined && now - last < OUT_OF_VIEW_MS
  if (repeated || !paused) lastReads.set(code, now)
  return !repeated && !paused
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

/** `stored` is the saved scan as it is now, after any sync. `deliveryId` is the delivery on screen. */
export function describeScan(
  { code, typed, result }: ScanAnswer,
  stored: StoredScan | undefined,
  deliveryId: string,
  stacked: boolean,
): ScanPanel {
  if (result.status === 'saved') {
    if (stored?.rejection) {
      const { rejection } = stored
      const counted = rejection.reason === 'already_received' && rejection.deliveryId === deliveryId
      return {
        tone: 'stop',
        mark: 'rejected',
        title: 'Rejected',
        code,
        detail: describeRejection(rejection),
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

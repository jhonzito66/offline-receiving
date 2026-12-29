import type { ScanPanel } from './components/scan-result-panel.tsx'
import type { SaveScanResult } from './db.ts'
import { formatDateTime, formatWeight, join, NEXT_STEP } from './text.ts'

/** How long a label must be out of view before reading it again counts as a new scan. */
const OUT_OF_VIEW_MS = 1500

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

/** `failed` means that `saveBox` threw, so nothing was saved. */
export type ScanAnswer = SaveScanResult | { status: 'failed' }

/** `deliveryId` is the delivery on screen. */
export function describeScan(answer: ScanAnswer, code: string, deliveryId: string, stacked: boolean): ScanPanel {
  if (answer.status === 'saved') {
    const { productName, weightGrams } = answer.box
    const detail = join([productName, formatWeight(weightGrams)], stacked)
    return { tone: 'saved', title: 'Saved. Pending', code, detail }
  }
  if (answer.status === 'failed') {
    const detail = 'The phone could not save this box. Scan it again. If this repeats, tell your supervisor.'
    return { tone: 'stop', title: 'Not saved', code, detail }
  }
  switch (answer.reason) {
    case 'empty_code':
      return { tone: 'notice', title: 'No code entered', detail: 'Type the code printed on the box label.' }
    case 'already_scanned':
      return answer.deliveryId === deliveryId
        ? { tone: 'notice', title: 'Already scanned', code, detail: 'You do not need to scan it again.' }
        : { tone: 'stop', title: `Already scanned for ${answer.deliveryId}`, code, detail: NEXT_STEP }
    case 'already_received':
      return answer.deliveryId === deliveryId
        ? {
            tone: 'notice',
            title: 'Already received',
            code,
            detail: `Received on ${formatDateTime(answer.receivedAt)}.`,
          }
        : { tone: 'stop', title: `Already received in ${answer.deliveryId}`, code, detail: NEXT_STEP }
    case 'not_on_packing_list':
      return { tone: 'stop', title: 'Not on this packing list', code, detail: NEXT_STEP }
    case 'delivery_closed':
      return { tone: 'stop', title: 'Delivery closed', code, detail: `No more boxes can be added. ${NEXT_STEP}` }
  }
}

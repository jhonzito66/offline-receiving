import type { ProductComparison } from '@offline-receiving/shared'
import type { ApiErrorKind } from './api.ts'
import type { BoxCounts, BoxStatus } from './boxes.ts'
import type { ScanPanel } from './components/scan-result-panel.tsx'
import type { StoredScan } from './db.ts'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export const NEXT_STEP = 'Set this box aside and tell your supervisor.'
/** For a rejected box whose cell is `received`: another phone received it in this same delivery, so it is fine. */
export const NEXT_STEP_COUNTED = 'It is already counted in this delivery.'

export const statusWords: Record<BoxStatus | 'match', string> = {
  not_received: 'Not received',
  pending: 'Pending',
  synced: 'Synced',
  received: 'Received',
  rejected: 'Rejected',
  match: 'Match',
}

/** `count('box', 'boxes', 2)` is "2 boxes". */
export function count(one: string, many: string, value: number) {
  return `${value} ${value === 1 ? one : many}`
}

/** The only place where grams become kilograms. Always three decimals, because one gram is a difference. */
export function formatWeight(grams: number) {
  return `${(grams / 1000).toFixed(3)} kg`
}

/** "29 Dec", from YYYY-MM-DD. */
export function formatDay(day: string) {
  const [, month, date] = day.split('-').map(Number)
  return dayAndMonth(date!, month! - 1)
}

/** "29 Dec at 09:20", in the phone's time zone. A line breaks only before "at", never inside the day or the time. */
export function formatDateTime(time: string) {
  const date = new Date(time)
  return `${dayAndMonth(date.getDate(), date.getMonth()).replace(' ', '\u00a0')} at\u00a0${clock(date)}`
}

/** "09:12" today, "28 Dec, 09:12" otherwise. */
export function formatTime(time: string, now = new Date()) {
  const date = new Date(time)
  if (date.toDateString() === now.toDateString()) return clock(date)
  return `${dayAndMonth(date.getDate(), date.getMonth())}, ${clock(date)}`
}

function dayAndMonth(date: number, month: number) {
  return `${date} ${MONTHS[month]!.slice(0, 3)}`
}

function clock(date: Date) {
  return [date.getHours(), date.getMinutes()].map((part) => String(part).padStart(2, '0')).join(':')
}

/** Facts on one line, or one per line when the text is large. */
export function join(facts: string[], stacked: boolean) {
  return facts.join(stacked ? '\n' : ' · ')
}

/** For accessibility labels: writes out what a screen reader would spell or misread. */
export function spoken(text: string) {
  return text
    .replace(/ · |\n/g, ', ')
    .replaceAll('\u00a0', ' ')
    .replace(/\bkg\b/g, 'kilograms')
    .replace(/(\d) ([A-Z][a-z]{2})\b/g, (match, digit, short) => {
      const month = MONTHS.find((name) => name.startsWith(short))
      return month ? `${digit} ${month}` : match
    })
}

/** One accessibility label from several sentences, with one full stop after each. Empty parts are left out. */
export function speak(parts: (string | false | null | undefined)[]) {
  return parts
    .filter((part) => part)
    .map((part) => `${spoken(String(part)).replace(/\.$/, '')}.`)
    .join(' ')
}

/** The label of `ScanResultPanel`. Announce this same text after each scan. */
export function speakScanResult({ title, code, detail, next }: ScanPanel) {
  return speak([title, code, detail, next])
}

/** "2 scans synced. 1 rejected.", or null when no scan was settled between the two reads. */
export function describeSettled(before: StoredScan[], after: StoredScan[]) {
  const added = (status: StoredScan['status']) =>
    after.filter((scan) => scan.status === status).length - before.filter((scan) => scan.status === status).length
  const synced = added('synced')
  const rejected = added('rejected')
  if (!synced) return rejected ? `${count('scan', 'scans', rejected)} rejected.` : null
  return `${count('scan', 'scans', synced)} synced.${rejected ? ` ${rejected} rejected.` : ''}`
}

/** "2 of 6 received", then only the counts that are not zero. */
export function summarize(counts: BoxCounts): [received: string, ...rest: string[]] {
  const rest: string[] = []
  if (counts.pending) rest.push(`${counts.pending} pending`)
  if (counts.rejected) rest.push(`${counts.rejected} rejected`)
  return [`${counts.received} of ${counts.total} received`, ...rest]
}

export function describeRejection(rejection: NonNullable<StoredScan['rejection']>) {
  switch (rejection.reason) {
    case 'already_received':
      return `Already received in ${rejection.deliveryId} on ${formatDateTime(rejection.receivedAt)}.`
    case 'not_on_packing_list':
      return 'The server does not have this box on this packing list.'
    case 'delivery_closed':
      return 'The delivery was closed before this scan arrived.'
    case 'invalid_scan':
      return 'The server could not read this scan.'
  }
}

export function describeDifference({ result, differenceGrams }: ProductComparison) {
  switch (result) {
    case 'weight_mismatch': {
      const direction = differenceGrams < 0 ? 'lighter' : 'heavier'
      return `Packing list is ${formatWeight(Math.abs(differenceGrams))} ${direction}`
    }
    case 'missing_on_packing_list':
      return 'Only on the invoice'
    case 'missing_on_invoice':
      return 'Only on the packing list'
    case 'match':
      return 'Match'
  }
}

/** `database_failed` means the phone could not store the server's answer. */
export type SyncProblem = ApiErrorKind | 'database_failed' | 'no_server_address'

export const problemText: Record<SyncProblem, string> = {
  timeout: 'The server did not answer.',
  unreachable: 'Cannot reach the server.',
  unauthorized: 'This app is not allowed to sync. Tell your supervisor.',
  bad_request: 'The server could not read the request. Tell your supervisor.',
  server_error: 'The server had a problem.',
  invalid_response: "The server's answer was incomplete.",
  differences_not_accepted: 'The server found differences this phone did not show.',
  database_failed: 'The phone could not save the update. Close the app and open it again.',
  no_server_address: 'This build was made without EXPO_PUBLIC_API_URL. Tell your supervisor.',
}

export interface SyncState {
  connected: boolean
  syncing: boolean
  problem: SyncProblem | null
  lastSync: string | null
  pending: number
  rejected: number
}

export interface SyncDescription {
  look: 'plain' | 'offline' | 'failed'
  /** Facts for `join`. */
  title: string[]
  lines: string[]
}

/** The first state that applies, in the order of the sync bar table in `design.md`. */
export function describeSync(state: SyncState, now = new Date()): SyncDescription {
  const { connected, syncing, problem, lastSync, pending, rejected } = state
  const last = lastSync ? `Last sync ${formatTime(lastSync, now)}` : 'Not synced yet'
  // Non-breaking spaces, so that a number never ends a line without its word.
  const counts: string[] = []
  if (pending) counts.push(`${pending}\u00a0pending`)
  if (rejected) counts.push(`${rejected}\u00a0rejected`)

  if (syncing) {
    const title = pending ? `Sending ${count('scan', 'scans', pending).replace(' ', '\u00a0')}` : 'Checking for updates'
    return { look: 'plain', title: [title], lines: [last] }
  }
  if (!connected) {
    const reassurance = pending ? 'Saved on this phone.' : 'You can keep scanning.'
    return { look: 'offline', title: ['Offline', ...counts], lines: lastSync ? [reassurance, last] : [last] }
  }
  if (problem) {
    const cause = problemText[problem] + (pending ? ' Your scans are safe on this phone.' : '')
    return { look: 'failed', title: ['Sync failed', ...counts], lines: [cause, last] }
  }
  const clear = counts.length === 0 && lastSync
  return { look: 'plain', title: ['Online', ...counts], lines: clear ? ['All scans synced.', last] : [last] }
}

/** The sync bar as one accessibility label. */
export function speakSync({ title, lines }: SyncDescription) {
  return speak([title.join(', '), ...lines])
}

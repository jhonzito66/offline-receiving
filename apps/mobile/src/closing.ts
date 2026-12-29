import type { ApiErrorKind } from './api.ts'
import type { Box } from './boxes.ts'
import { count, problemText } from './text.ts'

/** As the server counts them when closing: a pending or rejected box is missing too, unlike in `countBoxes().notReceived`. */
export function getMissingBoxes(boxes: Box[]) {
  return boxes.filter((box) => box.listed && box.cell !== 'received')
}

/** The request may have reached the server without its answer reaching the phone. */
export function mayBeClosed(problem: ApiErrorKind) {
  return problem === 'timeout' || problem === 'unreachable' || problem === 'invalid_response'
}

export interface CloseFailure {
  title: string
  text: string
}

export function describeCloseFailure(
  problem: ApiErrorKind,
  { blocked = false, foundOpen = false } = {},
): CloseFailure {
  if (mayBeClosed(problem) && !foundOpen) {
    return { title: 'Not confirmed.', text: `The delivery may already be closed.${blocked ? '' : ' It is safe to try again.'}` }
  }
  const next = problem === 'differences_not_accepted' ? ' Check the list and try again.' : ''
  return { title: 'Not closed.', text: problemText[problem] + next }
}

export interface CloseState {
  /** Products that differ. */
  differing: number
  /** Boxes the server has not received, with the pending ones. */
  missing: number
  /** Those of the missing boxes that the server refused. */
  rejected: number
  /** Scans of this delivery. */
  pending: number
  connected: boolean
  hasServer: boolean
  /** Why the last attempt to close failed, or null. */
  problem: ApiErrorKind | null
  /** A sync after that attempt found the delivery still open. */
  foundOpen: boolean
}

export interface CloseDescription {
  failure: CloseFailure | null
  /** The sentence above the button. */
  reason: string
  blocked: boolean
  /** The text of the dialog. Null when the delivery closes directly. */
  confirmation: string | null
}

export function describeClose(state: CloseState): CloseDescription {
  const { differing, missing, rejected, pending, connected, hasServer, problem, foundOpen } = state
  const products = differing ? [`${count('product differs', 'products differ', differing)}.`] : []
  const boxes = count('box', 'boxes', missing)
  const refused = rejected ? ` (${rejected} rejected)` : ''
  const facts = missing ? [...products, `${boxes} not received${refused}.`] : products

  let obstacle = ''
  if (!hasServer) obstacle = problemText.no_server_address
  else if (pending) {
    obstacle = `Closing waits for ${count('pending scan', 'pending scans', pending)}.`
    if (!connected) obstacle += ` Connect to send ${pending === 1 ? 'it' : 'them'}.`
  } else if (!connected) obstacle = 'Connect to close this delivery. The comparison works offline.'
  const blocked = obstacle !== ''

  // After a 409 the server decides, whatever this phone finds.
  const differs = facts.length > 0 || problem === 'differences_not_accepted'
  const asked = missing ? [...products, `${boxes} ${missing === 1 ? 'was' : 'were'} not received${refused}.`] : products
  const question = asked.join(' ') || problemText.differences_not_accepted

  return {
    failure: problem && describeCloseFailure(problem, { blocked, foundOpen }),
    reason: obstacle || facts.join(' ') || (differs ? '' : 'Everything matches. All boxes received.'),
    blocked,
    confirmation: differs ? `${question} A closed delivery cannot be reopened.` : null,
  }
}

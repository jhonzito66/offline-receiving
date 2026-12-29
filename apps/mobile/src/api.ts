import type {
  CloseRequest,
  CloseResponse,
  DeliveriesResponse,
  Delivery,
  PackingListBox,
  ProductWeight,
  Scan,
  ScanResult,
  SyncRequest,
} from '@offline-receiving/shared'

const TIMEOUT_MS = 15_000

export interface ApiSettings {
  url: string
  token: string
}

export type ApiErrorKind =
  | 'timeout'
  | 'unreachable'
  | 'unauthorized'
  | 'bad_request'
  /** Only from `closeDelivery`. */
  | 'differences_not_accepted'
  | 'server_error'
  | 'invalid_response'

/** Carries only the kind: the original error may quote the request headers, and so the token. */
export class ApiError extends Error {
  readonly kind: ApiErrorKind

  constructor(kind: ApiErrorKind) {
    super(kind)
    this.kind = kind
  }
}

/**
 * `hostUri` is `Constants.expoConfig?.hostUri`: the Expo dev server, which runs on the same computer as the API.
 * Null in a release build made without EXPO_PUBLIC_API_URL.
 */
export function getApiSettings(hostUri: string | undefined): ApiSettings | null {
  // Expo replaces these at build time, so each name must be written in full.
  const url =
    process.env.EXPO_PUBLIC_API_URL || (hostUri ? `http://${new URL(`http://${hostUri}`).hostname}:3000` : null)
  // Not a secret: whatever the token is, it ships inside the app.
  const token = process.env.EXPO_PUBLIC_API_TOKEN || 'demo-token'
  return url ? { url: url.replace(/\/+$/, ''), token } : null
}

/** Returns only the results that can be trusted. A scan without one was not answered. */
export async function sendScans(settings: ApiSettings, scans: Scan[]): Promise<ScanResult[]> {
  const body = await request(settings, '/sync', { scans } satisfies SyncRequest)
  if (!isRecord(body) || !Array.isArray(body.results)) throw new ApiError('invalid_response')
  const sent = new Set<unknown>(scans.map(({ id }) => id))
  return body.results.filter(isScanResult).filter(({ id }) => sent.has(id))
}

export async function downloadDeliveries(settings: ApiSettings): Promise<Delivery[]> {
  const body = await request(settings, '/deliveries')
  if (!isDeliveriesResponse(body)) throw new ApiError('invalid_response')
  return body.deliveries
}

/** Safe to repeat. After a timeout or a lost connection the delivery may already be closed. */
export async function closeDelivery(
  settings: ApiSettings,
  deliveryId: string,
  acceptDifferences: boolean,
): Promise<CloseResponse> {
  const path = `/deliveries/${encodeURIComponent(deliveryId)}/close`
  const body = await request(settings, path, { acceptDifferences } satisfies CloseRequest)
  if (!isCloseResponse(body)) throw new ApiError('invalid_response')
  return body
}

/** Sends a POST when there is a body, otherwise a GET. */
async function request({ url, token }: ApiSettings, path: string, body?: object): Promise<unknown> {
  // It also covers reading the body.
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const authorization = `Bearer ${token}`
  let status: number
  let text = ''
  try {
    const response = await fetch(
      url + path,
      body
        ? {
            method: 'POST',
            headers: { authorization, 'content-type': 'application/json' },
            body: JSON.stringify(body),
            signal,
          }
        : { headers: { authorization }, signal },
    )
    status = response.status
    if (response.ok) text = await response.text()
  } catch {
    throw new ApiError(signal.aborted ? 'timeout' : 'unreachable')
  }
  if (status === 401) throw new ApiError('unauthorized')
  if (status === 400) throw new ApiError('bad_request')
  if (status === 409) throw new ApiError('differences_not_accepted')
  if (status < 200 || status > 299) throw new ApiError('server_error')
  try {
    return JSON.parse(text)
  } catch {
    throw new ApiError('invalid_response')
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

function isScanResult(value: unknown): value is ScanResult {
  if (!isRecord(value) || typeof value.id !== 'string') return false
  if (value.status === 'accepted') return true
  if (value.status !== 'rejected') return false
  switch (value.reason) {
    case 'invalid_scan':
    case 'not_on_packing_list':
    case 'delivery_closed':
      return true
    case 'already_received':
      return isTime(value.receivedAt) && typeof value.deliveryId === 'string'
    default:
      return false
  }
}

function isDeliveriesResponse(value: unknown): value is DeliveriesResponse {
  return isRecord(value) && Array.isArray(value.deliveries) && value.deliveries.every(isDelivery)
}

function isDelivery(value: unknown): value is Delivery {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.supplier === 'string' &&
    (value.status === 'open' || value.status === 'closed') &&
    typeof value.expectedOn === 'string' &&
    (value.closedAt === null || isTime(value.closedAt)) &&
    (value.closedWithDifferences === null || typeof value.closedWithDifferences === 'boolean') &&
    Array.isArray(value.invoiceLines) &&
    value.invoiceLines.every(isProductWeight) &&
    Array.isArray(value.boxes) &&
    value.boxes.every(isBox)
  )
}

function isProductWeight(value: unknown): value is ProductWeight {
  return (
    isRecord(value) &&
    typeof value.productCode === 'string' &&
    typeof value.productName === 'string' &&
    Number.isInteger(value.weightGrams)
  )
}

function isBox(value: unknown): value is PackingListBox {
  return (
    isRecord(value) &&
    typeof value.barcode === 'string' &&
    (value.receivedAt === null || isTime(value.receivedAt)) &&
    isProductWeight(value)
  )
}

function isCloseResponse(value: unknown): value is CloseResponse {
  return isRecord(value) && isTime(value.closedAt) && typeof value.closedWithDifferences === 'boolean'
}

export interface ProductWeight {
  productCode: string
  productName: string
  /** Always a positive integer. */
  weightGrams: number
}

export interface PackingListBox extends ProductWeight {
  barcode: string
  /** Null until the box is received in this delivery. Receiving it in another one does not count. */
  receivedAt: string | null
}

export interface Delivery {
  id: string
  supplier: string
  status: 'open' | 'closed'
  /** A date without a time: YYYY-MM-DD. */
  expectedOn: string
  /** Null while the delivery is open. */
  closedAt: string | null
  /** Null while the delivery is open. */
  closedWithDifferences: boolean | null
  invoiceLines: ProductWeight[]
  boxes: PackingListBox[]
}

/** GET /deliveries */
export interface DeliveriesResponse {
  deliveries: Delivery[]
}

export interface Scan {
  /** UUID created on the phone. It never changes, so a retry is recognised by it. */
  id: string
  deliveryId: string
  barcode: string
  /** UTC, from the phone's clock. */
  scannedAt: string
}

/** POST /sync */
export interface SyncRequest {
  scans: Scan[]
}

export type ScanResult =
  | { id: string; status: 'accepted' }
  | { id: string; status: 'rejected'; reason: 'invalid_scan' | 'not_on_packing_list' | 'delivery_closed' }
  | {
      id: string
      status: 'rejected'
      reason: 'already_received'
      receivedAt: string
      /** Where the box was received, which may be another delivery. */
      deliveryId: string
    }

export type RejectReason = Extract<ScanResult, { status: 'rejected' }>['reason']

/** One result per scan, in request order. */
export interface SyncResponse {
  results: ScanResult[]
}

/** POST /deliveries/:id/close */
export interface CloseRequest {
  acceptDifferences: boolean
}

/** The same answer when the delivery was already closed. */
export interface CloseResponse {
  closedAt: string
  closedWithDifferences: boolean
}

/** Body of every error answer. */
export interface ErrorResponse {
  error: string
  message: string
}

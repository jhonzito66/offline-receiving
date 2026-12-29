import type { Delivery, Scan, ScanResult } from '@offline-receiving/shared'
import assert from 'node:assert/strict'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { beforeEach, mock, test } from 'node:test'
import { inspect } from 'node:util'
import { ApiError, type ApiErrorKind, closeDelivery, getApiSettings } from './api.ts'
import { createTables, type Database, getDeliveries, getLastSync, getScans, replaceDeliveries, saveScan } from './db.ts'
import { sync } from './sync.ts'

const NOW = '2026-01-15T09:30:00.000Z'
const settings = { url: 'http://api.test', token: 'test-token' }

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const barcode = (n: number) => `BOX-${String(n).padStart(6, '0')}`
const statuses = (db: Database) => getScans(db).map(({ status }) => status)

const delivery: Delivery = {
  id: 'D-1',
  supplier: 'Northpine Foods',
  status: 'open',
  expectedOn: '2026-01-15',
  closedAt: null,
  closedWithDifferences: null,
  invoiceLines: [{ productCode: 'RICE-10', productName: 'Rice 10 kg', weightGrams: 10_000 }],
  boxes: Array.from({ length: 300 }, (_, n) => ({
    barcode: barcode(n + 1),
    productCode: 'RICE-10',
    productName: 'Rice 10 kg',
    weightGrams: 10_000,
    receivedAt: null,
  })),
}

/** The few expo-sqlite calls that db.ts uses, on Node's SQLite, with scans 1 to `count` pending. */
function openWithScans(count: number) {
  const sqlite = new DatabaseSync(':memory:')
  const db = {
    execSync: (source: string) => sqlite.exec(source),
    runSync: (source: string, params: SQLInputValue[] = []) => sqlite.prepare(source).run(...params),
    getAllSync: (source: string, params: SQLInputValue[] = []) =>
      sqlite.prepare(source).all(...params).map((row) => ({ ...row })),
    getFirstSync: (source: string, params: SQLInputValue[] = []) => sqlite.prepare(source).get(...params) ?? null,
    withTransactionSync(task: () => void) {
      sqlite.exec('BEGIN')
      try {
        task()
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  } as unknown as Database
  createTables(db)
  replaceDeliveries(db, [delivery], NOW)
  for (let n = 1; n <= count; n++) save(db, n)
  return db
}

function save(db: Database, n: number) {
  const scan = { id: uuid(n), deliveryId: 'D-1', barcode: barcode(n), scannedAt: NOW }
  assert.equal(saveScan(db, scan).status, 'saved')
}

type Answer = Response | Promise<Response>

/** Replaces fetch. By default it accepts every scan and returns one delivery. Returns the requests it got. */
function serve({
  onSync = (scans: Scan[]): Answer => acceptAll(scans),
  onDeliveries = (): Answer => Response.json({ deliveries: [delivery] }),
} = {}) {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    // Like a real request, it never answers before the caller goes on.
    await null
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test-token')
    if (input === 'http://api.test/deliveries') {
      requests.push('deliveries')
      return onDeliveries()
    }
    assert.equal(input, 'http://api.test/sync')
    assert.equal(init.method, 'POST')
    const { scans } = JSON.parse(String(init.body)) as { scans: Scan[] }
    requests.push(`sync ${scans.length}`)
    return onSync(scans)
  })
  return requests
}

const results = (list: unknown[]) => Response.json({ results: list })
const acceptAll = (scans: Scan[]) => results(scans.map(({ id }) => ({ id, status: 'accepted' })))
const failure = (status: number) => Response.json({ error: 'code', message: 'text' }, { status })

beforeEach(() => mock.restoreAll())

test('pending scans are sent before the deliveries are downloaded', async () => {
  const db = openWithScans(2)
  const rejected: ScanResult = {
    id: uuid(2),
    status: 'rejected',
    reason: 'already_received',
    receivedAt: NOW,
    deliveryId: 'D-2',
  }
  const requests = serve({
    onSync: (scans) => {
      assert.deepEqual(scans[0], { id: uuid(1), deliveryId: 'D-1', barcode: barcode(1), scannedAt: NOW })
      return results([rejected, { id: uuid(1), status: 'accepted' }])
    },
    onDeliveries: () => Response.json({ deliveries: [{ ...delivery, supplier: 'Changed' }] }),
  })
  assert.equal(await sync(db, settings), null)
  assert.deepEqual(requests, ['sync 2', 'deliveries'])
  assert.deepEqual(statuses(db), ['synced', 'rejected'])
  assert.deepEqual(getScans(db)[1]?.rejection, rejected)
  assert.equal(getDeliveries(db)[0]?.supplier, 'Changed')
  assert.notEqual(getLastSync(db), NOW)
})

test('more than 100 pending scans are sent in batches', async () => {
  const db = openWithScans(250)
  const requests = serve()
  assert.equal(await sync(db, settings), null)
  assert.deepEqual(requests, ['sync 100', 'sync 100', 'sync 50', 'deliveries'])
  assert.ok(statuses(db).every((status) => status === 'synced'))
})

const failures: [name: string, kind: ApiErrorKind, answer: () => Answer][] = [
  ['no connection', 'unreachable', () => Promise.reject(new TypeError('fetch failed'))],
  ['401', 'unauthorized', () => failure(401)],
  ['400', 'bad_request', () => failure(400)],
  ['500', 'server_error', () => failure(500)],
  ['502', 'server_error', () => failure(502)],
  ['a page instead of JSON', 'invalid_response', () => new Response('<html>Sign in to Wi-Fi</html>')],
  ['JSON without results', 'invalid_response', () => Response.json(null)],
  ['no result for the scan', 'invalid_response', () => results([])],
  ['a result for another scan', 'invalid_response', () => results([{ id: uuid(9), status: 'accepted' }])],
  ['an unknown status', 'invalid_response', () => results([{ id: uuid(1), status: 'held', reason: 'invalid_scan' }])],
  ['an unknown reason', 'invalid_response', () => results([{ id: uuid(1), status: 'rejected', reason: 'other' }])],
  [
    'already_received without a time',
    'invalid_response',
    () => results([{ id: uuid(1), status: 'rejected', reason: 'already_received', deliveryId: 'D-2' }]),
  ],
  [
    'already_received without a delivery',
    'invalid_response',
    () => results([{ id: uuid(1), status: 'rejected', reason: 'already_received', receivedAt: NOW }]),
  ],
]
for (const [name, kind, answer] of failures) {
  test(`the scan stays pending after ${name}`, async () => {
    const db = openWithScans(1)
    const requests = serve({ onSync: answer })
    assert.equal(await sync(db, settings), kind)
    assert.deepEqual(statuses(db), ['pending'])
    assert.deepEqual(requests, ['sync 1'])
  })
}

for (const part of ['the answer', 'the body']) {
  test(`a timeout while waiting for ${part} leaves the scan pending`, async () => {
    const db = openWithScans(1)
    const controller = new AbortController()
    const timeout = mock.method(AbortSignal, 'timeout', () => controller.signal)
    mock.method(globalThis, 'fetch', (_url: string, { signal }: RequestInit) => {
      assert.equal(signal, controller.signal)
      const aborted = new Promise<never>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason))
      })
      setImmediate(() => controller.abort())
      return part === 'the answer' ? aborted : Promise.resolve({ ok: true, status: 200, text: () => aborted })
    })
    assert.equal(await sync(db, settings), 'timeout')
    assert.deepEqual(timeout.mock.calls[0]?.arguments, [15_000])
    assert.deepEqual(statuses(db), ['pending'])
  })
}

test('a retry after a lost answer sends the same IDs and ends in the same state', async () => {
  const db = openWithScans(3)
  const saved = new Set<string>()
  const sent: string[][] = []
  serve({
    onSync: (scans) => {
      sent.push(scans.map(({ id }) => id))
      for (const { id } of scans) saved.add(id)
      return sent.length === 1 ? Promise.reject(new TypeError('connection lost')) : acceptAll(scans)
    },
  })
  assert.equal(await sync(db, settings), 'unreachable')
  assert.deepEqual(statuses(db), ['pending', 'pending', 'pending'])
  assert.equal(await sync(db, settings), null)
  assert.deepEqual(statuses(db), ['synced', 'synced', 'synced'])
  assert.deepEqual(sent[1], sent[0])
  assert.equal(saved.size, 3)
})

test('a scan without a result is sent again, and the others are settled', async () => {
  const db = openWithScans(3)
  const requests = serve({ onSync: (scans) => acceptAll(scans.filter(({ id }) => id !== uuid(1))) })
  assert.equal(await sync(db, settings), 'invalid_response')
  assert.deepEqual(statuses(db), ['pending', 'synced', 'synced'])
  assert.deepEqual(requests, ['sync 3', 'sync 1'])
})

test('a refused batch stops the sync after one request', async () => {
  const db = openWithScans(250)
  const requests = serve({ onSync: () => failure(400) })
  assert.equal(await sync(db, settings), 'bad_request')
  assert.deepEqual(requests, ['sync 100'])
  assert.ok(statuses(db).every((status) => status === 'pending'))
})

test('two calls share one sync, and the next call starts another', async () => {
  const db = openWithScans(1)
  const requests = serve()
  assert.deepEqual(await Promise.all([sync(db, settings), sync(db, settings)]), [null, null])
  assert.deepEqual(requests, ['sync 1', 'deliveries'])
  await sync(db, settings)
  assert.deepEqual(requests, ['sync 1', 'deliveries', 'deliveries'])
})

test('a call that joins a sync about to fail gets a new attempt', async () => {
  const db = openWithScans(1)
  const lost = Promise.withResolvers<Response>()
  let attempts = 0
  const requests = serve({ onSync: (scans) => (++attempts === 1 ? lost.promise : acceptAll(scans)) })
  // The request died while the app was in the background, and returning to the foreground asks for a sync.
  const first = sync(db, settings)
  const second = sync(db, settings)
  lost.reject(new TypeError('Network request failed'))
  assert.deepEqual(await Promise.all([first, second]), [null, null])
  assert.deepEqual(requests, ['sync 1', 'sync 1', 'deliveries'])
  assert.deepEqual(statuses(db), ['synced'])
})

test('a server that stays down gets no more requests than calls', async () => {
  const db = openWithScans(1)
  const requests = serve({ onSync: () => failure(500) })
  const calls = [sync(db, settings), sync(db, settings), sync(db, settings)]
  assert.deepEqual(await Promise.all(calls), ['server_error', 'server_error', 'server_error'])
  assert.deepEqual(requests, ['sync 1', 'sync 1'])
  assert.equal(await sync(db, settings), 'server_error')
  assert.equal(requests.length, 3)
})

test('a sync requested during a download downloads again', async () => {
  const db = openWithScans(0)
  let current = delivery
  let requested: Promise<ApiErrorKind | null> | undefined
  const requests = serve({
    onDeliveries: () => {
      const answer = Response.json({ deliveries: [current] })
      if (!requested) {
        // The delivery is closed after the server prepared this answer, and the screen asks for a sync.
        current = { ...delivery, status: 'closed', closedAt: NOW, closedWithDifferences: true }
        requested = sync(db, settings)
      }
      return answer
    },
  })
  assert.equal(await sync(db, settings), null)
  assert.equal(await requested, null)
  assert.deepEqual(requests, ['deliveries', 'deliveries'])
  const scan = { id: uuid(1), deliveryId: 'D-1', barcode: barcode(1), scannedAt: NOW }
  assert.deepEqual(saveScan(db, scan), { status: 'refused', reason: 'delivery_closed' })
})

test('scans saved during a sync are sent by it', async () => {
  const db = openWithScans(1)
  const requests = serve({
    onSync: (scans) => {
      if (scans[0]?.id !== uuid(1)) return acceptAll(scans)
      save(db, 2)
      // Scan 2 was not in this request, so a result for it does not count.
      return results([1, 2].map((n) => ({ id: uuid(n), status: 'accepted' })))
    },
    onDeliveries: () => {
      if (getScans(db).length === 2) save(db, 3)
      return Response.json({ deliveries: [delivery] })
    },
  })
  assert.equal(await sync(db, settings), null)
  assert.deepEqual(requests, ['sync 1', 'sync 1', 'deliveries', 'sync 1', 'deliveries'])
  assert.deepEqual(statuses(db), ['synced', 'synced', 'synced'])
})

test('a download that is not valid keeps the local copy', async () => {
  const db = openWithScans(0)
  const [box] = delivery.boxes
  for (const body of [
    { deliveries: null },
    { deliveries: [null] },
    { deliveries: [{ ...delivery, status: 'held' }] },
    { deliveries: [{ ...delivery, invoiceLines: [{}] }] },
    { deliveries: [{ ...delivery, boxes: undefined }] },
    { deliveries: [{ ...delivery, boxes: [{ ...box, receivedAt: undefined }] }] },
  ]) {
    serve({ onDeliveries: () => Response.json(body) })
    assert.equal(await sync(db, settings), 'invalid_response')
  }
  assert.deepEqual(getDeliveries(db), [delivery])
  assert.equal(getLastSync(db), NOW)
})

test('a local database failure rejects, and does not block the next sync', async () => {
  const db = openWithScans(1)
  serve()
  const broken = {
    ...db,
    withTransactionSync() {
      throw new Error('disk full')
    },
  }
  await assert.rejects(sync(broken, settings), /disk full/)
  assert.equal(await sync(db, settings), null)
})

test('closing a delivery returns the answer or the kind of error', async () => {
  const closed = { closedAt: NOW, closedWithDifferences: true }
  let answer = Response.json(closed)
  const fetched = mock.method(globalThis, 'fetch', async () => answer)
  assert.deepEqual(await closeDelivery(settings, 'D/1', true), closed)
  const [url, init] = fetched.mock.calls[0]?.arguments as unknown as [string, RequestInit]
  assert.equal(url, 'http://api.test/deliveries/D%2F1/close')
  assert.equal(init.method, 'POST')
  assert.equal(init.body, '{"acceptDifferences":true}')

  answer = failure(409)
  await assert.rejects(closeDelivery(settings, 'D-1', false), { kind: 'differences_not_accepted' })
  answer = Response.json({})
  await assert.rejects(closeDelivery(settings, 'D-1', false), { kind: 'invalid_response' })
})

test('an error never carries the token', async () => {
  // The real fetch quotes a header it cannot send.
  const token = 'secret\ntoken'
  await assert.rejects(closeDelivery({ url: 'http://127.0.0.1:1', token }, 'D-1', false), (error) => {
    assert.ok(error instanceof ApiError)
    assert.doesNotMatch(inspect(error), /secret/)
    return true
  })
})

test('the API address comes from the build, then from the Expo dev server', (t) => {
  const { EXPO_PUBLIC_API_URL: url, EXPO_PUBLIC_API_TOKEN: token } = process.env
  t.after(() => {
    for (const [name, value] of Object.entries({ EXPO_PUBLIC_API_URL: url, EXPO_PUBLIC_API_TOKEN: token })) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })
  delete process.env.EXPO_PUBLIC_API_URL
  delete process.env.EXPO_PUBLIC_API_TOKEN
  assert.equal(getApiSettings(undefined), null)
  assert.deepEqual(getApiSettings('192.0.2.10:8081'), { url: 'http://192.0.2.10:3000', token: 'demo-token' })
  process.env.EXPO_PUBLIC_API_URL = 'https://api.example.com/'
  process.env.EXPO_PUBLIC_API_TOKEN = 'other'
  assert.deepEqual(getApiSettings('192.0.2.10:8081'), { url: 'https://api.example.com', token: 'other' })
})

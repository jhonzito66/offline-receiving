import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { request } from 'node:http'
import { connect, createServer, type AddressInfo } from 'node:net'
import { PassThrough } from 'node:stream'
import { after, describe, test, type TestContext } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { MAX_SCANS_PER_SYNC, type SyncRequest } from '@offline-receiving/shared'
import pg from 'pg'
import { buildApp } from '../src/app.ts'
import { openTestDatabase } from './helpers.ts'

const token = 'test-token'
const authorization = `Bearer ${token}`

const admin = await openTestDatabase()
const db = new pg.Pool({ ...admin.options, max: 1 })
const log = new PassThrough({ encoding: 'utf8' })
let logged = ''
log.on('data', (chunk: string) => (logged += chunk))

const app = buildApp({ db, token, log })
app.post('/echo', async (request) => request.body)
app.get('/bug', async () => {
  throw new Error('a bug')
})
app.get('/bad-query', () => db.query('SELECT secret_column FROM deliveries'))

after(async () => {
  await app.close()
  await db.end()
  await admin.end()
})

async function until(done: () => unknown) {
  const deadline = Date.now() + 5_000
  while (!(await done())) {
    assert.ok(Date.now() < deadline, `Still waiting for: ${done}`)
    await sleep(20)
  }
}

const disconnect = (pid: number | undefined) => admin.query('SELECT pg_terminate_backend($1, 5000)', [pid])

test('health needs no token', async () => {
  const answer = await app.inject('/health')
  assert.equal(answer.statusCode, 200)
  assert.deepEqual(answer.json(), { status: 'ok' })
})

const routes = [
  ['GET', '/deliveries'],
  ['POST', '/sync'],
  ['POST', '/deliveries/D-1001/close'],
  ['GET', '/unknown'],
  ['GET', '/health/unknown'],
] as const

for (const [method, url] of routes) {
  test(`${method} ${url} needs the token`, async () => {
    const wrong = [undefined, '', 'Bearer', 'Bearer ', token, 'Bearer test-tokem', 'Bearer test', `${authorization}x`]
    for (const value of wrong) {
      const answer = await app.inject({ method, url, headers: value === undefined ? {} : { authorization: value } })
      assert.equal(answer.statusCode, 401, `authorization: ${value}`)
      assert.deepEqual(answer.json(), { error: 'unauthorized', message: 'A valid token is required.' })
    }
    assert.notEqual((await app.inject({ method, url, headers: { authorization } })).statusCode, 401)
  })
}

test('an unknown route is a 404 in the error format', async () => {
  const answer = await app.inject({ url: '/unknown', headers: { authorization } })
  assert.equal(answer.statusCode, 404)
  assert.deepEqual(answer.json(), { error: 'not_found', message: 'There is nothing at this address.' })
})

const post = (payload: string, type = 'application/json') =>
  app.inject({ method: 'POST', url: '/echo', headers: { authorization, 'content-type': type }, payload })

test('the largest batch of valid scans fits, and a much larger body is refused', async () => {
  const code = 'X'.repeat(200) // Far longer than any code in use.
  const scan = { deliveryId: code, barcode: code, scannedAt: '2026-01-15T09:30:00.000Z' }
  const body: SyncRequest = {
    scans: Array.from({ length: MAX_SCANS_PER_SYNC }, () => ({ id: crypto.randomUUID(), ...scan })),
  }
  const answer = await post(JSON.stringify(body))
  assert.equal(answer.statusCode, 200)
  assert.deepEqual(answer.json(), body)

  assert.equal((await post(JSON.stringify('X'.repeat(200_000)))).statusCode, 413)
})

test('requests that cannot be read are refused in the error format', async () => {
  const answers = {
    400: await post('{"scans":'),
    413: await post(JSON.stringify('X'.repeat(200_000))),
    415: await post('<scans/>', 'application/xml'),
  }
  const badUrl = await app.inject({ url: '/%zz', headers: { authorization } })
  for (const [status, answer] of [...Object.entries(answers), ['400', badUrl] as const]) {
    assert.equal(answer.statusCode, Number(status))
    assert.deepEqual(Object.keys(answer.json()), ['error', 'message'])
    assert.equal(answer.json().error, 'invalid_request')
  }
})

test('a server error hides its cause, and the log has neither stack, SQL nor token', async () => {
  for (const url of ['/bug', '/bad-query']) {
    const answer = await app.inject({ url, headers: { authorization } })
    assert.equal(answer.statusCode, 500)
    assert.deepEqual(answer.json(), { error: 'internal_error', message: 'Something went wrong on the server.' })
  }
  assert.match(logged, /"message":"a bug"/)
  assert.match(logged, /"code":"42703"/)
  assert.doesNotMatch(logged, /SELECT|"stack":"[^"]|\.ts:|test-token/)
})

test('a lost database connection does not stop the API, idle or in use', { timeout: 10_000 }, async () => {
  const pid = async (client: pg.Pool | pg.PoolClient) =>
    (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]?.pid

  // With no listener in the app, either loss would be an uncaught exception, which fails this test.
  await disconnect(await pid(db))
  await until(() => logged.includes('Lost an idle database connection'))
  assert.equal((await app.inject('/health')).statusCode, 200)

  const client = await db.connect()
  try {
    const ended = new Promise((resolve) => client.once('end', resolve))
    await disconnect(await pid(client))
    await ended
  } finally {
    client.release(true)
  }
  assert.equal((await app.inject('/health')).statusCode, 200)
})

function startServer(t: TestContext, env: NodeJS.ProcessEnv) {
  const server = spawn(process.execPath, [new URL('../src/server.ts', import.meta.url).pathname], {
    env: { ...process.env, DATABASE_URL: admin.options.connectionString, PORT: '0', ...env },
  })
  t.after(() => server.kill('SIGKILL'))
  const result = { server, output: '', exited: once(server, 'exit') }
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => (result.output += chunk))
  return result
}

for (const API_TOKEN of ['', ' ']) {
  test(`the server refuses to start with the token "${API_TOKEN}"`, { timeout: 10_000 }, async (t) => {
    const run = startServer(t, { API_TOKEN })
    assert.deepEqual(await run.exited, [1, null])
    assert.match(run.output, /API_TOKEN/)
  })
}

test('on SIGTERM the server finishes open requests, then exits', { timeout: 9_000 }, async (t) => {
  const run = startServer(t, { API_TOKEN: token })
  const url = await urlOf(run)
  const isHealthy = () =>
    fetch(`${url}/health`).then(
      (answer) => answer.ok,
      () => false,
    )
  assert.ok(await isHealthy()) // Also leaves an idle database connection, which would delay the exit.

  const open = request(`${url}/unknown`, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json', 'content-length': 2 },
  })
  open.write('{')
  await until(() => run.output.includes('/unknown'))
  run.server.kill('SIGTERM')
  await until(async () => !(await isHealthy()))
  open.end('}')

  const [answer] = await once(open, 'response')
  assert.equal(answer.statusCode, 404)
  answer.resume()
  const answered = Date.now()
  assert.deepEqual(await run.exited, [0, null])
  assert.ok(Date.now() - answered < 3_000, 'the exit waited for an idle connection')
})

async function urlOf(run: ReturnType<typeof startServer>) {
  await until(() => /http:\/\/127\.0\.0\.1:\d+/.test(run.output))
  return run.output.match(/http:\/\/127\.0\.0\.1:\d+/)![0]
}

// Each waits for a real limit, so they run together.
describe('limits', { concurrency: true }, () => {
  test('a database that stops answering fails requests instead of hanging them', { timeout: 20_000 }, async (t) => {
    let frozen = false
    const target = new URL(admin.options.connectionString!)
    const proxy = createServer((client) => {
      const database = connect(Number(target.port), target.hostname)
      client.on('data', (data) => frozen || database.write(data))
      database.on('data', (data) => client.write(data))
      for (const socket of [client, database]) {
        socket.on('error', () => {})
        socket.on('close', () => [client, database].forEach((one) => one.destroy()))
      }
    }).listen(0, '127.0.0.1')
    await once(proxy, 'listening')
    t.after(() => proxy.close())

    const viaProxy = new URL(target)
    viaProxy.host = `127.0.0.1:${(proxy.address() as AddressInfo).port}`
    const url = await urlOf(startServer(t, { API_TOKEN: token, DATABASE_URL: viaProxy.href }))
    assert.equal((await fetch(`${url}/health`)).status, 200)

    frozen = true
    // One uses the open connection, the other needs a new one.
    const answers = await Promise.all([fetch(`${url}/health`), fetch(`${url}/health`)])
    assert.deepEqual(
      answers.map(({ status }) => status),
      [500, 500],
    )
    frozen = false
    assert.equal((await fetch(`${url}/health`)).status, 200)
  })

  test('a request that waits too long for a lock fails, and stops waiting in the database', { timeout: 15_000 }, async (t) => {
    const url = await urlOf(startServer(t, { API_TOKEN: token }))
    const holder = await admin.connect()
    try {
      await holder.query(`BEGIN; SELECT FROM deliveries WHERE id = 'D-1001' FOR UPDATE`)
      const scan = { id: crypto.randomUUID(), deliveryId: 'D-1001', barcode: 'BOX-000101', scannedAt: new Date() }
      const answer = await fetch(`${url}/sync`, {
        method: 'POST',
        headers: { authorization, 'content-type': 'application/json' },
        body: JSON.stringify({ scans: [scan] }),
      })
      assert.equal(answer.status, 500)
      const { rowCount } = await admin.query(
        `SELECT FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      )
      assert.equal(rowCount, 0)
    } finally {
      holder.release(true)
    }
  })

  test('a client that stops sending does not block the exit', { timeout: 9_000 }, async (t) => {
    const run = startServer(t, { API_TOKEN: token })
    const url = await urlOf(run)
    const stalled = request(`${url}/unknown`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json', 'content-length': 2 },
    })
    stalled.on('error', () => {})
    stalled.write('{')
    await until(() => run.output.includes('/unknown'))
    run.server.kill('SIGTERM')
    assert.deepEqual(await run.exited, [0, null])
  })
})

import type { CloseResponse, Delivery } from '@offline-receiving/shared'
import Constants from 'expo-constants'
import { randomUUID } from 'expo-crypto'
import { addNetworkStateListener, getNetworkStateAsync } from 'expo-network'
import { openDatabaseSync } from 'expo-sqlite'
import { useSegments } from 'expo-router'
import { createContext, createElement, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, AppState } from 'react-native'
import { type ApiSettings, getApiSettings } from './api.ts'
import { countScans } from './boxes.ts'
import {
  closeLocalDelivery,
  createTables,
  type Database,
  getDeliveries,
  getLastSync,
  getScans,
  saveScan,
  type SaveScanResult,
  type StoredScan,
} from './db.ts'
import { sync } from './sync.ts'
import { describeSettled, describeSync, speak, speakSync, type SyncProblem } from './text.ts'

const RETRY_MS = 30_000
const REFRESH_MS = 250

interface LocalData {
  deliveries: Delivery[]
  scans: StoredScan[]
  /** Null until the first successful sync. */
  lastSync: string | null
}

export interface AppData extends LocalData {
  /** The phone's database cannot be read. `_layout.tsx` already replaces every screen with a message. */
  databaseFailed: boolean
  /** False only when the phone has no network. A server that cannot be reached is a `problem`. */
  connected: boolean
  syncing: boolean
  /** Why the last sync failed, or null. */
  problem: SyncProblem | null
  /** For `closeDelivery`. Null in a release build made without an API address. */
  settings: ApiSettings | null
  /** Never rejects: a failure becomes `problem`. With `announce`, for a button, screen readers hear how it ended. */
  syncNow: (options?: { announce?: boolean }) => Promise<void>
  /** Returns `saved` only after the write, then syncs if there is a network. Throws when the box was not saved. */
  saveBox: (deliveryId: string, barcode: string) => SaveScanResult
  /** Stores a close that the server confirmed. Never throws: the delivery is closed even if this phone cannot store it. */
  saveClosed: (deliveryId: string, answer: CloseResponse) => void
}

const settings = getApiSettings(Constants.expoConfig?.hostUri)
const db = openDatabase()

function openDatabase(): Database | null {
  try {
    const database = openDatabaseSync('receiving.db')
    createTables(database)
    return database
  } catch {
    return null
  }
}

function readLocalData(): LocalData | null {
  if (!db) return null
  try {
    return { deliveries: getDeliveries(db), scans: getScans(db), lastSync: getLastSync(db) }
  } catch {
    return null
  }
}

/** Moves with every row this app writes, so a read that would change nothing can be skipped. Null if it fails. */
function countChanges(): number | null {
  try {
    return db?.getFirstSync<{ total: number }>('SELECT total_changes() AS total')?.total ?? null
  } catch {
    return null
  }
}

const AppDataContext = createContext<AppData | null>(null)

export function useAppData(): AppData {
  const data = useContext(AppDataContext)
  if (!data) throw new Error('useAppData needs AppDataProvider')
  return data
}

/** Holds what the phone knows, and starts every sync. */
export function AppDataProvider({ children }: { children: ReactNode }) {
  const [local, setLocal] = useState(readLocalData)
  const [running, setRunning] = useState(false)
  const [problem, setProblem] = useState<SyncProblem | null>(settings ? null : 'no_server_address')
  /** Null until the phone answers, a moment after launch. */
  const [connected, setConnected] = useState<boolean | null>(null)
  const hasPending = local?.scans.some((scan) => scan.status === 'pending') ?? false

  /** How many syncs the user asked for. */
  const [requests, setRequests] = useState(0)
  const [syncNow] = useState<AppData['syncNow']>(() => async ({ announce = false } = {}) => {
    if (!db || !settings) return
    if (announce) setRequests((value) => value + 1)
    setRunning(true)
    try {
      setProblem(await sync(db, settings))
    } catch {
      setProblem('database_failed')
    }
    setLocal(readLocalData())
    setRunning(false)
  })

  useEffect(() => {
    getNetworkStateAsync().then(
      (state) => setConnected(state.isConnected ?? true),
      () => setConnected(true),
    )
    const listener = addNetworkStateListener((state) => setConnected(state.isConnected ?? true))
    return () => listener.remove()
  }, [])

  // On launch, when the network returns, and when the app returns to the foreground.
  useEffect(() => {
    if (connected) void syncNow()
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      // Even without a sync, so that "Last sync 17:40" becomes "28 Dec, 17:40" on the next day.
      setLocal(readLocalData())
      if (connected) void syncNow()
    })
    return () => listener.remove()
  }, [connected, syncNow])

  useEffect(() => {
    if (!connected || !hasPending) return
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void syncNow()
    }, RETRY_MS)
    return () => clearInterval(timer)
  }, [connected, hasPending, syncNow])

  // The sync engine reports only its end, so this is how the screens see each batch settle.
  useEffect(() => {
    if (!running) return
    let seen = countChanges()
    const timer = setInterval(() => {
      const changes = countChanges()
      if (changes === null || changes === seen) return
      const data = readLocalData()
      // One failed read must not replace the screen. The end of the sync reads again.
      if (!data) return
      seen = changes
      setLocal(data)
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [running])

  function saveBox(deliveryId: string, barcode: string) {
    if (!db) throw new Error('No database')
    const result = saveScan(db, { id: randomUUID(), deliveryId, barcode, scannedAt: new Date().toISOString() })
    if (result.status === 'saved') {
      setLocal(readLocalData())
      if (connected) void syncNow()
    }
    return result
  }

  function saveClosed(deliveryId: string, answer: CloseResponse) {
    if (!db) return
    try {
      closeLocalDelivery(db, deliveryId, answer)
      setLocal(readLocalData())
    } catch {
      // The next sync brings it.
    }
  }

  const value: AppData = {
    ...(local ?? { deliveries: [], scans: [], lastSync: null }),
    databaseFailed: !local,
    connected: connected ?? true,
    // Until the network is known, neither "Online" nor "Offline" would be true.
    syncing: running || (connected === null && settings !== null),
    problem,
    settings,
    syncNow,
    saveBox,
    saveClosed,
  }

  const scans = local?.scans
  const bar = speakSync(describeSync({ ...value, ...countScans(value.scans) }))
  const [screen, , nested] = useSegments() as string[]
  const onDelivery = screen === 'delivery' && !nested
  const announced = useRef({ scans, requests })
  // One announcement for each sync, because a second one would cut off the first.
  useEffect(() => {
    if (running || !scans) return
    const settled = onDelivery && describeSettled(announced.current.scans ?? [], scans)
    const text = speak([settled, requests !== announced.current.requests && bar])
    announced.current = { scans, requests }
    if (text) AccessibilityInfo.announceForAccessibility(text)
  }, [running, scans, requests, onDelivery, bar])

  return createElement(AppDataContext.Provider, { value }, children)
}

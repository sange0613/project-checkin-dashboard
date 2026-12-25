import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { DocumentReference, Unsubscribe } from 'firebase/firestore'
import {
  applySyncStateToAppState,
  createSyncStateFromAppState,
  latestSyncTimestamp,
  normalizeSyncState,
  rebaseLocalSyncChanges,
  reconcileAppStateWithSyncState,
} from '../domain/cloudSync'
import type { AppState, SyncState } from '../domain/types'
import { saveRecovery } from '../storage/recovery'
import { recordConflicts } from '../storage/syncConflicts'
import { acknowledgeTodos, advanceTodoBase, archiveTodos, protectTodos, todoPending } from '../sync/todoGuard'
import { normalizeTodoSync } from '../sync/todoSync'
import { captureProjectRemovals, captureTodoRemovals } from '../storage/recycleBin'
import { TOOL_STORAGE_KEYS, readToolValue } from '../sync/toolStorage'
const ACCEPTED_SYNC_KEY = 'project-suite-dashboard-accepted-v1'
import {
  SUITE_APP_IDS,
  cleanSyncCode,
  deriveSuiteDocumentId,
  generateSyncCode,
  mergeSuiteStates,
  normalizeSuiteState,
  preserveSuiteApps,
  suiteStatesEqual,
  type SuiteAppId,
  type SuiteSyncState,
} from '../sync/suiteSyncModel'

// Archived apps stay untouched in the original cloud document via preserveSuiteApps.
const activeIds = SUITE_APP_IDS.filter(id => id !== 'time' && id !== 'text')
const activeTools = activeIds.filter(id => id !== 'dashboard')
async function mergeForUpload(remote:SuiteSyncState,local:SuiteSyncState) {
  const next=mergeSuiteStates(remote,local)
  if(local.apps.todo && next.apps.todo){
    next.apps.todo.value=await protectTodos(remote.apps.todo?.value,normalizeTodoSync(local.apps.todo.value))
  }
  return next
}
async function protectDashboard(before:AppState,local:SyncState,remote:SyncState,accepted:SyncState) {
  if (JSON.stringify(local.stageProjects)!==JSON.stringify(remote.stageProjects) &&
      before.stageProjects.length && !await saveRecovery(before,'排期同步前')) {
    throw Object.assign(Error('无法保存同步前排期'),{code:'local-storage-full'})
  }
  await recordConflicts(accepted,local,remote)
}
function activeSuite(raw: unknown) {
  return normalizeSuiteState(raw, activeIds)
}

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDbLCcDs-Gk6ev2zSUT4cdYAgvpqUzSUEY',
  authDomain: 'daily-calorie-tracker-3ec47.firebaseapp.com',
  projectId: 'daily-calorie-tracker-3ec47',
  storageBucket: 'daily-calorie-tracker-3ec47.firebasestorage.app',
  messagingSenderId: '197589959166',
  appId: '1:197589959166:web:711ca2487ef48c9c42c0af',
}

const SUITE_CODE_KEY = 'project-suite-sync-code-v1'
const SUITE_DEVICE_KEY = 'project-suite-device-id-v1'
const SUITE_META_KEY = 'project-suite-sync-meta-v1'
const DASHBOARD_SYNC_KEY = 'project-suite-dashboard-sync-v2'
const DAILY_CODE_KEY = 'calorie-tracker-v1-sync-code'
const PUSH_DEBOUNCE_MS = 2_500
const PENDING_KEY = 'project-suite-pending-count-v1'

type SyncMeta = Partial<Record<SuiteAppId, { fingerprint: string; updatedAt: number; updatedBy: string }>>
type SyncStatus = 'local' | 'connecting' | 'syncing' | 'synced' | 'error'

type SyncSession = {
  code: string
  document: DocumentReference
  unsubscribe?: Unsubscribe
  timer?: ReturnType<typeof setTimeout>
  ready: boolean
  disposed: boolean
  uploading?: boolean
  pending?: boolean
  retryDelay?: number
}

function parseJson(raw: string | null): unknown | undefined {
  if (!raw) return undefined
  try { return JSON.parse(raw) as unknown } catch { return undefined }
}

function fingerprint(value: unknown): string {
  return JSON.stringify(value)
}

// Metadata needs a compact change detector, not another full copy of every app.
function compactFingerprint(raw: string): string {
  let a = 2166136261, b = 2246822519, c = 3266489917, d = 668265263
  for (let i = 0; i < raw.length; i++) {
    const n = raw.charCodeAt(i)
    a = Math.imul(a ^ n, 16777619); b = Math.imul(b ^ n, 2246822519)
    c = Math.imul(c ^ n, 3266489917); d = Math.imul(d ^ n, 668265263)
  }
  return `h1:${raw.length}:${[a,b,c,d].map(n => (n >>> 0).toString(16).padStart(8, '0')).join('')}`
}
const metaFingerprint = (value: unknown) => compactFingerprint(fingerprint(value) ?? 'undefined')

function dashboardViewValue(state: AppState): Omit<AppState, 'view' | 'anchorDate'> {
  const { view: _view, anchorDate: _anchorDate, ...synced } = state
  return synced
}

function loadDashboardSync(state: AppState): SyncState {
  const saved = parseJson(localStorage.getItem(DASHBOARD_SYNC_KEY))
  return saved ? normalizeSyncState(saved) : createSyncStateFromAppState(state)
}

function saveDashboardSync(sync: SyncState) {
  saveMetadata(DASHBOARD_SYNC_KEY, sync)
}

function saveMetadata(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) }
  catch { queueMicrotask(() => window.dispatchEvent(new Event('checkin-storage-error'))) }
}

function suiteForCloud(suite: SuiteSyncState, currentState: AppState): SuiteSyncState {
  const dashboard = suite.apps.dashboard
  if (!dashboard) return suite
  const sync = normalizeSyncState(dashboard.value)
  return {
    ...suite,
    apps: {
      ...suite.apps,
      dashboard: {
        ...dashboard,
        value: {
          ...dashboardViewValue(applySyncStateToAppState(currentState, sync)),
          _sync: sync,
        },
      },
    },
  }
}

function loadMeta(): SyncMeta {
  const parsed = parseJson(localStorage.getItem(SUITE_META_KEY))
  if (!parsed || typeof parsed !== 'object') return {}
  const meta = parsed as SyncMeta
  let migrated = false
  for (const entry of Object.values(meta)) {
    if (entry && typeof entry.fingerprint === 'string' && !entry.fingerprint.startsWith('h1:')) { entry.fingerprint = compactFingerprint(entry.fingerprint); migrated = true }
  }
  // Replacing the existing value with a smaller one frees space before other writes.
  if (migrated) { try { localStorage.setItem(SUITE_META_KEY, JSON.stringify(meta)) } catch { /* Keep the existing metadata intact. */ } }
  return meta
}

function saveMeta(meta: SyncMeta) {
  saveMetadata(SUITE_META_KEY, meta)
}

function getDeviceId(): string {
  const existing = localStorage.getItem(SUITE_DEVICE_KEY)
  if (existing) return existing
  const id = crypto.randomUUID()
  try { localStorage.setItem(SUITE_DEVICE_KEY, id) } catch { /* Continue with this session's device ID. */ }
  return id
}

function initialCode(): string {
  return cleanSyncCode(localStorage.getItem(SUITE_CODE_KEY) || '')
}

export function useSuiteSync(state: AppState, setState: Dispatch<SetStateAction<AppState>>) {
  const [codeInput, setCodeInputState] = useState(initialCode)
  const [connectedCode, setConnectedCode] = useState('')
  const [connectionAttempt, setConnectionAttempt] = useState(0)
  const [status, setStatus] = useState<SyncStatus>('local')
  const [message, setMessage] = useState('仅保存在当前浏览器')
  const [toolDataRevision, setToolDataRevision] = useState(0)
  const [lastSyncedAt, setLastSyncedAt] = useState<number>()
  const [initialMeta] = useState(loadMeta)
  const [initialDashboardSync] = useState(() => loadDashboardSync(state))
  const [deviceId] = useState(getDeviceId)
  const stateRef = useRef(state)
  const metaRef = useRef<SyncMeta>(initialMeta)
  const dashboardSyncRef = useRef<SyncState>(initialDashboardSync)
  const [initialAcceptedSync] = useState(() => {
    const saved = parseJson(localStorage.getItem(ACCEPTED_SYNC_KEY))
    return saved ? normalizeSyncState(saved) : initialDashboardSync
  })
  const acceptedDashboardSyncRef = useRef<SyncState>(initialAcceptedSync)
  const advanceDuringUpload=useCallback((sent:SuiteSyncState,committed:SuiteSyncState)=>{
    if(sent.apps.todo&&committed.apps.todo)advanceTodoBase(normalizeTodoSync(sent.apps.todo.value),normalizeTodoSync(committed.apps.todo.value))
    if(sent.apps.dashboard){
      const snapshot=normalizeSyncState(sent.apps.dashboard.value)
      acceptedDashboardSyncRef.current={...acceptedDashboardSyncRef.current,stageProjects:snapshot.stageProjects,
        tombstones:{...acceptedDashboardSyncRef.current.tombstones,stageProjects:snapshot.tombstones.stageProjects}}
      saveMetadata(ACCEPTED_SYNC_KEY,acceptedDashboardSyncRef.current)
    }
  },[])
  const sessionRef = useRef<SyncSession | null>(null)
  const deviceIdRef = useRef(deviceId)
  const [pendingCount, setPendingCount] = useState(() => {
    const saved = Number(localStorage.getItem(PENDING_KEY))
    return Number.isSafeInteger(saved) && saved > 0 ? saved : fingerprint(initialDashboardSync) !== fingerprint(initialAcceptedSync) ? 1 : 0
  })
  const localRevisionRef = useRef(pendingCount)
  const acceptedRevisionRef = useRef(0)
  const markLocalChange = useCallback(() => {
    localRevisionRef.current += 1
    const count = localRevisionRef.current - acceptedRevisionRef.current
    setPendingCount(count)
    saveMetadata(PENDING_KEY, count)
  }, [])
  const acknowledge = useCallback((revision: number) => {
    acceptedRevisionRef.current = revision
    const count = Math.max(0, localRevisionRef.current - revision)
    setPendingCount(count)
    saveMetadata(PENDING_KEY, count)
  }, [])

  // Keep the latest click/edit visible to snapshot callbacks before passive effects run.
  useLayoutEffect(() => { stateRef.current = state }, [state])

  const appliedRevision = useRef(0)
  const applySuite = useCallback((suiteValue: unknown) => {
    appliedRevision.current++
    const suite = activeSuite(suiteValue)
    let toolsChanged = false

    for (const id of activeIds) {
      const payload = suite.apps[id]
      if (!payload) continue

      if (id === 'dashboard') {
        const syncedDashboard = normalizeSyncState(payload.value)
        // A second notification can run before React commits the first one.
        // Never reconcile the previous screen against a newer sync checkpoint.
        const before = stateRef.current
        const incoming = applySyncStateToAppState(before, syncedDashboard)
        if (!captureProjectRemovals(before, incoming)) throw Object.assign(new Error('无法保存回收站'), {code:'local-storage-full'})
        stateRef.current = incoming
        const nextFingerprint = metaFingerprint(syncedDashboard)
        metaRef.current[id] = { fingerprint: nextFingerprint, updatedAt: payload.updatedAt, updatedBy: payload.updatedBy }
        dashboardSyncRef.current = syncedDashboard
        acceptedDashboardSyncRef.current = syncedDashboard
        saveMetadata(ACCEPTED_SYNC_KEY, syncedDashboard)
        saveDashboardSync(syncedDashboard)
        setState((current) => {
          const next = applySyncStateToAppState(current, syncedDashboard)
          if (fingerprint(dashboardViewValue(current)) !== fingerprint(dashboardViewValue(next))) saveRecovery(current, '同步前')
          return fingerprint(dashboardViewValue(current)) === fingerprint(dashboardViewValue(next)) ? current : next
        })
      } else {
        const nextFingerprint = metaFingerprint(payload.value)
        metaRef.current[id] = { fingerprint: nextFingerprint, updatedAt: payload.updatedAt, updatedBy: payload.updatedBy }
        const storageKey = TOOL_STORAGE_KEYS[id]
        if (metaFingerprint(parseJson(localStorage.getItem(storageKey))) !== nextFingerprint) {
          if (id === 'todo'){
            const before=normalizeTodoSync(parseJson(localStorage.getItem(storageKey)))
            if(!captureTodoRemovals(before,payload.value))throw Object.assign(new Error('无法保存待办回收站'), {code:'local-storage-full'})
            void archiveTodos(before).catch(()=>window.dispatchEvent(new Event('recovery-storage-full')))
          }
          try { localStorage.setItem(storageKey, JSON.stringify(payload.value)) }
          catch {
            window.dispatchEvent(new Event('checkin-storage-error'))
            throw Object.assign(new Error('本机数据保存失败'), { code: 'local-storage-full' })
          }
          toolsChanged = true
        }
      }
    }

    saveMeta(metaRef.current)
    if (toolsChanged) setToolDataRevision((revision) => revision + 1)
  }, [setState])

  const collectLocalSuite = useCallback((): SuiteSyncState => {
    const dashboardSync = reconcileAppStateWithSyncState(
      dashboardSyncRef.current,
      stateRef.current,
      {
        updatedAt: Math.max(Date.now(), latestSyncTimestamp(dashboardSyncRef.current) + 1),
        updatedBy: deviceIdRef.current,
      },
    )
    dashboardSyncRef.current = dashboardSync
    saveDashboardSync(dashboardSync)
    const values: Partial<Record<SuiteAppId, unknown>> = { dashboard: dashboardSync }
    for (const id of activeTools) {
      const value = readToolValue(id)
      if (value !== undefined) values[id] = value
    }

    const apps: SuiteSyncState['apps'] = {}
    for (const id of activeIds) {
      const value = values[id]
      if (value === undefined) continue
      const valueFingerprint = metaFingerprint(value)
      let meta = metaRef.current[id]

      if (!meta || meta.fingerprint !== valueFingerprint) {
        meta = {
          fingerprint: valueFingerprint,
          updatedAt: Math.max(Date.now(), (meta?.updatedAt ?? 0) + 1),
          updatedBy: deviceIdRef.current,
        }
        metaRef.current[id] = meta
      }
      apps[id] = { value, updatedAt: meta.updatedAt, updatedBy: meta.updatedBy }
    }
    saveMeta(metaRef.current)
    return { version: 1, apps }
  }, [])

  const schedulePush = useCallback(() => {
    const session = sessionRef.current
    if (!session?.ready || session.disposed) return
    if (session.uploading) { session.pending = true; return }
    if (session.timer) clearTimeout(session.timer)
    setStatus('syncing')
    setMessage('正在同步…')
    session.timer = setTimeout(async () => {
      if (session.disposed) return
      session.timer = undefined
      session.uploading = true
      session.pending = false
      let failed = false
      const collectedRevision = localRevisionRef.current
      try {
        const { runTransaction, serverTimestamp } = await import('firebase/firestore')
        const collected = collectLocalSuite()
        const merged = await runTransaction(session.document.firestore, async (transaction) => {
          // A transaction retry must never treat the previous remote values as local edits.
          const local = { ...collected, apps: { ...collected.apps } }
          if (collected.apps.dashboard) local.apps.dashboard = { ...collected.apps.dashboard }
          const snapshot = await transaction.get(session.document)
          const rawSuite = snapshot.exists() ? snapshot.data().suite : undefined
          const remote = activeSuite(rawSuite)
          const localDashboard = local.apps.dashboard
          const remoteDashboard = remote.apps.dashboard
          if (localDashboard && remoteDashboard) {
            await protectDashboard(stateRef.current,normalizeSyncState(localDashboard.value),normalizeSyncState(remoteDashboard.value),acceptedDashboardSyncRef.current)
            localDashboard.value = rebaseLocalSyncChanges(
              acceptedDashboardSyncRef.current,
              normalizeSyncState(localDashboard.value),
              normalizeSyncState(remoteDashboard.value),
              deviceIdRef.current,
            )
            localDashboard.updatedAt = Math.max(localDashboard.updatedAt, remoteDashboard.updatedAt + 1)
            localDashboard.updatedBy = deviceIdRef.current
          }
          const next = await mergeForUpload(remote, local)
          transaction.set(session.document, { suite: preserveSuiteApps(suiteForCloud(next, stateRef.current), rawSuite), updatedAt: serverTimestamp() })
          return next
        })
        if (!session.disposed) {
          // A newer click happened while this transaction was in flight.
          // Never paint the older transaction result over that local state.
          if (localRevisionRef.current !== collectedRevision) {
            advanceDuringUpload(collected,merged)
            session.pending = true
            return
          }
          applySuite(merged)
          if(collected.apps.todo)acknowledgeTodos(normalizeTodoSync(collected.apps.todo.value))
          acknowledge(collectedRevision)
          setStatus('synced')
          setMessage('已同步')
          setLastSyncedAt(Date.now())
          session.pending = false
          session.retryDelay = 5000
        }
      } catch (error) {
        failed = true
        console.error('Suite sync failed', error)
        if (!session.disposed) {
          const storageFull = (error as { code?: string })?.code === 'local-storage-full'
          setStatus('error')
          setMessage(storageFull ? '本机保存失败，请先导出备份并释放浏览器空间后重试' : navigator.onLine ? '同步失败，正在自动重试' : '当前离线')
          session.retryDelay = Math.min((session.retryDelay ?? 5000) * 2, 60000)
          if (navigator.onLine && !storageFull) session.timer = setTimeout(() => { session.timer = undefined; schedulePush() }, session.retryDelay)
        }
      } finally {
        session.uploading = false
        if (!failed && session.pending && !session.disposed) schedulePush()
      }
    }, PUSH_DEBOUNCE_MS)
  }, [acknowledge, advanceDuringUpload, applySuite, collectLocalSuite])

  useLayoutEffect(() => {
    const session = sessionRef.current
    const value = reconcileAppStateWithSyncState(
      dashboardSyncRef.current,
      state,
      {
        updatedAt: Math.max(Date.now(), latestSyncTimestamp(dashboardSyncRef.current) + 1),
        updatedBy: deviceIdRef.current,
      },
    )
    const nextFingerprint = metaFingerprint(value)
    const meta = metaRef.current.dashboard
    if (meta?.fingerprint === nextFingerprint) return
    dashboardSyncRef.current = value
    saveDashboardSync(value)
    metaRef.current.dashboard = { fingerprint: nextFingerprint, updatedAt: Date.now(), updatedBy: deviceIdRef.current }
    saveMeta(metaRef.current)
    markLocalChange()
    if (session?.ready) schedulePush()
  }, [markLocalChange, schedulePush, state])

  useEffect(() => {
    if (!connectedCode) return
    let disposed = false
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let retryDelay = 5000
    const session: SyncSession = { code: connectedCode, document: null as unknown as DocumentReference, ready: false, disposed: false }
    sessionRef.current?.unsubscribe?.()
    if (sessionRef.current?.timer) clearTimeout(sessionRef.current.timer)
    if (sessionRef.current) sessionRef.current.disposed = true
    sessionRef.current = session

    function retryConnection(error: unknown) {
      if (disposed) return
      session.ready = false
      if (session.timer) { clearTimeout(session.timer); session.timer = undefined }
      if (retryTimer) clearTimeout(retryTimer)
      setStatus('error')
      const code = (error as { code?: string })?.code ?? ''
      const permanent = ['local-storage-full', 'permission-denied', 'invalid-argument', 'resource-exhausted', 'auth/operation-not-allowed', 'auth/invalid-api-key'].includes(code)
      setMessage(code === 'local-storage-full' ? '本机保存失败，请先导出备份并释放浏览器空间后重试' : !navigator.onLine ? '当前离线，联网后自动重连' : permanent ? '同步连接失败，请检查同步码或权限后重试' : '同步连接失败，正在自动重连…')
      if (navigator.onLine && !permanent) {
        retryTimer = setTimeout(() => {
          retryTimer = undefined
          if (disposed) return
          if (session.uploading) { retryConnection(error); return }
          session.unsubscribe?.()
          void start()
        }, retryDelay)
        retryDelay = Math.min(retryDelay * 2, 60000)
      }
    }

    async function start() {
      if (disposed) return
      setStatus('connecting')
      setMessage('正在连接…')
      try {
        const [{ getApp, getApps, initializeApp }, { getAuth, signInAnonymously }, { doc, getFirestore, onSnapshot, runTransaction, serverTimestamp }] = await Promise.all([
          import('firebase/app'),
          import('firebase/auth'),
          import('firebase/firestore'),
        ])
        const firebaseApp = getApps().some((app) => app.name === 'project-suite-sync')
          ? getApp('project-suite-sync')
          : initializeApp(FIREBASE_CONFIG, 'project-suite-sync')
        const auth = getAuth(firebaseApp)
        if (!auth.currentUser) await signInAnonymously(auth)
        if (disposed) return
        const db = getFirestore(firebaseApp)
        session.document = doc(db, 'syncSpaces', await deriveSuiteDocumentId(connectedCode))
        const legacyDailyDocument = doc(db, 'syncSpaces', connectedCode)
        if (disposed) return

        const connectionResult = await runTransaction(db, async (transaction) => {
          const snapshot = await transaction.get(session.document)
          const legacyDailySnapshot = await transaction.get(legacyDailyDocument)
          const rawSuite = snapshot.exists() ? snapshot.data().suite : undefined
          let remote = activeSuite(rawSuite)
          const legacyDailyData = legacyDailySnapshot.exists() ? legacyDailySnapshot.data().data : undefined
          if (!remote.apps.daily && readToolValue('daily') === undefined && legacyDailyData) {
            remote = mergeSuiteStates(remote, {
              version: 1,
              apps: { daily: { value: legacyDailyData, updatedAt: 0, updatedBy: 'legacy-daily' } },
            })
          }
          const collectedRevision = localRevisionRef.current
          const local = collectLocalSuite()
          const submitted=local.apps.dashboard?{...local.apps.dashboard}:undefined
          const localDashboard = local.apps.dashboard
          const remoteDashboard = remote.apps.dashboard
          if (localDashboard && remoteDashboard) {
            await protectDashboard(stateRef.current,normalizeSyncState(localDashboard.value),normalizeSyncState(remoteDashboard.value),acceptedDashboardSyncRef.current)
            localDashboard.value = rebaseLocalSyncChanges(
              acceptedDashboardSyncRef.current,
              normalizeSyncState(localDashboard.value),
              normalizeSyncState(remoteDashboard.value),
              deviceIdRef.current,
            )
            localDashboard.updatedAt = Math.max(localDashboard.updatedAt, remoteDashboard.updatedAt + 1)
            localDashboard.updatedBy = deviceIdRef.current
          }
          const next = await mergeForUpload(remote, local)
          transaction.set(session.document, { suite: preserveSuiteApps(suiteForCloud(next, stateRef.current), rawSuite), updatedAt: serverTimestamp() })
          return { next, collectedRevision, sent:{...local,apps:{...local.apps,dashboard:submitted}} }
        })
        if (disposed) return
        try { localStorage.removeItem(DAILY_CODE_KEY) } catch { /* Legacy code is harmless when retained. */ }
        session.ready = true
        if (localRevisionRef.current === connectionResult.collectedRevision) {
          applySuite(connectionResult.next)
          if(connectionResult.sent.apps.todo)acknowledgeTodos(normalizeTodoSync(connectionResult.sent.apps.todo.value))
          acknowledge(connectionResult.collectedRevision)
          setStatus('synced')
          setMessage('已同步')
          setLastSyncedAt(Date.now())
        } else {
          // The user edited during the initial network request; keep it visible
          // and immediately upload it instead of applying the older response.
          advanceDuringUpload(connectionResult.sent,connectionResult.next)
          schedulePush()
        }
        retryDelay = 5000

        session.unsubscribe = onSnapshot(session.document, (snapshot) => {
          try {
            if (disposed || snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites || !snapshot.exists()) return
            // Never accept a snapshot while any local edit is still unacknowledged.
            // A time-based guard fails on slow mobile connections.
            if (localRevisionRef.current !== acceptedRevisionRef.current || todoPending()) {
              schedulePush()
              return
            }
            const remote = activeSuite(snapshot.data().suite)
            const local = collectLocalSuite()
            const next = mergeSuiteStates(remote, local)
            applySuite(next)
            if (!suiteStatesEqual(next, remote)) schedulePush()
            else {
              setStatus('synced')
              setMessage('已同步')
              setLastSyncedAt(Date.now())
            }
          } catch (error) {
            console.error('Suite sync data could not be saved', error)
            retryConnection(error)
          }
        }, (error) => {
          console.error('Suite sync listener failed', error)
          retryConnection(error)
        })
      } catch (error) {
        console.error('Suite sync connection failed', error)
        retryConnection(error)
      }
    }

    void start()
    return () => {
      disposed = true
      session.disposed = true
      session.unsubscribe?.()
      if (session.timer) clearTimeout(session.timer)
      if (retryTimer) clearTimeout(retryTimer)
    }
  }, [acknowledge, advanceDuringUpload, applySuite, collectLocalSuite, connectedCode, connectionAttempt, schedulePush])

  useEffect(() => {
    const storageToApp = Object.fromEntries(
      activeTools.map(id => [TOOL_STORAGE_KEYS[id], id]),
    ) as Record<string, Exclude<SuiteAppId, 'dashboard'>>
    const onStorage = (event: StorageEvent) => {
      const id = event.key ? storageToApp[event.key] : undefined
      if (id === 'todo') captureTodoRemovals(parseJson(event.oldValue), parseJson(event.newValue))
      if (!id || !sessionRef.current || sessionRef.current.disposed) return
      const value = parseJson(event.newValue)
      if (value === undefined) return
      const previousMeta = metaRef.current[id]
      metaRef.current[id] = {
        fingerprint: metaFingerprint(value),
        updatedAt: Math.max(Date.now(), (previousMeta?.updatedAt ?? 0) + 1),
        updatedBy: deviceIdRef.current,
      }
      saveMeta(metaRef.current)
      markLocalChange()
      schedulePush()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [connectedCode, markLocalChange, schedulePush])

  useEffect(() => {
    const restored = () => {
      // Invalidate once for the whole import, not once per subpage.
      markLocalChange()
      setToolDataRevision(revision => revision + 1)
      schedulePush()
    }
    window.addEventListener('suite-tools-restored', restored)
    return () => window.removeEventListener('suite-tools-restored', restored)
  }, [markLocalChange, schedulePush])

  const storeCode = useCallback((code: string) => {
    try {
      localStorage.setItem(SUITE_CODE_KEY, code)
      try { localStorage.removeItem(DAILY_CODE_KEY) } catch { /* The saved suite code takes precedence. */ }
      return true
    } catch {
      setStatus('error')
      setMessage('同步码未能保存，请先导出备份，再检查浏览器存储空间或隐私设置。')
      window.dispatchEvent(new Event('checkin-storage-error'))
      return false
    }
  }, [])

  const connect = useCallback((rawCode = codeInput) => {
    const normalized = cleanSyncCode(rawCode)
    setCodeInputState(normalized)
    if (normalized.length < 12) {
      setStatus('error')
      setMessage('同步码至少需要 12 位')
      return
    }
    if (!storeCode(normalized)) return
    if (normalized === connectedCode) setConnectionAttempt((attempt) => attempt + 1)
    else setConnectedCode(normalized)
  }, [codeInput, connectedCode, storeCode])

  const createAndConnect = useCallback(() => {
    const code = generateSyncCode()
    if (!storeCode(code)) return
    setCodeInputState(code)
    setConnectedCode(code)
  }, [storeCode])

  const disconnect = useCallback(() => {
    try {
      localStorage.removeItem(DAILY_CODE_KEY)
      localStorage.removeItem(SUITE_CODE_KEY)
    } catch {
      setStatus('error')
      setMessage('无法保存断开设置，请检查浏览器隐私设置后重试。')
      return
    }
    setConnectedCode('')
    setStatus('local')
    setMessage('已断开，数据仍保存在当前浏览器')
  }, [])

  useEffect(() => {
    const saved = initialCode()
    if (saved.length >= 12) setConnectedCode(saved)
    const followOtherDashboard = (event: StorageEvent) => {
      if (event.key !== SUITE_CODE_KEY || event.storageArea && event.storageArea !== localStorage) return
      const code = initialCode()
      setCodeInputState(code)
      setConnectedCode(code.length >= 12 ? code : '')
      if (code.length < 12) {
        setStatus('local')
        setMessage('已断开，数据仍保存在当前浏览器')
      }
    }
    window.addEventListener('storage', followOtherDashboard)
    return () => window.removeEventListener('storage', followOtherDashboard)
  }, [])

  useEffect(() => {
    const reconnectWhenOnline = () => {
      if (connectedCode && status === 'error') setConnectionAttempt((attempt) => attempt + 1)
    }
    window.addEventListener('online', reconnectWhenOnline)
    return () => window.removeEventListener('online', reconnectWhenOnline)
  }, [connectedCode, status])

  const wakeRef = useRef({ last: 0, busy: false })
  useEffect(() => {
    let disposed = false
    const wake = async () => {
      if (!connectedCode || document.visibilityState === 'hidden' || !navigator.onLine || wakeRef.current.busy || Date.now() - wakeRef.current.last < 15000) return
      wakeRef.current.last = Date.now()
      const session = sessionRef.current
      if (!session?.ready) { if (status !== 'connecting') setConnectionAttempt(value => value + 1); return }
      if (session.uploading || localRevisionRef.current !== acceptedRevisionRef.current || todoPending()) { schedulePush(); return }
      const startedAtRevision = appliedRevision.current
      wakeRef.current.busy = true
      try {
        const { getDocFromServer } = await import('firebase/firestore')
        const snapshot = await getDocFromServer(session.document)
        if (disposed || session.disposed || sessionRef.current !== session || startedAtRevision !== appliedRevision.current) return
        if (localRevisionRef.current !== acceptedRevisionRef.current || session.uploading) { schedulePush(); return }
        if (!snapshot.exists()) { schedulePush(); return }
        const remote = activeSuite(snapshot.data().suite)
        const next = mergeSuiteStates(remote, collectLocalSuite())
        applySuite(next)
        if (!suiteStatesEqual(next, remote)) schedulePush()
        else { setStatus('synced'); setMessage('已同步'); setLastSyncedAt(Date.now()) }
      } catch {
        if (!disposed && !session.disposed) setConnectionAttempt(value => value + 1)
      } finally { wakeRef.current.busy = false }
    }
    window.addEventListener('focus', wake)
    window.addEventListener('pageshow', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      disposed = true
      window.removeEventListener('focus', wake)
      window.removeEventListener('pageshow', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [applySuite, collectLocalSuite, connectedCode, schedulePush, status])

  return {
    codeInput,
    setCodeInput: (value: string) => setCodeInputState(cleanSyncCode(value)),
    connectedCode,
    status,
    message,
    connect,
    createAndConnect,
    disconnect,
    toolDataRevision,
    lastSyncedAt,
    pendingCount,
  }
}

import { applySyncStateToAppState } from '../domain/cloudSync'
import { createInitialState, type AppState } from '../domain/types'
import { importState } from './dataTransfer'
import type { CheckinRepository } from './checkinRepository'

const STORAGE_KEY = 'project-checkins'
const BACKUP_KEY = `${STORAGE_KEY}:backup`

type PersistedEnvelope = {
  version: 1
  state: AppState
}

function recoverDashboard(storage: Storage) {
  for (const key of ['project-suite-dashboard-sync-v2', 'project-suite-dashboard-accepted-v1']) {
    try {
      const sync = JSON.parse(storage.getItem(key) || 'null')
      if (sync?.schemaVersion !== 2 || !sync.settings || !sync.tombstones ||
          !['projects','checkins','stageProjects','randomItems','randomResults'].every(k => Array.isArray(sync[k]))) continue
      const state = applySyncStateToAppState(createInitialState(), sync)
      return importState(JSON.stringify({version:1, state}))
    } catch { /* Try the last acknowledged copy. */ }
  }
  return createInitialState()
}

export function createLocalCheckinRepository(storage: Storage): CheckinRepository {
  let unreadableOriginal: string | undefined
  return {
    load() {
      const raw = storage.getItem(STORAGE_KEY)
      if (!raw) return recoverDashboard(storage)
      try {
        const envelope = JSON.parse(raw) as PersistedEnvelope
        if (envelope.version !== 1 || !envelope.state) throw new Error('Unsupported data')
        return importState(raw)
      } catch {
        try { storage.setItem(BACKUP_KEY, raw) } catch { unreadableOriginal = raw }
        return recoverDashboard(storage)
      }
    },
    save(state) {
      if (unreadableOriginal !== undefined) {
        storage.setItem(BACKUP_KEY, unreadableOriginal)
        unreadableOriginal = undefined
      }
      const envelope: PersistedEnvelope = { version: 1, state }
      storage.setItem(STORAGE_KEY, JSON.stringify(envelope))
    },
  }
}

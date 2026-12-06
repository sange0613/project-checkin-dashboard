import type { AppState } from '../domain/types'
import { accessLocalArchive } from './localArchive'

const KEY = 'project-recovery-v1'
export type RecoveryEntry = { id: string; at: number; reason: string; state: AppState }
function isRecoveryEntry(value: unknown): value is RecoveryEntry {
  const entry = value as Partial<RecoveryEntry> | null
  return typeof entry?.id === 'string' && typeof entry.at === 'number' && Array.isArray(entry.state?.projects)
}
export function readRecovery() {
  return accessLocalArchive(KEY, 10, isRecoveryEntry)
}
function content(state: AppState) {
  const { view: _view, anchorDate: _anchor, ...data } = state
  return JSON.stringify(data)
}
export async function saveRecovery(state: AppState, reason: string) {
  const entry = { id: crypto.randomUUID(), at: Date.now(), reason, state }
  try {
    await accessLocalArchive(KEY, 10, isRecoveryEntry, entries => {
      if (entries[0] && content(entries[0].state) === content(state)) return entries
      // Keep the start of an editing burst, rather than ten consecutive keystrokes.
      if (reason === '修改前' && entries[0]?.reason === reason && entry.at - entries[0].at < 60_000) return entries
      return [entry, ...entries]
    })
    window.dispatchEvent(new Event('recovery-updated'))
    return true
  } catch {
    window.dispatchEvent(new Event('recovery-storage-full'))
    return false
  }
}

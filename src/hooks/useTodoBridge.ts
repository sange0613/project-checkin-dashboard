import { useEffect } from 'react'
import { mergeTodoSync, normalizeTodoSync, TODO_SYNC_KEY } from '../sync/todoSync'
import { captureTodoRemovals } from '../storage/recycleBin'

import type { TodoProjectChoice } from '../domain/flowline'

export function useTodoBridge(revision: number, message: string, projects?: TodoProjectChoice[]) {
  useEffect(() => {
    const origin = 'https://sange0613.github.io'
    const receive = (event?: MessageEvent) => {
      const target = document.querySelector<HTMLIFrameElement>('iframe[title="待办看板"]')?.contentWindow
      if (!target || !projects) return
      if (event && (event.origin !== origin || event.source !== target || event.data?.type !== 'liubai-suite:projects-ready')) return
      target.postMessage({ type: 'liubai-suite:projects', projects }, origin)
    }
    window.addEventListener('message', receive)
    receive()
    return () => window.removeEventListener('message', receive)
  }, [projects])
  useEffect(() => {
    const frame = () => document.querySelector<HTMLIFrameElement>('iframe[title="待办看板"]')
    const read = () => { try { return normalizeTodoSync(JSON.parse(localStorage.getItem(TODO_SYNC_KEY) ?? 'null')) } catch { return normalizeTodoSync(undefined) } }
    const send = () => frame()?.contentWindow?.postMessage({ type: 'liubai-suite:state', value: read(), message }, 'https://sange0613.github.io')
    const receive = (event: MessageEvent) => {
      if (event.source !== frame()?.contentWindow || event.origin !== 'https://sange0613.github.io' || !['liubai-suite:ready', 'liubai-suite:change'].includes(event.data?.type)) return
      const previous = localStorage.getItem(TODO_SYNC_KEY)
      const merged = JSON.stringify(mergeTodoSync(read(), event.data.value))
      if (previous !== merged) {
        if (!captureTodoRemovals(read(), JSON.parse(merged))) { send(); return }
        localStorage.setItem(TODO_SYNC_KEY, merged)
        window.dispatchEvent(new StorageEvent('storage', { key: TODO_SYNC_KEY, oldValue: previous, newValue: merged }))
      }
      send()
    }
    const storageChanged = (event: StorageEvent) => { if (event.key === TODO_SYNC_KEY) send() }
    window.addEventListener('message', receive)
    window.addEventListener('storage', storageChanged)
    send()
    return () => { window.removeEventListener('message', receive); window.removeEventListener('storage', storageChanged) }
  }, [revision, message])
}

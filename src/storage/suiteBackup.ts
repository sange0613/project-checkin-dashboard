import type { AppState } from '../domain/types'
import { mergeSuiteStates, type SuiteSyncState } from '../sync/suiteSyncModel'
import { TOOL_STORAGE_KEYS, readToolValue, type ToolId } from '../sync/toolStorage'
import { exportState, importState } from './dataTransfer'

const extraKeys = {flowline:'flowline.workspace.v1', thoughts:'thoughts-goals-pages-v1'} as const
type Extra = Partial<Record<keyof typeof extraKeys, unknown>>
function validateExtra(value:unknown): Extra {
  if(!object(value)) throw Error('扩展备份格式不正确')
  const {flowline, thoughts} = value
  if(flowline !== undefined && (!object(flowline) || !Array.isArray(flowline.projects) || !flowline.projects.length ||
    !flowline.projects.every(p=>object(p) && typeof p.id==='string' && Array.isArray(p.stages)))) throw Error('项目流程格式不正确')
  if(thoughts !== undefined && (!object(thoughts) || !Array.isArray(thoughts.pages) || !thoughts.pages.length ||
    !thoughts.pages.every(p=>object(p) && Array.isArray(p.rows)))) throw Error('思路与目标格式不正确')
  return value
}
type Tools = Partial<Record<ToolId, unknown>>
const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
function validateTools(value: unknown): asserts value is Tools {
  if (!object(value)) throw new Error('子页面备份格式不正确')
  for (const [id, data] of Object.entries(value)) {
    if (!Object.prototype.hasOwnProperty.call(TOOL_STORAGE_KEYS, id) || !(id === 'wuwu' ? Array.isArray(data) || object(data) : object(data))) throw new Error('子页面备份格式不正确')
    if (id === 'checklist' && (!Array.isArray((data as Record<string, unknown>).templates) || !Array.isArray((data as Record<string, unknown>).projects))) throw new Error('清单备份格式不正确')
    if (id === 'text' && !Array.isArray((data as Record<string, unknown>).entries)) throw new Error('模板备份格式不正确')
    if (id === 'todo' && !object((data as Record<string, unknown>).fields) && !Array.isArray((data as Record<string, unknown>).boards)) throw new Error('待办备份格式不正确')
  }
}
export function exportFullBackup(state: AppState, storage: Storage = localStorage) {
  const tools: Tools = {}
  for (const id of Object.keys(TOOL_STORAGE_KEYS) as ToolId[]) {
    const value = readToolValue(id, storage)
    if (value !== undefined) tools[id] = value
  }
  validateTools(tools)
  const extra:Extra = {}
  for(const id of Object.keys(extraKeys) as (keyof Extra)[]) {
    const data = storage.getItem(extraKeys[id])
    if(data) extra[id] = JSON.parse(data)
  }
  validateExtra(extra)
  return JSON.stringify({ ...JSON.parse(exportState(state)), tools, ...(Object.keys(extra).length ? {extra} : {}) }, null, 2)
}
export function parseFullBackup(content: string): { state: AppState; tools: Tools; extra: Extra } {
  const state = importState(content)
  const tools: unknown = JSON.parse(content).tools ?? {}
  validateTools(tools)
  return { state, tools, extra: validateExtra(JSON.parse(content).extra ?? {}) }
}
// Merge subpages conservatively: keep newer edits/deletions and add missing records.
// Only dispatch after all writes succeed, so no partial import is uploaded.
export function restoreToolBackups(tools: Tools, storage: Storage = localStorage, extra:Extra = {}) {
  validateTools(tools)
  const previous = new Map<string, string | null>()
  const writes = new Map<string, string>()
  for (const id of Object.keys(tools) as ToolId[]) {
    const current = readToolValue(id, storage)
    const backup: SuiteSyncState = { version: 1, apps: { [id]: { value: tools[id], updatedAt: 0, updatedBy: 'backup' } } }
    const local: SuiteSyncState = { version: 1, apps: current === undefined ? {} : { [id]: { value: current, updatedAt: 1, updatedBy: 'local' } } }
    const value = mergeSuiteStates(backup, local).apps[id]?.value
    if (value === undefined) throw new Error('子页面备份无法读取')
    const key = TOOL_STORAGE_KEYS[id]
    previous.set(key, storage.getItem(key))
    writes.set(key, JSON.stringify(value))
  }
  validateExtra(extra)
  for(const id of Object.keys(extraKeys) as (keyof Extra)[]) {
    if(extra[id]===undefined) continue
    const key=extraKeys[id]
    previous.set(key,storage.getItem(key))
    writes.set(key,JSON.stringify(extra[id]))
  }
  const changed: string[] = []
  try {
    for (const [key, value] of writes) { storage.setItem(key, value); changed.push(key) }
  } catch {
    for (const key of changed.reverse()) {
      try {
        const value = previous.get(key)
        if (value === null || value === undefined) storage.removeItem(key)
        else storage.setItem(key, value)
      } catch { /* Keep the merged records intact if storage becomes unavailable. */ }
    }
    throw new Error('存储空间不足，导入未完成，请先导出备份并释放空间。')
  }
  if (writes.size) window.dispatchEvent(new Event('suite-tools-restored'))
}

// The standalone notebook reads its IndexedDB copy first when present.
async function notebookStore(write?: string) {
  if (typeof indexedDB === 'undefined') return
  return new Promise<string | undefined>((resolve,reject)=>{
    const request=indexedDB.open('thoughts-and-goals',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('notebook')
    request.onerror=request.onblocked=()=>reject(Error('笔记数据库不可用，请关闭其他笔记页面后重试'))
    request.onsuccess=()=>{
      const db=request.result
      const tx=db.transaction('notebook',write===undefined?'readonly':'readwrite')
      const store=tx.objectStore('notebook')
      const key=extraKeys.thoughts
      const read=store.get(key)
      if(write!==undefined)store.put(write,key)
      tx.oncomplete=()=>{db.close();resolve(read.result)}
      tx.onabort=()=>{db.close();reject(Error('笔记保存失败'))}
    }
  })
}
export async function exportBrowserBackup(state:AppState) {
  const notebook=await notebookStore()
  const data=JSON.parse(exportFullBackup(state))
  if(notebook) data.extra=validateExtra({...data.extra,thoughts:JSON.parse(notebook)})
  return JSON.stringify(data,null,2)
}
export async function restoreBrowserTools(tools:Tools,extra:Extra) {
  const previous=extra.thoughts && await notebookStore()
  // Only update an existing database copy. Otherwise the notebook uses localStorage.
  if(previous)await notebookStore(JSON.stringify(extra.thoughts))
  try { restoreToolBackups(tools, localStorage, extra) }
  catch(err){if(previous)await notebookStore(String(previous));throw err}
  if(extra.flowline)window.dispatchEvent(new StorageEvent('storage',{key:extraKeys.flowline}))
}

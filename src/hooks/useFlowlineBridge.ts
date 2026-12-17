import { useEffect, useState } from 'react'
import type { FlowState, FlowWorkspace, FlowList, FlowStage, FlowTask } from '../domain/flowline'

type RawStage = FlowStage & {dueDate?:string;inactive?:boolean}
export function scheduleList(flow:FlowList & {templateId?:string}) {
  const isDesign=!!flow.isDesign || flow.templateId==='design-framework-20261028' ||
    /^(?:[0-9]+[ ·._、-]*)?设计项目流程$/.test((flow.name||'').replace(/\s/g,''))
  const stages=(flow.stages as RawStage[]).flatMap(stage=>{
    const active=(stage.tasks as Array<FlowTask & {inactive?:boolean;notNeeded?:boolean}>).filter(t=>!t.inactive)
    const tasks=active.filter(t=>!t.notNeeded)
    if(stage.inactive || (active.length && !tasks.length))return []
    const planEnd=stage.dueDate ?? stage.planEnd ?? ''
    return [{...stage, tasks, planEnd, planStart:stage.planStart || planEnd}]
  })
  return {...flow,isDesign,stages}
}
function scheduleData(data:FlowWorkspace) {
  return {projects:data.projects.map(p=>({...p,flows:p.flows.map(scheduleList)}))}
}

type Reader = { subscribeWorkspace: (code: string, callbacks: {
  data: (value: FlowWorkspace, metadata: { cached: boolean; at: number }) => void
  status: (value: string) => void
}) => () => void }
declare global { interface Window { FlowlineReader?: Reader } }

let loading: Promise<Reader> | undefined
function loadReader() {
  if (window.FlowlineReader) return Promise.resolve(window.FlowlineReader)
  if (!loading) loading = new Promise<Reader>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = import.meta.env.VITE_FLOWLINE_READER_URL || 'https://sange0613.github.io/flowline-dashboard/flowline-reader.js?v=20261128-optional'
    script.onload = () => window.FlowlineReader ? resolve(window.FlowlineReader) : reject(Error('读取组件不可用'))
    script.onerror = () => { script.remove(); reject(Error('读取组件未加载')) }
    document.head.append(script)
  }).catch(error => { loading = undefined; throw error })
  return loading
}

async function readScheduleCache(code: string): Promise<{ value: FlowWorkspace; at: number } | undefined> {
  try {
    // Read the schedule reader's existing cache before its script has downloaded.
    const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('project-flowline:' + normalized))
    const id = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 24)
    const entry = JSON.parse(localStorage.getItem('flowline.schedule-reader.' + id) || 'null')
    const projects = entry?.value?.projects
    if (!Array.isArray(projects) || !projects.every(project => Array.isArray(project?.flows) &&
      project.flows.every((flow: { stages?: unknown[] }) => Array.isArray(flow?.stages) &&
        flow.stages.every(stage => Array.isArray((stage as { tasks?: unknown[] } | null)?.tasks))))) return
    return { value: entry.value, at: Number.isFinite(entry.at) ? entry.at : 0 }
  } catch { /* A blocked, missing, or invalid cache must not delay the live read. */ }
}

const initial = (code: string): FlowState => ({
  data: { projects: [] }, ready: false, cached: false, at: 0, loading: Boolean(code),
  status: code ? '正在加载流程排期…' : '请先连接与流程页相同的同步码',
})

export function useFlowlineBridge(code: string) {
  const [snapshot, setSnapshot] = useState(() => ({ code, value: initial(code) }))
  useEffect(() => {
    let active = true, received = false, starting = false
    let unsubscribe: (() => void) | undefined, timer: ReturnType<typeof setTimeout> | undefined
    setSnapshot({ code, value: initial(code) })
    if (!code) {
      const readLocal = (event?: StorageEvent) => {
        if (event && event.key !== 'flowline.workspace.v1') return
        try {
          const raw = JSON.parse(localStorage.getItem('flowline.workspace.v1') || '{}')
          const projects = (raw.projects || []).filter((p: {id:string; isTemplate?:boolean}) =>
            !p.isTemplate && !['xmind-renovation','design-framework-20261028'].includes(p.id))
            .map((p: FlowWorkspace['projects'][number]) => ({...p, flows:(p.flows || []).filter(f =>
              Array.isArray(f.stages) && f.stages.every(s => Array.isArray(s.tasks))).map(scheduleList)}))
          setSnapshot({code, value:{...initial(code), ready:true, data:{projects}, status:'本机模式'}})
        } catch { /* Keep the previous view if the local workspace is unavailable. */ }
      }
      readLocal()
      window.addEventListener('storage', readLocal)
      return () => window.removeEventListener('storage', readLocal)
    }

    const update = (apply: (value: FlowState) => FlowState) => {
      if (active) setSnapshot(current => current.code === code ? { code, value: apply(current.value) } : current)
    }

    void readScheduleCache(code).then(cache => {
      if (!cache || received) return
      update(state => ({ ...state, data: scheduleData(cache.value), at: cache.at, ready: true, cached: true, loading: false, status: '正在确认流程进度' }))
    })

    async function start() {
      if (starting) return
      starting = true
      try {
        const reader = await loadReader()
        if (!active) return
        unsubscribe = reader.subscribeWorkspace(code, {
          data: (data, metadata) => {
            received = true
            update(state => ({ ...state, data:scheduleData(data), ready: true, loading: false, at: metadata.at, cached: metadata.cached }))
          },
          status: status => update(state => ({ ...state, status })),
        })
      } catch {
        if (active) {
          update(state => ({ ...state, status: '流程连接暂不可用，正在重试' }))
          timer = setTimeout(start, 10000)
        }
      } finally { starting = false }
    }

    void start()
    const online = () => { if (active && !unsubscribe) { clearTimeout(timer); void start() } }
    window.addEventListener('online', online)
    return () => { active = false; clearTimeout(timer); unsubscribe?.(); window.removeEventListener('online', online) }
  }, [code])
  return snapshot.code === code ? snapshot.value : initial(code)
}

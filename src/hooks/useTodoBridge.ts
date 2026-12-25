import { useEffect } from 'react'
import { mergeTodoSync, normalizeTodoSync, TODO_SYNC_KEY } from '../sync/todoSync'
import { captureTodoRemovals } from '../storage/recycleBin'

import type { FlowWork, TodoProjectChoice } from '../domain/flowline'

import { PROJECT_STAGES } from '../domain/projectStages'

export function useTodoBridge(revision: number, message: string, projects?: TodoProjectChoice[], code = '', status = '', labels?: string[]) {
  useEffect(() => {
    const origin = 'https://sange0613.github.io'
    const receive = (event?: MessageEvent) => {
      const target = document.querySelector<HTMLIFrameElement>('iframe[title="待办看板"]')?.contentWindow
      if (!target || !projects) return
      if (event && (event.origin !== origin || event.source !== target)) return
      if(event?.data?.type==='liubai-suite:finish-step'){
        const {id,request,work}=event.data
        const reply=(error?:string)=>target.postMessage({type:'liubai-suite:step-result',request,error},origin)
        const source=projects.find(p=>p.id===id&&p.id.startsWith('flowline:'))
        const item=source?.work?.find(t=>t.flowId===work?.flowId&&t.stageId===work?.stageId&&t.taskId===work?.taskId&&t.text===work?.text&&t.stage===work?.stage&&t.due===work?.due&&t.start===work?.start)
        if(!source||source.cached||!item)return reply('进度已变化或正在同步，请核对后重试')
        const frame=document.querySelector<HTMLIFrameElement>('iframe[title="项目流程管理"]')
        try{
          const win=frame?.contentWindow as (Window & {finishProjectStep?:(projectId:string,work:FlowWork,code:string)=>void})|null
          if(!win?.finishProjectStep)return reply('流程正在加载，请稍后重试')
          win.finishProjectStep(source.id.slice('flowline:'.length),item,code)
          reply()
        }catch(e){reply(e instanceof Error?e.message:'请刷新后重试')}
        return
      }
      if (event?.data?.type === 'liubai-suite:create-project') {
        const { name, request } = event.data
        const reply = (result: object) => target.postMessage({type:'liubai-suite:created', request, ...result}, origin)
        if (projects.some(p => p.name === name)) return reply({error:'已有同名项目，请从列表选择'})
        const win = document.querySelector<HTMLIFrameElement>('iframe[title="项目流程管理"]')?.contentWindow as
          (Window & {createTodoDesignProject?: (name:string, code:string, labels:string[])=>string}) | null
        try {
          if (!win?.createTodoDesignProject) return reply({error:'流程页正在加载，请稍后重试或刷新页面'})
          const id = win.createTodoDesignProject(name, code, labels?.length ? labels : PROJECT_STAGES.map(s => s.name))
          reply({project:{id:'flowline:'+id, name, source:'流程 · 设计阶段', cached:false}})
        } catch (err) { reply({error:err instanceof Error ? err.message : '项目未创建，请重试'}) }
        return
      }
      if (event && event.data?.type !== 'liubai-suite:projects-ready') return
      target.postMessage({ type: 'liubai-suite:projects', projects, status: code ? status : '本机模式' }, origin)
    }
    window.addEventListener('message', receive)
    receive()
    return () => window.removeEventListener('message', receive)
  }, [projects, code, status, labels])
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

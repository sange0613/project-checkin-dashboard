import { useEffect, useMemo, useRef } from 'react'
import { displayLabel, scheduleProjects, type FlowState, type TodoProjectChoice } from '../domain/flowline'
import { DEFAULT_STAGE_LABELS, type AppState } from '../domain/types'
import type { TodoWorkspace } from '../sync/todoSync'
import { readTasks } from './TodayWork'
import './projectActions.css'

export function linkedWork(data:TodoWorkspace, id:string){
  return data.boards.flatMap(board=>{
    if(!id || board.id.startsWith('recycle:'))return []
    const links = new Map<string,string>()
    for(const entry of board.projectLinks??[]){
      try {
        const pair=JSON.parse(entry)
        if(Array.isArray(pair)&&pair.length===2&&pair.every(v=>typeof v==='string'))links.set(pair[0],pair[1])
      }catch{ /* Ignore invalid links without rewriting storage. */ }
    }
    const name=links.get(id)
    if(!name || [...links.values()].filter(n=>n===name).length!==1)return []
    const done=new Set(board.columns.filter(c=>c.completed??c.id==='done').map(c=>c.id))
    return [{board, tasks:board.tasks.filter(t=>!t.sample && t.project===name && !done.has(t.status))}]
  })
}

type Props={rowId:string;state:AppState;flow:FlowState;source?:TodoProjectChoice;revision:number
  close:()=>void;open:(target:string|{board:string;id:string}|{projectId:string;board?:string})=>void}

export function ProjectActions({rowId,state,flow,source,revision,close,open}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{dialog.current?.showModal()},[])
  const data=useMemo(readTasks,[revision])
  const row=scheduleProjects(state.stageProjects,state.preferences??{},flow).find(r=>r.id===rowId)
  const groups=data&&source ? linkedWork(data,source.id):[]
  const items=groups.flatMap(({board,tasks})=>tasks.map(task=>({board,task})))
    .sort((a,b)=>(a.task.due||'9999').localeCompare(b.task.due||'9999'))
  return <dialog ref={dialog} className="schedule-work-dialog" aria-label="项目联动" onCancel={close}>
    <header><strong>{row?.name??'排期已变更'}</strong><button type="button" aria-label="关闭项目联动" onClick={close}>×</button></header>
    {row&&<>
      <p>{displayLabel(row,state.stageLabels??DEFAULT_STAGE_LABELS)}{row.taskCompleted?' · 已完结':row.taskEnd?' · '+row.taskEnd+' 到期':''}</p>
      {row.flowline?.available&&<button onClick={()=>open(row.flowline!.url)}>打开流程 <small>{row.flowline.next}</small> ›</button>}
      <h3>未完成待办 · {items.length+(source?.work?.length??0)}</h3>
      {source?.work?.map(work=><button key={JSON.stringify([work.stageId,work.taskId])} onClick={()=>{
        const url=new URL(row.flowline!.url)
        const params=new URLSearchParams(url.hash.slice(1))
        if(work.taskId)params.set('task',work.taskId)
        else params.delete('task')
        url.hash=params.toString()
        open(url.href)
      }}>{work.text}<small>流程 {work.due}</small> ›</button>)}
      {!data||!source?<p>暂时无法读取关联，请检查同步状态。</p>:<>
        {items.map(({board,task})=><button key={JSON.stringify([board.id,task.id])} onClick={()=>open({board:board.id,id:task.id})}>
          {task.title}<small>{board.name} {task.due}</small> ›</button>)}
        {!source.completed&&<button onClick={()=>open({projectId:source.id,board:groups.length===1?groups[0].board.id:undefined})}>＋ 新建待办</button>}
      </>}
    </>}
  </dialog>
}

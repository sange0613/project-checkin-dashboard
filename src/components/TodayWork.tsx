import { useMemo, useState } from 'react'
import { scheduleProjects, stageWork, type FlowState } from '../domain/flowline'
import { stageDayDiff } from '../domain/projectStages'
import type { AppState } from '../domain/types'
import { TODO_SYNC_KEY, TODO_WORKSPACE_KEY, normalizeTodoSync, todoWorkspace, validateTodoWorkspace, type TodoWorkspace } from '../sync/todoSync'
import './todayWork.css'

export function readTasks() {
  try {
    const raw = localStorage.getItem(TODO_SYNC_KEY)
    if (raw) return todoWorkspace(normalizeTodoSync(JSON.parse(raw)))
    const workspace = localStorage.getItem(TODO_WORKSPACE_KEY)
    return workspace ? validateTodoWorkspace(JSON.parse(workspace)) : {boards:[],activeBoardId:''}
  } catch { return null }
}
export function todayTasks(data:TodoWorkspace, today:string) {
  return data.boards.filter(b=>!b.id.startsWith('recycle:')).flatMap(b=>{
    const done = new Set(b.columns.filter(c=>c.completed ?? c.id==='done').map(c=>c.id))
    return b.tasks.filter(t=>!t.sample && !done.has(t.status) && t.due && t.due<=today)
      .map(t=>({id:t.id,board:b.id,title:t.title,project:t.project||b.name,due:t.due}))
  }).sort((a,b)=>a.due.localeCompare(b.due))
}
type Props = {today:string; state:AppState; flow:FlowState; revision:number; locate:(id:string)=>void; openTask:(board:string,id:string)=>void}
export function TodayWork({today,state,flow,revision,locate,openTask}:Props) {
  const [kind,setKind]=useState('')
  const data=useMemo(readTasks,[revision])
  const tasks=useMemo(()=>data ? todayTasks(data,today) : [],[data,today])
  const projects=useMemo(()=>scheduleProjects(state.stageProjects,state.preferences??{},flow),[state.stageProjects,state.preferences,flow])
  const steps=projects.flatMap(p=>stageWork(p).map(step=>({...step,project:p.name,row:p.id})))
  const rows=useMemo(()=>projects
    .filter(p=>!p.taskCompleted && p.taskEnd && stageDayDiff(today,p.taskEnd)<=7)
    .sort((a,b)=>a.taskEnd.localeCompare(b.taskEnd)),[projects,today])
  const matches=(name:string)=>!kind || name.startsWith('【'+kind+'】')
  const visible=tasks.filter(t=>matches(t.project))
  const due=rows.filter(p=>matches(p.name))
  function when(date:string){
    const days=stageDayDiff(today,date)
    return <time dateTime={date} data-late={days<0}>{days<0?'逾期 '+(-days)+' 天':days===0?'今天':'剩 '+days+' 天'}</time>
  }
  return <details className="today-work">
    <summary>今日工作 <span>待办 {data?tasks.length+steps.length:'—'}　项目 {rows.length}</span></summary>
    <nav aria-label="工作分类">{['','家装','工装'].map(k=><button key={k} aria-pressed={kind===k} onClick={()=>setKind(k)}>{k||'全部'}</button>)}</nav>
    {steps.length>0&&<><h3>当前阶段 · {steps.filter(t=>matches(t.project)).length}</h3>
      {steps.filter(t=>matches(t.project)).map(t=><button className="work-line" key={JSON.stringify([t.row,t.stageId,t.taskId])} onClick={()=>locate(t.row)}>
        <span>{t.text}<small>{t.project}</small></span>{t.due?when(t.due):'待排期'}
      </button>)}</>}
    <h3>今日及逾期待办 · {visible.length}</h3>
    {!data && <p>暂时无法读取待办，请打开待办看板检查。</p>}
    {visible.map(t=><button className="work-line" key={JSON.stringify([t.board,t.id])} onClick={()=>openTask(t.board,t.id)}><span>{t.title}<small>{t.project}</small></span>{when(t.due)}</button>)}
    <h3>逾期及 7 天内到期项目 · {due.length}</h3>
    {flow.loading && <p>正在加载排期…</p>}
    {due.map(p=><button key={p.id} className="work-line" onClick={()=>locate(p.id)}><span>{p.name}<small>{p.flowline?.label||state.stageLabels?.[p.stageIndex]}</small></span>{when(p.taskEnd)}</button>)}
  </details>
}

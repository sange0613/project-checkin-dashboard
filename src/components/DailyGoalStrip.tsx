import { Check } from 'lucide-react'
import type { Project } from '../domain/types'
import './habitBoard.css'
type Goal = { name: string; projects: Project[]; startDate?: string; endDate?: string; target?: number }
export function DailyGoalStrip({ goals, checkins, today, onToggle, onEdit }: { goals: Goal[]; checkins: Record<string,string[]>; today: string; onToggle: (id:string,date:string)=>void; onEdit:()=>void }) {
  const progress=(goal:Goal|undefined)=>{if(!goal)return {count:0,total:0};const dates=new Set<string>(),start=goal.startDate||'0000-01-01',end=goal.endDate||today;goal.projects.forEach(p=>(checkins[p.id]||[]).forEach(date=>{if(date>=start&&date<=end)dates.add(p.id+':'+date)}));return {count:dates.size,total:Math.max(1,Number(goal.target)||goal.projects.length)}}
  return <div className="daily-goal-strip" aria-label="每日目标">{Array.from({length:3},(_,index)=>{const goal=goals[index],p=progress(goal),fallback='目标 '+(index+1)
    return <details className="daily-goal-popover" key={index}><summary aria-label={goal?.name||fallback}><span className="daily-goal-circle" data-done={p.count>=p.total}>{p.count}/{p.total}</span><b>{goal?.name||fallback}</b></summary>
      <div className="daily-goal-popover-body">{goal?.projects.length?<>{goal.projects.map(item=><button key={item.id} type="button" onClick={()=>onToggle(item.id,today)}>{checkins[item.id]?.includes(today)&&<Check size={13}/>} {item.name}</button>)}<small>{goal.startDate||'不限开始'} — {goal.endDate||'截至今天'}</small></>:<small>还没有添加项目</small>}</div>
    </details>})}<button type="button" className="daily-goal-edit" onClick={onEdit}>编辑</button></div>
}

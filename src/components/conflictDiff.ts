import type { AppState, SyncState } from '../domain/types'
import type { SyncConflict } from '../storage/syncConflicts'

const names:Record<string,string> = {
  daily:'每日卡路里', wuwu:'物品日均成本', todo:'待办看板', thoughts:'思路与目标',
  flowline:'项目流程管理', vocabulary:'英语词汇学习', github:'GitHub', checklist:'清单打卡',
  title:'看板标题', theme:'主题', stageBoardTitle:'设计阶段标题', stageLabels:'阶段名称',
  progressCurrent:'当前进度', progressTotal:'进度总数', shortcutConfig:'网址与入口',
  launchBoard:'常用入口方块', hiddenTools:'右上角显示与隐藏', shortcutOrder:'入口排序',
  randomAvoidDays:'随机避免重复天数', name:'名称', order:'排列位置', archived:'已隐藏',
  client:'客户', location:'地点', stageIndex:'项目阶段', taskCompleted:'任务完结',
  taskStart:'任务开始', taskEnd:'任务结束', designStart:'设计开始', designEnd:'设计结束',
  note:'备注', dateKey:'日期', projectId:'打卡项目', categoryId:'分类', createdAt:'创建时间',
  modifiedAt:'修改时间',itemId:'随机选项', light:'白天',dark:'夜晚',system:'跟随系统'
}
type Fields=Record<string,string>
const list=(v:unknown):string[]=>Array.isArray(v)?v.filter(x=>typeof x==='string'):[]
function decode(raw:string){
  try { const o=JSON.parse(raw);return o && typeof o==='object'?o:null } catch {return null}
}
export function compareConflict(c:SyncConflict, sync:SyncState, state:AppState){
  const key=c.key.replace(/^preference:/,'')
  const current=c.group==='settings'?sync.settings[c.key]:sync[c.group].find(e=>e.id===c.key)
  const versions=[current,c.local,c.remote] as (Record<string,unknown>|null|undefined)[]
  const labels=new Map(state.projects.map(p=>[p.id,p.name]))
  for(const raw of [...list(state.shortcutConfig),...versions.flatMap(v=>list(v?.value))]){
    const link=decode(raw)
    if(typeof link?.href==='string'&&typeof link.label==='string')labels.set(link.href,link.label)
  }
  const label=(id:string)=>labels.get(id)||names[id]||id
  const group={projects:'打卡项目',stageProjects:'设计项目',checkins:'打卡记录',randomItems:'随机选项',randomResults:'随机结果',settings:'设置'}
  const entry=versions.find(Boolean)
  const title=c.group==='settings'?key.replace(/^(stageLabel|notDoingItem):(\d+)$/,(_,type,index)=>
    (type==='stageLabel'?'阶段名称':'不为清单')+' · 第 '+(Number(index)+1)+' 项').replace(/^pin:(.*)$/,(_,id)=>'置顶 · '+label(id))
    :group[c.group]+' · '+String(entry?.name??(entry?.projectId?label(String(entry.projectId)):entry?.dateKey??c.key))
  function fields(v:typeof versions[number]):Fields{
    const out:Fields={}
    if(!v)return {'状态':c.group==='settings'?'未设置':'已删除'}
    const value=v.value
    const order=(ids:string[])=>ids.forEach((id,i)=>{out['第 '+(i+1)+' 位']=label(id)})
    if(c.group!=='settings'){
      out['状态']=c.group==='checkins'?'已打卡':'保留'
      for(const [k,x] of Object.entries(v)){
        if(['id','updatedAt','updatedBy'].includes(k))continue
        out[names[k]||k]=typeof x==='boolean'?(x?'是':'否'):k==='order'?'第 '+(Number(x)+1)+' 位':
          k==='stageIndex'?(state.stageLabels[Number(x)]||String(Number(x)+1)):k==='projectId'?label(String(x)):String(x??'')
      }
    }else if(key==='launchBoard'&&typeof value==='string'&&decode(value)){
      const config=decode(value)
      out['方块数量']=String(config.count??4)
      order(list(config.favorites))
      out['隐藏方块']=list(config.hidden).map(label).join('、')||'无'
      if(Array.isArray(config.custom))config.custom.forEach((card:{name:string;href:string;icon:string},i:number)=>{
        out['自定义 '+(i+1)]=[card?.icon,card?.name,card?.href].join(' · ')
      })
    }else if(key==='hiddenTools'){
      for(const id of new Set(versions.flatMap(x=>list(x?.value))))out[label(id)]=list(value).includes(id)?'隐藏':'显示'
    }else if(key==='shortcutConfig'){
      list(value).forEach((raw,i)=>{
        const link=decode(raw)
        out['第 '+(i+1)+' 个网址']=link?[link.short,link.label,link.hidden?'隐藏':(link.pinned??i<4)?'右上角':'更多工具',link.href].join(' · '):raw
      })
    }else if(key==='shortcutOrder')order(list(value))
    else if(Array.isArray(value))value.forEach((x,i)=>{out['第 '+(i+1)+' 项']=String(x)})
    else out['内容']=typeof value==='boolean'?(value?'开启':'关闭'):key==='theme'?label(String(value)):String(value??'')
    return out
  }
  const all=versions.map(fields)
  const rows=[...new Set(all.flatMap(x=>Object.keys(x)))].map(field=>({
    field,values:all.map(x=>x[field]??'—')
  })).filter(row=>new Set(row.values).size>1)
  return {title:c.group==='settings'?label(title):title,rows}
}

import {latestTodoTimestamp, mergeTodoSync, normalizeTodoSync, TODO_SYNC_KEY, todoWorkspace, type TodoSync, type TodoWorkspace} from './todoSync'
import {accessLocalArchive} from '../storage/localArchive'

type Field=TodoSync['fields'][string]
type Change={before:Field['value']|undefined; updatedAt:number;updatedBy:string}
const matches=(entry:Change,edit?:Field)=>entry.updatedAt===edit?.updatedAt&&entry.updatedBy===edit?.updatedBy
type Journal=Record<string,Change>
export type TodoConflict={id:string;at:number;key:string;label:string;local:Field['value'];remote:Field['value']}
const KEY='liubai-edit-bases-v1'
const CONFLICTS='liubai-review-v1'
const historyKey='liubai-before-sync-v1'
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
const journal=():Journal=>JSON.parse(localStorage.getItem(KEY)||'{}')
export function noteTodoChanges(before:TodoSync,after:TodoSync,visible?:TodoWorkspace){
  const pending=journal()
  const seen=visible?normalizeTodoSync(visible).fields:before.fields
  for(const [key,edit] of Object.entries(after.fields)){
    const old=before.fields[key]
    if(same(edit,old))continue
    const last=pending[key]
    pending[key]={before:last&&matches(last,old)?last.before:(seen[key]??old)?.value,updatedAt:edit.updatedAt,updatedBy:edit.updatedBy}
  }
  localStorage.setItem(KEY,JSON.stringify(pending))
}
export function acknowledgeTodos(sent:TodoSync){
  const pending=journal()
  for(const [id,change] of Object.entries(pending)){
    const field=sent.fields[id]
    if(matches(change,field)||field&&field.updatedAt>change.updatedAt)delete pending[id]
  }
  if(Object.keys(pending).length)localStorage.setItem(KEY,JSON.stringify(pending))
  else localStorage.removeItem(KEY)
}
// The first save already reached the server, but the editor has moved on.
// Rebase the next delta on the submitted values, not on the stale screen.
export function advanceTodoBase(sent:TodoSync,committed:TodoSync){
  const pending=journal()
  let changed=false
  for(const [id,change] of Object.entries(pending)){
    const field=sent.fields[id]
    if(!field||field.updatedAt>=change.updatedAt||!same(field.value,committed.fields[id]?.value))continue
    change.before=field.value
    changed=true
  }
  if(changed)localStorage.setItem(KEY,JSON.stringify(pending))
}
export function todoPending(){return !!localStorage.getItem(KEY)}
const labels:Record<string,string>={title:'事项',notes:'备注',project:'项目',status:'状态',due:'截止日期',name:'名称',projectLinks:'项目关联',label:'分组',tags:'标签'}
function linkMap(values:string[]){
  const map=new Map<string,string>()
  for(const raw of values){
    const pair=JSON.parse(raw)
    if(!Array.isArray(pair)||pair.length!==2||pair.some(v=>typeof v!=='string'))throw Error('项目关联格式无效')
    map.set(pair[0],pair[1])
  }
  return map
}
function combineLinks(base:string[],mine:string[],other:string[]){
  const original=linkMap(base), local=linkMap(mine), cloud=linkMap(other)
  const combined=new Map(cloud), alternate=new Map(cloud)
  for(const id of new Set([...original.keys(),...local.keys()])){
    const name=local.get(id)
    if(original.get(id)===name)continue
    for(const m of [alternate,combined]){
      if(m===combined && original.get(id)!==cloud.get(id))continue
      if(name===undefined)m.delete(id)
      else m.set(id,name)
    }
  }
  const encode=(m:Map<string,string>)=>[...m].map(pair=>JSON.stringify(pair))
  if(new Set(combined.values()).size!==combined.size)return {value:other,option:mine}
  return {value:encode(combined),option:encode(alternate)}
}
export function guardedTodos(remoteValue:unknown,local:TodoSync,pending=journal()){
  const remote=normalizeTodoSync(remoteValue), result=mergeTodoSync(remote,local)
  const issues:TodoConflict[]=[]
  const version=Math.max(Date.now(),latestTodoTimestamp(local)+1,latestTodoTimestamp(remote)+1)
  for(const [key,edit] of Object.entries(local.fields)){
    const other=remote.fields[key]
    if(!other||same(other.value,edit.value))continue
    const [kind,board,id,field]=JSON.parse(key)
    const change=pending[key]
    const touched=change&&matches(change,edit)
    const base=touched?change.before:undefined
    let value=other.value, option=edit.value
    const unconfirmed=!touched && other.updatedAt>0 && same(result.fields[key].value,edit.value) &&
      (field==='projectLinks'||field==='projectOptions'||field==='tags'||field==='tagOptions'||field in labels)
    if(!touched&&!unconfirmed){
      // Legacy records lack a base. Never turn a stale live row into a restore.
      if(field==='exists'&&other.value===false)value=false
      else continue
    }else if(field==='exists'&&other.value===false&&base!==false)value=false
    else if(same(base,other.value))value=edit.value
    else if(same(base,edit.value))value=other.value
    else if(field==='exists')value=false
    else if(!unconfirmed&&['projectOptions','tagOptions','tags'].includes(field)&&Array.isArray(edit.value)&&Array.isArray(other.value)){
      const prior=new Set(Array.isArray(base)?base:[])
      const left=new Set(edit.value), right=new Set(other.value)
      value=[...new Set([...right,...left])].filter(v=>!prior.has(v)||(left.has(v)&&right.has(v)))
    }else{
      if(!unconfirmed&&field==='projectLinks'&&Array.isArray(edit.value)&&Array.isArray(other.value)){
        const links=combineLinks(Array.isArray(base)?base:[],edit.value,other.value)
        value=links.value
        option=links.option
      }
      if(field!=='order'&&!same(option,value)){
        const name=local.fields[JSON.stringify([kind,board,id,kind==='task'?'title':'name'])]?.value||'待办'
        issues.push({id:JSON.stringify([key,edit.updatedAt,edit.updatedBy,other.updatedAt,other.updatedBy]),at:Date.now(),key,
          label:String(name)+' · '+(labels[field]||field),local:option,remote:value})
      }
    }
    if(!same(result.fields[key].value,value))result.fields[key]={...edit,value,updatedAt:version}
  }
  return {result,issues}
}
const valid=(v:unknown):v is TodoConflict=>typeof (v as TodoConflict)?.key==='string'
export const readTodoIssues=()=>accessLocalArchive(CONFLICTS,1000,valid)
type Snapshot={at:number;id:string;workspace:TodoWorkspace}
const snapshot=(v:unknown):v is Snapshot=>Array.isArray((v as Snapshot)?.workspace?.boards)
export const todoHistory=()=>accessLocalArchive(historyKey,8,snapshot)
export async function archiveTodos(local:TodoSync){
  if(!Object.keys(local.fields).length)return
  const workspace=todoWorkspace(local)
  await accessLocalArchive(historyKey,8,snapshot,entries=>same(entries[0]?.workspace,workspace)?entries:[{id:crypto.randomUUID(),at:Date.now(),workspace},...entries])
  window.dispatchEvent(new Event('recovery-updated'))
}
export async function protectTodos(remote:unknown,local:TodoSync){
  const {result,issues}=guardedTodos(remote,local)
  if(issues.length){
    await accessLocalArchive(CONFLICTS,1000,valid,entries=>{
      const next=[...issues.filter(item=>!entries.some(old=>old.id===item.id)),...entries]
      if(next.length>1000)throw Error('请先处理待办冲突')
      return next
    })
    window.dispatchEvent(new Event('recovery-updated'))
  }
  if(!same(local.fields,result.fields)||Object.keys(journal()).length)await archiveTodos(local)
  return result
}
export async function resolveTodoIssue(issue:TodoConflict,useLocal:boolean){
  if(useLocal){
    const oldValue=localStorage.getItem(TODO_SYNC_KEY)
    const current=normalizeTodoSync(JSON.parse(oldValue||'null'))
    const [kind,board,id,name]=JSON.parse(issue.key)
    if(name==='projectLinks'&&Array.isArray(issue.local)){
      const links=linkMap(issue.local)
      if(new Set(links.values()).size!==links.size)throw Error('有同名项目，请在项目管理中核对')
    }
    if(!same(current.fields[issue.key]?.value,issue.remote)||current.fields[JSON.stringify([kind,board,id,'exists'])]?.value===false)
      throw Error('待办已改变或移除，请核对最新内容')
    const next=structuredClone(current)
    next.fields[issue.key]={value:issue.local,updatedAt:Math.max(Date.now(),latestTodoTimestamp(current)+1),updatedBy:'review'}
    noteTodoChanges(current,next)
    const newValue=JSON.stringify(next)
    localStorage.setItem(TODO_SYNC_KEY,newValue)
    window.dispatchEvent(new StorageEvent('storage',{key:TODO_SYNC_KEY,oldValue,newValue}))
    window.dispatchEvent(new Event('suite-tools-restored'))
  }
  await accessLocalArchive(CONFLICTS,1000,valid,entries=>entries.filter(item=>item.id!==issue.id))
  window.dispatchEvent(new Event('recovery-updated'))
}

import {beforeEach,expect,it,vi} from 'vitest'
import {createInitialState} from '../domain/types'
import {applySyncStateToAppState,createSyncStateFromAppState,mergeSyncStates,rebaseLocalSyncChanges,reconcileAppStateWithSyncState} from '../domain/cloudSync'
import {findConflicts,resolveConflict} from '../storage/syncConflicts'
import {acknowledgeTodos,advanceTodoBase,guardedTodos,noteTodoChanges,protectTodos,readTodoIssues,resolveTodoIssue,todoHistory,todoPending} from './todoGuard'
import {normalizeTodoSync,reconcileTodoSync,todoWorkspace,TODO_SYNC_KEY,type TodoBoard,type TodoWorkspace} from './todoSync'
const row={id:'p',name:'住宅',stageIndex:0,createdAt:'2026-01-01',taskStart:'2026-01-01',taskEnd:'2026-01-10'}
const app={...createInitialState(),stageProjects:[row]}
const base=createSyncStateFromAppState(app)
const stamp=(updatedAt:number,updatedBy:string)=>({updatedAt,updatedBy})
const edit=(patch:Partial<typeof row>|null,at:number)=>reconcileAppStateWithSyncState(base,{...app,stageProjects:patch?[{...row,...patch}]:[]},stamp(at,String(at)))
const desktop=edit({taskEnd:'2026-01-19'},30)
const push=(local:typeof base,cloud=desktop)=>mergeSyncStates(cloud,rebaseLocalSyncChanges(base,local,cloud,'pad'))
beforeEach(()=>localStorage.clear())
it('three devices can change different project fields and a stale reader does not revert them',()=>{
 const phone=push(edit({name:'新名称'},10))
 const pad=push(edit({taskStart:'2026-01-02'},20),phone)
 expect(push(base,pad).stageProjects[0]).toMatchObject({name:'新名称',taskStart:'2026-01-02',taskEnd:'2026-01-19'})
 expect(findConflicts(base,edit({taskStart:'2026-01-02'},20),phone)).toHaveLength(0)
})
it('keeps both choices for a conflicting date; resolving changes just that field',()=>{
 const pad=edit({taskEnd:'2026-01-11'},60),result=push(pad)
 expect(result.stageProjects[0].taskEnd).toBe('2026-01-19')
 const [issue]=findConflicts(base,pad,desktop)
 expect(issue.fields).toEqual(['taskEnd'])
 const state=applySyncStateToAppState(app,result)
 state.stageProjects[0].name='后来又改名'
 expect(resolveConflict(state,issue,'local').stageProjects[0]).toMatchObject({taskEnd:'2026-01-11',name:'后来又改名'})
 state.stageProjects[0].taskEnd='2026-02-01'
 expect(()=>resolveConflict(state,issue,'local')).toThrow()
})
it('does not create a backwards range or resurrect a removed project',()=>{
 const earlier=edit({taskEnd:'2026-01-04'},31)
 const pad=edit({taskStart:'2026-01-09'},50)
 expect(push(pad,earlier).stageProjects[0]).toMatchObject({taskStart:'2026-01-01',taskEnd:'2026-01-04'})
 expect(findConflicts(base,pad,earlier)).toHaveLength(1)
 expect(push(pad,edit(null,31)).stageProjects).toEqual([])
 expect(findConflicts(base,pad,edit(null,31))[0].local?.taskStart).toBe('2026-01-09')
})
const workspace:TodoWorkspace={activeBoardId:'b',boards:[{id:'b',name:'工作',columns:[{id:'open',label:'待办'}],tasks:[{id:'t',title:'量尺',notes:'',due:'',status:'open'}]}]}
const initial=normalizeTodoSync(workspace)
const todo=(by:string,at:number,fn:(board:TodoBoard)=>void)=>{
 const next=structuredClone(workspace)
 fn(next.boards[0])
 return normalizeTodoSync(reconcileTodoSync(initial,workspace,next,stamp(at,by)))
}
const board=(sync:typeof initial)=>todoWorkspace(sync).boards[0]
it('adds all three links after offline edits in every reconnection order',()=>{
 const devices=['电脑','手机','平板'].map((name,i)=>todo(name,10+i,b=>{
   b.projectLinks=[JSON.stringify(['flowline:'+i,name])]
   b.projectOptions=[name]
   if(i===0)b.tasks[0].title='量房'
   if(i===1)b.tasks[0].notes='手机备注'
   if(i===2)b.tasks[0].due='2026-12-30'
 }))
 for(const order of ['012','021','102','120','201','210']){
   let remote=initial
   for(const n of order){
     const device=devices[Number(n)]
     noteTodoChanges(initial,device)
     remote=guardedTodos(remote,device).result
     acknowledgeTodos(device)
   }
   expect(board(remote).projectLinks).toHaveLength(3)
   expect(board(remote).projectOptions).toHaveLength(3)
   expect(board(remote).tasks[0]).toMatchObject({title:'量房',notes:'手机备注',due:'2026-12-30'})
 }
})
it('protects a conflicting note even when the offline clock is ahead, with a restorable local copy',async()=>{
 const local=todo('pad',1000,b=>b.tasks[0].notes='离线')
 const remote=todo('mac',50,b=>b.tasks[0].notes='最新')
 noteTodoChanges(initial,local)
 const result=await protectTodos(remote,local)
 expect(board(result).tasks[0].notes).toBe('最新')
 expect((await todoHistory())[0].workspace.boards[0].tasks[0].notes).toBe('离线')
 localStorage.setItem(TODO_SYNC_KEY,JSON.stringify(result))
 acknowledgeTodos(local)
 const [issue]=await readTodoIssues()
 expect(issue.local).toBe('离线')
 await resolveTodoIssue(issue,true)
 expect(board(JSON.parse(localStorage.getItem(TODO_SYNC_KEY)!)).tasks[0].notes).toBe('离线')
 expect(await readTodoIssues()).toEqual([])
})
it('an old acknowledgement cannot clear a newer pending task and deletion is preserved',()=>{
 const first=todo('pad',50,b=>b.tasks[0].title='临时')
 const second=todo('pad',51,b=>b.tasks[0].title='最终')
 noteTodoChanges(initial,first)
 noteTodoChanges(first,second)
 acknowledgeTodos(first)
 expect(todoPending()).toBe(true)
 advanceTodoBase(first,first)
 expect(board(guardedTodos(first,second).result).tasks[0].title).toBe('最终')
 const deleted=todo('phone',20,b=>b.tasks=[])
 expect(board(guardedTodos(deleted,second).result).tasks).toEqual([])
})
it('detects changes made by another device while a dialog was open',()=>{
 const remote=todo('phone',10,b=>b.tasks[0].title='手机修改')
 const mine=todo('mac',30,b=>b.tasks[0].title='编辑中的内容')
 noteTodoChanges(remote,mine,workspace)
 const result=guardedTodos(remote,mine)
 expect(result.issues[0].remote).toBe('手机修改')
 expect(board(result.result).tasks[0].title).toBe('手机修改')
})
it('does not remove a link created by a peer while unlinking a different project',()=>{
 const old=JSON.stringify(['stage:one','原项目']),fresh=JSON.stringify(['stage:two','新增项目'])
 const before=todo('desktop',10,b=>b.projectLinks=[old])
 const after=todoWorkspace(before)
 after.boards[0].projectLinks=[]
 const local=reconcileTodoSync(before,todoWorkspace(before),after,stamp(100,'pad'))
 noteTodoChanges(before,local)
 const remote=todo('phone',20,b=>b.projectLinks=[old,fresh])
 expect(board(guardedTodos(remote,local).result).projectLinks).toEqual([fresh])
})
it('keeps the live state intact when saving the conflict copy fails',async()=>{
 const local=todo('offline',90,b=>b.tasks[0].notes='本机')
 const remote=todo('phone',50,b=>b.tasks[0].notes='另一设备')
 noteTodoChanges(initial,local)
 const full=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('quota')})
 try{
   await expect(protectTodos(remote,local)).rejects.toThrow('quota')
   expect(board(local).tasks[0].notes).toBe('本机')
   expect(board(remote).tasks[0].notes).toBe('另一设备')
 }finally{full.mockRestore()}
})

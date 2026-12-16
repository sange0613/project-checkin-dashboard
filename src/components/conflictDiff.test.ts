import { compareConflict } from './conflictDiff'
import { createInitialState } from '../domain/types'
import { createSyncStateFromAppState } from '../domain/cloudSync'

test('compares the active slot with both older layouts by name',()=>{
 const config=(id:string)=>JSON.stringify({favorites:[id],count:4})
 const state={...createInitialState(),preferences:{launchBoard:config('todo')}}
 const result=compareConflict({id:'1',at:1,group:'settings',key:'preference:launchBoard',local:{value:config('flowline')},remote:{value:config('thoughts')}},createSyncStateFromAppState(state),state)
 expect(result.rows).toEqual([{field:'第 1 位',values:['待办看板','项目流程管理','思路与目标']}])
})
test('identifies hidden tools without listing unchanged ones',()=>{
 const state={...createInitialState(),preferences:{hiddenTools:['todo','wuwu']}}
 const result=compareConflict({id:'1',at:1,group:'settings',key:'preference:hiddenTools',local:{value:['wuwu']},remote:{value:['todo','wuwu']}},createSyncStateFromAppState(state),state)
 expect(result.rows).toEqual([{field:'待办看板',values:['隐藏','显示','隐藏']}])
})

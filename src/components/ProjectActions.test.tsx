import { expect, it } from 'vitest'
import { linkedWork } from './ProjectActions'
import type { TodoWorkspace } from '../sync/todoSync'

it('only reads explicitly linked unfinished work and leaves the workspace unchanged',()=>{
  const task={id:'x',title:'量尺',project:'旧名称',status:'new',notes:'',due:''}
  const board={id:'active',name:'工作',columns:[{id:'end',label:'归档',completed:true}],
    projectLinks:[JSON.stringify(['flowline:p','旧名称'])],
    tasks:[task,{...task,id:'y',status:'end'},{...task,id:'z',sample:true}]}
  const data:TodoWorkspace={activeBoardId:'active',boards:[
    board,{...board,id:'recycle:x'},{...board,id:'same-name',projectLinks:[]},
    {...board,id:'corrupt',projectLinks:['invalid']},
    {...board,id:'ambiguous',projectLinks:[...board.projectLinks,JSON.stringify(['stage:other','旧名称'])]}
  ]}
  const before=JSON.stringify(data)
  expect(linkedWork(data,'flowline:p')).toEqual([{board,tasks:[task]}])
  expect(linkedWork(data,'stage:p')).toEqual([])
  expect(JSON.stringify(data)).toBe(before)
})

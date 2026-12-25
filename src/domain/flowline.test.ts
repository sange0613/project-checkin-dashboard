import {describe,it,expect} from 'vitest'
import {scheduleProjects,projectDisplay,listProgress,readBinding,linkKey,flowlineUrl,todoProjectChoices} from './flowline'
import type {FlowState,FlowBinding,FlowStage} from './flowline'
import type {StageProject} from './types'
const stage=(id:string,title:string,tasks:boolean[],extra:Partial<FlowStage>={}):FlowStage=>({id,title,status:'pending',planStart:'',planEnd:'',actualStartedAt:'',actualCompletedAt:'',tasks:tasks.map((done,i)=>({id:id+i,text:title+'事项'+i,done})),...extra})
const binding:FlowBinding={projectId:'source',flowId:'design',mode:'follow'}
const project:StageProject={id:'schedule',name:'排期项目',stageIndex:2,createdAt:'2026-11-01',designStart:'2026-11-01',designEnd:'2026-12-30',taskStart:'2026-11-02',taskEnd:'2026-11-03',note:'保留备注'}
const state=(stages:FlowStage[]):FlowState=>({ready:true,status:'已同步',at:1,cached:false,data:{projects:[{id:'source',name:'流程项目',flows:[{id:'other',name:'主材',stages:[stage('material','无关',[false])]},{id:'design',name:'设计',stages}]}]}})
describe('流程与排期联动',()=>{
 it('projects only unfinished work from the current step, with no task or schedule copies',()=>{
   const data=state([stage('a','设计',[true,false]),stage('b','交付',[])])
   const source=data.data.projects[0]
   source.flows[1].isDesign=true
   const savedBefore=JSON.stringify(data)
   const read=()=>todoProjectChoices([],{},data)[0]
   expect(read().work).toEqual([expect.objectContaining({stageId:'a',taskId:'a1',flowId:'design'})])
   expect(JSON.stringify(data)).toBe(savedBefore)
   source.flows[1].stages[0].tasks[1].done=true
   expect(read().work).toEqual([expect.objectContaining({stageId:'b',taskId:'',text:'交付'})])
   source.flows[1].stages[1].status='done'
   expect(read()).toMatchObject({completed:true,work:[]})
   source.archived=true
   expect(todoProjectChoices([],{},data)).toHaveLength(0)
 })
 it('keeps same-name manual records separate and follows a linked project only once',()=>{
   const data=state([stage('a','设计',[false])])
   data.data.projects[0].flows[1].isDesign=true
   const manual={...project,id:'other',name:data.data.projects[0].name}
   const items=todoProjectChoices([project,manual],{[linkKey(project.id)]:JSON.stringify(binding)},data)
   expect(items.filter(p=>p.work?.length).map(p=>p.rowId)).toEqual([project.id])
   expect(items.find(p=>p.rowId==='other')?.work).toEqual([])
 })
 it('lists a shared project once alongside manual design projects',()=>{
   const data=state([])
   data.data.projects.push({id:'hidden',name:'归档',archived:true,flows:[]})
   const items=todoProjectChoices([project,{...project,id:'manual'}],{[linkKey(project.id)]:JSON.stringify(binding)},data)
   expect(items.map(p=>[p.id,p.name])).toEqual([['flowline:source','流程项目'],['stage:manual','排期项目']])
 })
 it('only projects the selected list and keeps overall dates and notes',()=>{const view=projectDisplay(project,binding,state([stage('a','方案',[true,true]),stage('b','施工图',[true,false],{planStart:'2026-11-15',planEnd:'2026-11-20'})]));expect(view.flowline).toMatchObject({label:'施工图',next:'施工图事项1',percent:75,nodePercent:50,completed:3,total:4});expect(view.designEnd).toBe(project.designEnd);expect(view.note).toBe(project.note);expect(view.taskStart).toBe('2026-11-15');expect(view.flowline?.url).toContain('stage=b&task=b1')})
 it('does not reuse the previous manual dates when a new phase is unplanned',()=>{const view=projectDisplay(project,binding,state([stage('a','新阶段',[false])]));expect(view.taskStart).toBe('');expect(view.taskEnd).toBe('');expect(view.flowline?.scheduled).toBe(false);expect(project.taskStart).toBe('2026-11-02')})
 it('handles explicit active phases and all completed phases',()=>{const stages=[stage('a','前期',[false]),stage('b','进行中',[false],{status:'active'})];expect(listProgress({id:'design',name:'设计',stages}).current?.id).toBe('b');const view=projectDisplay(project,binding,state([stage('a','完成',[true])]));expect(view.flowline).toMatchObject({label:'已完成',percent:100,allDone:true});expect(view.taskCompleted).toBe(true)})
 it('retains a missing binding without showing stale manual progress',()=>{const view=projectDisplay(project,binding,state([]));expect(view.flowline?.label).toBe('尚未添加节点');const missing=projectDisplay(project,{...binding,flowId:'removed'},state([]));expect(missing.flowline?.percent).toBeNull();expect(missing.taskStart).toBe('');expect(missing.designStart).toBe(project.designStart)})
 it('uses stable IDs after rename and restores manual mode',()=>{const s=state([stage('a','改名后',[false])]);s.data.projects[0].name='新项目名';expect(projectDisplay(project,binding,s).flowline?.label).toBe('改名后');const manual=projectDisplay(project,{...binding,mode:'manual'},s);expect(manual.flowline).toBeUndefined();expect(manual.taskStart).toBe(project.taskStart)})
 it('round-trips bindings as syncable preferences without putting code in links',()=>{const preferences={[linkKey(project.id)]:JSON.stringify(binding)};expect(readBinding(JSON.parse(JSON.stringify(preferences))[linkKey(project.id)])).toEqual(binding);expect(readBinding('broken')).toBeNull();expect(flowlineUrl(binding)).toBe('https://sange0613.github.io/flowline-dashboard/?dashboard=1#project=source&flow=design')})
})

it('automatically schedules only design projects with separate project and node dates',()=>{
 const workspace=state([stage('a','方案',[false],{planStart:'2026-11-10',planEnd:'2026-11-15'})])
 const source=workspace.data.projects[0]
 Object.assign(source,{projectStart:'2026-11-01',projectEnd:'2026-12-01'})
 source.flows[1].isDesign=true
 const auto=scheduleProjects([],{},workspace)
 expect(auto).toHaveLength(1)
 expect(auto[0]).toMatchObject({automatic:true,designStart:'2026-11-01',designEnd:'2026-12-01',taskStart:'2026-11-10',taskEnd:'2026-11-15'})
 expect(scheduleProjects([project],{[linkKey(project.id)]:JSON.stringify(binding)},workspace)).toHaveLength(1)
 source.flows.pop()
 expect(scheduleProjects([],{},workspace)).toHaveLength(0)
})

it('follows renovation only after service completion and returns to design after undo',()=>{
 const service=stage('service','服务完结',[],{status:'done'})
 const workspace=state([service])
 const source=workspace.data.projects[0]
 source.flows[1].isDesign=true
 const view=()=>scheduleProjects([],{},workspace)[0]
 expect(view().flowline?.allDone).toBe(true)
 const preparation={id:'prep',name:'03装修准备事项',stages:[stage('old','已办',[true]),stage('next','水电交底',[true,false],{planStart:'2026-11-15',planEnd:'2026-11-18'})]}
 source.flows.push(preparation)
 expect(view().flowline).toMatchObject({label:'水电交底',next:'水电交底事项1',percent:67,allDone:false,stages:preparation.stages})
 expect(view().flowline?.url).toContain('flow=prep&stage=next')
 expect(view().taskStart).toBe('2026-11-15')
 const linked=scheduleProjects([project],{[linkKey(project.id)]:JSON.stringify(binding)},workspace)
 expect(linked).toHaveLength(1);expect(linked[0].flowline?.label).toBe('水电交底')
 service.status='pending';expect(view().flowline?.label).toBe('服务完结')
 service.title='交付';service.tasks=[{id:'last',text:'服务完结',done:true}]
 expect(view().flowline?.label).toBe('水电交底')
 preparation.stages[1].tasks[1].done=true;expect(view().taskCompleted).toBe(true)
})

it('hides archived flow projects from the schedule and shows them again on restoration',()=>{
 const source=state([stage('s','节点',[false])]);source.data.projects[0].flows[1].isDesign=true;
 expect(scheduleProjects([],{},source)).toHaveLength(1);
 source.data.projects[0].archived=true;
 expect(scheduleProjects([],{},source)).toHaveLength(0);
 source.data.projects[0].archived=false;
 expect(scheduleProjects([],{},source)).toHaveLength(1);
})

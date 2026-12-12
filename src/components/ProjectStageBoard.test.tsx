import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { createInitialState } from '../domain/types'
import { addStageDays, toStageDate } from '../domain/projectStages'
import { ProjectStageBoard } from './ProjectStageBoard'

function renderBoard() {
  const state = createInitialState()
  const today = toStageDate(new Date())
  const onCreate = vi.fn()
  const onUpdate = vi.fn()
  const onStageChange = vi.fn()
  render(
    <ProjectStageBoard
      title={state.stageBoardTitle}
      labels={state.stageLabels}
      projects={[{ id: 'stage-1', name: '住宅设计', stageIndex: 6, createdAt: `${today}T00:00:00.000Z`, taskStart: today, taskEnd: addStageDays(today, 7) }]}
      onTitleChange={vi.fn()}
      onLabelsChange={vi.fn()}
      onCreate={onCreate}
      onUpdate={onUpdate}
      onDelete={vi.fn()}
      onStageChange={onStageChange}
    />,
  )
  return { onCreate, onUpdate, onStageChange }
}

test('shows the summary and gantt while keeping project details collapsed by default', async () => {
  renderBoard()

  const summary = screen.getByRole('group', { name: '项目数据总览' })
  expect(within(summary).getByRole('button', { name: /全部项目.*1.*所有项目/ })).toBeVisible()
  expect(screen.getByRole('region', { name: '项目排期' })).toBeVisible()
  const toggle = screen.getByRole('button', { name: '展开项目明细' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('generic', { name: '阶段项目列表' })).not.toBeInTheDocument()
  await userEvent.click(toggle)
  const projectList = screen.getByRole('generic', { name: '阶段项目列表' })
  expect(within(projectList).getByText('住宅设计')).toBeVisible()
  expect(within(projectList).getAllByText('二次方案').find(element => element.tagName === 'SPAN')).toBeVisible()
  expect(within(projectList).getByText('65%')).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: '收起项目明细' }))
  expect(projectList).not.toBeVisible()
})

test('creates a detailed project from the side editor', async () => {
  const user = userEvent.setup()
  const { onCreate } = renderBoard()

  await user.click(screen.getByRole('button', { name: '新建项目' }))
  const editor = screen.getByRole('dialog', { name: '新建阶段项目' })
  await user.type(within(editor).getByRole('textbox', { name: '项目名称' }), '云栖住宅')
  await user.type(within(editor).getByRole('textbox', { name: '客户' }), '林先生')
  await user.click(within(editor).getByRole('button', { name: '保存' }))

  expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: '云栖住宅', client: '林先生', stageIndex: 0 }))
})

test('changes a project stage directly from the progress rail', async () => {
  const user = userEvent.setup()
  const { onStageChange } = renderBoard()

  await user.click(screen.getByRole('button', { name: '展开项目明细' }))
  await user.click(screen.getByRole('button', { name: '将 住宅设计 设为现场施工' }))
  expect(onStageChange).toHaveBeenCalledWith('stage-1', 13)
})

test('marks the current task complete from the project editor', async () => {
  const user = userEvent.setup()
  const { onUpdate } = renderBoard()

  await user.click(screen.getByRole('button', { name: '展开项目明细' }))
  await user.click(screen.getByRole('button', { name: '编辑阶段项目 住宅设计' }))
  const editor = screen.getByRole('dialog', { name: '编辑阶段项目' })
  await user.click(within(editor).getByRole('button', { name: '标记当前任务完结' }))
  await user.click(within(editor).getByRole('button', { name: '保存' }))

  expect(onUpdate).toHaveBeenCalledWith('stage-1', expect.objectContaining({ taskCompleted: true }))
})

test('adds and saves a custom stage name', async () => {
  const user = userEvent.setup()
  const state = createInitialState()
  const onLabelsChange = vi.fn()
  render(
    <ProjectStageBoard
      title={state.stageBoardTitle}
      labels={state.stageLabels}
      projects={[]}
      onTitleChange={vi.fn()}
      onLabelsChange={onLabelsChange}
      onCreate={vi.fn()}
      onUpdate={vi.fn()}
      onDelete={vi.fn()}
      onStageChange={vi.fn()}
    />,
  )

  await user.click(screen.getByRole('button', { name: '展开项目明细' }))
  await user.click(screen.getByRole('button', { name: '编辑阶段' }))
  const editor = screen.getByRole('dialog', { name: '编辑阶段名称' })
  await user.click(within(editor).getByRole('button', { name: '添加阶段名称' }))
  await user.clear(within(editor).getByRole('textbox', { name: '阶段 22' }))
  await user.type(within(editor).getByRole('textbox', { name: '阶段 22' }), '竣工摄影')
  await user.click(within(editor).getByRole('button', { name: '保存阶段名称' }))

  expect(onLabelsChange).toHaveBeenCalledWith([...state.stageLabels, '竣工摄影'])
})

test('hides completed projects by default and locates projects due within seven days', async () => {
  const user = userEvent.setup()
  const state = createInitialState()
  const today = toStageDate(new Date())
  render(
    <ProjectStageBoard
      title={state.stageBoardTitle}
      labels={state.stageLabels}
      projects={[
        { id: 'due', name: '即将到期', stageIndex: 4, createdAt: `${today}T00:00:00.000Z`, taskStart: today, taskEnd: addStageDays(today, 2) },
        { id: 'later', name: '稍后到期', stageIndex: 5, createdAt: `${today}T00:00:00.000Z`, taskStart: today, taskEnd: addStageDays(today, 20) },
        { id: 'stage-complete-task-open', name: '阶段完结但任务未完结', stageIndex: 14, createdAt: `${today}T00:00:00.000Z`, taskStart: today, taskEnd: addStageDays(today, 20) },
        { id: 'future', name: '尚未开始', stageIndex: 3, createdAt: `${today}T00:00:00.000Z`, taskStart: addStageDays(today, 10), taskEnd: addStageDays(today, 20) },
        { id: 'complete', name: '服务已完结', stageIndex: 14, createdAt: `${today}T00:00:00.000Z`, taskCompleted: true },
        { id: 'late', name: '延期项目', stageIndex: 1, createdAt: today, taskStart: addStageDays(today, -5), taskEnd: addStageDays(today, -2) },
      ]}
      onTitleChange={vi.fn()}
      onLabelsChange={vi.fn()}
      onCreate={vi.fn()}
      onUpdate={vi.fn()}
      onDelete={vi.fn()}
      onStageChange={vi.fn()}
    />,
  )

  const gantt = screen.getByRole('region', { name: '项目排期' })
  expect(gantt.querySelector('.stage-gantt-row')).toHaveTextContent('延期项目')
  expect(gantt).toHaveTextContent('逾期 2 天')
  expect(gantt).toHaveTextContent('剩 2 天')
  expect(gantt).not.toHaveTextContent('服务已完结')
  await user.selectOptions(screen.getByRole('combobox', { name: '筛选阶段项目' }), 'all')
  await user.type(screen.getByRole('textbox', { name: '搜索阶段项目' }), '搜索不到')
  await user.click(screen.getByRole('button', { name: /待推进.*任务期内未完结/ }))
  expect(screen.getByRole('combobox', { name: '筛选阶段项目' })).toHaveValue('active')
  expect(screen.getByRole('textbox', { name: '搜索阶段项目' })).toHaveValue('')
  const projectList = screen.getByRole('generic', { name: '阶段项目列表' })
  expect(projectList).toHaveFocus()
  expect(within(projectList).getByText('即将到期')).toBeVisible()
  expect(within(projectList).getByText('稍后到期')).toBeVisible()
  expect(within(projectList).getByText('阶段完结但任务未完结')).toBeVisible()
  expect(within(projectList).queryByText('尚未开始')).not.toBeInTheDocument()
  expect(within(projectList).queryByText('服务已完结')).not.toBeInTheDocument()

  const overview = screen.getByRole('group', { name: '项目数据总览' })
  const scrollToOverview = vi.fn()
  Object.defineProperty(overview, 'scrollIntoView', { value: scrollToOverview })
  await user.click(screen.getByRole('button', { name: '返回总览' }))
  expect(scrollToOverview).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }))
  expect(overview).toHaveFocus()
  expect(screen.getByRole('combobox', { name: '筛选阶段项目' })).toHaveValue('active')

  await user.click(screen.getByRole('button', { name: '收起项目明细' }))
  await user.click(screen.getByRole('button', { name: /7天内到期.*1.*点击定位/ }))
  expect(projectList).toHaveFocus()
  expect(within(projectList).getByText('即将到期')).toBeVisible()
  expect(within(projectList).queryByText('稍后到期')).not.toBeInTheDocument()
  expect(within(projectList).queryByText('阶段完结但任务未完结')).not.toBeInTheDocument()
})

test('automatically positions the gantt chart on today', async () => {
  const state = createInitialState()
  const today = toStageDate(new Date())
  const scrollTo = vi.fn()
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo })

  render(
    <ProjectStageBoard
      title={state.stageBoardTitle}
      labels={state.stageLabels}
      projects={[{
        id: 'long-project',
        name: '跨年度项目',
        stageIndex: 3,
        createdAt: `${addStageDays(today, -180)}T00:00:00.000Z`,
        taskStart: addStageDays(today, -1),
        taskEnd: addStageDays(today, 7),
        designStart: addStageDays(today, -180),
        designEnd: addStageDays(today, 30),
      }]}
      onTitleChange={vi.fn()}
      onLabelsChange={vi.fn()}
      onCreate={vi.fn()}
      onUpdate={vi.fn()}
      onDelete={vi.fn()}
      onStageChange={vi.fn()}
    />,
  )

  await waitFor(() => expect(scrollTo).toHaveBeenCalled())
  expect(scrollTo.mock.calls.at(-1)?.[0].left).toBeGreaterThan(0)
})

test('binds a new schedule to one selected flow and keeps its Gantt while following actual tasks', async()=>{
 const user=userEvent.setup(),initial=createInitialState(),onCreate=vi.fn(),onStageChange=vi.fn();
 const flowline={ready:true,status:'流程进度已同步',at:1,cached:false,data:{projects:[{id:'source',name:'流程演示',flows:[{id:'design',name:'设计清单',stages:[{id:'phase',title:'深化图纸',status:'pending',planStart:'2026-11-06',planEnd:'2026-11-20',actualStartedAt:'',actualCompletedAt:'',tasks:[{id:'task',text:'节点详图',done:false}]}]}]}]}};
 const props={title:initial.stageBoardTitle,labels:initial.stageLabels,onTitleChange:vi.fn(),onLabelsChange:vi.fn(),onCreate,onUpdate:vi.fn(),onDelete:vi.fn(),onStageChange,flowline,onLink:vi.fn()};
 const {rerender}=render(<ProjectStageBoard {...props} projects={[]}/>);
 await user.click(screen.getByRole('button',{name:'新建项目'}));await user.type(screen.getByRole('textbox',{name:'项目名称'}),'联动排期');await user.selectOptions(screen.getByLabelText('阶段进度来源'),'follow');await user.selectOptions(screen.getByLabelText('关联流程项目'),'source');await user.selectOptions(screen.getByLabelText('关联设计清单'),'design');await user.click(screen.getByRole('button',{name:'保存'}));expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({name:'联动排期'}),{projectId:'source',flowId:'design',mode:'follow'});
 rerender(<ProjectStageBoard {...props} projects={[{id:'p',name:'联动排期',stageIndex:0,createdAt:'2026-11-06',designStart:'2026-11-01',designEnd:'2026-12-30'}]} preferences={{'flowline-link:p':JSON.stringify({projectId:'source',flowId:'design',mode:'follow'})}}/>);
 await user.selectOptions(screen.getByLabelText('筛选阶段项目'), 'all');
 await user.click(screen.getByRole('button',{name:'展开项目明细'}));
 expect(screen.getByRole('region',{name:'项目排期'})).toBeVisible();expect(screen.getByText(/下一项：节点详图/)).toBeVisible();expect(screen.getByRole('button',{name:'深化图纸，当前阶段'})).toBeDisabled();expect(screen.getByRole('link',{name:'打开 联动排期 对应流程'})).toHaveAttribute('href',expect.stringContaining('project=source&flow=design&stage=phase&task=task'));expect(screen.queryByLabelText('阶段图例')).not.toBeInTheDocument();expect(onStageChange).not.toHaveBeenCalled();
 const expand=screen.getByRole('button',{name:/▸ 联动排期/});
 await user.click(expand);
 expect(screen.getByTitle('深化图纸 · 2026-11-06 — 2026-11-20')).toBeVisible();
 await user.click(expand);
 expect(screen.queryByTitle('深化图纸 · 2026-11-06 — 2026-11-20')).toBeNull();

});

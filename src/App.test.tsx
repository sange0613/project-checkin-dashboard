import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { createInitialState } from './domain/types'
import { exportFullBackup } from './storage/suiteBackup'
import { TOOL_STORAGE_KEYS } from './sync/toolStorage'

beforeEach(() => localStorage.clear())

const openSettings = () => userEvent.click(screen.getByRole('button', { name: '设置与同步' }))
async function addCheckinProject(name: string) {
  await openSettings()
  await userEvent.click(screen.getByText('管理分类', { selector: 'summary' }))
  await userEvent.click(screen.getByRole('button', { name: /新增打卡项目/ }))
  await userEvent.type(screen.getByRole('textbox', { name: '项目名称' }), name)
  await userEvent.click(screen.getByRole('button', { name: '创建' }))
  await userEvent.click(screen.getByRole('button', { name: '关闭设置' }))
}

test('opens the phone check-in board first and shares check-ins with the full dashboard', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('pointer: coarse'), addEventListener() {}, removeEventListener() {},
  }))
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const initial = createInitialState()
  initial.projects = [{ id: 'phone', name: '晨读', createdAt: '', archived: false }]
  localStorage.setItem('project-checkins', JSON.stringify({ version: 1, state: initial }))
  try {
    render(<App />)
    expect(screen.queryByRole('navigation', { name: '页面分区' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '今日打卡' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '更多操作' }))
    await openSettings()
    expect(screen.getByRole('dialog', { name: '设置与同步' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '关闭设置' }))
    expect(screen.queryByRole('group', { name: '本周日期' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /晨读 .* 打卡$/ }))
    await userEvent.click(screen.getByRole('button', { name: '记录' }))
    await userEvent.click(screen.getByRole('button', { name: '更多操作' }))
    await openSettings()
    await userEvent.click(screen.getByText('管理分类'))
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '晨读分类' }), 'work')
    await userEvent.click(screen.getByRole('button', { name: /新增打卡项目/ }))
    await userEvent.type(screen.getByRole('textbox', { name: '项目名称' }), '散步')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '项目分类' }), 'life')
    await userEvent.click(screen.getByRole('button', { name: '创建' }))
    await userEvent.click(screen.getByRole('button', { name: '关闭设置' }))
    await userEvent.click(screen.getByRole('button', { name: '总览' }))
    expect(screen.getByRole('heading', { name: '打卡统计' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '更多操作' }))
    await userEvent.click(screen.getByRole('button', { name: '完整版' }))
    expect(screen.getByRole('button', { name: '搜索项目' })).toBeVisible()
    expect(screen.queryByRole('button', { name: '设置与同步' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '更多工具' }))
    expect(screen.getByRole('button', { name: '时间记录' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: '时间记录' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^散步$/ })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '分类筛选：全部' }))
    expect(screen.queryByRole('button', { name: /^晨读$/ })).not.toBeInTheDocument()
    const viewSwitch = screen.getByRole('navigation', { name: '手机视图切换' })
    await userEvent.click(within(viewSwitch).getByRole('button', { name: '返回手机打卡' }))
    expect(screen.queryByRole('button', { name: /晨读 .* 取消打卡$/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '分类筛选：生活类' }))
    await userEvent.click(screen.getByRole('button', { name: '分类筛选：工作类' }))
    expect(screen.getByRole('button', { name: /晨读 .* 取消打卡$/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /散步 .* 打卡$/ })).toBeVisible()
  } finally {
    vi.unstubAllGlobals()
    scroll.mockRestore()
  }
}, 15_000)

test('restores one deleted project without reverting changes to other projects', async () => {
  const initial = createInitialState()
  initial.projects = [{ id: 'a', name: '误删项目', createdAt: '', archived: false }, { id: 'b', name: '保留项目', createdAt: '', archived: false }]
  initial.checkins = { a: ['2026-11-15'], b: [] }
  localStorage.setItem('project-checkins', JSON.stringify({ version: 1, state: initial }))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  try {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: '删除 误删项目' }))
    expect(screen.queryByRole('button', { name: '误删项目' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '保留项目' }))
    const input = screen.getByRole('textbox', { name: '保留项目名称' })
    await userEvent.clear(input)
    await userEvent.type(input, '保留新名称{Enter}')
    await openSettings()
    await userEvent.click(screen.getByText('更多设置', { selector: 'summary' }))
    await userEvent.click(screen.getByText(/回收站/, { selector: 'summary' }))
    await userEvent.click(screen.getByRole('button', { name: '恢复 误删项目' }))
    await userEvent.click(screen.getByRole('button', { name: '关闭设置' }))
    expect(screen.getByRole('button', { name: '误删项目' })).toBeVisible()
    expect(screen.getByRole('button', { name: '保留新名称' })).toBeVisible()
    expect(JSON.parse(localStorage.getItem('project-checkins')!).state.checkins.a).toEqual(['2026-11-15'])
  } finally { confirm.mockRestore() }
})

test('imports a unified backup while retaining the existing sync code', async () => {
  const restored = createInitialState()
  restored.title = '统一备份恢复'
  localStorage.setItem(TOOL_STORAGE_KEYS.time, JSON.stringify({ '2026-10-26': [] }))
  const content = exportFullBackup(restored)
  localStorage.clear()
  const { container } = render(<App />)
  // Set after mount so this test never starts an actual cloud connection.
  localStorage.setItem('project-suite-sync-code-v1', 'KEEPORIGINAL1234')
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const file = new File([content], 'unified.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: async () => content })
  try {
    await openSettings()
    await userEvent.click(screen.getByText('更多设置', { selector: 'summary' }))
    await userEvent.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file)
    expect(screen.getByRole('button', { name: '统一备份恢复' })).toBeVisible()
    expect(JSON.parse(localStorage.getItem(TOOL_STORAGE_KEYS.time)!).days).toEqual({ '2026-10-26': [] })
    expect(localStorage.getItem('project-suite-sync-code-v1')).toBe('KEEPORIGINAL1234')
    expect(screen.getByText('统一备份已导入，同步码保持不变')).toBeVisible()
  } finally { confirm.mockRestore() }
})

test('does not import subpages if the dashboard cannot be saved', async () => {
  const next = createInitialState()
  next.title = '不应覆盖'
  localStorage.setItem(TOOL_STORAGE_KEYS.time, JSON.stringify({ '2026-10-26': [] }))
  const content = exportFullBackup(next)
  localStorage.clear()
  const { container } = render(<App />)
  const original = Storage.prototype.setItem
  const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function(this: Storage, key, value) {
    if (key === 'project-checkins' && value.includes('不应覆盖')) throw new DOMException('full', 'QuotaExceededError')
    original.call(this, key, value)
  })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const file = new File([content], 'full.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: async () => content })
  try {
    await openSettings()
    await userEvent.click(screen.getByText('更多设置', { selector: 'summary' }))
    await userEvent.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file)
    expect(screen.queryByRole('button', { name: '不应覆盖' })).not.toBeInTheDocument()
    expect(localStorage.getItem(TOOL_STORAGE_KEYS.time)).toBeNull()
    expect(screen.getByText('无法保存导入数据，请先导出备份并检查浏览器存储空间。')).toBeVisible()
  } finally { storage.mockRestore(); confirm.mockRestore() }
})

test('moves projects by the visible order even when hidden rows lie between them', async () => {
  const state = createInitialState()
  state.projects = [
    { id: 'a', name: '甲', createdAt: '', archived: false },
    { id: 'b', name: '隐藏项', createdAt: '', archived: true },
    { id: 'c', name: '丙', createdAt: '', archived: false },
  ]
  localStorage.setItem('project-checkins', JSON.stringify({ version: 1, state }))
  render(<App />)
  await userEvent.click(screen.getByRole('button', { name: '上移 丙' }))
  expect(screen.getAllByTestId('project-name').map(item => item.textContent)).toEqual(['丙', '甲'])
  await userEvent.click(screen.getByRole('button', { name: '置顶 甲' }))
  expect(screen.getByRole('button', { name: '下移 甲' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '上移 丙' })).toBeDisabled()
})

test('keeps the page usable and exposes backup export when primary storage is full', async () => {
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
  try {
    render(<App />)
    expect(screen.getByRole('alert')).toHaveTextContent(/保存|存储空间/)
    expect(within(screen.getByRole('alert')).getByRole('button', { name: '导出备份' })).toBeVisible()
    await addCheckinProject('未保存项目')
    expect(screen.getByTestId('project-name')).toHaveTextContent('未保存项目')
  } finally { spy.mockRestore() }
})

test('clears the search filter on empty input or outside click', async () => {
  const initial = createInitialState()
  initial.projects = ['晨读', '散步'].map((name, index) => ({ id: String(index), name, createdAt: '', archived: false }))
  localStorage.setItem('project-checkins', JSON.stringify({ version: 1, state: initial }))
  render(<App />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: '搜索项目' }))
  const input = screen.getByRole('searchbox', { name: '搜索项目' })
  expect(input.closest('.project-search-anchor')).toContainElement(screen.getByRole('button', { name: '关闭搜索' }))
  await user.type(input, '晨读')
  expect(screen.getAllByTestId('project-row')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: '清空搜索' }))
  expect(input).toHaveValue('')
  expect(input).toHaveFocus()
  expect(screen.getAllByTestId('project-row')).toHaveLength(2)
  await user.type(input, '晨读')
  await user.clear(input)
  expect(screen.getAllByTestId('project-row')).toHaveLength(2)
  await user.type(input, '散步')
  await user.click(within(screen.getByRole('list', { name: '项目搜索结果' })).getByRole('button', { name: '散步' }))
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  expect(screen.getAllByTestId('project-row')).toHaveLength(2)
  const located = screen.getAllByTestId('project-name-cell').find(cell => cell.dataset.located === 'true')
  expect(located).toHaveTextContent('散步')
  expect(located).toHaveFocus()
  await user.click(screen.getByRole('button', { name: '搜索项目' }))
  await user.type(screen.getByRole('searchbox'), '晨读{Enter}')
  expect(document.activeElement).toHaveTextContent('晨读')
  await user.click(screen.getByRole('button', { name: '搜索项目' }))
  await user.type(screen.getByRole('searchbox'), '散步{Escape}')
  expect(screen.getByRole('button', { name: '搜索项目' })).toHaveFocus()
  expect(screen.getAllByTestId('project-row')).toHaveLength(2)
  await user.click(screen.getByRole('button', { name: '搜索项目' }))
  await user.type(screen.getByRole('searchbox'), '散步')
  await user.click(document.body)
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  expect(screen.getAllByTestId('project-row')).toHaveLength(2)
})

test('keeps the check-in views without the daily summary', () => {
  render(<App />)
  expect(screen.queryByRole('navigation', { name: '今日摘要' })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: '今日打卡' })).not.toBeInTheDocument()
  const controls = screen.getByRole('navigation', { name: '网页版打卡视图' }).parentElement!
  expect(within(controls).getByLabelText('今日打卡 0 项，共 0 项')).toHaveTextContent('0/0')
  expect(within(controls).getByRole('button', { name: '分类筛选：全部' })).toBeVisible()
  const date = screen.getByRole('heading', { name: /年.*月/, level: 1 })
  expect(date.parentElement).toContainElement(screen.getByRole('button', { name: '回到本月' }))
  const stages = within(screen.getByRole('region', { name: '设计项目管理' }))
  expect(stages.getByRole('button', { name: /待推进/ })).toBeVisible()
  expect(stages.getByRole('button', { name: /7天内到期/ })).toBeVisible()
})

test('pins hides restores and filters checkin projects', async () => {
  const initial = createInitialState()
  initial.projects = [{ id: 'a', name: '甲', archived: false, createdAt: '' }, { id: 'b', name: '乙', archived: false, createdAt: '' }]
  localStorage.setItem('project-checkins', JSON.stringify({ version: 1, state: initial }))
  render(<App />)
  await userEvent.click(screen.getByRole('button', { name: '置顶 乙' }))
  expect(screen.getAllByTestId('project-name')[0]).toHaveTextContent('乙')
  await userEvent.click(screen.getByRole('button', { name: '隐藏 乙' }))
  expect(screen.getAllByTestId('project-row')).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: '已隐藏' }))
  await userEvent.click(screen.getByRole('button', { name: '恢复显示 乙' }))
  await userEvent.click(screen.getByRole('button', { name: '全部' }))
  expect(screen.getAllByTestId('project-row')).toHaveLength(2)
  await userEvent.click(screen.getByRole('button', { name: '今天未打卡' }))
  expect(screen.getAllByTestId('project-row')).toHaveLength(2)
})

test('keeps both daily tools behind one collapsed settings button', async () => {
  const { unmount } = render(<App />)
  await openSettings()
  const toggle = screen.getByRole('button', { name: '今日随机与不为清单' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('region', { name: '不为清单' })).not.toBeInTheDocument()
  await userEvent.click(toggle)
  expect(screen.getByRole('heading', { name: '今日随机' })).toBeVisible()
  expect(screen.getByRole('region', { name: '不为清单' })).toBeVisible()
  unmount()
  render(<App />)
  await openSettings()
  expect(screen.getByRole('button', { name: '今日随机与不为清单' })).toHaveAttribute('aria-expanded', 'false')
})

test('renders the default editable page title', () => {
  render(<App />)
  expect(screen.getByText('项目进度')).toBeInTheDocument()
  expect(document.querySelector('.period-meta')).toHaveTextContent('仅保存在当前浏览器')
  expect(screen.queryByText(/个项目 · 仅保存在此浏览器/)).not.toBeInTheDocument()
})

test('edits six not-doing list items below the random panel', async () => {
  const user = userEvent.setup()
  render(<App />)
  await openSettings()
  await user.click(screen.getByRole('button', { name: '今日随机与不为清单' }))
  const list = screen.getByRole('region', { name: '不为清单' })
  const inputs = within(list).getAllByRole('textbox')
  expect(inputs).toHaveLength(6)
  await user.type(inputs[0], '不刷短视频')
  expect(inputs[0]).toHaveValue('不刷短视频')
})

test('sets and displays the goal progress above check-in activity', async () => {
  const user = userEvent.setup()
  render(<App />)
  const progress = screen.getByRole('region', { name: '目标进度' })
  expect(progress.nextElementSibling).toHaveAttribute('id', 'section-activity')
  expect(within(progress).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '0%')

  await openSettings()
  await user.click(screen.getByText('更多设置', { selector: 'summary' }))
  await user.click(screen.getByText('设置进度'))
  const total = screen.getByRole('spinbutton', { name: '总数' })
  const current = screen.getByRole('spinbutton', { name: '目前数字' })
  await user.clear(total)
  await user.type(total, '80')
  await user.clear(current)
  await user.type(current, '20')

  expect(within(progress).getByText('20 / 80 · 25%')).toBeVisible()
  expect(within(progress).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '25%')
})

test('opens on the current month even when the saved month is stale', () => {
  const saved = { ...createInitialState(), anchorDate: '2025-01-01T00:00:00.000Z' }
  localStorage.setItem('project-checkins', JSON.stringify({ version: 1, state: saved }))
  render(<App />)
  const now = new Date()
  expect(screen.getByRole('heading', { name: `${now.getFullYear()} 年 ${now.getMonth() + 1} 月` })).toBeVisible()
})

test('edits the title and creates a project', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByText('项目进度'))
  await user.clear(screen.getByRole('textbox', { name: '页面标题' }))
  await user.type(screen.getByRole('textbox', { name: '页面标题' }), '六月计划{Enter}')
  expect(screen.getByText('六月计划')).toBeVisible()

  expect(screen.queryByRole('button', { name: /^新项目$/ })).not.toBeInTheDocument()
  await addCheckinProject('官网重构')
  expect(screen.getByRole('button', { name: '官网重构' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: '习惯看板' }))
  expect(screen.getByRole('button', { name: /官网重构 .* 打卡$/ })).toBeVisible()
})

test('switches between daily weekly and monthly views', async () => {
  const user = userEvent.setup()
  render(<App />)
  const timeViews = within(screen.getByRole('navigation', { name: '时间视图' }))
  await user.click(timeViews.getByRole('button', { name: '每周' }))
  expect(screen.getAllByTestId('period-header')).toHaveLength(12)
  await user.click(timeViews.getByRole('button', { name: '每月' }))
  expect(screen.getAllByTestId('period-header')).toHaveLength(12)
})

test('opens the English copywork shortcut safely in a new tab', () => {
  render(<App />)
  const link = screen.getByRole('link', { name: '英语抄写' })
  expect(link).toHaveAttribute('href', 'https://sange1022.github.io/english-copywork-trainer/')
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
})

test('opens the GitHub profile shortcut safely in a new tab', () => {
  render(<App />)
  const link = screen.getByRole('link', { name: 'GitHub 主页' })
  expect(link).toHaveAttribute('href', 'https://github.com/sange0613')
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
})

test('places the synced tools first with daily at the front', () => {
  render(<App />)
  const actions = document.querySelector('.top-actions .nav-strip')
  expect(actions).not.toBeNull()
  expect(Array.from(actions?.children ?? []).slice(0, 6).map((item) => item.getAttribute('aria-label')))
    .toEqual(['每日卡路里', '物品日均成本', '时间记录', '待办看板', '字间排版', '思路与目标'])
})

test.each([
  ['Learn Buffett', 'https://learnbuffett.com'],
  ['Munger Models', 'https://mungermodels.com'],
  ['公众号编辑器', 'https://sange0613.github.io/xuwu-wechat-editor/'],
  ['图片拼贴', 'https://sange0613.github.io/xuwu-image-collage/'],
  ['图片转 PDF', 'https://sange0613.github.io/image-to-pdf-studio/'],
  ['图片水印', 'https://sange0613.github.io/image-watermark-web/'],
  ['配色工具', 'https://sange0613.github.io/shise-palette/'],
  ['平面图制作', 'https://sange0613.github.io/floor-plan-maker/'],
  ['构', 'https://sange1022.github.io/qf-07-9a6c3e21/'],
  ['间', 'https://sange1022.github.io/random-planar-composition/'],
  ['海', 'https://sange1022.github.io/contour-text-studio/?v=5787e7a'],
  ['词', 'https://sange1022.github.io/english-vocabulary-study/'],
])('opens the %s shortcut safely in a new tab', async (name, href) => {
  render(<App />)
  let link = screen.queryByRole('link', { name })
  if (!link) {
    await userEvent.click(screen.getByRole('button', { name: '更多工具' }))
    link = screen.getAllByRole('link').find(item => item.getAttribute('href') === href) as HTMLAnchorElement
  }
  expect(link).toHaveAttribute('href', href)
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
})

test('opens and switches the integrated daily and item cost tools', async () => {
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: '每日卡路里' }))
  const tools = screen.getByRole('region', { name: '综合工具' })
  expect(tools).toBeVisible()
  expect(within(tools).getByTitle('每日卡路里')).toHaveAttribute('src', 'https://sange0613.github.io/daily-calorie-tracker/')

  await user.click(screen.getByRole('button', { name: '物品日均成本' }))
  expect(within(tools).getByTitle('物品日均成本')).toHaveAttribute('src', 'https://sange0613.github.io/wuwu/')
  expect(within(tools).getByTitle('每日卡路里')).not.toBeVisible()

  await user.click(screen.getByRole('button', { name: '关闭综合工具' }))
  expect(screen.queryByRole('region', { name: '综合工具' })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: '打卡活动' })).toBeVisible()
})

test('opens the local time journal inside the dashboard and returns to projects', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '时间记录' }))
  const tools = screen.getByRole('region', { name: '综合工具' })
  const frame = within(tools).getByTitle('时间记录')
  expect(import.meta.env.VITE_JOURNAL_VERSION).toBeTruthy()
  expect(frame).toHaveAttribute('src', `${import.meta.env.BASE_URL}time-journal/index.html?v=${import.meta.env.VITE_JOURNAL_VERSION}`)
  expect(within(tools).getByRole('link', { name: '在新标签页打开时间记录' })).toHaveAttribute('href', `${import.meta.env.BASE_URL}time-journal/index.html?v=${import.meta.env.VITE_JOURNAL_VERSION}`)
  await user.click(within(tools).getByRole('button', { name: '关闭综合工具' }))
  expect(screen.getByRole('region', { name: '打卡活动' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: '时间记录' }))
  expect(within(screen.getByRole('region', { name: '综合工具' })).getByTitle('时间记录')).toHaveAttribute('src', `${import.meta.env.BASE_URL}time-journal/index.html?v=${import.meta.env.VITE_JOURNAL_VERSION}`)
})

test('opens the layout tool inside the integrated workspace for suite synchronization', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '字间排版' }))
  expect(within(screen.getByRole('region', { name: '综合工具' })).getByTitle('字间排版')).toHaveAttribute('src', 'https://sange0613.github.io/zijian-text-layout/records/?suite=1')
})

test('opens the shared sync settings from the todo toolbar', async () => {
  render(<App />)
  await userEvent.click(screen.getByRole('button', { name: '待办看板' }))
  const tools = screen.getByRole('region', { name: '综合工具' })
  await userEvent.click(within(tools).getByRole('button', { name: '设置与同步' }))
  const settings = within(screen.getByRole('dialog', { name: '设置与同步' }))
  await userEvent.click(settings.getByRole('button', { name: '展开同步设置' }))
  expect(settings.getByRole('textbox', { name: '同步码' })).toBeVisible()
  expect(settings.getByRole('button', { name: '连接' })).toBeVisible()
})

test('opens the packaged time journal from the standalone document without separate files', async () => {
  const payload = document.createElement('script')
  payload.id = 'standalone-time-journal'
  payload.type = 'application/json'
  payload.textContent = JSON.stringify('<html><body>内置时间记录</body></html>')
  document.body.append(payload)
  try {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: '时间记录' }))
    const tools = screen.getByRole('region', { name: '综合工具' })
    expect(within(tools).getByTitle('时间记录')).toHaveAttribute('srcdoc', '<html><body>内置时间记录</body></html>')
    expect(within(tools).queryByRole('link', { name: '在新标签页打开时间记录' })).not.toBeInTheDocument()
  } finally { payload.remove() }
})

test('does not show the removed xhs trend radar shortcut', () => {
  render(<App />)
  expect(screen.queryByRole('link', { name: '小红书趋势雷达' })).not.toBeInTheDocument()
})

test('moves projects up and down and exposes delete directly', async () => {
  const user = userEvent.setup()
  render(<App />)

  for (const name of ['项目一', '项目二']) {
    await addCheckinProject(name)
  }

  const namesBefore = screen.getAllByTestId('project-name').map((item) => item.textContent)
  expect(namesBefore).toEqual(['项目一', '项目二'])

  await user.click(screen.getByRole('button', { name: '上移 项目二' }))
  const namesAfter = screen.getAllByTestId('project-name').map((item) => item.textContent)
  expect(namesAfter).toEqual(['项目二', '项目一'])
  expect(screen.getByRole('button', { name: '删除 项目二' })).toBeVisible()
})

test('places both backup controls in collapsed More Settings', async () => {
  render(<App />)
  await openSettings()
  const toggle = screen.getByText('更多设置', { selector: 'summary' })
  const panel = toggle.closest('details')!
  expect(panel).not.toHaveAttribute('open')
  await userEvent.click(toggle)
  expect(panel).toHaveAttribute('open')
  expect(within(panel).getByRole('button', { name: '导入数据' })).toBeVisible()
  expect(within(panel).getByRole('button', { name: '导出数据' })).toBeVisible()
})

test('switches the web check-in area between the table and habit board', async () => {
  const initial = createInitialState()
  initial.projects = ['晨读', '设计', '其他'].map((name, index) => ({ id: String(index), name, createdAt: '', archived: false }))
  initial.preferences = { 'checkinCategory:0': 'life', 'checkinCategory:1': 'work' }
  localStorage.setItem('project-checkins', JSON.stringify({ version: 1, state: initial }))
  render(<App />)
  const panels = screen.getByText('管理随机内容').closest('.bottom-panels')
  const activity = screen.getByRole('region', { name: '打卡活动' })

  expect(panels).not.toBeNull()
  if (!panels) throw new Error('Bottom panels are missing')
  expect(activity.compareDocumentPosition(panels) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.queryByRole('region', { name: '习惯看板' })).not.toBeInTheDocument()
  const views = within(screen.getByRole('navigation', { name: '网页版打卡视图' }))
  await userEvent.click(views.getByRole('button', { name: '习惯看板' }))
  const board = screen.getByRole('region', { name: '习惯看板' })
  expect(board.closest('.checkin-view-stack')?.firstElementChild).toHaveAttribute('inert')
  expect(board.compareDocumentPosition(activity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  for (const [category, project] of [['生活类', '晨读'], ['工作类', '设计'], ['未分类', '其他']]) {
    expect(within(within(board).getByRole('region', { name: category })).getByRole('button', { name: new RegExp(`${project} .* 打卡$`) })).toBeVisible()
  }
  const life = within(board).getByRole('button', { name: /晨读 .* 打卡$/ })
  await userEvent.click(life)
  expect(life).toHaveAttribute('aria-pressed', 'true')
  expect(within(board).getByLabelText('看板打卡日期').parentElement).toContainElement(within(board).getByRole('progressbar', { name: '今日进度' }))
  expect(screen.queryByRole('button', { name: '回到本月' })).not.toBeInTheDocument()
  await userEvent.click(views.getByRole('button', { name: '打卡表' }))
  expect(screen.getByRole('button', { name: '回到本月' })).toBeVisible()
  expect(screen.queryByText('管理进度项目')).not.toBeInTheDocument()
})

test('manages projects and shows category badges from the same panel', async () => {
  const initial = createInitialState()
  initial.projects = [{ id: 'a', name: '晨读', createdAt: '', archived: false }]
  initial.preferences = { 'checkinCategory:a': 'life' }
  localStorage.setItem('project-checkins', JSON.stringify({ version: 1, state: initial }))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  try {
    render(<App />)
    const user = userEvent.setup()
    expect(within(screen.getByTestId('project-name-cell')).getByText('生活')).toBeVisible()
    await openSettings()
    await user.click(screen.getByText('管理分类'))
    const manager = within(screen.getByRole('group', { name: '管理打卡项目' }))
    await user.click(manager.getByRole('button', { name: '晨读' }))
    const input = manager.getByRole('textbox', { name: '修改 晨读 名称' })
    await user.clear(input)
    await user.type(input, '阅读{Enter}')
    expect(within(screen.getByTestId('project-name-cell')).getByText('阅读')).toBeVisible()
    await user.click(manager.getByRole('button', { name: '从分类管理删除 阅读' }))
    expect(confirm).toHaveBeenCalled()
    expect(screen.queryByTestId('project-name-cell')).not.toBeInTheDocument()
  } finally { confirm.mockRestore() }
})

test('keeps sync settings collapsed until requested', async () => {
  const user = userEvent.setup()
  render(<App />)
  expect(screen.queryByRole('region', { name: '数据同步' })).not.toBeInTheDocument()
  await openSettings()
  const sync = screen.getByRole('region', { name: '数据同步' })
  expect(sync.nextElementSibling).toHaveClass('category-manager')
  expect(within(sync).queryByRole('textbox', { name: '同步码' })).not.toBeInTheDocument()
  await user.click(within(sync).getByRole('button', { name: '展开同步设置' }))
  expect(within(sync).getByText('项目、饮食、清单、物品、时间记录、模板与待办')).toBeVisible()
  expect(within(sync).getByRole('textbox', { name: '同步码' })).toBeVisible()
  expect(within(sync).getByRole('button', { name: '连接' })).toBeVisible()
  expect(within(sync).getByRole('button', { name: '新建同步码' })).toBeVisible()
  await user.click(within(sync).getByRole('button', { name: '收起同步设置' }))
  expect(within(sync).queryByRole('textbox', { name: '同步码' })).not.toBeInTheDocument()
  await user.click(within(sync).getByRole('button', { name: '展开同步设置' }))
  await user.click(screen.getByRole('button', { name: '关闭设置' }))
  await openSettings()
  expect(within(screen.getByRole('region', { name: '数据同步' })).queryByRole('textbox', { name: '同步码' })).not.toBeInTheDocument()
})

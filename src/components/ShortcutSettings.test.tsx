import { readShortcuts } from './ShortcutSettings'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'
import { shortcutEntries, sortShortcuts, defaultShortcuts, migrateAccountUrl } from './ShortcutBar'

beforeEach(() => localStorage.clear())
test('removes the project shortcut even from old synced settings while keeping other links', async () => {
  const removed = { label: 'GoGoScrum', short: '项', href: 'https://gogoscrum.com/' }
  const links = readShortcuts([JSON.stringify(removed), JSON.stringify({ label: '自定义', short: '自', href: 'https://example.com' })])
  expect(links.map(link => link.href)).toEqual(['https://example.com'])
  const state = (await import('../domain/types')).createInitialState()
  state.shortcutConfig = [JSON.stringify(removed), ...defaultShortcuts.map(link => JSON.stringify(link))]
  localStorage.setItem('project-checkins', JSON.stringify({ version: 1, state }))
  render(<App />)
  expect(screen.queryByRole('link', { name: 'GoGoScrum' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '更多工具' }))
  expect(screen.queryByRole('link', { name: /GoGoScrum/ })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /公众号编辑器/ })).toBeVisible()
})
test('orders integrated tools and external links together and persists after reload', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<App />)
  await user.click(screen.getByRole('button', { name: '设置与同步' }))
  await user.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  await user.click(screen.getByRole('button', { name: '前移 物 · 物品日均成本' }))
  expect(document.querySelector('.top-actions .nav-strip')?.firstElementChild).toHaveAttribute('aria-label', '物品日均成本')
  unmount()
  render(<App />)
  expect(document.querySelector('.top-actions .nav-strip')?.firstElementChild).toHaveAttribute('aria-label', '物品日均成本')
  expect(JSON.parse(localStorage.getItem('project-checkins')!).state.preferences.shortcutOrder.slice(0, 2)).toEqual(['wuwu', 'daily'])
})
test('adds a custom character and hides links without deleting them', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<App />)
  await user.click(screen.getByRole('button', { name: '设置与同步' }))
  await user.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  await user.type(screen.getByLabelText('导航网址'), 'example.com')
  await user.type(screen.getByLabelText('导航小字'), '例')
  await user.click(document.querySelector<HTMLButtonElement>('.launch-quick-add button')!)
  const selector = '.nav-strip a[href="https://example.com/"]'
  expect(document.querySelector(selector)).toHaveTextContent('例')
  await user.click(screen.getByRole('switch', { name: '右上角显示 example.com' }))
  await user.click(screen.getByRole('switch', { name: '右上角显示 每日卡路里' }))
  unmount()
  render(<App />)
  expect(document.querySelector(selector)).toBeNull()
  expect(document.querySelector('.nav-strip [aria-label="每日卡路里"]')).toBeNull()
  await user.click(screen.getByRole('button', { name: '更多工具' }))
  expect(screen.getByRole('link', { name: /example.com/ })).toBeVisible()
})

test.each([true, false])('assigns a new URL to a home slot, with header visibility %s', async pinned => {
  const user = userEvent.setup()
  const { unmount } = render(<App />)
  await user.click(screen.getByRole('button', { name: '设置与同步' }))
  await user.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  await user.type(screen.getByLabelText('导航网址'), 'example.org')
  if (!pinned) await user.click(screen.getByLabelText('右上角'))
  await user.click(screen.getByLabelText('首页大卡片'))
  const submit = document.querySelector<HTMLButtonElement>('.launch-targets button')!
  await user.click(submit)
  expect(screen.getByText('请点选下方要替换的卡片')).toBeVisible()
  await user.click(screen.getByRole('button', { name: /卡片 3：/ }))
  await user.click(submit)
  unmount()
  render(<App />)
  expect(document.querySelectorAll('.launch-favorites .launch-card')).toHaveLength(4)
  expect(document.querySelector('.launch-favorites > div:nth-child(3) a')).toHaveAttribute('href', 'https://example.org/')
  expect(Boolean(document.querySelector('.nav-strip a[href="https://example.org/"]'))).toBe(pinned)
})

test('assigns an existing URL to both areas, swaps slots and fills a vacated card', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<App />)
  await user.click(screen.getByRole('button', { name: '设置与同步' }))
  await user.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  const select = screen.getByLabelText('首页卡片 Learn Buffett')
  const toggle = screen.getByLabelText('右上角显示 Learn Buffett')
  const cards = screen.getByRole('group', { name: '常用卡片栏' })
  await user.selectOptions(select, '第 2 张')
  expect(toggle).toBeChecked()
  expect(cards.children[1]).toHaveTextContent('Learn Buffett')
  await user.selectOptions(select, '第 1 张')
  expect(cards.children[1]).toHaveTextContent('每日卡路里')
  await user.click(toggle)
  expect(cards.children[0]).toHaveTextContent('Learn Buffett')
  await user.selectOptions(select, '不显示')
  expect(cards).not.toHaveTextContent('Learn Buffett')
  expect(cards.children).toHaveLength(4)
  await user.selectOptions(select, '第 4 张')
  unmount()
  render(<App />)
  expect(screen.getByRole('group', { name: '常用卡片栏' }).children[3]).toHaveTextContent('Learn Buffett')
  expect(document.querySelector('.nav-strip [aria-label="Learn Buffett"]')).toBeNull()
})

test('keeps the sixth home slot when reducing the count and reloading', async () => {
  const user = userEvent.setup()
  const open = async () => {
    await user.click(screen.getByRole('button', { name: '设置与同步' }))
    await user.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  }
  const { unmount } = render(<App />)
  await open()
  const cards = screen.getByRole('group', { name: '常用卡片栏' })
  for (const count of [5, 6]) {
    await user.click(screen.getByRole('button', { name: count + ' 张' }))
    expect(cards.children).toHaveLength(count)
  }
  await user.selectOptions(screen.getByLabelText('首页卡片 Learn Buffett'), '第 6 张')
  await user.click(screen.getByRole('button', { name: '4 张' }))
  expect(cards.children).toHaveLength(4)
  unmount()
  render(<App />)
  await open()
  await user.click(screen.getByRole('button', { name: '6 张' }))
  expect(screen.getByRole('group', { name: '常用卡片栏' }).children[5]).toHaveTextContent('Learn Buffett')
})

test('keeps unlisted new links and permits GitHub to move to the front', () => {
  const entries = shortcutEntries(defaultShortcuts)
  const sorted = sortShortcuts(entries, ['github', defaultShortcuts[0].href, 'daily'])
  expect(sorted.slice(0, 3).map(entry => entry.id)).toEqual(['github', defaultShortcuts[0].href, 'daily'])
  expect(sorted).toHaveLength(entries.length)
})

test('migrates saved old-account links and ordering without changing custom sites', () => {
  const old = 'https://sange1022.github.io/image-to-pdf-studio/?v=1#lesson'
  const links = readShortcuts([JSON.stringify({ label: '英语', short: '词', href: old, hidden: true })])
  expect(links[0]).toEqual({ label: '英语', short: '词', href: 'https://sange0613.github.io/image-to-pdf-studio/?v=1#lesson', hidden: true })
  expect(sortShortcuts([{ id: 'daily' }, { id: links[0].href }], [old])[0].id).toBe(links[0].href)
  expect(migrateAccountUrl('https://sange1022.github.io.example.com/tool')).toBe('https://sange1022.github.io.example.com/tool')
  expect(migrateAccountUrl('https://github.com/sange10220/tool')).toBe('https://github.com/sange10220/tool')
  expect(migrateAccountUrl('https://example.com/sange1022')).toBe('https://example.com/sange1022')
})

test('keeps unselected sites usable on the old account, including previously rewritten settings', () => {
  const old = 'https://sange1022.github.io/english-vocabulary-study/?v=2#lesson'
  const rewritten = old.replace('sange1022', 'sange0613')
  expect(migrateAccountUrl(old)).toBe(old)
  expect(migrateAccountUrl(rewritten)).toBe(old)
  const links = readShortcuts([JSON.stringify({ label: '词', short: '词', href: rewritten })])
  expect(links[0].href).toBe(old)
  expect(sortShortcuts([{ id: 'daily' }, { id: old }], [rewritten])[0].id).toBe(old)
})

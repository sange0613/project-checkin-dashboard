import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LaunchBoard } from './LaunchBoard'
import { ShortcutBar, type Shortcut } from './ShortcutBar'

test('replaces retired tools without shifting other saved slots', () => {
  render(<LaunchBoard links={[]} order={[]} config={JSON.stringify({ favorites: ['time', 'todo', 'text', 'thoughts'] })} />)
  const slots = screen.getByRole('group', { name: '常用卡片栏' }).children
  expect(slots).toHaveLength(4)
  expect(slots[1]).toHaveTextContent('待办看板')
  expect(slots[3]).toHaveTextContent('思路与目标')
  expect(screen.queryAllByText(/时间记录|字间排版/)).toHaveLength(0)
})

test('adds a pasted domain to the navigation without asking for a name or icon', async () => {
  const added = vi.fn()
  function Page() {
    const [links, setLinks] = useState<Shortcut[]>([])
    return <><nav aria-label="导航"><ShortcutBar links={links} onOpenIntegratedTool={() => {}} /></nav>
      <LaunchBoard links={links} order={[]} config="" />
      <LaunchBoard management links={links} order={[]} config="" onAddShortcut={link => {
        added(link)
        setLinks(current => [...current, link])
      }} /></>
  }
  render(<Page />)
  const user = userEvent.setup()
  expect(screen.queryByRole('button', { name: '展开小方块' })).not.toBeInTheDocument()
  await user.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  await user.type(screen.getByRole('textbox', { name: '导航网址' }), 'example.com/path')
  await user.click(screen.getByRole('button', { name: /^添加$/ }))
  expect(added).toHaveBeenCalledWith({ label: 'example.com', short: 'e', href: 'https://example.com/path', pinned: true })
  expect(screen.getByRole('status')).toHaveTextContent('已添加到导航栏')
  expect(within(screen.getByRole('navigation', { name: '导航' })).getByRole('link', { name: 'example.com' })).toHaveAttribute('href', 'https://example.com/path')
  expect(screen.getByRole('group', { name: '常用卡片栏' }).children).toHaveLength(4)
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
})

test('fills the fourth pinned slot without changing previously saved slots', async () => {
  const links = ['甲', '乙', '丙', '丁'].map((name, index) => ({
    label: name, short: name, href: `https://example.com/${index}`,
  }))
  const config = JSON.stringify({
    favorites: links.slice(0, 3).map(link => link.href),
  })
  render(<><LaunchBoard links={links} order={[]} config={config} />
    <LaunchBoard management links={links} order={[]} config={config} /></>)
  const pinned = within(screen.getByRole('group', { name: '常用卡片栏' }))
  expect(pinned.getAllByRole('link').slice(0, 3).map(link => link.getAttribute('href'))).toEqual(links.slice(0, 3).map(link => link.href))
  expect(pinned.getAllByRole('link').length + pinned.queryAllByRole('button').length).toBe(4)
  await userEvent.click(pinned.getAllByRole('link')[0])
  expect(screen.getByTitle('甲')).toHaveAttribute('src', links[0].href)
  await userEvent.click(screen.getByRole('button', { name: '收起卡片内容' }))
  expect(screen.queryByTitle('甲')).toBeNull()
  await userEvent.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  expect(screen.getByRole('button', { name: /卡片 4：/ })).toBeVisible()
})

test('replaces and swaps fixed cards independently of the top bar', async () => {
  const links = [{ label: '原网址', short: '原', href: 'https://example.com/', pinned: false }]
  function Page() {
    const [config, setConfig] = useState('')
    return <><nav><ShortcutBar links={links} onOpenIntegratedTool={() => {}} /></nav>
      <LaunchBoard links={links} order={[]} config={config} />
      <LaunchBoard management links={links} order={[]} config={config} onChange={setConfig} /></>
  }
  render(<Page />)
  const user = userEvent.setup()
  const board = screen.getByRole('group', { name: '常用卡片栏' })
  await user.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  await user.click(screen.getByRole('button', { name: /卡片 2：/ }))
  await user.click(screen.getByRole('button', { name: /原网址/ }))
  expect(board.children[1]).toHaveTextContent('原网址')
  await user.click(screen.getByRole('button', { name: /卡片 1：/ }))
  await user.click(screen.getByRole('button', { name: /原网址.*第 2 位/ }))
  expect(board.children[0]).toHaveTextContent('原网址')
  expect(board.children[1]).toHaveTextContent('每日卡路里')
  expect(board.children).toHaveLength(4)
  expect(within(screen.getByRole('navigation')).queryByRole('link', { name: '原网址' })).toBeNull()
})

import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LaunchBoard } from './LaunchBoard'
import { ShortcutBar, type Shortcut } from './ShortcutBar'

test('adds a pasted domain to the navigation without asking for a name or icon', async () => {
  const added = vi.fn()
  function Page() {
    const [links, setLinks] = useState<Shortcut[]>([])
    const [recent, setRecent] = useState('')
    return <><nav aria-label="导航"><ShortcutBar links={links} onOpenIntegratedTool={() => {}} /></nav>
      <LaunchBoard links={links} order={[]} config="" recentShortcut={recent} />
      <LaunchBoard management links={links} order={[]} config="" onAdded={setRecent} onAddShortcut={link => {
        added(link)
        setLinks(current => [...current, link])
      }} /></>
  }
  render(<Page />)
  const user = userEvent.setup()
  const expand = screen.getByRole('button', { name: '展开小方块' })
  expect(expand.previousElementSibling).toHaveTextContent('每日卡路里')
  expect(screen.queryByRole('heading', { name: '常用入口' })).not.toBeInTheDocument()
  expect(expand.parentElement?.lastElementChild).toBe(expand)
  expect(expand).toHaveAttribute('aria-expanded', 'false')
  expect(expand).toHaveTextContent(/^$/)
  await user.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  await user.type(screen.getByRole('textbox', { name: '导航网址' }), 'example.com/path')
  await user.click(screen.getByRole('button', { name: /^添加$/ }))
  expect(added).toHaveBeenCalledWith({ label: 'example.com', short: 'e', href: 'https://example.com/path', pinned: true })
  expect(screen.getByRole('status')).toHaveTextContent('已添加到导航栏')
  expect(within(screen.getByRole('navigation', { name: '导航' })).getByRole('link', { name: 'example.com' })).toHaveAttribute('href', 'https://example.com/path')
  const cards = within(screen.getByRole('region', { name: '常用入口卡片' })).getAllByRole('article')
  expect(within(cards[0]).getByRole('link', { name: /example.com/ })).toBeVisible()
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
  expect(pinned.getAllByRole('link').length + pinned.queryAllByRole('button').filter(button => !button.hasAttribute('aria-expanded')).length).toBe(4)
  await userEvent.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  expect(screen.getByRole('combobox', { name: '常用卡片 4' })).toBeInTheDocument()
})

test('adds and removes cards without changing the original shortcuts', async () => {
  const links = [{ label: '原网址', short: '原', href: 'https://example.com/' }]
  function Page() {
    const [config, setConfig] = useState('')
    const [recent, setRecent] = useState('')
    return <><ShortcutBar links={links} onOpenIntegratedTool={() => {}} />
      <LaunchBoard links={links} order={[]} config={config} recentShortcut={recent} />
      <LaunchBoard management links={links} order={[]} config={config} onChange={setConfig} onAdded={setRecent} /></>
  }
  render(<Page />)
  const user = userEvent.setup()
  await user.click(screen.getByText('管理常用入口', { selector: 'summary' }))
  await user.click(screen.getByRole('button', { name: '移除卡片 原网址' }))
  expect(screen.getByRole('link', { name: '原网址' })).toBeVisible()
  await user.type(screen.getByRole('textbox', { name: '卡片名称' }), '新入口')
  await user.type(screen.getByRole('textbox', { name: '卡片网址' }), 'https://example.org/')
  await user.click(screen.getByRole('button', { name: '添加卡片' }))
  expect(screen.getByRole('link', { name: /新入口/ })).toHaveAttribute('target', '_blank')
  await user.click(screen.getByRole('button', { name: '移除卡片 新入口' }))
  expect(screen.queryByRole('link', { name: /新入口/ })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '加回 新入口' }))
  expect(screen.getByRole('link', { name: /新入口/ })).toBeVisible()
})

import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LaunchBoard } from './LaunchBoard'
import { ShortcutBar } from './ShortcutBar'

test('adds and removes cards without changing the original shortcuts', async () => {
  const links = [{ label: '原网址', short: '原', href: 'https://example.com/' }]
  function Page() {
    const [config, setConfig] = useState('')
    return <><ShortcutBar links={links} onOpenIntegratedTool={() => {}} />
      <LaunchBoard links={links} order={[]} config={config} onChange={setConfig} onOpen={() => {}} /></>
  }
  render(<Page />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: '管理卡片' }))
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

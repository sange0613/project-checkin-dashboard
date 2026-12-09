import { useState, type FormEvent } from 'react'
import { sortShortcuts, type Shortcut } from './ShortcutBar'
import './launchBoard.css'

const tools = [
  ['daily', '饮', '每日卡路里', '记录饮食与热量'],
  ['checklist', '清', '清单打卡', '按清单跟进事项'],
  ['wuwu', '物', '物品日均成本', '查看购买和使用成本'],
  ['time', '时', '时间记录', '记录每天的时间分配'],
  ['todo', '待', '待办看板', '整理待办与进度'],
  ['text', '字', '字间排版', '排版文字与管理模板'],
  ['thoughts', '思', '思路与目标', '整理思路和目标'],
] as const

type ToolId = typeof tools[number][0]
type Card = { id: string; icon: string; name: string; detail: string; href?: string; tool?: ToolId }
type Config = { hidden: string[]; custom: (Card & { href: string })[] }
function webUrl(value: string) {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.href : '' } catch { return '' }
}

function readConfig(raw: unknown): Config {
  try {
    const value = JSON.parse(typeof raw === 'string' ? raw : '{}')
    return {
      hidden: Array.isArray(value.hidden) ? value.hidden.filter((id: unknown) => typeof id === 'string') : [],
      custom: Array.isArray(value.custom) ? value.custom.filter((card: Card) => card && typeof card.href === 'string' && webUrl(card.href) && typeof card.id === 'string' && typeof card.name === 'string' && typeof card.icon === 'string' && typeof card.detail === 'string') : [],
    }
  } catch { return { hidden: [], custom: [] } }
}

export function LaunchBoard({ links, order, config, onChange, onOpen }: {
  links: Shortcut[]; order: string[]; config: unknown; onChange: (value: string) => void; onOpen: (tool: ToolId) => void
}) {
  const [manage, setManage] = useState(false)
  const [message, setMessage] = useState('')
  const settings = readConfig(config)
  const cards = sortShortcuts<Card>([
    ...tools.map(([id, icon, name, detail]) => ({ id, icon, name, detail, tool: id })),
    { id: 'vocabulary', icon: '词', name: '英语词汇学习', detail: '学习和复习单词', href: 'https://sange1022.github.io/english-vocabulary-study/' },
    ...links.filter(link => !link.hidden).map(link => ({ id: link.href, icon: link.short, name: link.menuName ?? link.label, detail: new URL(link.href).hostname, href: link.href })),
    { id: 'github', icon: 'GH', name: 'GitHub', detail: '查看个人主页与仓库', href: 'https://github.com/sange0613' },
  ], order).concat(settings.custom)
  const save = (next: Config) => onChange(JSON.stringify(next))
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const name = String(fields.get('name') ?? '').trim()
    const href = webUrl(String(fields.get('href') ?? '').trim())
    if (!name || !href) { setMessage('请输入名称和完整的网址'); return }
    const existing = cards.find(card => card.href && webUrl(card.href) === href)
    if (existing) {
      save({ ...settings, hidden: settings.hidden.filter(id => id !== existing.id) })
    } else {
      const detail = String(fields.get('detail') ?? '').trim() || new URL(href).hostname
      save({ ...settings, custom: [...settings.custom, { id: 'custom:' + href, icon: Array.from(name)[0], name, detail, href }] })
    }
    setMessage('卡片已添加')
    form.reset()
  }
  return <section className="launch-board" aria-label="常用入口卡片">
    <header><h2>常用入口</h2><button type="button" className="ghost-button" aria-expanded={manage} onClick={() => setManage(!manage)}>{manage ? '完成' : '管理卡片'}</button></header>
    {manage && <div className="launch-manage">
      <form onSubmit={add}>
        <input name="name" aria-label="卡片名称" placeholder="名称" maxLength={32} required />
        <input name="href" aria-label="卡片网址" placeholder="https://" type="url" required />
        <input name="detail" aria-label="用途说明" placeholder="用途（可选）" maxLength={64} />
        <button type="submit">添加卡片</button>
      </form>
      {message && <p role="status">{message}</p>}
      {cards.filter(card => settings.hidden.includes(card.id)).map(card => <button type="button" key={card.id} onClick={() => save({ ...settings, hidden: settings.hidden.filter(id => id !== card.id) })}>加回 {card.name}</button>)}
    </div>}
    <div className="launch-grid">
      {cards.filter(card => !settings.hidden.includes(card.id)).map(card => {
        const content = <><span className="launch-icon" aria-hidden="true">{card.icon}</span><strong>{card.name}</strong><small>{card.detail}</small></>
        return <article key={card.id}>
          {card.href ? <a className="launch-card" href={card.href} target="_blank" rel="noopener noreferrer">{content}</a>
            : <button className="launch-card" type="button" onClick={() => card.tool && onOpen(card.tool)}>{content}</button>}
          {manage && <button className="launch-remove" type="button" aria-label={`移除卡片 ${card.name}`} onClick={() => save({ ...settings, hidden: [...settings.hidden, card.id] })}>×</button>}
        </article>
      })}
    </div>
  </section>
}

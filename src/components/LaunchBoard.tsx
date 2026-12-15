import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronDown } from 'lucide-react'
import { migrateAccountUrl, sortShortcuts, type Shortcut } from './ShortcutBar'
import './launchBoard.css'

const tools = [
  ['daily', '饮', '每日卡路里', '记录饮食与热量'],
  ['wuwu', '物', '物品日均成本', '查看购买和使用成本'],
  ['time', '时', '时间记录', '记录每天的时间分配'],
  ['todo', '待', '待办看板', '整理待办与进度'],
  ['text', '字', '字间排版', '排版文字与管理模板'],
  ['thoughts', '思', '思路与目标', '整理思路和目标'],
  ['flowline', '程', '项目流程管理', '管理项目阶段、待办和进度'],
] as const

type ToolId = typeof tools[number][0]
type Card = { id: string; icon: string; name: string; detail: string; href?: string; tool?: ToolId }
type Config = { hidden: string[]; custom: (Card & { href: string })[]; favorites?: string[] }
const favoriteSlots = 4
function webUrl(value: string) {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.href : '' } catch { return '' }
}

function readConfig(raw: unknown): Config {
  try {
    const value = JSON.parse(typeof raw === 'string' ? raw : '{}')
    return {
      hidden: Array.isArray(value.hidden) ? value.hidden.filter((id: unknown) => typeof id === 'string') : [],
      favorites: Array.isArray(value.favorites) ? value.favorites.filter((id: unknown) => typeof id === 'string').slice(0, favoriteSlots) : undefined,
      custom: Array.isArray(value.custom) ? value.custom.filter((card: Card) => card && typeof card.href === 'string' && webUrl(card.href) && typeof card.id === 'string' && typeof card.name === 'string' && typeof card.icon === 'string' && typeof card.detail === 'string') : [],
    }
  } catch { return { hidden: [], custom: [] } }
}

export function LaunchBoard({ links, order, config, onChange, onOpen, onAddShortcut, navigation, management = false, recentShortcut = '', onAdded }: {
  links: Shortcut[]; order: string[]; config: unknown; onChange?: (value: string) => void; onOpen?: (tool: ToolId) => void
  onAddShortcut?: (shortcut: Shortcut) => void
  navigation?: React.ReactNode
  management?: boolean
  recentShortcut?: string
  onAdded?: (id: string) => void
}) {
  const [quickMessage, setQuickMessage] = useState('')
  const [expanded, setExpanded] = useState(false)
  const scrollBeforeToggle = useRef<number | null>(null)
  useLayoutEffect(() => {
    const previous = scrollBeforeToggle.current
    scrollBeforeToggle.current = null
    const page = document.scrollingElement
    if (page && previous !== null && page.scrollTop !== previous) page.scrollTop = previous
  }, [expanded])

  function toggleExpanded() {
    scrollBeforeToggle.current = document.scrollingElement?.scrollTop ?? null
    setExpanded(open => !open)
  }
  const [message, setMessage] = useState('')
  const settings = readConfig(config)
  const coverUrl = 'https://sange0613.github.io/xuwu-cover-designer/'
  const hasCover = [...links, ...settings.custom].some(link => webUrl(link.href) === coverUrl)
  const cards = sortShortcuts<Card>([
    ...tools.map(([id, icon, name, detail]) => ({ id, icon, name, detail, tool: id })),
    { id: 'vocabulary', icon: '词', name: '英语词汇学习', detail: '学习和复习单词', href: 'https://sange1022.github.io/english-vocabulary-study/' },
    ...(!hasCover ? [{ id: coverUrl, icon: '封', name: '封面设计', detail: '设计与排版封面', href: coverUrl }] : []),
    ...links.filter(link => !link.hidden).map(link => ({ id: link.href, icon: link.short, name: link.menuName ?? link.label, detail: new URL(link.href).hostname, href: link.href })),
    { id: 'github', icon: 'GH', name: 'GitHub', detail: '查看个人主页与仓库', href: 'https://github.com/sange0613' },
  ], order).concat(settings.custom)
  useEffect(() => { if (recentShortcut) setExpanded(true) }, [recentShortcut])
  const save = (next: Config) => onChange?.(JSON.stringify(next))
  const visible = cards.filter(card => !settings.hidden.includes(card.id))
  const recentCard = visible.find(card => card.id === recentShortcut)
  const gridCards = recentCard ? [recentCard, ...visible.filter(card => card.id !== recentShortcut)] : visible
  const favorites = [...new Set([...(settings.favorites ?? []), ...visible.map(card => card.id)])]
    .flatMap(id => visible.find(card => card.id === id) ?? []).slice(0, favoriteSlots)
  function renderCard(card: Card) {
    const content = <><span className="launch-icon" aria-hidden="true">{card.icon}</span><strong>{card.name}</strong><small>{card.detail}</small></>
    return card.href ? <a className="launch-card" href={card.href} target="_blank" rel="noopener noreferrer">{content}</a>
      : <button className="launch-card" type="button" onClick={() => card.tool && onOpen?.(card.tool)}>{content}</button>
  }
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
    onAdded?.(existing?.id ?? 'custom:' + href)
    form.reset()
  }
  if (management) return <details className="category-manager launch-settings">
    <summary className="section-toggle">管理常用入口 <span>{visible.length} 项 <ChevronDown size={13} aria-hidden="true" /></span></summary>
    <div role="group" aria-label="常用入口管理">
    {onAddShortcut && <form className="launch-quick-add" aria-label="添加网址到导航" onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      const address = String(fields.get('address') ?? '').trim()
      const entered = address && webUrl(/^[a-z][a-z0-9+.-]*:/i.test(address) && !/^[^/:]+:\d/.test(address) ? address : 'https://' + address)
      const href = entered && migrateAccountUrl(entered)
      const hostname = href && new URL(href).hostname
      if (!href || !hostname || !hostname.includes('.') || /\s/.test(address) || ['gogoscrum.com', 'www.gogoscrum.com'].includes(hostname)) {
        setQuickMessage('请输入有效的网站地址'); return
      }
      if (links.some(link => webUrl(link.href) === href)) { setQuickMessage('这个网址已在导航设置中'); return }
      const name = String(fields.get('name') ?? '').trim() || hostname.replace(/^www\./i, '')
      const pinned = fields.has('pinned')
      onAddShortcut({ label: name, short: String(fields.get('short') ?? '').trim() || Array.from(name)[0], href, pinned })
      onAdded?.(href)
      event.currentTarget.reset()
      setQuickMessage(pinned ? '已添加到导航栏' : '已添加到导航栏的「更多工具」')
    }}>
      <input name="address" aria-label="导航网址" inputMode="url" placeholder="粘贴网址，如 example.com" required />
      <input name="name" aria-label="导航名称" placeholder="名称（可选）" maxLength={32} />
      <input name="short" aria-label="导航小字" placeholder="字" maxLength={1} />
      <label><input name="pinned" type="checkbox" defaultChecked /> 显示在右上角</label>
      <button type="submit" className="primary-button">添加</button>
    </form>}
    {quickMessage && <p className="launch-quick-message" role="status">{quickMessage}</p>}
    {navigation}
    <details open={!navigation || undefined}><summary>首页卡片设置</summary>
    <details className="launch-manage" open={!onAddShortcut || undefined}>
      <summary>仅添加到卡片区</summary>
      <form onSubmit={add}>
        <input name="name" aria-label="卡片名称" placeholder="名称" maxLength={32} required />
        <input name="href" aria-label="卡片网址" placeholder="https://" type="url" required />
        <input name="detail" aria-label="用途说明" placeholder="用途（可选）" maxLength={64} />
        <button type="submit">添加卡片</button>
      </form>
      {message && <p role="status">{message}</p>}
    </details>
      <div className="launch-favorite-settings">
        {favorites.map((favorite, index) => <label key={index}>
          常用卡片 {index + 1}
          <select value={favorite.id} onChange={event => {
            const selected = event.target.value
            save({ ...settings, favorites: favorites.map((card, slot) => slot === index ? selected : card.id === selected ? favorite.id : card.id) })
          }}>
            {visible.map(card => <option key={card.id} value={card.id}>{card.name}</option>)}
          </select>
        </label>)}
      </div>
      <ul className="launch-settings-list" aria-label="入口卡片列表">
        {cards.map(card => {
          const hidden = settings.hidden.includes(card.id)
          return <li key={card.id}><span title={card.name}>{card.name}</span>
            <button type="button" className="category-manage-action" aria-label={hidden ? `加回 ${card.name}` : `移除卡片 ${card.name}`}
              onClick={() => save({ ...settings, hidden: hidden ? settings.hidden.filter(id => id !== card.id) : [...settings.hidden, card.id] })}>{hidden ? '加回' : '移除'}</button></li>
        })}
      </ul>
    </details>
    </div>
  </details>

  const expandCard = favorites.find(card => card.id === 'daily') ?? favorites[0]
  const expandButton = <button type="button" className="icon-button launch-expand" aria-expanded={expanded}
    aria-label={expanded ? '收起小方块' : '展开小方块'}
    aria-controls={expanded ? 'launch-small-cards' : undefined} onClick={toggleExpanded}>
    <ChevronDown size={16} aria-hidden="true" />
  </button>

  return <section className="launch-board" aria-label="常用入口卡片">
    <div className="launch-favorites" role="group" aria-label="常用卡片栏">
      {favorites.map(card => <div key={card.id} className={card.id === expandCard?.id ? 'launch-favorite-with-expand' : undefined}>
        {renderCard(card)}
        {card.id === expandCard?.id && expandButton}
      </div>)}
      {!expandCard && expandButton}
    </div>
    {expanded && <div className="launch-grid" id="launch-small-cards">
      {gridCards.map(card => <article key={card.id}>{renderCard(card)}</article>)}
    </div>}
  </section>
}

import { useState } from 'react'
import { ChevronDown, ExternalLink, X } from 'lucide-react'
import { migrateAccountUrl, sortShortcuts, type Shortcut } from './ShortcutBar'
import './launchBoard.css'

const tools = [
  ['daily', '饮', '每日卡路里', '记录饮食与热量'],
  ['wuwu', '物', '物品日均成本', '查看购买和使用成本'],
  ['todo', '待', '待办看板', '整理待办与进度'],
  ['thoughts', '思', '思路与目标', '整理思路和目标'],
  ['flowline', '程', '项目流程管理', '管理项目阶段、待办和进度'],
] as const

type ToolId = typeof tools[number][0]
type Card = { id: string; icon: string; name: string; detail: string; href?: string; tool?: ToolId }
type Config = { hidden: string[]; custom: (Card & { href: string })[]; favorites?: string[]; count?: number }
const counts = [4, 5, 6]
function webUrl(value: string) {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.href : '' } catch { return '' }
}

function readConfig(raw: unknown): Config {
  try {
    const value = JSON.parse(typeof raw === 'string' ? raw : '{}')
    return {
      hidden: Array.isArray(value.hidden) ? value.hidden.filter((id: unknown) => typeof id === 'string') : [],
      count: counts.includes(value.count) ? value.count : 4,
      favorites: Array.isArray(value.favorites) ? value.favorites.filter((id: unknown) => typeof id === 'string').slice(0, 6) : undefined,
      custom: Array.isArray(value.custom) ? value.custom.filter((card: Card) => card && typeof card.href === 'string' && webUrl(card.href) && typeof card.id === 'string' && typeof card.name === 'string' && typeof card.icon === 'string' && typeof card.detail === 'string') : [],
    }
  } catch { return { hidden: [], custom: [] } }
}

export function LaunchBoard({ links, order, config, onChange, renderTool, onAddShortcut, navigation, management = false }: {
  links: Shortcut[]; order: string[]; config: unknown; onChange?: (value: string) => void
  renderTool?: (tool: ToolId, close: () => void) => React.ReactNode
  onAddShortcut?: (shortcut: Shortcut, board?: string) => void
  navigation?: (freeze: () => void, placement: {
    homeIds: string[]
    setHomeSlot: (id: string, index: number) => void
  }) => React.ReactNode
  management?: boolean
}) {
  const [quickMessage, setQuickMessage] = useState('')
  const [openId, setOpenId] = useState('')
  const [addHome, setAddHome] = useState(false)
  const [destination, setDestination] = useState<number | null>(null)
  const [slot, setSlot] = useState<number | null>(null)
  const settings = readConfig(config)
  const coverUrl = 'https://sange0613.github.io/xuwu-cover-designer/'
  const hasCover = [...links, ...settings.custom].some(link => webUrl(link.href) === coverUrl)
  const cards = sortShortcuts<Card>([
    ...tools.map(([id, icon, name, detail]) => ({ id, icon, name, detail, tool: id })),
    { id: 'vocabulary', icon: '词', name: '英语词汇学习', detail: '学习和复习单词', href: 'https://sange1022.github.io/english-vocabulary-study/' },
    ...(!hasCover ? [{ id: coverUrl, icon: '封', name: '封面设计', detail: '设计与排版封面', href: coverUrl }] : []),
    ...links.filter(link => !link.hidden || settings.favorites?.includes(link.href)).map(link => ({ id: link.href, icon: link.short, name: link.menuName ?? link.label, detail: new URL(link.href).hostname, href: link.href })),
    { id: 'github', icon: 'GH', name: 'GitHub', detail: '查看个人主页与仓库', href: 'https://github.com/sange0613' },
  ], order).concat(settings.custom)
  const save = (next: Config) => onChange?.(JSON.stringify(next))
  const visible = cards.filter(card => !settings.hidden.includes(card.id))
  // Fill retired slots without moving the other saved cards.
  const saved = settings.favorites ?? []
  const favoriteSlots = settings.count ?? 4
  const available = [...new Set([...visible, ...cards])].filter(card => !saved.includes(card.id))
  const allSlots = Array.from({ length: 6 }, (_, index) =>
    cards.find(card => card.id === saved[index] && saved.indexOf(card.id) === index) ?? available.shift()!)
  const favorites = allSlots.slice(0, favoriteSlots)
  const columns = { '--card-count': favoriteSlots } as React.CSSProperties
  function withSlots(ids: string[]) {
    const extra = saved.slice(ids.length).filter(id => !ids.includes(id))
    return { ...settings, favorites: [...ids, ...extra] }
  }
  function freeze() {
    if (!settings.favorites || settings.favorites.length < favoriteSlots) {
      save({ ...settings, favorites: favorites.map(card => card.id) })
    }
  }
  const homeIds = favorites.map(card => card.id)
  function setHomeSlot(id: string, index: number) {
    const ids = [...homeIds]
    const current = ids.indexOf(id)
    if (index === -1) {
      const replacement = [...visible, ...cards].find(card => !ids.includes(card.id))
      if (current < 0 || !replacement) return
      ids[current] = replacement.id
    } else {
      if (current >= 0) ids[current] = ids[index]
      ids[index] = id
    }
    save(withSlots(ids))
    setSlot(null)
  }
  function renderCard(card: Card) {
    const toggle = () => setOpenId(current => current === card.id ? '' : card.id)
    const expanded = { 'aria-expanded': openId === card.id, 'aria-controls': openId === card.id ? 'home-tool-panel' : undefined }
    const content = <><span className="launch-icon" aria-hidden="true">{card.icon}</span><strong>{card.name}</strong><small>{card.detail}</small></>
    return card.href ? <a className="launch-card" {...expanded} href={card.href} target="_blank" rel="noopener noreferrer"
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        toggle()
      }}>{content}</a>
      : <button className="launch-card" {...expanded} type="button" onClick={toggle}>{content}</button>
  }
  if (management) return <details className="category-manager launch-settings">
    <summary className="section-toggle">管理常用入口 <span>{favoriteSlots} 张卡片 <ChevronDown size={13} aria-hidden="true" /></span></summary>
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
      const shortcut = { label: name, short: String(fields.get('short') ?? '').trim() || Array.from(name)[0], href, pinned }
      if (addHome) {
        if (destination === null || destination >= favoriteSlots) { setQuickMessage('请点选下方要替换的卡片'); return }
        const ids = favorites.map(card => card.id)
        const existing = ids.indexOf(href)
        if (existing >= 0) ids[existing] = ids[destination]
        ids[destination] = href
        onAddShortcut(shortcut, JSON.stringify(withSlots(ids)))
        setQuickMessage(`已添加到${pinned ? '右上角和' : ''}首页第 ${destination + 1} 张卡片`)
      } else {
        onAddShortcut(shortcut)
        setQuickMessage(pinned ? '已添加到导航栏' : '已添加到导航栏的「更多工具」')
      }
      event.currentTarget.reset()
      setAddHome(false)
      setDestination(null)
    }}>
      <input name="address" aria-label="导航网址" inputMode="url" placeholder="粘贴网址，如 example.com" required />
      <input name="name" aria-label="导航名称" placeholder="名称（可选）" maxLength={32} />
      <input name="short" aria-label="导航小字" placeholder="字" maxLength={1} />
      <div className="launch-targets">
        <label><input name="pinned" type="checkbox" defaultChecked /> 右上角</label>
        <label><input type="checkbox" checked={addHome} onChange={event => {
          setAddHome(event.target.checked)
          setDestination(null)
          setSlot(null)
          setQuickMessage('')
        }} /> 首页大卡片</label>
        <button type="submit" className="primary-button">添加</button>
      </div>
    </form>}
    {quickMessage && <p className="launch-quick-message" role="status">{quickMessage}</p>}
    <p className="slot-hint">{addHome ? destination === null ? '请选择要替换的卡片' : `将替换第 ${destination + 1} 张卡片，原入口仍保留` : '首页大卡片 · 点击位置更换'}</p>
    <div className="home-count" role="group" aria-label="首页卡片数量">
      {counts.map(count => <button key={count} type="button" aria-pressed={count === favoriteSlots}
        onClick={() => {
          if (count === favoriteSlots) return
          setSlot(null)
          setDestination(null)
          setQuickMessage('')
          save({ ...settings, count, favorites: allSlots.map(card => card.id) })
        }}>{count} 张</button>)}
    </div>
    <div className="home-slots" style={columns}>
      {favorites.map((card, index) => <button key={index} type="button"
        aria-label={`卡片 ${index + 1}：${card.name}`} aria-pressed={(addHome ? destination : slot) === index}
        onClick={() => {
          if (addHome) { setDestination(index); setQuickMessage('') }
          else setSlot(slot === index ? null : index)
        }}>
        <b>{card.icon}</b><span>{card.name}</span>
      </button>)}
    </div>
    {slot === null ? navigation?.(freeze, { homeIds, setHomeSlot }) : <div className="slot-picker">
      <p>选择第 {slot + 1} 张卡片，已在首页的入口将互换位置。<button type="button" onClick={() => setSlot(null)}>取消</button></p>
      <div>{cards.map(card => {
        const position = favorites.findIndex(item => item.id === card.id)
        return <button key={card.id} type="button" title={card.href ?? card.detail} onClick={() => setHomeSlot(card.id, slot)}>
          <b>{card.icon}</b><span>{card.name}</span>{position >= 0 && <small>第 {position + 1} 位</small>}
        </button>
      })}</div>
    </div>}
    </div>
  </details>

  const active = favorites.find(card => card.id === openId)
  const close = () => setOpenId('')
  return <section className="launch-board" aria-label="常用入口卡片">
    <div className="launch-favorites" role="group" aria-label="常用卡片栏" data-count={favoriteSlots} style={columns}>
      {favorites.map(card => <div key={card.id}>{renderCard(card)}</div>)}
    </div>
    {active && <section id="home-tool-panel" key={active.id} aria-label={active.name + '面板'}>
      <header>
        <strong>{active.name}</strong>
        {active.href && <a className="icon-button" href={active.href} target="_blank" rel="noopener noreferrer"
          aria-label={'在新标签页打开' + active.name}><ExternalLink size={15} /></a>}
        <button type="button" className="icon-button" onClick={close} aria-label="收起卡片内容"><X size={16} /></button>
      </header>
      {active.href ? <iframe className="integrated-frame" title={active.name} src={active.href}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads" referrerPolicy="no-referrer" />
        : active.tool && renderTool?.(active.tool, close)}
    </section>}
  </section>
}

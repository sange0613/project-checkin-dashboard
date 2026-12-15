import { useState } from 'react'
import { defaultShortcuts, migrateAccountUrl, shortcutEntries, sortShortcuts, type Shortcut } from './ShortcutBar'

export function readShortcuts(config?: string[]): Shortcut[] {
  if (!config) return defaultShortcuts
  return config.flatMap((raw, index) => {
    try {
      const link = JSON.parse(raw) as Shortcut
      if (typeof link.label !== 'string' || typeof link.short !== 'string' || typeof link.href !== 'string') return []
      const url = new URL(link.href)
      if (!['https:', 'http:'].includes(url.protocol) || ['gogoscrum.com', 'www.gogoscrum.com'].includes(url.hostname)) return []
      return [{ ...link, ...(index >= 4 && link.pinned === undefined ? { pinned: false } : {}), href: migrateAccountUrl(link.href) }]
    } catch { return [] }
  })
}

export function ShortcutSettings({ links, onChange, order, onOrderChange, hiddenTools, onHiddenChange, homeIds, setHomeSlot }: {
  homeIds: string[]
  setHomeSlot: (id: string, index: number) => void
  links: Shortcut[]
  onChange: (links: Shortcut[]) => void
  order: string[]
  onOrderChange: (ids: string[]) => void
  hiddenTools: string[]
  onHiddenChange: (ids: string[]) => void
}) {
  const [editing, setEditing] = useState('')
  const [error, setError] = useState('')
  const entries = sortShortcuts(shortcutEntries(links), order).map(entry => {
    const index = links.findIndex(link => link.href === entry.id)
    const link = links[index]
    const visible = link ? !link.hidden && (link.pinned ?? index < 4) : !hiddenTools.includes(entry.id)
    return { ...entry, link, visible }
  })
  const shown = entries.filter(item => item.visible)
  const move = (from: number, to: number) => {
    if (!shown[from] || !shown[to] || from === to) return
    const ids = shown.map(item => item.id)
    ids.splice(to, 0, ...ids.splice(from, 1))
    let i = 0
    onOrderChange(entries.map(entry => entry.visible ? ids[i++] : entry.id))
  }
  const patch = (link: Shortcut, changes: Partial<Shortcut>) =>
    onChange(links.map(item => item === link ? { ...item, ...changes } : item))

  return <div className="nav-manager">
    <p>卡片位置和右上角开关可同时启用。取消卡片后自动补位。</p>
    <div className="nav-columns"><span>入口 · 拖动排序</span><span>首页卡片</span><span>右上角</span></div>
    <ol aria-label="管理右上角入口">
      {[...shown, ...entries.filter(item => !item.visible)].map(({ id, label, visible, link }, index) => {
        const name = link?.menuName ?? link?.label ?? label.split(' · ').at(-1)
        return <li key={id} draggable={visible && editing !== id}
          onDragStart={event => event.dataTransfer.setData('text/shortcut-order', id)}
          onDragOver={event => { if (visible) event.preventDefault() }}
          onDrop={event => {
            event.preventDefault()
            move(shown.findIndex(item => item.id === event.dataTransfer.getData('text/shortcut-order')), index)
          }}>
          <div className="nav-line">
            {link ? <input key={link.short} maxLength={1} aria-label={name + '小字'} defaultValue={link.short}
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
              onBlur={e => {
                const short = e.target.value.trim()
                if (!short) e.target.value = link.short
                else if (short !== link.short) patch(link, { short, icon: undefined })
              }} /> : <strong>{id === 'github' ? 'GH' : label[0]}</strong>}
            {link ? <button className="nav-name" title={link.href} aria-label={'编辑网址 ' + name}
              onClick={() => { setEditing(editing === id ? '' : id); setError('') }}>{name} ›</button> : <span>{name}</span>}
            {visible && <>
              <button aria-label={'前移 ' + label} disabled={!index} onClick={() => move(index, index - 1)}>↑</button>
              <button aria-label={'后移 ' + label} disabled={index === shown.length - 1} onClick={() => move(index, index + 1)}>↓</button>
            </>}
            <select aria-label={'首页卡片 ' + name} value={homeIds.indexOf(id)}
              onChange={event => setHomeSlot(id, Number(event.target.value))}>
              <option value={-1}>不显示</option>
              {homeIds.map((_, i) => <option key={i} value={i}>第 {i + 1} 张</option>)}
            </select>
            <button role="switch" aria-label={'右上角显示 ' + name} aria-checked={visible}
              onClick={() => link ? patch(link, { hidden: false, pinned: !visible })
                : onHiddenChange(visible ? [...hiddenTools, id] : hiddenTools.filter(item => item !== id))} />
          </div>
          {link && editing === id && <form className="launch-quick-add" onSubmit={event => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            const title = String(data.get('name')).trim()
            try {
              const address = String(data.get('href')).trim()
              const href = migrateAccountUrl(new URL(/^[a-z][a-z0-9+.-]*:/i.test(address) ? address : 'https://' + address).href)
              if (!title || !readShortcuts([JSON.stringify({ ...link, href })]).length ||
                links.some(item => item !== link && new URL(item.href).href === href)) throw new Error()
              patch(link, { label: title, menuName: title, href: new URL(link.href).href === href ? link.href : href })
              setEditing('')
            } catch { setError('请检查名称和网址，网址不能重复') }
          }}>
            <input name="name" aria-label="修改名称" defaultValue={name} required />
            <input name="href" aria-label="修改网址" defaultValue={id} required />
            <button type="submit">保存</button>
            <button type="button" onClick={() => {
              if (window.confirm('删除入口「' + name + '」？')) {
                onChange(links.map((item, index) => ({ ...item, pinned: item.pinned ?? index < 4 })).filter(item => item.href !== id))
                setEditing('')
              }
            }}>删除</button>
            {error && <small role="alert">{error}</small>}
          </form>}
        </li>
      })}
    </ol>
  </div>
}

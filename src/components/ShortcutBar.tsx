import { BookOpen, Github } from 'lucide-react'
import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react'
import { MoreActions } from './MoreActions'

type IntegratedToolId = 'daily' | 'wuwu' | 'time' | 'text' | 'todo' | 'thoughts'

export type Shortcut = { label: string; short: string; href: string; icon?: string; menuName?: string; hidden?: boolean; pinned?: boolean }
export const defaultShortcuts: Shortcut[] = [
  { label: '英语抄写', short: '抄', href: 'https://sange1022.github.io/english-copywork-trainer/', icon: 'book' },
  { label: 'Learn Buffett', short: '巴', href: 'https://learnbuffett.com' },
  { label: 'Munger Models', short: '芒', href: 'https://mungermodels.com' },
  { label: '公众号编辑器', short: '公', href: 'https://sange0613.github.io/xuwu-wechat-editor/', pinned: false },
  { label: '图片拼贴', short: '拼', href: 'https://sange0613.github.io/xuwu-image-collage/' },
  { label: '图片转 PDF', short: 'P', href: 'https://sange0613.github.io/image-to-pdf-studio/' },
  { label: '图片水印', short: '水', href: 'https://sange0613.github.io/image-watermark-web/' },
  { label: '配色工具', short: '色', href: 'https://sange0613.github.io/shise-palette/' },
  { label: '平面图制作', short: '彩', href: 'https://sange0613.github.io/floor-plan-maker/' },
  { label: '构', menuName: '构图工具', short: '构', href: 'https://sange1022.github.io/qf-07-9a6c3e21/' },
  { label: '间', menuName: '随机平面构成', short: '间', href: 'https://sange1022.github.io/random-planar-composition/' },
  { label: '海', menuName: '轮廓文字', short: '海', href: 'https://sange1022.github.io/contour-text-studio/?v=5787e7a' },
]

type Props = {
  onOpenIntegratedTool: (toolId: IntegratedToolId) => void
  links?: Shortcut[]
  order?: string[]
  hiddenTools?: string[]
  compact?: boolean
  actions?: { label: string; icon: ReactNode; onClick: () => void }[]
}

export function shortcutEntries(links: Shortcut[]) {
  return [
    { id: 'daily', label: '饮 · 每日卡路里' }, { id: 'wuwu', label: '物 · 物品日均成本' },
    { id: 'time', label: '时 · 时间记录' },
    { id: 'todo', label: '待 · 待办看板' },
    { id: 'text', label: '字 · 字间排版' }, { id: 'thoughts', label: '思 · 思路与目标' }, { id: 'vocabulary', label: '词 · 英语词汇学习' },
    ...links.map(link => ({ id: link.href, label: `${link.short} · ${link.label}` })), { id: 'github', label: 'GitHub' },
  ]
}
const migratedSiteNames = new Set(["xuwu-wechat-editor", "xuwu-image-collage", "image-watermark-web", "floor-plan-maker", "shise-palette", "zijian-text-layout", "wuwu", "lightpress-web", "image-to-pdf-studio", "qingdan-checklist", "daily-calorie-tracker", "project-checkin-dashboard"])
const legacySiteNames = new Set(["english-copywork-trainer", "english-vocabulary-study", "qf-07-9a6c3e21", "random-planar-composition", "contour-text-studio"])

export function migrateAccountUrl(value: string) {
  try {
    const url = new URL(value)
    if (['https:', 'http:'].includes(url.protocol) && !url.port &&
        ['sange1022.github.io', 'sange0613.github.io'].includes(url.hostname)) {
      const repository = url.pathname.split('/')[1]
      if (!migratedSiteNames.has(repository) && !legacySiteNames.has(repository)) return value
      url.protocol = 'https:'
      url.hostname = migratedSiteNames.has(repository) ? 'sange0613.github.io' : 'sange1022.github.io'
      return url.href
    }
  } catch { /* Shortcut ordering also contains non-URL identifiers. */ }
  return value.replace(/^https?:\/\/github\.com\/sange1022(?=\/|$)/, 'https://github.com/sange0613')
}

export function sortShortcuts<T extends { id: string }>(entries: T[], order: string[] = []): T[] {
  const rank = new Map(order.map((id, index) => [migrateAccountUrl(id), index]))
  return [...entries].sort((a, b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length))
}

export function ShortcutBar({ onOpenIntegratedTool, links: secondaryLinks = defaultShortcuts, order = [], hiddenTools = [], compact = false, actions = [] }: Props) {
  const primary = [
    ...(['daily', 'wuwu', 'time', 'todo'] as const).map((id, i) => ({ id, node: <button type="button" className="icon-button shortcut-character" aria-label={['每日卡路里', '物品日均成本', '时间记录', '待办看板'][i]} title={['每日卡路里', '物品日均成本', '时间记录', '待办看板'][i]} onClick={() => onOpenIntegratedTool(id)}>{['饮', '物', '时', '待'][i]}</button> })),
    { id: 'text', node: <button type="button" className="icon-button shortcut-character" aria-label="字间排版" title="字间排版 · 模板随同步码同步" onClick={() => onOpenIntegratedTool('text')}>字</button> },
    { id: 'thoughts', node: <button type="button" className="icon-button shortcut-character" aria-label="思路与目标" title="思路与目标" onClick={() => onOpenIntegratedTool('thoughts')}>思</button> },
    { id: 'vocabulary', node: <a className="icon-button shortcut-character vocabulary-shortcut" href="https://sange1022.github.io/english-vocabulary-study/" target="_blank" rel="noopener noreferrer" aria-label="词" title="英语词汇学习">词</a> },
    ...secondaryLinks.filter((link, index) => !link.hidden && (link.pinned ?? index < 4)).map(link => ({ id: link.href, node: <span className="desktop-shortcuts"><a className="icon-button shortcut-character" href={link.href} target="_blank" rel="noopener noreferrer" aria-label={link.label} title={link.label}>{link.icon === 'book' ? <BookOpen size={17} /> : link.short}</a></span> })),
    { id: 'github', node: <span className="desktop-shortcuts"><a className="icon-button" href="https://github.com/sange0613" target="_blank" rel="noopener noreferrer" aria-label="GitHub 主页" title="GitHub 主页"><Github size={17} /></a></span> },
  ]

  const shown = sortShortcuts(primary.filter(entry => !hiddenTools.includes(entry.id)
    && (!compact || entry.id === 'daily' || entry.id.startsWith('http'))), order)
  const strip = useRef<HTMLDivElement>(null)
  const previous = useRef(shown.map(entry => entry.id))
  useLayoutEffect(() => {
    const index = shown.findIndex(entry => !previous.current.includes(entry.id))
    previous.current = shown.map(entry => entry.id)
    const bar = strip.current
    const target = bar?.querySelectorAll<HTMLElement>('.icon-button')[index]
    if (!bar || !target) return
    const bounds = bar.getBoundingClientRect()
    const rect = target.getBoundingClientRect()
    if (rect.right > bounds.right) bar.scrollLeft += rect.right - bounds.right
    else if (rect.left < bounds.left) bar.scrollLeft -= bounds.left - rect.left
  }, [shown])

  return (
    <>
      <div className="nav-strip" ref={strip}>
        {shown.map(entry => <Fragment key={entry.id}>{entry.node}</Fragment>)}
      </div>
      <MoreActions label="更多工具">
        {close => <>
          {actions.map(action => <button type="button" key={action.label} onClick={() => { close(); action.onClick() }}>{action.icon}{action.label}</button>)}
          {sortShortcuts(shortcutEntries([]).filter(entry => entry.id !== 'github' && (hiddenTools.includes(entry.id) || (compact && entry.id !== 'daily'))), order).map(entry => {
            const [short, label] = entry.label.split(' · ')
            return entry.id === 'vocabulary'
              ? <a key={entry.id} href="https://sange1022.github.io/english-vocabulary-study/" target="_blank" rel="noopener noreferrer" onClick={close}><span aria-hidden="true">{short}</span>{label}</a>
              : <button type="button" key={entry.id} onClick={() => { close(); onOpenIntegratedTool(entry.id as IntegratedToolId) }}><span aria-hidden="true">{short}</span>{label}</button>
          })}
          {sortShortcuts([...secondaryLinks.filter(link => !link.hidden).map(link => ({ ...link, id: link.href })), { id: 'github', href: 'https://github.com/sange0613', short: '', label: 'GitHub 主页', icon: 'github' }], order).map(link => (
            <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" onClick={close}>
              {link.icon === 'github' ? <Github size={15} /> : <span>{link.short}</span>}{'menuName' in link ? link.menuName : link.label}
            </a>
          ))}
        </>}
      </MoreActions>
    </>
  )
}

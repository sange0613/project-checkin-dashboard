import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BookOpen, Check, ChevronLeft, ChevronRight, Circle, Dumbbell, Flower2, Settings, X } from 'lucide-react'
import { getMonthDays, getWeekPeriods, toDateKey, type DateItem } from '../domain/dateRanges'
import type { Project } from '../domain/types'
import { HabitStats } from './HabitStats'
import { CheckinCategoryBadge, type CheckinCategory } from './CheckinCategories'
import { MoreActions } from './MoreActions'
import './habitBoard.css'


type Props = {
  projects: Project[]
  checkins: Record<string, string[]>
  today: Date
  onToggle: (projectId: string, date: string) => void
  phoneMode?: boolean
  onOpenDashboard?: () => void
  onOpenSettings?: () => void
  status?: ReactNode
  categories?: () => ReactNode
  groups?: { label: string; projects: Project[] }[]
  categoryOf?: (id: string) => CheckinCategory | ''
  dailyGoals?: { name: string; projects: Project[]; startDate?: string; endDate?: string; target?: number }[]
  onEditGoals?: () => void
}

function HabitIcon({ name }: { name: string }) {
  const Icon = /健身|运动|俯卧撑|深蹲|走路/.test(name) ? Dumbbell : /阅读|读书/.test(name) ? BookOpen : /冥想/.test(name) ? Flower2 : Circle
  return <Icon size={17} aria-hidden="true" />
}

function MonthDots({ days, checked, selected, onSelect }: {
  days: DateItem[]
  checked: Set<string>
  selected: string
  onSelect?: (date: string) => void
}) {
  const offset = (days[0].date.getDay() + 6) % 7
  const Wrapper = onSelect ? 'div' : 'span'
  return <Wrapper className="habit-dots" aria-label={onSelect ? '月度日期' : undefined} aria-hidden={onSelect ? undefined : true}>
    {Array.from({ length: offset }, (_, index) => <span key={index} />)}
    {days.map(({ date, key }) => {
      const dot = <i data-done={checked.has(key)} data-selected={key === selected} />
      return onSelect
        ? <button key={key} type="button" aria-pressed={key === selected} aria-label={`${key}，${checked.has(key) ? '已打卡' : '未打卡'}`} onClick={() => onSelect(key)}>{dot}<span>{date.getDate()}</span></button>
        : <span key={key}>{dot}</span>
    })}
  </Wrapper>
}

export function HabitBoard({ projects, checkins, today, onToggle, phoneMode, onOpenDashboard, onOpenSettings, status, categories, groups, categoryOf, dailyGoals = [], onEditGoals }: Props) {
  const todayKey = toDateKey(today)
  const [dateKey, setDateKey] = useState<string>()
  const selected = dateKey ?? todayKey
  const selectedDate = new Date(`${selected}T12:00:00`)
  const [projectId, setProjectId] = useState<string>()
  const [statsOpen, setStatsOpen] = useState(false)
  const [phonePage, setPhonePage] = useState<'today' | 'history'>('today')
  const todayOnly = phoneMode && phonePage === 'today'
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const project = projects.find(item => item.id === projectId)
  const detailOpen = Boolean(project)
  const days = getMonthDays(selectedDate)
  const week = getWeekPeriods(today).at(-1)!.dateKeys
  const completed = projects.filter(item => checkins[item.id]?.includes(todayKey)).length
  const selectedCompleted = groups && selected !== todayKey ? projects.filter(item => checkins[item.id]?.includes(selected)).length : completed
  const detailDates = new Set(project ? checkins[project.id] : [])
  const goalProgress = (goal: NonNullable<Props['dailyGoals']>[number]) => {
    if (!goal) return { count: 0, total: 0 }
    const start = goal.startDate || '0000-01-01', end = goal.endDate || todayKey
    const dates = new Set<string>()
    goal.projects.forEach(item => (checkins[item.id] || []).forEach(date => { if (date >= start && date <= end) dates.add(`${item.id}:${date}`) }))
    return { count: dates.size, total: Math.max(1, Number(goal.target) || goal.projects.length) }
  }

  useEffect(() => {
    if (detailOpen && dialog.current && !dialog.current.open) dialog.current.showModal()
    else if (!detailOpen && dialog.current?.open) dialog.current.close()
  }, [detailOpen])

  function moveMonth(delta: number) {
    const year = selectedDate.getFullYear()
    const month = selectedDate.getMonth() + delta
    const last = new Date(year, month + 1, 0).getDate()
    setDateKey(toDateKey(new Date(year, month, Math.min(selectedDate.getDate(), last))))
  }

  function switchPhonePage(page: typeof phonePage) {
    if (phonePage === page) return
    setPhonePage(page)
    setDateKey(undefined)
    setStatsOpen(false)
    window.scrollTo(0, 0)
  }

  function checkButton(item: Project, dates: Set<string>) {
    const done = dates.has(selected)
    return <button type="button" className="habit-action" data-done={done} disabled={selected > todayKey} aria-pressed={done}
      aria-label={`${item.name} ${selected} ${done ? '取消打卡' : '打卡'}`} onClick={() => onToggle(item.id, selected)}>
      {done && <Check size={14} aria-hidden="true" />}{selected > todayKey ? '未到日期' : done ? '已打卡' : '打卡'}
    </button>
  }

  return <section id="habit-board" className="habit-board" aria-label="习惯看板">
    <header className="habit-heading">
      <h2>{statsOpen ? '打卡统计' : todayOnly ? '今日打卡' : phoneMode ? '打卡记录' : '习惯看板'}</h2>
      <div className="habit-heading-actions">
        {!todayOnly && <button type="button" className="habit-overview" onClick={() => setStatsOpen(open => !open)}>{statsOpen ? '返回看板' : '总览'}</button>}
        {phoneMode && <MoreActions label="更多操作" className="habit-overview habit-settings-button">
          {close => <>
            {onOpenDashboard && <button type="button" onClick={() => { close(); onOpenDashboard() }}>完整版</button>}
            {onOpenSettings && <button type="button" aria-haspopup="dialog" onClick={() => { close(); onOpenSettings() }}><Settings size={16} aria-hidden="true" />设置与同步</button>}
          </>}
        </MoreActions>}
      </div>
    </header>
    {phoneMode && <nav className="habit-phone-nav" aria-label="手机打卡页面">
      <button type="button" aria-current={phonePage === 'today' ? 'page' : undefined} onClick={() => switchPhonePage('today')}>今日</button>
      <button type="button" aria-current={phonePage === 'history' ? 'page' : undefined} onClick={() => switchPhonePage('history')}>记录</button>
      {categories?.()}
    </nav>}
    {dailyGoals.length > 0 && <section className="daily-goals" aria-label="每日三个目标">
      <div className="daily-goals-heading"><h3>每日目标</h3>{onEditGoals && <button type="button" onClick={onEditGoals}>编辑</button>}</div>
      <div className="daily-goal-circles">
        {Array.from({ length: 3 }, (_, index) => {
          const goal = dailyGoals[index]
          const progress = goalProgress(goal)
          return <div key={index} className="daily-goal-group">
            <span className="daily-goal-circle" data-done={progress.count >= progress.total}>{progress.count}/{progress.total}</span>
            <strong>{goal?.name || '未设置'}</strong>
            {goal?.projects.map(item => <button key={item.id} type="button" className="daily-goal-project" data-done={checkins[item.id]?.includes(todayKey)}
              aria-label={`${item.name} ${checkins[item.id]?.includes(todayKey) ? '取消打卡' : '打卡'}`} onClick={() => onToggle(item.id, todayKey)}>
              {checkins[item.id]?.includes(todayKey) && <Check size={13} />}<span>{item.name}</span>
            </button>)}
          </div>
        })}
      </div>
    </section>}
    {statsOpen ? <HabitStats projects={projects} checkins={checkins} today={today} /> : <>
    {groups ? <div className="habit-summary habit-compact-summary">
      <input type="date" aria-label="看板打卡日期" value={selected} max={todayKey} onChange={event => {
        const value = event.currentTarget.value
        if (value && value <= todayKey) setDateKey(value === todayKey ? undefined : value)
      }} />
      {selected !== todayKey && <button type="button" onClick={() => setDateKey(undefined)}>今天</button>}
      <div className="habit-progress"><strong>{selected === todayKey ? '今日进度' : '当日进度'}</strong><span>{selectedCompleted}/{projects.length}</span><progress aria-label={selected === todayKey ? '今日进度' : '当日进度'} value={selectedCompleted} max={Math.max(1, projects.length)} /></div>
    </div> : <>
    <div className="habit-summary">
      <div className="habit-progress"><strong>今日进度</strong><span>{completed}/{projects.length}</span><progress aria-label="今日进度" value={completed} max={Math.max(1, projects.length)} />{todayOnly && <time dateTime={todayKey}>{today.getMonth() + 1}月{today.getDate()}日</time>}</div>
      {!todayOnly && <div className="habit-week" role="group" aria-label="本周日期">
        {week.map((key, index) => <button type="button" key={key} aria-label={key} aria-current={key === todayKey ? 'date' : undefined} aria-pressed={key === selected} onClick={() => setDateKey(key === todayKey ? undefined : key)}><small>{'一二三四五六日'[index]}</small><span>{Number(key.slice(-2))}</span></button>)}
      </div>}
    </div>
    {!todayOnly && <div className="habit-month">
      <button type="button" aria-label="看板上个月" onClick={() => moveMonth(-1)}><ChevronLeft size={17} /></button>
      <span>{selectedDate.getFullYear()}年{selectedDate.getMonth() + 1}月{selectedDate.getDate()}日</span>
      <button type="button" aria-label="看板下个月" onClick={() => moveMonth(1)}><ChevronRight size={17} /></button>
      {selected !== todayKey && <button type="button" onClick={() => setDateKey(undefined)}>今天</button>}
    </div>}
    </>}
    {(groups ?? [{ label: '', projects }]).map(group => {
      const cards = group.projects.map(item => {
        const dates = new Set(checkins[item.id])
        const category = categoryOf?.(item.id)
        const label = <>{category ? <CheckinCategoryBadge category={category} /> : <span className="habit-icon"><HabitIcon name={item.name} /></span>}<strong title={item.name}>{item.name}</strong></>
        if (todayOnly || groups) {
          const day = todayOnly ? todayKey : selected
          const done = dates.has(day)
          return <button key={item.id} type="button" className="habit-card habit-tap-card" aria-pressed={done}
            disabled={day > todayKey} aria-label={`${item.name} ${day} ${done ? '取消打卡' : '打卡'}`} onClick={() => onToggle(item.id, day)}>
            <span className="habit-name">{label}</span>
            <MonthDots days={days} checked={dates} selected={day} />
            <span className="habit-tap-status" aria-hidden="true">{done ? <Check size={todayOnly ? 25 : 20} strokeWidth={2.8} /> : todayOnly ? '未打卡' : null}</span>
          </button>
        }
        return <article className="habit-card" key={item.id}>
          <button type="button" className="habit-name" aria-label={`查看 ${item.name} 的打卡详情`} onClick={event => { trigger.current = event.currentTarget; setProjectId(item.id) }}>{label}</button>
          <MonthDots days={days} checked={dates} selected={selected} />
          {checkButton(item, dates)}
        </article>
      })
      return groups ? <section className="habit-category-row" key={group.label} aria-label={group.label}>
        <h3>{group.label}<small>{group.projects.length}</small></h3>
        <div className="habit-cards" tabIndex={0} role="group" aria-label={`${group.label}习惯卡片`}>{cards}</div>
      </section> : <div className="habit-cards" key="ungrouped">{cards}</div>
    })}
    {!projects.length && <p className="habit-empty">当前没有打卡项目。可以切换分类，或在「设置与同步 → 管理分类」添加。</p>}
    </>}
    {status && <footer className="habit-phone-status">{status}</footer>}
    <dialog ref={dialog} className="habit-detail" aria-label="习惯详情" onClose={() => { setProjectId(undefined); trigger.current?.focus() }} onClick={event => {
      if (event.target !== event.currentTarget) return
      const rect = event.currentTarget.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.currentTarget.close()
    }}>
      {project && <>
        <header><h3>{project.name}</h3><button type="button" aria-label="关闭习惯详情" onClick={() => dialog.current?.close()}><X size={20} /></button></header>
        <div className="habit-month">
          <button type="button" aria-label="详情上个月" onClick={() => moveMonth(-1)}><ChevronLeft size={17} /></button>
          <span>{selectedDate.getFullYear()}年{selectedDate.getMonth() + 1}月</span>
          <button type="button" aria-label="详情下个月" onClick={() => moveMonth(1)}><ChevronRight size={17} /></button>
        </div>
        <MonthDots days={days} checked={detailDates} selected={selected} onSelect={setDateKey} />
        <p>本月 {days.filter(day => detailDates.has(day.key)).length}/{days.length} 天 · 累计 {detailDates.size} 天</p>
        <p>{selected}</p>
        {checkButton(project, detailDates)}
      </>}
    </dialog>
  </section>
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Download, ExternalLink, Moon, Plus, Search, Settings, Sun, Upload, X } from 'lucide-react'
import { EditableText } from './components/EditableText'
import { ProjectDialog } from './components/ProjectDialog'
import { ProjectGrid } from './components/ProjectGrid'
import { CheckinCategories, CheckinCategoryManager, checkinCategories, checkinCategoryKey, type CategoryFilter, type CheckinCategory } from './components/CheckinCategories'
import { TodayWork } from './components/TodayWork'
import { HabitBoard } from './components/HabitBoard'
import { DailyGoalStrip } from './components/DailyGoalStrip'
import { DailyRandomPanel } from './components/DailyRandomPanel'
import { NotDoingList } from './components/NotDoingList'
import { GoalProgress, GoalProgressSettings } from './components/GoalProgress'
import { RandomPromptManager } from './components/RandomPromptManager'
import { RandomHistory } from './components/RandomHistory'
import { ProjectStageBoard } from './components/ProjectStageBoard'
import { CheckinActivityHeatmap } from './components/CheckinActivityHeatmap'
import { SuiteSyncPanel } from './components/SuiteSyncPanel'
import { RecycleBinPanel } from './components/RecycleBinPanel'
import { captureProjectRemovals, dismissRecycled, restoreRecycledProject, type RecycleEntry } from './storage/recycleBin'
import { ShortcutBar } from './components/ShortcutBar'
import { LaunchBoard } from './components/LaunchBoard'
import { ShortcutSettings, readShortcuts } from './components/ShortcutSettings'
import { CollapsibleSection } from './components/CollapsibleSection'
import { RecoveryPanel } from './components/RecoveryPanel'
import { InstallPanel } from './components/InstallPanel'
import { saveRecovery } from './storage/recovery'
import { readConflicts } from './storage/syncConflicts'
import { eligibleRandomItems, readStageEvents, withStageEvent } from './domain/enhancements'
import { hydrateStageProject } from './domain/projectStages'
import type { AppState, Project, StageProjectDraft, ViewMode } from './domain/types'
import { toDateKey } from './domain/dateRanges'
import { exportBrowserBackup, parseFullBackup, restoreBrowserTools } from './storage/suiteBackup'
import { createLocalCheckinRepository } from './storage/localCheckinRepository'
import { useFlowlineBridge } from './hooks/useFlowlineBridge'
import { linkKey, todoProjectChoices } from './domain/flowline'
import type { FlowBinding } from './domain/flowline'
import { useSuiteSync } from '@app-sync'
import { useTodoBridge } from './hooks/useTodoBridge'
import './styles.css'

const repository = createLocalCheckinRepository(window.localStorage)
const desktopLocalOnly = import.meta.env.VITE_DESKTOP_LOCAL_ONLY === 'true'

const integratedTools = [
  { id: 'daily', label: '饮', name: '每日卡路里', url: 'https://sange0613.github.io/daily-calorie-tracker/?suite=1' },
  { id: 'wuwu', label: '物', name: '物品日均成本', url: 'https://sange0613.github.io/wuwu/' },
  { id: 'todo', label: '待', name: '待办看板', url: 'https://sange0613.github.io/todolist/?suite=1' },
  { id: 'thoughts', label: '思', name: '思路与目标', url: 'https://sange0613.github.io/thoughts-and-goals/?suite=1' },
  { id: 'flowline', label: '程', name: '项目流程管理', url: 'https://sange0613.github.io/flowline-dashboard/?dashboard=1' },
] as const

type IntegratedToolId = typeof integratedTools[number]['id']

type IntegratedToolWorkspaceProps = {
  inline?: boolean
  activeToolId: IntegratedToolId
  loadedToolIds: IntegratedToolId[]
  dataRevision: number
  syncCode: string
  onSettings: () => void
  onSelect: (toolId: IntegratedToolId) => void
  onClose: () => void
}

function IntegratedToolWorkspace({ activeToolId, loadedToolIds, dataRevision, syncCode, onSettings, onSelect, onClose, inline }: IntegratedToolWorkspaceProps) {
  const activeTool = integratedTools.find((tool) => tool.id === activeToolId) ?? integratedTools[0]
  const activeTabRef = useRef<HTMLButtonElement>(null)
  const thoughtsFrameRef = useRef<HTMLIFrameElement>(null)
  const flowlineFrameRef = useRef<HTMLIFrameElement>(null)
  const [thoughtsExpanded, setThoughtsExpanded] = useState(false)
  useEffect(() => {
    activeTabRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [activeToolId])
  useEffect(() => {
    function notebookReady(event: MessageEvent) {
      const notebook = thoughtsFrameRef.current?.contentWindow
      if (notebook && event.source === notebook && event.origin === 'https://sange0613.github.io' && event.data?.type === 'notebook-sync-ready') {
        notebook.postMessage({ type: 'project-checkin-sync-code', code: syncCode }, event.origin)
      }
    }
    window.addEventListener('message', notebookReady)
    thoughtsFrameRef.current?.contentWindow?.postMessage({ type: 'project-checkin-sync-code', code: syncCode }, 'https://sange0613.github.io')
    flowlineFrameRef.current?.contentWindow?.postMessage({ type: 'project-checkin-sync-code', code: syncCode }, 'https://sange0613.github.io')
    return () => window.removeEventListener('message', notebookReady)
  }, [syncCode])
  useEffect(() => {
    if (activeToolId !== 'thoughts') {
      setThoughtsExpanded(false)
      return
    }
    function expandThoughts(event: MessageEvent) {
      if (event.origin === 'https://sange0613.github.io' && event.source === thoughtsFrameRef.current?.contentWindow &&
        event.data?.type === 'thoughts-map-expanded' && typeof event.data.expanded === 'boolean') {
        setThoughtsExpanded(event.data.expanded)
      }
    }
    window.addEventListener('message', expandThoughts)
    return () => window.removeEventListener('message', expandThoughts)
  }, [activeToolId])

  return (
    <section className={`integrated-workspace${activeToolId === 'thoughts' && thoughtsExpanded ? ' thoughts-expanded' : ''}`} aria-label="综合工具">
      {!inline && <header className="integrated-toolbar">
        <nav className="integrated-tabs" aria-label="综合工具切换">
          {integratedTools.map((tool) => (
            <button
              type="button"
              ref={tool.id === activeToolId ? activeTabRef : undefined}
              key={`${tool.id}-${dataRevision}`}
              className={tool.id === activeToolId ? 'active' : ''}
              aria-pressed={tool.id === activeToolId}
              onClick={() => onSelect(tool.id)}
            >
              <span>{tool.label}</span>{tool.name}
            </button>
          ))}
        </nav>
        <div className="integrated-toolbar-actions">
          <button type="button" className="icon-button" aria-label="设置与同步" aria-haspopup="dialog" title="设置与同步" onClick={onSettings}><Settings size={17} aria-hidden="true" /></button>
          <a className="icon-button" href={activeTool.url} target="_blank" rel="noopener noreferrer" aria-label={`在新标签页打开${activeTool.name}`} title="在新标签页打开">
            <ExternalLink size={16} />
          </a>
          <button type="button" className="icon-button" aria-label="关闭综合工具" title="返回项目进度" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
      </header>}
      <div className="integrated-frame-stack">
        {(activeToolId === 'todo' && !loadedToolIds.includes('flowline')
          ? [...loadedToolIds, 'flowline' as const] : loadedToolIds).map((toolId) => {
          const tool = integratedTools.find((item) => item.id === toolId)
          if (!tool) return null
          return (
            <iframe
              key={tool.id}
              className="integrated-frame"
              src={tool.url}
              ref={tool.id === 'thoughts' ? thoughtsFrameRef : tool.id === 'flowline' ? flowlineFrameRef : undefined}
              onLoad={tool.id === 'thoughts' || tool.id === 'flowline' ? (event) => {
                if (tool.id === 'thoughts') setThoughtsExpanded(false)
                event.currentTarget.contentWindow?.postMessage({ type: 'project-checkin-sync-code', code: syncCode }, 'https://sange0613.github.io')
              } : undefined}
              title={tool.name}
              hidden={tool.id !== activeToolId}
            />
          )
        })}
      </div>
    </section>
  )
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
}

const phoneCheckinQuery = '(pointer: coarse) and (max-width: 600px), (pointer: coarse) and (orientation: landscape) and (max-height: 600px)'

export default function App() {
  const [phoneScreen, setPhoneScreen] = useState(() => window.matchMedia?.(phoneCheckinQuery).matches ?? false)
  const [showFullDashboard, setShowFullDashboard] = useState(false)
  useEffect(() => {
    const viewport = window.matchMedia?.(phoneCheckinQuery)
    if (!viewport) return
    const onChange = () => setPhoneScreen(viewport.matches)
    onChange()
    viewport.addEventListener?.('change', onChange)
    return () => viewport.removeEventListener?.('change', onChange)
  }, [])
  const [state, setState] = useState<AppState>(() => ({ ...repository.load(), anchorDate: new Date().toISOString() }))
  const [dialogOpen, setDialogOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const searchBoxRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchButtonRef = useRef<HTMLButtonElement>(null)
  const [dailyToolsOpen, setDailyToolsOpen] = useState(false)
  const [syncPanelVersion, setSyncPanelVersion] = useState(0)
  const settingsDialogRef = useRef<HTMLDialogElement>(null)
  const [webCheckinView, setWebCheckinView] = useState<'table' | 'habits'>('table')
  const [query, setQuery] = useState('')
  const [projectLocation, setProjectLocation] = useState<{ id: string }>()
  useEffect(() => {
    if (!projectLocation) return
    const row = document.querySelector<HTMLElement>('.project-name-cell[data-located="true"]')
    row?.focus({ preventScroll: true })
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    row?.scrollIntoView?.({ behavior: reduced ? 'instant' : 'smooth', block: 'center', inline: 'nearest' })
    const timer = window.setTimeout(() => setProjectLocation(undefined), 2500)
    return () => window.clearTimeout(timer)
  }, [projectLocation])
  useEffect(() => {
    if (!searchOpen) return
    const dismiss = (event: MouseEvent) => {
      const path = event.composedPath()
      if (path.some(node => node === searchBoxRef.current || node === searchButtonRef.current)) return
      setSearchOpen(false)
      setQuery('')
    }
    document.addEventListener('click', dismiss)
    return () => document.removeEventListener('click', dismiss)
  }, [searchOpen])
  const [projectFilter, setProjectFilter] = useState<'all' | 'unchecked' | 'archived'>('all')
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const [clock, setClock] = useState(() => Date.now())
  const [online, setOnline] = useState(navigator.onLine)
  const [conflictCount, setConflictCount] = useState(0)
  useEffect(() => {
    let active = true
    const refreshClock = () => { if (!document.hidden) setClock(Date.now()) }
    const timer = setInterval(refreshClock, 30_000)
    document.addEventListener('visibilitychange', refreshClock)
    const connection = () => setOnline(navigator.onLine)
    const conflicts = () => {
      void readConflicts().then(entries => { if (active) setConflictCount(entries.length) }).catch(() => {})
    }
    conflicts()
    window.addEventListener('online', connection); window.addEventListener('offline', connection)
    window.addEventListener('recovery-updated', conflicts)
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', refreshClock); window.removeEventListener('online', connection); window.removeEventListener('offline', connection); window.removeEventListener('recovery-updated', conflicts) }
  }, [])
  const [transferMessage, setTransferMessage] = useState('')
  const [saveError, setSaveError] = useState('')
  useEffect(() => {
    const failed = () => setSaveError('浏览器存储空间不足，部分数据或历史版本未能保存，请先导出备份。')
    window.addEventListener('checkin-storage-error', failed)
    window.addEventListener('recovery-storage-full', failed)
    return () => { window.removeEventListener('checkin-storage-error', failed); window.removeEventListener('recovery-storage-full', failed) }
  }, [])
  const [undo, setUndo] = useState<{ before: AppState; after: AppState } | null>(null)
  const hiddenTools = Array.isArray(state.preferences?.hiddenTools) ? state.preferences.hiddenTools : []
  const shortcutOrder = Array.isArray(state.preferences?.shortcutOrder) ? state.preferences.shortcutOrder : []
  useEffect(() => { if (!undo) return; const timer = setTimeout(() => setUndo(null), 12000); return () => clearTimeout(timer) }, [undo])
  const [activeToolId, setActiveToolId] = useState<IntegratedToolId | null>(null)
  const [loadedToolIds, setLoadedToolIds] = useState<IntegratedToolId[]>([])
  const importInputRef = useRef<HTMLInputElement>(null)
  const suiteSync = useSuiteSync(state, setState)
  const flowline = useFlowlineBridge(suiteSync.connectedCode)
  const todoProjects = useMemo(() => todoProjectChoices(state.stageProjects, state.preferences ?? {}, flowline),
    [state.stageProjects, state.preferences, flowline])
  useTodoBridge(suiteSync.toolDataRevision, suiteSync.message, todoProjects, suiteSync.connectedCode, flowline.status, state.stageLabels)
  const currentDay = toDateKey(new Date(clock))
  const today = useMemo(() => new Date(`${currentDay}T12:00:00`), [currentDay])
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  const [scheduleLocation,setScheduleLocation] = useState<{id:string}>()
  const taskTarget = useRef<{board:string;id:string}|null>(null)
  function locateSchedule(id:string) {
    setActiveToolId(null)
    setShowFullDashboard(true)
    setScheduleLocation({id})
  }
  useEffect(()=>{
    const receive=(event:MessageEvent)=>{
      const target=document.querySelector<HTMLIFrameElement>('iframe[title="待办看板"]')?.contentWindow
      if(!target || event.origin!=='https://sange0613.github.io' || event.source!==target)return
      if(event.data?.type==='liubai-suite:projects-ready' && taskTarget.current){
        target.postMessage({type:'liubai-suite:open-task',...taskTarget.current},event.origin)
        taskTarget.current=null
      }
      if(event.data?.type==='liubai-suite:locate'){
        const project=todoProjects.find(p=>p.id===event.data.id)
        if(project?.rowId)locateSchedule(project.rowId)
      }
    }
    window.addEventListener('message',receive)
    return ()=>window.removeEventListener('message',receive)
  },[todoProjects])
  const actualTheme = state.theme === 'system' ? (systemDark ? 'dark' : 'light') : state.theme
  const anchor = new Date(state.anchorDate)

  useEffect(() => {
    const save = () => {
      try { repository.save(state); setSaveError('') }
      catch { setSaveError('本机保存失败，请先导出备份，再检查浏览器存储空间。') }
    }
    save()
    window.addEventListener('archive-storage-migrated', save)
    return () => window.removeEventListener('archive-storage-migrated', save)
  }, [state])
  useEffect(() => { document.title = state.title }, [state.title])
  useEffect(() => { document.documentElement.dataset.theme = actualTheme }, [actualTheme])

  const update = (change: (current: AppState) => AppState) => {
    setState((current) => {
      const next = change(current)
      if (!captureProjectRemovals(current, next)) return current
      const keys = Object.keys(next) as (keyof AppState)[]
      if (keys.some((key) => key !== 'view' && key !== 'anchorDate' && JSON.stringify(current[key]) !== JSON.stringify(next[key]))) {
        const before = next.shortcutConfig && !current.shortcutConfig
          ? { ...current, shortcutConfig: readShortcuts().map((link) => JSON.stringify(link)) }
          : current
        setUndo({ before, after: next })
        saveRecovery(current, '修改前')
      }
      return next
    })
  }
  const undoLastChange = () => {
    if (!undo) return
    setState((current) => {
      saveRecovery(current, '撤销前')
      const next = { ...current }
      for (const key of Object.keys(undo.after) as (keyof AppState)[]) {
        if (JSON.stringify(undo.before[key]) !== JSON.stringify(undo.after[key]) && JSON.stringify(current[key]) === JSON.stringify(undo.after[key])) {
          Object.assign(next, { [key]: undo.before[key] })
        }
      }
      return next
    })
    setUndo(null)
  }
  const categoryOf = (id: string) => {
    const value = state.preferences?.[checkinCategoryKey(id)]
    return value === 'life' || value === 'work' ? value : ''
  }
  const matchesCategory = (project: Project) => categoryFilter === 'all' || categoryOf(project.id) === categoryFilter
  const searchTerm = query.trim().toLocaleLowerCase()
  const locateProject = (id: string) => {
    setSearchOpen(false)
    setQuery('')
    setProjectLocation({ id })
  }
  const visibleProjects = state.projects.filter((project) =>
    matchesCategory(project) &&
    (projectFilter === 'archived' ? project.archived : !project.archived) &&
    (projectFilter !== 'unchecked' || !(state.checkins[project.id] ?? []).includes(currentDay)) &&
    (!searchTerm || project.name.toLocaleLowerCase().includes(searchTerm)),
  ).sort((a, b) => Number(Boolean(state.preferences?.[`pin:${b.id}`])) - Number(Boolean(state.preferences?.[`pin:${a.id}`])))
  const setPreference = (key: string, value: string | number | boolean | string[]) => update(current => ({ ...current, preferences: { ...current.preferences, [key]: value } }))

  const setView = (view: ViewMode) => {
    setWebCheckinView('table')
    update((current) => ({ ...current, view }))
  }
  const moveMonth = (delta: number) => {
    const next = new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1)
    update((current) => ({ ...current, anchorDate: next.toISOString() }))
  }

  const createProject = (name: string, category: CheckinCategory | '') => {
    const project: Project = { id: makeId(), name, createdAt: new Date().toISOString(), archived: false }
    update((current) => ({
      ...current, projects: [...current.projects, project],
      ...(category && { preferences: { ...current.preferences, [checkinCategoryKey(project.id)]: category } }),
    }))
    if (categoryFilter !== 'all' && categoryFilter !== category) setCategoryFilter('all')
  }

  const toggleCheckin = (projectId: string, dateKey: string) => update((current) => {
    const currentDates = new Set(current.checkins[projectId] ?? [])
    currentDates.has(dateKey) ? currentDates.delete(dateKey) : currentDates.add(dateKey)
    return { ...current, checkins: { ...current.checkins, [projectId]: [...currentDates].sort() } }
  })

  const renameProject = (projectId: string, name: string) => update((current) => ({
    ...current,
    projects: current.projects.map((project) => project.id === projectId ? { ...project, name } : project),
  }))

  const updateNotDoingItem = (index: number, value: string) => update((current) => ({
    ...current,
    notDoingItems: current.notDoingItems.map((item, itemIndex) => itemIndex === index ? value.slice(0, 30) : item),
  }))

  const updateProgressTotal = (value: number) => update((current) => {
    const progressTotal = Number.isFinite(value) ? Math.max(1, Math.round(value)) : 1
    return { ...current, progressTotal, progressCurrent: Math.min(current.progressCurrent, progressTotal) }
  })

  const updateProgressCurrent = (value: number) => update((current) => ({
    ...current,
    progressCurrent: Number.isFinite(value) ? Math.min(current.progressTotal, Math.max(0, Math.round(value))) : 0,
  }))

  const deleteProject = (projectId: string) => update((current) => {
    const checkins = { ...current.checkins }
    delete checkins[projectId]
    return { ...current, projects: current.projects.filter((project) => project.id !== projectId), checkins }
  })

  const moveProject = (projectId: string, direction: -1 | 1) => update((current) => {
    const visibleIndex = visibleProjects.findIndex(project => project.id === projectId)
    const neighbor = visibleProjects[visibleIndex + direction]
    if (visibleIndex < 0 || !neighbor || Boolean(current.preferences?.[`pin:${projectId}`]) !== Boolean(current.preferences?.[`pin:${neighbor.id}`])) return current
    const index = current.projects.findIndex(project => project.id === projectId)
    const target = current.projects.findIndex(project => project.id === neighbor.id)
    if (index < 0 || target < 0) return current
    const projects = [...current.projects]
    ;[projects[index], projects[target]] = [projects[target], projects[index]]
    return { ...current, projects }
  })
  const reorderProject = (from: string, to: string) => update(current => {
    if (from === to || !current.projects.some(project => project.id === to) || Boolean(current.preferences?.[`pin:${from}`]) !== Boolean(current.preferences?.[`pin:${to}`])) return current
    const item = current.projects.find(project => project.id === from)
    if (!item) return current
    const projects = current.projects.filter(project => project.id !== from)
    projects.splice(projects.findIndex(project => project.id === to), 0, item)
    return { ...current, projects }
  })

  const monthTitle = `${anchor.getFullYear()} 年 ${anchor.getMonth() + 1} 月`
  const todayKey = toDateKey(today)
  const activeCheckinProjects = state.projects.filter(project => !project.archived)
  const todayCheckinCount = activeCheckinProjects.filter(project => state.checkins[project.id]?.includes(todayKey)).length
  const lastSyncLabel = suiteSync.lastSyncedAt
    ? Date.now() - suiteSync.lastSyncedAt < 60_000
      ? '刚刚'
      : `${Math.max(1, Math.floor((Date.now() - suiteSync.lastSyncedAt) / 60_000))} 分钟前`
    : ''
  const syncSummary = desktopLocalOnly
    ? '仅保存在当前电脑'
    : suiteSync.connectedCode && suiteSync.pendingCount > 0
    ? `${saveError ? '本机保存异常' : '本机已保存'} · ${suiteSync.pendingCount} 项修改待同步${!online ? ' · 离线' : suiteSync.status === 'syncing' ? ' · 正在同步' : suiteSync.status === 'error' ? ` · ${suiteSync.message}` : ''}`
    : !online ? '离线 · 修改已保存在本机，联网后同步'
    : suiteSync.status === 'synced'
    ? `数据已同步${lastSyncLabel ? ` · ${lastSyncLabel}` : ''}`
    : suiteSync.status === 'syncing'
      ? '有修改待上传 · 正在同步'
      : suiteSync.status === 'connecting'
        ? '正在连接'
        : suiteSync.message

  const saveRandomResult = (categoryId: AppState['randomCategories'][number]['id'], result: { itemId: string; name: string }) => update((current) => ({
    ...current,
    dailyRandomResults: {
      ...current.dailyRandomResults,
      [todayKey]: { ...current.dailyRandomResults[todayKey], [categoryId]: result },
    },
  }))

  const addRandomItem = (categoryId: AppState['randomCategories'][number]['id']) => update((current) => ({
    ...current,
    randomCategories: current.randomCategories.map((category) => category.id === categoryId
      ? { ...category, items: [...category.items, { id: makeId(), name: '新内容' }] }
      : category),
  }))

  const renameRandomItem = (categoryId: AppState['randomCategories'][number]['id'], itemId: string, name: string) => update((current) => ({
    ...current,
    randomCategories: current.randomCategories.map((category) => category.id === categoryId
      ? { ...category, items: category.items.map((item) => item.id === itemId ? { ...item, name } : item) }
      : category),
  }))

  const deleteRandomItem = (categoryId: AppState['randomCategories'][number]['id'], itemId: string) => update((current) => ({
    ...current,
    randomCategories: current.randomCategories.map((category) => category.id === categoryId && category.items.length > 1
      ? { ...category, items: category.items.filter((item) => item.id !== itemId) }
      : category),
  }))

  const addStageProject = (draft: StageProjectDraft, binding?: FlowBinding | null) => {const id=makeId();update(current=>({...current,stageProjects:[...current.stageProjects,{...draft,id,createdAt:new Date().toISOString(),modifiedAt:new Date().toISOString()}],preferences:binding?{...current.preferences,[linkKey(id)]:JSON.stringify(binding)}:current.preferences}))}

  const updateStageProject = (id: string, draft: StageProjectDraft) => update((current) => ({
    ...current,
    preferences: current.stageProjects.find(p => p.id === id) ? withStageEvent(current, current.stageProjects.find(p => p.id === id)!, { ...current.stageProjects.find(p => p.id === id)!, ...draft }) : current.preferences ?? {},
    stageProjects: current.stageProjects.map((project) => project.id === id
      ? { ...project, ...draft, modifiedAt: new Date().toISOString() }
      : project),
  }))
  const setStageProjectStage = (id: string, stageIndex: number) => update((current) => current.stageProjects.find(p => p.id === id)?.stageIndex === stageIndex ? current : ({
    ...current,
    preferences: current.stageProjects.find(p => p.id === id) ? withStageEvent(current, current.stageProjects.find(p => p.id === id)!, { ...current.stageProjects.find(p => p.id === id)!, stageIndex, taskCompleted: false }) : current.preferences ?? {},
    stageProjects: current.stageProjects.map((project) => project.id === id
      ? { ...project, stageIndex, taskCompleted: false, modifiedAt: new Date().toISOString() }
      : project),
  }))
  const deleteStageProject = (id: string) => update((current) => ({ ...current, stageProjects: current.stageProjects.filter((project) => project.id !== id) }))
  const restoreRecycled = (entry: RecycleEntry) => {
    const next = restoreRecycledProject(state, entry)
    repository.save(next)
    update(() => next)
    dismissRecycled(entry.id)
  }
  const bindFlowline = (id: string, binding: FlowBinding | null) => setPreference(linkKey(id), binding ? JSON.stringify(binding) : '')
  const renameStageBoard = (stageBoardTitle: string) => update((current) => ({ ...current, stageBoardTitle }))
  const renameStageLabels = (stageLabels: string[]) => update((current) => ({ ...current, stageLabels }))
  const toggleTheme = () => update((current) => ({ ...current, theme: actualTheme === 'dark' ? 'light' : 'dark' }))
  const openIntegratedTool = (toolId: IntegratedToolId) => {
    setLoadedToolIds((current) => current.includes(toolId) ? current : [...current, toolId])
    setActiveToolId(toolId)
  }

  const [importRevision,setImportRevision] = useState(0)
  const downloadBackup = async () => {
    try {
      const blob = new Blob([await exportBrowserBackup(state)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `项目进度备份-${toDateKey(new Date())}.json`
      link.click()
      URL.revokeObjectURL(url)
      setTransferMessage('统一备份已导出')
    } catch { setTransferMessage('导出失败：部分本机数据无法读取，请勿清除浏览器数据。') }
  }

  const loadBackup = async (file?: File) => {
    if (!file) return
    try {
      const backup = parseFullBackup(await file.text())
      if (window.confirm((backup.extra.flowline || backup.extra.thoughts ? '备份中的流程和笔记将替换本机对应内容，请先导出备份。' : '') + '导入会恢复项目看板，并合并备份中的子页面数据；保留子页面已有的更新与删除记录，不更换同步码。连接同步后会同步到其他设备。继续吗？')) {
        saveRecovery(state, '导入前')
        try { repository.save(backup.state) }
        catch {
          window.dispatchEvent(new Event('checkin-storage-error'))
          throw new Error('无法保存导入数据，请先导出备份并检查浏览器存储空间。')
        }
        try { await restoreBrowserTools(backup.tools,backup.extra) }
        catch (error) {
          try { repository.save(state) } catch { window.dispatchEvent(new Event('checkin-storage-error')) }
          throw error
        }
        setActiveToolId(null)
        setLoadedToolIds([])
        setImportRevision(n=>n+1)
        setState(backup.state)
        setTransferMessage('统一备份已导入，同步码保持不变')
      }
    } catch (error) {
      setTransferMessage(error instanceof Error ? error.message : '导入失败')
    } finally {
      if (importInputRef.current) importInputRef.current.value = ''
    }
  }

  const habitProps = {
    projects: state.projects.filter(project => !project.archived && matchesCategory(project)).sort((a, b) => Number(Boolean(state.preferences?.[`pin:${b.id}`])) - Number(Boolean(state.preferences?.[`pin:${a.id}`]))),
    checkins: state.checkins, today, onToggle: toggleCheckin, categoryOf,
    dailyGoals: (() => {
      try {
        const raw = state.preferences?.dailyGoalGroups
        const groups = typeof raw === 'string' ? JSON.parse(raw) : []
        return Array.isArray(groups) ? groups.slice(0, 3).map(group => ({
          name: typeof group?.name === 'string' ? group.name : '',
          startDate: typeof group?.startDate === 'string' ? group.startDate : '',
          endDate: typeof group?.endDate === 'string' ? group.endDate : '',
          target: Number(group?.target) || 0,
          projects: Array.isArray(group?.projectIds) ? group.projectIds.map((id: string) => state.projects.find((project: Project) => project.id === id)).filter((project: Project | undefined): project is Project => Boolean(project)) : [],
        })) : []
      } catch { return [] }
    })(),
  }
  const renderCategories = () => <CheckinCategories filter={categoryFilter} onFilter={setCategoryFilter} />
  const undoNotice = undo && <div className="undo-toast" role="status"><span>{saveError ? '修改尚未保存到本机' : '已保存修改'}</span><button onClick={undoLastChange}>撤销</button><button aria-label="关闭撤销提示" onClick={() => setUndo(null)}>×</button></div>
  function switchPhoneView(full: boolean) {
    setScheduleLocation(undefined)
    setShowFullDashboard(full)
    window.scrollTo(0, 0)
  }

  function openSettings() {
    const dialog = settingsDialogRef.current
    if (!dialog || dialog.open) return
    setDailyToolsOpen(false)
    setSyncPanelVersion(version => version + 1)
    dialog.querySelectorAll('details[open]').forEach(details => details.removeAttribute('open'))
    dialog.scrollTop = 0
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
  }

  function closeSettings() {
    const dialog = settingsDialogRef.current
    if (typeof dialog?.close === 'function') dialog.close()
    else dialog?.removeAttribute('open')
  }

  const settingsDialog = (
    <dialog ref={settingsDialogRef} className="dashboard-settings settings-drawer" aria-labelledby="dashboard-settings-title" onClick={event => {
      if (event.target !== event.currentTarget) return
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) closeSettings()
    }}>
      <header className="settings-drawer-heading"><h2 id="dashboard-settings-title">设置与同步</h2><button type="button" className="icon-button" aria-label="关闭设置" onClick={closeSettings}><X size={17} aria-hidden="true" /></button></header>
        {!desktopLocalOnly && <SuiteSyncPanel
          key={syncPanelVersion}
          code={suiteSync.codeInput}
          connected={Boolean(suiteSync.connectedCode)}
          status={suiteSync.status}
          message={suiteSync.message}
          lastSyncedAt={suiteSync.lastSyncedAt}
          pendingCount={suiteSync.pendingCount}
          onCodeChange={suiteSync.setCodeInput}
          onConnect={() => suiteSync.connect()}
          onCreate={suiteSync.createAndConnect}
          onDisconnect={suiteSync.disconnect}
        />}
        <CheckinCategoryManager key={`categories-${syncPanelVersion}`} projects={state.projects} categoryOf={categoryOf}
          onAdd={createProject} onRename={renameProject} onDelete={deleteProject}
          onCategory={(id, category) => setPreference(checkinCategoryKey(id), category)} />
        <details className="daily-goal-settings">
          <summary className="section-toggle">每日三个目标 <span>手机固定显示</span></summary>
          <p className="dashboard-usage">每个目标可以放多个打卡项目，手机会固定显示三个目标总类。</p>
          {[0, 1, 2].map(index => {
            let groups: { name: string; projectIds: string[]; startDate?: string; endDate?: string; target?: number }[] = []
            try { groups = typeof state.preferences?.dailyGoalGroups === 'string' ? JSON.parse(state.preferences.dailyGoalGroups) : [] } catch {}
            const group = groups[index] ?? { name: '', projectIds: [], startDate: '', endDate: '', target: 0 }
            const save = (nextGroup: { name: string; projectIds: string[]; startDate?: string; endDate?: string; target?: number }) => {
              const next = Array.from({ length: 3 }, (_, i) => groups[i] ?? { name: '', projectIds: [] })
              next[index] = nextGroup
              setPreference('dailyGoalGroups', JSON.stringify(next))
            }
            return <div key={index} className="daily-goal-editor">
              <input value={group.name} placeholder="目标名称" maxLength={20} onChange={event => save({ ...group, name: event.target.value })} />
              <div className="daily-goal-dates"><label>开始 <input type="date" value={group.startDate || ''} onChange={event => save({ ...group, startDate: event.target.value })} /></label><label>结束 <input type="date" value={group.endDate || ''} onChange={event => save({ ...group, endDate: event.target.value })} /></label><label>总目标 <input type="number" min="1" value={group.target || ''} onChange={event => save({ ...group, target: Number(event.target.value) || 0 })} /></label></div>
              <div className="daily-goal-project-options">
                {state.projects.filter(project => !project.archived).map(project => <label key={project.id}>
                  <input type="checkbox" checked={group.projectIds.includes(project.id)} onChange={event => save({ ...group, projectIds: event.target.checked ? [...group.projectIds, project.id] : group.projectIds.filter(id => id !== project.id) })} />
                  {project.name}
                </label>)}
              </div>
            </div>
          })}
        </details>
        <LaunchBoard key={`launch-${syncPanelVersion}`} management links={readShortcuts(state.shortcutConfig)} order={shortcutOrder}
          config={state.preferences?.launchBoard} onChange={value => setPreference('launchBoard', value)}
          navigation={(freeze, placement) => <ShortcutSettings {...placement} hiddenTools={hiddenTools} onHiddenChange={ids => setPreference("hiddenTools", ids)} links={readShortcuts(state.shortcutConfig)} order={shortcutOrder} onOrderChange={order => { freeze(); update(current => ({ ...current, preferences: { ...current.preferences, shortcutOrder: order } })) }} onChange={(links) => update((current) => ({ ...current, shortcutConfig: links.map((link) => JSON.stringify(link)) }))} />}
          onAddShortcut={(shortcut, board) => update(current => {
            const links = readShortcuts(current.shortcutConfig)
            return {
              ...current,
              shortcutConfig: [...links, shortcut].map(link => JSON.stringify(link)),
              ...(board ? { preferences: { ...current.preferences, launchBoard: board } } : {}),
            }
          })} />
        <div className="dashboard-settings-disclosures">
          <button type="button" className="section-toggle dashboard-daily-toggle" aria-expanded={dailyToolsOpen} aria-controls="dashboard-daily-tools"
            onClick={() => setDailyToolsOpen(open => !open)}>
            今日随机与不为清单 <ChevronDown size={13} aria-hidden="true" />
          </button>
          <div id="dashboard-daily-tools" className="dashboard-daily-tools" hidden={!dailyToolsOpen}>
            <h3>今日随机</h3>
            <DailyRandomPanel key={todayKey} categories={state.randomCategories} candidates={state.randomCategories.map(category => ({ ...category, items: eligibleRandomItems(category, state.dailyRandomResults, todayKey, Number(state.preferences?.randomAvoidDays ?? 7)) }))} results={state.dailyRandomResults[todayKey] ?? {}} onResult={saveRandomResult} />
            <h3>不为清单</h3>
            <div id="section-not-doing"><NotDoingList items={state.notDoingItems} onChange={updateNotDoingItem} /></div>
          </div>
        <details className="dashboard-more-settings" id="dashboard-more-settings">
        <summary className="section-toggle">更多设置<ChevronDown size={13} aria-hidden="true" /></summary>
        <p className="dashboard-usage">网页与 Windows 通用备份，包含本机已保存的流程和思路与目标。首次导出前请打开这两个页面并等待同步完成。</p>
        <div className="footer-note">
          <div className="data-transfer">
            {transferMessage && <span className="transfer-message" role="status">{transferMessage}</span>}
            <input
              ref={importInputRef}
              className="visually-hidden"
              type="file"
              accept="application/json,.json"
              onChange={(event) => loadBackup(event.target.files?.[0])}
            />
            <button aria-label="导入数据" onClick={() => importInputRef.current?.click()}><Upload size={13} />导入备份</button>
            <button aria-label="导出数据" title="统一备份：项目、流程、思路与目标、饮、清、物、时间、模板与待办（不含同步码）" onClick={downloadBackup}><Download size={13} />导出备份</button>
          </div>
        </div>
        <div className="bottom-panels">
          <RecycleBinPanel onRestore={restoreRecycled} />
          <RecoveryPanel state={state} onRestore={next => update(() => next)} />
          {!desktopLocalOnly && <InstallPanel />}
          <details className="enhancement-settings"><summary>随机规则与阶段历史</summary>
            <label>避免重复 <select aria-label="随机避免重复" value={Number(state.preferences?.randomAvoidDays ?? 7)} onChange={e => setPreference('randomAvoidDays', Number(e.target.value))}><option value={0}>仅当天一次</option><option value={7}>最近七天尽量不重复</option></select></label>
            <h3>阶段历史</h3><p>从本次更新开始记录进入阶段、任务完结及重新开启的时间，记录随同步码同步。</p>
            {readStageEvents(state).map((event, index) => <div className="recovery-row" key={`${event.at}-${index}`}>{event.name} · {event.label} · {event.action} · {new Date(event.at).toLocaleString('zh-CN')}</div>)}
          </details>
          <GoalProgressSettings current={state.progressCurrent} total={state.progressTotal} onCurrentChange={updateProgressCurrent} onTotalChange={updateProgressTotal} />
          <RandomPromptManager categories={state.randomCategories} onAdd={addRandomItem} onRename={renameRandomItem} onDelete={deleteRandomItem} />
          <RandomHistory categories={state.randomCategories} history={state.dailyRandomResults} />
          <p className="dashboard-usage">点击格子可打卡或取消。标题和项目名称可直接编辑。</p>
        </div>
        </details>
        </div>
    </dialog>
  )

  if (phoneScreen && !showFullDashboard && !activeToolId) return (
    <main className="phone-checkin">
      <TodayWork today={todayKey} state={state} flow={flowline} revision={suiteSync.toolDataRevision}
        locate={locateSchedule} openTask={(board,id)=>{taskTarget.current={board,id};openIntegratedTool('todo')}} />
      <HabitBoard {...habitProps} phoneMode onEditGoals={openSettings} onOpenDashboard={() => switchPhoneView(true)} onOpenSettings={openSettings} categories={renderCategories}
        status={saveError ? <span role="alert">{saveError} <button onClick={downloadBackup}>导出备份</button></span> : <span role="status">{syncSummary}</span>} />
      <ProjectDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onCreate={createProject} />
      {settingsDialog}
      {undoNotice}
    </main>
  )

  const themeLabel = actualTheme === 'dark' ? '切换白天模式' : '切换夜晚模式'
  const themeIcon = actualTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />
  const mobileActions = [
    { label: themeLabel, icon: themeIcon, onClick: toggleTheme },
    ...(!activeToolId ? [{ label: '设置与同步', icon: <Settings size={17} />, onClick: openSettings }] : []),
  ]

  return (
    <main className="app-shell">
      <header className="topbar">
        <EditableText value={state.title} ariaLabel="页面标题" onSave={(title) => update((current) => ({ ...current, title }))} className="page-title" />
        <nav className="view-switcher" aria-label="时间视图">
          {([['day', '每日'], ['week', '每周'], ['month', '每月']] as const).map(([mode, label]) => (
            <button key={mode} className={state.view === mode ? 'active' : ''} aria-pressed={state.view === mode} onClick={() => setView(mode)}>{label}</button>
          ))}
        </nav>
        <div className="top-actions" data-compact={phoneScreen || undefined}>
          <ShortcutBar hiddenTools={hiddenTools} compact={phoneScreen} actions={phoneScreen ? mobileActions : undefined} onOpenIntegratedTool={openIntegratedTool} links={readShortcuts(state.shortcutConfig)} order={shortcutOrder} />
          {!phoneScreen && <button className="icon-button" aria-label={themeLabel} onClick={toggleTheme}>{themeIcon}</button>}
          <div className="project-search-anchor">
            <button ref={searchButtonRef} className="icon-button" aria-expanded={searchOpen} aria-label={searchOpen && webCheckinView === 'table' ? '关闭搜索' : '搜索项目'} onClick={() => { if (searchOpen && webCheckinView === 'table') { setSearchOpen(false); setQuery('') } else { setSearchOpen(true); setWebCheckinView('table') } }}>{searchOpen && webCheckinView === 'table' ? <X size={17} /> : <Search size={17} />}</button>
            {searchOpen && (
              <div ref={searchBoxRef} className="search-bar">
                <div className="search-field">
                <Search size={16} aria-hidden="true" />
                <input ref={searchInputRef} type="search" aria-label="搜索项目" placeholder="搜索项目…" value={query} onChange={(event) => setQuery(event.target.value)} autoFocus
                  onKeyDown={event => {
                    if (event.nativeEvent.isComposing || event.keyCode === 229) return
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      setSearchOpen(false)
                      setQuery('')
                      searchButtonRef.current?.focus()
                    } else if (event.key === 'Enter' && searchTerm && visibleProjects.length === 1) {
                      event.preventDefault()
                      locateProject(visibleProjects[0].id)
                    }
                  }} />
                {query && <button type="button" className="search-clear" aria-label="清空搜索" title="清空搜索" onClick={() => { setQuery(''); searchInputRef.current?.focus() }}><X size={16} aria-hidden="true" /></button>}
                </div>
                {!!query.trim() && <ul className="project-search-results" aria-label="项目搜索结果">
                  {visibleProjects.length ? visibleProjects.map(project => <li key={project.id}>
                    <button type="button" onClick={() => locateProject(project.id)}>{project.name}</button>
                  </li>) : <li className="project-search-empty">没有匹配的项目</li>}
                </ul>}
              </div>
            )}
          </div>
          {!phoneScreen && !activeToolId && <button type="button" className="icon-button" aria-label="设置与同步" aria-haspopup="dialog" title="设置与同步" onClick={openSettings}><Settings size={17} aria-hidden="true" /></button>}
        </div>
      </header>
      {phoneScreen && !activeToolId && <nav className="phone-dashboard-switch" aria-label="手机视图切换">
        <button type="button" className="ghost-button" onClick={() => switchPhoneView(false)}>返回手机打卡</button>
      </nav>}
      {!activeToolId && <LaunchBoard key={importRevision} links={readShortcuts(state.shortcutConfig)} order={shortcutOrder}
        config={state.preferences?.launchBoard} renderTool={(id, close) => (
          <IntegratedToolWorkspace inline activeToolId={id} loadedToolIds={[id]}
            dataRevision={suiteSync.toolDataRevision} syncCode={suiteSync.connectedCode}
            onSettings={openSettings} onSelect={openIntegratedTool} onClose={close} />
        )} />}
      {activeToolId ? (
        <IntegratedToolWorkspace
          activeToolId={activeToolId}
          loadedToolIds={loadedToolIds}
          dataRevision={suiteSync.toolDataRevision}
          syncCode={suiteSync.connectedCode}
          onSettings={openSettings}
          onSelect={openIntegratedTool}
          onClose={() => setActiveToolId(null)}
        />
      ) : (
        <>
          <section className="workspace dashboard-workspace" id="dashboard-checkins" aria-label="项目打卡与总览">
        {saveError && <p className="save-error" role="alert">{saveError}<button onClick={downloadBackup}>导出备份</button></p>}

        <div className="period-toolbar">
          <div className="checkin-period-row">
            <h1 data-inactive={webCheckinView !== 'table'} aria-hidden={webCheckinView !== 'table'} inert={webCheckinView !== 'table'}>{state.view === 'day' ? monthTitle : state.view === 'week' ? '最近 12 周' : '最近 12 个月'}</h1>
            {state.view === 'day' && (
              <div className="month-navigation" data-inactive={webCheckinView !== 'table'} aria-hidden={webCheckinView !== 'table'} inert={webCheckinView !== 'table'}>
                <button className="icon-button" aria-label="上一个月" onClick={() => moveMonth(-1)}><ChevronLeft size={17} /></button>
                <button className="today-button" onClick={() => update((current) => ({ ...current, anchorDate: today.toISOString() }))}>回到本月</button>
                <button className="icon-button" aria-label="下一个月" onClick={() => moveMonth(1)}><ChevronRight size={17} /></button>
              </div>
            )}
            {state.view !== 'day' && (
              <div className="intensity-legend" data-inactive={webCheckinView !== 'table'} aria-hidden={webCheckinView !== 'table'} inert={webCheckinView !== 'table'}><span>少</span>{[0, 1, 2, 3, 4].map((level) => <i key={level} data-intensity={level} />)}<span>多</span></div>
            )}
          </div>
          <p className="period-meta" role="status" data-inactive={webCheckinView !== 'table'} aria-hidden={webCheckinView !== 'table'} inert={webCheckinView !== 'table'}><span className="sync-dot" data-pending={suiteSync.status === 'syncing' || !online} />{syncSummary}{conflictCount > 0 && <button onClick={() => { openSettings(); const panel = document.querySelector<HTMLDetailsElement>('#recovery-panel'); const settings = document.querySelector<HTMLDetailsElement>('#dashboard-more-settings'); if (panel && settings) { settings.open = true; panel.open = true; panel.scrollIntoView?.({ behavior: 'smooth' }) } }}> · {conflictCount} 项冲突待确认</button>}</p>
          <div className="checkin-toolbar-controls">
            <nav className="web-checkin-views" aria-label="网页版打卡视图">
              <span className="web-checkin-count" aria-label={`今日打卡 ${todayCheckinCount} 项，共 ${activeCheckinProjects.length} 项`} title="今日已打卡数／项目总数">{todayCheckinCount}/{activeCheckinProjects.length}</span>
              <button type="button" aria-pressed={webCheckinView === 'table'} onClick={() => setWebCheckinView('table')}>打卡表</button>
              <button type="button" aria-pressed={webCheckinView === 'habits'} onClick={() => setWebCheckinView('habits')}>习惯看板</button>
            </nav>
            {renderCategories()}
          </div>
        </div>

        <div className="checkin-view-stack">
        <div data-inactive={webCheckinView !== 'table'} aria-hidden={webCheckinView !== 'table'} inert={webCheckinView !== 'table'}>
        <div id="checkin-projects" className="project-filter" aria-label="打卡筛选">{([['all', '全部'], ['unchecked', '今天未打卡'], ['archived', '已隐藏']] as const).map(([value, label]) => <button key={value} aria-pressed={projectFilter === value} onClick={() => setProjectFilter(value)}>{label}</button>)}<DailyGoalStrip goals={habitProps.dailyGoals} checkins={state.checkins} today={todayKey} onToggle={toggleCheckin} onEdit={openSettings} /></div>
        <ProjectGrid locatedId={projectLocation?.id} view={state.view} anchor={anchor} today={today} projects={visibleProjects} checkins={state.checkins} onToggle={toggleCheckin} onRename={renameProject} onMove={moveProject} onDelete={deleteProject} pinnedIds={state.projects.filter(p => state.preferences?.[`pin:${p.id}`]).map(p => p.id)} onPin={id => setPreference(`pin:${id}`, !state.preferences?.[`pin:${id}`])} onArchive={id => update(current => ({ ...current, projects: current.projects.map(p => p.id === id ? { ...p, archived: !p.archived } : p) }))} onReorder={reorderProject} categoryOf={categoryOf} />
        {!visibleProjects.length && (
          <div className="empty-state">
            <div className="empty-mark">日</div>
            <h2>{state.projects.length ? '当前筛选下没有项目' : '从第一个项目开始'}</h2>
            <p>{state.projects.length ? '可切换“全部”或“已隐藏”查看。' : '建立项目，然后每天轻点一下。'}</p>
            {!state.projects.length && <button className="primary-button" onClick={() => setDialogOpen(true)}><Plus size={16} />添加项目</button>}
          </div>
        )}
        </div>
        <div className="web-habit-view" data-inactive={webCheckinView !== 'habits'} aria-hidden={webCheckinView !== 'habits'} inert={webCheckinView !== 'habits'}><HabitBoard {...habitProps} onEditGoals={openSettings}
          groups={([...checkinCategories, ['', '未分类']] as const).map(([id, label]) => ({
            label, projects: habitProps.projects.filter(project => categoryOf(project.id) === id),
          })).filter(group => group.projects.length > 0)} /></div>
        </div>

        <ProjectStageBoard locate={scheduleLocation}
          flowline={flowline}
          preferences={state.preferences}
          onLink={bindFlowline}
          title={state.stageBoardTitle}
          labels={state.stageLabels}
          projects={state.stageProjects}
          onTitleChange={renameStageBoard}
          onLabelsChange={renameStageLabels}
          onCreate={addStageProject}
          onUpdate={updateStageProject}
          onDelete={deleteStageProject}
          onStageChange={setStageProjectStage}
        />

        <GoalProgress current={state.progressCurrent} total={state.progressTotal} />
        <CollapsibleSection id="activity" title="打卡活动"><CheckinActivityHeatmap checkins={state.checkins} today={today} /></CollapsibleSection>
      </section>
        </>
      )}

      <ProjectDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onCreate={createProject} />
      {settingsDialog}
      {undoNotice}
    </main>
  )
}

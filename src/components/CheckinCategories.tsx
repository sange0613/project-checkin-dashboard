import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Project } from '../domain/types'
import { EditableText } from './EditableText'

export const checkinCategories = [['life', '生活类'], ['work', '工作类']] as const
export type CheckinCategory = typeof checkinCategories[number][0]
export type CategoryFilter = 'all' | CheckinCategory
export const checkinCategoryKey = (id: string) => `checkinCategory:${id}`

export function CheckinCategoryBadge({ category }: { category?: CheckinCategory | '' }) {
  return category ? <span className="checkin-category-badge" data-category={category} aria-hidden="true">{category === 'life' ? '生活' : '工作'}</span> : null
}

export function CheckinCategories({ filter, onFilter }: {
  filter: CategoryFilter
  onFilter: (filter: CategoryFilter) => void
}) {
  return <div className="checkin-categories">
    <div role="group" aria-label="打卡分类">
      {([['all', '全部分类'], ...checkinCategories] as const).map(([value, label]) =>
        <button type="button" key={value} aria-pressed={filter === value} onClick={() => onFilter(value)}>{label}</button>)}
    </div>
  </div>
}

const categoryOptions = <><option value="">未分类</option>{checkinCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</>

export function CheckinCategoryManager({ projects, categoryOf, onCategory, onAdd, onRename, onDelete }: {
  projects: Project[]
  categoryOf: (id: string) => CheckinCategory | ''
  onCategory: (id: string, category: CheckinCategory | '') => void
  onAdd: (name: string, category: CheckinCategory | '') => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
}) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [category, setCategory] = useState<CheckinCategory | ''>('')
  return <details className="category-manager">
    <summary className="section-toggle">管理分类 <span>{projects.length} 项 <ChevronDown size={13} aria-hidden="true" /></span></summary>
    <div role="group" aria-label="管理打卡项目">
      <div className="category-manager-toolbar">
        <span>点项目名称改名</span>
        <button type="button" className="category-manage-action" onClick={() => setAdding(open => !open)} aria-expanded={adding}>
          {adding ? '取消新增' : '＋ 新增打卡项目'}
        </button>
      </div>
      {adding && <form className="category-add-form" onSubmit={event => {
        event.preventDefault()
        if (!name.trim()) return
        onAdd(name.trim(), category)
        setName('')
        setCategory('')
        setAdding(false)
      }}>
        <input autoFocus aria-label="项目名称" placeholder="输入项目名称" value={name} onChange={event => setName(event.target.value)} onKeyDown={event => {
          if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault()
        }} />
        <select aria-label="项目分类" value={category} onChange={event => setCategory(event.currentTarget.value as CheckinCategory | '')}>{categoryOptions}</select>
        <button type="submit" className="primary-button" disabled={!name.trim()}>创建</button>
      </form>}
      {projects.length ? <ul className="category-manage-list" aria-label="打卡项目列表">
        {projects.map(project => <li className="category-manage-row" key={project.id}>
          <div className="category-manage-name"><CheckinCategoryBadge category={categoryOf(project.id)} /><EditableText value={project.name} ariaLabel={`修改 ${project.name} 名称`} onSave={name => onRename(project.id, name)} /></div>
          <select aria-label={`${project.name}分类`} value={categoryOf(project.id)} onChange={event => onCategory(project.id, event.currentTarget.value as CheckinCategory | '')}>{categoryOptions}</select>
          <button type="button" className="category-manage-action" aria-label={`从分类管理删除 ${project.name}`} onClick={() => {
            if (window.confirm(`删除“${project.name}”及其打卡记录？`)) onDelete(project.id)
          }}>删除</button>
        </li>)}
      </ul> : <p className="category-manager-empty">还没有打卡项目。</p>}
    </div>
  </details>
}

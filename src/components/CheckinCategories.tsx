import { useState } from 'react'
import type { Project } from '../domain/types'
import { EditableText } from './EditableText'

export const checkinCategories = [['life', '生活类'], ['work', '工作类']] as const
export type CheckinCategory = typeof checkinCategories[number][0]
export type CategoryFilter = 'all' | CheckinCategory
export const checkinCategoryKey = (id: string) => `checkinCategory:${id}`

export function CheckinCategoryBadge({ category }: { category?: CheckinCategory | '' }) {
  return category ? <span className="checkin-category-badge" data-category={category} aria-hidden="true">{category === 'life' ? '生活' : '工作'}</span> : null
}

export function CheckinCategories({ filter, onFilter, projects, categoryOf, onCategory, onAdd, onRename, onDelete }: {
  filter: CategoryFilter
  onFilter: (filter: CategoryFilter) => void
  projects?: Project[]
  categoryOf: (id: string) => CheckinCategory | ''
  onCategory: (id: string, category: CheckinCategory | '') => void
  onAdd: () => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
}) {
  const [managing, setManaging] = useState(false)
  return <div className="checkin-categories">
    <div role="group" aria-label="打卡分类">
      {([['all', '全部分类'], ...checkinCategories] as const).map(([value, label]) =>
        <button type="button" key={value} aria-pressed={filter === value} onClick={() => onFilter(value)}>{label}</button>)}
    </div>
    {projects && <details open={managing}>
      <summary onClick={event => { event.preventDefault(); setManaging(open => !open) }}>管理分类</summary>
      {managing && <div className="category-manager" role="group" aria-label="管理打卡项目">
      <button type="button" className="category-manage-action" onClick={onAdd}>＋ 新增打卡项目</button>
      {projects.length > 0 && <p>点名称改名，或选择分类。</p>}
      {projects.map(project => <div className="category-manage-row" key={project.id}>
        <div className="category-manage-name"><CheckinCategoryBadge category={categoryOf(project.id)} /><EditableText value={project.name} ariaLabel={`修改 ${project.name} 名称`} onSave={name => onRename(project.id, name)} /></div>
        <select aria-label={`${project.name}分类`} value={categoryOf(project.id)} onChange={event => onCategory(project.id, event.currentTarget.value as CheckinCategory | '')}>
          <option value="">未分类</option>
          {checkinCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button type="button" className="category-manage-action" aria-label={`从分类管理删除 ${project.name}`} onClick={() => {
          if (window.confirm(`删除“${project.name}”及其打卡记录？`)) onDelete(project.id)
        }}>删除</button>
      </div>)}
      </div>}
    </details>}
  </div>
}

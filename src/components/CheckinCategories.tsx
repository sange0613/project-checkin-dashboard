import type { Project } from '../domain/types'

export const checkinCategories = [['life', '生活类'], ['work', '工作类']] as const
export type CheckinCategory = typeof checkinCategories[number][0]
export type CategoryFilter = 'all' | CheckinCategory
export const checkinCategoryKey = (id: string) => `checkinCategory:${id}`

export function CheckinCategories({ filter, onFilter, projects, categoryOf, onCategory }: {
  filter: CategoryFilter
  onFilter: (filter: CategoryFilter) => void
  projects?: Project[]
  categoryOf: (id: string) => CheckinCategory | ''
  onCategory: (id: string, category: CheckinCategory | '') => void
}) {
  return <div className="checkin-categories">
    <div role="group" aria-label="打卡分类">
      {([['all', '全部分类'], ...checkinCategories] as const).map(([value, label]) =>
        <button type="button" key={value} aria-pressed={filter === value} onClick={() => onFilter(value)}>{label}</button>)}
    </div>
    {projects && <details>
      <summary>管理分类</summary>
      {projects.map(project => <label key={project.id}>
        <span>{project.name}</span>
        <select aria-label={`${project.name}分类`} value={categoryOf(project.id)} onChange={event => onCategory(project.id, event.currentTarget.value as CheckinCategory | '')}>
          <option value="">未分类</option>
          {checkinCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>)}
    </details>}
  </div>
}

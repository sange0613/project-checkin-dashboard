import { describe, expect, it } from 'vitest'
import {
  applySyncStateToAppState,
  createSyncStateFromAppState,
  latestSyncTimestamp,
  mergeSyncStates,
  normalizeSyncState,
  rebaseLocalSyncChanges,
  reconcileAppStateWithSyncState,
  syncStatesEqual,
} from './cloudSync'
import { createInitialState, type AppState } from './types'

function state(overrides: Partial<AppState>): AppState {
  return { ...createInitialState(), ...overrides }
}

describe('canonical cloud sync merge', () => {
  it('unions unique projects and preserves same-name projects with different IDs', () => {
    const leftState = state({
      projects: [{ id: 'project-a', name: '同名项目', createdAt: '2026-06-01', archived: false }],
    })
    const rightState = state({
      projects: [{ id: 'project-b', name: '同名项目', createdAt: '2026-06-02', archived: false }],
    })

    const merged = mergeSyncStates(
      createSyncStateFromAppState(leftState),
      createSyncStateFromAppState(rightState),
    )
    const visible = applySyncStateToAppState(leftState, merged)

    expect(visible.projects.map(({ id }) => id)).toEqual(['project-a', 'project-b'])
    expect(visible.projects.map(({ name }) => name)).toEqual(['同名项目', '同名项目'])
  })

  it('normalizes stage indices to integers within the board range', () => {
    const sync = normalizeSyncState({
      stageProjects: [
        { id: 'low', name: '低', stageIndex: -2, createdAt: '', order: 0, updatedAt: 0, updatedBy: '' },
        { id: 'high', name: '高', stageIndex: 20, createdAt: '', order: 1, updatedAt: 0, updatedBy: '' },
        { id: 'fraction', name: '小数', stageIndex: 1.5, createdAt: '', order: 2, updatedAt: 0, updatedBy: '' },
      ],
    })

    expect(sync.stageProjects.map(({ stageIndex }) => stageIndex)).toEqual([0, 20, 0])
  })

  it('keeps the migrated project details through the unified sync state', () => {
    const current = state({
      stageProjects: [{
        id: 'stage-detail',
        name: '云栖住宅',
        stageIndex: 5,
        createdAt: '2026-08-01T00:00:00.000Z',
        client: '林先生',
        location: '杭州',
        designStart: '2026-08-01',
        designEnd: '2026-11-01',
        taskStart: '2026-08-12',
        taskEnd: '2026-08-20',
        taskCompleted: true,
        note: '等待模型确认',
        modifiedAt: '2026-08-14T00:00:00.000Z',
      }],
    })

    const visible = applySyncStateToAppState(createInitialState(), createSyncStateFromAppState(current))

    expect(visible.stageProjects[0]).toEqual(current.stageProjects[0])
  })

  it('materializes all stage label positions without compacting sparse settings', () => {
    const current = createInitialState()
    const sync = normalizeSyncState({
      settings: {
        'stageLabel:2': { value: '云端第三阶段', updatedAt: 1, updatedBy: 'device-a' },
      },
    })

    const visible = applySyncStateToAppState(current, sync)

    expect(visible.stageLabels).toHaveLength(current.stageLabels.length)
    expect(visible.stageLabels[0]).toBe(current.stageLabels[0])
    expect(visible.stageLabels[1]).toBe(current.stageLabels[1])
    expect(visible.stageLabels[2]).toBe('云端第三阶段')
    expect(visible.stageLabels[14]).toBe(current.stageLabels[14])
  })

  it('syncs custom stage names beyond the default stage list', () => {
    const current = createInitialState()
    current.stageLabels = [...current.stageLabels, '竣工摄影', '案例归档']
    current.stageProjects = [{ id: 'custom-stage', name: '住宅项目', stageIndex: 22, createdAt: '2026-08-14' }]

    const visible = applySyncStateToAppState(createInitialState(), createSyncStateFromAppState(current))

    expect(visible.stageLabels).toHaveLength(23)
    expect(visible.stageLabels.slice(-2)).toEqual(['竣工摄影', '案例归档'])
    expect(visible.stageProjects[0].stageIndex).toBe(22)
  })

  it('syncs all six not-doing list entries', () => {
    const current = createInitialState()
    current.notDoingItems = ['不刷短视频', '不熬夜', '', '不冲动购物', '', '不拖延']

    const visible = applySyncStateToAppState(createInitialState(), createSyncStateFromAppState(current))

    expect(visible.notDoingItems).toEqual(current.notDoingItems)
  })

  it('merges edits to different not-doing and stage-label positions from two devices', () => {
    const base = createSyncStateFromAppState(createInitialState())
    const leftState = createInitialState()
    leftState.notDoingItems[0] = '电脑设置'
    leftState.stageLabels[0] = '电脑阶段'
    const rightState = createInitialState()
    rightState.notDoingItems[1] = '手机设置'
    rightState.stageLabels[1] = '手机阶段'
    const left = reconcileAppStateWithSyncState(base, leftState, { updatedAt: 10, updatedBy: 'computer' })
    const right = reconcileAppStateWithSyncState(base, rightState, { updatedAt: 11, updatedBy: 'phone' })

    const visible = applySyncStateToAppState(createInitialState(), mergeSyncStates(left, right))

    expect(visible.notDoingItems.slice(0, 2)).toEqual(['电脑设置', '手机设置'])
    expect(visible.stageLabels.slice(0, 2)).toEqual(['电脑阶段', '手机阶段'])
  })

  it('rebases a fresh local edit above a remote timestamp even when the local clock was behind', () => {
    const baseState = createInitialState()
    baseState.notDoingItems[0] = '原内容'
    const base = reconcileAppStateWithSyncState(
      createSyncStateFromAppState(baseState),
      baseState,
      { updatedAt: 100, updatedBy: 'computer' },
    )
    const editedState = { ...baseState, notDoingItems: ['电脑刚设置的内容', ...baseState.notDoingItems.slice(1)] }
    const localWithSlowClock = reconcileAppStateWithSyncState(base, editedState, { updatedAt: 101, updatedBy: 'computer' })
    const remoteState = { ...baseState, notDoingItems: ['另一设备旧内容', ...baseState.notDoingItems.slice(1)] }
    const remoteWithFastClock = reconcileAppStateWithSyncState(base, remoteState, { updatedAt: 9_999, updatedBy: 'phone' })

    const rebased = rebaseLocalSyncChanges(base, localWithSlowClock, remoteWithFastClock, 'computer')
    const visible = applySyncStateToAppState(editedState, mergeSyncStates(remoteWithFastClock, rebased))

    expect(visible.notDoingItems[0]).toBe('电脑刚设置的内容')
    expect(latestSyncTimestamp(rebased)).toBeGreaterThan(latestSyncTimestamp(remoteWithFastClock))
  })

  it('keeps a desktop rename alongside an offline phone note on the same project', () => {
    const state = createInitialState()
    const project = {id:'p',name:'原名',stageIndex:1,createdAt:'2026-12-01',note:'旧备注'}
    state.stageProjects=[project]
    const base=createSyncStateFromAppState(state)
    const phone=reconcileAppStateWithSyncState(base,{...state,stageProjects:[{...project,note:'新备注'}]},{updatedAt:20,updatedBy:'phone'})
    const desktop=reconcileAppStateWithSyncState(base,{...state,stageProjects:[{...project,name:'新名称'}]},{updatedAt:40,updatedBy:'desktop'})
    const merged=mergeSyncStates(desktop,rebaseLocalSyncChanges(base,phone,desktop,'phone'))
    expect(merged.stageProjects[0]).toMatchObject({name:'新名称',note:'新备注'})
  })

  it('does not treat indexed-setting migration on a stale device as a fresh edit', () => {
    const staleState = createInitialState()
    staleState.notDoingItems[0] = '旧设备内容'
    const legacy = createSyncStateFromAppState(staleState)
    delete legacy.settings['notDoingItem:0']
    legacy.settings.notDoingItems = { value: staleState.notDoingItems, updatedAt: 100, updatedBy: 'old-phone' }

    const migratedLocal = reconcileAppStateWithSyncState(legacy, staleState, { updatedAt: 300, updatedBy: 'old-phone' })
    const remote = normalizeSyncState({
      ...legacy,
      settings: {
        ...legacy.settings,
        'notDoingItem:0': { value: '电脑最新内容', updatedAt: 200, updatedBy: 'computer' },
      },
    })
    const rebased = rebaseLocalSyncChanges(legacy, migratedLocal, remote, 'old-phone')
    const visible = applySyncStateToAppState(staleState, mergeSyncStates(remote, rebased))

    expect(migratedLocal.settings['notDoingItem:0']).toEqual({ value: '旧设备内容', updatedAt: 100, updatedBy: 'old-phone' })
    expect(visible.notDoingItems[0]).toBe('电脑最新内容')
  })

  it('syncs the current and total progress values', () => {
    const current = createInitialState()
    current.progressCurrent = 37
    current.progressTotal = 80

    const visible = applySyncStateToAppState(createInitialState(), createSyncStateFromAppState(current))

    expect(visible.progressCurrent).toBe(37)
    expect(visible.progressTotal).toBe(80)
  })

  it('keeps the current theme when a sync setting is invalid', () => {
    const current = state({ theme: 'dark' })
    const sync = normalizeSyncState({
      settings: { theme: { value: 'neon', updatedAt: 1, updatedBy: 'device-a' } },
    })

    expect(applySyncStateToAppState(current, sync).theme).toBe('dark')
  })

  it('safely materializes __proto__ check-in and date keys as own properties', () => {
    const sync = normalizeSyncState({
      checkins: [{
        id: '__proto__:2026-06-22',
        projectId: '__proto__',
        dateKey: '2026-06-22',
        updatedAt: 0,
        updatedBy: '',
      }],
      randomResults: [{
        id: '__proto__:fitness',
        dateKey: '__proto__',
        categoryId: 'fitness',
        itemId: 'safe-item',
        name: '安全结果',
        updatedAt: 0,
        updatedBy: '',
      }],
    })

    const visible = applySyncStateToAppState(createInitialState(), sync)

    expect(Object.getPrototypeOf(visible.checkins)).toBe(Object.prototype)
    expect(Object.hasOwn(visible.checkins, '__proto__')).toBe(true)
    expect(visible.checkins.__proto__).toEqual(['2026-06-22'])
    expect(Object.getPrototypeOf(visible.dailyRandomResults)).toBe(Object.prototype)
    expect(Object.hasOwn(visible.dailyRandomResults, '__proto__')).toBe(true)
    expect(visible.dailyRandomResults.__proto__).toEqual({
      fitness: { itemId: 'safe-item', name: '安全结果' },
    })
  })

  it('compares normalized states and reports the latest entity, setting, or tombstone timestamp', () => {
    const left = normalizeSyncState({
      projects: [
        { id: 'b', name: '乙', createdAt: '', archived: false, order: 1, updatedAt: 3, updatedBy: 'a' },
        { id: 'a', name: '甲', createdAt: '', archived: false, order: 0, updatedAt: 2, updatedBy: 'a' },
      ],
      settings: { title: { value: '标题', updatedAt: 8, updatedBy: 'a' } },
      tombstones: { checkins: { removed: { updatedAt: 13, updatedBy: 'a' } } },
    })
    const right = normalizeSyncState({
      projects: [...left.projects].reverse(),
      settings: left.settings,
      tombstones: left.tombstones,
    })

    expect(syncStatesEqual(left, right)).toBe(true)
    expect(latestSyncTimestamp(left)).toBe(13)
  })

  it('uses canonical JSON to deterministically break equal version-stamp ties', () => {
    const left = normalizeSyncState({
      projects: [{ id: 'same', name: '甲', createdAt: '', archived: false, order: 0, updatedAt: 5, updatedBy: 'same' }],
    })
    const right = normalizeSyncState({
      projects: [{ id: 'same', name: '乙', createdAt: '', archived: false, order: 0, updatedAt: 5, updatedBy: 'same' }],
    })

    expect(mergeSyncStates(left, right)).toEqual(mergeSyncStates(right, left))
    expect(mergeSyncStates(left, right).projects[0].name).toBe('甲')
  })

  it('unions unique check-ins, prompt items, daily results, and stage projects', () => {
    const leftState = state({
      projects: [{ id: 'project-a', name: '甲', createdAt: '2026-06-01', archived: false }],
      checkins: { 'project-a': ['2026-06-20'] },
      randomCategories: [
        { id: 'fitness', name: '健身 A', items: [{ id: 'fitness-a', name: '俯卧撑' }] },
        { id: 'modeling', name: '建模', items: [] },
        { id: 'mind', name: '建脑', items: [] },
      ],
      dailyRandomResults: {
        '2026-06-20': { fitness: { itemId: 'fitness-a', name: '俯卧撑' } },
      },
      stageProjects: [{ id: 'stage-a', name: '阶段甲', stageIndex: 1, createdAt: '2026-06-01' }],
    })
    const rightState = state({
      projects: [{ id: 'project-b', name: '乙', createdAt: '2026-06-02', archived: false }],
      checkins: { 'project-b': ['2026-06-21'] },
      randomCategories: [
        { id: 'fitness', name: '健身 B', items: [{ id: 'fitness-b', name: '深蹲' }] },
        { id: 'modeling', name: '建模', items: [] },
        { id: 'mind', name: '建脑', items: [] },
      ],
      dailyRandomResults: {
        '2026-06-21': { fitness: { itemId: 'fitness-b', name: '深蹲' } },
      },
      stageProjects: [{ id: 'stage-b', name: '阶段乙', stageIndex: 2, createdAt: '2026-06-02' }],
    })

    const merged = mergeSyncStates(
      createSyncStateFromAppState(leftState),
      createSyncStateFromAppState(rightState),
    )
    const visible = applySyncStateToAppState(leftState, merged)

    expect(visible.checkins).toEqual({
      'project-a': ['2026-06-20'],
      'project-b': ['2026-06-21'],
    })
    expect(visible.randomCategories.find(({ id }) => id === 'fitness')?.items.map(({ id }) => id))
      .toEqual(['fitness-a', 'fitness-b'])
    expect(visible.dailyRandomResults).toEqual({
      '2026-06-20': { fitness: { itemId: 'fitness-a', name: '俯卧撑' } },
      '2026-06-21': { fitness: { itemId: 'fitness-b', name: '深蹲' } },
    })
    expect(visible.stageProjects.map(({ id }) => id)).toEqual(['stage-a', 'stage-b'])
  })

  it('materializes ordered collections while preserving local view and anchor date', () => {
    const current = state({ view: 'month', anchorDate: '2026-04-03T00:00:00.000Z' })
    const source = state({
      view: 'day',
      anchorDate: '2026-01-01T00:00:00.000Z',
      projects: [
        { id: 'project-z', name: '先', createdAt: '2026-06-01', archived: false },
        { id: 'project-a', name: '后', createdAt: '2026-06-02', archived: false },
      ],
      randomCategories: [
        { id: 'fitness', name: '健身', items: [{ id: 'item-z', name: '先' }, { id: 'item-a', name: '后' }] },
        { id: 'modeling', name: '建模', items: [] },
        { id: 'mind', name: '建脑', items: [] },
      ],
    })

    const visible = applySyncStateToAppState(current, createSyncStateFromAppState(source))

    expect(visible.projects.map(({ id }) => id)).toEqual(['project-z', 'project-a'])
    expect(visible.randomCategories[0].items.map(({ id }) => id)).toEqual(['item-z', 'item-a'])
    expect(visible.view).toBe('month')
    expect(visible.anchorDate).toBe('2026-04-03T00:00:00.000Z')
  })

  it('keeps project and check-in deletions when merged with an older device', () => {
    const before = state({
      projects: [{ id: 'project-a', name: '项目', createdAt: '2026-07-01', archived: false }],
      checkins: { 'project-a': ['2026-07-16'] },
    })
    const olderRemote = reconcileAppStateWithSyncState(
      createSyncStateFromAppState(before),
      before,
      { updatedAt: 10, updatedBy: 'device-old' },
    )
    const after = state({ projects: [], checkins: {} })
    const deleted = reconcileAppStateWithSyncState(
      olderRemote,
      after,
      { updatedAt: 20, updatedBy: 'device-new' },
    )
    const merged = mergeSyncStates(olderRemote, deleted)
    const visible = applySyncStateToAppState(after, merged)

    expect(visible.projects).toEqual([])
    expect(visible.checkins).toEqual({})
    expect(merged.tombstones.projects['project-a']).toEqual({ updatedAt: 20, updatedBy: 'device-new' })
    expect(merged.tombstones.checkins['project-a:2026-07-16']).toEqual({ updatedAt: 20, updatedBy: 'device-new' })
  })

  it('keeps a rapid local check-in when an older cloud snapshot arrives', () => {
    const before = state({
      projects: [{ id: 'project-a', name: '项目', createdAt: '2026-08-25', archived: false }],
      checkins: {},
    })
    const olderRemote = reconcileAppStateWithSyncState(
      createSyncStateFromAppState(before),
      before,
      { updatedAt: 10, updatedBy: 'device-old' },
    )
    const afterClick = state({
      projects: before.projects,
      checkins: { 'project-a': ['2026-08-25'] },
    })
    const pendingLocal = reconcileAppStateWithSyncState(
      olderRemote,
      afterClick,
      { updatedAt: 11, updatedBy: 'device-current' },
    )

    const visible = applySyncStateToAppState(afterClick, mergeSyncStates(olderRemote, pendingLocal))

    expect(visible.checkins).toEqual({ 'project-a': ['2026-08-25'] })
  })

  it('keeps deleted prompt items and stage projects deleted after merging', () => {
    const before = state({
      randomCategories: [
        { id: 'fitness', name: '健身', items: [{ id: 'pushup', name: '俯卧撑' }] },
        { id: 'modeling', name: '建模', items: [] },
        { id: 'mind', name: '建脑', items: [] },
      ],
      stageProjects: [{ id: 'stage-a', name: '设计项目', stageIndex: 2, createdAt: '2026-07-01' }],
    })
    const olderRemote = reconcileAppStateWithSyncState(
      createSyncStateFromAppState(before),
      before,
      { updatedAt: 10, updatedBy: 'device-old' },
    )
    const after = state({
      randomCategories: [
        { id: 'fitness', name: '健身', items: [] },
        { id: 'modeling', name: '建模', items: [] },
        { id: 'mind', name: '建脑', items: [] },
      ],
      stageProjects: [],
    })
    const deleted = reconcileAppStateWithSyncState(
      olderRemote,
      after,
      { updatedAt: 20, updatedBy: 'device-new' },
    )
    const visible = applySyncStateToAppState(after, mergeSyncStates(olderRemote, deleted))

    expect(visible.randomCategories[0].items).toEqual([])
    expect(visible.stageProjects).toEqual([])
  })
})

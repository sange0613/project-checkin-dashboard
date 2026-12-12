import { createHash, webcrypto } from 'node:crypto'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useFlowlineBridge } from './useFlowlineBridge'
import type { FlowWorkspace } from '../domain/flowline'

const code = 'SCHEDULETEST1234'
const workspace = (name: string): FlowWorkspace => ({ projects: [{ id: 'project', name, flows: [] }] })

test('shows the previous schedule before the live reader returns and replaces it with fresh data', async () => {
  const key = 'flowline.schedule-reader.' + createHash('sha256').update('project-flowline:' + code).digest('hex').slice(0, 24)
  const subscribeWorkspace = vi.fn<NonNullable<Window['FlowlineReader']>['subscribeWorkspace']>(() => () => {})
  vi.stubGlobal('crypto', webcrypto)
  window.FlowlineReader = { subscribeWorkspace }
  localStorage.setItem(key, JSON.stringify({ value: workspace('上次排期'), at: 100 }))
  try {
    const { result, rerender, unmount } = renderHook(({ syncCode }) => useFlowlineBridge(syncCode), { initialProps: { syncCode: code } })
    await waitFor(() => expect(result.current).toMatchObject({ data: workspace('上次排期'), cached: true, ready: true }))
    const callbacks = subscribeWorkspace.mock.calls[0][1]
    act(() => callbacks.data(workspace('最新排期'), { at: 200, cached: false }))
    expect(result.current).toMatchObject({ data: workspace('最新排期'), cached: false })
    rerender({ syncCode: 'DIFFERENTCODE1234' })
    expect(result.current).toMatchObject({ data: { projects: [] }, loading: true, status: '正在加载流程排期…' })
    act(() => callbacks.data(workspace('旧空间的迟到响应'), { at: 300, cached: false }))
    expect(result.current.data.projects).toEqual([])
    unmount()
  } finally {
    localStorage.removeItem(key)
    delete window.FlowlineReader
    vi.unstubAllGlobals()
  }
})

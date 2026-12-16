import { useEffect, useState, useMemo, useRef } from 'react'
import type { AppState } from '../domain/types'
import { readRecovery, saveRecovery, type RecoveryEntry } from '../storage/recovery'
import { dismissConflict, readConflicts, resolveConflict, type SyncConflict } from '../storage/syncConflicts'
import { compareConflict } from './conflictDiff'
import { createSyncStateFromAppState } from '../domain/cloudSync'
import './conflicts.css'
import { defaultShortcuts } from './ShortcutBar'

export function RecoveryPanel({ state, onRestore }: { state: AppState; onRestore: (state: AppState) => void }) {
  const [entries, setEntries] = useState<RecoveryEntry[]>([])
  const [conflicts, setConflicts] = useState<SyncConflict[]>([])
  const current = useMemo(()=>conflicts.length ? createSyncStateFromAppState(state) : null,[state,conflicts.length])
  const latest=useRef(state)
  useEffect(()=>{latest.current=state},[state])
  const [busy,setBusy]=useState(false)
  const [warning, setWarning] = useState('')
  useEffect(() => {
    let active = true
    const update = () => {
      void Promise.all([readRecovery(), readConflicts()]).then(([nextEntries, nextConflicts]) => {
        if (!active) return
        setEntries(nextEntries)
        setConflicts(nextConflicts)
        setWarning('')
      }).catch(() => { if (active) setWarning('暂时无法读取本机历史与冲突。') })
    }
    const full = () => setWarning('浏览器存储空间不足，历史版本未能保存，请先导出数据。')
    window.addEventListener('recovery-updated', update)
    window.addEventListener('recovery-storage-full', full)
    update()
    return () => { active = false; window.removeEventListener('recovery-updated', update); window.removeEventListener('recovery-storage-full', full) }
  }, [])
  return <details className="recovery-panel" id="recovery-panel">
    <summary>历史与冲突{conflicts.length > 0 ? ` · ${conflicts.length} 项待确认` : ''}</summary>
    <p>最近 10 个项目看板版本保存在本机浏览器，不含子页面数据或同步码。备份各子页面请使用页面底部的“导出”。恢复历史版本会作为新修改同步到其他设备。</p>
    {warning && <p role="alert">{warning}</p>}
    <button onClick={() => saveRecovery(state, '手动快照')}>保存当前版本</button>
    {current && <p>本机和另一设备是发生冲突时的记录。当前内容正确时，选择「保留当前」只会移除这条提醒。</p>}
    {current && conflicts.map((conflict,index) => {
      const {title,rows}=compareConflict(conflict,current,state)
      async function choose(side:'local'|'remote'){
        const version=side==='local'?'当时本机':'当时另一设备'
        if(!window.confirm('将「'+title+'」整项替换为'+version+'的版本，并同步到其他设备。当前看板会先备份，继续吗？'))return
        setBusy(true)
        try {
          if(!await saveRecovery(state,'解决冲突前')){setWarning('备份失败，未修改当前数据。');return}
          if(latest.current!==state){setWarning('数据刚刚更新，请重新核对差异。');return}
          onRestore(resolveConflict(state,conflict,side))
          await dismissConflict(conflict.id)
        }finally{setBusy(false)}
      }
      return <details key={conflict.id} className="conflict-item" open={index===0}>
        <summary>{title} · {rows.length?rows.length+' 处不同':'显示内容一致'}</summary>
        <small>发现于 {new Date(conflict.at).toLocaleString('zh-CN')}</small>
        {rows.map(row=><div className="conflict-field" key={row.field}>
          <strong>{row.field}</strong>
          {row.values.map((v,i)=><div key={i}><span>{['当前使用','当时本机','另一设备'][i]}</span><b>{v||'空白'}</b></div>)}
        </div>)}
        <details className="conflict-raw"><summary>查看原始记录</summary><pre>{JSON.stringify({本机:conflict.local,另一设备:conflict.remote},null,2)}</pre></details>
        <div className="conflict-actions">
          <button disabled={busy} onClick={()=>void dismissConflict(conflict.id)}>保留当前</button>
          <button disabled={busy} onClick={()=>void choose('local')}>采用本机</button>
          <button disabled={busy} onClick={()=>void choose('remote')}>采用另一设备</button>
        </div>
      </details>
    })}
    {entries.map(entry => <div className="recovery-row" key={entry.id}>
      <span>{new Date(entry.at).toLocaleString('zh-CN')} · {entry.reason} · {entry.state.projects.length} 个打卡项目</span>
      <button onClick={async () => { if (window.confirm('恢复这个版本会替换当前看板内容并同步到其他设备，当前内容将先备份。继续吗？') && await saveRecovery(state, '恢复前')) {
        onRestore({ ...entry.state,
          preferences: { ...Object.fromEntries(Object.keys(state.preferences ?? {}).map(key => [key, key === 'randomAvoidDays' ? 7 : false])), ...entry.state.preferences },
          shortcutConfig: entry.state.shortcutConfig ?? defaultShortcuts.map(link => JSON.stringify(link)),
          view: state.view, anchorDate: state.anchorDate })
      } }}>恢复</button>
    </div>)}
    {!entries.length && <p>尚无历史版本，修改或同步前将自动保存。</p>}
  </details>
}

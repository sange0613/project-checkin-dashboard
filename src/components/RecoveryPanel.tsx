import { useEffect, useState, useMemo, useRef } from 'react'
import type { AppState } from '../domain/types'
import { readRecovery, saveRecovery, type RecoveryEntry } from '../storage/recovery'
import { dismissConflict, readConflicts, resolveConflict, type SyncConflict } from '../storage/syncConflicts'
import { compareConflict } from './conflictDiff'
import { createSyncStateFromAppState } from '../domain/cloudSync'
import './conflicts.css'
import { defaultShortcuts } from './ShortcutBar'
import { readTodoIssues, resolveTodoIssue, todoHistory, type TodoConflict } from '../sync/todoGuard'

function readable(value:TodoConflict['local']){
  if(!Array.isArray(value))return String(value??'')||'空白'
  return value.map(v=>{try{const pair=JSON.parse(v);if(Array.isArray(pair))return pair[1]}catch{ /* plain tag */ }return v}).join('、')||'无'
}

export function RecoveryPanel({ state, onRestore }: { state: AppState; onRestore: (state: AppState) => void }) {
  const [entries, setEntries] = useState<RecoveryEntry[]>([])
  const [todos,setTodos]=useState<TodoConflict[]>([])
  const [history,setHistory]=useState<Awaited<ReturnType<typeof todoHistory>>>([])
  const [conflicts, setConflicts] = useState<SyncConflict[]>([])
  const current = useMemo(()=>conflicts.length ? createSyncStateFromAppState(state) : null,[state,conflicts.length])
  const latest=useRef(state)
  useEffect(()=>{latest.current=state},[state])
  const [busy,setBusy]=useState(false)
  const [warning, setWarning] = useState('')
  useEffect(() => {
    let active = true
    const update = () => {
      void Promise.all([readRecovery(), readConflicts(),readTodoIssues(),todoHistory()]).then(([nextEntries, nextConflicts,issues,versions]) => {
        if (!active) return
        setTodos(issues)
        setHistory(versions)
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
    <summary>历史与冲突{conflicts.length+todos.length > 0 ? ` · ${conflicts.length+todos.length} 项待确认` : ''}</summary>
    {warning && <p role="alert">{warning}</p>}
    <button onClick={() => saveRecovery(state, '手动快照')}>保存当前版本</button>
    {todos.map(issue=><details key={issue.id} className="conflict-item">
      <summary>待办 · {issue.label}</summary>
      <p>当时本机：{readable(issue.local)}</p><p>合并后：{readable(issue.remote)}</p>
      <div className="conflict-actions">{[false,true].map(mine=><button key={String(mine)} disabled={busy} onClick={async()=>{
        if(mine&&!confirm('采用这项本机修改并同步到其他设备？'))return
        setBusy(true)
        try{await resolveTodoIssue(issue,mine)}catch(e){setWarning(e instanceof Error?e.message:'无法处理冲突')}finally{setBusy(false)}
      }}>{mine?'采用本机':'保留当前'}</button>)}</div>
    </details>)}
    {history.length>0&&<details><summary>待办同步前备份</summary>
      {history.map(item=><button key={item.id} onClick={()=>{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([JSON.stringify({version:3,...item.workspace})],{type:'application/json'}))
        a.download='待办备份-'+item.at+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
      }}>导出 {new Date(item.at).toLocaleString('zh-CN')}</button>)}
    </details>}
    {current && <p>本机和另一设备是发生冲突时的记录。当前内容正确时，选择「保留当前」只会移除这条提醒。</p>}
    {current && conflicts.map((conflict,index) => {
      const {title,rows}=compareConflict(conflict,current,state)
      async function choose(side:'local'|'remote'){
        const version=side==='local'?'当时本机':'当时另一设备'
        if(!window.confirm('将「'+title+'」'+(conflict.fields?'的冲突字段':'整项')+'替换为'+version+'的版本，并同步到其他设备。当前看板会先备份，继续吗？'))return
        setBusy(true)
        try {
          if(!await saveRecovery(state,'解决冲突前')){setWarning('备份失败，未修改当前数据。');return}
          if(latest.current!==state){setWarning('数据刚刚更新，请重新核对差异。');return}
          onRestore(resolveConflict(state,conflict,side))
          await dismissConflict(conflict.id)
        }catch(error){setWarning(error instanceof Error?error.message:'请重新核对冲突')}finally{setBusy(false)}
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

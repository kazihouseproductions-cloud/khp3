'use client'
import { useState } from 'react'
import { Bookmark, Check, CheckCheck, PencilLine } from 'lucide-react'
import type * as Y from 'yjs'
import {blockCuts} from './revisions'
import { getRows, orderedBlocks } from './model'
import { scanScript, fixFinding, corrections, ruleNames, reviewBookmarks, toggleBookmark, type Rule } from './review'

export default function Review({doc, readOnly, activeId, onJump}: {doc: Y.Doc; readOnly: boolean; activeId: string; onJump: (id: string) => void}) {
  const [tab, setTab] = useState('Format assistant'), [ignored, setIgnored] = useState<string[]>([])
  const [disabled, setDisabled] = useState<Rule[]>([]), [notice, setNotice] = useState('')
  const all = orderedBlocks(doc), bookmarks = reviewBookmarks(doc)
  const findings = scanScript(doc).filter(f => !disabled.includes(f.rule))
  const issueKey = (f: typeof findings[number]) => [f.id, f.rule, f.text].join('|')
  const visible = findings.filter(f => !ignored.includes(issueKey(f)))
  const counts = { words: 0, dialogue: 0, scenes: 0, characters: new Set<string>() }
  const sceneWords: {id:string; title:string; words:number}[] = []
  for (const b of all) {
    const value = b.get('text').toString().trim(), qty = value ? value.split(/\s+/u).length : 0
    const kind = b.get('type')
    if (kind === 'Scene Heading') { counts.scenes++; sceneWords.push({ id:b.get('id'), title:value || 'Untitled scene', words:0 }) }
    if (sceneWords.length) sceneWords[sceneWords.length-1].words += qty
    if (kind === 'Character' && value) counts.characters.add(value.replace(/\s*\([^()]*\)/g, '').trim().toUpperCase())
    if (kind === 'Dialogue') counts.dialogue += qty
    counts.words += qty
  }
  const highest = Math.max(1, ...sceneWords.map(s => s.words))
  const marked = all.filter(b => bookmarks.has(b.get('id')))
  const [authorFilter,filterAuthor]=useState('')
  const revised=all.map(b=>{
    const entries:{writer:string;name:string;color:string;body:string;cut:boolean}[]=[]
    for(const r of b.get('text').toDelta()){
      const a=r.attributes
      if(a?.revisionColor)entries.push({writer:String(a.revisionWriter||'legacy'),name:String(a.revisionAuthor||'Unattributed revision'),color:String(a.revisionColor),body:r.insert,cut:false})
    }
    for(const c of blockCuts(b))entries.push({writer:c.id,name:c.name,color:c.color,body:c.body,cut:true})
    return {b,entries}
  }).filter(r=>r.entries.length)
  const authors=new Map(revised.flatMap(row=>row.entries.map(e=>[e.writer,e.name] as const)))
  return <div className="review">
    <div className="tp-tabs review-tabs" role="group" aria-label="Review tools">{['Format assistant','Bookmarks','Revisions','Writing stats'].map(t =>
      <button key={t} aria-pressed={t===tab} onClick={() => { setTab(t); setNotice('') }}>{t}</button>)}</div>
    {tab === 'Format assistant' && <>
      <div className="review-heading"><div><h3>Format assistant</h3><p>{visible.length ? visible.length + (visible.length === 1 ? ' passage to review' : ' passages to review') : 'No issues in the selected checks.'}</p></div>
        {ignored.length > 0 && <button className="tp-secondary" onClick={() => { setIgnored([]); setNotice('') }}>Show ignored</button>}</div>
      <details className="review-options"><summary>Checks</summary>{(Object.keys(ruleNames) as Rule[]).map(rule =>
        <label key={rule}><input type="checkbox" checked={!disabled.includes(rule)} onChange={() => setDisabled(v => v.includes(rule) ? v.filter(r=>r!==rule) : [...v,rule])}/>{ruleNames[rule]}</label>)}</details>
      {!visible.length && <div className="review-clear"><CheckCheck size={20}/>Format check complete</div>}
      {visible.map(f => <article className="review-card" key={issueKey(f)}>
        <small>{f.scene}</small><h4>{ruleNames[f.rule]}</h4><p>{f.text || '(' + f.type + ')'}</p>
        <div className="tp-actions"><button className="tp-secondary" onClick={() => onJump(f.id)}>Go to passage</button>
          {!readOnly && <button className="tp-primary" onClick={() => { const id = fixFinding(doc, f); setNotice('Correction applied'); if (id) onJump(id) }}>{corrections[f.rule]}</button>}
          <button className="tp-link" onClick={() => setIgnored(v => [...v, issueKey(f)])}>Ignore</button></div>
      </article>)}
    </>}
    {tab === 'Bookmarks' && <>
      <div className="review-heading"><div><h3>Bookmarks</h3><p>{marked.length} marked passages</p></div>
        {!readOnly && activeId && <button className="tp-secondary" onClick={() => toggleBookmark(doc,activeId)}><Bookmark size={14}/>{bookmarks.has(activeId) ? 'Unmark current' : 'Mark current passage'}</button>}</div>
      {marked.map(b => <article className="review-card" key={b.get('id')}><small>{b.get('type')}</small><p>{b.get('text').toString() || 'Empty paragraph'}</p>
        <div className="tp-actions"><button className="tp-secondary" onClick={() => onJump(b.get('id'))}>Go to passage</button>
        {!readOnly && <button className="tp-link" onClick={() => bookmarks.delete(b.get('id'))}>Remove bookmark</button>}</div></article>)}
    </>}
    {tab==='Revisions' && <><div className="review-heading"><h3>Revised passages</h3><label>Writer <select aria-label="Filter revisions by writer" value={authorFilter} onChange={e=>filterAuthor(e.target.value)}><option value="">All writers</option>{[...authors].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></div>
      {!revised.length&&<p>No revisions yet.</p>}
      {revised.map(({b,entries})=>{const shown=entries.filter(e=>!authorFilter||e.writer===authorFilter);return shown.length>0&&<article className="review-card" key={b.get('id')}><small>{b.get('type')}</small>
        {shown.map((e,i)=><p key={i}><small>{e.name} · {e.cut?'Removed':'Added'}</small><br/>{e.cut?<del style={{color:e.color}}>{e.body}</del>:<span style={{color:e.color}}>{e.body}</span>}</p>)}
        <button className="tp-secondary" onClick={()=>onJump(b.get('id'))}>Open passage</button></article>})}</>}
    {tab === 'Writing stats' && <><div className="review-heading"><h3>Writing stats</h3></div><div className="review-stats">
      {Object.entries({'Words':counts.words,'Scenes':counts.scenes,'Speaking characters':counts.characters.size,'Dialogue words':counts.dialogue}).map(([label,value]) =>
        <div key={label}><strong>{value.toLocaleString()}</strong><small>{label}</small></div>)}</div>
      <h4>Words per scene</h4><div className="scene-lengths">{sceneWords.map((s,i) => <button key={s.id} onClick={() => onJump(s.id)}><span>{i+1}. {s.title}</span>
        <div><i style={{width:(s.words/highest*100)+'%'}}/></div><strong>{s.words}</strong></button>)}</div></>}
    {notice && <p role="status"><Check size={13}/> {notice}</p>}
  </div>
}

export function VersionComparison({before, after}: {before: Y.Doc; after: Y.Doc}) {
  const old = getRows(before), current = getRows(after)
  const prior = new Map(old.map(r => [r.id,r])), now = new Map(current.map(r => [r.id,r]))
  const changes = current.flatMap(row => {
    const prev = prior.get(row.id)
    if (prev?.text === row.text && prev.type === row.type) return []
    return [{ id: row.id, label: prev ? 'Changed' : 'Added', type:row.type, old:prev?.text, text:row.text }]
  })
  for (const row of old) if (!now.has(row.id)) changes.push({id:row.id,label:'Removed',type:row.type,old:row.text,text:''})
  const oldOrder = old.filter(r=>now.has(r.id)).map(r=>r.id).join('|')
  const reordered = oldOrder !== current.filter(r=>prior.has(r.id)).map(r=>r.id).join('|')
  return <div className="version-compare"><p>{changes.length} paragraph changes{reordered ? ' · Paragraph order changed' : ''}.</p>
    {changes.map(c => <article key={c.id} className="review-card"><small>{c.label} · {c.type}</small>{c.old !== undefined && <p><del>{c.old}</del></p>}{c.label!=='Removed' && <p><ins>{c.text}</ins></p>}</article>)}</div>
}

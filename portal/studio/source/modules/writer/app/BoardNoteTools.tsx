import {Bold,Italic,List,Check} from 'lucide-react'
import {projectPlacements,updateBoardText} from './projectBoard'
import {editorOrigin} from './model'
export function BoardNoteTools({doc,card,done}){
 const row=projectPlacements(doc).get(card.id)
 const format=row?.get('typography')||{}
 function patch(patch){doc.transact(()=>row?.set('typography',{...format,...patch}),editorOrigin)}
 return <div className="pm-note-tools" data-board-control="">
 <select title="Typeface" aria-label="Typeface" value={format.fontFamily||'system-ui'} onChange={e=>patch({fontFamily:e.target.value})}>
 {['system-ui','Georgia','monospace','cursive'].map((n,i)=><option key={n} value={n}>{['Sans','Serif','Mono','Script'][i]}</option>)}</select>
 <select aria-label="Size" value={format.fontSize||14} onChange={e=>patch({fontSize:Number(e.target.value)})}>
 {[12,14,16,20,24,32,42].map(n=><option key={n}>{n}</option>)}</select>
 <button type="button" title="Bold" aria-pressed={format.fontWeight===700} onClick={()=>patch({fontWeight:format.fontWeight===700?400:700})}><Bold size={13}/></button>
 <button type="button" title="Italic" aria-pressed={format.fontStyle==='italic'} onClick={()=>patch({fontStyle:format.fontStyle==='italic'?'normal':'italic'})}><Italic size={13}/></button>
 <button type="button" title="Bullet list" onClick={e=>{
  const el=e.currentTarget.closest('.pm-note-title')?.querySelector('textarea')
  const text=card.text,lines=text.split('\n'),remove=lines.every(line=>line.startsWith('• '))
  updateBoardText(doc,card.id,lines.map(line=>remove?line.slice(2):line.startsWith('• ')?line:'• '+line).join('\n'))
  el?.focus()
 }}><List size={13}/></button>
 <input type="color" title="Note color" aria-label="Note color" value={row?.get('fill')||'#fff8dd'} onChange={e=>row?.set('fill',e.target.value)}/>
 <input type="color" title="Text color" aria-label="Text color" value={format.color||'#283632'} onChange={e=>patch({color:e.target.value})}/>
 <button type="button" title="Done" onClick={done}><Check size={14}/></button>
 </div>
}

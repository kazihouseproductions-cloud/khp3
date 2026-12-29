'use client'
import type {ReactNode,RefObject} from 'react'
import {Bold,Italic,Underline,Highlighter,Undo2,Redo2,MessageSquare} from 'lucide-react'
import type * as Y from 'yjs'
import type {PaperHandle,PaperProps} from './Paper'
import type {PassagePopup} from './PassageActions'
import type {FeedbackRequest} from './feedback'
import {blocksOf,paragraphTypes} from './model'

export type BoardWriting=Pick<PaperProps,'spelling'|'undoManager'|'onActive'|'activeId'|'guessSpeaker'|'revision'|'tagger'|'people'> & {
  pane:string; tools:ReactNode; feedback?:ReactNode; onFeedback:(request:FeedbackRequest)=>void
  onCompose:()=>void; onHighlight?:()=>void; onMenu:(popup:PassagePopup)=>void
}
export function DepartmentWritingTools({doc,settings,editor,readOnly}:{doc:Y.Doc;settings:BoardWriting;editor:RefObject<PaperHandle|null>;readOnly:boolean}){
  const block=blocksOf(doc).toArray().find(b=>b.get('id')===settings.activeId)
  const type=block?.get('type')||'Scene Heading'
  const disabled=readOnly||!block||!!settings.tagger
  return <div className="dept-writing-tools" role="toolbar" aria-label="Department screenplay tools">
    {settings.tools}
    {!readOnly&&<><select aria-label="Screenplay element" disabled={disabled} value={type}
      onChange={e=>{if(block)editor.current?.changeType(block.get('id'),e.target.value)}}>
      {[...new Set<string>([...paragraphTypes,type])].map(t=><option key={t}>{t}</option>)}
    </select><div role="group" aria-label="Text formatting">
      {([{mark:'bold',Icon:Bold,label:'Bold'},{mark:'italic',Icon:Italic,label:'Italic'},{mark:'underline',Icon:Underline,label:'Underline'}] as const).map(({mark,Icon,label})=>
        <button type="button" key={mark} aria-label={label} title={label} disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>editor.current?.format(mark)}><Icon size={15}/></button>)}
      {settings.onHighlight&&<button type="button" aria-label="Highlight passage" title="Highlight passage" disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={settings.onHighlight}><Highlighter size={15} aria-hidden/></button>}
    </div><div role="group" aria-label="Undo and redo">
      <button type="button" aria-label="Undo" title="Undo" disabled={!settings.undoManager?.canUndo()} onMouseDown={e=>e.preventDefault()} onClick={()=>editor.current?.undo()}><Undo2 size={15}/></button>
      <button type="button" aria-label="Redo" title="Redo" disabled={!settings.undoManager?.canRedo()} onMouseDown={e=>e.preventDefault()} onClick={()=>editor.current?.redo()}><Redo2 size={15}/></button>
    </div><button type="button" disabled={!block} aria-label="Comment on passage" title="Comment on passage" onMouseDown={e=>e.preventDefault()} onClick={settings.onCompose}><MessageSquare size={15}/></button></>}
  </div>
}

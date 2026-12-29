'use client'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {FolderOutput,ScanLine,ScanEye,ArrowUpRight,ChevronsLeft,ChevronsRight,Ellipsis,Folder,Link2,Unlink2,X} from 'lucide-react'
import type * as Y from 'yjs'
import {createBoardShortcut,folderChain,folderTitle,type BoardPlacement} from './projectBoard'
import {detachBoardCard,editFrozenEntry,frozenCard,previewMembers,type PreviewMember} from './boardShortcuts'
import {writeBoardDrag} from './projectBoardDrag'
import {BoardNoteDescription} from './BoardNoteDescription'
import './boardShortcuts.css'

type Controls={released?:boolean;release?:()=>void;cutout?:()=>void;doc:Y.Doc;card:BoardPlacement;source:BoardPlacement;cards:BoardPlacement[];titles:Map<string,string>;name:string;readOnly:boolean;expandable:boolean;expanded:boolean;toggle:()=>void;select:(id:string)=>void;isolate:(action:()=>void)=>void}
export function BoardShortcutControls({released,release,cutout,doc,card,source,cards,titles,name,readOnly,expandable,expanded,toggle,select,isolate}:Controls){
  const [menu,setMenu]=useState<{left:number;top:number}|null>(null),[destination,choose]=useState(card.folder),[error,setError]=useState('')
  const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null),canShare=source.kind==='list'||source.kind==='folder'
  function close(){setMenu(null);setError('')}
  useEffect(()=>{
    if(!menu)return
    const outside=(e:Event)=>{if(!panel.current?.contains(e.target as Node)&&!trigger.current?.contains(e.target as Node))close()}
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();close();trigger.current?.focus()}}
    const reposition=()=>close()
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true);window.addEventListener('resize',reposition)
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true);window.removeEventListener('resize',reposition)}
  },[menu])
  useLayoutEffect(()=>{if(menu)panel.current?.querySelector<HTMLElement>('select,button')?.focus({preventScroll:true})},[menu])
  return <>{release&&<button type="button" title={released?'Collapse contents':'Propagate contents beside folder'} aria-label={(released?'Collapse ':'Release ')+name} onClick={release}><FolderOutput size={14}/></button>}{expandable&&<button type="button" aria-label={(expanded?'Close preview of ':'Preview ')+name} title={expanded?'Close preview':'Preview contents'} aria-expanded={expanded} onClick={toggle}>{expanded?<X size={14}/>:<ScanEye size={14}/>}</button>}
    {cutout&&<button type="button" title="Remove background" aria-label={'Remove background from '+name} onClick={cutout}><ScanLine size={14}/></button>}
    {!readOnly&&<button type="button" ref={trigger} aria-label={'Placement options for '+name} title="Placement options" aria-haspopup="dialog" aria-expanded={!!menu} onClick={()=>{
      if(menu){close();return}const bounds=trigger.current!.getBoundingClientRect();choose(card.folder);setMenu({left:Math.max(6,Math.min(bounds.left,window.innerWidth-245)),top:Math.max(6,Math.min(bounds.bottom+4,window.innerHeight-190))})
    }}><Ellipsis size={15}/></button>}
    {menu&&createPortal(<div role="dialog" aria-label={'Placement options for '+name} className="board-shortcut-options" ref={panel} style={menu} data-board-control="" onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()}>
      {release&&<button onClick={()=>{release();close()}}>{released?'Collapse contents':'Propagate contents beside folder'}</button>}
      {canShare&&<><label>Shortcut destination<select value={destination} onChange={e=>{choose(e.target.value);setError('')}}><option value="">Moodboard</option>{cards.filter(f=>f.kind==='folder'&&!folderChain(cards,f.id).some(parent=>parent.id===source.id)).map(f=><option value={f.id} key={f.id}>{folderChain(cards,f.id).map(p=>folderTitle(p,titles,doc)).join(' / ')}</option>)}</select></label>
        <button type="button" draggable title="Create or drag a shortcut onto another board" onDragStart={e=>{e.stopPropagation();writeBoardDrag(e.dataTransfer,{key:'@shortcut',ids:[source.id]},doc)}} onClick={()=>{let id='';isolate(()=>{id=createBoardShortcut(doc,source.id,destination)});if(!id){setError('Choose a folder outside this group.');return}if(destination===card.folder)select(id);close()}}><Link2 size={14}/>Create shortcut</button></>}
      <button type="button" onClick={()=>{let id='';isolate(()=>{id=detachBoardCard(doc,card.id)});if(id)select(id);close()}}><Unlink2 size={14}/>{canShare&&card.kind!=='shortcut'&&!source.department&&!source.listSource&&!cards.some(c=>c.shortcutOf===card.id)?'Make a snapshot':'Unlink as snapshot'}</button>
      {error&&<span role="status">{error}</span>}
    </div>,document.body)}</>
}

export function ExplodedBoard({doc,placement,all,name,retract,open}:{doc:Y.Doc;placement:BoardPlacement;all:BoardPlacement[];name:string;retract:()=>void;open:(member:PreviewMember)=>void}){
  const rows=previewMembers(doc,placement,all)
  return <aside aria-label={'Expanded '+name} className="board-exploded" data-board-control="" onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();retract()}}}>
    <header><strong>{name}</strong><button type="button" title="Retract" aria-label={'Retract preview of '+name} onClick={retract}><X size={13}/></button></header>
    {rows.length?<div className="board-exploded-grid">{rows.map(row=><button type="button" key={row.id} onClick={()=>open(row)} draggable={!!row.link} onDragStart={e=>{if(row.link){e.stopPropagation();writeBoardDrag(e.dataTransfer,row.link,doc)}}}>
      {row.image&&<img src={row.image} alt="" draggable={false}/>}<span>{row.folderId&&<Folder size={13}/>} {row.title}</span>{row.description&&<small>{row.description}</small>}</button>)}</div>:<p>Empty</p>}</aside>
}
export function ShortcutMark(){return <span className="board-shortcut-mark" title="Linked shortcut" aria-label="Linked shortcut"><ArrowUpRight size={12}/></span>}
export function FrozenContents({doc,card,readOnly}:{doc:Y.Doc;card:BoardPlacement;readOnly:boolean}){
  const data=frozenCard(doc,card.id),[editing,setEditing]=useState<string|null>(null),[draft,write]=useState('')
  const accept=()=>{if(editing!==null&&draft.trim())editFrozenEntry(doc,card.id,editing,draft);setEditing(null)}
  return <div className="board-frozen-contents">{data?.entries&&<><ul>{data.entries.map(entry=><li key={entry.id}>
    {entry.image&&<img src={entry.image} alt=""/>}{editing===entry.id?<input autoFocus aria-label="Snapshot item name" value={draft} onChange={e=>write(e.target.value)} onBlur={accept} onKeyDown={e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();accept()}if(e.key==='Escape'){e.preventDefault();setEditing(null)}}}/>:
    readOnly?<span title={entry.description}>{entry.title}</span>:<button type="button" title={entry.description||'Rename snapshot item'} onClick={()=>{setEditing(entry.id!);write(entry.title)}}>{entry.title}</button>}
    {!readOnly&&<button type="button" className="board-frozen-remove" aria-label={'Remove '+entry.title+' from snapshot'} onClick={()=>editFrozenEntry(doc,card.id,entry.id,'')}><X size={11}/></button>}
    </li>)}</ul>{!readOnly&&<form onSubmit={e=>{e.preventDefault();const input=e.currentTarget.elements.namedItem('entry') as HTMLInputElement;editFrozenEntry(doc,card.id,undefined,input.value);input.value=''}}><input name="entry" placeholder="Add item" aria-label="Add snapshot item"/></form>}</>}
    <BoardNoteDescription doc={doc} id={card.id} readOnly={readOnly}/></div>
}

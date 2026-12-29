'use client'
import {useEffect,useRef,useState,type CSSProperties} from 'react'
import {createPortal} from 'react-dom'
import type * as Y from 'yjs'
import {ArrowLeft,ArrowRight,Pencil,Trash2,X} from 'lucide-react'
import {departmentColor,departmentPalette,setDepartmentColor} from './departmentColors'
import {activeDepartments,departmentName,removeDepartment,renameDepartment,reorderDepartment} from './departments'
import {DepartmentSymbol,useDepartmentSymbol} from './TagDepartmentSymbol'
import {setDepartmentSymbol} from './departmentSymbols'
import {SymbolPickerButton} from './SymbolPickerButton'
import {readBoardDrag,writeBoardDrag} from './projectBoardDrag'
import './editDepartment.css'

type EditorProps={doc:Y.Doc;category:string;close:()=>void;onRemove:()=>void}
function DepartmentEditor({doc,category,close,onRemove}:EditorProps){
  const [name,setName]=useState(()=>departmentName(doc,category)),[error,setError]=useState('')
  const dialog=useRef<HTMLDialogElement>(null),input=useRef<HTMLInputElement>(null)
  const [portalHost,setPortalHost]=useState<HTMLDivElement|null>(null)
  const symbol=useDepartmentSymbol(doc,category),color=departmentColor(doc,category)
  useEffect(()=>{
    const el=dialog.current
    el?.showModal();input.current?.focus();input.current?.select()
    return ()=>el?.close()
  },[])
  const order=activeDepartments(doc),index=order.indexOf(category)
  return createPortal(<dialog ref={dialog} className="edit-department" aria-label="Edit department" onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target!==dialog.current)return;const box=dialog.current!.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)close()}}>
    <header><strong>Edit department</strong><button type="button" aria-label="Close department editor" onClick={close}><X size={17}/></button></header>
    <form onSubmit={e=>{e.preventDefault();if(e.target!==e.currentTarget)return;const message=renameDepartment(doc,category,name);if(message)setError(message);else close()}}>
      <label>Name<input ref={input} autoComplete="off" maxLength={80} required value={name} onChange={e=>{setName(e.target.value);setError('')}}/></label>
      <div className="department-edit-color"><span>Color</span><div role="group" aria-label="Department colors">{departmentPalette.map(hex=><button key={hex} type="button" aria-label={'Use '+hex} aria-pressed={color===hex} style={{background:hex}} onClick={()=>setDepartmentColor(doc,category,hex)}/>)}
        <input type="color" aria-label="Custom department color" value={color} onChange={e=>setDepartmentColor(doc,category,e.target.value)}/>
      </div></div>
      <div className="department-edit-symbol"><span>Icon</span><SymbolPickerButton doc={doc} subject={category} label={departmentName(doc,category)} readOnly={false}
        value={symbol} save={value=>setDepartmentSymbol(doc,category,value)} portalHost={portalHost}>
        <DepartmentSymbol doc={doc} category={category} size={18}/><span>Change icon</span>
      </SymbolPickerButton></div>
      <div className="department-position"><span>Tab order</span><button type="button" aria-label="Move department left" disabled={index<=0} onClick={()=>reorderDepartment(doc,category,order[index-1],false)}><ArrowLeft size={15}/></button><span>{index+1} / {order.length}</span><button type="button" aria-label="Move department right" disabled={index<0||index+1>=order.length} onClick={()=>reorderDepartment(doc,category,order[index+1],true)}><ArrowRight size={15}/></button></div>
      {error&&<span role="alert">{error}</span>}
      <footer><button className="department-remove" type="button" onClick={()=>{if(removeDepartment(doc,category)){onRemove();close()}}}><Trash2 size={14}/>Remove department</button><button type="submit">Done</button></footer>
    </form><div ref={setPortalHost}/>
  </dialog>,document.body)
}

export function EditDepartmentButton({doc,category,onRemove}:Omit<EditorProps,'close'>){
  const [editing,edit]=useState(false),trigger=useRef<HTMLButtonElement>(null)
  function done(){edit(false);requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}))}
  return <><button ref={trigger} type="button" className="sheet-department-editor" aria-label={'Edit '+departmentName(doc,category)+' department'} onClick={()=>edit(true)}><Pencil size={13}/>Edit</button>
    {editing&&<DepartmentEditor doc={doc} category={category} close={done} onRemove={onRemove}/>}</>
}

const reorderType='application/x-cutroom-department-tab'
type TabProps={doc:Y.Doc;category:string;sceneId?:string;stageFilter?:string;active:boolean;readOnly:boolean;open:()=>void}
export function ProductionDepartmentTab({doc,category,sceneId,stageFilter,active,readOnly,open}:TabProps){
  const label=departmentName(doc,category),[edge,setEdge]=useState('')
  return <span className="production-department-tab" style={{'--production-color':departmentColor(doc,category)} as CSSProperties} data-active={active} data-drop-edge={edge||undefined}
    onDragOver={e=>{
      if(readOnly||!e.dataTransfer.types.includes(reorderType))return
      e.preventDefault();e.dataTransfer.dropEffect='move'
      const box=e.currentTarget.getBoundingClientRect();setEdge(e.clientX<box.left+box.width/2?'before':'after')
    }} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setEdge('')}}
    onDrop={e=>{
      setEdge('')
      if(readOnly||!e.dataTransfer.types.includes(reorderType))return
      const link=readBoardDrag(e.dataTransfer,doc)
      if(link?.key!=='@department'||!link.department)return
      e.preventDefault();e.stopPropagation()
      const box=e.currentTarget.getBoundingClientRect()
      reorderDepartment(doc,link.department,category,e.clientX>=box.left+box.width/2)
    }}>
    <button type="button" aria-pressed={active} className="production-tab-name" draggable title={label}
      onDragStart={e=>{writeBoardDrag(e.dataTransfer,{key:'@department',department:category,sceneId,...(stageFilter?{stageFilter}:{})},doc);if(!readOnly)e.dataTransfer.setData(reorderType,category)}}
      onDragEnd={()=>setEdge('')} onClick={open}>
      <DepartmentSymbol doc={doc} category={category} size={16}/>{label}</button>
  </span>
}

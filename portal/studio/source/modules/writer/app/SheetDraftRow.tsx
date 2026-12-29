'use client'
import {useDraftDismiss} from './useDraftDismiss'
import {useId,useState,useRef,type RefObject} from 'react'
import {ChevronDown,ImagePlus,Plus,X} from 'lucide-react'
import {parseProductionList} from './listInput'
import {SheetLinkPicker} from './SheetCellEdit'
import {referenceThumbnail} from './referenceImage'
import type {SheetColumn} from './sheetData'

type Option={key:string;name:string}
export type PendingRow={values:Record<string,string>;links:Record<string,string[]>;images:{name:string;src:string}[]}
type Props={
  columns:string[];definitions:Map<string,SheetColumn>;stages:string[];titleOf:(id:string)=>string;linksFor:(id:string)=>Option[]|undefined;
  sceneIds:string[];assignScenes:(ids:string[])=>void;breakdown:boolean;itemLabel:string;inputRef:RefObject<HTMLInputElement|null>;
  submit:(names:string[],draft:PendingRow)=>boolean;cancel?:()=>void
}
export function SheetDraftRow({columns,definitions,stages,titleOf,linksFor,sceneIds,assignScenes,breakdown,itemLabel,inputRef,submit,cancel}:Props){
  const [values,write]=useState<Record<string,string>>({}),[links,setLinks]=useState<Record<string,string[]>>({}),[images,setImages]=useState<PendingRow['images']>([])
  const [loading,setLoading]=useState(false),[imageError,setImageError]=useState('')
  const generation=useRef(0),optionPrefix=useId()
  const [active,setActive]=useState(false),initialScenes=useRef(sceneIds)
  const rowRef=useDraftDismiss<HTMLTableRowElement>(active||!!cancel,()=>{
    generation.current++;write({});setLinks({});setImages([]);setLoading(false);setImageError('')
    assignScenes(initialScenes.current);setActive(false);cancel?.()
  })
  const set=(key:string,value:string)=>write(prev=>({...prev,[key]:value}))
  function add(text:string){
    if(loading)return
    const names=parseProductionList(text)
    if(!names.length){inputRef.current?.focus();return}
    if(!submit(names,{values,links,images}))return
    write({});setLinks({});setImages([]);setImageError('')
    inputRef.current?.focus({preventScroll:true})
    if(cancel)requestAnimationFrame(()=>inputRef.current?.focus({preventScroll:true}))
  }
  return <tr ref={rowRef} onFocus={()=>{if(!active){initialScenes.current=sceneIds;setActive(true)}}} className="sheet-entry-row" aria-label={cancel?'Insert row':'New row'} onKeyDown={e=>{
    if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.target instanceof HTMLInputElement&&e.target.type!=='file'){
      e.preventDefault();e.stopPropagation();add(inputRef.current?.value||'')
    }
  }}>
    <td className="sheet-row-rail">{cancel?<button type="button" aria-label="Cancel insertion" onClick={cancel}><X size={13}/></button>:<Plus size={13} aria-hidden/>}</td>
    {columns.map((id,index)=>{
      const field=definitions.get(id),title=titleOf(id),label='New row '+title
      const optionId=optionPrefix+'-'+index
      const options=linksFor(id),selected=id==='Scenes'?sceneIds:links[id]||[]
      const choices=id==='Stage'?stages:field?.type==='choice'?field.choices:undefined
      let content
      if(id==='Item')content=<input autoComplete="off" ref={inputRef} aria-label={breakdown?'New scene heading':'New item name'} value={values.Item||''} placeholder={itemLabel} onChange={e=>set(id,e.target.value)} onPaste={e=>{
        const text=e.clipboardData.getData('text/plain')
        if(!/[\r\n\t\u2028\u2029]/.test(text))return
        e.preventDefault();const f=e.currentTarget
        add(f.value.slice(0,f.selectionStart??f.value.length)+text+f.value.slice(f.selectionEnd??f.value.length))
      }}/>
      else if(options)content=<SheetLinkPicker label={id==='Scenes'?'Assign new items to scenes':label} trigger={<>{selected.length>1?selected.length+(id==='Scenes'?' scenes':' selected'):selected.length?options.find(v=>v.key===selected[0])?.name:id==='Scenes'?'Unassigned':''}<ChevronDown size={12}/></>}
        options={()=>options.map(o=>({...o,on:selected.includes(o.key)}))} toggle={(key,on)=>{const ids=on?[...selected,key]:selected.filter(k=>k!==key)
          if(id==='Scenes')assignScenes(ids);else setLinks(prev=>({...prev,[id]:ids}))}}/>
      else if(id==='Images')content=<label className="sheet-draft-upload" title="Attach artwork"><ImagePlus size={15}/>{loading?'…':images.length||null}<input type="file" aria-label="New row artwork" accept="image/png,image/jpeg,image/webp" multiple disabled={loading} onChange={async e=>{
        const files=Array.from(e.currentTarget.files||[]);e.currentTarget.value=''
        const token=++generation.current;setLoading(true);setImageError('')
        try{const added=await Promise.all(files.map(async file=>({name:file.name.replace(/\.[^.]+$/,'')||'Reference',src:await referenceThumbnail(file)})))
          if(token===generation.current)setImages(old=>[...old,...added])
        }catch{setImageError('Could not read that image.')}finally{if(token===generation.current)setLoading(false)}
      }}/>{imageError&&<small role="alert">{imageError}</small>}</label>
      else if(choices)content=<input aria-label={label} list={optionId} value={values[id]||''} onChange={e=>set(id,e.target.value)}/>
      else if(field||id==='@scene/synopsis'||breakdown&&id==='Time of day')content=<input type={field?.type==='date'?'date':'text'} aria-label={label} value={values[id]||''} onChange={e=>set(id,e.target.value)}/>
      return <td key={id} data-column={id}>{content}{choices&&<datalist id={optionId}>{choices.map(v=><option key={v} value={v}/>)}</datalist>}</td>
    })}
    <td className="sheet-add-action"><button type="button" disabled={loading} onClick={()=>add(inputRef.current?.value||'')} aria-label={breakdown?'Save new scene':'Save new item'}>Add</button></td>
  </tr>
}

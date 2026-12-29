'use client'
import {useCallback,useImperativeHandle,useRef,useState,type Ref} from 'react'
import type * as Y from 'yjs'
import {displayAssetName,renameAsset} from './assetNames'
type Props={renameRef?:Ref<()=>void>;doc:Y.Doc;assetKey:string;name:string;displayLabel?:string;readOnly?:boolean;onRename?:(key:string)=>void;onOpen?:()=>void;className?:string}
export function AssetName({doc,assetKey,name,displayLabel,readOnly=false,onRename,onOpen,className,renameRef}:Props){
  const [editing,setEditing]=useState(false),[value,setValue]=useState(''),[error,setError]=useState('')
  const cancelled=useRef(false),input=useRef<HTMLInputElement>(null),opened=useRef('')
  const focusInput=useCallback((el:HTMLInputElement|null)=>{input.current=el;if(el){el.focus();el.select()}},[])
  const label=displayAssetName(JSON.parse(assetKey)[0],name)
  function begin(){if(readOnly)return;opened.current=assetKey;setValue(label);setError('');cancelled.current=false;setEditing(true)}
  useImperativeHandle(renameRef,()=>begin)
  function finish(){
    if(cancelled.current||opened.current!==assetKey){setEditing(false);return}
    if(value.trim()===label){setEditing(false);return}
    const result=renameAsset(doc,assetKey,value)
    if(result.error){setError(result.error);requestAnimationFrame(()=>input.current?.focus());return}
    cancelled.current=true;setEditing(false);onRename?.(result.key)
  }
  if(!editing||opened.current!==assetKey)return <span className={className} title={readOnly?(displayLabel??label):(displayLabel??label)+' · Double-click or F2 to rename'} tabIndex={onOpen||!readOnly?0:undefined} role={onOpen?'button':undefined} aria-label={onOpen?(displayLabel??label):undefined}
    onClick={onOpen?e=>{e.stopPropagation();onOpen()}:undefined}
    onDoubleClick={e=>{if(readOnly)return;e.stopPropagation();e.preventDefault();begin()}}
    onKeyDown={e=>{if(e.key==='F2'&&!readOnly){e.preventDefault();e.stopPropagation();begin()}else if(onOpen&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();onOpen()}}}>{displayLabel??label}</span>
  return <span className="inline-asset-rename" onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}>
    <input type="text" aria-label={'Rename '+label} ref={focusInput} value={value} maxLength={120} onChange={e=>{setValue(e.target.value);setError('')}}
      style={{minWidth:0,maxWidth:'100%',width:Math.min(32,Math.max(8,value.length+1))+'ch',font:'inherit',color:'inherit',background:'#fff',border:'1px solid #9ab29c',borderRadius:3}}
      onBlur={finish} onKeyDown={e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();finish()}if(e.key==='Escape'){e.preventDefault();cancelled.current=true;setEditing(false)}}}/>
    {error&&<small role="alert">{error}</small>}</span>
}
export default AssetName

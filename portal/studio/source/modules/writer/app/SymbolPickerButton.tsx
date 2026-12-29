'use client'
import {useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {Upload,X} from 'lucide-react'
import type * as Y from 'yjs'
import {departmentPalette} from './departmentColors'
import {isSymbolEmoji,symbolPresets} from './departmentSymbols'
import {referenceThumbnail} from './referenceImage'

type Position={left:number;top?:number;bottom?:number;width:number;maxHeight:number}
type Props={portalHost?:HTMLElement|null;doc:Y.Doc;subject:string;label:string;readOnly:boolean;value:string|null;save:(value:string|null)=>boolean;children:ReactNode;color?:string;onColor?:(value:string|null)=>void}
export function SymbolPickerButton({doc,subject,label,readOnly,value:symbol,save,children,color,onColor,portalHost}:Props){
  const anchor=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null),fileInput=useRef<HTMLInputElement>(null)
  const id=useId(),pendingUpload=useRef(0)
  const [point,setPoint]=useState<Position|null>(null),[emoji,setEmoji]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const department=!!onColor

  function close(focus=false){
    pendingUpload.current++
    setPoint(null);setError('');setEmoji('');setBusy(false)
    if(focus)anchor.current?.focus({preventScroll:true})
  }
  function open(){
    const rect=anchor.current?.getBoundingClientRect()
    if(!rect||readOnly)return
    const w=window.innerWidth||800,h=window.innerHeight||600,width=Math.min(252,w-12)
    const below=h-rect.bottom-12,above=rect.top-12,up=below<(department?350:226)&&above>below
    const maxHeight=Math.max(70,Math.min(370,up?above:below))
    const side=up?{bottom:Math.max(6,h-rect.top+5)}:{top:Math.max(6,Math.min(h-maxHeight-6,rect.bottom+5))}
    setEmoji('');setError('');setBusy(false)
    setPoint({left:Math.max(6,Math.min(rect.left,w-width-6)),...side,width,maxHeight})
  }
  // A file conversion can finish after a document switch or a permission change.
  useLayoutEffect(()=>{close();return ()=>{pendingUpload.current++}},[doc,subject,readOnly])
  useEffect(()=>{
    if(!point)return
    const outside=(e:Event)=>{if(!menu.current?.contains(e.target as Node)&&!anchor.current?.contains(e.target as Node))close()}
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();close(true)}}
    const resize=()=>close()
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',esc);document.addEventListener('focusin',outside,true)
    document.addEventListener('scroll',outside,true);window.addEventListener('resize',resize)
    const first=menu.current?.querySelector<HTMLButtonElement>('.department-emoji-picks [aria-pressed="true"]')||menu.current?.querySelector<HTMLButtonElement>('.department-emoji-picks button')
    first?.focus({preventScroll:true})
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',esc);document.removeEventListener('focusin',outside,true);document.removeEventListener('scroll',outside,true);window.removeEventListener('resize',resize)}
  },[point])
  function chooseColor(value:string|null){if(!readOnly){onColor?.(value);close(true)}}
  function chooseSymbol(value:string|null){
    if(readOnly)return
    if(!save(value)){setError('Choose or paste one emoji.');return}
    close(true)
  }
  async function upload(file:File){
    if(readOnly)return
    const request=++pendingUpload.current
    setBusy(true);setError('')
    try{
      const image=await referenceThumbnail(file,'icon')
      if(request!==pendingUpload.current)return
      if(!save(image))throw new Error('Choose a smaller image.')
      close(true)
    }catch(cause){
      if(request===pendingUpload.current){setBusy(false);setError(cause instanceof Error?cause.message:'This image could not be opened.')}
    }
  }
  if(readOnly)return <>{children}</>
  return <><button className={department?'dept-color-button':'item-symbol-button'} type="button" ref={anchor} aria-label={department?label+' department color':'Change symbol for '+label}
    aria-description={department?'Choose a department color, emoji, or uploaded icon.':'Choose an emoji or upload an icon.'} title={'Change '+label+(department?' symbol and color':' symbol')} aria-haspopup="dialog" aria-controls={point?id:undefined} aria-expanded={!!point}
    onDoubleClick={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();if(point)close();else open()}}>{children}</button>
    {point&&createPortal(<div ref={menu} id={id} role="dialog" aria-label={label+(department?' department appearance':' symbol')} className="dept-color-popup dept-appearance" style={point}
      onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close(true)}}}>
      <header className="dept-appearance-title"><strong>{label}</strong><button type="button" aria-label={department?'Close department appearance':'Close symbol picker'} onClick={()=>close(true)}><X size={14}/></button></header>
      <div className="dept-appearance-line"><span>Symbol</span>{symbol&&<button type="button" onClick={()=>chooseSymbol(null)}>Reset symbol</button>}</div>
      <div role="group" aria-label="Emojis" className="department-emoji-picks">{symbolPresets.map(([value,name])=><button key={value} type="button" aria-label={'Use '+name+' emoji'} aria-pressed={value===symbol} title={name} onClick={()=>chooseSymbol(value)}>{value}</button>)}</div>
      <form className="department-custom-emoji" onSubmit={e=>{e.preventDefault();const value=emoji.trim();if(!isSymbolEmoji(value)){setError('Choose or paste one emoji.');return}chooseSymbol(value)}}>
        <input aria-label={'Custom '+label+' emoji'} value={emoji} autoComplete="off" placeholder="Paste an emoji" maxLength={64} onChange={e=>{setEmoji(e.target.value);setError('')}}/>
        <button disabled={!emoji.trim()} type="submit">Use</button></form>
      <button type="button" className="department-upload-symbol" disabled={busy} onClick={()=>fileInput.current?.click()}><Upload size={13}/>{busy?'Opening image…':'Upload icon…'}</button>
      <input type="file" ref={fileInput} aria-label={'Upload '+label+' icon'} hidden accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/x-icon,image/vnd.microsoft.icon,.ico" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void upload(file)}}/>
      {error&&<div className="department-symbol-error" role="alert">{error}</div>}
      {onColor&&<><div className="dept-appearance-line dept-appearance-color"><span>Color</span><button type="button" onClick={()=>chooseColor(null)}>Automatic color</button></div>
      <div className="dept-palette" role="group" aria-label={label+' colors'}>{departmentPalette.map(hex=><button type="button" aria-label={'Use '+hex} aria-pressed={color===hex} style={{background:hex}} key={hex} onClick={()=>chooseColor(hex)}/>)}</div>
      <label>Custom color<input aria-label={'Custom '+label+' color'} type="color" value={color} onChange={e=>{if(!readOnly)onColor(e.target.value)}}/></label></>}
    </div>,portalHost||document.body)}</>
}

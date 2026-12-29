'use client'
import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {ChevronDown,Paintbrush,Tag} from 'lucide-react'
import type * as Y from 'yjs'
import {activeDepartments,departmentName} from './departments'
import {TagDepartmentSymbol} from './TagDepartmentSymbol'
import type {TagVisibility} from './scriptTags'
import './tagTools.css'

function savedList(key:string,fallback:string[]){
  try{const data=JSON.parse(localStorage.getItem(key)||'null');if(Array.isArray(data))return data.filter((v):v is string=>typeof v==='string')}catch{}
  return fallback
}
function store(key:string,value:string){try{localStorage.setItem(key,value)}catch{}}

const styles=['Highlight','Underline','Outline','Asterisk'] as const
type TagStyle=(typeof styles)[number]
function validStyle(value:unknown):value is TagStyle{return styles.some(style=>style===value)}

export function useTagTools(doc:Y.Doc|null){
  const [enabled,setEnabled]=useState(true),[hidden,setHidden]=useState<string[]>([])
  const [active,setActive]=useState(false),[brush,setBrush]=useState<string[]>(['Props'])
  const [style,setStyle]=useState<TagStyle>('Highlight'),[color,setColor]=useState(true)
  useLayoutEffect(()=>{
    try{
      const previous=localStorage.getItem('cutroom.tagStyle')
      const saved=previous==='Diamond'?'Asterisk':previous==='Box'?'Outline':previous
      if(validStyle(saved))setStyle(saved)
      setColor(localStorage.getItem('cutroom.tagColor')!=='off')
    }catch{}
    try{setEnabled(localStorage.getItem('cutroom.propHighlights')!=='off')}catch{}
    setHidden(savedList('cutroom.tagVisibility.hidden',[]))
    setBrush(savedList('cutroom.tagger.departments',['Props']))
  },[])
  useEffect(()=>setActive(false),[doc])
  useLayoutEffect(()=>{
    document.documentElement.dataset.tagStyle=style.toLowerCase()
    document.documentElement.dataset.tagColor=color?'on':'off'
  },[style,color])
  function appearance(next:TagStyle){setStyle(next);store('cutroom.tagStyle',next)}
  function setColors(on:boolean){setColor(on);store('cutroom.tagColor',on?'on':'off')}
  const categories=doc?activeDepartments(doc):[]
  const signature=JSON.stringify(categories)
  const selected=brush.filter(c=>categories.includes(c))
  const showTags=useMemo<TagVisibility>(()=>!enabled?false:hidden.length?
    categories.filter(c=>!hidden.includes(c)||(active&&brush.includes(c))):true,[enabled,hidden,signature,active,brush])
  function master(on:boolean){setEnabled(on);if(!on)setActive(false);store('cutroom.propHighlights',on?'on':'off')}
  function hide(names:string[]){setHidden(names);store('cutroom.tagVisibility.hidden',JSON.stringify(names))}
  function select(names:string[]){setBrush(names);store('cutroom.tagger.departments',JSON.stringify(names))}
  function start(){if(!selected.length&&categories.length)select([categories.includes('Props')?'Props':categories[0]]);master(true);setActive(true)}
  return {enabled,categories,showTags,hidden,active,selected,style,color,appearance,setColors,master,hide,select,start,finish:()=>setActive(false)}
}
type Props={doc:Y.Doc;tools:ReturnType<typeof useTagTools>;readOnly:boolean;hasScene:boolean}
export function TagTools({doc,tools:t,readOnly,hasScene}:Props){
  const [panel,setPanel]=useState<'visibility'|'brush'|null>(null),[position,place]=useState<{left:number;top?:number;bottom?:number;maxHeight:number}>({left:0,top:0,maxHeight:490})
  const group=useRef<HTMLDivElement>(null),anchor=useRef<HTMLButtonElement|null>(null)
  const nested=(target:EventTarget|null)=>target instanceof Element&&!!target.closest('.department-picker-panel')
  const [combine,setCombine]=useState(false),multiple=combine||t.selected.length>1,brushGroup=useId()
  function menu(next:'visibility'|'brush',button:HTMLButtonElement){
    if(panel===next){setPanel(null);return}
    anchor.current=button
    const rect=button.getBoundingClientRect()
    const below=window.innerHeight-rect.bottom-12,above=rect.top-12
    const up=below<250&&above>below
    place({left:Math.max(6,Math.min(rect.left,window.innerWidth-246)),maxHeight:Math.max(60,Math.min(490,up?above:below)),
      ...(up?{bottom:window.innerHeight-rect.top+4}:{top:rect.bottom+4})})
    setPanel(next)
  }
  useEffect(()=>{
    if(!panel)return
    const list=group.current?.querySelector('.tag-department-options')
    const first=list?.querySelector<HTMLInputElement>('input:checked')||list?.querySelector<HTMLInputElement>('input')
    first?.focus({preventScroll:true})
    const close=(e:PointerEvent)=>{if(!group.current?.contains(e.target as Node)&&!nested(e.target))setPanel(null)}
    const resize=()=>setPanel(null)
    const scroll=(e:Event)=>{if(!group.current?.contains(e.target as Node)&&!nested(e.target))setPanel(null)}
    document.addEventListener('pointerdown',close);document.addEventListener('scroll',scroll,true);window.addEventListener('resize',resize)
    return ()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',resize)}
  },[panel])
  const order=[...new Set(['Props','Art','Cast',...t.categories])].filter(c=>t.categories.includes(c))
  const label=(c:string)=>{const name=departmentName(doc,c);return c==='Cast'&&name==='Cast'?'Characters':name}
  function selectBrush(names:string[]){
    if(!t.active)t.start()
    t.select(names)
  }
  const brushName=t.selected.map(label).join(', ')
  return <div className="tag-tools" ref={group} onKeyDown={e=>{
    if(e.key==='Escape'&&panel&&!nested(e.target)){e.preventDefault();e.stopPropagation();setPanel(null);anchor.current?.focus()}
  }}>
    <div className="script-tag-switch">
      <button type="button" aria-label="Show tags" aria-pressed={t.enabled} title="Show or hide script tags" onMouseDown={e=>e.preventDefault()}
        onClick={()=>{t.master(!t.enabled);setPanel(null)}}><Tag size={14}/>{t.enabled?'Tags on':'Tags off'}</button>
      <button type="button" className="tag-apply" aria-label="Visible tag departments" aria-expanded={panel==='visibility'} title="Visible tag departments" onClick={e=>menu('visibility',e.currentTarget)}><ChevronDown size={13}/></button>
    </div>
    {!readOnly&&<div className="script-tag-switch tagger-switch">
      <button type="button" aria-label="Tagger" aria-pressed={t.active} disabled={!hasScene} title={t.active?'Finish tagging':'Tag words and phrases'}
        onClick={e=>{if(t.active){t.finish();setPanel(null)}else{t.start();menu('brush',e.currentTarget)}}}><Paintbrush size={14} aria-hidden/>Tagger{t.active&&t.selected[0]&&<TagDepartmentSymbol doc={doc} category={t.selected[0]}/>} {t.active&&<span className="tagger-current" title={brushName}>{brushName||'Choose department'}</span>}</button>
      <button type="button" className="tag-apply" disabled={!hasScene} aria-label="Tagger departments" aria-expanded={panel==='brush'} title="Tagger departments" onClick={e=>menu('brush',e.currentTarget)}><ChevronDown size={13}/></button>
    </div>}
    {panel&&(!readOnly||panel==='visibility')&&<div className="tag-tools-menu" role="dialog" aria-label={panel==='visibility'?'Visible tag departments':'Tagger departments'} style={position}>
      <div className="tag-tools-heading"><strong>{panel==='visibility'?'Visible departments':'Tag as'}</strong><button type="button" onClick={()=>{setPanel(null);anchor.current?.focus()}}>Done</button></div>
      {panel==='brush'&&<><p>Click a word or drag across a phrase.</p><label className="tag-combine"><input type="checkbox" checked={multiple} onChange={e=>{
        setCombine(e.target.checked);if(!e.target.checked)t.select(t.selected.slice(0,1))
      }}/>Apply multiple departments</label></>}
      {panel==='visibility'&&<><div className="tag-style-controls">
        <label>Mark style<select aria-label="Tag mark style" value={t.style} onChange={e=>{if(validStyle(e.target.value))t.appearance(e.target.value)}}>{styles.map(v=><option key={v} value={v}>{v}</option>)}</select></label>
        <label><input type="checkbox" checked={t.color} onChange={e=>t.setColors(e.target.checked)}/>Department colors</label>
      </div><div className="tag-filter-actions"><button type="button" onClick={()=>{t.hide([]);t.master(true)}}>Show all</button><button type="button" onClick={()=>{t.finish();t.hide(t.categories)}}>Hide all</button></div></>}
      <div className="tag-department-options">{order.map(c=>{
        const brushing=t.active&&t.selected.includes(c)
        const checked=panel==='visibility'?!t.hidden.includes(c)||brushing:t.selected.includes(c)
        return <label key={c}><input type={panel==='brush'&&!multiple?'radio':'checkbox'} name={panel==='brush'&&!multiple?brushGroup:undefined} checked={checked} aria-label={(panel==='visibility'?'Show ':'Tag as ')+label(c)} onChange={e=>{
          if(panel==='visibility'){
            if(brushing&&!e.target.checked)t.finish()
            t.hide(e.target.checked?t.hidden.filter(n=>n!==c):[...new Set([...t.hidden,c])])
            if(e.target.checked&&!t.enabled)t.master(true)
          }
          else selectBrush(!multiple?[c]:e.target.checked?[...t.selected,c]:t.selected.filter(n=>n!==c))
        }}/><TagDepartmentSymbol doc={doc} category={c}/>{label(c)}</label>
      })}</div>
    </div>}
  </div>
}

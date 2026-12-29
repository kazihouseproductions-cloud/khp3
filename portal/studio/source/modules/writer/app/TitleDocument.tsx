'use client'
import {useLayoutEffect,useRef,type CSSProperties} from 'react'
import type * as Y from 'yjs'
import {editorOrigin} from './model'
import './titleDocument.css'

type FieldName='title'|'author'|'credit'|'source'|'draftDate'|'contact'|'copyright'
const prompts:Record<FieldName,string>={title:'Screenplay title',author:'Author',credit:'Credit',source:'Based on…',draftDate:'Draft date',contact:'Contact information',copyright:'Copyright'}

function CoverField({doc,name,readOnly}:{doc:Y.Doc;name:FieldName;readOnly:boolean}){
  const meta=doc.getMap('meta'), el=useRef<HTMLTextAreaElement>(null)
  const value=String(meta.get(name)??(name==='credit'?'Written by':''))
  useLayoutEffect(()=>{
    const field=el.current
    if(!field)return
    function fit(){if(!field)return;field.style.height='0px';field.style.height=field.scrollHeight+'px'}
    fit()
    let width=field.clientWidth
    const observer=new ResizeObserver(()=>{if(field.clientWidth!==width){width=field.clientWidth;fit()}})
    observer.observe(field)
    return ()=>observer.disconnect()
  },[value])
  if(readOnly)return value?<div className={'cover-text cover-'+name}>{value}</div>:null
  return <textarea ref={el} rows={1} className={'cover-text cover-'+name} aria-label={prompts[name]} spellCheck
    placeholder={prompts[name]} value={value} onChange={event=>{const next=event.target.value;doc.transact(()=>meta.set(name,next),editorOrigin)}}/>
}

export function TitleDocument({doc,readOnly}:{doc:Y.Doc;readOnly:boolean}){
  const render=(name:FieldName)=><CoverField key={name} doc={doc} name={name} readOnly={readOnly}/>
  const a4=doc.getMap('meta').get('paperSize')==='A4'
  return <article className="editable-cover-page" aria-label="Screenplay title page" style={{'--cover-ratio':a4?'210 / 297':'8.5 / 11'} as CSSProperties}>
    <div className="cover-centered">{render('title')}{render('credit')}{render('author')}{render('source')}</div>
    <div className="cover-foot"><div>{render('contact')}{render('copyright')}</div><div>{render('draftDate')}</div></div>
  </article>
}

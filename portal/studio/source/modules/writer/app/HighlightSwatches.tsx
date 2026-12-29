'use client'
import {Check,Eraser,Highlighter} from 'lucide-react'
import {highlightColors} from './feedback'

export function HighlightSwatches({current,apply}:{current:string|null|undefined;apply:(color:string|null)=>void}){
  return <div className="passage-highlighter" role="group" aria-label="Highlight colors">
    <Highlighter aria-hidden size={15}/>
    <div className="marker-swatches" onKeyDown={event=>{
      const direction=event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0
      if(!direction)return
      const buttons=Array.from(event.currentTarget.querySelectorAll('button'))
      const index=buttons.indexOf(event.target as HTMLButtonElement)
      if(index<0)return
      event.preventDefault();event.stopPropagation()
      buttons[(index+direction+buttons.length)%buttons.length].focus()
    }}>
      {highlightColors.map(({name,color})=><button role="menuitemradio" key={color} type="button" aria-checked={current===color} aria-label={'Highlight '+name} title={'Highlight '+name}
        onClick={()=>apply(color)}><span className="marker-color" style={{backgroundColor:color}}>{current===color&&<Check size={11} aria-hidden/>}</span></button>)}
      <button role="menuitem" type="button" className="clear-marker" aria-label="Clear highlight" title="Clear highlight" onClick={()=>apply(null)}><Eraser size={14} aria-hidden/></button>
    </div>
  </div>
}

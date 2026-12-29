import type {CSSProperties} from 'react'
import type * as Y from 'yjs'

export const defaultMargins={top:0.92,right:0.98,bottom:0.94,left:1.225}
export function pageGeometry(doc:Y.Doc){
  const meta=doc.getMap('meta'), a4=meta.get('paperSize')==='A4'
  function read(key:string,fallback:number,min:number,max:number){
    const v=meta.get(key)
    return typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback
  }
  const margins={...defaultMargins}
  for(const side of Object.keys(margins) as (keyof typeof margins)[])margins[side]=read('margin-'+side,margins[side],0.25,2.5)
  return {...margins,width:a4?8.27:8.5,height:a4?11.69:11,spacing:read('scriptSpacing',1.18,1,2),numbered:meta.get('pageNumbers')!==false,first:meta.get('firstPageNumber')!==false}
}
export function pageVariables(doc:Y.Doc):CSSProperties{
  const g=pageGeometry(doc),vars:Record<string,string|number>={'--script-leading':g.spacing}
  for(const side of Object.keys(defaultMargins) as (keyof typeof defaultMargins)[]){
    vars['--page-'+side]=100*g[side]/g.width+'%'
    vars['--lang-'+side]='min('+100*g[side]/g.width+'cqw,'+(816*g[side]/g.width)+'px)'
    vars['--print-'+side]=g[side]+'in'
  }
  return vars as CSSProperties
}

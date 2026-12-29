'use client'
import {useCallback,useState,useSyncExternalStore,type CSSProperties,type ReactNode} from 'react'
import type * as Y from 'yjs'
import {Box,Brush,Car,Clapperboard,Flame,Flower2,Folder,List,MapPin,Mic,Music,Images,PawPrint,Plug,Shapes,Shirt,Sparkles,TreePine,UserRound,Users,Video,Volume2,Warehouse,Wrench} from 'lucide-react'
import {departmentColor} from './departmentColors'
import {departmentSymbol,departmentSymbolKey} from './departmentSymbols'
import './departmentSymbols.css'

const symbols:Record<string,typeof Box>={
  Props:Box,Art:Brush,Scene:Clapperboard,'Dream board':Images,Costumes:Shirt,Cast:UserRound,Locations:MapPin,Sets:Warehouse,Wardrobe:Shirt,
  'Background actors':Users,Landscapes:TreePine,'Makeup & hair':Flower2,'Set dressing':Box,
  Vehicles:Car,Animals:PawPrint,Stunts:Flame,'Special effects':Sparkles,'Visual effects':Clapperboard,
  Sound:Volume2,Music:Music,'Special equipment':Wrench,'Animation assets':Shapes,Lighting:Plug,Dialogue:Mic,Camera:Video,Lists:List,Folders:Folder,
}
const defaultSymbols=new Map(Object.entries(symbols).map(([name,icon])=>[departmentSymbolKey(name),icon]))

export function useDepartmentSymbol(doc:Y.Doc,category:string){
  const key=departmentSymbolKey(category),symbols=doc.getMap<string>('departmentSymbols')
  const subscribe=useCallback((notify:()=>void)=>{
    const changed=(event:Y.YMapEvent<string>)=>{if(event.keysChanged.has(key))notify()}
    symbols.observe(changed)
    return ()=>symbols.unobserve(changed)
  },[key,symbols])
  const read=useCallback(()=>departmentSymbol(doc,category),[doc,category])
  return useSyncExternalStore(subscribe,read,read)
}

type Props={doc:Y.Doc;category:string;size?:number;className?:string}
export function SymbolGlyph({value,size,className='',fallback}:{value:string|null;size:number;className?:string;fallback:ReactNode}){
  const [unavailable,setUnavailable]=useState<string|null>(null)
  const base=('department-symbol '+className).trim()
  if(value?.startsWith('data:')&&value!==unavailable)return <img className={base+' department-symbol-image'} src={value} width={size} height={size} alt="" draggable={false} onError={()=>setUnavailable(value)}/>
  if(value&&!value.startsWith('data:'))return <span className={base+' department-symbol-emoji'} aria-hidden="true" style={{'--glyph-size':size+'px'} as CSSProperties}>{value}</span>
  return <>{fallback}</>
}
export function DepartmentSymbol({doc,category,size=16,className=''}:Props){
  const value=useDepartmentSymbol(doc,category),Icon=defaultSymbols.get(departmentSymbolKey(category))||Shapes
  return <SymbolGlyph value={value} size={size} className={className} fallback={
    <Icon size={size} strokeWidth={1.75} className={('department-symbol '+className).trim()} aria-hidden="true" style={{color:departmentColor(doc,category)}}/>}/>
}
export function TagDepartmentSymbol(props:Props){
  return <DepartmentSymbol {...props} size={props.size??15} className={['tag-department-symbol',props.className].filter(Boolean).join(' ')}/>
}

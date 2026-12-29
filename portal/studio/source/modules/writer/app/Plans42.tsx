import React,{useEffect,useState} from 'react'
import Map46 from '../../Map46'
import {Plan42} from '../../Angle42'
import {imagesFor} from './visualAssets'
import {useArtworkValue} from './ArtCaption'
export default function Plans42({doc,asset,items,open,readOnly,tab}){
 const store=doc.getMap('plans42'),[focus,select]=useState(''),[error,warn]=useState('')
 const key=asset.key,data=useArtworkValue(doc,()=>store.get(key))||{},all=[...items.values()]
 const [,rerender]=useState(0)
 useEffect(()=>{const refresh=()=>rerender(v=>v+1);store.observe(refresh);return()=>store.unobserve(refresh)},[store])
 const put=(v,k=key)=>{if(!readOnly)store.set(k,{...store.get(k),...v})}
 const zones=all.filter(i=>/^(Locations?|Sets?)$/i.test(i.category)),angles=data.angles||[],a=angles.find(t=>t.id===focus)||angles[0]
 const change=v=>put({angles:angles.map(t=>t===a?{...t,...v}:t)})
 const photos=all.flatMap(i=>imagesFor(doc,i.key).map(pic=>({...pic,owner:i.name}))).concat((parent.qStudio.resources42||[]).filter(r=>r.type?.startsWith('image/')).map(r=>({id:r.id,src:r.url,owner:r.name})))
 async function send(file,fn){try{if(file?.type.startsWith('image/'))fn(await parent.qStudio.upload(file))}catch(e){warn(e.message)}}
 function image(title,fn){return <details onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();e.stopPropagation();const pic=photos.find(p=>p.id===e.dataTransfer.getData('picture42'));if(pic)fn(pic.src);else send(e.dataTransfer.files[0],fn)}}><summary>{title} · Drop or choose image</summary><input type="file" accept="image/*" onChange={e=>send(e.target.files[0],fn)}/><div style={{maxHeight:138,overflow:'auto'}}>{photos.map(pic=><img key={pic.id} title={pic.owner} draggable loading="lazy" onDragStart={e=>e.dataTransfer.setData('picture42',pic.id)} onClick={()=>fn(pic.src)} style={{width:53,height:48,objectFit:'cover',margin:2,cursor:'pointer'}} src={pic.src}/>)}</div></details>}
 const peers=zones.filter(i=>i.key!==key)
 const canNest=i=>{let cursor=key;const seen=new Set();while(cursor&&!seen.has(cursor)){if(cursor===i.key)return false;seen.add(cursor);cursor=store.get(cursor)?.parent}return true}
 const children=peers.filter(i=>store.get(i.key)?.parent===key)
 const pin=(i,p)=>({id:i.key,name:i.name,...p})
 const map=data.map,zone=children.find(i=>i.key===focus)||children[0]
 if(tab!=='Storage')return <Map46 initial={key} items={all} doc={doc} locked={readOnly}/>
 return <fieldset className="plans42"  disabled={readOnly}><style>{'.plans42{border:none;min-width:0;margin:0;padding:5px}.plans42 :is(input,select){max-width:100%}.plans42 summary{padding:6px 0;cursor:pointer}.plans42 button{margin:2px}.plans42 label{display:block;margin:6px 0}'}</style>{error}
 {tab==='Storage'?<>
 <input placeholder="Storage code" list="codes42" defaultValue={data.code||''} onBlur={e=>put({code:e.target.value.trim()})}/><datalist id="codes42">{[...new Set([...store.values()].map(v=>v.code).filter(Boolean))].map(v=><option key={v} value={v}/>)}</datalist>
 <select value={data.status||'Available'} onChange={e=>put({status:e.target.value})}>{['Available','In use','Checked out'].map(v=><option key={v}>{v}</option>)}</select></>:tab==='Angles'?<>
 {image('Blueprint',blueprint=>put({blueprint}))}
 {angles.map(t=><button key={t.id} aria-pressed={a===t} onClick={()=>select(t.id)}>{t.name}</button>)}
 <button onClick={()=>{const id=crypto.randomUUID();put({angles:[...angles,{id,name:String.fromCharCode(65+angles.length%26)+(angles.length>=26?Math.floor(angles.length/26):''),x:50,y:70,width:24,rotation:0}]});select(id)}}>+ Angle</button>
 <Plan42 src={data.blueprint} angles={angles} active={a?.id} pick={select} move={a?change:null}/>
 {a&&<><input aria-label="Angle name" value={a.name} onChange={e=>change({name:e.target.value})}/>{['rotation','width'].map(k=><label key={k}>{k==='rotation'?'Direction':'Field of view'} <input type="range" min={k==='rotation'?0:3} max={k==='rotation'?360:72} value={a[k]} onChange={e=>change({[k]:+e.target.value})}/></label>)}{image('Angle reference',photo=>change({photo}))}{a.photo&&<img src={a.photo} style={{width:'100%'}}/>}<button onClick={()=>put({angles:angles.filter(t=>t!==a)})}>Remove angle</button></>}</>:tab==='Zones'?<>
 {data.parent&&<button onClick={()=>open(data.parent)}>↑ {items.get(data.parent)?.name}</button>}
 {image('Zone plan',zoneMap=>put({zoneMap}))}
 <select value="" onChange={e=>{const id=e.target.value;if(id){put({parent:key,pin:{x:50,y:50}},id);select(id)}}}><option value="">Nest a location</option>{peers.filter(i=>!store.get(i.key)?.parent&&canNest(i)).map(i=><option key={i.key} value={i.key}>{i.name}</option>)}</select>
 <Plan42 src={data.zoneMap||data.blueprint} active={zone?.key} pins={children.map(i=>pin(i,store.get(i.key).pin))} pick={select} move={zone?v=>put({pin:v},zone.key):null}/>
 {children.map(i=><div key={i.key}><button onClick={()=>open(i.key)}>{i.name} ↗</button><button onClick={()=>select(i.key)}>Position</button><button title="Unnest" onClick={()=>put({parent:''},i.key)}>×</button></div>)}</>:<>
 {image('Map',map=>put({map}))}
 <select value="" onChange={e=>{if(e.target.value)put({map:store.get(e.target.value).map})}}><option value="">Use another location’s map</option>{peers.filter(i=>store.get(i.key)?.map).map(i=><option key={i.key} value={i.key}>{i.name}</option>)}</select>
 <small>Drag to position {asset.name}</small><Plan42 src={map} active={key} move={point=>put({point})} pick={id=>id!==key&&open(id)} pins={[pin(asset,data.point||{x:50,y:50}),...peers.filter(i=>map&&store.get(i.key)?.map===map&&store.get(i.key).point).map(i=>pin(i,store.get(i.key).point))]}/></>}
 </fieldset>
}

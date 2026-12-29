import React,{useState,useEffect} from 'react'
export default function Bible39({items=[],name,link,insert}:any){
 const [term,search]=useState(''),[picked,view]=useState(name)
 useEffect(()=>{view(name);search('')},[name])
 const a=items.find(i=>i.name===picked)||items.find(i=>picked&&i.name.toLowerCase()===picked.toLowerCase())
 const [index,show]=useState(0)
 useEffect(()=>show(0),[a?.assetKey,picked])
 const photos=a?.pictures||[]
 const hero=photos[index]||photos[0]
 function drag(e,i,url=i.pictures?.[0]?.url){
 e.dataTransfer.setData('text/x-story-tag',i.name)
 e.dataTransfer.setData('text/plain',i.name)
 if(url)e.dataTransfer.setData('application/x-asset35',JSON.stringify({name:i.name,url}))
 }
 const list=items.filter(i=>(i.category+' '+i.name+' '+(i.project41||'')).toLowerCase().includes(term.toLowerCase()))
 return <div style={{display:'grid',gap:8,padding:'10px 0',overflowWrap:'anywhere'}}>
 <input style={{minWidth:0,width:'100%'}} type="search" placeholder="Find items across projects" value={term} onChange={e=>{search(e.target.value);view('')}}/>
 {a?<section style={{border:'1px solid #dce6e2',borderRadius:12,padding:12,minWidth:0}} draggable onDragStart={e=>drag(e,a,hero?.url)}>
 <button onClick={()=>view('')}>‹ All items</button>
 <header style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:5,marginTop:8}}><small style={{color:'#21725c',fontWeight:700}}>{a.category}</small>{a.stage&&<small style={{background:'#eae6f6',color:'#5a4981',padding:'3px 7px',borderRadius:6}}>{a.stage}</small>}</header>
 <h2 style={{fontSize:21,fontWeight:700,marginBlock:8}}>{a.name}</h2>
 {hero&&<img draggable style={{width:'100%',maxHeight:270,objectFit:'contain',background:'#f1f4f4',borderRadius:8,cursor:'grab'}} onDragStart={e=>{e.stopPropagation();drag(e,a,hero.url)}} src={hero.url} onClick={()=>insert?.({url:hero.url,name:a.name})}/>}
 {photos.length>1&&<div style={{display:'flex',overflowX:'auto',gap:5,marginTop:5}}>{photos.map((p,i)=><img key={i} style={{borderRadius:4,cursor:'pointer',objectFit:'cover',border:i===index?'2px solid #317967':'2px solid transparent'}} width={46} height={46} onClick={()=>show(i)} draggable onDragStart={e=>{e.stopPropagation();drag(e,a,p.url)}} src={p.url}/>)}</div>}
 {link&&<button style={{width:'100%',marginTop:8,background:'#e3f1ea',color:'#175e46'}} onClick={()=>link(a.name)}>Drag tag · + Tag shot</button>}
 {a.description&&<p style={{whiteSpace:'pre-wrap',fontSize:14,lineHeight:1.5,marginBlock:12}}>{a.description}</p>}
 {Object.entries({Project:a.project41,'Assigned to':a.owner,Start:a.start,Due:a.due,Appearances:a.anchors?.length}).map(([k,v])=>v?<div key={k} style={{display:'flex',justifyContent:'space-between',gap:5,borderTop:'1px solid #e1eae7',paddingBlock:7,fontSize:13}}><small>{k}</small><div>{String(v)}</div></div>:null)}
 </section>:
 <>{!list.length&&<small>No matching Cutroom items</small>}{[...new Set(list.map(i=>i.category))].sort().map(c=><section key={c}><strong>{c}</strong>{list.filter(i=>i.category===c).map((i,k)=><button key={k} style={{display:'flex',alignItems:'center',gap:6,width:'100%',textAlign:'left',whiteSpace:'normal'}} draggable onDragStart={e=>drag(e,i)} onClick={()=>view(i.name)}>{i.pictures?.[0]?.url&&<img width={32} height={32} style={{objectFit:'cover'}} loading="lazy" src={i.pictures[0].url}/>}<span>{i.name}<small style={{display:"block",color:"#617670"}}>{i.project41}</small></span></button>)}</section>)}</>}
 </div>
}

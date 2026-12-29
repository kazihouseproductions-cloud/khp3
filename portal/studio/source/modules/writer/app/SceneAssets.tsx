'use client'
import {AddItem,noun,departmentTitle} from './InspectorAddItem'
import {SceneProduction} from './SceneProduction'
import {useState,type DragEvent} from 'react'
import type * as Y from 'yjs'
import {activeDepartments} from './departments'
import {departmentColor} from './departmentColors'
import {useOpenAsset,attachFiles} from './VisualDetails'
import {visualInventory,type VisualAsset} from './visualAssets'
import {displayAssetName,presentationName} from './assetNames'
import {InspectorAssetItem,InspectorListViewControl,useInspectorListView,type InspectorListMode} from './InspectorListView'
import {BreakdownLayoutControl,useBreakdownLayout} from './SceneBreakdownLayout'
import {CompletionPercent,hasItemMetadata,ItemMetadataToggle,useItemMetadataVisibility} from './ProductionItemTracking'
import {DepartmentSymbol} from './TagDepartmentSymbol'
import {writeBoardDrag} from './projectBoardDrag'
import {InspectorLists,type InspectorList} from './InspectorLists'

export {departmentTitle} from './InspectorAddItem'
export {SceneAssetLink} from './InspectorListView'

type ItemProps={mode:InspectorListMode;doc:Y.Doc;scene:string;asset:VisualAsset;readOnly:boolean;onOpen:(key:string)=>void;jump?:(id:string,start?:number,end?:number)=>void;notify:(s:string)=>void}
function SceneItem({doc,scene,asset,readOnly,onOpen,notify,mode}:ItemProps){
  const [over,drag]=useState(false)
  const nameLabel=presentationName(displayAssetName(asset.category,asset.name))
  async function drop(e:DragEvent){
    if(readOnly||!e.dataTransfer.types.includes('Files'))return
    e.preventDefault();e.stopPropagation();drag(false)
    const result=await attachFiles(doc,asset.key,[...e.dataTransfer.files]);notify(result.failed.length?'Could not load '+result.failed.join(', '):result.count+' attached to '+nameLabel)
  }
  return <li draggable onDragStart={e=>{
    const target=e.target as HTMLElement
    if(target.closest('input,textarea,.production-item-metadata,button.item-row-options')){e.preventDefault();return}
    if(e.dataTransfer.types.includes('application/x-cutroom-project-item'))return
    writeBoardDrag(e.dataTransfer,{key:asset.key,sceneId:scene},doc)
  }} data-drop={over||undefined} onDragOver={e=>{if(!readOnly&&e.dataTransfer.types.includes('Files')){e.preventDefault();e.stopPropagation();drag(true)}}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))drag(false)}} onDrop={e=>void drop(e)}>
    <InspectorAssetItem tracking doc={doc} sceneId={scene} asset={asset} mode={mode} readOnly={readOnly} onOpen={onOpen}/>
  </li>
}
type SceneProps={extraLists?:InspectorList[];doc:Y.Doc;scene:string;readOnly:boolean;jump:ItemProps['jump'];manage?:(tab:string)=>void}
export function SceneAssets({doc,scene,readOnly,jump,manage,extraLists=[]}:SceneProps){
  const openAsset=useOpenAsset(),{items,byScene}=visualInventory(doc)
  const members=(byScene.get(scene)||[]).filter(a=>a.category!=='Scene')
  const categories=activeDepartments(doc)
  const [mode,setMode]=useInspectorListView('departments')
  const [layout,setLayout]=useBreakdownLayout(scene)
  const [visibility,setVisibility]=useItemMetadataVisibility()
  const [notice,notify]=useState('')
  const [entry,editEntry]=useState({category:'',serial:0})
  function addIn(category:string){editEntry(prev=>({category,serial:prev.serial+1}))}
  function finish(){editEntry({category:'',serial:0})}
  const lists:InspectorList[]=categories.map(category=>{
    const rows=members.filter(a=>a.category===category).sort((a,b)=>a.name.localeCompare(b.name))
    return {id:'dept:'+category,title:departmentTitle(category,doc),symbol:<DepartmentSymbol doc={doc} category={category} size={15}/>,shareDrag:(data:DataTransfer)=>writeBoardDrag(data,{key:'@department',department:category,sceneId:scene},doc),hideWhenEmpty:true,color:departmentColor(doc,category),count:rows.length,detail:visibility.completion&&<CompletionPercent doc={doc} assetKeys={rows.map(row=>row.key)}/>,add:readOnly?undefined:{label:'Add '+noun(category)+' to '+departmentTitle(category,doc),run:()=>addIn(category)},action:manage?{label:'Open '+departmentTitle(category,doc)+' sheet',run:()=>manage(category)}:undefined,initialOpen:rows.length>0&&(layout==='columns'||category==='Cast'||category==='Props'),
      content:<div className="category-content">
        {!readOnly&&entry.category===category&&<AddItem key={scene+category} doc={doc} scene={scene} category={category} serial={entry.serial}
          known={[...items.values()].filter(a=>a.category===category).map(a=>a.name)} finish={finish}/>}
        <ul data-item-view={mode}>{rows.map(asset=><SceneItem mode={mode} key={asset.key} doc={doc} scene={scene} asset={asset} readOnly={readOnly} jump={jump} notify={notify} onOpen={k=>openAsset(k,scene)}/>)}</ul>
      </div>}
  })
  return <div className="inspector-inventory" data-tracking-fields={hasItemMetadata(visibility)||undefined}><InspectorLists key={scene} scope="scene" preferenceId={scene} rememberExpanded lists={[{id:'production',title:'Production',initialOpen:false,content:<SceneProduction doc={doc} members={members} categories={categories}/>},...lists,...extraLists]} layout={layout}
    actions={<><BreakdownLayoutControl value={layout} onChange={setLayout}/><InspectorListViewControl mode={mode} onChange={setMode}/><ItemMetadataToggle value={visibility} onChange={setVisibility}/></>}
    />
    {notice&&<small role="status">{notice}</small>}
  </div>
}

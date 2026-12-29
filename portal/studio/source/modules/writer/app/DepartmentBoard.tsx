'use client'
import type * as Y from 'yjs'
import ProjectMoodBoard from './ProjectMoodBoard'
import {departmentCanvasId} from './projectBoard'
import type {DepartmentBoardMode} from './dreamReferences'

type Props={doc:Y.Doc;undoManager?:Y.UndoManager|null;category:string;scene:string;readOnly:boolean;mode:DepartmentBoardMode}
export function DepartmentBoard({doc,category,scene,mode,readOnly,undoManager}:Props){
  const root=departmentCanvasId(mode,category,scene)
  return <ProjectMoodBoard directory initialMode={mode==='mood'&&!category?'Scenes':undefined} key={root} doc={doc} readOnly={readOnly} undoManager={undoManager} initialFolderId={root} baseFolder={root} scopeDepartment={category} scopeScene={scene}/>
}

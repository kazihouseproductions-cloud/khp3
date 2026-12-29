'use client'
import type {CSSProperties} from 'react'
import type * as Y from 'yjs'
import {DepartmentSymbol,useDepartmentSymbol} from './TagDepartmentSymbol'
import {departmentColor,setDepartmentColor} from './departmentColors'
import {setDepartmentSymbol} from './departmentSymbols'
import {SymbolPickerButton} from './SymbolPickerButton'

export function DepartmentColorButton({doc,category,label,readOnly}:{doc:Y.Doc;category:string;label:string;readOnly:boolean}){
  const symbol=useDepartmentSymbol(doc,category),color=departmentColor(doc,category)
  return <SymbolPickerButton doc={doc} subject={category} label={label} readOnly={readOnly} value={symbol} save={value=>setDepartmentSymbol(doc,category,value)} color={color} onColor={value=>setDepartmentColor(doc,category,value)}>
    <span className="dept-symbol-chip" style={{'--department-ink':color} as CSSProperties}><DepartmentSymbol doc={doc} category={category} size={16}/></span>
  </SymbolPickerButton>
}

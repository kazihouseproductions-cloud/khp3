import {ChevronLeft,X} from 'lucide-react'

type Props={back?:()=>void;close?:()=>void;label?:string;closeLabel?:string;className?:string;showText?:boolean}
export function InspectorReturn({back,close,label='Back to previous view',closeLabel='Close panel',className='',showText=false}:Props){
  const Icon=back?ChevronLeft:X,title=back?label:closeLabel
  return <button type="button" className={('pane-return '+className).trim()} title={title} aria-label={title} onClick={back||close}>
    <Icon size={16} strokeWidth={1.8} aria-hidden/>{showText&&<span>Back</span>}
  </button>
}

export type DepartmentLayout={
  cardList?:boolean;cardWidths?:Record<string,number>;productionAfter?:string;cardWidth:number; mode:'board'|'sheet'|'packed'|'scriptCards'; itemView:'names'|'both'|'pictures'; hiddenItems:string[]; scriptRange:'full'|'scene'; pictures:boolean; sceneCovers:boolean; zoom:number; favorScript:boolean; order:string[]; visibility:Record<string,boolean>
  widths:Record<string,number>; heights:Record<string,number>
}
export const productionColumn='@view/production'
export const dreamColumn='@view/dream'
export const scriptColumn='@view/script'
export const departmentLabel=(category:string)=>category===productionColumn?'Production':category===dreamColumn?'Dreamboard':category===scriptColumn?'Screenplay':category==='Wardrobe'?'Costumes':category
const firstColumns=['Cast','Props','Locations','Wardrobe','Art',dreamColumn]
export function orderedDepartments(userOrder:string[],registered:string[],used:string[],available:string[]){
  return [...new Set([...userOrder,...firstColumns,...registered,...used,...available])].filter(c=>c!=='Scene'&&c!==scriptColumn&&[...firstColumns,...registered,...used,...available].includes(c))
}
export function defaultDepartment(c:string,registered:string[],used:Set<string>){return c===productionColumn||firstColumns.includes(c)||registered.includes(c)||used.has(c)}
export function hiddenAfter(order:string[],shown:string[],visibility:Record<string,boolean>){
  const result:Record<string,string[]>={};let last=scriptColumn
  for(const c of order){if(shown.includes(c))last=c;else if(visibility[c]===false)(result[last]??=[]).push(c)}
  return result
}
export function moveDepartment(order:string[],from:string,to:string,after:boolean){
  if(from===to||!order.includes(from)||!order.includes(to))return order
  const rest=order.filter(name=>name!==from)
  rest.splice(rest.indexOf(to)+(after?1:0),0,from)
  return rest
}
export const initialDepartmentLayout=():DepartmentLayout=>({cardWidth:258,mode:'board',itemView:'both',hiddenItems:[],scriptRange:'full',pictures:true,sceneCovers:true,zoom:100,favorScript:true,order:[],visibility:{},widths:{},heights:{}})
export function readDepartmentLayout(project:string):DepartmentLayout{
  const defaults=initialDepartmentLayout()
  try{
    const prefs=JSON.parse(localStorage.getItem('cutroom.departmentLayout.'+project)||'{}')
    const visibility=prefs.visibility??JSON.parse(localStorage.getItem('cutroom.departments.'+project)||'{}')
    const sizes=(data:unknown,low:number,high:number)=>Object.fromEntries(Object.entries(data||{}).filter(([,v])=>typeof v==='number'&&v>=low&&v<=high)) as Record<string,number>
    return {cardList:prefs.cardList===true,cardWidths:sizes(prefs.cardWidths,150,640),productionAfter:typeof prefs.productionAfter==="string"?prefs.productionAfter:"",cardWidth:[210,258,328].includes(prefs.cardWidth)?prefs.cardWidth:258,mode:['sheet','packed','scriptCards'].includes(prefs.mode)?prefs.mode:'board',
      itemView:['names','pictures','both'].includes(prefs.itemView)?prefs.itemView:prefs.pictures===false?'names':'both',
      hiddenItems:Array.isArray(prefs.hiddenItems)?prefs.hiddenItems.filter((k:unknown)=>typeof k==='string'):[],scriptRange:prefs.scriptRange==='scene'?'scene':'full',pictures:prefs.pictures!==false,sceneCovers:prefs.sceneCovers!==false,
      zoom:[75,90,100,110,125,150,175,200].includes(prefs.zoom)?prefs.zoom:100,favorScript:prefs.favorScript!==false,
      order:Array.isArray(prefs.order)?prefs.order.filter((x:unknown)=>typeof x==='string'):[],
      visibility:Object.fromEntries(Object.entries(visibility||{}).filter(([,v])=>typeof v==='boolean')) as Record<string,boolean>,
      widths:sizes(prefs.widths,100,940),heights:sizes(prefs.heights,72,2600)}
  }catch{return defaults}
}

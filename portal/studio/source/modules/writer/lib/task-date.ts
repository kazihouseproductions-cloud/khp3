export function validTaskDate(raw:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(raw))return false
  const day=new Date(raw+'T00:00:00Z')
  return Number.isFinite(day.getTime())&&day.toISOString().slice(0,10)===raw
}

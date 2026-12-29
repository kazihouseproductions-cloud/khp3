export function columnName(n){
 let s=''
 for(n++;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s
 return s
}
export function formula(raw,get,rows,cols,seen=new Set(),budget={remaining:10000}){
 if(!raw.startsWith('='))return raw
 const ref=code=>[parseInt(code.match(/\d+/)[0])-1,[...code.match(/[A-Z]+/)[0]].reduce((a,x)=>26*a+x.charCodeAt(0)-64,0)-1]
 const number=(r,c)=>{
 const key=r+'/'+c
 if(--budget.remaining<0||seen.has(key)||seen.size>80||r<0||r>=rows||c<0||c>=cols)throw Error()
 const n=Number(formula(get(r,c),get,rows,cols,new Set([...seen,key]),budget))
 if(!Number.isFinite(n))throw Error()
 return n
 }
 try{
 const text=raw.slice(1).toUpperCase().replace(/\s/g,'')
 const m=text.match(/^(SUM|AVERAGE|MIN|MAX|COUNT)\(([A-Z]+\d+):([A-Z]+\d+)\)$/)
 if(m){
 const [a,b]=ref(m[2]),[x,y]=ref(m[3]),v=[]
 if((x-a+1)*(y-b+1)>budget.remaining||a<0||b<0||x>=rows||y>=cols||a>x||b>y)throw Error()
 for(let r=a;r<=x;r++)for(let c=b;c<=y;c++)if(get(r,c)!=='')v.push(number(r,c))
 const sum=v.reduce((s,n)=>s+n,0)
 return String(m[1]==='COUNT'?v.length:m[1]==='SUM'?sum:!v.length?'':m[1]==='AVERAGE'?sum/v.length:m[1]==='MIN'?Math.min(...v):Math.max(...v))
 }
 const tokens=text.match(/[A-Z]+\d+|\d+(?:\.\d+)?|[+*/-]/g)
 if(!tokens||tokens.join('')!==text||tokens.length%2===0)throw Error()
 let total=0,term=0
 for(let i=0;i<tokens.length;i+=2){
  const t=tokens[i],n=/^[A-Z]/.test(t)?number(...ref(t)):Number(t),op=tokens[i-1]||'+'
  if(op==='*')term*=n
  else if(op==='/')term/=n
  else if(op==='+'||op==='-'){total+=term;term=op==='+'?n:-n}
  else throw Error()
 }
 return Number.isFinite(total+term)?String(total+term):'#ERROR'
 }catch{return '#ERROR'}
}

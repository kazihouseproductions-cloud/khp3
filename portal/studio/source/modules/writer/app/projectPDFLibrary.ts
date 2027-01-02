// Cutroom runs in srcdoc. Give PDF.js the actual same-origin module worker
// instead of its generated cross-origin wrapper. The worker belongs to this frame.
export async function loadProjectPDF(){
  const [path,workerURL]=parent.qStudio.pdfAssets()
  const lib=await import(/* @vite-ignore */path)
  if(!lib.GlobalWorkerOptions.workerPort){
    const worker=new Worker(workerURL,{type:'module'})
    lib.GlobalWorkerOptions.workerSrc=workerURL
    lib.GlobalWorkerOptions.workerPort=worker
    window.addEventListener('pagehide',()=>{
      lib.GlobalWorkerOptions.workerPort=null
      worker.terminate()
    },{once:true})
  }
  return lib
}

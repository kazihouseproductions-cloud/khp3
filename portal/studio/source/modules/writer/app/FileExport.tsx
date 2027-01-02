'use client'
import { useRef, useState } from 'react'
import { Download, Copy, ExternalLink, Save } from 'lucide-react'

export type ExportFile = { name: string; content: string }
export function exportName(title: string, ext: string) {
  return (Array.from(title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim()).slice(0,110).join('') || 'Screenplay') + '.' + ext
}
type Picker = (opts: { suggestedName: string }) => Promise<{ createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }> }>

export default function FileExport({ file, scriptId }: { file: ExportFile; scriptId?: string }) {
  const [notice, setNotice] = useState('')
  const [showText, setShowText] = useState(false)
  const raw = useRef<HTMLTextAreaElement>(null)
  const picker = (window as Window & { showSaveFilePicker?: Picker }).showSaveFilePicker
  async function copy() {
    try { await navigator.clipboard.writeText(file.content); setNotice('File contents copied.'); }
    catch { setShowText(true); setNotice('Select and copy the file contents below.'); requestAnimationFrame(() => raw.current?.select()) }
  }
  async function saveOnDevice() {
    try {
      const handle = await picker!.call(window, { suggestedName: file.name })
      const stream = await handle.createWritable()
      await stream.write(new Blob([file.content])); await stream.close()
      setNotice('File saved.')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNotice('File picker unavailable in this view. Use Download or open Cutroom in a browser tab.')
    }
  }
  const draft = new URLSearchParams(window.location.search).get('draft')
  const path = process.env.KHP_AUTH ? parent.qStudio.link() : scriptId ? '/?script=' + encodeURIComponent(scriptId) : draft ? '/?draft=' + encodeURIComponent(draft) : '/'
  function downloadLocal() {
    const url = URL.createObjectURL(new Blob([file.content], {type:'application/octet-stream'}))
    const link = document.createElement('a')
    link.href = url; link.download = file.name; link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  return <div className="export-ready">
    <strong className="export-name">{file.name}</strong>
    {process.env.KHP_AUTH || draft || file.name.endsWith('.cutroom') ? <button type="button" className="primary" onClick={downloadLocal}><Download size={16}/>Download {file.name.split('.').at(-1)?.toUpperCase()}</button> : <form action="/api/download" method="post">
      <input type="hidden" name="filename" value={file.name}/>
      <input type="hidden" name="content" value={file.content}/>
      <button type="submit" className="primary"><Download size={16}/>Download {file.name.split('.').at(-1)?.toUpperCase()}</button>
    </form>}
    {!process.env.KHP_AUTH && scriptId && /\.(fdx|fountain)$/.test(file.name) && <a className="line-btn" href={'/api/download?script='+encodeURIComponent(scriptId)+'&format='+file.name.split('.').at(-1)} target="_blank" rel="noopener noreferrer"><Download size={15}/>Download last synced copy</a>}
    {picker && <button type="button" className="line-btn" onClick={saveOnDevice}><Save size={15}/>Save file on this device…</button>}
    <button type="button" className="line-btn" onClick={copy}><Copy size={15}/>Copy file contents</button>
    <a className="line-btn" href={path} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/>Open Cutroom in a browser tab</a>
    <p>If ChatGPT blocks the download, open the script in a browser tab and choose Export there.</p>
    {notice && <p role="status">{notice}</p>}
    {showText && <textarea ref={raw} readOnly aria-label="Exported file contents" value={file.content} onFocus={e=>e.currentTarget.select()}/>}
  </div>
}

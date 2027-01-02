import { picture } from "./media.mjs";
import { allPages } from "../client.mjs";

// The original board owns the review button. A request refers to the exact
// versioned inputs in this room. Only the configured local worker gets a job.
export function localGenerator(q,doc,client,signal) {
  const jobs=new Map();
  const editable=()=>doc.can_bind && !q.view && !signal.aborted;
  const policy=()=>editable()?{
    project:doc.project_id,board:doc.id,demo:false,local:true,
    draftOnly:!doc.text_generation && !doc.reference_generation,
    audience:"People with access to this project file",estimate:"Local queue",
  }:null;
  const fail=message=>{throw Object.assign(new Error(message),{status:409});};
  const save=async()=>{
    if (!editable() || !await q.finish()) fail("Save the board before generating.");
  };
  async function convert(key,job,preview) {
    if (job.board_id!==doc.id) fail("This job belongs to another board.");
    const phase=({ready:"Ready",failed:"Failed",stale:"Failed",queued:"Queued",running:"Generating"})[job.state];
    const result={id:key,phase,preview,error:job.state==="stale"?"Inputs changed. Review the current notes.":job.reason};
    if (job.output) {
      const {file_id,version_id}=job.output;
      const v=await client.getFileVersion(file_id,version_id,{signal});
      result.result={file:file_id,version:v.number};
    }
    return result;
  }
  return {
    policy,save,
    async generate(id,key,preview,input) {
      if (!input || input.style || input.quality!=="Standard" || input.aspect!=="1:1")
        fail("The configured worker accepts the standard square profile and connected notes only.");
      await save();
      const {sequence,content}=q.snapshot();
      const node=content.nodes.find(n=>n.id===id);
      if (!node || node.kind!=="generator") fail("Reopen this board and check the source cards.");
      const sources=node.sources.map(k=>content.nodes.find(n=>n.id===k));
      const notes=sources.filter(n=>n.kind==="text");
      if (!notes.length || notes.length!==input.notes.length ||
          notes.some((n,i)=>n.id!==input.notes[i].id || n.text.trim()!==input.notes[i].text))
        fail("Check the exact connected notes before generating.");
      const refs=sources.filter(n=>n.kind==="image");
      if (refs.length) fail("Review the reference image in File before generating.");
      if (!doc.text_generation) fail("Local generation is unavailable.");
      const job=await client.generateImage(doc.id,id,{generation:doc.generation,sequence,
        inputs:[node,...sources].map(({id,revision})=>({id,revision})),
        prior:node.output?.version_id||null},{signal,requestId:key});
      jobs.set(key,{id:job.id,preview});
      return convert(key,job,preview);
    },
    async status(key){
      const info=jobs.get(key);
      const job=await client.getGeneration(info?.id||key,{signal});
      return convert(key,job,info?.preview||"");
    },
    async image({file,version}){
      const rows=await allPages((query,opts)=>client.listFileVersions(file,query,opts),{},signal);
      const item=rows.find(row=>row.number===version);
      if (!item) fail("This image version is unavailable.");
      return picture({file_id:file,version_id:item.id});
    },
  };
}

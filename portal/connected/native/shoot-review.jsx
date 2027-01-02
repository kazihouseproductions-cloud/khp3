import {useState} from "react";
import {Btn} from "../../form-controls";
import {usePortalSession,accessProblem} from "../../session-ui";
import {useCommand} from "../tasks";

export function ShootReview({shooting,close}) {
  const {client}=usePortalSession();
  const {doc,revision,rows}=shooting;
  const [left,remaining]=useState(rows),[preview,show]=useState(null),[waiting,busy]=useState(false),[error,warn]=useState("");
  const {submit,notice,blocked}=useCommand(()=>{
    remaining(list=>list.filter(row=>row.id!==preview.id));
    show(null);
  });
  async function review(row){
    busy(true);
    warn("");
    try {
      const {id,proposed,current}=row;
      const result=proposed?await client.saveShootCall(doc.id,id,{
        intent:"preview",base_version:doc.version,revision_id:revision,
        document_id:doc.id,source_id:id,call_version:current?.version||null,...proposed,
      }):null;
      show({...row,result});
    } catch(e){warn(accessProblem(e));}
    finally{busy(false);}
  }
  const when=call=>call.day+" · "+call.wall_time+" "+call.zone+" · "+call.minutes+" min";
  return <div className="stack">
    {left.length===0?<><p role="status">{rows.length?"Shooting calendar updated.":"No changes to publish."}</p>
      <Btn onClick={close}>Done</Btn></>:preview?<fieldset className="stack" disabled={blocked}>
      <strong>{preview.label}</strong>
      {preview.result?preview.result.effects.map((line,i)=><p key={i}>{line}</p>):
        <p>Remove the published call for {when(preview.current)} from the calendar?</p>}
      <div className="row wrap">
        <Btn onClick={()=>show(null)}>Back</Btn>
        <Btn className="primary" onClick={()=>submit(opts=>preview.result?
          client.saveShootCall(doc.id,preview.id,{intent:"confirm",base_version:preview.result.base_version,review_id:preview.result.review_id},opts):
          client.cancelShootCall(doc.id,preview.id,{base_version:preview.current.version},opts))}>
          {preview.result?"Confirm shooting call":"Confirm cancellation"}
        </Btn>
      </div>
    </fieldset>:<>
      <p>Review each change to {doc.title}. Only confirmed calls change the calendar.</p>
      {left.map(row=><section key={row.id} className="stack">
        <strong>{row.label}</strong><span>{when(row.proposed||row.current)}</span>
        <Btn disabled={waiting} onClick={()=>review(row)}>{row.proposed?"Review shooting call":"Review cancellation"}</Btn>
      </section>)}
    </>}
    {error&&<p role="alert">{error}</p>}
    {notice}
  </div>;
}

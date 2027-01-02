import { storyboard } from "./references";
import { writingPlan, mergeWriting } from "./writing-plan.mjs";
import { cutPlan,timeline } from "./cut-plan.mjs";
import { liveDocument, writingDocument } from "./live-document.mjs";
import { moodPlan } from "./mood-plan.mjs";
import { useRef } from "react";
import { NativeWorkspace } from "./workspace";
import { storyPlan } from "./story-plan.mjs";

function story(session, initial) {
  return {
    ...liveDocument(session,initial,storyPlan),
    storyMode:true,
    story() { return storyboard(this.read()); },
    refresh() { window.dispatchEvent(new Event("storychange")); },
    selectPanel:id=>session.current?.select({kind:"panel",id}),
    saveStory(data) { return this.commit({...data,documentId:this.documentKey}); },
  };
}

export function NativeMood({session,state,...props}) {
  const adapter = useRef();
  if (!state.lastSync) return <props.Header doc={props.doc} status={props.status} />;
  if (!adapter.current) adapter.current = liveDocument(session,state,(saved,next)=>moodPlan(saved,next,props.doc.id));
  return <NativeWorkspace {...props} state={state} binding={{
    ...adapter.current, view:!state.canEdit, board:true, portalMood:props.doc.id,
  }}/>;
}

export function NativeStory({session, state, ...props}) {
  const adapter = useRef();
  if (!state.lastSync) return <props.Header doc={props.doc} status={props.status} />;
  if (!adapter.current) adapter.current = story(session, state);
  return <NativeWorkspace {...props} state={state} binding={{
    ...adapter.current, storyReadOnly:!state.canEdit, view:!state.canEdit,
  }} />;
}

export function NativeCut({session,state,...props}) {
  const adapter = useRef();
  if (!state.lastSync) return <props.Header doc={props.doc} status={props.status} />;
  if (!adapter.current) adapter.current = {
    ...liveDocument(session,state,cutPlan),
    alias:crypto.randomUUID(),
    currentTimeline() {
      const cut=this.read(),project=timeline(cut,this.title,this.picture,this.takeAuthors,s=>this.review.list(s,this.boardStatus));
      return {revision:1,checkpoints:[],aliasSeed:this.alias,project};
    },
    async save({saved}) {
      const outgoing=this.read().id;
      await this.commit(saved);
      const {sequence,content}=this.snapshot();
      if(content.id!==outgoing)this.clearSource?.();
      await this.review.save(saved.project.feedback,content,sequence);
    },
    flushNative() { return this.flush(); },
    storyReadOnly:true,
  };
  return <NativeWorkspace {...props} state={state} binding={{
    ...adapter.current, view:!state.canEdit,
  }}/>;
}

export function NativeWriting({session,state,...props}) {
  const adapter=useRef();
  if (!state.lastSync) return <props.Header doc={props.doc} status={props.status}/>;
  if (!adapter.current) adapter.current=writingDocument(session,state,writingPlan,mergeWriting);
  return <NativeWorkspace {...props} state={state} binding={{
    ...adapter.current, view:!state.canEdit, writing:true, mode:props.doc.kind,
  }} />;
}

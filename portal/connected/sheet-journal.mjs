import {tables} from "./native/catalog-names.mjs";
import { recoverFiles } from "./native/take-files.mjs";
import { recoverMix } from "./native/sound-plan.mjs";
import { shotInfo } from "./native/shot-info.mjs";
import { deviceWriter, removeEntry, unsealEntry } from "./device-journal.mjs";

const uuid = (id) =>
  typeof id === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);

function check(ok) {
  if (!ok) throw new Error("Invalid sheet recovery");
}

// The server validates the complete material schema again. Device recovery
// only admits bounded JSON fields owned by this editor.
function writerFields(value,keys) {
  check(value && typeof value==="object" && !Array.isArray(value));
  const allowed=new Set(keys.split(" "));
  check(Object.keys(value).every(key=>allowed.has(key)));
  const valid=(v,depth)=>{
    check(depth<=16);
    if(typeof v==="string")check(v.length<=16384&&!v.includes("\0"));
    else if(v && typeof v==="object") for(const [key,item] of Object.entries(v)){
      check(!["__proto__","constructor","prototype"].includes(key));
      valid(item,depth+1);
    }else check(v==null || typeof v==="boolean" || Number.isFinite(v));
  };
  valid(value,0);
  check(new TextEncoder().encode(JSON.stringify(value)).length<=64000);
  return structuredClone(value);
}

function writingEdit(edit,format) {
  const {operation,after,before,remove,entries}=edit;
  if(operation==="writer.material") {
    const {key,material}=edit;
    const catalog=typeof key==="string"&&key.startsWith("catalog/")&&tables.includes(key.slice(8));
    check(key==="layout"||uuid(key)||(format==="script/1"&&(key==="breakdown"||catalog)));
    if(material===null)return {operation,key,material};
    const allowed={
      catalog:"name values",
      breakdown:"tags",
      item:"key label department",
      artwork:"owner dreamDepartment dreamScene image photo assignedTo dueDate description revisedAt",
      reel:"key files flow width fit seconds",
      beat:"position title description sceneId status canvasX canvasY nextBeat beatColor independentColor",
      dialogue:"blockId position text",
      shooting:"scriptId sceneId language author created number shot strokeGroup strokeX shotName name camera rating filename description note transcript marks",
      layout:"board originalLanguage title author credit source draftDate contact copyright sceneNumbers sceneNumberLocked autoSceneNumbers initialSceneNumber sceneNaming summarySource",
      revision:"name on color",
      reference:"title rank body",
      pdf:"title rank file pdfHash pdfBytes",
      sheet:"title rank rows headings order cells",
      slides:"title rank slides",
      google:"title rank url",
      link:"title rank url",
      treatment:"title rank overview scenes",
      "document-template":"title rank body",
      "treatment-template":"title rank overview scenes",
    };
    check(material && Object.hasOwn(allowed,material.kind) && (key==="layout")===(material.kind==="layout"));
    check((key==="breakdown")===(material.kind==="breakdown") && catalog===(material.kind==="catalog"));
    if(catalog)check(key==="catalog/"+material.name&&material.values&&typeof material.values==="object"&&!Array.isArray(material.values));
    if(["beat","shooting","dialogue","artwork","reel","item"].includes(material.kind))check(format==="script/1");
    if(material.kind==="pdf"){
      check(format==="script/1"&&uuid(material.file?.file_id)&&uuid(material.file?.version_id));
      check(/^[a-f0-9]{64}$/.test(material.pdfHash)&&Number.isSafeInteger(material.pdfBytes)&&material.pdfBytes>0&&material.pdfBytes<=33554432);
    }
    if(["google","link"].includes(material.kind)){
      const url=new URL(material.url);
      check(["https:","http:"].includes(url.protocol)&&!url.username&&!url.password);
    }
    return {operation,key,material:writerFields(material,"kind "+allowed[material.kind])};
  }
  check(operation==="writer.splice" && (after===null||uuid(after)) && (before===null||uuid(before)));
  check(Array.isArray(remove) && remove.length<=512 && remove.every(uuid));
  check(Array.isArray(entries) && entries.length<=512 && (entries.length||remove.length));
  const text = value => {
    check(typeof value==="string" && value.length<=32768 && !value.includes("\0"));
    return value;
  };
  const rows=entries.map(row=>{
    const {id,kind}=row;
    check(uuid(id));
    if(format==="slides/1") {
      check(kind==="slide");
      return {kind,id,title:text(row.title),body:text(row.body)};
    }
    if(format==="script/1") {
      check(kind==="block" && typeof row.pageBreak==="boolean");
      const block={kind,id,type:text(row.type),text:text(row.text),pageBreak:row.pageBreak};
      if(row.info) block.info=writerFields(row.info,"translations sceneNumber sceneNumberStart sceneNumberRemoved sceneNumberAutomatic insertedSceneNumber dualGroup dualSide alignment sceneTitles sceneColors sceneCardInfo sceneMoods synopses sceneSummaryBindings beatSheetHeadings bookmarks cuts notes");
      if (!row.runs) return block;
      check(Array.isArray(row.runs) && row.runs.length<=1024);
      const runs=row.runs.map(r=>{
        const attributes={};
        for(const [key,value] of Object.entries(r.attributes||{})) {
          if (["bold","italic","underline"].includes(key)) check(typeof value==="boolean");
          else {
            check(["highlight","revisionColor","revisionAuthor","revisionWriter","fdxRevisionId"].includes(key));
            check(text(value).length<=160);
          }
          attributes[key]=value;
        }
        return {insert:text(r.insert),...(r.attributes?{attributes}:{})};
      });
      check(!runs.length || runs.map(r=>r.insert).join("")===block.text);
      return {...block,runs};

    }
    check(format==="word/1" && kind==="paragraph" && Array.isArray(row.runs) && row.runs.length<=1024);
    const runs=row.runs.map(r=>{
      const attributes={};
      for(const [key,value] of Object.entries(r.attributes||{})) {
        check(["bold","italic","underline","script","size"].includes(key));
        check(typeof value==="boolean" || Number.isSafeInteger(value) || ["sub","super"].includes(value));
        attributes[key]=value;
      }
      return {insert:text(r.insert),...(r.attributes?{attributes}:{})};
    });
    const result={id,kind,runs};
    if (row.align) result.align=text(row.align);
    if (row.list) {
      const {kind,depth,base}=row.list;
      check(Number.isSafeInteger(depth));
      result.list={kind:text(kind),depth,...(base?{base:text(base)}:{})};
    }
    return result;
  });
  return {operation,after,before,remove,entries:rows};
}

function creativeEdit(edit, format) {
  const { operation, id } = edit;
  check(uuid(id));
  const number = (n, min = 1, max = 86400) =>
    Number.isSafeInteger(n) && n >= min && n <= max;
  const text = (value, max = 2048) =>
    typeof value === "string" && value.length <= max && !value.includes("\0");
  const result = { operation, id };
  const copy = (key, valid) => {
    check(valid);
    result[key] = edit[key];
  };
  if (format === "story/1") {
    switch (operation) {
      case "story.maps":
        copy("bible39",edit.bible39===null||uuid(edit.bible39));
        for(const key of ["scenePlans51","defaultMaps51"]){
          const table=edit[key];
          check(Object.keys(table).length<=512&&Object.keys(table).every(id=>text(id)));
          result[key]=writerFields({table},"table").table;
        }
        break;
      case "story.mix":
        result.sounds=recoverMix(edit.sounds,uuid);
        break;
      case "story.script": {
        if (edit.script===null) result.script=null;
        else {
          const {name,rows}=edit.script;
          check(text(name,255) && Array.isArray(rows) && rows.length>0 && rows.length<=2048);
          result.script={name,rows:rows.map(({id,type,text:value})=>{
            check(uuid(id)&&text(type,80)&&text(value,16384));
            return {id,type,text:value};
          })};
        }
        break;
      }
      case "story.settings":
        copy("width",[640,1280,1920,2048,3840,4096].includes(edit.width));
        copy("fps",[12,24,25,30].includes(edit.fps));
        copy("timeMode",["Frames","Seconds","Timecode"].includes(edit.timeMode));
        break;
      case "panel.feedback": {
        const {id,text:body,image,frame}=edit.note;
        check(uuid(id)&&text(body)&&(frame===null||number(frame,0,432000))&&!!body.trim()!==!!image);
        check(image===null||(uuid(image.file_id)&&uuid(image.version_id)));
        result.note={id,text:body,frame,image:image&&{file_id:image.file_id,version_id:image.version_id}};
        break;
      }
      case "panel.resolve":
        copy("review_id",uuid(edit.review_id));
        copy("done",typeof edit.done==="boolean");
        copy("previous",typeof edit.previous==="boolean");
        break;
      case "panel.call": {
        if(edit.call45===null)result.call45=null;
        else {
          const {shootDay,shootStart,shootMinutes}=edit.call45;
          check(text(shootDay,10)&&/^\d{4}-\d\d-\d\d$/.test(shootDay)&&
            shootDay>="1900-01-01"&&shootDay<"9999-01-01"&&
            Number.isFinite(Date.parse(shootDay))&&new Date(shootDay).toISOString().startsWith(shootDay));
          check(number(shootStart,0,1439)&&number(shootMinutes,1,1440-shootStart));
          result.call45={shootDay,shootStart,shootMinutes};
        }
        break;
      }
      case "panel.motion": {
        const point=({x,y,zoom})=>{
          check([x,y,zoom].every(Number.isFinite) && Math.abs(x)<=50 && Math.abs(y)<=50 && zoom>=1 && zoom<=4);
          return {x,y,zoom};
        };
        const {cameraA,cameraB,speed}=edit.motion;
        check(Number.isFinite(speed) && speed>=0.5 && speed<=3);
        result.motion={cameraA:point(cameraA),cameraB:point(cameraB),speed};
        break;
      }
      case "shot.append":
        copy("scene", text(edit.scene, 40) && edit.scene.trim());
        copy("panel", uuid(edit.panel));
        if (edit.description !== undefined)
          copy("description", text(edit.description));
        break;
      case "panel.append":
        copy("shot", uuid(edit.shot));
        if (edit.caption !== undefined) copy("caption", text(edit.caption));
        if (edit.frames !== undefined) copy("frames", number(edit.frames));
        break;
      case "shot.remove":
      case "panel.remove":
        break;
      case "shot.direction": {
        copy("scene",text(edit.scene,40) && edit.scene.trim());
        const metadata={};
        for(const key of ["heading","location","sceneId","action","dialogue","cameraNotes","camera"]) {
          check(text(edit.direction[key]));
          metadata[key]=edit.direction[key];
        }
        for(const key of ["tags","tagKeys","characters"]){
          const list=edit.direction[key];
          check(Array.isArray(list)&&list.length<=128&&list.every(s=>text(s)));
          metadata[key]=list;
        }
        metadata.extra=edit.direction.extra.map(({id,title,value})=>{
          check(uuid(id)&&text(title)&&text(value));
          return {id,title,value};
        });
        if (edit.direction.passages) {
          const {passages,follow71,derived71,excluded}=edit.direction;
          check(typeof follow71==="boolean" && Array.isArray(passages) && passages.length<=128);
          metadata.follow71=follow71;
          metadata.passages=passages.map(({id,start,end,text:excerpt})=>{
            check(uuid(id)&&number(start,0,32768)&&number(end,start,32768)&&text(excerpt));
            return {id,start,end,text:excerpt};
          });
          const values=list=>{
            check(Array.isArray(list)&&list.length<=128&&list.every(s=>text(s)));
            return list;
          };
          metadata.excluded=values(excluded);
          metadata.derived71={tags:values(derived71.tags),tagKeys:values(derived71.tagKeys),characters:values(derived71.characters)};
        }
        const dir=edit.direction;
        for(const [key,valid] of Object.entries({
          shootStart:n=>number(n,0,1439),shootMinutes:n=>number(n,1,1440),shootOrder:Number.isFinite,
          masterPanelId:uuid,shootDay:text,map50:text,mapped51:b=>typeof b==="boolean",
        }))if(dir[key]!=null){
          check(valid(dir[key]));
          metadata[key]=dir[key];
        }
        if(dir.origins41!=null){
          const entries=Object.entries(dir.origins41);
          check(entries.length<=128&&entries.every(([k,v])=>text(k)&&text(v)));
          metadata.origins41=Object.fromEntries(entries);
        }
        if(dir.plan62!=null){
          check(typeof dir.plan62==="object"&&!Array.isArray(dir.plan62));
          metadata.plan62={};
          for(const key of ["stage","route","owner","start","due"])if(dir.plan62[key]!=null){
            check(text(dir.plan62[key]));
            metadata.plan62[key]=dir.plan62[key];
          }
        }
        for(const key of ["angle42","zone50"])if(dir[key]!=null){
          const {id,name,owner,mapKey,kind}=dir[key];
          check([id,name,owner,mapKey].every(s=>text(s))&&["angle","zone","pin"].includes(kind));
          metadata[key]={id,name,owner,mapKey,kind};
        }
        result.direction=metadata;
        break;
      }
      case "shot.description":
      case "panel.caption":
      case "panel.camera":
        copy("value", text(edit.value));
        break;
      case "panel.retime":
        copy("frames", number(edit.frames));
        copy("previous", number(edit.previous));
        break;
      case "shot.move":
      case "panel.move":
        for (const key of ["previous", "before", "after"])
          copy(key, edit[key] === null || uuid(edit[key]));
        break;
      default:
        check(false);
    }
  } else if (format === "cut/1") {
    if(operation==="cut.sequence"){
      copy("version",number(edit.version,0,Number.MAX_SAFE_INTEGER));
      copy("active_id",uuid(edit.active_id));
      copy("duplicate",typeof edit.duplicate==="boolean");
      check(Array.isArray(edit.items)&&edit.items.length>=1&&edit.items.length<=32);
      const ids=new Set(edit.items.map(s=>s.id));
      check(ids.size===edit.items.length&&ids.has(edit.active_id));
      result.items=edit.items.map(({id,name})=>{
        check(uuid(id)&&text(name,70)&&name.trim());
        return {id,name:name.trim()};
      });
      return result;
    }
    if(operation==="cut.mix"){
      copy("version",number(edit.version,0,Number.MAX_SAFE_INTEGER));
      result.sounds=recoverMix(edit.sounds,uuid);
      return result;
    }
    if(operation==="cut.layers"){
      copy("version",number(edit.version,0,Number.MAX_SAFE_INTEGER));
      const layers=edit.layers;
      check(Array.isArray(layers)&&layers.length>=1&&layers.length<=4&&layers[0].id==="parent");
      check(new Set(layers.map(l=>l.id)).size===layers.length);
      result.layers=layers.map(({id,name,visible,muted,locked},i)=>{
        check((!i||uuid(id)||/^track-[1-3]$/.test(id))&&text(name,120)&&name.trim());
        check([visible,muted,locked].every(v=>typeof v==="boolean"));
        return {id,name,visible,muted,locked};
      });
      return result;
    }
    check(
      ["clip.append", "clip.move", "clip.visible", "clip.select","clip.details","clip.audio","clip.info","clip.layout","clip.remove","take.files","take.details"].includes(
        operation,
      ),
    );
    if (operation === "clip.append")
      copy("label", text(edit.label, 120) && edit.label.trim());
    else copy("version", number(edit.version, 1, Number.MAX_SAFE_INTEGER));
    if (operation==="clip.remove") return result;
    if(operation==="clip.move" || operation==="clip.select"){
      if(edit.speed_quarters!=null)copy("speed_quarters",[1,2,3,4,5,6,8,12,16].includes(edit.speed_quarters));
      if(edit.play_frames!=null)copy("play_frames",number(edit.play_frames));
    }
    if(operation==="take.files"){
      copy("take_id",uuid(edit.take_id));
      result.attachments=recoverFiles(edit.attachments,uuid);
    } else if(operation==="clip.info"){
      result.info=shotInfo(edit.info);
    } else if (operation==="clip.layout") {
      const {parent_id,group_id,spacer}=edit.layout;
      check((parent_id===null || uuid(parent_id)) && (group_id===null || uuid(group_id)) && typeof spacer==="boolean");
      result.layout={parent_id,group_id,spacer};
      if(edit.layout.anchor_frame!=null){
        check(number(edit.layout.anchor_frame,0,86400));
        result.layout.anchor_frame=edit.layout.anchor_frame;
      }
    } else if (operation==="clip.audio") {
      const {gain,muted,take_id}=edit.audio;
      check(Number.isFinite(gain) && gain>=0 && gain<=1 && typeof muted==="boolean");
      check(take_id===null || (!muted && uuid(take_id)));
      result.audio={gain,muted,take_id};
    } else if (operation==="clip.details") {
      copy("label",text(edit.label,120)&&edit.label.trim());
      const {length,spec}=edit.details;
      check(number(length));
      result.details={length,spec:{}};
      for (const [key,v] of Object.entries(spec)) {
        check(["scale","x","y","rotation","opacity","cropTop","cropBottom","cropLeft","cropRight","transition46","fadeIn","fadeOut"].includes(key) && Number.isFinite(v));
        result.details.spec[key]=v;
      }
    } else if (operation === "clip.visible")
      copy("visible", typeof edit.visible === "boolean");
    else if (operation === "clip.select" || operation === "take.details") {
      copy("take_id",uuid(edit.take_id));
      if(operation==="take.details"){
        copy("stage",text(edit.stage,120) && edit.stage.trim());
        copy("timing_pending",typeof edit.timing_pending==="boolean");
        copy("review_status",["pending","done","approved","complete"].includes(edit.review_status));
        if(edit.display_name!=null)copy("display_name",text(edit.display_name,120) && edit.display_name.trim());
      } else if(edit.trim){
        const {take_id,first,end}=edit.trim;
        check(take_id===edit.take_id && number(first,0) && number(end) && first<end);
        result.trim={take_id,first,end};
      }
    }
    else {
      if (operation==="clip.move" && edit.trim) {
        const {take_id,first,end}=edit.trim;
        check(uuid(take_id) && number(first,0) && number(end) && first<end);
        result.trim={take_id,first,end};
      }
      copy("track", number(edit.track, 0, 3));
      copy("start", number(edit.start, 0));
    }
  } else {
    check(
      format === "mood/1" &&
        [
          "mood.text",
          "mood.card",
          "mood.layout",
          "mood.connect",
          "mood.remove",
          "mood.move",
          "mood.generator",
        ].includes(operation),
    );
    if (operation === "mood.layout") {
      const layout=writerFields(edit.layout,"cards links references crew tabs artwork discussions");
      const {cards,links}=layout;
      for(const field of ["references","crew","tabs","artwork"])
        if(field in layout)check(layout[field]&&typeof layout[field]==="object"&&!Array.isArray(layout[field]));
      if(layout.discussions)check(Array.isArray(layout.discussions)&&layout.discussions.length<=256);
      if(layout.references)writerFields(layout.references,"targets filters photos");
      check(cards && !Array.isArray(cards) && Object.keys(cards).length<=200);
      check(Array.isArray(links) && links.length<=512);
      for(const [key,value] of Object.entries(cards)){
        check(uuid(key));
        writerFields(value,"documentClip frozen person surface released discussion photo typography fill work folder frame shortcutOf native omitted listContents listSource listStageFilter entryDepartment listOutput listArrangement listOrigin listRepeat key sourceScene scopeScene department fallback seed presentation description color symbol slotLabelled");
        for(const k of ["frame","folder","shortcutOf"])if(k in value)check(uuid(value[k]));
        if(value.listArrangement)writerFields(value.listArrangement,"direction columns rows");
        for(const [k,v] of Object.entries(value)){
          if(k==="listArrangement")continue;
          if(k==="documentClip"){check(uuid(v));continue;}
          if(k==="frozen"){
            writerFields(v,"title description image entries");
            check(v.entries==null||Array.isArray(v.entries)&&v.entries.length<=200);
            for(const item of [v,...(v.entries||[])]){
              check(text(item.title,16384));
              if(item.image)check(uuid(item.image.file_id)&&uuid(item.image.version_id));
            }
            continue;
          }
          if(k==="released"){
            check(Array.isArray(v)&&v.length<=200);
            for(const entry of v){
              writerFields(entry,"id home");
              check(uuid(entry.id)&&entry.id!==key);
              if(entry.home){
                const {folder,x,y}=writerFields(entry.home,"folder x y");
                check(text(folder,1536)&&[x,y].every(n=>Number.isFinite(n)&&n>=0&&n<=16000));
              }
            }
            continue;
          }
          if(k==="person"){
            const {kind,id,name}=writerFields(v,"kind id name");
            check(["Person","Crew"].includes(kind)&&text(id,256)&&text(name,256));
            continue;
          }
          if(k==="discussion"){
            check(Array.isArray(v)&&v.length<=256);
            for(const msg of v)check(uuid(msg.id)&&text(msg.body,16384));
            continue;
          }
          if(k==="typography"){
            writerFields(v,"fontFamily fontSize fontWeight fontStyle color");
            if("fontSize" in v)check([12,14,16,20,24,32,42].includes(v.fontSize));
            if("fontFamily" in v)check(["system-ui","Georgia","monospace","cursive"].includes(v.fontFamily));
            if("fontWeight" in v)check([400,700].includes(v.fontWeight));
            if("fontStyle" in v)check(["normal","italic"].includes(v.fontStyle));
            if("color" in v)check(/^#[a-f0-9]{6}$/i.test(v.color));
            continue;
          }
          if(k==="fill"){check(/^#[a-f0-9]{6}$/i.test(v));continue;}
          if(k==="photo"){
            writerFields(v,"name stage title caption added style crop");
            check(text(v.name,255)&&v.name&&text(v.stage,120)&&v.stage&&text(v.caption,4000));
            check(number(v.added,0,Number.MAX_SAFE_INTEGER));
            if("title" in v)check(text(v.title,512));
            if(v.style){
              const {align,bold,italic,size}=writerFields(v.style,"align bold italic size");
              check(["left","center","right"].includes(align)&&typeof bold==="boolean"&&typeof italic==="boolean");
              check([12,14,16,18,22,26].includes(size));
            }
            if(v.crop){
              const {originalWidth,originalHeight,turn,x,y,width,height}=writerFields(v.crop,"originalWidth originalHeight turn x y width height");
              check(number(originalWidth,1,65535)&&number(originalHeight,1,65535)&&number(turn,0,3));
              check([x,y,width,height].every(n=>Number.isFinite(n)&&n>=0&&n<=1));
              check(width>0&&height>0&&x+width<=1.000001&&y+height<=1.000001);
            }
            continue;
          }
          if(k==="work"){
            if(v.kind==="Task"){
              writerFields(v,"kind id");
              check(uuid(v.id));
            }else{
              writerFields(v,"kind id view simple");
              check(v.kind==="Task list"&&text(v.id,160)&&["Immediate","Completed","All tasks"].includes(v.view)&&typeof v.simple==="boolean");
            }
            continue;
          }
          if(k==="omitted")check(Array.isArray(v)&&v.every(s=>text(s,1024)));
          else if(["slotLabelled","listRepeat"].includes(k))check(typeof v==="boolean");
          else check(text(v,2000));
        }
      }
      for(const link of links){
        writerFields(link,"source target");
        check(uuid(link.source)&&uuid(link.target)&&link.source!==link.target);
      }
      return {...result,layout};
    }
    if(operation==="mood.card")copy("card",["folder","list","frame","slot","asset","shortcut"].includes(edit.card));
    if (["mood.text","mood.card"].includes(operation)) copy("text", text(edit.text, 2000));
    if (operation === "mood.connect" || operation === "mood.remove") {
      copy("revision", number(edit.revision, 1, Number.MAX_SAFE_INTEGER));
      if (operation === "mood.connect")
        copy(
          "sources",
          Array.isArray(edit.sources) &&
            edit.sources.length <= 16 &&
            edit.sources.every(uuid),
        );
    } else if (operation !== "mood.text" || edit.rectangle) {
      const { x, y, width, height } = edit.rectangle;
      check(
        number(x, 0, 16000) &&
          number(y, 0, 16000) &&
          number(width, 112, 1200) &&
          number(height, 82, 1400),
      );
      result.rectangle = { x, y, width, height };
    }
  }
  return result;
}

// Never merge recovered objects into a live frame. Rebuild each allowed operation.
export function validatedQueue(content, generation, sequence, base) {
  const changes = content?.changes;
  check(
    content?.generation === generation &&
      Array.isArray(changes) &&
      changes.length > 0 &&
      changes.length <= 128,
  );
  const rows = new Set(base.rows),
    columns = new Set(base.columns);
  const seen = new Set();
  let last = 0;
  return changes.map(({ changeId, baseSequence, edit }) => {
    check(uuid(changeId) && !seen.has(changeId));
    seen.add(changeId);
    check(
      Number.isSafeInteger(baseSequence) &&
        baseSequence >= last &&
        baseSequence <= sequence,
    );
    last = baseSequence;
    if (["word/1","script/1","slides/1"].includes(base.format))
      return {changeId,baseSequence,edit:writingEdit(edit,base.format)};
    if (["story/1", "cut/1", "mood/1"].includes(base.format))
      return { changeId, baseSequence, edit: creativeEdit(edit, base.format) };
    const { operation, id, row, column, value } = edit;
    let clean;
    if(operation==="column.order"){
      const ids=edit.columns;
      check(Array.isArray(ids)&&ids.length===columns.size&&new Set(ids).size===columns.size&&ids.every(k=>columns.has(k)));
      return {changeId,baseSequence,edit:{operation,columns:[...ids]}};
    }
    if (operation === "column.append" || operation === "row.append") {
      check(uuid(id));
      const addRow = operation === "row.append";
      check(!(addRow ? columns : rows).has(id));
      // An already accepted append can be present in the current checkpoint.
      (addRow ? rows : columns).add(id);
      check(rows.size <= 100 && columns.size <= 24);
      clean = { operation, id };
    } else {
      check(operation === "cell.set" || operation === "heading.set");
      check(
        uuid(column) &&
          columns.has(column) &&
          typeof value === "string" &&
          !value.includes("\u0000"),
      );
      check(value.length <= (operation === "cell.set" ? 2048 : 120));
      clean = { operation, column, value };
      if (operation === "cell.set") {
        check(uuid(row) && rows.has(row));
        clean.row = row;
      }
    }
    return { changeId, baseSequence, edit: clean };
  });
}

export function sheetJournal(client, doc, changed) {
  const controller = new AbortController();
  const { signal } = controller;
  const scope = {
    kind: doc.kind,
    target_id: doc.id,
    generation: doc.generation,
  };
  let writer,
    rev = 0,
    closed = false;
  const status = {
    entries: [],
    available: false,
    writing: false,
    stored: false,
    durable: false,
    error: "",
  };
  function notify() {
    if (!closed) changed();
  }
  navigator.storage
    ?.persist?.()
    .then((ok) => {
      status.durable = ok;
      notify();
    })
    .catch(() => {});
  const deadline = setTimeout(() => controller.abort(), 6000);
  const ready = deviceWriter(client, scope, signal)
    .then((value) => {
      if (signal.aborted) return;
      writer = value;
      status.available = true;
      status.entries = writer.entries;
    })
    .catch(() => {})
    .finally(() => {
      clearTimeout(deadline);
      notify();
    });

  async function save(changes) {
    // A drag uses a connection-local proof. A file binding always needs a live server.
    if (
      changes.some(
        (row) => row.reservation || row.edit.operation === "mood.image",
      )
    )
      return;
    const current = ++rev;
    status.writing = true;
    status.stored = false;
    const content = changes.length
      ? { generation: scope.generation, changes: [...changes] }
      : null;
    await ready;
    try {
      if (writer) {
        await writer.save(content);
        if (current === rev) {
          status.available = true;
          status.stored = !!content;
          status.error = "";
        }
      }
    } catch {
      status.available = false;
      if (current === rev)
        status.error = content
          ? "Only this tab has the latest edits. Keep it open until the NAS confirms."
          : "Could not clear the saved device copy. The server checks for duplicate edits.";
    } finally {
      if (current === rev) {
        status.writing = false;
        notify();
      }
    }
  }

  // The socket may acknowledge a change just before the IndexedDB delete
  // commits. A native editor switching views must see both operations finish.
  const outstanding=new Set();
  function track(job){
    outstanding.add(job);
    job.then(()=>outstanding.delete(job),()=>outstanding.delete(job));
    return job;
  }

  return {
    status,
    save:changes=>track(save(changes)),
    async flush(){
      while(outstanding.size)await Promise.all([...outstanding]);
    },
    async recover(row) {
      const { value } = await unsealEntry(client, scope, row, signal);
      return value.content;
    },
    retire:row=>track((async()=>{
      try {
        await removeEntry(row);
        status.entries = status.entries.filter((other) => other.id !== row.id);
      } catch {
        status.error =
          "Could not clear the device copy. Reload to check it again.";
      }
      notify();
    })()),
    close() {
      closed = true;
      clearTimeout(deadline);
      controller.abort();
    },
  };
}

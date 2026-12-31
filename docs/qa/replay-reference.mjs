/**
 * Offline characterization of selected Studio Desk v72 client handlers.
 * Run with Node 22+ and a local, unchanged copy of the published app.js.
 * A passing case can reproduce a defect. No HTTP, browser or database access.
 */
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

const path = process.argv[2]
if (!path) throw new Error('Usage: node replay-reference.mjs path/to/app.js')
const source = readFileSync(path)
assert.equal(createHash('sha256').update(source).digest('hex'),
  '47f6626051bc4225cacde3126d0e3250d30501a88cec342d06f49692d12285cc',
  'Expected original v72 app.js bytes. Review line ranges before testing a new build.')
const lines = source.toString('utf8').split(/\r?\n/)
const ranges = [
  [13], [343,349], [490], [543], [746], [949,953], [1020], [1390,1393],
  [2000,2014], [2358], [2781], [2926,2927], [3055,3082], [3260,3277],
  [3313], [3348], [3468,3491], [3608,3634], [3687,3695], [3731,3739],
  [3757,3765], [3775,3854], [4056,4099], [4280,4343], [4346,4364],
  [5553,5555], [5857,5872], [6030,6043],
]
const code = ranges.map(([a,b=a]) => lines.slice(a-1,b).join('\n')).join('\n')
const now = 1800000000000
const scope = 'p/P'
const noop = () => {}
const shot = {id:'c', name:'01_010', category:'Shots', start:2, length:4, offset:7, speed:2, status:'pending', shotCode:'010', scene:'01'}
const item = (id, props={}) => ({
  id, category:'Feedback', clipId:'c', shot:'01_010', scene:'01', name:'Check shadow',
  time:3, owner:'B', authorId:'A', status:'pending', created:now-3600000, ...props,
})
const doc = (...items) => ({items, shots:[{...shot}]})
const clean = v => JSON.parse(JSON.stringify(v))
const work = h => h.db.tasks.filter(t=>t.parent)
function fixture({kind='flow', mode=null, lead=false}={}) {
  let serial=0
  const db={people:['A','B'],tasks:[{id:'P',parent:'',title:'Lantern',team:'Animation',supervisor:'B'}],messages:[]}
  const q={data:doc(),items:[],inventory:[]}
  const copied=[], notices=[]
  const h={
    db, actor:'A', qScope:scope, qRoute:kind, qKinds:{flow:'SceneFlow',writer:'Cutroom'},
    window:{qStudio:q}, Date:class extends Date {static now(){return now}},
    URL, URLSearchParams, qParams:new URLSearchParams(), qPicked:new Set(),
    localStorage:{getItem:()=>mode}, location:{origin:'https://qa.invalid'},
    navigator:{clipboard:{writeText:async s=>copied.push(s)}}, copied, notices,
    note:s=>notices.push(s), uid:()=>String(++serial), leadFor:()=>'B', qLead:()=>lead,
    canPlan:()=>true, qOn:()=>true, qApi:async()=>({data:q.data}),
    scopeName:()=>'Lantern', channelNames:()=>['Art','Art Team','Animation'],
    channelLabel:n=>n, chatHistory:items=>items, qSide:noop, deskRef:noop, deskDates:noop,
    deskThreadSetup:noop, qNow:noop, deskText:m=>m.text, today:()=>'2026-12-30',
    save:async fn=>{fn();return true}, deliver:async m=>{h.routeMessage(m);db.messages.push(m)},
  }
  vm.runInNewContext(code+'\nObject.assign(this,{qStatus,qFind,deskKey});deskBridge(window.qStudio)', h,
    {timeout:2000,codeGeneration:{strings:false,wasm:false}})
  h.q=q
  return h
}

test('R01 | default delay, author, draft, one shared shot parent and replay',async()=>{
  const h=fixture()
  const d=doc(item('early',{created:now-3599999}),item('a'),item('b'),
    item('draft',{status:'draft'}),item('foreign',{authorId:'B'}))
  await h.qSync(d,doc())
  await h.qSync(d,d)
  assert.deepEqual(clean(h.db.feedbackQueue.map(r=>r.item.id)),['early'])
  assert.deepEqual(work(h).map(t=>t.origin.id),['group/Shot/c','a','b'])
  assert.equal(h.qFind({id:'b'}).parent,h.qFind(shot).id)
  assert.equal(h.db.messages.length,0)
})
test('R02 | immediate and manual delivery on fresh clip feedback',async()=>{
  for(const [mode,n] of [['Immediately',2],['Manually',0]]){
    const h=fixture({mode})
    await h.qSync(doc(item('f',{created:now})),doc())
    assert.equal(work(h).length,n)
    assert.equal(h.db.feedbackQueue?.length||0,0)
  }
})
test('R03 | scene grouping, group reuse and individual work',()=>{
  const h=fixture()
  const a=h.qIssue(item('a'),{},'Scene')
  const b=h.qIssue(item('b',{clipId:'other'}),{},'Scene')
  assert.equal(a.parent,b.parent)
  assert.equal(h.qFind({id:'group/Scene/01'}).id,a.parent)
  assert.equal(h.qIssue(item('c2'),{},'Individual').parent,'P')
  assert.equal(work(h).length,4)
})
test('R04 | gap: unbound draft without clip bypasses author and manual mode',async()=>{
  const h=fixture({mode:'Manually'})
  await h.qSync(doc(item('draft',{clipId:null,status:'draft',authorId:'B'})),doc())
  assert.equal(work(h)[0].origin.id,'draft')
})
test('R05 | linked status and valid owner follow source, customized title survives',async()=>{
  const h=fixture({mode:'Manually'})
  let f=item('f'), t=h.qIssue(f,{},'Individual')
  t.title='Customized'
  for(const [status,expected] of [['done','Submitted'],['approved','Approved'],['complete','Complete'],['pending','In progress']]){
    const next={...f,status,name:'New name',owner:'A'}
    await h.qSync(doc(next),doc(f))
    assert.equal(t.status,expected)
    if(status==='complete')assert.equal(t.finalizedBy,undefined)
    assert.equal(h.qStatus('f').status,status)
    assert.equal(t.owner,'A')
    assert.equal(t.title,'Customized')
    f=next
  }
  assert.equal(h.db.messages.length,0)
  assert.equal(t.finalizedBy,undefined)
})
test('R06 | gap: manual issue of previously done feedback reads back as pending',async()=>{
  const h=fixture(),f=item('f',{status:'done'})
  const t=h.qIssue(f,{},'Individual')
  await h.qSync(doc(f),doc(f))
  assert.equal(t.status,'In progress')
  assert.equal(h.qStatus(f.id).status,'pending')
})
test('R07 | gap: caption, version-only edit and deletion leave stale data',async()=>{
  const h=fixture(),f=item('f',{version:'v1'})
  const t=h.qIssue(f,{},'Individual'), caption=t.caption
  await h.qSync(doc({...f,time:4}),doc(f))
  assert.equal(t.origin.time,4)
  assert.equal(t.caption,caption)
  await h.qSync(doc({...f,time:4,version:'v2'}),doc({...f,time:4}))
  assert.equal(t.origin.version,'v1')
  await h.qSync(doc(),doc(f))
  assert.equal(h.qFind(f).id,t.id)
})
test('R08 | linked feedback then clip fallback, deduplicate reply replay',async()=>{
  for(const link of ['feedback','clip']){
    const h=fixture({mode:'Manually'}),f=item('f'),t=link==='feedback'?h.qIssue(f):h.qCreate(shot)
    const next=doc({...f,replies:[{text:'Check',authorId:'A',createdAt:now}]})
    await h.qSync(next,doc(f))
    await h.deskSyncMedia(next,doc(f))
    await h.deskSyncMedia(next,doc(f))
    assert.equal(h.db.messages.length,1)
    assert.equal(h.db.messages[0].task,t.id)
    assert.equal(h.db.messages[0].sourceReply,scope+'/f/'+now)
  }
})
test('R09 | lead to other owner gets a private pair',async()=>{
  const h=fixture({lead:true,mode:'Manually'})
  const next=doc(item('f',{replies:[{text:'Review',author:'A',createdAt:now}]}))
  await h.qSync(next,doc())
  await h.deskSyncMedia(next,doc())
  assert.deepEqual(clean(h.db.messages[0].direct),['A','B'])
  assert.equal(h.messageInChannel(h.db.messages[0],'Studio'),false)
})
test('R10 | gap: unlinked draft reply falls back to Studio and equal timestamps collide',async()=>{
  const h=fixture()
  const replies=['a','b'].map(text=>({text,authorId:'A',author:'A',createdAt:now}))
  const next=doc(item('f',{status:'draft',replies}))
  await h.qSync(next,doc())
  await h.deskSyncMedia(next,doc())
  assert.equal(h.db.messages.length,1)
  assert.equal(h.db.messages[0].channel,'Studio')
  assert.equal(h.db.messages[0].direct,undefined)
})
test('R11 | duration follows a linked shot until manually overridden',async()=>{
  const h=fixture(),t=h.qCreate(shot)
  const update=length=>h.deskSyncMedia({shots:[{...shot,length}],items:[]},doc())
  await update(5.1234)
  assert.equal(t.seconds,5.123)
  t.seconds=11
  await update(6)
  assert.equal(t.seconds,11)
})
test('R12 | free card with zero destinations produces no QBoard post, two routes share one root',async()=>{
  const h=fixture({kind:'writer'}),k='boardCard/card'
  await h.q.discuss(k,'Private','board:r0',[],[])
  assert.equal(h.db.messages.length,0)
  await h.q.discuss(k,'Shared','board:r1',[],['Art','Animation'])
  assert.equal(h.db.messages.length,1)
  const m=h.db.messages[0]
  for(const name of ['Art','Animation'])assert.equal(h.messageInChannel(m,name),true)
  assert.equal(m.itemKey,JSON.stringify([scope,k]))
  assert.equal(m.reference.card,undefined)
  assert.equal(m.sourceDiscussion,'board:r1')
  assert.equal(h.q.log(k).length,0)
  h.db.messages.push({id:'answer',kind:'Message',text:'Reviewed',by:'B',reply:m.id})
  assert.equal(h.q.log(k)[0].id,'answer')
})
test('R13 | gap: Item only asset creates a stored message with no listed channels',async()=>{
  const h=fixture({kind:'writer'}),asset={id:'Props/LAMP',assetKey:'lamp',name:'Lamp',category:'Props'}
  h.q.inventory=[asset]
  h.db.itemThreads={[h.deskKey(scope,asset)]:'Item only'}
  await h.q.discuss('lamp','Check lamp','board:r',[])
  assert.equal(h.db.messages.length,1)
  assert.deepEqual(clean(h.db.messages[0].postChannels),[])
  assert.equal(h.db.messages[0].channel,'Item only')
  assert.equal(h.deskItemLog(asset).length,1)
})
test('R14 | gap: project task equality can bypass an empty channel list',()=>{
  const h=fixture()
  const m={id:'r',kind:'Message',channel:'Item only',postChannels:[],task:'P'}
  h.db.messages.push(m)
  assert.ok(!h.messageInChannel(m,'Project · Lantern'))
  assert.equal(h.boardHistory('P').length,1)
})
test('R15 | gap: item log depends on root arriving before reply',()=>{
  const h=fixture({kind:'writer'}),asset={id:'lamp'}
  const root={id:'r',kind:'Message',itemKey:h.deskKey(scope,asset)}
  const a={id:'a',kind:'Message',reply:'r'}
  h.db.messages=[a,root]
  assert.deepEqual(clean(h.deskItemLog(asset).map(m=>m.id)),['r'])
  h.db.messages.reverse()
  assert.deepEqual(clean(h.deskItemLog(asset).map(m=>m.id)),['r','a'])
})
test('R16 | related-only link cannot drive sync, primary updates, artwork emits Progress once',async()=>{
  const h=fixture({kind:'writer'}),asset={id:'Props/LAMP',assetKey:'lamp',name:'Lamp',category:'Props'}
  h.q.inventory=[asset]
  const related=h.newQuickTask('Related',{parent:'P'})
  h.q.linkTask(['lamp'],related.id)
  assert.equal(related.relatedItems[0],h.deskKey(scope,asset))
  assert.equal(h.qFind(asset),undefined)
  const primary=h.qCreate(asset)
  const art={url:'/media/00000000-0000-4000-8000-000000000001',type:'image/jpeg'}
  const next=doc({...asset,name:'Blue lamp',pictures:[art],owner:'B',due:'2027-01-10'})
  await h.deskSyncItems(next,doc(asset))
  await h.deskSyncItems(next,next)
  assert.equal(primary.title,'Blue lamp')
  assert.equal(primary.owner,'B')
  assert.equal(primary.due,'2027-01-10')
  assert.equal(related.title,'Related')
  assert.deepEqual(h.db.messages.map(m=>[m.task,m.kind,m.text]),[[primary.id,'Progress','Concept art']])
})
test('R17 | item task batch can create two jobs with one source, first is primary',async()=>{
  const h=fixture({kind:'writer'}),scene={id:'scene/r',name:'INT.',category:'Scenes'}
  h.q.inventory=[scene]
  await h.q.make59(['Light','Shade'].map(name=>({name,key:scene.id})),'','INT.')
  const [parent,a,b]=work(h)
  assert.equal(a.parent,parent.id)
  assert.equal(b.parent,parent.id)
  assert.equal(h.qFind(scene).id,a.id)
  assert.equal(b.origin.id,scene.id)
  assert.equal(h.db.messages.length,0)
})
test('R18 | copy, invalid thread, longest matching target and source time',async()=>{
  const h=fixture()
  const ref=h.cutRef(h.q.data,scope,3)
  assert.equal(ref.sourceTime,9)
  assert.equal(h.cutRef(h.q.data,scope,6),null)
  await h.deskSendMoment(ref,'For review')
  assert.equal(h.copied.length,1)
  await assert.rejects(h.deskSendMoment(ref,'#Missing'),/existing thread/)
  assert.equal(h.db.messages.length,0)
  await h.deskSendMoment(ref,'Look #Art Team')
  assert.deepEqual(h.db.messages.map(m=>[m.channel,m.text]),[['Art Team','Look']])
})
test('R19 | pasted link: from must equal at, endpoint accepted despite half-open playback',async()=>{
  const h=fixture()
  const parse=(at,from)=>h.qResolve('https://qa.invalid/?module=flow&scope=p%2FP&source=c&at='+at+'&from='+from+'&to=5')
  assert.equal((await parse(3,3)).rangeEnd,5)
  assert.equal((await parse(4,3)).rangeEnd,undefined)
  assert.equal((await parse(6,3)).at,6)
  assert.equal(await parse(7,3),undefined)
})
test('R20 | parsed production link retains shot, panel and range including zero',async()=>{
  const h=fixture()
  const ref={scope,kind:'flow',shared36:true,name:'Loop',mode:'animatic',shot:'s',panel:'p',at:0,rangeStart:0,rangeEnd:4}
  const result=await h.qResolve('https://qa.invalid'+h.qLink(ref))
  assert.equal(result.id,'board')
  assert.equal(result.panel,'p')
  assert.equal(result.shot,'s')
  assert.equal(result.at,0)
  assert.equal(result.rangeEnd,4)
})
test('R21 | publish midnight shot and later panel, repeat and clear only this scope',async()=>{
  const h=fixture()
  h.db.markers=[{id:'unrelated',shoot42:'p/other'}]
  const entry={...shot,shootDay:'2027-01-12',shootStart:0,panels:[{id:'px',call45:{shootStart:70}}]}
  const publish=dest=>h.syncCalendar42({calendar42:dest,shots:[entry]},scope)
  await publish('@')
  await publish('@')
  assert.deepEqual(clean(h.db.markers.map(m=>m.id)),['unrelated','shoot/p/P/c','shoot/p/P/px'])
  assert.match(h.db.markers[1].title,/^12:00a/)
  assert.match(h.db.markers[2].title,/^1:10a/)
  await publish('')
  assert.deepEqual(clean(h.db.markers.map(m=>m.id)),['unrelated'])
  assert.equal(h.db.messages.length,0)
  assert.equal(work(h).length,0)
})
test('R22 | task subscriptions receive public messages, routing respects private pairs',()=>{
  const h=fixture(),t=h.newQuickTask('Check',{parent:'P',department:'Animation'})
  t.receiveChannels=['Art']
  const root={id:'m',task:t.id,kind:'Message',postChannels:['Art'],channel:'Art',text:'Review'}
  h.db.messages.push(root)
  const reply={id:'r',kind:'Message',reply:'m',text:'OK'}
  h.routeMessage(reply)
  assert.deepEqual(clean(reply.postChannels),['Art'])
  assert.deepEqual(clean(h.taskIdsFor(reply)),[t.id])
  assert.ok(h.subscribedMessage(t,reply))
  assert.equal(h.subscribedMessage(t,{...reply,direct:['A','B']}),false)
})

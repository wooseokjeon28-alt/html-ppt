const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

class Element {
  constructor(tag='div') { this.tagName=tag.toUpperCase();this.children=[];this.listeners={};this.attributes={};this.style={removeProperty(){}};this.dataset={};this.value='';this.hidden=false;this.disabled=false;this.inert=false;this.offsetWidth=200;this.offsetHeight=100; }
  addEventListener(type,fn) { (this.listeners[type] ||= []).push(fn); }
  async fire(type,event={}) { for(const fn of this.listeners[type]||[]) await fn({target:this,preventDefault(){},...event}); }
  append(...nodes) { this.children.push(...nodes);for(const node of nodes)node.parentElement=this; }
  replaceChildren(...nodes) { this._text="";this.children=[];this.append(...nodes); }
  setAttribute(key,value) { this.attributes[key]=String(value); }
  getAttribute(key) { return this.attributes[key]??null; }
  querySelectorAll() { return []; }
  matches() { return false; }
  focus() {}
  getBoundingClientRect() { return {left:0,top:0,right:800,bottom:600,width:800,height:600}; }
  scrollIntoView() {}
  removeProperty() {}
  get textContent() { return (this._text||'')+this.children.map(node=>node.textContent).join(''); }
  set textContent(value) { this._text=String(value);this.children=[]; }
}

function setup({note=null, notes=null, baseComments=null, hostResults=[true,false,true,true], clipboardFails=false, deleteStatus=200, deleteComments={}, persistFails=false, beforeDelete=async()=>{}}={}) {
  const nodes={};
  for(const [id,tag] of Object.entries({'comments-panel':'aside','comments-toggle':'button','comment-list':'div','comment-compose':'section','comment-body':'textarea','comment-save':'button','comment-delete':'button','comment-cancel':'button','comment-copy':'button','comment-status':'p','comment-target':'p','comments-close':'button','document-title':'input'})){nodes[`#${id}`]=new Element(tag);nodes[`#${id}`].id=id;}
  const frame=new Element('iframe'),panel=nodes['#comments-panel'],storage=new Map();
  const initialNotes=notes||(note?{[note.id]:note}:null);
  if(initialNotes)storage.set('nai-comments-2027-v1',JSON.stringify(initialNotes));
  if(baseComments)storage.set('nai-edits-file-base-v1',JSON.stringify({'nai-comments-2027-v1':baseComments}));
  const read=key=>storage.get(key)||null,write=(key,value)=>storage.set(key,value);
  const slide=new Element(),page=new Element();page.dataset.editorId='page';page.querySelectorAll=selector=>selector==='.slide'?[slide]:[];
  const docListeners={};const doc={URL:'http://example.test/doc/view',readyState:'complete',activeElement:null,addEventListener(type,fn){(docListeners[type] ||= []).push(fn);},querySelector(selector){if(selector==='#slide-select')return null;if(selector.includes('target-uuid'))return new Element('div');if(selector==='meta[name="nai-source-revision"]')return {content:'src1'};return null;},querySelectorAll(selector){if(selector==='.page')return [page];if(selector==='.slide')return [slide];return [];},createElement(tag){const node=new Element(tag);if(tag==='canvas'){node.getContext=()=>({drawImage(){}});node.toBlob=cb=>cb(new Blob(['png'],{type:'image/png'}));}return node;}};
  const frameWindowListeners={};const child={localStorage:{getItem:read,setItem:write},naiWorkspacePersist:(key,value)=>{if(persistFails)throw new Error('quota');write(key,value);},naiComments:{materialSnapshot:()=>'{"same":true}',cancel(){}},dispatchEvent(){},addEventListener(type,fn){(frameWindowListeners[type] ||= []).push(fn);}};
  frame.contentWindow=child;frame.contentDocument=doc;frame.listeners={};frame.getBoundingClientRect=()=>({left:0,top:0,right:800,bottom:600,width:800,height:600});
  const listeners={},document={documentElement:{clientWidth:1024,clientHeight:768},activeElement:null,querySelector(selector){return selector==='#document-frame'?frame:nodes[selector]||null;},createElement:doc.createElement,addEventListener(type,fn){(listeners[`document:${type}`] ||= []).push(fn);}};
  const outer={listeners,addEventListener(type,fn){(listeners[type] ||= []).push(fn);},dispatch(type,event){for(const fn of listeners[type]||[])fn(event);},requestAnimationFrame(fn){fn();},hostSaveCalls:0,naiWorkspaceHostSave:async function(){this.hostSaveCalls++;return hostResults.shift()??true;}};
  const calls={snapshot:0,comment:0,posted:[]};
  const headers={get(name){return name==='ETag'?'etag1':name==='X-Source-Revision'?'src1':null;}};
  const fetch=async(url,options={})=>{if(options.method==='DELETE'){await beforeDelete();return {status:deleteStatus,ok:deleteStatus>=200&&deleteStatus<300,headers,text:async()=>'failed',json:async()=>({comments:deleteComments})};}if(url.endsWith('/snapshot')){calls.snapshot++;return {status:200,ok:true,headers,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer};}if(url.endsWith('/comments')){calls.comment++;const note=JSON.parse(fetch.lastBody).note;calls.posted.push(note);const stored={...note,id:'canonical-id'};return {status:200,ok:true,headers,json:async()=>({note:stored})};}return {status:200,ok:true,headers};};
  const realFetch=fetch;
  nodes['#document-title'].value='자료 제목';
  const clipboard={texts:[],writeText:async text=>{clipboard.texts.push(text);if(clipboardFails)throw new Error('denied');}};
  const context=vm.createContext({document,window:outer,location:{pathname:'/editor/doc',origin:'http://example.test'},frame,fetch:async(url,options)=>{if(url.endsWith('/comments')&&options?.body)fetch.lastBody=options.body;return realFetch(url,options);},navigator:{clipboard},CustomEvent:class{constructor(type,init){this.type=type;this.detail=init.detail;}},Event:class{constructor(type){this.type=type;}},CSS:{escape:value=>value},requestAnimationFrame:fn=>fn(),crypto:{randomUUID:()=> 'client-id'},structuredClone:value=>JSON.parse(JSON.stringify(value)),Blob,Uint8Array,createImageBitmap:async()=>({width:1,height:1,close(){}}),btoa:value=>Buffer.from(value,'binary').toString('base64'),setTimeout,console});
  const iframeContext=vm.createContext({window:child});vm.runInContext(readFileSync('src/editor/workspace-merge.js','utf8'),iframeContext);child.JSON=vm.runInContext('JSON',iframeContext);
  vm.runInContext(readFileSync('app/comments.js','utf8'),context);
  const byClass=parent=>{for(const child of parent.children){if(child.className==='comment-open')return child;const found=byClass(child);if(found)return found;}return null;};
  const allByClass=(parent,name)=>parent.children.flatMap(child=>[...(child.className===name?[child]:[]),...allByClass(child,name)]);
  return {nodes,frame,doc,docListeners,frameWindowListeners,outer,calls,storage,clipboard,byClass,allByClass,context};
}

test('failed followup save retries canonical note without recapture or duplicate POST', async () => {
  const app=setup();
  app.outer.dispatch('message',{origin:'http://example.test',source:app.frame.contentWindow,data:{type:'nai-comment-selection',selection:{kind:'region',pageId:'page',pageIndex:0,targetIds:[],rect:{x:1,y:2,width:3,height:4},snippet:'selection',anchor:{x:20,y:30},sourceRevision:'src1',materialSnapshot:'{"same":true}'}}});
  const body=app.nodes['#comment-body'],save=app.nodes['#comment-save'];body.value='Original body';
  await save.fire('click');
  assert.equal(app.calls.snapshot,1);assert.equal(app.calls.comment,1);assert.equal(body.disabled,false);
  assert.match(app.nodes['#comment-status'].textContent,/코멘트는 저장됐지만/);
  body.value='Revised body';app.outer.dispatch('message',{origin:'http://example.test',source:app.frame.contentWindow,data:{type:'nai-comment-selection',selection:null}});await save.fire('click');
  assert.equal(app.calls.snapshot,1);assert.equal(app.calls.comment,1);
  assert.equal(app.nodes['#comment-status'].textContent,'');
  const stored=JSON.parse(app.storage.get('nai-comments-2027-v1'));
  assert.equal(stored['canonical-id'].body,'Revised body');
});

test('successful create clears save progress after durable update', async () => {
  const app=setup({hostResults:[true,true]});
  app.outer.dispatch('message',{origin:'http://example.test',source:app.frame.contentWindow,data:{type:'nai-comment-selection',selection:{kind:'region',pageId:'page',pageIndex:0,targetIds:[],rect:{x:1,y:2,width:3,height:4},snippet:'selection',anchor:{x:20,y:30},sourceRevision:'src1',materialSnapshot:'{"same":true}'}}});
  app.nodes['#comment-body'].value='Create body';
  await app.nodes['#comment-save'].fire('click');
  assert.equal(app.calls.snapshot,1);assert.equal(app.calls.comment,1);
  assert.ok(JSON.parse(app.storage.get('nai-comments-2027-v1'))['canonical-id']);
  assert.equal(app.nodes['#comment-status'].textContent,'');
});

test('selecting a new target from a pristine existing-note bubble starts blank', async () => {
  const note={id:'old-id',body:'Old body',pageId:'page',pageIndex:0,targetIds:[],kind:'region',rect:{x:2,y:3,width:4,height:5},createdAt:'2026-01-01',resolved:false,snapshot:'/snap/old-id',sourceRevision:'src1'};
  const app=setup({note});
  await app.byClass(app.nodes['#comment-list']).fire('click');
  assert.equal(app.nodes['#comment-body'].value,'Old body');
  app.outer.dispatch('message',{origin:'http://example.test',source:app.frame.contentWindow,data:{type:'nai-comment-selection',selection:{pageId:'page',pageIndex:0,snippet:'new',anchor:{x:30,y:40}}}});
  assert.equal(app.nodes['#comment-body'].value,'');
  assert.equal(app.outer.naiCommentHasDraft(),false);
});

test('editing a saved note changes only its body and never captures a new snapshot', async () => {
  const note={id:'old-id',body:'Before',pageId:'page',pageIndex:0,targetIds:[],kind:'region',rect:{x:2,y:3,width:4,height:5},snippet:'keep',createdAt:'2026-01-01',resolved:true,snapshot:'/snap/old-id',sourceRevision:'src1'};
  const app=setup({note,hostResults:[true]});
  const open=app.byClass(app.nodes['#comment-list']);await open.fire('click');
  const body=app.nodes['#comment-body'];assert.equal(app.outer.naiCommentHasDraft(),false);
  body.value='After';await body.fire('input');assert.equal(app.outer.naiCommentHasDraft(),true);
  await app.nodes['#comment-save'].fire('click');
  assert.equal(app.calls.snapshot,0);assert.equal(app.calls.comment,0);
  const stored=JSON.parse(app.storage.get('nai-comments-2027-v1'))['old-id'];
  assert.deepEqual(JSON.parse(JSON.stringify(stored)),{...note,body:'After'});
  assert.equal(body.value,'');assert.equal(app.outer.naiCommentHasDraft(),false);
  assert.equal(app.nodes['#comment-status'].textContent,'');
});

test('sidebar numbering includes completed notes and stays fixed after body edit and reopen', async () => {
  const note=(id,createdAt,resolved=false)=>({id,body:`Body ${id}`,pageId:'page',pageIndex:0,targetIds:[],kind:'region',rect:{x:2,y:3,width:4,height:5},createdAt,resolved,snapshot:`/snap/${id}`,sourceRevision:'src1'});
  const notes={
    'z-id':note('z-id','2026-01-02T00:00:00Z'),
    'a-id':note('a-id','2026-01-02T00:00:00Z',true),
    'first-id':note('first-id','2026-01-01T00:00:00Z'),
  };
  const app=setup({notes,hostResults:[true,true]});
  const numberText=()=>app.allByClass(app.nodes['#comment-list'],'comment-meta').map(item=>item.textContent);
  assert.deepEqual(numberText(),[
    '코멘트 #1 · 1페이지 · 대기 중',
    '코멘트 #3 · 1페이지 · 대기 중',
    '코멘트 #2 · 1페이지 · 완료',
  ]);
  const opens=app.allByClass(app.nodes['#comment-list'],'comment-open');
  await opens[0].fire('click');
  assert.match(app.nodes['#comment-target'].textContent,/코멘트 #1/);
  app.nodes['#comment-body'].value='Edited body';
  await app.nodes['#comment-save'].fire('click');
  assert.match(numberText()[0],/^코멘트 #1/);
  const stored=JSON.parse(app.storage.get('nai-comments-2027-v1'));
  assert.equal(stored['first-id'].body,'Edited body');
  assert.equal(Object.values(stored).every(item=>!Object.hasOwn(item,'number')),true);
  await app.allByClass(app.nodes['#comment-list'],'comment-resolve')[0].fire('click');
  assert.deepEqual(numberText(),[
    '코멘트 #1 · 1페이지 · 대기 중',
    '코멘트 #2 · 1페이지 · 대기 중',
    '코멘트 #3 · 1페이지 · 대기 중',
  ]);
});

test('delete acts only on the opened saved note and preserves it when the request fails', async () => {
  const note={id:'old-id',body:'Keep me',pageId:'page',pageIndex:0,targetIds:[],kind:'region',rect:{x:2,y:3,width:4,height:5},snippet:'keep',createdAt:'2026-01-01',resolved:false,snapshot:'/snap/old-id',sourceRevision:'src1',number:4};
  const failed=setup({note,deleteStatus:500});
  await failed.byClass(failed.nodes['#comment-list']).fire('click');
  assert.equal(failed.nodes['#comment-delete'].hidden,false);
  failed.nodes['#comment-body'].value='Draft kept';
  await failed.nodes['#comment-delete'].fire('click');
  assert.equal(JSON.parse(failed.storage.get('nai-comments-2027-v1'))['old-id'].body,'Keep me');
  assert.equal(failed.nodes['#comment-body'].value,'Draft kept');
  assert.match(failed.nodes['#comment-status'].textContent,/삭제되지 않음/);
  const success=setup({note});
  await success.byClass(success.nodes['#comment-list']).fire('click');
  await success.nodes['#comment-delete'].fire('click');
  assert.equal(JSON.parse(success.storage.get('nai-comments-2027-v1'))['old-id'],undefined);
  assert.equal(success.nodes['#comment-compose'].hidden,true);
  assert.match(success.nodes['#comment-status'].textContent,/삭제했습니다/);
});

test('delete merges the latest local map and reports browser persistence failure after server success', async () => {
  const note=(id,body,number)=>({id,body,pageId:'page',pageIndex:0,targetIds:[],kind:'region',rect:{x:2,y:3,width:4,height:5},snippet:id,createdAt:`2026-01-0${number}`,resolved:false,snapshot:`/snap/${id}`,sourceRevision:'src1',number});
  const original=note('remove-id','Delete me',1),other=note('other-id','Before',2);
  let begin;const started=new Promise(resolve=>begin=resolve);let finish;const pending=new Promise(resolve=>finish=resolve);
  const initial={[original.id]:original,[other.id]:other};
  const app=setup({notes:initial,deleteComments:initial,beforeDelete:async()=>{begin();await pending;}});
  await app.byClass(app.nodes['#comment-list']).fire('click');
  const deleting=app.nodes['#comment-delete'].fire('click');await started;
  const latest={...original};const changedOther={...other,body:'Changed in parallel',snapshot:'/snap/new',snippet:'new metadata'};
  app.storage.set('nai-comments-2027-v1',JSON.stringify({[original.id]:latest,[other.id]:changedOther}));finish();await deleting;
  const saved=JSON.parse(app.storage.get('nai-comments-2027-v1'));
  assert.equal(saved[original.id],undefined);assert.equal(saved[other.id].body,'Changed in parallel');assert.equal(saved[other.id].snapshot,'/snap/new');assert.equal(saved[other.id].snippet,'new metadata');
  const failed=setup({note:original,persistFails:true});await failed.byClass(failed.nodes['#comment-list']).fire('click');await failed.nodes['#comment-delete'].fire('click');
  assert.match(failed.nodes['#comment-status'].textContent,/삭제됐지만 브라우저 동기화에 실패/);
  assert.equal(failed.nodes['#comment-compose'].hidden,true);
  assert.ok(JSON.parse(failed.storage.get('nai-comments-2027-v1'))[original.id]);
});

test('delete keeps comment edits made before the request and reconciles remote note changes', async () => {
  const note=(id,body,number)=>({id,body,pageId:'page',pageIndex:0,targetIds:[],kind:'region',rect:{x:2,y:3,width:4,height:5},snippet:id,createdAt:`2026-01-0${number}`,resolved:false,snapshot:`/snap/${id}`,sourceRevision:'src1',number});
  const remove=note('remove-id','Delete me',1),other=note('other-id','server',2),gone=note('gone-id','unchanged',3);
  const base={[remove.id]:remove,[other.id]:other,[gone.id]:gone};
  const local={...base,[other.id]:{...other,body:'already dirty before delete'}};
  const remoteOther={...other,snapshot:'/snap/remote'};
  const remoteAdded=note('remote-id','agent addition',4);
  const latest={[other.id]:remoteOther,[remoteAdded.id]:remoteAdded};
  const app=setup({notes:local,baseComments:base,deleteComments:latest});
  await app.byClass(app.nodes['#comment-list']).fire('click');
  await app.nodes['#comment-delete'].fire('click');
  const saved=JSON.parse(app.storage.get('nai-comments-2027-v1'));
  assert.equal(saved[remove.id],undefined);
  assert.equal(saved[gone.id],undefined,'server deletion of an unchanged comment is not restored');
  assert.equal(saved[other.id].body,'already dirty before delete');
  assert.equal(saved[other.id].snapshot,'/snap/remote','remote-only fields survive');
  assert.deepEqual(saved[remoteAdded.id],remoteAdded);
});

test('Copy comment reports clipboard failure and a pristine bubble is not a draft', async () => {
  const app=setup({clipboardFails:true});
  app.outer.dispatch('message',{origin:'http://example.test',source:app.frame.contentWindow,data:{type:'nai-comment-selection',selection:{pageIndex:0,pageId:'page',snippet:'selection',anchor:{x:10,y:10}}}});
  assert.equal(app.outer.naiCommentHasDraft(),false);
  const body=app.nodes['#comment-body'];body.value='Plain body';assert.equal(app.outer.naiCommentHasDraft(),true);
  await app.nodes['#comment-copy'].fire('click');
  assert.match(app.nodes['#comment-status'].textContent,/복사하지 못했습니다/);
});

test('collapsed completed history can request the note again', async () => {
  const note={id:'done-id',body:'Done',pageId:'page',pageIndex:0,targetIds:[],kind:'region',rect:{x:2,y:3,width:4,height:5},createdAt:'2026-01-01',resolved:true,snapshot:'/snap/done-id',sourceRevision:'src1'};
  const app=setup({note,hostResults:[true]});
  const buttons=[];const walk=node=>{for(const child of node.children){if(child.className==='comment-resolve')buttons.push(child);walk(child);}};walk(app.nodes['#comment-list']);
  assert.equal(buttons[0].textContent,'다시 요청');await buttons[0].fire('click');
  assert.equal(JSON.parse(app.storage.get('nai-comments-2027-v1'))['done-id'].resolved,false);
});

test('outside click saves a changed note once and closes only after durable success', async () => {
  let finish;const durable=new Promise(resolve=>{finish=resolve;});
  const note={id:'outside-id',body:'Before',pageId:'page',pageIndex:0,targetIds:[],kind:'region',rect:{x:2,y:3,width:4,height:5},createdAt:'2026-01-01',snapshot:'/snap/outside-id',sourceRevision:'src1'};
  const app=setup({note,hostResults:[durable]});
  app.outer.dispatch('message',{origin:'http://example.test',source:app.frame.contentWindow,data:{type:'nai-comment-open',id:note.id}});
  const body=app.nodes['#comment-body'];body.value='After';
  let prevented=false,stopped=false;const outside={closest:()=>null};
  const handler=app.outer.listeners['document:pointerdown'][0];
  handler({target:outside,preventDefault(){prevented=true;},stopImmediatePropagation(){stopped=true;}});
  app.outer.listeners['document:click'][0]({detail:1,preventDefault(){},stopImmediatePropagation(){}});
  handler({target:outside,preventDefault(){},stopImmediatePropagation(){}});
  app.outer.listeners['document:click'][0]({detail:1,preventDefault(){},stopImmediatePropagation(){}});
  assert.equal(prevented,true);assert.equal(stopped,true);assert.equal(app.calls.comment,0);assert.equal(app.nodes['#comment-compose'].hidden,false);assert.equal(app.outer.hostSaveCalls,1);
  finish(true);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.nodes['#comment-compose'].hidden,true);assert.equal(app.calls.comment,0);
  assert.equal(JSON.parse(app.storage.get('nai-comments-2027-v1'))[note.id].body,'After');
});

test('failed outside save retains draft and compose for retry', async () => {
  const note={id:'outside-fail',body:'Before',pageId:'page',pageIndex:0,targetIds:[],kind:'region',rect:{x:2,y:3,width:4,height:5},createdAt:'2026-01-01',snapshot:'/snap/outside-fail',sourceRevision:'src1'};
  const app=setup({note,hostResults:[false,true]});
  app.outer.dispatch('message',{origin:'http://example.test',source:app.frame.contentWindow,data:{type:'nai-comment-open',id:note.id}});
  const body=app.nodes['#comment-body'];body.value='Keep this draft';
  app.outer.listeners['document:pointerdown'][0]({target:{closest:()=>null},preventDefault(){},stopImmediatePropagation(){}});
  let clicked=false;app.outer.listeners['document:click'][0]({detail:1,preventDefault(){},stopImmediatePropagation(){clicked=true;}});assert.equal(clicked,true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.nodes['#comment-compose'].hidden,false);assert.equal(body.value,'Keep this draft');
  assert.match(app.nodes['#comment-status'].textContent,/저장되지 않음/);
  await app.nodes['#comment-save'].fire('click');
  assert.equal(app.nodes['#comment-compose'].hidden,true);
  assert.equal(JSON.parse(app.storage.get('nai-comments-2027-v1'))[note.id].body,'Keep this draft');
});

test('pristine outside pointer and click close compose without consuming selection', () => {
  const app=setup();
  app.outer.dispatch('message',{origin:'http://example.test',source:app.frame.contentWindow,data:{type:'nai-comment-selection',selection:{pageIndex:0,pageId:'page',snippet:'target',anchor:{x:10,y:10}}}});
  let prevented=false;const event={target:{closest:()=>null},preventDefault(){prevented=true;},stopImmediatePropagation(){}};
  app.outer.listeners['document:pointerdown'][0](event);
  let stopped=false;app.outer.listeners['document:click'][0]({detail:1,preventDefault(){},stopImmediatePropagation(){stopped=true;}});
  assert.equal(app.nodes['#comment-compose'].hidden,true);assert.equal(prevented,false);assert.equal(stopped,false);
});

test('iframe window capture closes pristine compose before document capture owners', () => {
  const app=setup();
  app.outer.dispatch('message',{origin:'http://example.test',source:app.frame.contentWindow,data:{type:'nai-comment-selection',selection:{pageIndex:0,pageId:'page',snippet:'target',anchor:{x:10,y:10}}}});
  const order=[];const event={target:{closest:()=>null},preventDefault(){},stopImmediatePropagation(){order.push('host stopped');}};
  const windowPointer=app.frameWindowListeners.pointerdown[0];
  assert.equal(typeof windowPointer,'function');
  order.push('window');windowPointer(event);
  assert.equal(app.nodes['#comment-compose'].hidden,true);
  order.push('document owner');
  assert.deepEqual(order,['window','document owner']); // document owner runs after window cleanup.
  assert.equal(app.nodes['#comment-compose'].hidden,true);
});

test('copy includes saved note identity and exact edited request', async () => {
  const note={id:'note-uuid',number:7,body:'old',pageId:'page',pageIndex:0,targetIds:['target-uuid'],kind:'element',rect:{x:1,y:2,width:3,height:4},snippet:'target snippet',createdAt:'2026-01-01',resolved:false,snapshot:'/snap/note-uuid'};
  const app=setup({note});await app.byClass(app.nodes['#comment-list']).fire('click');app.nodes['#comment-body'].value='exact draft';await app.nodes['#comment-copy'].fire('click');
  const text=app.clipboard.texts[0];for(const value of ['자료 제목','문서: 자료 제목 (doc)','페이지: 1 · page','코멘트: #7 · note-uuid','대상 종류: 요소','target-uuid','target snippet','x 1, y 2, 너비 3, 높이 4','요청:\nexact draft'])assert.ok(text.includes(value),value);
});
test('copy includes unsaved region context without invented note identity', async () => {
  const app=setup();app.outer.dispatch('message',{origin:'http://example.test',source:app.frame.contentWindow,data:{type:'nai-comment-selection',selection:{pageId:'page-new',pageIndex:2,targetIds:[],kind:'region',rect:{x:5,y:6,width:70,height:80},snippet:'selected region',anchor:{x:30,y:40}}}});app.nodes['#comment-body'].value='request';await app.nodes['#comment-copy'].fire('click');
  const text=app.clipboard.texts[0];assert.match(text,/코멘트: 새 코멘트/);assert.match(text,/페이지: 3 · page-new/);assert.match(text,/대상 종류: 영역/);assert.match(text,/selected region/);assert.match(text,/x 5, y 6, 너비 70, 높이 80/);assert.doesNotMatch(text,/코멘트: #.*UUID/);
});

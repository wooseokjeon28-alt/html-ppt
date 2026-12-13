const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

function host({ initialTitle='single', remoteTitle='agent renamed', remoteSource='s1' } = {}) {
  const listeners = {};
  const element = (value='') => ({value,textContent:'',disabled:false,hidden:false,isConnected:true,attributes:{},classes:new Set(),children:[],classList:{toggle(name,on){on?this.owner.classes.add(name):this.owner.classes.delete(name);},add(name){this.owner.classes.add(name);},remove(name){this.owner.classes.delete(name);},contains(name){return this.owner.classes.has(name);}},append(child){this.children.push(child);},addEventListener(type,listener){(this.listeners[type] ||= []).push(listener);},setAttribute(name,value){this.attributes[name]=value;},focus(){this.focused=true;},click(){let result;for(const listener of this.listeners.click||[])result=listener({target:this});return result;},listeners:{}});
  const body=element(), title=element(initialTitle); title.tagName='INPUT'; const save=element(), saveLabel=element(), status=element(), dirty=element(), home=element(), menuToggle=element(), menu=element(), exportButton=element(), previewButton=element(), presentationButton=element(), presentationDismiss=element(), presentationStatus=element(), presentationMessage=element();
  for(const node of [body,title,save,saveLabel,status,dirty,home,menuToggle,menu,exportButton,previewButton,presentationButton,presentationDismiss,presentationStatus,presentationMessage])node.classList.owner=node;
  menu.hidden=true; presentationStatus.hidden=true; home.href='/';
  const editKeys=['nai-text-styles-2027-v1','nai-text-content-2027-v1','nai-image-styles-2027-v1','nai-background-styles-2027-v1','nai-line-styles-2027-v1','nai-layout-styles-2027-v1','nai-elements-2027-v1','nai-comments-2027-v1'];
  const edits=new Map(),baseline=new Map(editKeys.map(key=>[key,{}])), reloads=[],shortcutCalls=[]; let storageReads=0,zoomFocus=0,zoomMode=false,presentationStarts=0,presentationRestores=0,presentationAllowed=true,commentToggles=0,presenting=false;
  const frame={title:'',addEventListener(type,listener){(listeners[`frame:${type}`] ||= []).push(listener);},contentDocument:{URL:'http://editor/documents/id/view',readyState:'complete',activeElement:{tagName:'BODY'},addEventListener(type,listener){(listeners[`frame-document:${type}`] ||= []).push(listener);},querySelector(selector){return selector==='#slide-select'?{value:'0'}:selector==='meta[name="nai-source-revision"]'?{content:'s1'}:null;}},contentWindow:{addEventListener(type,listener){(listeners['frame-window:'+type] ||= []).push(listener);},removeEventListener(type,listener){listeners['frame-window:'+type]=(listeners['frame-window:'+type]||[]).filter(existing=>existing!==listener);},focus(){zoomFocus++;},naiWorkspaceSave:async()=>true,naiComments:{toggle(){commentToggles++;}},naiDeckControls:{get isZoomMode(){return zoomMode;},get isPresenting(){return presenting;},preparePresentation(){presentationStarts++;if(!presentationAllowed)return false;presenting=true;return true;},restorePresentation(){presentationRestores++;presenting=false;},handleShortcut(event){shortcutCalls.push(event.code||event.key);if(event.code==='KeyZ'){zoomMode=true;event.preventDefault();return true;}if((event.ctrlKey||event.metaKey)&&['Equal','Minus','NumpadAdd','NumpadSubtract'].includes(event.code)){event.preventDefault();return true;}return false;}},naiEditHistory:{isBusy:false},localStorage:{getItem(key){storageReads++;return key==='nai-edits-file-revision-v1'?'r1':key==='nai-edits-file-base-v1'?JSON.stringify(Object.fromEntries(baseline)):edits.get(key)||'{}';}},location:{hash:'',reload(){reloads.push(this.hash);}}}};
  frame.contentWindow.naiWorkspacePendingWrites=false;
  const dialog={returnValue:'',addEventListener(){},removeEventListener(){},showModal(){},close(){}};
  const document={title:'single · 편집',activeElement:{tagName:'BODY'},body,createElement(tagName){const node=element();node.tagName=tagName.toUpperCase();return node;},querySelector(selector){return selector==='dialog[open]' ? (dialog.open ? dialog : null) : ({'#document-title':title,'#save':save,'#save-label':saveLabel,'#save-status':status,'#dirty-status':dirty,'#document-frame':frame,'#title-conflict':dialog,'#comment-compose':{hidden:true},'.workspace-bar>a':home,'#editor-menu-toggle':menuToggle,'#editor-menu':menu,'#export-button':exportButton,'#menu-preview':previewButton,'#presentation-toggle':presentationButton,'#presentation-dismiss':presentationDismiss,'#presentation-status':presentationStatus,'#presentation-message':presentationMessage})[selector]||null;},addEventListener(type,listener){(listeners[`document:${type}`] ||= []).push(listener);}};
  const calls=[];
  let poll;
  const context=vm.createContext({document,location:{pathname:'/editor/id'},window:{setInterval(fn){poll=fn;},addEventListener(){}},setTimeout,fetch:async(url,options={})=>{calls.push({url,options});return {ok:true,headers:{get(name){return name==='ETag'?'"r2"':name==='X-Source-Revision'?remoteSource:null;}},json:async()=>({title:remoteTitle}),text:async()=>''};}});
  vm.runInContext(readFileSync('app/workspace.js','utf8'),context);
  return {context,document,title,frame,status,dirty,calls,save,saveLabel,dialog,menu,menuToggle,exportButton,previewButton,presentationButton,presentationDismiss,presentationStatus,presentationMessage,body,listeners,edits,baseline,reloads,poll,shortcutCalls,saveSnapshot(){for(const key of editKeys)baseline.set(key,JSON.parse(edits.get(key)||'{}'));},get zoomFocus(){return zoomFocus;},get storageReads(){return storageReads;},get presentationStarts(){return presentationStarts;},get presentationRestores(){return presentationRestores;},get commentToggles(){return commentToggles;},allowPresentation(value){presentationAllowed=value;},key(event={}){const state={key:'s',ctrlKey:true,metaKey:false,shiftKey:false,altKey:false,repeat:false,target:title,prevented:false,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...event};for(const listener of listeners['document:keydown'])listener(state);return state;},childKey(event={}){const state={key:'s',code:'KeyS',ctrlKey:false,metaKey:false,shiftKey:false,altKey:false,repeat:false,target:{tagName:'BODY'},prevented:false,stopImmediatePropagation(){this.stopped=true;},preventDefault(){this.prevented=true;},...event};for(const listener of listeners['frame-window:keydown']||[])listener(state);if(!state.stopped)for(const listener of listeners['frame-document:keydown']||[])listener(state);return state;},outerKey(event={}){const state={key:'+',code:'Equal',ctrlKey:true,metaKey:false,shiftKey:true,altKey:false,repeat:false,target:{tagName:'BODY'},isComposing:false,prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...event};for(const listener of listeners['document:keydown'])listener(state);return state;}};
}

test('outer workspace forwards eligible zoom shortcuts but ignores editable and composing targets', () => {
  const app=host();
  const plus=app.outerKey();
  assert.equal(plus.prevented,true); assert.equal(plus.stopped,true);
  assert.deepEqual(app.shortcutCalls,['Equal']);
  app.outerKey({key:'ㅋ',code:'KeyZ',ctrlKey:false,shiftKey:false});
  assert.deepEqual(app.shortcutCalls,['Equal','KeyZ']);
  assert.equal(app.zoomFocus,1);
  app.outerKey({key:'Process',code:'KeyZ',keyCode:229,ctrlKey:false,shiftKey:false});
  assert.deepEqual(app.shortcutCalls,['Equal','KeyZ','KeyZ']);
  assert.equal(app.zoomFocus,2);
  const toolbarZoom=app.outerKey({target:{tagName:'BUTTON'}});
  assert.equal(toolbarZoom.prevented,true);
  const title={tagName:'INPUT',value:'draft'};
  const fieldZoom=app.outerKey({target:title});
  assert.equal(fieldZoom.prevented,true); assert.equal(title.value,'draft');
  const fieldZ=app.outerKey({target:title,key:'z',code:'KeyZ',ctrlKey:false,shiftKey:false});
  assert.equal(fieldZ.prevented,false); assert.equal(title.value,'draft');
  assert.deepEqual(app.shortcutCalls,['Equal','KeyZ','KeyZ','Equal','Equal']);
});

test('menu preview reuses window presentation, sends C to comments, and returns focus on Escape', async () => {
  const app=host();
  app.edits.set('nai-layout-styles-2027-v1','{"x":4}');
  await app.poll();
  const labelBefore=app.saveLabel.textContent;
  app.menuToggle.click();
  assert.equal(app.menu.hidden,false);
  app.previewButton.click();
  assert.equal(app.menu.hidden,true);
  assert.equal(app.menuToggle.attributes['aria-expanded'],'false');
  assert.equal(app.body.classList.contains('presentation-window-mode'),true);
  assert.equal(app.presentationStarts,1);
  assert.equal(app.saveLabel.textContent,labelBefore);
  const comment=app.key({key:'c',code:'KeyC',ctrlKey:false,target:{tagName:'BODY'}});
  assert.equal(app.commentToggles,1);
  assert.equal(comment.prevented,true);
  assert.equal(app.body.classList.contains('presentation-window-mode'),false);
  assert.equal(app.presentationRestores,1);
  app.context.window.naiWorkspaceExitPresentation();
  assert.equal(app.body.classList.contains('presentation-window-mode'),false);
  assert.equal(app.presentationRestores,1);

  const escaped=host();
  escaped.menuToggle.click(); escaped.previewButton.click();
  const escape=escaped.key({key:'Escape',ctrlKey:false,target:{tagName:'BODY'}});
  assert.equal(escape.prevented,true);
  assert.equal(escaped.body.classList.contains('presentation-window-mode'),false);
  assert.equal(escaped.menuToggle.focused,true);
});

test('menu preview keeps save and presentation preparation guards', () => {
  const app=host();
  app.save.disabled=true;
  app.menuToggle.click(); app.previewButton.click();
  assert.equal(app.presentationStarts,0);
  assert.equal(app.body.classList.contains('presentation-window-mode'),false);
  assert.match(app.presentationMessage.textContent,/저장·내보내기/);
  app.save.disabled=false;
  app.allowPresentation(false);
  app.menuToggle.click(); app.previewButton.click();
  assert.equal(app.presentationStarts,1);
  assert.equal(app.body.classList.contains('presentation-window-mode'),false);
  assert.match(app.presentationMessage.textContent,/편집 중인 입력/);
});

test('presentation button enters current-page window mode directly and keeps focus restoration', () => {
  const app=host();
  app.presentationButton.click();
  assert.equal(app.presentationStarts,1);
  assert.equal(app.body.classList.contains('presentation-window-mode'),true);
  app.context.window.naiWorkspaceExitPresentation();
  assert.equal(app.presentationRestores,1);
  assert.equal(app.presentationButton.focused,true);
});

test('C and ㅊ exit presentation then activate comments without reaching editor shortcuts', () => {
  for (const [key,target] of [['c',{tagName:'BODY'}],['ㅊ',{tagName:'BUTTON',id:'presentation-exit'}]]) {
    const app=host();
    app.presentationButton.click();
    app.listeners['frame-document:keydown']=[event=>{app.shortcutCalls.push('deck-shortcut');event.stopImmediatePropagation();}];
    const event=app.childKey({key,code:'KeyC',target});
    assert.equal(event.prevented,true);
    assert.equal(event.stopped,true);
    assert.equal(app.body.classList.contains('presentation-window-mode'),false);
    assert.equal(app.presentationRestores,1);
    assert.equal(app.commentToggles,1);
    assert.deepEqual(app.shortcutCalls,[]);
    assert.equal(app.reloads.length,0);
  }
});

test('presentation control is a compact accessible play button and list title carries the product name', () => {
  const shell=readFileSync('workspace_render.py','utf8');
  const css=readFileSync('app/workspace.css','utf8');
  const list=readFileSync('app/index.html','utf8');
  assert.match(shell,/<button id="presentation-toggle" class="presentation-button" type="button" aria-label="현재 페이지부터 발표" title="현재 페이지부터 발표"><svg[^>]*aria-hidden="true"[^>]*><path d="M5 2\.5v15L18 10z"\/><\/svg><\/button>/);
  assert.match(css,/\.presentation-button\{display:grid;place-items:center;width:40px;height:40px/);
  assert.match(list,/<title>Slideform · My documents<\/title>/);
});

test('presentation button keeps save and input preparation guards', () => {
  const app=host();
  app.save.disabled=true;
  app.presentationButton.click();
  assert.equal(app.presentationStarts,0);
  assert.equal(app.body.classList.contains('presentation-window-mode'),false);
  assert.match(app.presentationMessage.textContent,/저장·내보내기/);
  app.save.disabled=false;
  app.allowPresentation(false);
  app.presentationButton.click();
  assert.equal(app.presentationStarts,1);
  assert.equal(app.body.classList.contains('presentation-window-mode'),false);
  assert.match(app.presentationMessage.textContent,/편집 중인 입력/);
});

test('revision polling waits through presentation and rechecks after HEAD before reloading', async () => {
  const app=host({remoteSource:'s2'});
  app.presentationButton.click();
  const callsBefore=app.calls.length;
  await app.poll();
  assert.equal(app.calls.length,callsBefore);
  assert.deepEqual(app.reloads,[]);
  app.context.window.naiWorkspaceExitPresentation();
  await app.poll();
  assert.deepEqual(app.reloads,['slide-1']);

  const racing=host({remoteSource:'s2'});
  let resolveHead;
  racing.context.fetch=()=>new Promise(resolve=>{resolveHead=resolve;});
  const poll=racing.poll();
  racing.presentationButton.click();
  resolveHead({ok:true,headers:{get(name){return name==='ETag'? '"r2"':name==='X-Source-Revision'?'s2':null;}}});
  await poll;
  assert.deepEqual(racing.reloads,[]);
});

test('host status is empty when ready and keeps an explicit frame load failure', () => {
  const app=host();
  assert.equal(app.status.textContent,'');
  app.frame.contentWindow.naiWorkspaceSave=undefined;
  app.listeners['frame:load'][0]();
  assert.equal(app.status.textContent,'편집기를 불러오지 못했습니다.');
  app.frame.contentWindow.naiWorkspaceSave=async()=>true;
  app.listeners['frame:load'][0]();
  assert.equal(app.status.textContent,'');
});

test('host save adopts an agent title when the user left the title untouched', async () => {
  const app=host({initialTitle:'single',remoteTitle:'에이전트가 바꾼 문서명'});
  const result=await app.context.window.naiWorkspaceHostSave();
  assert.equal(result,true);
  assert.equal(app.title.value,'에이전트가 바꾼 문서명');
  assert.equal(app.frame.title,'에이전트가 바꾼 문서명');
  assert.equal(app.context.document.title,'에이전트가 바꾼 문서명 · 편집');
  assert.equal(app.calls.filter(call=>call.options.method==='PUT').length,0);
});

test('save button shows dirty and saving states, then keeps a newer edit dirty', async () => {
  const app=host();
  app.edits.set('nai-layout-styles-2027-v1','{"x":1}');
  await app.poll();
  assert.equal(app.saveLabel.textContent,'저장');
  assert.equal(app.save.classList.contains('is-dirty'),true);
  let finish;
  app.frame.contentWindow.naiWorkspaceSave=()=>new Promise(resolve=>{finish=resolve;});
  const saving=app.context.window.naiWorkspaceHostSave();
  assert.equal(app.save.disabled,true);
  assert.equal(app.saveLabel.textContent,'저장 중');
  app.saveSnapshot();
  app.edits.set('nai-layout-styles-2027-v1','{"x":2}');
  finish(true);
  await saving;
  assert.equal(app.saveLabel.textContent,'저장');
  assert.equal(app.save.classList.contains('is-saved'),false);
});

test('save failure offers retry and leaves the reason adjacent', async () => {
  const app=host();
  app.frame.contentWindow.naiWorkspaceSave=async()=>{throw new Error('offline');};
  await assert.rejects(app.context.window.naiWorkspaceHostSave(),/offline/);
  assert.equal(app.saveLabel.textContent,'다시 저장');
  assert.match(app.status.textContent,/offline/);
  app.frame.contentWindow.naiWorkspaceSave=async()=>true;
  app.saveSnapshot();
  await app.context.window.naiWorkspaceHostSave();
  assert.equal(app.saveLabel.textContent,'저장됨');
});

test('local edit notification refreshes dirty state when revision HEAD fails', async () => {
  const app=host();
  app.edits.set('nai-text-content-2027-v1','{"id":"changed"}');
  for(const listener of app.listeners['frame-document:nai-workspace-edit']||[])listener();
  assert.equal(app.saveLabel.textContent,'저장');
  assert.equal(app.save.classList.contains('is-dirty'),true);
  app.context.fetch=async()=>({ok:false});
  await app.poll();
  assert.equal(app.saveLabel.textContent,'저장');
});

test('missing file revision cannot display confirmed saved', async () => {
  const app=host();
  const getItem=app.frame.contentWindow.localStorage.getItem;
  app.frame.contentWindow.localStorage.getItem=key=>key==='nai-edits-file-revision-v1'?null:getItem(key);
  await app.poll();
  assert.equal(app.saveLabel.textContent,'저장');
  assert.equal(app.save.classList.contains('is-saved'),false);
});

test('Cmd/Ctrl+S in the title field runs the host save and suppresses browser Save As', async () => {
  const app=host();
  let frameSaves=0;
  const original=app.frame.contentWindow.naiWorkspaceSave;
  app.frame.contentWindow.naiWorkspaceSave=async()=>{frameSaves++;return original();};
  const event=app.key();
  assert.equal(event.prevented,true);
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(frameSaves,1);
  assert.equal(app.saveLabel.textContent,'저장됨'); assert.equal(app.save.classList.contains('is-saved'),true);
  assert.equal(app.calls.some(call=>call.url==='/api/documents/id'),true);
});

test('host shortcut prevents native save while busy or modal and leaves other modifiers alone', () => {
  const app=host();
  app.save.disabled=true;
  assert.equal(app.key().prevented,true);
  app.save.disabled=false;
  app.dialog.open=true;
  assert.equal(app.key().prevented,true);
  app.dialog.open=false;
  assert.equal(app.key({repeat:true}).prevented,true);
  assert.equal(app.key({shiftKey:true}).prevented,false);
  assert.equal(app.key({altKey:true}).prevented,false);
});

test('revision polling waits for gestures and local edits, then reloads a clean frame', async () => {
  const app=host();
  app.frame.contentWindow.naiEditHistory.isBusy=true;
  await app.poll();
  assert.equal(app.reloads.length,0);

  app.frame.contentWindow.naiEditHistory.isBusy=false;
  app.edits.set('nai-layout-styles-2027-v1','{"x":1}');
  await app.poll();
  assert.equal(app.reloads.length,0);

  app.edits.delete('nai-layout-styles-2027-v1');
  await app.poll();
  assert.deepEqual(app.reloads,['slide-1']);
});

test('revision polling waits for frame completion and the save runtime before reading storage', async () => {
  const app=host();
  app.frame.contentDocument.readyState='loading';
  const beforeLoading = app.storageReads;
  await app.poll();
  assert.equal(app.calls.length,0);
  assert.equal(app.storageReads,beforeLoading);
  assert.equal(app.reloads.length,0);

  app.frame.contentDocument.readyState='complete';
  const beforeMissingRuntime = app.storageReads;
  app.frame.contentWindow.naiWorkspaceSave=undefined;
  await app.poll();
  assert.equal(app.calls.length,0);
  assert.equal(app.storageReads,beforeMissingRuntime);
  assert.equal(app.reloads.length,0);

  app.frame.contentWindow.naiWorkspaceSave=async()=>true;
  await app.poll();
  assert.equal(app.calls.length,1);
  assert.ok(app.storageReads>0);
  assert.deepEqual(app.reloads,['slide-1']);
});

test('a failed workspace write keeps revision polling from reloading the frame', async () => {
  const app=host();
  app.frame.contentWindow.naiWorkspacePendingWrites=true;
  await app.poll();
  assert.equal(app.reloads.length,0);
  assert.equal(app.saveLabel.textContent,'저장'); assert.equal(app.save.classList.contains('is-dirty'),true);
});

test('editor menu closes on Escape, outside clicks, iframe clicks, and export', () => {
  const app=host();
  app.menuToggle.click();
  assert.equal(app.menu.hidden,false);
  assert.equal(app.menuToggle.attributes['aria-expanded'],'true');
  app.key({key:'Escape',ctrlKey:false});
  assert.equal(app.menu.hidden,true);
  assert.equal(app.menuToggle.focused,true);
  app.menuToggle.click();
  app.listeners['document:pointerdown'][0]({target:{closest:()=>null}});
  assert.equal(app.menu.hidden,true);
  app.menuToggle.click();
  for(const listener of app.listeners['frame-document:pointerdown'])listener();
  assert.equal(app.menu.hidden,true);
  app.menuToggle.click();
  for(const listener of app.listeners['frame-document:pointerdown'])listener();
  assert.equal(app.menu.hidden,true);
  app.exportButton.click();
  assert.equal(app.menu.hidden,true);
});

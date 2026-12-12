const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

class Element {
  constructor(tagName='DIV') {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.attributes = {};
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.textContent = '';
    this.open = false;
    this.files = [];
    this.style = {};
  }
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  click() { this.wasClicked = true; for (const listener of this.listeners.click || []) listener({target:this}); }
  focus() { this.focused = true; }
  matches(selector) { return selector === ':focus-visible' && this.focusVisible === true; }
  getBoundingClientRect() { return {left:40,right:540,top:120,bottom:190,width:500,height:70}; }
  showModal() { this.open = true; }
  close() { this.open = false; for (const listener of this.listeners.close || []) listener({target:this}); }
}

const response = ({status=200, body=[], etag='"rev-1"'}={}) => ({
  status,
  ok:status >= 200 && status < 300,
  headers:{get:name=>name.toLowerCase()==='etag'?etag:null},
  json:async()=>body,
  text:async()=>'',
});

function library({documents=[], navigatorLanguage='en-US', storedLanguage=null, fetch:fetchHandler}={}) {
  const ids = [
    'documents','list-status','file-input','import-button','document-search','language-select','document-count','library-title-text',
    'empty-state','no-results','delete-dialog','delete-document-name','delete-dialog-status','delete-confirm','delete-cancel',
    'delete-title','delete-description','search-label','import-label','empty-title','empty-description','no-results-title','no-results-description',
  ];
  const elements = Object.fromEntries(ids.map(id=>[id,new Element(id==='documents'?'UL':id==='delete-dialog'?'DIALOG':'DIV')]));
  const document = {
    title:'',
    documentElement:{lang:'en'},
    body:new Element('BODY'),
    listeners:{},
    addEventListener(type,listener) { (this.listeners[type] ||= []).push(listener); },
    querySelector(selector) { return elements[selector.slice(1)] || null; },
    createElement(tag) { return new Element(tag); },
  };
  const calls = [];
  const storage = new Map(storedLanguage ? [['slideform.language',storedLanguage]] : []);
  const context = vm.createContext({
    document,
    location:{pathname:'/'},
    navigator:{language:navigatorLanguage},
    window:{innerWidth:1000,innerHeight:800,addEventListener(){},removeEventListener(){}},
    URL:{createObjectURL:()=>`blob:preview-${calls.length}`,revokeObjectURL(){}},
    AbortController,
    setTimeout,clearTimeout,
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))},
    fetch:async(url,options={})=>{
      calls.push({url,options});
      if (fetchHandler) return fetchHandler(url,options);
      return response({body:documents});
    },
  });
  vm.runInContext(readFileSync('app/workspace.js','utf8'),context);
  return {document,elements,calls,storage,context};
}

const settle = () => new Promise(resolve=>setImmediate(resolve));
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
const fire = (element,type,event={}) => Promise.all((element.listeners[type]||[]).map(listener=>listener({target:element,preventDefault(){},...event})));
const rowTitle = row => row.children[0].children[1].children[0].textContent;

test('library defaults to the browser language, renders safe titles, and localizes dates', async () => {
  const title = '<img src=x onerror=alert(1)>';
  const app = library({navigatorLanguage:'ko-KR',documents:[{id:'one / 1',title,updatedAt:'2025-02-03T04:05:00Z'}]});
  await settle();
  assert.equal(app.document.documentElement.lang,'ko');
  assert.equal(app.document.title,'Slideform · 내 문서');
  assert.equal(app.elements['language-select'].value,'system');
  assert.equal(app.elements['document-count'].textContent,'1');
  assert.equal(app.elements['document-count'].getAttribute('aria-label'),'1개 문서');
  assert.equal(rowTitle(app.elements.documents.children[0]),title);
  assert.equal(app.elements.documents.children[0].children[0].href,'/editor/one%20%2F%201');
  assert.equal(app.elements.documents.children[0].children[0].children[1].children[1].children[1].textContent,
    new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeStyle:'short'}).format(new Date('2025-02-03T04:05:00Z')));
  assert.deepEqual(app.calls.map(call=>call.url),['/api/documents']);
  assert.equal(app.elements['empty-state'].hidden,true);
});

test('search filters titles, shows no results, and language choice persists', async () => {
  const app = library({documents:[
    {id:'one',title:'Budget overview',updatedAt:'2025-01-01T00:00:00Z'},
    {id:'two',title:'Workshop plan',updatedAt:'2025-02-01T00:00:00Z'},
  ]});
  await settle();
  const search = app.elements['document-search'];
  search.value='budget';
  await fire(search,'input');
  assert.equal(app.elements.documents.children.length,1);
  assert.equal(rowTitle(app.elements.documents.children[0]),'Budget overview');
  search.value='missing';
  await fire(search,'input');
  assert.equal(app.elements.documents.children.length,0);
  assert.equal(app.elements['no-results'].hidden,false);
  app.elements['language-select'].value='ko';
  await fire(app.elements['language-select'],'change');
  assert.equal(app.storage.get('slideform.language'),'ko');
  assert.equal(app.document.documentElement.lang,'ko');
  assert.equal(app.elements['document-search'].placeholder,'문서 검색');
  assert.equal(app.elements['no-results'].hidden,false);
});

test('empty library invites the user to open an HTML file', async () => {
  const app = library({documents:[]});
  await settle();
  assert.equal(app.elements['empty-state'].hidden,false);
  assert.equal(app.elements['empty-title'].textContent,'No documents yet');
  assert.equal(app.elements['no-results'].hidden,true);
  await fire(app.elements['import-button'],'click');
  assert.equal(app.elements['file-input'].wasClicked,true);
});

test('document hover fetches saved preview immediately and delays loading state', async () => {
  const calls=[];
  const app=library({documents:[{id:'doc/1',title:'Preview me',updatedAt:'2025-01-01T00:00:00Z'}],fetch:async(url,options={})=>{
    calls.push({url,options});
    if (url==='/api/documents') return response({body:[{id:'doc/1',title:'Preview me'}]});
    if (url==='/api/documents/doc%2F1/preview') return {...response({body:null}),blob:async()=>({type:'image/jpeg'})};
    throw new Error(`Unexpected request: ${url}`);
  }});
  await settle();
  const link=app.elements.documents.children[0].children[0];
  await fire(link,'pointerenter',{pointerType:'mouse'});
  await settle();
  const request=calls.find(call=>call.url.includes('/preview'));
  assert.equal(request.url,'/api/documents/doc%2F1/preview');
  assert.equal(request.options.cache,'no-store');
  const preview=app.document.body.children[0];
  assert.equal(preview.hidden,false);
  assert.equal(preview.children[0].src,'blob:preview-2');
  assert.equal(preview.children[1].hidden,true);
});

test('pending preview retries while hovered and shows loading only after its delay', async () => {
  let attempts=0;
  const app=library({documents:[{id:'pending',title:'Pending'}],fetch:async(url)=>{
    if (url==='/api/documents') return response({body:[{id:'pending',title:'Pending'}]});
    attempts++;
    if (attempts===1) return response({status:202,body:null});
    return {...response({body:null}),blob:async()=>({type:'image/jpeg'})};
  }});
  await settle();
  const link=app.elements.documents.children[0].children[0];
  await fire(link,'pointerenter',{pointerType:'mouse'});
  await settle();
  assert.equal(attempts,1);
  assert.equal(app.document.body.children[0].hidden,true);
  await pause(180);
  assert.equal(app.document.body.children[0].hidden,false);
  assert.equal(app.document.body.children[0].children[1].hidden,false);
  await pause(260);
  await settle();
  assert.equal(attempts,2);
  assert.equal(app.document.body.children[0].children[0].hidden,false);
});

test('switching rows aborts stale preview and only displays the latest response', async () => {
  const pending=[];
  const app=library({documents:[{id:'first',title:'First'},{id:'second',title:'Second'}],fetch:async(url,options={})=>{
    if (url==='/api/documents') return response({body:[{id:'first',title:'First'},{id:'second',title:'Second'}]});
    return new Promise(resolve=>pending.push({url,options,resolve}));
  }});
  await settle();
  const [first,second]=app.elements.documents.children.map(row=>row.children[0]);
  await fire(first,'pointerenter',{pointerType:'mouse'});
  await fire(second,'pointerenter',{pointerType:'mouse'});
  assert.equal(pending.length,2);
  assert.equal(pending[0].options.signal.aborted,true);
  pending[0].resolve({...response({body:null}),blob:async()=>({type:'image/jpeg',stale:true})});
  pending[1].resolve({...response({body:null}),blob:async()=>({type:'image/jpeg',latest:true})});
  await settle();
  assert.equal(app.document.body.children[0].children[0].src,'blob:preview-3');
});

test('preview failure dismisses delayed loading and leaving revokes its blob URL', async () => {
  let failure=true, revoked=[];
  const app=library({documents:[{id:'doc',title:'Doc'}],fetch:async(url)=>{
    if (url==='/api/documents') return response({body:[{id:'doc',title:'Doc'}]});
    return failure ? response({status:503,body:null}) : {...response({body:null}),blob:async()=>({type:'image/jpeg'})};
  }});
  app.context.URL.revokeObjectURL=url=>revoked.push(url);
  await settle();
  const link=app.elements.documents.children[0].children[0], preview=app.document.body.children[0];
  await fire(link,'pointerenter',{pointerType:'mouse'});
  await settle();
  assert.equal(preview.hidden,true);
  failure=false;
  await fire(link,'pointerenter',{pointerType:'mouse'});
  await settle();
  assert.equal(preview.hidden,false);
  await fire(link,'pointerleave');
  assert.equal(preview.hidden,true);
  assert.deepEqual(revoked,['blob:preview-3']);
  assert.equal(preview.children[0].getAttribute('src'),null);
});

test('delete confirms with the latest title and ETag, then refreshes after success', async () => {
  const calls=[];
  let deleted=false;
  const app=library({documents:[{id:'doc-1',title:'Old title',updatedAt:'2025-01-01T00:00:00Z'}],fetch:async(url,options={})=>{
    calls.push({url,options});
    if (url==='/api/documents') return response({body:deleted?[]:[{id:'doc-1',title:'Old title',updatedAt:'2025-01-01T00:00:00Z'}]});
    if (url==='/api/documents/doc-1' && options.method==='DELETE') { deleted=true; return response({status:204,body:null}); }
    if (url==='/api/documents/doc-1') return response({body:{id:'doc-1',title:'Latest title'},etag:'"rev-7"'});
    throw new Error(`Unexpected request: ${url}`);
  }});
  await settle();
  const row=app.elements.documents.children[0];
  const opening=app.elements.documents.children[0].children[1].listeners.click[0]();
  assert.equal(app.elements['delete-dialog'].open,true);
  assert.equal(app.elements['delete-confirm'].disabled,true);
  await opening;
  assert.equal(app.elements['delete-document-name'].textContent,'Latest title');
  assert.equal(app.elements['delete-confirm'].textContent,'Delete entire document');
  assert.equal(app.elements['delete-confirm'].disabled,false);
  await fire(app.elements['delete-confirm'],'click');
  assert.equal(app.elements['delete-dialog'].open,false);
  assert.equal(app.elements.documents.children.length,0);
  assert.equal(row.children[0].href,'/editor/doc-1');
  const deletion=calls.find(call=>call.options.method==='DELETE');
  assert.equal(deletion.options.headers['If-Match'],'"rev-7"');
  assert.deepEqual(calls.map(call=>call.url),['/api/documents','/api/documents/doc-1','/api/documents/doc-1','/api/documents']);
});

test('delete dialog cannot be cancelled while the delete request is in flight', async () => {
  let finishDelete, deleted=false;
  const app=library({documents:[{id:'doc-3',title:'In flight',updatedAt:'2025-01-01T00:00:00Z'}],fetch:async(url,options={})=>{
    if (url==='/api/documents') return response({body:deleted?[]:[{id:'doc-3',title:'In flight',updatedAt:'2025-01-01T00:00:00Z'}]});
    if (url==='/api/documents/doc-3' && options.method==='DELETE') return new Promise(resolve=>{ finishDelete=result=>{deleted=true;resolve(result);}; });
    if (url==='/api/documents/doc-3') return response({body:{id:'doc-3',title:'In flight'}});
    throw new Error(`Unexpected request: ${url}`);
  }});
  await settle();
  const open=app.elements.documents.children[0].children[1].listeners.click[0]();
  await open;
  const pendingDelete=fire(app.elements['delete-confirm'],'click');
  assert.equal(app.elements['delete-cancel'].disabled,true);
  let prevented=false;
  app.elements['delete-dialog'].listeners.cancel[0]({preventDefault(){prevented=true;}});
  assert.equal(prevented,true);
  assert.equal(app.elements['delete-dialog'].open,true);
  finishDelete(response({status:204,body:null}));
  await pendingDelete;
  assert.equal(app.elements['delete-dialog'].open,false);
});

test('conflict and not-found deletion failures stay visible and accessible', async () => {
  let deletionStatus=409;
  const app=library({documents:[{id:'doc-2',title:'Keep me',updatedAt:'2025-01-01T00:00:00Z'}],fetch:async(url,options={})=>{
    if (url==='/api/documents') return response({body:[{id:'doc-2',title:'Keep me',updatedAt:'2025-01-01T00:00:00Z'}]});
    if (url==='/api/documents/doc-2' && options.method==='DELETE') return response({status:deletionStatus,body:null});
    if (url==='/api/documents/doc-2') return response({body:{id:'doc-2',title:'Keep me'}});
    throw new Error(`Unexpected request: ${url}`);
  }});
  await settle();
  const open = () => app.elements.documents.children[0].children[1].listeners.click[0]();
  await open();
  await fire(app.elements['delete-confirm'],'click');
  assert.equal(app.elements.documents.children.length,1);
  assert.equal(app.elements['delete-dialog-status'].getAttribute('role'),'alert');
  assert.match(app.elements['delete-dialog-status'].textContent,/document changed/i);
  assert.equal(app.elements['delete-confirm'].disabled,true);
  app.elements['delete-dialog'].close();
  deletionStatus=404;
  await open();
  await fire(app.elements['delete-confirm'],'click');
  assert.equal(app.elements.documents.children.length,1);
  assert.equal(app.elements['delete-dialog-status'].getAttribute('role'),'alert');
  assert.match(app.elements['delete-dialog-status'].textContent,/could not be found/i);
});

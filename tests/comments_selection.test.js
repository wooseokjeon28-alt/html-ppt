const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

class Element {
  constructor(tag='div', id='', text='') { this.tagName=tag.toUpperCase(); this.dataset=id?{editorId:id}:{}; this.children=[]; this.listeners={}; this.attributes={}; this.parentElement=null; this.text=text; this.offsetWidth=200; this.offsetHeight=200; this.style={}; this.classList={toggle(){}}; }
  get textContent() { return this.text + this.children.map(child=>child.textContent).join(''); }
  set textContent(value) { this.text=String(value); this.children=[]; }
  append(...children) { for (const child of children) { child.parentElement=this; this.children.push(child); } }
  replaceChildren(...children) { this.children=[]; this.append(...children); }
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  setAttribute(name,value) { this.attributes[name]=value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  matches(selector) { return selector==='[data-editor-id]' ? !!this.dataset.editorId : selector==='img[data-image-style-id]' ? this.tagName==='IMG' && !!this.dataset.imageStyleId : false; }
  closest(selector) {
    for (let node=this; node; node=node.parentElement) {
      if (selector.split(',').some(part => {
        part=part.trim();
        return part==='.slide' ? node.className==='slide' : part==='[data-editor-id]' ? !!node.dataset.editorId : part==='.image-style-frame' ? node.className==='image-style-frame' : part==='[data-comment-ui]' ? !!node.dataset.commentUi : /^(input|textarea|select|button)$/.test(part) ? node.tagName===part.toUpperCase() : part==='[contenteditable]:not([contenteditable="false"])' ? !!node.getAttribute('contenteditable') && node.getAttribute('contenteditable')!=='false' : false;
      })) return node;
    }
    return null;
  }
  contains(other) { for (let node=other; node; node=node.parentElement) if (node===this) return true; return false; }
  getBoundingClientRect() { return this.rect || {left:0,top:0,right:200,bottom:200,width:200,height:200}; }
  setPointerCapture() {}
  remove() { if (this.parentElement) this.parentElement.children=this.parentElement.children.filter(child=>child!==this); }
}

function setup({ secondPage=false }={}) {
  const listeners={}, windowListeners={}, messages=[];
  const slide=new Element(); slide.className='slide'; slide.dataset.editorId='page';
  const page=new Element(); page.className='page'; page.dataset.editorId='page'; page.append(slide);
  let slide2=null, page2=null;
  if (secondPage) {
    slide2=new Element(); slide2.className='slide'; slide2.dataset.editorId='page-2';
    page2=new Element(); page2.className='page'; page2.dataset.editorId='page-2'; page2.append(slide2);
  }
  const slides=slide2?[slide,slide2]:[slide], pages=page2?[page,page2]:[page];
  const wireSlide=(targetSlide,targetPage)=>{
    targetPage.querySelector=selector=>selector==='.slide'?targetSlide:null;
    targetSlide.closest=selector=>selector==='.page'?targetPage:selector==='.slide'?targetSlide:null;
    targetSlide.querySelectorAll=selector=>selector==='[data-editor-id]'?[...slideNodes(targetSlide)].filter(node=>node.dataset.editorId):[];
    targetSlide.querySelector=selector=>{const id=selector.match(/data-editor-id="([^"]+)"/)?.[1];return targetSlide.querySelectorAll('[data-editor-id]').find(node=>node.dataset.editorId===id)||null;};
    targetSlide.getBoundingClientRect=()=>({left:0,top:0,right:200,bottom:200,width:200,height:200});
  };
  wireSlide(slide,page); if (slide2) wireSlide(slide2,page2);
  const button=new Element('button');
  const head=new Element('head'), body=new Element('body'), root=new Element('html');
  const rootClasses=new Set();
  root.classList={toggle(name,force){force?rootClasses.add(name):rootClasses.delete(name);},contains(name){return rootClasses.has(name);}};
  let bodyFocuses=0;
  body.focus=()=>{bodyFocuses++;};
  const document={head,body,documentElement:root,querySelector(selector){if(selector==='#comment-mode')return button;let match=selector.match(/img\[data-image-style-id="([^"]+)"\]/);if(match)return slides.flatMap(slide=>[...slideNodes(slide)]).find(node=>node.tagName==='IMG'&&node.dataset.imageStyleId===match[1])||null;match=selector.match(/\.image-style-frame\[data-image-style-id="([^"]+)"\]/);if(match)return slides.flatMap(slide=>[...slideNodes(slide)]).find(node=>node.className==='image-style-frame'&&node.dataset.imageStyleId===match[1])||null;const id=selector.match(/data-editor-id="([^"]+)"/)?.[1];return id?slides.flatMap(slide=>[...slideNodes(slide)]).find(node=>node.dataset.editorId===id)||null:null;},querySelectorAll(selector){if(selector==='.slide')return slides;if(selector==='.page')return pages;return selector==='.nai-comment-pin,.nai-comment-region'?slides.flatMap(slide=>[...slideNodes(slide)]).filter(node=>['nai-comment-pin','nai-comment-region'].includes(node.className)):[];},createElement(tag){return new Element(tag);},addEventListener(type,listener){(listeners[type] ||= []).push(listener);},dispatch(type,event){for(const listener of listeners[type]||[])listener(event);},dispatchEvent(event){for(const listener of listeners[event.type]||[])listener(event);}};
  let presenting=false;
  const window={parent:{postMessage(message){messages.push(message);}},naiDeckControls:{get isPresenting(){return presenting;}},addEventListener(type,listener){(windowListeners[type] ||= []).push(listener);},dispatch(type,event){for(const listener of windowListeners[type]||[])listener(event);},focus(){}};
  const context=vm.createContext({document,window,location:{origin:'http://example.test'},localStorage:{getItem(){return null;}},Element, CSS:{escape:value=>value},clearTimeout(){},KeyboardEvent:class {constructor(type,options){this.type=type;Object.assign(this,options);}}});
  vm.runInContext(readFileSync('src/editor/comments.js','utf8'),context);
  context.window.naiComments.toggle();
  const pointer=(type,target,x,y)=>document.dispatch(type,{type,target,button:0,pointerId:1,clientX:x,clientY:y,preventDefault(){},stopImmediatePropagation(){}});
  const move=(target,x,y,extra={})=>document.dispatch('pointermove',{type:'pointermove',target,pointerId:1,clientX:x,clientY:y,preventDefault(){},stopImmediatePropagation(){},...extra});
  return {slide,slide2,page2,button,messages,pointer,move,window,document,root,rootClasses,setPresenting(value){presenting=value;},hover:body.children.find(node=>node.className==='nai-comment-hover'),bodyFocuses:()=>bodyFocuses};
}

function* slideNodes(node) { for (const child of node.children) { yield child; yield* slideNodes(child); } }

test('region snippet omits selected descendants but keeps disjoint siblings in DOM order', () => {
  const app=setup();
  const cover=new Element('div','cover','FROM K-CULTURE '), title=new Element('h1','title','2027');
  const year=new Element('span','year',' 2027'), sibling=new Element('p','sibling','FROM K-CULTURE');
  cover.innerText='FROM K-CULTURE\n2027 2027'; sibling.innerText='FROM K-CULTURE';
  cover.append(title,year); title.rect={left:10,top:10,right:80,bottom:30,width:70,height:20}; year.rect={left:90,top:10,right:130,bottom:30,width:40,height:20}; cover.rect={left:10,top:10,right:130,bottom:30,width:120,height:20}; sibling.rect={left:20,top:40,right:100,bottom:60,width:80,height:20};
  app.slide.append(cover,sibling);
  const blank=new Element(); blank.parentElement=app.slide;
  app.pointer('pointerdown',blank,0,0); app.pointer('pointerup',blank,150,80);
  const selection=app.messages[0].selection;
  assert.deepEqual(Array.from(selection.targetIds),['cover','title','year','sibling']);
  assert.equal(selection.snippet,'FROM K-CULTURE 2027 2027 FROM K-CULTURE');
});

test('pointer focus guard leaves plaintext-only editors and their descendants focused', () => {
  const app=setup();
  app.window.naiComments.toggle();
  const outside=new Element();
  app.slide.append(outside);
  app.pointer('pointerdown',outside,1,1);
  assert.equal(app.bodyFocuses(),1);

  const editor=new Element();
  editor.setAttribute('contenteditable','plaintext-only');
  const child=new Element('span');
  editor.append(child);
  app.slide.append(editor);
  app.pointer('pointerdown',editor,2,2);
  app.pointer('pointerdown',child,3,3);
  assert.equal(app.bodyFocuses(),1);
});

test('element-click snippet keeps its existing text and whitespace normalization', () => {
  const app=setup();
  const title=new Element('h1','title','  Heading\n  2027  '); title.rect={left:10,top:10,right:80,bottom:30,width:70,height:20}; app.slide.append(title);
  app.pointer('pointerdown',title,20,20); app.pointer('pointerup',title,20,20);
  const selection=app.messages[0].selection;
  assert.equal(selection.kind,'element');
  assert.deepEqual(Array.from(selection.targetIds),['title']);
  assert.equal(selection.snippet,'Heading 2027');
});

test('comment hover outlines the click target, then clears over blank canvas and on exit', () => {
  const app=setup();
  const title=new Element('h1','title','Heading');
  title.rect={left:10,top:12,right:80,bottom:32,width:70,height:20}; app.slide.append(title);
  app.move(title,20,20);
  assert.equal(app.hover.hidden,false);
  assert.deepEqual([app.hover.style.left,app.hover.style.top,app.hover.style.width,app.hover.style.height],['10px','12px','70px','20px']);
  app.move(app.slide,180,180);
  assert.equal(app.hover.hidden,true);
  const control=new Element('button'); app.slide.append(control);
  app.move(control,5,5); assert.equal(app.hover.hidden,true);
  const editor=new Element(); editor.setAttribute('contenteditable','plaintext-only'); app.slide.append(editor);
  app.move(editor,5,5); assert.equal(app.hover.hidden,true);
  app.move(title,20,20); assert.equal(app.hover.hidden,false);
  app.pointer('pointerout',title,20,20);
  assert.equal(app.hover.hidden,true);
  for (const type of ['scroll','hashchange','nai-layout-change']) {
    app.move(title,20,20); assert.equal(app.hover.hidden,false);
    app.window.dispatch(type,{}); assert.equal(app.hover.hidden,true);
  }
  app.move(title,20,20); assert.equal(app.hover.hidden,false);
  app.document.dispatch('keydown',{key:'PageDown',target:title,preventDefault(){},stopImmediatePropagation(){}});
  assert.equal(app.hover.hidden,true);
});

test('comment hover follows the visible cropped image frame and clears on region drag and Escape', () => {
  const app=setup();
  const image=new Element('img','photo'); image.dataset.imageStyleId='crop'; image.rect={left:20,top:30,right:120,bottom:90,width:100,height:60};
  const frame=new Element(); frame.className='image-style-frame'; frame.dataset.imageStyleId='crop'; frame.rect={left:24,top:34,right:124,bottom:94,width:100,height:60};
  app.slide.append(image,frame);
  app.move(frame,40,50);
  assert.equal(app.hover.style.left,'24px');
  assert.equal(app.hover.style.top,'34px');
  app.pointer('pointerdown',frame,40,50);
  assert.equal(app.hover.hidden,true);
  app.move(frame,90,100);
  assert.equal(app.hover.hidden,true);
  app.pointer('pointercancel',frame,90,100);
  app.move(frame,40,50); assert.equal(app.hover.hidden,false);
  app.document.dispatch('keydown',{key:'Escape',target:new Element(),preventDefault(){},stopImmediatePropagation(){}});
  assert.equal(app.hover.hidden,true);
  assert.equal(app.button.getAttribute('aria-pressed'),'false');
});

test('element pins follow targets while region pins stay at their saved rectangle', () => {
  const app=setup();
  const target=new Element('h1','target','Heading');
  target.rect={left:10,top:20,right:80,bottom:40,width:70,height:20}; app.slide.append(target);
  const notes={
    element:{id:'element',kind:'element',pageId:'page',targetIds:['target'],rect:{x:5,y:6,width:20,height:10},body:'Element note'},
    region:{id:'region',kind:'region',pageId:'page',targetIds:['target'],rect:{x:42,y:51,width:90,height:30},body:'Region note'},
  };
  app.window.dispatch('nai-comments-render',{detail:notes});
  const pin= id => app.slide.children.find(node=>node.className==='nai-comment-pin'&&node.getAttribute('aria-label').endsWith(`${id==='element'?'Element':'Region'} note`));
  assert.equal(pin('element').style.left,'10px');
  assert.equal(pin('element').style.top,'20px');
  assert.equal(pin('region').style.left,'42px');
  assert.equal(pin('region').style.top,'51px');
  target.rect={left:70,top:80,right:140,bottom:100,width:70,height:20};
  app.window.dispatch('nai-layout-change',{});
  assert.equal(pin('element').style.left,'70px');
  assert.equal(pin('element').style.top,'80px');
  assert.equal(pin('region').style.left,'42px');
  assert.equal(pin('region').style.top,'51px');
});

test('hidden-page element pins use saved positions on reload and follow targets after page activation', () => {
  const app=setup({secondPage:true});
  const first=new Element('h2','first','First'), second=new Element('h2','second','Second');
  first.rect={left:0,top:0,right:0,bottom:0,width:0,height:0};
  second.rect={left:0,top:0,right:0,bottom:0,width:0,height:0};
  app.slide2.append(first,second);
  const notes={
    first:{kind:'element',pageId:'page-2',targetIds:['first'],rect:{x:17,y:29,width:40,height:20},body:'First note'},
    second:{kind:'element',pageId:'page-2',targetIds:['second'],rect:{x:83,y:97,width:40,height:20},body:'Second note'},
  };
  app.window.dispatch('nai-comments-render',{detail:notes});
  const pins=()=>app.slide2.children.filter(node=>node.className==='nai-comment-pin');
  assert.deepEqual(pins().map(pin=>[pin.style.left,pin.style.top]),[['17px','29px'],['83px','97px']]);

  first.rect={left:31,top:42,right:71,bottom:62,width:40,height:20};
  second.rect={left:112,top:126,right:152,bottom:146,width:40,height:20};
  app.window.dispatch('nai-page-change',{});
  assert.deepEqual(pins().map(pin=>[pin.style.left,pin.style.top]),[['31px','42px'],['112px','126px']]);
});

test('pin numbers use creation order including resolved notes and remain UUID-addressable', () => {
  const app=setup();
  const note=(id,createdAt,resolved=false)=>({id,createdAt,resolved,kind:'region',pageId:'page',rect:{x:10,y:10,width:20,height:20},body:`Body ${id}`});
  app.window.dispatch('nai-comments-render',{detail:{
    'z-id':note('z-id','2026-01-02T00:00:00Z'),
    'a-id':note('a-id','2026-01-02T00:00:00Z',true),
    'first-id':note('first-id','2026-01-01T00:00:00Z'),
  }});
  const pins=app.slide.children.filter(node=>node.className==='nai-comment-pin');
  assert.deepEqual(pins.map(pin=>pin.textContent),['1','3']);
  assert.match(pins[0].getAttribute('aria-label'),/#1/);
  pins[1].listeners.click[0]({preventDefault(){},stopImmediatePropagation(){}});
  assert.equal(app.messages.at(-1).id,'z-id');
  const preview=app.document.body.children.find(node=>node.dataset.commentPreview!==undefined);
  pins[1].listeners.mouseenter[0]();
  assert.equal(preview.children[0].textContent,'코멘트 #3');
  assert.equal(preview.children[1].textContent,'Body z-id');
});

test('resolved note pins disappear and Korean physical C shortcut accepts only KeyC', () => {
  const app=setup();
  const note={id:'closed',kind:'region',pageId:'page',rect:{x:10,y:10,width:20,height:20},body:'Done',resolved:true};
  app.window.dispatch('nai-comments-render',{detail:{closed:note}});
  assert.equal(app.slide.children.some(node=>node.className==='nai-comment-pin'),false);
  const send=(code,key,repeat=false)=>app.document.dispatch('keydown',{code,key,repeat,altKey:false,ctrlKey:false,metaKey:false,preventDefault(){this.prevented=true;},stopImmediatePropagation(){}});
  send('KeyA','Process');assert.equal(app.button.getAttribute('aria-pressed'),'true');
  send('KeyC','Process');assert.equal(app.button.getAttribute('aria-pressed'),'false');
  send('KeyC','ㅊ',true);assert.equal(app.button.getAttribute('aria-pressed'),'false');
  send('KeyA','a');assert.equal(app.button.getAttribute('aria-pressed'),'false');
  send('KeyC','ㅊ');assert.equal(app.button.getAttribute('aria-pressed'),'true');
});

test('preview leaves comment mode untouched and resumes the C shortcut after exit', () => {
  const app=setup();
  const key=(code,key)=>{const event={code,key,repeat:false,altKey:false,ctrlKey:false,metaKey:false,prevented:false,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};app.document.dispatch('keydown',event);return event;};
  const escape={key:'Escape',preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};
  app.document.dispatch('keydown',escape);
  assert.equal(app.button.getAttribute('aria-pressed'),'false');
  assert.equal(app.root.classList.contains('nai-comment-cursor'),false);

  app.setPresenting(true);
  const previewC=key('KeyC','c');
  assert.equal(app.button.getAttribute('aria-pressed'),'false');
  assert.equal(app.root.classList.contains('nai-comment-cursor'),false);
  assert.equal(previewC.prevented,false);
  app.button.listeners.click[0]({});
  assert.equal(app.button.getAttribute('aria-pressed'),'false');

  app.setPresenting(false);
  const editC=key('KeyC','c');
  assert.equal(editC.prevented,true);
  assert.equal(app.button.getAttribute('aria-pressed'),'true');
  assert.equal(app.root.classList.contains('nai-comment-cursor'),true);
});

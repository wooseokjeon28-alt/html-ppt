const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

function functionSource(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists`);
  let depth = 0, end = -1;
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) { end = i; break; }
  }
  return `${source.slice(start, end + 1)};${name}`;
}

const source = readFileSync('src/editor/layout-style-editor.js', 'utf8');
const imageSource = readFileSync('src/editor/image-style-editor.js', 'utf8');
const deltasSource = functionSource(source, 'alignmentDeltas');
const rangeSource = functionSource(source, 'movementRange');

function item(id, left, top, width, height, style = {}) {
  return { entry:{id,node:{isConnected:true},slide:null},index:Number(id),style,before:null,bounds:{left,right:left+width,top,bottom:top+height,width,height} };
}

function plannerContext(items, { blocked = false, slideWidth = 1000, invalid = false } = {}) {
  const slide={offsetWidth:slideWidth,getBoundingClientRect:()=>({left:0,top:0,width:slideWidth})};
  const entries=items.map(value=>{value.entry.slide=slide;value.entry.node.matches=()=>false;value.entry.node.getBoundingClientRect=()=>value.bounds;return value.entry;});
  const selected=entries;
  const context={selected,alignmentBlocked:()=>blocked,visualNode:entry=>entry.node,getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'}),visualRect:entry=>invalid&&entry===entries[0]?{left:0,right:0,top:0,bottom:0,width:0,height:0}:items.find(value=>value.entry===entry).bounds,styleOf:entry=>items.find(value=>value.entry===entry).style,snapshotEntry:()=>null,isLine:()=>false,Error,Map,Math,Number,Array};
  context.alignmentDeltas=vm.runInNewContext(deltasSource,{Map,Math,Array,Number,Error});
  function movementRange(starts,axis){return vm.runInNewContext(rangeSource,{isLine:()=>false,Math})(starts,axis);}
  context.movementRange=movementRange;
  return {context,entries};
}

test('align planner targets visible selection bounds on both axes', () => {
  const items=[item('0',20,10,30,20),item('1',100,80,50,40),item('2',220,30,40,60)];
  const plan=vm.runInNewContext(deltasSource,{Map,Math,Array,Number,Error});
  const left=plan(items,'left');
  assert.deepEqual({...left.get(items[0].entry)},{dx:0,dy:0});
  assert.deepEqual({...left.get(items[2].entry)},{dx:-200,dy:0});
  const middle=plan(items,'middle');
  assert.deepEqual({...middle.get(items[1].entry)},{dx:0,dy:-35});
  const right=plan(items,'right');
  assert.deepEqual({...right.get(items[0].entry)},{dx:210,dy:0});
});

test('distribution spaces visible edges equally and keeps the two extreme objects fixed', () => {
  const items=[item('0',10,15,20,12),item('1',80,70,40,15),item('2',190,110,30,10),item('3',250,160,10,8)];
  const plan=vm.runInNewContext(deltasSource,{Map,Math,Array,Number,Error});
  const horizontal=plan(items,'distribute-horizontal');
  assert.deepEqual({...horizontal.get(items[0].entry)},{dx:0,dy:0});
  assert.deepEqual({...horizontal.get(items[3].entry)},{dx:0,dy:0});
  const xs=items.map((value,index)=>value.bounds.left+horizontal.get(value.entry).dx);
  const gaps=xs.slice(1).map((x,index)=>x-(xs[index]+items[index].bounds.right-items[index].bounds.left));
  assert.ok(gaps.every(gap=>Math.abs(gap-gaps[0])<1e-9));
  const vertical=plan(items,'distribute-vertical');
  assert.deepEqual({...vertical.get(items[0].entry)},{dx:0,dy:0});
  assert.deepEqual({...vertical.get(items[3].entry)},{dx:0,dy:0});
});

test('alignment command preflights busy and invalid visible geometry before mutation', () => {
  const items=[item('0',20,10,30,20),item('1',100,80,50,40)];
  const busy=plannerContext(items,{blocked:true});
  const planner=vm.runInNewContext(functionSource(source,'alignmentPlan')+';alignmentPlan',busy.context);
  assert.equal(planner('left').disabled,true);
  const bad=plannerContext(items,{invalid:true});
  const plan=vm.runInNewContext(functionSource(source,'alignmentPlan')+';alignmentPlan',bad.context);
  assert.throws(()=>plan('left'),/보이는 크기/);
});

test('alignment plan rejects moves beyond object geometry limits before any write', () => {
  const items=[item('0',0,10,30,20,{x:2990}),item('1',250,80,50,40,{x:0})];
  const {context}=plannerContext(items);
  context.alignmentDeltas=vm.runInNewContext(deltasSource,{Map,Math,Array,Number,Error});
  context.movementRange=vm.runInNewContext(rangeSource,{isLine:()=>false,Math});
  const plan=vm.runInNewContext(functionSource(source,'alignmentPlan')+';alignmentPlan',context);
  assert.throws(()=>plan('right'),/허용 범위/);
});

test('alignment command records one atomic history edit, skips no-ops, and blocks failed preflight', () => {
  const calls=[];let historyEdit=null;
  const good={selected:2,disabled:false,changes:[{entry:{id:'a',node:{matches:()=>false}},before:{x:0},style:{x:0},delta:{dx:4,dy:0}}]};
  const context={alignmentPlan:()=>good,window:{naiTextStyleEditor:{finishHistory:()=>calls.push('text-finish')},naiImageEditor:{finishHistory:()=>calls.push('image-finish')},naiLineEditor:{finishHistory:()=>calls.push('line-finish')},naiEditHistory:{breakCoalescing:()=>calls.push('break'),record:edit=>{historyEdit=edit;calls.push(['history',edit]);}}},isLine:()=>false,assignEntryStyle:(entry,style)=>calls.push(['write',entry.id,style.x]),persistEntries:()=>calls.push('persist'),fireLayoutChange:()=>calls.push('layout-change'),refresh:()=>calls.push('refresh'),snapshotEntry:()=>({x:4}),Error};
  const command=vm.runInNewContext(functionSource(source,'alignSelection')+';alignSelection',context);
  assert.equal(command('left'),true);
  assert.equal(calls.filter(call=>Array.isArray(call)&&call[0]==='history').length,1);
  historyEdit.undo();assert.ok(calls.some(call=>Array.isArray(call)&&call[0]==='write'&&call[2]===0));
  historyEdit.redo();assert.ok(calls.some(call=>Array.isArray(call)&&call[0]==='write'&&call[2]===4));
  calls.length=0;context.alignmentPlan=()=>({...good,changes:[]});
  assert.equal(command('left'),false);assert.deepEqual(calls,[]);
  context.alignmentPlan=()=>({...good,disabled:true,reason:'busy'});
  assert.throws(()=>command('left'),/busy/);assert.deepEqual(calls,[]);
});

test('image layout hooks preserve absent state and untouched image and batch persist once', () => {
  const image={id:'rotated',isConnected:true}, simpleImage={id:'simple',isConnected:true};
  const item={id:'rotated',img:image}, simpleItem={id:'simple',img:simpleImage};
  const original={width:150,height:92,x:3,y:4,rotation:31,zoom:125,cropX:43,cropY:57,fit:'cover',radius:'8px',stackOrder:7};
  const saved={rotated:{...original}};let paints=0,persists=0;
  const context={images:[item,simpleItem],saved,limits:{x:[-3000,3000],y:[-3000,3000]},Number,Error,
    snapshot:item=>saved[item.id]===undefined?null:{...saved[item.id]},
    getStyle:item=>({...original,...saved[item.id]}),clean:value=>({...value}),paint:()=>paints++,persist:()=>persists++};
  const api={};
  for(const name of ['snapshotForLayout','planMoveForLayout','moveForLayout','restoreForLayout','persistForLayoutBatch']){
    api[name]=vm.runInNewContext(functionSource(imageSource,name),context);
    context[name]=api[name];
  }
  const before=api.snapshotForLayout(image);
  const plan=api.planMoveForLayout(image,12,-9);
  assert.deepEqual({...plan.before},before);
  assert.deepEqual({...plan.after},{...original,x:15,y:-5});
  assert.deepEqual(saved.simple,undefined);
  api.moveForLayout(image,12,-9);
  assert.equal(saved.rotated.rotation,31);assert.equal(saved.rotated.cropX,43);assert.equal(saved.rotated.cropY,57);assert.equal(saved.rotated.radius,'8px');assert.equal(saved.rotated.stackOrder,7);
  api.restoreForLayout(image,before);
  assert.deepEqual({...saved.rotated},original);
  api.restoreForLayout(simpleImage,undefined);
  assert.equal(Object.hasOwn(saved,'simple'),false);
  api.persistForLayoutBatch([image,simpleImage]);
  assert.equal(persists,1);assert.equal(paints,3);
});

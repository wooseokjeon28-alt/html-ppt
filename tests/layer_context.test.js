const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const toolsSource = fs.readFileSync(require.resolve('../src/editor/element-tools.js'), 'utf8');
const cssSource = fs.readFileSync(require.resolve('../src/editor/editor.css'), 'utf8');
const positionHelper = toolsSource.match(/  function contextMenuPoint\(x,y,menuRect,viewport,pad=8\)\{[\s\S]*?\n  \}/)?.[0];
assert.ok(positionHelper, 'context menu viewport positioning helper is present');
const positionContext = {};
vm.runInNewContext(`${positionHelper}; globalThis.contextMenuPoint = contextMenuPoint`, positionContext);

test('context menu stays inside the viewport at pointer and selection edges', () => {
  const position = positionContext.contextMenuPoint;
  const plain = value => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(position(10, 12, {width:180,height:240}, {width:800,height:600})), {left:10,top:12});
  assert.deepEqual(plain(position(790, 590, {width:180,height:240}, {width:800,height:600})), {left:612,top:352});
  assert.deepEqual(plain(position(0, 0, {width:900,height:700}, {width:800,height:600})), {left:8,top:8});
});

test('layer actions live in the object context menu and leave the toolbar clear', () => {
  assert.match(toolsSource, /id='nai-element-context-menu'[\s\S]*?data-order-action="front"[\s\S]*?data-align-action="distribute-vertical"/);
  assert.match(toolsSource, /slideform\.language[\s\S]*?navigator\.language/);
  assert.match(toolsSource, /menu:'Object actions',order:'Layer order',align:'Align and distribute'/);
  assert.match(toolsSource, /className='nai-order-tool nai-element-context-menu';contextMenu\.dataset\.toolModeUi=''/);
  assert.doesNotMatch(toolsSource, /nai-order-toggle|nai-align-toggle|toolbar-actions'\)\?\.append\(orderWrap|toolbar-actions'\)\?\.append\(alignWrap/);
  assert.match(toolsSource, /orderSelection\?\.\(order\.dataset\.orderAction\)/);
  assert.match(toolsSource, /alignSelection\?\.\(align\.dataset\.alignAction\)/);
  assert.match(cssSource, /#nai-element-context-menu\{position:fixed/);
  assert.doesNotMatch(cssSource, /#nai-order-menu|#nai-align-menu|#nai-order-toggle/);
});

test('right click and Shift+F10 open actions for selected objects while text editing keeps native context menu', () => {
  assert.match(toolsSource, /document\.addEventListener\('contextmenu',event=>\{[\s\S]*?editableTarget\(event\.target\)[\s\S]*?entryForTarget\?\.\(event\.target,event\)[\s\S]*?event\.preventDefault\(\)/);
  assert.match(toolsSource, /event\.key==='ContextMenu'\|\|event\.key==='F10'&&event\.shiftKey/);
  assert.match(toolsSource, /event\.key==='Escape'[\s\S]*?closeContextMenu\(true\)/);
  assert.match(toolsSource, /orderAvailability\?\.\(\)[\s\S]*?alignmentAvailability\?\.\(\)/);
});

test('context menu stays detached from export DOM until opened, then remains reusable', () => {
  const menuBuildEnd=toolsSource.indexOf('  function refreshContextMenu'),openStart=toolsSource.indexOf('  function openContextMenuAt');
  assert.ok(menuBuildEnd>=0&&openStart>menuBuildEnd);
  assert.doesNotMatch(toolsSource.slice(0,openStart), /document\.body\?\.append\?\.\(contextMenu\)/);
  assert.match(toolsSource, /function openContextMenuAt\([\s\S]*?if\(!refreshContextMenu\(\)\)return false;[\s\S]*?if\(!contextMenuMounted\)\{document\.body\?\.append\?\.\(contextMenu\);contextMenuMounted=true;\}/);
  assert.match(toolsSource, /contextMenuMounted=false/);
});

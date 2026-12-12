const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync('src/editor/line-style-editor.js', 'utf8');
const layoutSource = readFileSync('src/editor/layout-style-editor.js', 'utf8');

function loadShiftSelectLine(context) {
  const start = source.indexOf('function shiftSelectLine(');
  assert.notEqual(start, -1, 'shiftSelectLine exists');
  let depth = 0, end = -1, opened = false;
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') { depth++; opened = true; }
    if (source[i] === '}' && --depth === 0 && opened) { end = i; break; }
  }
  assert.notEqual(end, -1, 'shiftSelectLine has a complete body');
  vm.runInContext(`${source.slice(start, end + 1)};`, context);
  return context.shiftSelectLine;
}

function loadFunctionFrom(fileSource, name, dependencies = {}) {
  const start = fileSource.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists`);
  let depth = 0, end = -1, opened = false;
  for (let i = fileSource.indexOf('{', start); i < fileSource.length; i++) {
    if (fileSource[i] === '{') { depth++; opened = true; }
    if (fileSource[i] === '}' && --depth === 0 && opened) { end = i; break; }
  }
  assert.notEqual(end, -1, `${name} has a complete body`);
  const context = vm.createContext(dependencies);
  vm.runInContext(`${fileSource.slice(start, end + 1)};`, context);
  return context[name];
}

function boxFixture({ width = 210, height = 110, pageWidth = 1123, pageHeight = 794, position = 'absolute', display = 'block', visibility = 'visible', opacity = '1', backgroundColor = 'rgb(121, 187, 255)', text = '', children = 0, direct = true } = {}) {
  const slide = { matches: selector => selector === '.slide', getBoundingClientRect: () => ({ width:pageWidth, height:pageHeight }) };
  const node = {
    parentElement: direct ? slide : { matches: () => false },
    children: Array(children).fill({}), textContent:text,
    matches: selector => selector === 'div[data-editor-id]',
    getBoundingClientRect: () => ({ width, height }),
  };
  const getComputedStyle = () => ({ position, display, visibility, opacity, backgroundColor });
  return { node, slide, getComputedStyle };
}

function selectionContext(initial = [], active = null) {
  const selected = [...initial], calls = [];
  const panel = { hidden: false };
  const context = vm.createContext({ active, panel, calls, window: { naiLayoutEditor: {
    addLineSelection(line) {
      calls.push(['add', line]);
      if (!selected.includes(line)) selected.push(line);
    },
    toggleLineSelection(line) {
      calls.push(['toggle', line]);
      const index = selected.indexOf(line);
      if (index < 0) selected.push(line); else selected.splice(index, 1);
    },
  } }, close() { context.active = null; panel.hidden = true; calls.push(['close']); } });
  return { context, selected, calls, panel };
}

test('shift-click transfers a different active line before toggling the clicked line', () => {
  const lineA = {}, lineB = {};
  const { context, selected, calls, panel } = selectionContext([], lineA);

  loadShiftSelectLine(context)(lineB);

  assert.deepEqual(selected, [lineA, lineB]);
  assert.deepEqual(calls, [['add', lineA], ['close'], ['toggle', lineB]]);
  assert.equal(context.active, null);
  assert.equal(panel.hidden, true);
});

test('shift-clicking the active sole line clears it immediately', () => {
  const line = {};
  const activeSelection = selectionContext([], line);
  loadShiftSelectLine(activeSelection.context)(line);
  assert.deepEqual(activeSelection.selected, []);
  assert.deepEqual(activeSelection.calls, [['add', line], ['close'], ['toggle', line]]);
  assert.equal(activeSelection.context.active, null);
  assert.equal(activeSelection.panel.hidden, true);

  const selected = selectionContext([line], line);
  loadShiftSelectLine(selected.context)(line);
  assert.deepEqual(selected.selected, []);
  assert.equal(selected.context.active, null);
});

test('line toggle keeps a text or shape selection in the same layout selection', () => {
  const shape = {}, text = {}, line = {};
  const { context, selected, calls } = selectionContext([shape, text]);

  loadShiftSelectLine(context)(line);

  assert.deepEqual(selected, [shape, text, line]);
  assert.deepEqual(calls, [['toggle', line]]);
});

test('standalone filled editor boxes qualify only when visible, empty, positioned, and smaller than a page', () => {
  const { node, slide, getComputedStyle } = boxFixture();
  const classify = styleReader => loadFunctionFrom(source, 'isStandaloneEditorCssBox', { getComputedStyle:styleReader, visibleColor:value => value !== 'transparent' });
  const isStandaloneEditorCssBox = classify(getComputedStyle);
  assert.equal(isStandaloneEditorCssBox(node, slide), true);

  for (const options of [
    { width:1123, height:794 },
    { position:'static' },
    { display:'none' },
    { visibility:'hidden' },
    { opacity:'0' },
    { backgroundColor:'transparent' },
    { text:'content' },
    { children:1 },
    { direct:false },
  ]) {
    const fixture = boxFixture(options);
    assert.equal(classify(fixture.getComputedStyle)(fixture.node, fixture.slide), false, JSON.stringify(options));
  }
});

test('layout registration reuses standalone box classification and line registration skips synthetic border hits', () => {
  const { node, slide, getComputedStyle } = boxFixture();
  const isStandaloneEditorCssBox = loadFunctionFrom(source, 'isStandaloneEditorCssBox', { getComputedStyle, visibleColor:value => value !== 'transparent' });
  const isAddedCssBox = loadFunctionFrom(layoutSource, 'isAddedCssBox', {
    window:{ naiLineEditor:{ isStandaloneEditorCssBox } },
    getComputedStyle,
  });

  assert.equal(isAddedCssBox(node, slide), true);
  const hasSavedBorderStyle = loadFunctionFrom(source, 'hasSavedBorderStyle', {
    clean:value => value,
    pathOf:() => 'unused',
    scopeOf:() => 'unused',
    saved:{ 'box-1|left':{ color:'#334455' } },
  });
  node.dataset = { editorId:'box-1' };
  assert.equal(hasSavedBorderStyle(node, slide, 'left'), true);
  assert.equal(hasSavedBorderStyle(node, slide, 'top'), false);
  assert.equal([...source.matchAll(/const standaloneBox = isStandaloneEditorCssBox\(node, slide\);/g)].length, 2, 'initial and lifecycle scans both filter side entries');
  assert.equal([...source.matchAll(/standaloneBox && !hasSavedBorderStyle\(node, slide, side\)/g)].length, 2, 'saved border sides remain registered in both scans');
});

test('captured line style serializes opacity and z-index as strings', () => {
  const root = {};
  const sourceStyle = { strokeDashoffset:'0px', strokeLinecap:'butt', strokeWidth:'3', opacity:'0.7', stroke:'rgb(51, 68, 85)', strokeDasharray:'none' };
  const entry = {
    id:'line-1', baseColor:'#334455', baseWidth:3,
    slide:{ offsetWidth:1123, offsetHeight:794 },
    source:{ closest:selector => selector === 'svg' ? root : null },
  };
  const capture = loadFunctionFrom(source, 'capture', {
    clean:value => value,
    currentLine:() => ({ x1:10, y1:20, x2:80, y2:60 }),
    saved:{ 'line-1':{ opacity:.4 } },
    getComputedStyle:node => node === entry.source ? sourceStyle : { zIndex:7 },
    visibleColor:value => value !== 'transparent',
  });

  const tree = capture(entry);
  assert.equal(tree.style.opacity, '0.4');
  assert.equal(tree.style.zIndex, '7');
  assert.ok(Object.values(tree.style).every(value => typeof value === 'string'));
});

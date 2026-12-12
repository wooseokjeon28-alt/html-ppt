const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { validTextBoxState, textBoxProperties, textBoxDimensionsForMode, nextTextBoxMode } = require('../src/editor/text-style-editor.js');

const layoutSource = fs.readFileSync(require.resolve('../src/editor/layout-style-state.js'), 'utf8');
const layoutEditorSource = fs.readFileSync(require.resolve('../src/editor/layout-style-editor.js'), 'utf8');
const textStyleEditorSource = fs.readFileSync(require.resolve('../src/editor/text-style-editor.js'), 'utf8');
const compactTextEdgeHelper = layoutEditorSource.match(/  function compactTextResizeEdgeOffset\(height\) \{[\s\S]*?\n  \}/)?.[0];
assert.ok(compactTextEdgeHelper, 'compact text edge positioning helper is present');
const compactTextEdgeContext = {};
vm.runInNewContext(`${compactTextEdgeHelper}; globalThis.compactTextResizeEdgeOffset = compactTextResizeEdgeOffset`, compactTextEdgeContext);
const textAnchorHelper = layoutEditorSource.match(/  function textAlignmentAnchorCorrection\(beforeRect, afterRect, alignment, scale\) \{[\s\S]*?\n  \}/)?.[0];
assert.ok(textAnchorHelper, 'text alignment anchor correction helper is present');
const textAnchorContext = {};
vm.runInNewContext(`${textAnchorHelper}; globalThis.textAlignmentAnchorCorrection = textAlignmentAnchorCorrection`, textAnchorContext);
const layoutWindow = {};
vm.runInNewContext(layoutSource, { window:layoutWindow, console, getComputedStyle:node=>({ width:node.style.width||'200px', height:node.style.height||'100px' }) });
const layoutState = layoutWindow.naiLayoutStyleState;
const floatingWindow = { addEventListener(){} };
vm.runInNewContext(fs.readFileSync(require.resolve('../src/editor/floating-panels.js'), 'utf8'), {
  window:floatingWindow,
  document:{ querySelector:()=>null, body:{ classList:{ contains:()=>false } } },
  getComputedStyle:()=>({ display:'none' }),
  innerWidth:1024,
  innerHeight:650
});
const floatingState = floatingWindow.naiFloatingPanels;

test('text box modes produce their persisted layout behavior', () => {
  const autoWidth = { textBoxMode: 'autoWidth', textBoxWidth: 220, textBoxHeight: 52 };
  const autoHeight = { textBoxMode: 'autoHeight', textBoxWidth: 220, textBoxHeight: 52 };
  const fixed = { textBoxMode: 'fixed', textBoxWidth: 220, textBoxHeight: 52 };

  assert.equal(validTextBoxState(autoWidth), true);
  assert.deepEqual(textBoxProperties(autoWidth), {
    width: 'max-content', height: 'auto', minWidth: '0', maxWidth: 'none', minHeight: '0', maxHeight: 'none',
    whiteSpace: 'pre', overflow: 'visible', boxSizing: 'border-box'
  });
  assert.equal(textBoxProperties(autoHeight).width, '220px');
  assert.equal(textBoxProperties(autoHeight).height, 'auto');
  assert.equal(textBoxProperties(autoHeight).whiteSpace, 'pre-wrap');
  assert.equal(textBoxProperties(fixed).width, '220px');
  assert.equal(textBoxProperties(fixed).height, '52px');
  assert.equal(textBoxProperties(fixed).overflow, 'hidden');
});

test('horizontal resize changes auto width to auto height but preserves fixed mode', () => {
  assert.equal(nextTextBoxMode('autoWidth', true), 'autoHeight');
  assert.equal(nextTextBoxMode('autoHeight', true), 'autoHeight');
  assert.equal(nextTextBoxMode('fixed', true), 'fixed');
  assert.equal(nextTextBoxMode('autoHeight', false), 'fixed');
});

test('malformed saved text box values are ignored without rewriting storage', () => {
  const saved = { title: { fontSize: 28, textBoxMode: 'stretch', textBoxWidth: 220, textBoxHeight: 52 } };
  const before = JSON.stringify(saved);
  assert.equal(validTextBoxState(saved.title), false);
  assert.equal(textBoxProperties(saved.title), null);
  assert.equal(JSON.stringify(saved), before);
  assert.equal(validTextBoxState({ textBoxMode: 'fixed', textBoxWidth: Infinity, textBoxHeight: 52 }), false);
});

test('box settings serialize inside the existing text style map', () => {
  const map = { 'source-7': { fontSize: 24, textBoxMode: 'fixed', textBoxWidth: 320, textBoxHeight: 88 } };
  const restored = JSON.parse(JSON.stringify(map));
  assert.deepEqual(restored, map);
  assert.equal(restored['source-7'].fontSize, 24);
  assert.equal(validTextBoxState(restored['source-7']), true);
});

test('mode-only switches preserve compatible dimensions and round intrinsic measurements up', () => {
  const scale=1.8, rendered={width:176.12592,height:118.79898};
  const first=textBoxDimensionsForMode(null,rendered,scale,'autoHeight');
  assert.ok(first.width*scale>=rendered.width);
  assert.ok(first.width*scale-rendered.width<=scale/64+1e-6);
  assert.ok(first.height*scale>=rendered.height);
  assert.ok(first.height*scale-rendered.height<=scale/64+1e-6);

  let current={textBoxMode:'autoHeight',textBoxWidth:first.width,textBoxHeight:first.height};
  for(let cycle=0;cycle<12;cycle++){
    const fixed=textBoxDimensionsForMode(current,{width:176.11828,height:118.79898},scale,'fixed');
    assert.equal(fixed.width,current.textBoxWidth);
    assert.ok(fixed.height*scale>=118.79898);
    assert.ok(fixed.height*scale-118.79898<=scale/64+1e-6);
    current={textBoxMode:'fixed',textBoxWidth:fixed.width,textBoxHeight:fixed.height};
    const autoHeight=textBoxDimensionsForMode(current,{width:176.11066,height:118.79898},scale,'autoHeight');
    assert.equal(autoHeight.width,current.textBoxWidth);
    current={textBoxMode:'autoHeight',textBoxWidth:autoHeight.width,textBoxHeight:autoHeight.height};
  }
  assert.equal(current.textBoxWidth,first.width);
  assert.equal(current.textBoxHeight,first.height);
  assert.equal(textBoxDimensionsForMode(current,{width:176.11066,height:118.79898},scale,'autoHeight').width,first.width);

  const saved=JSON.parse(JSON.stringify({text:{...current,fontSize:24,fontFamily:'Arial'}}));
  assert.equal(validTextBoxState(saved.text),true);
  assert.equal(saved.text.textBoxWidth,first.width);
  assert.equal(saved.text.textBoxHeight,first.height);
  assert.equal(saved.text.fontSize,24);
  assert.equal(saved.text.fontFamily,'Arial');
});

test('text resize anchor offsets use a stable reference across pointer move counts and zoom', () => {
  for (const scale of [1, 1.8]) {
    for (const edge of ['w', 'nw']) {
      const start = { left:604.602, top:335.353, width:176.126, height:88.319 };
      const style = { x:12, y:-8 };
      const baseline = { left:start.left, top:start.top };
      const samples = edge === 'w' ? [4, 10, 16, 23, 31, 38, 44, 47, 49] : [-3, -8, -12, -17, -22, -26, -30, -32, -34];
      const targetAt = (deltaX, deltaY=0) => ({
        left:start.left + deltaX,
        top:start.top + deltaY,
        width:start.width - deltaX,
        height:start.height - deltaY
      });
      const finalTarget = edge === 'w' ? targetAt(49) : targetAt(-34, -30);
      const offsetsFor = target => layoutState.textResizeOffsets(style, baseline, target, scale);
      const stepped = samples.map((value, index) => offsetsFor(edge === 'w' ? targetAt(value) : targetAt(value, -30 * (index + 1) / samples.length)));
      const finalOffsets = stepped.at(-1);
      assert.deepEqual(finalOffsets, offsetsFor(finalTarget));
      assert.ok(Math.abs(finalTarget.left + finalTarget.width - (start.left + start.width)) < 1e-9);
      assert.ok(Math.abs(finalTarget.top + finalTarget.height - (start.top + start.height)) < 1e-9);
      assert.ok(Math.abs((finalOffsets.x - style.x) * scale - (finalTarget.left - baseline.left)) < 1e-9);
      assert.ok(Math.abs((finalOffsets.y - style.y) * scale - (finalTarget.top - baseline.top)) < 1e-9);
    }
  }
});

test('compact text resize edges move outward to keep the label center editable', () => {
  const edgeOffset = compactTextEdgeContext.compactTextResizeEdgeOffset;
  assert.equal(edgeOffset(11.29), -9);
  assert.equal(edgeOffset(15.8), -9);
  assert.equal(edgeOffset(22.58), null);
  assert.equal(edgeOffset(0), null);
  assert.equal(edgeOffset(Number.NaN), null);

  const textHeight = 11.29, bandHeight = 10, boxBorder = 1, inward = bandHeight + boxBorder + edgeOffset(textHeight);
  assert.equal(inward, 2);
  assert.ok(textHeight - 2 * inward > 0);
  assert.match(layoutEditorSource, /box\.dataset\.compactText = String\(textEdgeOffset !== null\)/);
  assert.match(layoutEditorSource, /data-layout-resize="n"\] \{ top: var\(--compact-text-edge-offset\); \}/);
  assert.match(layoutEditorSource, /data-layout-resize="s"\] \{ bottom: var\(--compact-text-edge-offset\); \}/);
});

test('box mode changes preserve right and center text anchors using rendered delta and slide scale', () => {
  const correction = textAnchorContext.textAlignmentAnchorCorrection;
  const before = { left:100, right:260 }, after = { left:100, right:340 };
  assert.equal(correction(before, after, 'right', 1), -80);
  assert.equal(correction(before, after, 'right', 2), -40);
  assert.equal(correction(before, after, 'center', 1), -40);
  assert.equal(correction(before, after, 'center', 2), -20);
  assert.equal(correction(before, after, 'left', 1), 0);
  assert.equal(correction(before, after, 'justify', 1), 0);
  assert.equal(correction(before, after, 'right', 0), 0);
});

test('text mode anchor correction is stored with layout position and one combined history action', () => {
  assert.match(layoutEditorSource, /preserveTextAlignmentAnchor\(node, beforeRect, afterRect, alignment, scale\)[\s\S]*?saved\[entry\.id\] = clean\(\{ \.\.\.style, x: \(style\.x \|\| 0\) \+ delta \}\)[\s\S]*?persist\(\)/);
  assert.match(layoutEditorSource, /restoreTextAnchor\(node, snapshot\)[\s\S]*?assignEntryStyle\(entry, snapshot\)[\s\S]*?persist\(\)/);
  assert.match(textStyleEditorSource, /const restore = \(box, layout\) => \{[\s\S]*?restoreBoxState\(node, box\)[\s\S]*?restoreTextAnchor\?\.\(node, layout\)/);
  assert.match(textStyleEditorSource, /window\.naiEditHistory\?\.record\(\{ undo: \(\) => restore\(before, anchor\?\.before\), redo: \(\) => restore\(after, anchor\?\.after\) \}\)/);
});

test('text panel placement prefers a clear side when viewport clamps overlap the anchor', () => {
  const size = { width:310, height:296 };
  const anchor = { left:560, top:250, right:640, bottom:310, width:80, height:60 };
  const desktop = { left:216, right:1432, top:80, bottom:804 };
  const compact = { left:216, right:1016, top:80, bottom:562 };
  const desktopPoint = floatingState.textPanelPosition(anchor, size, desktop);
  const compactPoint = floatingState.textPanelPosition(anchor, size, compact);
  const restoredPoint = floatingState.textPanelPosition(anchor, size, desktop);
  assert.equal(desktopPoint.side, 'below');
  assert.equal(compactPoint.side, 'right');
  assert.equal(compactPoint.left, anchor.right + 10);
  assert.equal(restoredPoint.side, 'below');
  for (const [point, area] of [[desktopPoint,desktop],[compactPoint,compact],[restoredPoint,desktop]]) {
    assert.ok(point.left >= area.left && point.top >= area.top);
    assert.ok(point.left + size.width <= area.right && point.top + size.height <= area.bottom);
    const placed = { left:point.left, top:point.top, right:point.left+size.width, bottom:point.top+size.height };
    assert.ok(!(placed.left<anchor.right&&placed.right>anchor.left&&placed.top<anchor.bottom&&placed.bottom>anchor.top));
  }
  const zoomedAnchor = { left:640, top:390, right:820, bottom:480, width:180, height:90 };
  assert.equal(floatingState.textPanelPosition(zoomedAnchor,size,compact).side,'above');
});

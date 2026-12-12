const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync('src/editor/line-style-editor.js', 'utf8');
function loadFunction(name, dependencies = {}) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists`);
  let depth = 0, end = -1, opened = false;
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') { depth++; opened = true; }
    if (source[i] === '}' && --depth === 0 && opened) { end = i; break; }
  }
  assert.notEqual(end, -1, `${name} has a complete body`);
  const context = vm.createContext(dependencies);
  vm.runInContext(`${source.slice(start, end + 1)};`, context);
  return context[name];
}

function layer(viewBox = '0 0 1123 794') {
  return {
    viewBox,
    getAttribute(name) { return name === 'viewBox' ? this.viewBox : null; },
    setAttribute(name, value) { if (name === 'viewBox') this.viewBox = value; },
  };
}

test('ranked line paint, hit, selection, and added UI layers track active slide size', () => {
  const sync = loadFunction('syncLayer');
  const syncRender = loadFunction('syncRenderLayers', { syncLayer:sync });
  const slide = { offsetWidth:1280, offsetHeight:720 };
  const render = {
    contentLayer:layer(),
    uiLayer:layer(),
    rankedLayer:layer(),
    rankedUiLayer:layer(),
  };

  syncRender({ slide, render });

  for (const name of ['contentLayer','uiLayer','rankedLayer','rankedUiLayer']) {
    assert.equal(render[name].viewBox, '0 0 1280 720', `${name} viewBox`);
  }
});

test('added line content and shared added UI layers track active slide size', () => {
  const sync = loadFunction('syncLayer');
  const syncRender = loadFunction('syncRenderLayers', { syncLayer:sync });
  const slide = { offsetWidth:1440, offsetHeight:810 };
  const addedContent = layer();
  const addedUi = layer();
  const rankedUi = layer();

  syncRender({ slide, render:{
    contentLayer:addedContent,
    uiLayer:addedUi,
    rankedLayer:null,
    rankedUiLayer:rankedUi,
  } });

  assert.equal(addedContent.viewBox, '0 0 1440 810');
  assert.equal(addedUi.viewBox, '0 0 1440 810');
  assert.equal(rankedUi.viewBox, '0 0 1440 810');
});

test('layer viewBox does not change while slide dimensions are zero', () => {
  const sync = loadFunction('syncLayer');
  const target = layer();

  sync({ offsetWidth:0, offsetHeight:0 }, target);

  assert.equal(target.viewBox, '0 0 1123 794');
});

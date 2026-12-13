const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const sidebar = readFileSync('src/editor/page-sidebar.js', 'utf8');
const deck = readFileSync('src/editor/deck.js', 'utf8');
const css = readFileSync('src/editor/editor.css', 'utf8');
const resizePagesFunction = sidebar.match(/  window\.naiWorkspaceResizePages = size => \{[\s\S]*?\n  \};/)?.[0];

function makeResizePages({ activeId = 'page-b', ids = ['page-a', 'page-b'] } = {}) {
  const changed = [];
  const presetIds = new Map(ids.map(id => [id, 'old-preset']));
  const pages = ids.map(id => ({ dataset:{ editorId:id }, classList:{ contains:() => id === activeId } }));
  const sourcePages = ids.map(id => ({
    dataset:{ editorId:id },
    querySelector:selector => selector === '.slide' ? {
      style:{ setProperty:(key, value) => changed.push([id, key, value]) },
      setAttribute:(key, value) => { if (key === 'data-slideform-preset') presetIds.set(id, value); },
      removeAttribute:key => { if (key === 'data-slideform-preset') presetIds.delete(id); },
      getAttribute:key => key === 'data-slideform-preset' ? presetIds.get(id) || null : null
    } : null
  }));
  let persistence;
  const context = {
    window:{},
    document:{ querySelector:() => pages.find(page => page.classList.contains('active')) || pages[0] },
    pages,
    text:{ stale:'stale' },
    persistPages(change, selectedId, selectedIndex) {
      persistence = { selectedId, selectedIndex };
      try { change({ sourcePages }); return Promise.resolve(true); }
      catch { return Promise.resolve(false); }
    }
  };
  vm.runInNewContext(`${resizePagesFunction}; globalThis.resizePages = window.naiWorkspaceResizePages`, context);
  return { resizePages:context.resizePages, changed, presetIds, get persistence() { return persistence; } };
}

test('current scope resizes one page by stable ID and keeps selection', async () => {
  assert.ok(resizePagesFunction);
  const app = makeResizePages();
  assert.equal(await app.resizePages({ width:'1280px', height:'720px', scope:'current', presetId:'deck-16-9' }), true);
  assert.deepEqual(app.changed, [['page-b', 'width', '1280px'], ['page-b', 'height', '720px'], ['page-b', 'box-sizing', 'border-box']]);
  assert.equal(app.presetIds.get('page-a'), 'old-preset');
  assert.equal(app.presetIds.get('page-b'), 'deck-16-9');
  assert.deepEqual(app.persistence, { selectedId:'page-b', selectedIndex:1 });
});

test('missing scope keeps legacy resize-all behavior; invalid and stale current scopes are rejected', async () => {
  const legacy = makeResizePages();
  assert.equal(await legacy.resizePages({ width:'1280px', height:'720px' }), true);
  assert.deepEqual([...new Set(legacy.changed.map(([id]) => id))], ['page-a', 'page-b']);
  assert.equal(legacy.presetIds.has('page-a'), false);
  assert.equal(legacy.presetIds.has('page-b'), false);
  const invalid = makeResizePages();
  assert.equal(await invalid.resizePages({ width:'1280px', height:'720px', scope:'selected' }), false);
  assert.equal(invalid.persistence, undefined);
  const stale = makeResizePages({ activeId:'', ids:['', 'page-a'] });
  assert.equal(await stale.resizePages({ width:'1280px', height:'720px', scope:'current' }), false);
  assert.equal(stale.persistence, undefined);
  const invalidPreset = makeResizePages();
  assert.equal(await invalidPreset.resizePages({ width:'1280px', height:'720px', presetId:'Deck 16:9' }), false);
  assert.equal(invalidPreset.persistence, undefined);
});

test('new pages inherit only a valid selected slide preset ID', () => {
  assert.match(sidebar, /const activePresetId = activeSlide\?\.getAttribute\('data-slideform-preset'\)/);
  assert.match(sidebar, /if \(activePresetId && \/\^\[a-z0-9-\]\{1,64\}\$\/\.test\(activePresetId\)\) slide\.setAttribute\('data-slideform-preset', activePresetId\)/);
});

test('deck sizes each page box and fits overview scale to the widest page', () => {
  assert.match(deck, /page\.style\?\.setProperty\('--page-width', `\$\{pageWidth\}px`\)/);
  assert.match(deck, /page\.style\?\.setProperty\('--page-height', `\$\{pageHeight\}px`\)/);
  assert.match(deck, /widthScale = availableWidth \/ \(allPages \? widestPage : width\)/);
  assert.match(deck, /    resize\(\);\s*if \(editorView\) \{/);
  assert.match(css, /width:calc\(var\(--page-width,var\(--editor-slide-width,1123px\)\)\*var\(--scale\)\)/);
  assert.match(css, /height:calc\(var\(--page-height,var\(--editor-slide-height,794px\)\)\*var\(--scale\)\)/);
});

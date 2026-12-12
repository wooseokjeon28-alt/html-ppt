const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync(require.resolve('../src/editor/text-style-editor.js'), 'utf8');
const keydown = source.match(/editOverlay\.addEventListener\('keydown', event => \{([\s\S]*?)\}, options\);/);
assert.ok(keydown, 'inline editor keydown handler exists');

function dispatchInlineKey(event) {
  const calls = { finish:[], prevented:0, stopped:0 };
  const handler = vm.runInNewContext(`event => {${keydown[1]}}`, {
    finishInlineEdit: commit => calls.finish.push(commit)
  });
  handler({
    preventDefault() { calls.prevented++; },
    stopPropagation() { calls.stopped++; },
    ...event
  });
  return calls;
}

test('Escape commits inline text and ends editing', () => {
  assert.deepEqual(dispatchInlineKey({ key:'Escape', isComposing:false, keyCode:27 }), {
    finish:[true], prevented:1, stopped:1
  });
});

test('Escape during active IME composition is left for the IME', () => {
  assert.deepEqual(dispatchInlineKey({ key:'Escape', isComposing:true, keyCode:27 }), {
    finish:[], prevented:0, stopped:0
  });
});

test('legacy IME keyCode 229 is left untouched', () => {
  assert.deepEqual(dispatchInlineKey({ key:'Escape', isComposing:false, keyCode:229 }), {
    finish:[], prevented:0, stopped:0
  });
});

test('other inline editor keys do not finish or swallow the event', () => {
  assert.deepEqual(dispatchInlineKey({ key:'Enter', isComposing:false, keyCode:13 }), {
    finish:[], prevented:0, stopped:0
  });
});

test('a committed inline edit records one undo entry', () => {
  const start = source.indexOf('  function finishInlineEdit(commit) {');
  const end = source.indexOf('\n  document.addEventListener(\'nai-before-save\'', start);
  assert.notEqual(start, -1, 'finishInlineEdit exists');
  assert.notEqual(end, -1, 'finishInlineEdit has a clear boundary');
  const finishInlineEdit = source.slice(start, end);
  const history = [];
  const node = { dataset:{ textStyleId:'title' }, style:{ visibility:'hidden' } };
  const overlay = { remove(){} };
  const savedContent = {};
  const context = {
    editing:node,
    editOverlay:overlay,
    editFrame:null,
    editFrameObserver:null,
    editController:{ abort(){} },
    editVisibility:'',
    savedContent,
    saved:{},
    contentKey:'text-content',
    readContent(value) { return value === node ? 'before' : 'after'; },
    captureBoxLayout() { return { width:100 }; },
    applyContent(value, content) { value.content = content; },
    saveContent(value, content) { savedContent[value.dataset.textStyleId] = content; },
    restoreBoxLayout() {},
    validTextBoxState() { return false; },
    window:{
      naiEditHistory:{ record(entry) { history.push(entry); } },
      naiWorkspacePersist() {}
    },
    document:{ body:{ classList:{ remove(){} } } }
  };
  vm.runInNewContext(`${finishInlineEdit}; finishInlineEdit(true)`, context);
  assert.equal(context.editing, null);
  assert.equal(node.content, 'after');
  assert.equal(savedContent.title, 'after');
  assert.equal(history.length, 1);
});

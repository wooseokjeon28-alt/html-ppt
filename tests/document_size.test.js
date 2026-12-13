const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const workspace = readFileSync('app/workspace.js', 'utf8');
const sidebar = readFileSync('src/editor/page-sidebar.js', 'utf8');
const sizeFunction = workspace.match(/  const selectedPageSize = dialog => \{[\s\S]*?\n  \};/)?.[0];

const makeSizeDialog = ({ preset = 'a4', orientation = 'portrait', width = '1200', height = '675' } = {}) => ({
  querySelector(selector) {
    if (selector === '#document-size-preset') return { value:preset };
    if (selector === '#document-size-orientation') return { value:orientation };
    if (selector === '#document-size-width') return { value:width };
    if (selector === '#document-size-height') return { value:height };
    throw new Error(`Unexpected selector: ${selector}`);
  }
});

test('document presets produce exact CSS dimensions and custom inputs stay bounded', () => {
  assert.ok(sizeFunction);
  const context = { currentLanguage:()=>'en' };
  vm.runInNewContext(`${sizeFunction}; globalThis.selectSize = selectedPageSize`, context);
  const select = context.selectSize;
  assert.deepEqual({...select(makeSizeDialog())},{width:'210mm',height:'297mm'});
  assert.deepEqual({...select(makeSizeDialog({ orientation:'landscape' }))},{width:'297mm',height:'210mm'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'ppt' }))},{width:'1920px',height:'1080px'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'sns' }))},{width:'1080px',height:'1350px'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'square' }))},{width:'1080px',height:'1080px'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'long' }))},{width:'1080px',height:'3000px'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'custom',width:'1234',height:'876' }))},{width:'1234px',height:'876px'});
  assert.throws(()=>select(makeSizeDialog({ preset:'custom',width:'5001',height:'876' })),/whole numbers/);
});

test('resize-all-pages uses guarded page persistence and preserves A4 units on added pages', () => {
  assert.match(sidebar,/window\.naiWorkspaceResizePages = size =>/);
  assert.match(sidebar,/return persistPages\(\(\{ sourcePages \}\) =>/);
  assert.match(sidebar,/slide\.style\.setProperty\('width', width\)/);
  assert.match(sidebar,/slide\.style\.setProperty\('height', height\)/);
  assert.match(sidebar,/cssPixels\(width\) <= 5000/);
  assert.match(sidebar,/const width = \/\^\(\?:\\d\+/);
  assert.match(sidebar,/slide\.style\.cssText = `width:\$\{width\};height:\$\{height\};box-sizing:border-box`/);
});

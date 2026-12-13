const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const workspace = readFileSync('app/workspace.js', 'utf8');
const sidebar = readFileSync('src/editor/page-sidebar.js', 'utf8');
const sizeFunction = workspace.match(/  const selectedPageSize = dialog => \{[\s\S]*?\n  \};/)?.[0];
const presetsDefinition = workspace.match(/  const pageSizePresets = \[[\s\S]*?\n  \];/)?.[0];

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
  assert.ok(sizeFunction && presetsDefinition);
  const context = { currentLanguage:()=>'en' };
  vm.runInNewContext(`${presetsDefinition};${sizeFunction}; globalThis.selectSize = selectedPageSize`, context);
  const select = context.selectSize;
  assert.deepEqual({...select(makeSizeDialog())},{width:'210mm',height:'297mm',presetId:'a4'});
  assert.deepEqual({...select(makeSizeDialog({ orientation:'landscape' }))},{width:'297mm',height:'210mm',presetId:'a4'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'print-letter' }))},{width:'215.9mm',height:'279.4mm',presetId:'print-letter'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'print-tabloid',orientation:'landscape' }))},{width:'431.8mm',height:'279.4mm',presetId:'print-tabloid'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'paper-a4' }))},{width:'595px',height:'842px',presetId:'paper-a4'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'presentation-16-9' }))},{width:'1920px',height:'1080px',presetId:'presentation-16-9'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'x-header' }))},{width:'1500px',height:'500px',presetId:'x-header'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'iphone-16-17-pro' }))},{width:'402px',height:'874px',presetId:'iphone-16-17-pro'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'square' }))},{width:'1080px',height:'1080px',presetId:'square'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'long' }))},{width:'1080px',height:'3000px',presetId:'long'});
  assert.deepEqual({...select(makeSizeDialog({ preset:'custom',width:'1234',height:'876' }))},{width:'1234px',height:'876px',presetId:'custom'});
  assert.throws(()=>select(makeSizeDialog({ preset:'custom',width:'5001',height:'876' })),/whole numbers/);
});

test('named design presets are grouped with dimensions and keep duplicate-size identities', () => {
  assert.match(workspace,/Slide 16:9',1920,1080/);
  assert.match(workspace,/MacBook Pro 16″',1728,1117/);
  assert.match(workspace,/iPhone 16 & 17 Pro',402,874/);
  assert.match(workspace,/Wireframes',1440,1024/);
  assert.match(workspace,/data-slideform-preset="\$\{size\.presetId\}"/);
  assert.match(workspace,/size\.scope=sizeDialog\.querySelector\('input\[name="document-size-scope"\]:checked'\)/);
  assert.match(workspace,/value="current"/);
  assert.match(workspace,/\.checked=true/);
  assert.match(workspace,/textContent=currentLanguage\(\)==='ko'\?'페이지 크기':'Page size'/);
  assert.match(workspace,/name="document-size-scope" value="current" checked/);
  assert.match(workspace,/name="document-size-scope" value="all"/);
  assert.match(readFileSync('app/index.html','utf8'),/workspace\.js\?v=1\.5\.0/);
  assert.match(readFileSync('app/index.html','utf8'),/workspace\.css\?v=1\.5\.0/);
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

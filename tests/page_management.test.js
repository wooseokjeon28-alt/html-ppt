const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

const sidebar = readFileSync('src/editor/page-sidebar.js', 'utf8');
const css = readFileSync('src/editor/editor.css', 'utf8');

test('page mutations save pending work and reject stale or conflicting source', () => {
  assert.match(sidebar, /window\.parent\?\.naiWorkspaceHostSave/);
  assert.match(sidebar, /method:'HEAD', cache:'no-store'/);
  assert.match(sidebar, /remoteSource !== sourceRevision\(\)/);
  assert.match(sidebar, /response\.headers\.get\('ETag'\) !== etag/);
  assert.match(sidebar, /headers:\{ 'Content-Type':'application\/json', 'If-Match':etag \}/);
  assert.match(sidebar, /new DOMParser\(\)\.parseFromString\(payload\.html, 'text\/html'\)/);
  assert.match(sidebar, /window\.naiWorkspacePendingWrites/);
});

test('page add, reorder, and delete preserve source siblings and guard annotations', () => {
  assert.match(sidebar, /page\.className = 'page editor-generated-page'/);
  assert.match(sidebar, /slide\.className = 'slide editor-generated-slide'/);
  assert.match(sidebar, /sourcePages\.at\(-1\)\?\.parentElement/);
  assert.match(sidebar, /parent\.insertBefore\(page, to > from \? target\.nextSibling : target\)/);
  assert.doesNotMatch(sidebar, /replaceChildren\(\.\.\.sourcePages\)/);
  assert.match(sidebar, /note\.pageId === page\.dataset\.editorId \|\| note\.pageIndex === index/);
  assert.match(sidebar, /positions\.has\(note\.pageId\)\) note\.pageIndex = positions\.get\(note\.pageId\)/);
  assert.match(sidebar, /if \(pages\.length <= 1\)/);
  assert.match(sidebar, /collectElementIds\(entry\.node\)/);
});

test('thumbnails show one ordinal, derive generic titles from headings, and keep delete keyboard scoped', () => {
  assert.match(sidebar, /\^\\s\*\\d\{1,3\}\\s\*\[\.·\]\\s\*/);
  assert.match(sidebar, /const generic = \/\^\(\?:page\|페이지\)/);
  assert.match(sidebar, /button\.pageLabel\.textContent = `\$\{number\(index\)\}\. \$\{title\}`/);
  assert.match(sidebar, /const option = select\.options\[index\]/);
  assert.match(sidebar, /focusedIndex >= 0 && \['Backspace','Delete'\]\.includes\(event\.key\)/);
  assert.match(sidebar, /items\.indexOf\(document\.activeElement\)/);
  assert.doesNotMatch(sidebar, /window\.confirm\(/);
});

test('sidebar exposes full-width add, focused delete, and pointer drag feedback', () => {
  assert.match(sidebar, /addButton\.textContent = '\+'/);
  assert.match(sidebar, /addButton\.setAttribute\('aria-label', text\.add\)/);
  assert.match(sidebar, /event\.target\.closest\?\.\('\.page-thumbnail'\)/);
  assert.match(sidebar, /Math\.hypot\(dx, dy\) < 8/);
  assert.match(sidebar, /setPointerCapture\(event\.pointerId\)/);
  assert.match(sidebar, /className = 'page-drag-ghost'/);
  assert.match(sidebar, /className = 'page-drop-indicator'/);
  assert.match(sidebar, /list\.insertBefore\(dropIndicator, next\)/);
  assert.match(sidebar, /pointerDrag\.gap = gap/);
  assert.match(sidebar, /event\.key === 'Escape' && confirmation/);
  assert.doesNotMatch(sidebar, /addEventListener\('dragstart'/);
  assert.match(css, /#page-add\{[^}]*width:100%/);
  assert.match(css, /li:hover \.page-thumbnail-delete,[^}]*\.page-thumbnail:focus-visible~\.page-thumbnail-delete/);
  assert.match(css, /\.page-drop-indicator\{/);
  assert.match(css, /\.page-drag-ghost\{/);
  assert.match(sidebar, /list\.scrollTop \+= Math\.max\(-22, Math\.min\(22, velocity\)\)/);
  assert.match(sidebar, /requestAnimationFrame\(autoScroll\)/);
  assert.match(sidebar, /const insideList = event &&/);
  assert.match(sidebar, /list\.addEventListener\('pointercancel'/);
  assert.match(sidebar, /event\.key === 'Escape' && pointerDrag\?\.active/);
  assert.match(css, /\.page-add-row #page-add\{display:grid;place-items:center;width:100%;height:42px;min-height:42px/);
  assert.match(css, /\.page-delete-confirmation>span\{grid-column:1\/-1/);
  assert.match(css, /\.page-sidebar:not\(\.collapsed\)\{display:flex;flex-direction:column;overflow:hidden/);
  assert.match(sidebar, /const addRow = document\.createElement\('li'\)/);
  assert.match(sidebar, /list\.append\(addRow\)/);
  assert.match(sidebar, /const sourcePreviewWidth = pointerDrag\.item\.querySelector\('\.page-thumbnail-preview'\)/);
  assert.match(sidebar, /ghost\.style\.width = `\$\{Math\.ceil\(sourcePreviewWidth \+ 14\)\}px`/);
});

test('thumbnail previews use rendered slide dimensions and preserve drag focus after save', () => {
  assert.match(sidebar, /const slideWidth = Number\.parseFloat\(slideStyle\.width\) \|\| slide\.offsetWidth/);
  assert.match(sidebar, /const slideHeight = Number\.parseFloat\(slideStyle\.height\) \|\| slide\.offsetHeight/);
  assert.match(sidebar, /new ResizeObserver\(entries => entries\.forEach/);
  assert.match(sidebar, /previewResizer\?\.observe\(button\.querySelector\('\.page-thumbnail-preview'\)\)/);
  assert.match(sidebar, /pendingPreviewRefresh\.add\(entry\.target\)[\s\S]*?requestAnimationFrame\(\(\) => \{[\s\S]*?thumbWidths\.get\(entry\.target\) === currentWidth[\s\S]*?button\.refresh\(\)/);
  assert.match(sidebar, /sessionStorage\.setItem\(`nai-page-focus:\$\{id\}`, focusId\)/);
  assert.match(sidebar, /sessionStorage\.getItem\(restoreKey\)/);
  assert.match(sidebar, /items\[focusIndex\]\.focus\(\{ preventScroll:true \}\)/);
  assert.match(sidebar, /const left = Math\.max\(8, Math\.min\(x \+ 14, window\.innerWidth - width - 8\)\)/);
  assert.match(sidebar, /const selectedId = pages\[from\]\.dataset\.editorId \|\| ''/);
  assert.match(sidebar, /\}, selectedId, to, selectedId\)/);
  assert.match(sidebar, /if \(!entry\.isIntersecting \|\| !visible\(entry\.target\)\) return/);
  assert.match(sidebar, /if \(activeIndex === pages\.length - 1\) list\.scrollTop = Math\.max\(0, list\.scrollHeight - list\.clientHeight\)/);
  assert.match(sidebar, /requestAnimationFrame\(\(\) => requestAnimationFrame\(revealActiveThumbnail\)\)/);
  assert.match(css, /\.page-thumbnail>span\{[^}]*overflow-wrap:anywhere/);
});

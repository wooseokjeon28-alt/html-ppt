const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

const host = readFileSync('app/workspace.js', 'utf8');
const shell = readFileSync('workspace_render.py', 'utf8');
const hostCss = readFileSync('app/workspace.css', 'utf8');
const editorCss = readFileSync('src/editor/editor.css', 'utf8');

test('presentation button enters window mode directly with an accessible play icon', () => {
  assert.match(shell, /<button id="presentation-toggle" class="presentation-button" type="button" aria-label="현재 페이지부터 발표" title="현재 페이지부터 발표"><svg[^>]*aria-hidden="true"[^>]*><path d="M5 2\.5v15L18 10z"\/><\/svg><\/button>/);
  assert.match(host, /presentationButton\?\.addEventListener\('click', \(\) => enterWindowPresentation\(presentationButton\)\)/);
  assert.match(host, /presentationFallback = true;[\s\S]*document\.body\.classList\.add\('presentation-window-mode'\)/);
  assert.match(host, /if \(!presentationFallback\) return;[\s\S]*classList\.remove\('presentation-window-mode'\)[\s\S]*restorePresentation/);
  assert.doesNotMatch(host, /requestFullscreen|fullscreenEnabled|fullscreenchange|exitFullscreen|fullscreenElement/);
  assert.doesNotMatch(shell, /id="presentation-window"|id="presentation-exit"/);
});

test('menu preview shares window presentation exit and leaves focus restoration to its invoker', () => {
  assert.match(shell, /<button id="menu-preview" type="button">미리보기<\/button>/);
  assert.match(host, /querySelector\('#menu-preview'\)\?\.addEventListener[\s\S]*enterWindowPresentation\(menuToggle\)/);
  assert.match(host, /window\.naiWorkspaceExitPresentation = exitPresentation/);
  assert.match(host, /presentationReturnFocus\?\.isConnected \? presentationReturnFocus : presentationButton/);
  assert.doesNotMatch(shell, /id="presentation-window"|id="presentation-exit"/);
  assert.doesNotMatch(hostCss, /\.presentation-exit/);
});

test('C and ㅊ exit presentation before activating comments, including from deck exit control', () => {
  assert.match(host, /\['c','C','ㅊ'\]\.includes\(event\.key\)/);
  assert.match(host, /target\?\.id === 'presentation-exit'/);
  assert.match(host, /win\.addEventListener\('keydown', presentationShortcutWindowHandler, true\)/);
  assert.match(host, /frame\.addEventListener\('load', wirePresentationCommentShortcut\)/);
  assert.match(host, /presentationShortcutWindow\.removeEventListener\?\.\('keydown', presentationShortcutWindowHandler, true\)/);
  assert.match(host, /event\.preventDefault\(\);\s*event\.stopImmediatePropagation\(\);\s*exitPresentation\(\);\s*editor\.toggle\(\)/);
});

test('remote revision polling pauses during presentation and rechecks after HEAD', () => {
  assert.match(host, /polling \|\| hostSaving \|\| presentationFallback/);
  assert.match(host, /if \(!response\.ok \|\| presentationFallback\) return/);
});

test('presentation CSS hides selection and ranked-line controls but keeps live content', () => {
  assert.match(editorCss, /\.editor-view\.presentation-mode :is\([^}]*\.layout-style-bar[^}]*\.line-style-selection[^}]*\.line-style-point/);
  assert.match(editorCss, /\.editor-view\.presentation-mode \[data-text-style-id\]\.text-style-active[^}]*outline:0!important/);
  assert.match(editorCss, /\.editor-view\.presentation-mode #presentation-exit:not\(\[hidden\]\)/);
  assert.doesNotMatch(editorCss, /\.editor-view\.presentation-mode :is\([^}]*\.line-style-overlay/);
});

test('presentation exit is an unobtrusive X revealed by real mouse motion or touch', () => {
  const deck = readFileSync('src/editor/deck.js', 'utf8');
  assert.match(deck, /presentationExit\.textContent = '×'/);
  assert.match(deck, /presentationExit\.setAttribute\('aria-label', '프레젠테이션 종료'\)/);
  assert.match(deck, /type === 'pointermove' && event\.isTrusted && event\.pointerType === 'mouse'/);
  assert.match(deck, /type === 'pointerdown' && event\.pointerType === 'touch'\) revealPresentationExit\(\)/);
  assert.match(deck, /setTimeout\(hidePresentationExit, 3000\)/);
  assert.match(deck, /presentationExit\.matches\(':hover'\) \|\| presentationExit\.matches\(':focus'\)/);
  assert.match(deck, /presentationExit\.classList\.add\('is-hidden'\)/);
  assert.match(deck, /presentationExit\.classList\.remove\('is-hidden'\)/);
  assert.match(deck, /presentationExit\.classList\.add\('is-hidden'\);[\s\S]*document\.body\.tabIndex = -1;[\s\S]*document\.body\.focus/);
  assert.match(deck, /clearPresentationExitTimer\(\);[\s\S]*presentationState = null/);
  assert.match(deck, /bodyTabIndex:document\.body\.getAttribute\('tabindex'\)/);
  assert.match(deck, /state\.bodyTabIndex === null\) document\.body\.removeAttribute\('tabindex'\)/);
  assert.match(editorCss, /#presentation-exit\.is-hidden\{[^}]*opacity:0[^}]*pointer-events:none/);
});

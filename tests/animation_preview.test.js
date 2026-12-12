const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

const deck = readFileSync('src/editor/deck.js', 'utf8');
const imageEditor = readFileSync('src/editor/image-style-editor.js', 'utf8');
const snippet = pattern => deck.match(pattern)[0];
const effectRuntimeSource = [
  "const editorView=true, editorProjection='.image-style-frame';",
  'const stableLoopTimes=new WeakMap(), effectsByTarget=new WeakMap(), authorPausedEffects=new WeakSet();',
  'const window={};',
  "const getComputedStyle=target=>target.style||{animationName:'enter',animationPlayState:'running'};",
  "const cssAnimations=target=>(target.getAnimations?.()||[]).filter(effect=>effect.constructor?.name==='CSSAnimation');",
  'const pageAnimations=page=>page.getAnimations?.({subtree:true})||[];',
  "const isSourceEffect=(page,effect)=>{const target=effect.effect?.target;return !!target&&(target===page||page.contains(target))&&!target.closest?.(editorProjection);};",
  snippet(/function authoredEffectMap\(target\) \{[\s\S]*?\n  \}/),
  snippet(/const animationKey = \(target, effect\) => \{[\s\S]*?\n  \}/),
  snippet(/function rememberAuthoredEffect\(target, effect\) \{[\s\S]*?\n  \}/),
  "const authorPaused=(target,effect)=>{const states=getComputedStyle(target).animationPlayState.split(',').map(value=>value.trim());const index=cssAnimations(target).indexOf(effect);return index>=0&&states[index%states.length]==='paused';};",
  snippet(/function replayAuthoredPage\(page\) \{[\s\S]*?\n  \}/),
  '({authoredEffectMap,rememberAuthoredEffect,replayAuthoredPage})',
].join('\n');
const effectRuntime = runInNewContext(effectRuntimeSource);

test('finished no-fill CSSAnimation references survive getAnimations pruning and replace stale instances', () => {
  let live = [];
  const target = { getAnimations: () => live };
  const makeEffect = () => ({ constructor:{name:'CSSAnimation'}, animationName:'enter', playState:'running', currentTime:900, effect:{target}, play(){this.playState='running';} });
  const original = makeEffect();
  live = [original];
  effectRuntime.rememberAuthoredEffect(target, original);
  original.playState = 'finished';
  live = [];
  assert.deepEqual([...effectRuntime.authoredEffectMap(target).values()], [original]);

  const page = {
    getAnimations: () => [], querySelectorAll: () => [target],
    contains: node => node === target,
  };
  target.style = { animationName:'enter', animationPlayState:'running' };
  target.closest = () => null;
  effectRuntime.replayAuthoredPage(page);
  assert.equal(original.currentTime, 0);
  assert.equal(original.playState, 'running');

  const replacement = makeEffect();
  live = [replacement];
  effectRuntime.rememberAuthoredEffect(target, replacement);
  assert.deepEqual([...effectRuntime.authoredEffectMap(target).values()], [replacement]);

  replacement.playState = 'idle';
  assert.equal(effectRuntime.authoredEffectMap(target).size, 0);
});

test('authored page effects settle during edit and replay through presentation hooks', () => {
  assert.match(deck, /function settleAuthoredPage\(page\)/);
  assert.match(deck, /function replayAuthoredPage\(page\)/);
  assert.match(deck, /function pauseAuthoredPage\(page\)/);
  assert.match(deck, /if \(presentationState\) replayAuthoredPage\(pages\[current\]\);\s*else settleAuthoredPage\(pages\[current\]\);/);
  assert.match(deck, /resize\(\);\s*replayAuthoredPage\(pages\[current\]\);\s*document\.body\.tabIndex = -1;\s*document\.body\.focus/);
  assert.match(deck, /for \(const page of pages\) pauseAuthoredPage\(page\);\s*presentationState = null;[\s\S]*settleAuthoredDocument\(\);/);
});

test('editing motion policy preserves authored pauses and excludes editor projections', () => {
  assert.match(deck, /const editorProjection = '[^']*\.image-style-frame[^']*\.line-style-overlay[^']*\[data-comment-ui\]/);
  assert.match(deck, /if \(authorPaused\(target, effect\)\) \{ authorPausedEffects\.add\(effect\); continue; \}/);
  assert.match(deck, /if \(!Number\.isFinite\(timing\?\.endTime\)\) \{[\s\S]*effect\.pause\(\);/);
  assert.match(deck, /for \(const type of \['animationstart', 'transitionrun'\]/);
  assert.match(deck, /window\.naiDeckControls=\{handleShortcut:handleZoomShortcut[\s\S]*preparePresentation,restorePresentation,handlePresentationKey:presentationKey/);
});

test('cropped image mirror stays frozen in edit and follows source timing without repainting its frame', () => {
  assert.match(imageEditor, /function freezeMirrorMotion\(clone\)[\s\S]*clone\.style\.setProperty\('animation', 'none', 'important'\)/);
  assert.match(imageEditor, /function previewMotion\(img, sourceEffect\)[\s\S]*mirror\.startTime = sourceEffect\.startTime;[\s\S]*mirror\.currentTime = sourceEffect\.currentTime/);
  const preview = imageEditor.match(/function previewMotion\(img, sourceEffect\) \{[\s\S]*?\n  \}/)[0];
  assert.doesNotMatch(preview, /paint\(|syncCropScene\(|syncRotationLayer\(/);
  assert.match(imageEditor, /function endPreviewMotion\(\)[\s\S]*freezeMirrorMotion\(clone\)/);
  assert.match(imageEditor, /window\.naiImageEditor = \{[\s\S]*previewMotion, endPreviewMotion, refreshAfterAnimation/);
});

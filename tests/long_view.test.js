const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const deck = readFileSync('src/editor/deck.js', 'utf8');
const css = readFileSync('src/editor/editor.css', 'utf8');

function loadFunction(name) {
  const start = deck.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists`);
  let depth = 0, end = -1, opened = false;
  for (let i = deck.indexOf('{', start); i < deck.length; i++) {
    if (deck[i] === '{') { depth++; opened = true; }
    if (deck[i] === '}' && --depth === 0 && opened) { end = i; break; }
  }
  assert.notEqual(end, -1, `${name} is complete`);
  const context = vm.createContext({});
  vm.runInContext(`${deck.slice(start, end + 1)};`, context);
  return context[name];
}

test('tall slides fit width and use the canvas vertical scroll area', () => {
  assert.match(deck, /height >= width \* 1\.8/);
  assert.match(deck, /fitSlideScale\(widthScale, heightScale, allPages, tallSingleSlide, !!presentationState\)/);
  assert.match(deck, /tall-slide-view', tallSingleSlide && !presentationState/);
  assert.match(css, /\.editor-view\.tall-slide-view \.document-canvas>\.deck\{height:auto;min-height:calc\(100vh - 152px\);align-items:flex-start\}/);
  assert.match(css, /\.editor-view \.document-canvas\{height:100vh;min-height:0;overflow:auto;padding:52px 20px 100px/);
});

test('fit scale keeps normal pages height-fitted, tall pages width-fitted, and presentation fitted', () => {
  const fit = loadFunction('fitSlideScale');
  assert.equal(fit(.8, .5, false, false, false), .5);
  assert.equal(fit(.8, .5, false, true, false), .8);
  assert.equal(fit(.8, .5, false, true, true), .5);
  assert.equal(fit(.8, .5, true, true, false), .8);
  assert.equal(fit(1024 / 1080, 650 / 5000, false, true, true), 650 / 5000);
  assert.equal(fit(1024 / 5000, 650 / 5000, false, false, false), 650 / 5000);
  assert.equal(fit(0, 0, false, false, true), .15);
});

test('generated import height retains its baseline and caps content expansion', () => {
  const height = loadFunction('generatedSlideHeight');
  assert.equal(height(480, 794), 794);
  assert.equal(height(1200, 794), 1200);
  assert.equal(height(6200, 794), 5000);
});

test('presentation exit restores canvas scroll without changing regular navigation', () => {
  const capture = loadFunction('captureCanvasScroll');
  const restore = loadFunction('restoreCanvasScroll');
  const canvas = { scrollTop:1695, scrollLeft:12 };
  const position = capture(canvas);
  canvas.scrollTop = 0;
  canvas.scrollLeft = 0;
  restore(canvas, position);
  assert.equal(canvas.scrollTop, 1695);
  assert.equal(canvas.scrollLeft, 12);
  assert.match(deck, /if \(allPages && scroll\) pages\[current\]\.scrollIntoView/);
});

test('presentation keeps height fitting and existing user zoom is retained', () => {
  assert.match(deck, /presenting \? Infinity : 1\.25/);
  assert.match(deck, /relativeZoom = state\.relativeZoom/);
  assert.match(deck, /relativeZoom = 1;\s*resize\(\);/);
});

test('plain imported single slides transfer body dimensions at runtime and grow to the content limit', () => {
  assert.match(deck, /if \(!editorView \|\| !pages\.length\) return/);
  assert.match(deck, /const slide = pages\[0\]\.querySelector\('\.slide'\)/);
  assert.match(deck, /slide\?\.classList\?\.contains\('editor-generated-slide'\)/);
  assert.match(deck, /slide\.editor-generated-slide/);
  assert.match(deck, /const slideWidthAuthored = matchingDimensionRule\(slide, 'width', true\)/);
  assert.match(deck, /const slideHeightAuthored = matchingDimensionRule\(slide, 'height', true\)/);
  assert.match(deck, /runtimeStyle\.dataset\.editorViewportRuntime/);
  assert.match(deck, /body\.editor-view\{\$\{bodyWidthAuthored \? 'width:auto!important;'/);
  assert.match(deck, /if \(slideDimensions\) rules \+= `\$\{slideRule\}\{\$\{slideDimensions\}\}`/);
  assert.match(deck, /if \(slideHeightAuthored\) \{/);
  assert.match(deck, /const slideRule = `\.editor-view \.document-canvas \$\{runtimeTarget\}`/);
  assert.match(deck, /runtimeStyle\.textContent = rules \+ `\$\{slideRule\}\{height:auto!important\}`/);
  assert.match(deck, /runtimeStyle\.textContent = rules \+ `\$\{slideRule\}\{height:\$\{generatedSlideHeight\(naturalHeight, baselineHeight\)\}px!important\}`/);
  assert.match(deck, /document\.head\.append\(runtimeStyle\)/);
});

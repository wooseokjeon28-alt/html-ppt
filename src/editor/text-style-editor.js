(() => {
  const fonts = [
    ['포함된 폰트', [['Nanum', '나눔고딕'], ['SUIT', 'SUIT'], ['Libre Franklin', 'Libre Franklin'], ['Bebas', 'Bebas Neue'], ['Source Serif 4', 'Source Serif 4'], ['Instrument Serif', 'Instrument Serif'], ['JetBrains Mono', 'JetBrains Mono']]],
    ['Mac / 시스템 폰트', ['Helvetica Neue', 'Arial', 'Arial Black', 'Avenir Next', 'Futura', 'Gill Sans', 'DIN Alternate', 'DIN Condensed', 'Optima', 'Didot', 'Bodoni 72', 'Baskerville', 'Georgia', 'Times New Roman', 'Rockwell', 'Apple SD Gothic Neo', 'AppleMyungjo'].map(name => [name, name])]
  ];
  const families = new Set(fonts.flatMap(([, entries]) => entries.map(([name]) => name)));
  const weights = ['100','200','300','400','500','600','700','800','900'];
  const weightNames = ['Thin','Extra Light','Light','Regular','Medium','Semi Bold','Bold','Extra Bold','Black'];
  const typographyProperties = ['fontFamily','fontWeight','fontSize','letterSpacing','letterSpacingPercent','lineHeight','fontStyle','textDecorationLine','textAlign'];
  const sizePresets = [12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 72, 96];
  function decorationLines(value) { return [...new Set(String(value || '').split(/\s+/).filter(line => ['underline','line-through'].includes(line)))].join(' '); }
  function scrubRangeValue(value, min, max) { return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min; }
  const familyWeights = { 'Instrument Serif': ['400'], 'JetBrains Mono': weights.slice(0, 8) };
  const textBoxModes = new Set(['autoWidth','autoHeight','fixed']);
  function validTextBoxState(style) {
    return textBoxModes.has(style?.textBoxMode) && Number.isFinite(style.textBoxWidth) && style.textBoxWidth >= 1 && style.textBoxWidth <= 3000 && Number.isFinite(style.textBoxHeight) && style.textBoxHeight >= 1 && style.textBoxHeight <= 3000;
  }
  function textBoxProperties(style) {
    if (!validTextBoxState(style)) return null;
    const mode=style.textBoxMode;
    return { width:mode==='autoWidth'?'max-content':`${style.textBoxWidth}px`, height:mode==='fixed'?`${style.textBoxHeight}px`:'auto', minWidth:'0', maxWidth:mode==='autoWidth'?'none':`${style.textBoxWidth}px`, minHeight:mode==='fixed'?`${style.textBoxHeight}px`:'0', maxHeight:mode==='fixed'?`${style.textBoxHeight}px`:'none', whiteSpace:mode==='autoWidth'?'pre':'pre-wrap', overflow:mode==='fixed'?'hidden':'visible', boxSizing:'border-box' };
  }
  function measuredCssDimension(value, scale) {
    const factor=Number.isFinite(scale)&&scale>0?scale:1;
    const cssPixels=Number.isFinite(value)&&value>0?value/factor:1;
    return Math.min(3000,Math.max(1,Math.ceil(cssPixels*64-1e-7)/64));
  }
  function textBoxDimensionsForMode(current, rect, scale, mode) {
    const keep=current&&validTextBoxState(current)&&current.textBoxMode===mode;
    const keepWidth=current&&['autoHeight','fixed'].includes(current.textBoxMode)&&Number.isFinite(current.textBoxWidth);
    return {
      width:keep||keepWidth?current.textBoxWidth:measuredCssDimension(rect.width,scale),
      height:keep||current?.textBoxMode==='fixed'?current.textBoxHeight:measuredCssDimension(rect.height,scale)
    };
  }
  function nextTextBoxMode(current, horizontalResize) { return horizontalResize && current !== 'fixed' ? 'autoHeight' : 'fixed'; }
  function actualTextAlignment(node) {
    const style = getComputedStyle(node);
    return style.textAlign === 'start' ? (style.direction === 'rtl' ? 'right' : 'left')
      : style.textAlign === 'end' ? (style.direction === 'rtl' ? 'left' : 'right') : style.textAlign;
  }
  function effectiveFontFamily(override, originalFamily) { return override || originalFamily; }
  function effectiveFontWeight(family, weight, originalWeight) {
    const allowed = familyWeights[family];
    if (!allowed) return weights.includes(weight) ? weight : '';
    return allowed.includes(weight) ? weight : allowed.includes(originalWeight) ? originalWeight : '400';
  }
  function fontWeightChoices(family, originalWeight) {
    const available = familyWeights[family] || weights;
    const allowed = ['400','500','700'].filter(value => available.includes(value));
    return { allowed, originalAvailable: !familyWeights[family] || allowed.includes(originalWeight) };
  }
  if (typeof module === 'object' && module.exports) {
    module.exports = { effectiveFontFamily, effectiveFontWeight, fontWeightChoices, validTextBoxState, textBoxProperties, textBoxDimensionsForMode, nextTextBoxMode, decorationLines, scrubRangeValue, typographyProperties, sizePresets };
    return;
  }
  const key = 'nai-text-styles-2027-v1';
  const contentKey = 'nai-text-content-2027-v1';
  let saved = {};
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (value && typeof value === 'object' && !Array.isArray(value)) saved = value;
  } catch { /* Keep editing available when browser storage is unavailable. */ }
  let savedContent = {};
  try {
    const value = JSON.parse(localStorage.getItem(contentKey));
    if (value && typeof value === 'object' && !Array.isArray(value)) savedContent = value;
  } catch { /* Keep editing available when browser storage is unavailable. */ }
  const originals = new Map();
  const originalBoxes = new Map();
  const defaults = new Map();
  const nodes = [];
  function isLegacyElementText(node) {
    return node.dataset.addedElementId && node.tagName === 'DIV' && node.style.position === 'absolute' && node.style.width === '420px' && node.style.minHeight === '40px' && node.style.fontSize === '32px' && node.style.lineHeight === '1.2' && node.style.whiteSpace === 'pre-wrap' && node.childNodes.length === 1 && node.firstChild.nodeType === Node.TEXT_NODE;
  }
  function registerTextNode(node, slide, index = 0) {
    if (originals.has(node) || ![...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim())) return;
    if (isLegacyElementText(node)) { node.style.width = 'max-content'; node.style.minHeight = ''; }
    const scope = slide.dataset.styleScope || (slide.matches('.cover-photo-study') ? 'selected-cover' : `${location.pathname.includes('Variations') || location.pathname.includes('studies') ? 'studies' : 'deck'}-${[...document.querySelectorAll('.slide')].indexOf(slide)}`);
    node.dataset.textStyleId = node.dataset.editorId || `${scope}-${index + Number(slide.dataset.textStyleOffset || 0)}`;
    node.title = '클릭해서 폰트 · 크기 · 색상 · 굵기 변경';
    originals.set(node, { fontFamily: node.style.fontFamily, fontWeight: node.style.fontWeight, fontSize: node.style.fontSize, letterSpacing: node.style.letterSpacing, lineHeight: node.style.lineHeight, color: node.style.color, textAlign: node.style.textAlign, fontStyle: node.style.fontStyle, textDecorationLine: node.style.textDecorationLine });
    originalBoxes.set(node, Object.fromEntries(['width','height','min-width','max-width','min-height','max-height','white-space','box-sizing','overflow','display'].map(property => [property, [node.style.getPropertyValue(property), node.style.getPropertyPriority(property)]])));
    if (getComputedStyle(node).display === 'inline') originalBoxes.get(node).inlineText = true;
    defaults.set(node, { family: getComputedStyle(node).fontFamily.split(',')[0].replace(/["']/g, ''), weight: getComputedStyle(node).fontWeight });
    nodes.push(node);
    apply(node, saved[node.dataset.textStyleId]);
  }
  function textOwners(root) {
    return [root, ...root.querySelectorAll('h1,h2,h3,p,span,strong,b,small,li,td,th,div')]
      .filter(node => !node.closest('svg,button,.model-controls') && [...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim()));
  }
  function restoreSavedContent(node) {
    const value = savedContent[node.dataset.textStyleId];
    if (typeof value === 'string' && value.length <= 4000) applyContent(node, value);
  }
  document.querySelectorAll('.slide').forEach((slide, index) => {
    const owners = textOwners(slide).filter(node => node !== slide);
    owners.forEach((node, i) => registerTextNode(node, slide, i));
    owners.forEach(restoreSavedContent);
  });
  document.addEventListener('nai-element-lifecycle', event => {
    const { type, node } = event.detail || {};
    if (!node) return;
    if (type === 'remove') {
      if (editing && node.contains(editing)) finishInlineEdit(true);
      if (active && node.contains(active)) close();
      return;
    }
    const slide = node.closest('.slide');
    if (!slide) return;
    const owners = textOwners(node);
    owners.forEach((item, index) => registerTextNode(item, slide, index));
    owners.forEach(restoreSavedContent);
  });
  function applyContent(node, value) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('svg') && walker.currentNode.parentElement.closest('[data-text-style-id]') === node) textNodes.push(walker.currentNode);
    const breaks = [...node.querySelectorAll('br')].filter(br => br.closest('[data-text-style-id]') === node);
    const groups = Array.from({ length: breaks.length + 1 }, () => []);
    textNodes.forEach(textNode => {
      const group = breaks.filter(br => br.compareDocumentPosition(textNode) & Node.DOCUMENT_POSITION_FOLLOWING).length;
      groups[group].push(textNode);
    });
    const lines = value.split('\n');
    groups.forEach((groupNodes, index) => {
      if (!groupNodes.length) return;
      const oldParts = groupNodes.map(textNode => [...textNode.textContent]);
      const oldLine = oldParts.flat();
      const newLine = [...(lines[index] || '')];
      let prefix = 0;
      while (prefix < oldLine.length && prefix < newLine.length && oldLine[prefix] === newLine[prefix]) prefix++;
      let suffix = 0;
      while (suffix < oldLine.length - prefix && suffix < newLine.length - prefix && oldLine[oldLine.length - suffix - 1] === newLine[newLine.length - suffix - 1]) suffix++;
      if (prefix === oldLine.length && prefix === newLine.length) return;
      const oldEnd = oldLine.length - suffix;
      const replacement = newLine.slice(prefix, newLine.length - suffix);
      let offset = 0;
      const spans = oldParts.map(part => {
        const span = { start: offset, end: offset + part.length, part };
        offset += part.length;
        return span;
      });
      let affected = spans.map((span, nodeIndex) => ({ ...span, nodeIndex, startInNode: Math.max(0, prefix - span.start), endInNode: Math.min(span.part.length, oldEnd - span.start) }))
        .filter(span => span.startInNode < span.endInNode);
      if (!affected.length) affected = [spans.find(span => prefix <= span.end) || spans.at(-1)].map(span => ({ ...span, nodeIndex: spans.indexOf(span), startInNode: Math.min(span.part.length, Math.max(0, prefix - span.start)), endInNode: Math.min(span.part.length, Math.max(0, prefix - span.start)) }));
      const weights = affected.map(span => span.endInNode - span.startInNode);
      const weightTotal = weights.reduce((sum, weight) => sum + weight, 0) || 1;
      let allocated = 0;
      affected.forEach((span, index) => {
        const part = span.part;
        const take = index === affected.length - 1 ? replacement.length - allocated : Math.round(replacement.length * (allocated + weights[index]) / weightTotal) - allocated;
        const assigned = replacement.slice(allocated, allocated + take);
        allocated += take;
        const before = part.slice(0, span.startInNode);
        const after = part.slice(span.endInNode);
        groupNodes[span.nodeIndex].textContent = [...before, ...assigned, ...after].join('');
      });
    });
    for (let index = groups.length; index < lines.length; index++) node.append(document.createElement('br'), document.createTextNode(lines[index]));
    breaks.slice(Math.max(0, lines.length - 1)).forEach(br => br.remove());
  }
  function readContent(node) {
    let value = '';
    function visit(current) {
      if (current.nodeType === Node.TEXT_NODE) { value += current.textContent; return; }
      if (current.nodeType !== Node.ELEMENT_NODE || current.matches('svg,[data-text-style-lock]')) return;
      if (current !== node && current.matches('[data-text-style-id]')) return;
      if (current.nodeName === 'BR') { value += '\n'; return; }
      const block = current !== node && /^(DIV|P)$/.test(current.nodeName);
      if (block && value && !value.endsWith('\n')) value += '\n';
      current.childNodes.forEach(visit);
      if (block && !value.endsWith('\n')) value += '\n';
    }
    visit(node);
    return value.replace(/\r/g, '').replace(/\n$/, '');
  }
  function saveContent(node, value) {
    savedContent[node.dataset.textStyleId] = value.slice(0, 4000);
    try { window.naiWorkspacePersist(contentKey, JSON.stringify(savedContent)); } catch { /* Keep the edit in this tab. */ }
  }
  let pendingStyleHistory;
  let styleHistoryTimer;
  function finishStyleHistory() {
    clearTimeout(styleHistoryTimer);
    if (!pendingStyleHistory) return;
    const { node, id, hadSaved, before } = pendingStyleHistory;
    pendingStyleHistory = null;
    if (JSON.stringify(before) === JSON.stringify(saved[id] || {})) return;
    const afterHadSaved = Object.hasOwn(saved, id), after = { ...(saved[id] || {}) };
    const restore = (exists, style) => {
      if (exists) saved[id] = { ...style }; else delete saved[id];
      apply(node, saved[id]);
      window.dispatchEvent(new Event('nai-layout-change'));
      if (active === node && workspaceEditor) window.naiFloatingPanels?.place(panel, node);
      try { window.naiWorkspacePersist(key, JSON.stringify(saved)); } catch { /* Keep the restored style in this tab. */ }
      if (active === node) refresh();
    };
    window.naiEditHistory?.record({ undo: () => restore(hadSaved, before), redo: () => restore(afterHadSaved, after) });
  }
  window.naiEditHistory?.beforeAction(finishStyleHistory);
  function apply(node, style) {
    Object.assign(node.style, originals.get(node));
    const family = effectiveFontFamily(style?.fontFamily, defaults.get(node).family);
    if (!style || typeof style !== 'object') {
      if (familyWeights[family]) node.style.fontWeight = effectiveFontWeight(family, '', defaults.get(node).weight);
      return;
    }
    if (families.has(style.fontFamily)) node.style.fontFamily = `"${style.fontFamily}", Nanum, sans-serif`;
    const fontWeight = effectiveFontWeight(family, style.fontWeight, defaults.get(node).weight);
    if (fontWeight) node.style.fontWeight = fontWeight;
    if (Number.isFinite(style.fontSize) && style.fontSize >= 6 && style.fontSize <= 400) node.style.fontSize = `${style.fontSize}px`;
    if (Number.isFinite(style.letterSpacing) && style.letterSpacing >= -20 && style.letterSpacing <= 40) node.style.letterSpacing = `${style.letterSpacing}px`;
    if (Number.isFinite(style.letterSpacingPercent) && style.letterSpacingPercent >= -100 && style.letterSpacingPercent <= 1000) node.style.letterSpacing = `${style.letterSpacingPercent / 100}em`;
    if (Number.isFinite(style.lineHeight) && style.lineHeight >= .5 && style.lineHeight <= 4) node.style.lineHeight = style.lineHeight;
    if (/^#[\da-f]{6}$/i.test(style.color)) node.style.color = style.color;
    if (['left','center','right','justify'].includes(style.textAlign)) node.style.textAlign = style.textAlign;
    if (style.fontStyle === 'italic' || style.fontStyle === 'normal') node.style.fontStyle = style.fontStyle;
    if (Object.hasOwn(style, 'textDecorationLine')) node.style.textDecorationLine = decorationLines(style.textDecorationLine) || 'none';
    applyBox(node, style);
  }
  function setBoxProperty(node, property, value) {
    if (value === null) {
      const [original, priority] = originalBoxes.get(node)?.[property] || ['', ''];
      if (original) node.style.setProperty(property, original, priority); else node.style.removeProperty(property);
    } else node.style.setProperty(property, value, 'important');
  }
  function authoredAutoWidth(node) {
    return node.style.width === 'max-content' || node.computedStyleMap?.().get('width')?.toString() === 'max-content';
  }
  function inferredTextBoxMode(node) {
    if (authoredAutoWidth(node)) return 'autoWidth';
    const height = node.computedStyleMap?.().get('height')?.toString();
    return node.style.height && node.style.height !== 'auto' || height && height !== 'auto' ? 'fixed' : 'autoHeight';
  }
  function applyBox(node, style) {
    const original = originalBoxes.get(node);
    if (!original) return;
    const properties=textBoxProperties(style);
    if (!properties) {
      for (const property of Object.keys(original).filter(name => !name.startsWith('__'))) setBoxProperty(node, property, null);
      return;
    }
    if (original.inlineText) setBoxProperty(node, 'display', 'inline-block');
    const names={boxSizing:'box-sizing',minWidth:'min-width',maxWidth:'max-width',minHeight:'min-height',maxHeight:'max-height',whiteSpace:'white-space'};
    Object.entries(properties).forEach(([name,value])=>setBoxProperty(node,names[name]||name,value));
  }
  const boxLayoutNames=['width','height','min-width','max-width','min-height','max-height','white-space','box-sizing','overflow','display'];
  function captureBoxLayout(node) { return Object.fromEntries(boxLayoutNames.map(property=>[property,[node.style.getPropertyValue(property),node.style.getPropertyPriority(property)]])); }
  function restoreBoxLayout(node, layout) {
    for(const property of boxLayoutNames){const [value,priority]=layout?.[property]||['',''];if(value)node.style.setProperty(property,value,priority);else node.style.removeProperty(property);}
  }
  function boxState(node) {
    const style = saved[node.dataset.textStyleId] || {};
    return validTextBoxState(style) ? { textBoxMode: style.textBoxMode, textBoxWidth: style.textBoxWidth, textBoxHeight: style.textBoxHeight } : null;
  }
  function restoreBoxState(node, snapshot) {
    const id = node.dataset.textStyleId;
    saved[id] = { ...(saved[id] || {}) };
    for (const key of ['textBoxMode','textBoxWidth','textBoxHeight']) delete saved[id][key];
    if (snapshot && validTextBoxState(snapshot)) Object.assign(saved[id], snapshot);
    if (!Object.keys(saved[id]).length) delete saved[id];
    applyBox(node, saved[id]);
    try { window.naiWorkspacePersist(key, JSON.stringify(saved)); } catch { /* Keep the restored edit in this tab. */ }
    window.dispatchEvent(new Event('nai-layout-change'));
    if (active === node) refresh();
  }
  function setBoxSizing(node, mode, width, height, record = false, persistNow = true) {
    if (!validTextBoxState({ textBoxMode:mode, textBoxWidth:width, textBoxHeight:height })) return false;
    if (!originals.has(node)) registerTextNode(node, node.closest('.slide'));
    const before = boxState(node);
    const id = node.dataset.textStyleId;
    saved[id] = { ...(saved[id] || {}), textBoxMode: mode, textBoxWidth: width, textBoxHeight: height };
    applyBox(node, saved[id]);
    if (persistNow) try { window.naiWorkspacePersist(key, JSON.stringify(saved)); } catch { /* Keep the edit in this tab. */ }
    window.dispatchEvent(new Event('nai-layout-change'));
    if (active === node) refresh();
    const after = boxState(node);
    if (record && JSON.stringify(before) !== JSON.stringify(after)) {
      window.naiEditHistory?.record({ undo: () => restoreBoxState(node, before), redo: () => restoreBoxState(node, after) });
    }
    return true;
  }
  const panel = document.createElement('aside');
  const workspaceEditor = document.body.classList.contains('editor-view') && !!document.querySelector('.toolbar-actions');
  const boxModesMarkup = `<div class="text-box-modes" role="group" aria-label="텍스트 상자 크기 방식"><button type="button" data-text-box-mode="autoWidth" aria-label="자동 너비" title="자동 너비 · 한 줄 길이에 맞춰 너비 조절"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h18M8 7l-5 5 5 5m8-10 5 5-5 5"/></svg></button><button type="button" data-text-box-mode="autoHeight" aria-label="자동 높이" title="자동 높이 · 너비에 맞춰 줄 바꿈, 높이 자동 조절"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M7 8l5-5 5 5M7 16l5 5 5-5"/></svg></button><button type="button" data-text-box-mode="fixed" aria-label="고정 크기" title="고정 크기 · 너비와 높이 유지"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v14H5z"/></svg></button></div>`;
  const selectionStyle = document.createElement('style');
  selectionStyle.textContent = '[data-text-style-id]:hover:not(.text-style-active):not(.layout-style-active){outline:none!important}[data-text-style-id].text-style-active{outline-width:1px!important;outline-offset:2px!important}' +
    'body:not(.editor-view) .text-style-panel{display:block!important;box-sizing:border-box!important;width:min(310px,calc(100vw - 24px))!important;max-width:calc(100vw - 24px)!important}' +
    'body:not(.editor-view) .text-style-panel[hidden]{display:none!important}' +
    'body:not(.editor-view) .text-style-panel *,body:not(.editor-view) .text-style-panel *:before,body:not(.editor-view) .text-style-panel *:after{box-sizing:border-box}' +
    'body:not(.editor-view) .text-style-panel .text-style-metrics{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;align-items:end;gap:8px!important;width:100%}' +
    'body:not(.editor-view) .text-style-panel .text-style-metrics>label{min-width:0}' +
    'body:not(.editor-view) .text-style-panel .text-style-weight-field,body:not(.editor-view) .text-style-panel .text-style-align-field{grid-column:1/-1!important}' +
    'body:not(.editor-view) .text-style-panel .text-style-weight-controls{display:flex!important;align-items:center;gap:5px;width:100%}' +
    'body:not(.editor-view) .text-style-panel .text-style-weight-controls select{flex:1 1 auto;min-width:0}' +
    'body:not(.editor-view) .text-style-panel [data-text-bold]{display:inline-flex!important;flex:0 0 32px;align-items:center;justify-content:center;width:32px;min-width:32px;height:32px;padding:0}' +
    'body:not(.editor-view) .text-style-panel .text-style-align-controls{display:flex!important;align-items:center;justify-content:flex-start;gap:5px;width:100%}' +
    'body:not(.editor-view) .text-style-panel .text-style-align-controls button{display:inline-flex!important;flex:0 0 32px;align-items:center;justify-content:center;width:32px;min-width:32px;height:32px;padding:0}' +
    'body:not(.editor-view) .text-style-panel .text-style-align-controls svg{display:block!important;width:17px!important;height:17px!important;fill:none!important;stroke:currentColor!important;stroke-width:1.8!important;stroke-linecap:round;stroke-linejoin:round}' +
    'body:not(.editor-view) .text-style-panel .text-style-align-controls button[aria-pressed="true"],body:not(.editor-view) .text-style-panel [data-text-bold][aria-pressed="true"]{background:#dcecf6!important;border-color:#6ca6c9!important;color:#174766!important}' +
    'body:not(.editor-view) .text-style-panel .text-box-modes{display:flex;gap:5px;align-items:center}' +
    'body:not(.editor-view) .text-style-panel .text-box-modes button{display:inline-flex;align-items:center;justify-content:center;width:32px;height:30px;padding:0}' +
    'body:not(.editor-view) .text-style-panel .text-box-modes svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}' +
    'body:not(.editor-view) .text-style-panel .text-box-modes button[aria-pressed="true"]{background:#dcecf6!important;border-color:#6ca6c9!important;color:#174766!important}' +
    'body:not(.editor-view) .text-style-panel button:focus-visible,body:not(.editor-view) .text-style-panel select:focus-visible{outline:2px solid #397eaa;outline-offset:2px}';
  document.head.append(selectionStyle);
  panel.className = 'text-style-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', '선택한 텍스트 스타일');
  panel.innerHTML = `<header data-panel-grip><div class="editor-panel-heading"><strong>텍스트</strong></div><button type="button" id="text-style-close" aria-label="닫기">×</button></header>
    <label id="text-style-font-label"><span class="visually-hidden">글꼴</span><button type="button" id="text-style-font" aria-labelledby="text-style-font-label text-style-font" aria-haspopup="listbox" aria-expanded="false" aria-controls="text-style-font-list"><span class="text-style-font-value">원래 폰트</span><span class="text-style-font-caret" aria-hidden="true">▾</span></button></label><div id="text-style-font-menu" hidden><input type="search" id="text-style-font-search" aria-label="글꼴 검색" placeholder="글꼴 검색"><div id="text-style-font-list" role="listbox" aria-label="폰트 미리보기"></div><button type="button" data-reset-text-style aria-label="텍스트 속성 초기화" title="서식 초기화">원래 서식</button></div>
    <div class="text-style-primary-row"><label class="text-style-weight-field"><span class="visually-hidden">굵기</span><div class="text-style-weight-controls"><select id="text-style-weight" aria-label="글꼴 굵기"><option value="">Regular</option></select></div></label><label class="text-style-size-field"><span class="visually-hidden">크기</span><span class="text-style-size-controls"><span class="text-style-number"><input type="number" id="text-style-size" min="6" max="400" step="1" inputmode="decimal" aria-label="크기 (px)"><span class="text-style-unit" aria-hidden="true">px</span></span><select id="text-style-size-preset" aria-label="글자 크기 미리 설정" title="글자 크기 미리 설정"><option value="">▾</option>${sizePresets.map(value => `<option value="${value}">${value}</option>`).join('')}</select></span></label></div>
    <div class="text-style-format" role="group" aria-label="문자 서식"><button type="button" data-text-bold aria-label="굵게" aria-pressed="false" title="굵게"><b>B</b></button><button type="button" data-text-italic aria-label="기울임꼴" aria-pressed="false" title="기울임꼴"><i>I</i></button><button type="button" data-text-underline aria-label="밑줄" aria-pressed="false" title="밑줄"><u>U</u></button><button type="button" data-text-strike aria-label="취소선" aria-pressed="false" title="취소선"><s>S</s></button><label class="text-style-color-swatch" title="글자 색상"><input type="color" id="text-style-color" aria-label="색상 선택"></label><input type="text" id="text-style-hex" aria-label="색상 코드" maxlength="7" spellcheck="false"></div>
    <div class="text-style-align-controls" id="text-style-align" role="group" aria-label="글자 정렬"><button type="button" data-align-value="left" aria-label="왼쪽 정렬" title="왼쪽 정렬"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M4 10h10M4 15h16M4 20h10"/></svg></button><button type="button" data-align-value="center" aria-label="가운데 정렬" title="가운데 정렬"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M7 10h10M4 15h16M7 20h10"/></svg></button><button type="button" data-align-value="right" aria-label="오른쪽 정렬" title="오른쪽 정렬"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M10 10h10M4 15h16M10 20h10"/></svg></button><button type="button" data-align-value="justify" aria-label="양쪽 정렬" title="양쪽 정렬"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M4 10h16M4 15h16M4 20h16"/></svg></button></div>
    <div class="text-style-spacing-row"><label class="text-style-leading-field"><span class="visually-hidden">줄 간격</span><span class="text-style-scrubbed"><span class="text-style-number"><button type="button" class="text-style-scrub" id="text-style-leading-scrub" role="slider" tabindex="0" aria-label="줄 간격 가로 조절" aria-valuemin="50" aria-valuemax="400" aria-valuenow="130" title="드래그하거나 화살표 키로 줄 간격 조절"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h11M4 18h16"/></svg></button><input type="number" id="text-style-leading" min="50" max="400" step="1" placeholder="130%" aria-label="줄 간격 (%)"><span class="text-style-unit" aria-hidden="true">%</span></span></span></label><label class="text-style-spacing-field"><span class="visually-hidden">자간</span><span class="text-style-scrubbed"><span class="text-style-number"><button type="button" class="text-style-scrub" id="text-style-spacing-scrub" role="slider" tabindex="0" aria-label="자간 가로 조절" aria-valuemin="-100" aria-valuemax="1000" aria-valuenow="0" title="드래그하거나 화살표 키로 자간 조절"><svg viewBox="0 0 24 24" aria-hidden="true"><text x="3" y="16" fill="currentColor" stroke="none" font-family="Arial,sans-serif" font-size="10" font-weight="600">A</text><text x="14" y="16" fill="currentColor" stroke="none" font-family="Arial,sans-serif" font-size="10" font-weight="600">V</text></svg></button><input type="number" id="text-style-spacing" min="-100" max="1000" step="0.1" inputmode="decimal" aria-label="자간 (%)"><span class="text-style-unit" aria-hidden="true">%</span></span></span></label></div>
    <div class="text-style-box-row"><span>텍스트 박스</span>${boxModesMarkup}</div><output id="text-style-status" aria-live="polite"></output>`;
  document.body.append(panel);
  if (workspaceEditor) window.addEventListener('pointerdown', event => {
    if (panel.querySelector('[data-panel-grip]').contains(event.target)) closeMenu();
  }, true);
  window.naiFloatingPanels?.register(panel, 'text');
  const font = panel.querySelector('#text-style-font');
  const fontValue = font.querySelector('.text-style-font-value');
  const weight = panel.querySelector('#text-style-weight');
  const alignment = panel.querySelector('#text-style-align');
  const boxModeButtons = [...panel.querySelectorAll('[data-text-box-mode]')];
  const size = panel.querySelector('#text-style-size');
  const spacing = panel.querySelector('#text-style-spacing');
  const leading = panel.querySelector('#text-style-leading');
  const color = panel.querySelector('#text-style-color');
  const hex = panel.querySelector('#text-style-hex');
  const status = panel.querySelector('output');
  const menu = panel.querySelector('#text-style-font-menu');
  const fontList = panel.querySelector('#text-style-font-list');
  const fontSearch = panel.querySelector('#text-style-font-search');
  const spacingScrub = panel.querySelector('#text-style-spacing-scrub');
  const leadingScrub = panel.querySelector('#text-style-leading-scrub');
  const sizePreset = panel.querySelector('#text-style-size-preset');
  const options = [];
  function addFont(value, name) {
    const option = document.createElement('button');
    option.type = 'button';
    option.setAttribute('role', 'option');
    option.dataset.font = value;
    option.textContent = name;
    option.style.fontFamily = value ? `"${value}", Nanum, sans-serif` : 'Nanum, sans-serif';
    option.addEventListener('pointerenter', () => previewFont(value));
    option.addEventListener('focus', () => previewFont(value));
    option.addEventListener('click', () => {
      const currentStyle = saved[active.dataset.textStyleId] || {};
      const previousFamily = effectiveFontFamily(currentStyle.fontFamily, defaults.get(active).family);
      update('fontFamily', value);
      const family = value || defaults.get(active).family;
      const allowedWeights = familyWeights[family];
      if (!value && familyWeights[previousFamily]) update('fontWeight', '');
      else if (allowedWeights && !allowedWeights.includes(saved[active.dataset.textStyleId]?.fontWeight || defaults.get(active).weight)) update('fontWeight', '400');
      closeMenu();
      refresh();
      font.focus({ preventScroll: true });
    });
    options.push(option);
    fontList.append(option);
  }
  addFont('', '원래 폰트');
  fonts.forEach(([label, entries]) => {
    const heading = document.createElement('div');
    heading.className = 'text-style-font-group';
    heading.textContent = label;
    heading.setAttribute('role', 'presentation');
    fontList.append(heading);
    entries.forEach(([value, name]) => addFont(value, name));
  });
  function filterFonts(query) {
    const needle = query.trim().toLocaleLowerCase();
    options.forEach(option => { option.hidden = !!needle && !option.textContent.toLocaleLowerCase().includes(needle); });
    for (const heading of fontList.querySelectorAll('.text-style-font-group')) {
      let visible = false;
      let next = heading.nextElementSibling;
      while (next && !next.classList.contains('text-style-font-group')) {
        const show = !needle || next.textContent.toLocaleLowerCase().includes(needle);
        next.hidden = !show; visible ||= show; next = next.nextElementSibling;
      }
      heading.hidden = !visible;
    }
  }
  fontSearch.addEventListener('input', () => filterFonts(fontSearch.value));
  fontSearch.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); options.find(option => !option.hidden)?.focus(); }
    if (event.key === 'Enter') { event.preventDefault(); options.find(option => !option.hidden)?.click(); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(); font.focus(); }
  });
  function previewFont(value) {
    if (!active) return;
    const preview = { ...saved[active.dataset.textStyleId], fontFamily: value };
    apply(active, preview);
    status.textContent = '미리보기 · 클릭하면 확정';
  }
  function closeMenu() {
    if (active) apply(active, saved[active.dataset.textStyleId]);
    menu.hidden = true;
    font.setAttribute('aria-expanded', 'false');
    status.textContent = '';
  }
  if (workspaceEditor) {
    window.addEventListener('resize', closeMenu);
  }
  menu.addEventListener('pointerleave', () => {
    if (active) apply(active, saved[active.dataset.textStyleId]);
    status.textContent = '';
  });
  font.addEventListener('click', () => {
    if (!menu.hidden) { closeMenu(); return; }
    menu.hidden = false;
    font.setAttribute('aria-expanded', 'true');
    const rect = panel.getBoundingClientRect();
    const width = menu.offsetWidth;
    const left = rect.right + width + 8 < innerWidth ? rect.right + 8 : Math.max(12, rect.left - width - 8);
    menu.style.left = `${left}px`;
    menu.style.top = `${Math.max(12, Math.min(rect.top, innerHeight - menu.offsetHeight - 12))}px`;
    fontSearch.value = '';
    filterFonts('');
    fontSearch.focus({ preventScroll:true });
    const selected = options.find(option => option.dataset.font === (saved[active.dataset.textStyleId]?.fontFamily || ''));
    selected.scrollIntoView({ block: 'nearest' });
  });
  fontList.addEventListener('keydown', event => {
    const index = options.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const visibleOptions = options.filter(option => !option.hidden);
      visibleOptions[(Math.max(0, visibleOptions.indexOf(document.activeElement)) + (event.key === 'ArrowDown' ? 1 : visibleOptions.length - 1)) % visibleOptions.length].focus();
    }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(); font.focus(); }
    if (event.key === 'Tab') closeMenu();
  });
  font.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (menu.hidden) font.click();
      fontSearch.focus();
    }
  });
  let active;
  let editing;
  let editOverlay;
  let editFrame;
  let editFrameObserver;
  let editVisibility;
  let editController;
  function finishInlineEdit(commit) {
    if (!editing) return;
    const node = editing;
    const value = readContent(editOverlay);
    const before = readContent(node);
    const id = node.dataset.textStyleId;
    const hadSaved = typeof savedContent[id] === 'string';
    const beforeLayout = captureBoxLayout(node);
    editController.abort();
    editFrameObserver?.disconnect();
    editFrameObserver = null;
    editOverlay.remove();
    editFrame?.remove();
    editFrame = null;
    node.style.visibility = editVisibility;
    editing = null;
    document.body.classList.remove('text-style-inline-editing');
    if (commit) {
      if (value !== before) {
        applyContent(node, value);
        saveContent(node, value);
        const afterContent = savedContent[id], afterLayout = captureBoxLayout(node);
        const restore = (content, layout, hasSaved) => {
          applyContent(node, content);
          restoreBoxLayout(node, layout);
          if(validTextBoxState(saved[id]))applyBox(node,saved[id]);
          if (hasSaved) savedContent[id] = content; else delete savedContent[id];
          try { window.naiWorkspacePersist(contentKey, JSON.stringify(savedContent)); } catch { /* Keep the restored edit in this tab. */ }
        };
        window.naiEditHistory?.record({ undo: () => restore(before, beforeLayout, hadSaved), redo: () => restore(afterContent, afterLayout, true) });
      }
    }
  }
  document.addEventListener('nai-before-save', () => { finishInlineEdit(true); finishStyleHistory(); });
  function startInlineEdit(node, selectAll = false) {
    close();
    editing = node;
    const rect = node.getBoundingClientRect();
    editVisibility = node.style.visibility;
    editOverlay = node.cloneNode(true);
    const slide = node.closest('.slide');
    const slideTransform = slide && getComputedStyle(slide).transform.match(/^matrix\(([-\d.]+)/);
    const scale = slideTransform ? Math.abs(Number(slideTransform[1])) : slide ? slide.getBoundingClientRect().width / slide.offsetWidth || 1 : 1;
    const computed = getComputedStyle(node);
    const lineHeight = parseFloat(computed.lineHeight);
    const inlineOffset = computed.display === 'inline' && Number.isFinite(lineHeight) ? Math.max(0, (lineHeight * scale - rect.height) / 2) : 0;
    const textProperties = ['font-family','font-size','font-weight','font-style','line-height','letter-spacing','word-spacing','color','text-align','text-transform','text-decoration','text-indent','white-space','text-shadow','word-break','overflow-wrap','hyphens','box-sizing','padding-top','padding-right','padding-bottom','padding-left','border-top-width','border-right-width','border-bottom-width','border-left-width','border-style','border-color','border-top-left-radius','border-top-right-radius','border-bottom-right-radius','border-bottom-left-radius','background-color','background-image','background-origin','background-clip','background-position','background-size','background-repeat'];
    function copyTextStyle(source, clone) {
      const style = getComputedStyle(source);
      if (source === node) {
        const sizeMap = source.computedStyleMap?.();
        ['height','min-height','max-height'].forEach(property => {
          const value = sizeMap?.get(property)?.toString();
          clone.style.removeProperty(property);
          if (value && /^-?(?:\d+\.?\d*|\.\d+)px$/.test(value)) clone.style.setProperty(property, `${parseFloat(value) * scale}px`);
          else if (!sizeMap) {
            const inline = source.style.getPropertyValue(property);
            if (inline && /^-?(?:\d+\.?\d*|\.\d+)px$/.test(inline)) clone.style.setProperty(property, `${parseFloat(inline) * scale}px`);
          }
        });
      }
      textProperties.forEach(property => {
        let value = style.getPropertyValue(property);
        if (property === 'font-size' || property === 'line-height' || property === 'letter-spacing' || property === 'word-spacing' || property === 'text-indent' || property.startsWith('padding-') || property.startsWith('border-') && property.endsWith('-width') || property.endsWith('-radius')) {
          value = value.replace(/(-?(?:\d+\.?\d*|\.\d+))px/g, (_, number) => `${Number(number) * scale}px`);
        }
        clone.style.setProperty(property, value);
      });
      [...source.children].forEach((child, index) => { if (clone.children[index]) copyTextStyle(child, clone.children[index]); });
    }
    copyTextStyle(node, editOverlay);
    editOverlay.removeAttribute('id');
    editOverlay.classList.remove('text-style-active','layout-style-active','layout-style-frame-active','layout-style-multi-frame-active');
    ['data-text-style-id','data-layout-style-id','data-image-style-id'].forEach(attribute => editOverlay.removeAttribute(attribute));
    editOverlay.querySelectorAll('[id], [data-text-style-id], [data-layout-style-id], [data-image-style-id]').forEach(child => {
      if (child.hasAttribute('data-text-style-id')) { child.dataset.textStyleLock = 'true'; child.contentEditable = 'false'; }
      child.removeAttribute('id');
      child.removeAttribute('data-text-style-id');
      child.removeAttribute('data-layout-style-id');
      child.removeAttribute('data-image-style-id');
    });
    const authoredWidth = node.computedStyleMap?.().get('width')?.toString();
    const intrinsicWidth = authoredWidth === 'max-content';
    Object.assign(editOverlay.style, { position: 'fixed', left: `${rect.left}px`, top: `${rect.top - inlineOffset}px`, width: intrinsicWidth ? 'max-content' : `${rect.width}px`, minWidth: intrinsicWidth ? '0' : `${rect.width}px`, maxWidth: intrinsicWidth ? 'none' : `${rect.width}px`, minHeight: `${rect.height}px`, margin: '0', zIndex: '10000', transform: 'none', translate: 'none', scale: 'none', rotate: 'none', boxSizing: 'border-box', outline: 'none', visibility: 'visible' });
    const box = boxState(node);
    if (box) {
      editOverlay.style.width = box.textBoxMode === 'autoWidth' ? 'max-content' : `${rect.width}px`;
      editOverlay.style.minWidth = box.textBoxMode === 'autoWidth' ? '0' : `${rect.width}px`;
      editOverlay.style.maxWidth = box.textBoxMode === 'autoWidth' ? 'none' : `${rect.width}px`;
      editOverlay.style.height = box.textBoxMode === 'fixed' ? `${rect.height}px` : 'auto';
      editOverlay.style.minHeight = box.textBoxMode === 'fixed' ? `${rect.height}px` : '0';
      editOverlay.style.maxHeight = box.textBoxMode === 'fixed' ? `${rect.height}px` : 'none';
      editOverlay.style.whiteSpace = box.textBoxMode === 'autoWidth' ? 'pre' : 'pre-wrap';
    }
    editOverlay.contentEditable = 'plaintext-only';
    document.body.append(editOverlay);
    editFrame = document.createElement('div');
    editFrame.className = 'text-style-edit-frame';
    editFrame.setAttribute('aria-hidden', 'true');
    Object.assign(editFrame.style, { position: 'fixed', zIndex: '10001', boxSizing: 'border-box', outline: '1px solid #4fa4d2', outlineOffset: '1px', border: '0', borderRadius: '0', pointerEvents: 'none' });
    const updateEditFrame = () => {
      if (!editOverlay?.isConnected || !editFrame?.isConnected) return;
      const bounds = editOverlay.getBoundingClientRect();
      Object.assign(editFrame.style, { left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px`, height: `${bounds.height}px` });
    };
    document.body.append(editFrame);
    updateEditFrame();
    if (typeof ResizeObserver === 'function') {
      editFrameObserver = new ResizeObserver(updateEditFrame);
      editFrameObserver.observe(editOverlay);
    }
    document.body.classList.add('text-style-inline-editing');
    node.style.visibility = 'hidden';
    editController = new AbortController();
    const options = { signal: editController.signal };
    editOverlay.focus();
    if (selectAll) {
      const selection = getSelection(), range = document.createRange();
      range.selectNodeContents(editOverlay);
      selection.removeAllRanges(); selection.addRange(range);
    }
    editOverlay.addEventListener('focusout', event => {
      if (event.relatedTarget && !editOverlay.contains(event.relatedTarget)) finishInlineEdit(true);
    }, options);
    editOverlay.addEventListener('keydown', event => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finishInlineEdit(true); }
    }, options);
    editOverlay.addEventListener('paste', event => {
      event.preventDefault();
      const selection = getSelection();
      if (!selection?.rangeCount) return;
      selection.deleteFromDocument();
      const text = document.createTextNode(event.clipboardData.getData('text/plain').slice(0, 4000));
      selection.getRangeAt(0).insertNode(text);
      selection.collapseToEnd();
    }, options);
    editOverlay.addEventListener('input', () => {
      if (readContent(editOverlay).length > 4000) editOverlay.textContent = readContent(editOverlay).slice(0, 4000);
    }, options);
  }
  function close() {
    clearTimeout(clickTimer); clickTimer = null;
    if (editing) finishInlineEdit(true);
    finishStyleHistory();
    closeMenu();
    if (panel.contains(document.activeElement)) document.activeElement.blur();
    active?.classList.remove('text-style-active');
    panel.hidden = true;
    active = null;
    window.dispatchEvent(new Event('nai-text-selection-change'));
  }
  window.naiTextStyleEditor = {
    get selectedNode() { return active || editing || null; },
    finishHistory:finishStyleHistory,
    edit(node, selectAll = false) { if (!originals.has(node)) registerTextNode(node, node.closest('.slide')); startInlineEdit(node, selectAll); window.dispatchEvent(new Event('nai-text-selection-change')); },
    close,
    boxState,
    setBoxSizing,
    restoreBoxState,
    isAutoWidth: authoredAutoWidth,
    inferBoxMode: inferredTextBoxMode,
    nextBoxMode: nextTextBoxMode,
    persistBoxSizing() { try { window.naiWorkspacePersist(key, JSON.stringify(saved)); } catch { /* Keep the edit in this tab. */ } }
  };
  function refresh() {
    const style = saved[active.dataset.textStyleId] || {};
    const original = defaults.get(active);
    const family = effectiveFontFamily(style.fontFamily, original.family);
    const choices = fontWeightChoices(family, original.weight);
    options[0].textContent = `원래 폰트 (${defaults.get(active).family})`;
    fontValue.textContent = family;
    options.forEach(option => option.setAttribute('aria-selected', String(option.dataset.font === (style.fontFamily || ''))));
    weight.replaceChildren(...(choices.originalAvailable ? [new Option(original.weight === '400' ? 'Regular' : `원래 굵기 (${original.weight})`, '')] : []), ...choices.allowed.filter(value => !(value === '400' && original.weight === '400')).map(value => new Option(`${weightNames[weights.indexOf(value)]} · ${value}`, value)));
    weight.value = original.weight === '400' && style.fontWeight === '400' ? '' : choices.allowed.includes(style.fontWeight) ? style.fontWeight : choices.originalAvailable ? '' : effectiveFontWeight(family, style.fontWeight, original.weight);
    alignment.value = style.textAlign || '';
    const inferredMode = validTextBoxState(style) ? style.textBoxMode : inferredTextBoxMode(active);
    boxModeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.textBoxMode === inferredMode)));
    const computed = getComputedStyle(active);
    const actualAlignment = computed.textAlign === 'start' ? (computed.direction === 'rtl' ? 'right' : 'left') : computed.textAlign === 'end' ? (computed.direction === 'rtl' ? 'left' : 'right') : computed.textAlign;
    alignment.querySelectorAll('[data-align-value]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.alignValue === '' ? !style.textAlign : button.dataset.alignValue === actualAlignment)));
    panel.querySelector('[data-text-bold]').setAttribute('aria-pressed', String(Number(computed.fontWeight) >= 600));
    panel.querySelector('[data-text-bold]').disabled = !!familyWeights[family] && !familyWeights[family].includes('700');
    panel.querySelector('[data-text-italic]').setAttribute('aria-pressed', String(computed.fontStyle === 'italic'));
    const decorations = decorationLines(computed.textDecorationLine || computed.textDecoration);
    panel.querySelector('[data-text-underline]').setAttribute('aria-pressed', String(decorations.split(' ').includes('underline')));
    panel.querySelector('[data-text-strike]').setAttribute('aria-pressed', String(decorations.split(' ').includes('line-through')));
    size.value = parseFloat(computed.fontSize);
    sizePreset.value = '';
    spacing.value = Number(((parseFloat(computed.letterSpacing) || 0) / parseFloat(computed.fontSize) * 100).toFixed(2));
    spacingScrub.setAttribute('aria-valuenow', String(scrubRangeValue(Number(spacing.value), -100, 1000)));
    spacingScrub.title = `자간 ${spacing.value}% · 드래그하거나 화살표 키로 조절`;
    const ratio = parseFloat(computed.lineHeight) / parseFloat(computed.fontSize);
    leading.value = Number.isFinite(ratio) ? Number((ratio * 100).toFixed(2)) : '';
    leadingScrub.setAttribute('aria-valuenow', String(scrubRangeValue(Number(leading.value || 120), 50, 400)));
    leadingScrub.title = `줄 간격 ${leading.value || '자동'}% · 드래그하거나 화살표 키로 조절`;
    const rgb = getComputedStyle(active).color.match(/[\d.]+/g).slice(0, 3);
    color.value = '#' + rgb.map(value => Math.round(Number(value)).toString(16).padStart(2, '0')).join('');
    hex.value = color.value;
    hex.setCustomValidity('');
  }
  function persist() {
    try { window.naiWorkspacePersist(key, JSON.stringify(saved)); status.textContent = ''; }
    catch { status.textContent = '저장하지 못했습니다. 다시 시도해 주세요.'; }
  }
  let activeScrub = null;
  function update(property, value) {
    if (!active) return;
    const id = active.dataset.textStyleId;
    if (saved[id]?.[property] === value || (value === '' && saved[id]?.[property] == null)) return;
    if (property === 'textAlign') {
      const current = getComputedStyle(active).textAlign;
      if (current === value || (current === 'start' && value === 'left') || (current === 'end' && value === 'right')) return;
    }
    if (!pendingStyleHistory) pendingStyleHistory = { node: active, id, hadSaved: Object.hasOwn(saved, id), before: { ...(saved[id] || {}) } };
    saved[id] = { ...saved[id], [property]: value };
    apply(active, saved[id]);
    persist();
    window.dispatchEvent(new Event('nai-layout-change'));
    if (workspaceEditor) window.naiFloatingPanels?.place(panel, active);
    clearTimeout(styleHistoryTimer);
    if (!activeScrub) styleHistoryTimer = setTimeout(finishStyleHistory, 700);
  }
  let clickTimer;
  function selectText(target, event) {
    close();
    if (!target) return;
    active = target;
    window.dispatchEvent(new Event('nai-text-selection-change'));
    active.classList.add('text-style-active');
    refresh();
    panel.hidden = false;
    if (workspaceEditor) window.naiFloatingPanels?.place(panel, active);
    else {
      const rect = active.getBoundingClientRect();
      panel.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - panel.offsetWidth - 12))}px`;
      const below = rect.bottom + 12;
      panel.style.top = `${Math.max(12, below + panel.offsetHeight < innerHeight - 12 ? below : rect.top - panel.offsetHeight - 12)}px`;
    }
    if (!event.detail) font.focus({ preventScroll: true });
  }
  window.addEventListener('pointerdown', event => {
    if (event.shiftKey) clearTimeout(clickTimer);
    if (editing && !editOverlay.contains(event.target)) finishInlineEdit(true);
  }, true);
  document.addEventListener('click', event => {
    if(event.target.closest?.('.nai-order-tool'))return;
    if (editing && editOverlay.contains(event.target)) { clearTimeout(clickTimer); return; }
    if (editing) finishInlineEdit(true);
    if (panel.contains(event.target)) {
      if (!menu.contains(event.target) && !font.contains(event.target)) closeMenu();
      return;
    }
    clearTimeout(clickTimer);
    const target = event.target instanceof Element ? event.target.closest('[data-text-style-id]') : null;
    if (event.shiftKey) { selectText(target, event); return; }
    clickTimer = setTimeout(() => {
      if (editing) return;
      selectText(target, event);
    }, 220);
  });
  document.addEventListener('dblclick', event => {
    const target = event.target instanceof Element ? event.target.closest('[data-text-style-id]') : null;
    if (!target || panel.contains(event.target) || event.shiftKey) return;
    clearTimeout(clickTimer);
    event.preventDefault();
    event.stopPropagation();
    startInlineEdit(target);
  });
  [[size, 'fontSize', 6, 400], [spacing, 'letterSpacingPercent', -100, 1000], [leading, 'lineHeight', 50, 400]].forEach(([input, property, min, max]) => {
    input.addEventListener('input', () => {
      const value = input.valueAsNumber;
      if (Number.isFinite(value) && value >= min && value <= max) {
        update(property, property === 'lineHeight' ? value / 100 : value);
        if (property === 'fontSize') {
          sizePreset.value = '';
          const computed = getComputedStyle(active);
          spacing.value = Number(((parseFloat(computed.letterSpacing) || 0) / value * 100).toFixed(2));
          spacingScrub.setAttribute('aria-valuenow', String(scrubRangeValue(Number(spacing.value), -100, 1000)));
    spacingScrub.title = `자간 ${spacing.value}% · 드래그하거나 화살표 키로 조절`;
        } else if (property === 'letterSpacingPercent') { spacingScrub.setAttribute('aria-valuenow', String(scrubRangeValue(value, -100, 1000))); spacingScrub.title = `자간 ${value}% · 드래그하거나 화살표 키로 조절`; }
        else { leadingScrub.setAttribute('aria-valuenow', String(scrubRangeValue(value, 50, 400))); leadingScrub.title = `줄 간격 ${value}% · 드래그하거나 화살표 키로 조절`; }
      }
    });
    input.addEventListener('change', () => {
      if (!input.value || !Number.isFinite(input.valueAsNumber) || input.valueAsNumber < min || input.valueAsNumber > max) refresh();
    });
  });
  sizePreset.addEventListener('change', () => { if (sizePreset.value) { size.value = sizePreset.value; sizePreset.value = ''; size.dispatchEvent(new Event('input', { bubbles:true })); finishStyleHistory(); } });
  [[spacingScrub, spacing, 'letterSpacingPercent', -100, 1000], [leadingScrub, leading, 'lineHeight', 50, 400]].forEach(([scrub, input, property, min, max]) => {
    let dragStart = null;
    const setValue = value => {
      const next = scrubRangeValue(value, min, max);
      scrub.setAttribute('aria-valuenow', String(next));
      input.value = String(next);
      input.dispatchEvent(new Event('input', { bubbles:true }));
    };
    scrub.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      finishStyleHistory(); activeScrub = scrub;
      dragStart = { x:event.clientX, value:Number(scrub.getAttribute('aria-valuenow')) };
      scrub.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    });
    scrub.addEventListener('pointermove', event => { if (activeScrub === scrub && dragStart) setValue(dragStart.value + Math.round((event.clientX - dragStart.x) * (event.shiftKey ? 0.1 : 1))); });
    const finish = () => { if (activeScrub === scrub) { activeScrub = null; dragStart = null; finishStyleHistory(); } };
    scrub.addEventListener('pointerup', finish); scrub.addEventListener('pointercancel', finish); scrub.addEventListener('lostpointercapture', finish); scrub.addEventListener('blur', finish);
    scrub.addEventListener('keydown', event => {
      const current = Number(scrub.getAttribute('aria-valuenow'));
      const step = event.shiftKey ? 10 : 1;
      let next = current;
      if (['ArrowLeft','ArrowDown'].includes(event.key)) next -= step;
      else if (['ArrowRight','ArrowUp'].includes(event.key)) next += step;
      else if (event.key === 'PageDown') next -= 10;
      else if (event.key === 'PageUp') next += 10;
      else if (event.key === 'Home') next = min;
      else if (event.key === 'End') next = max;
      else return;
      event.preventDefault();
      if (activeScrub !== scrub) { finishStyleHistory(); activeScrub = scrub; }
      setValue(next);
    });
    scrub.addEventListener('keyup', finish);
  });
  weight.addEventListener('change', () => update('fontWeight', weight.value));
  alignment.querySelectorAll('[data-align-value]').forEach(button => button.addEventListener('click', () => { update('textAlign', button.dataset.alignValue); finishStyleHistory(); refresh(); }));
  panel.querySelector('[data-text-bold]').addEventListener('click', () => { const next = Number(getComputedStyle(active).fontWeight) >= 600 ? '400' : '700'; update('fontWeight', familyWeights[effectiveFontFamily(saved[active.dataset.textStyleId]?.fontFamily, defaults.get(active).family)]?.includes(next) === false ? '400' : next); finishStyleHistory(); refresh(); });
  panel.querySelector('[data-text-italic]').addEventListener('click', () => { update('fontStyle', getComputedStyle(active).fontStyle === 'italic' ? 'normal' : 'italic'); finishStyleHistory(); refresh(); });
  [['[data-text-underline]','underline'],['[data-text-strike]','line-through']].forEach(([selector,line]) => panel.querySelector(selector).addEventListener('click', () => { const current = decorationLines(getComputedStyle(active).textDecorationLine || getComputedStyle(active).textDecoration).split(' ').filter(Boolean); const next = current.includes(line) ? current.filter(value => value !== line) : [...current,line]; update('textDecorationLine', next.join(' ') || 'none'); finishStyleHistory(); refresh(); }));
  panel.querySelector('[data-reset-text-style]').addEventListener('click', () => { if (!active) return; const id = active.dataset.textStyleId; if (!pendingStyleHistory) pendingStyleHistory = { node:active, id, hadSaved:Object.hasOwn(saved,id), before:{ ...(saved[id] || {}) } }; saved[id] = { ...(saved[id] || {}) }; for (const property of typographyProperties) delete saved[id][property]; if (!Object.keys(saved[id]).length) delete saved[id]; apply(active,saved[id]); persist(); finishStyleHistory(); refresh(); closeMenu(); });
  color.addEventListener('input', () => { hex.value = color.value; hex.setCustomValidity(''); update('color', color.value); });
  hex.addEventListener('input', () => {
    const value = hex.value.startsWith('#') ? hex.value : '#' + hex.value;
    const valid = /^#[\da-f]{6}$/i.test(value);
    hex.setCustomValidity(valid ? '' : '6자리 색상 코드를 입력하세요. 예: #e0180a');
    if (valid) { color.value = value; update('color', value); }
  });
  panel.querySelector('#text-style-close').addEventListener('click', close);
  boxModeButtons.forEach(button => button.addEventListener('click', () => {
    if (!active) return;
    const rect = active.getBoundingClientRect(), slide = active.closest('.slide');
    const scale = slide ? slide.getBoundingClientRect().width / (slide.offsetWidth || 1) : 1;
    const before = boxState(active), beforeRect = { left:rect.left, right:rect.right }, mode = button.dataset.textBoxMode;
    const dimensions=textBoxDimensionsForMode(before,rect,scale,mode);
    if (setBoxSizing(active, mode, dimensions.width, dimensions.height) && JSON.stringify(before) !== JSON.stringify(boxState(active))) {
      const after = boxState(active), node = active;
      const afterRect = node.getBoundingClientRect();
      const anchor = window.naiLayoutEditor?.preserveTextAlignmentAnchor?.(node, beforeRect, { left:afterRect.left, right:afterRect.right }, actualTextAlignment(node), scale);
      const restore = (box, layout) => {
        restoreBoxState(node, box);
        if (anchor) window.naiLayoutEditor?.restoreTextAnchor?.(node, layout);
      };
      window.naiEditHistory?.record({ undo: () => restore(before, anchor?.before), redo: () => restore(after, anchor?.after) });
    }
    refresh();
  }));
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { if (!menu.hidden) closeMenu(); else close(); }
    event.stopPropagation();
  });
  panel.addEventListener('change', finishStyleHistory);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
  if (!workspaceEditor) { window.addEventListener('scroll', close, { passive: true }); window.addEventListener('resize', close); }
  document.querySelector('#slide-select').addEventListener('change', close);
  window.addEventListener('storage', event => {
    if (event.key === contentKey) {
      try {
        const value = JSON.parse(event.newValue) || {};
        if (typeof value !== 'object' || Array.isArray(value)) return;
        savedContent = Object.fromEntries(Object.entries(value).filter(([, content]) => typeof content === 'string' && content.length <= 4000));
        nodes.forEach(node => { if (typeof savedContent[node.dataset.textStyleId] === 'string') applyContent(node, savedContent[node.dataset.textStyleId]); });
      } catch { /* Ignore malformed content from another tab. */ }
      return;
    }
    if (event.key !== key) return;
    try {
      const value = JSON.parse(event.newValue) || {};
      if (typeof value !== 'object' || Array.isArray(value)) return;
      saved = value;
      nodes.forEach(node => apply(node, saved[node.dataset.textStyleId]));
      if (active) refresh();
    } catch { /* Ignore malformed storage from another tab. */ }
  });
})();

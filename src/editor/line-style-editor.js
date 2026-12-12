(() => {
  const key = 'nai-line-styles-2027-v1';
  const ns = 'http://www.w3.org/2000/svg';
  const sourceRoot=document.body.classList.contains('editor-view')?(document.querySelector('.document-canvas')||document):document;
  const slides = [...sourceRoot.querySelectorAll('.slide')];
  const entries = [];
  let nextMarkerId = 0;
  const byId = new Map();
  const layers = new Map();
  const addedLayers = new WeakMap();
  const rankedLayers = new WeakMap();
  const addedUiLayers = new Map();
  const rankedUiLayers = new Map();
  let active = null;
  const layoutSelected = new Set();
  let edit = null;
  let drag = null;
  let saved = Object.create(null);
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (value && typeof value === 'object' && !Array.isArray(value)) saved = value;
  } catch { /* Keep line editing available when browser storage is unavailable. */ }

  const styleTag = document.createElement('style');
  styleTag.textContent = `.line-style-overlay{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:30}.line-style-hit{pointer-events:none;stroke:transparent!important;stroke-linecap:round;cursor:move}.line-style-hit.line-style-selected{stroke:transparent!important;stroke-opacity:0!important}.line-style-point{display:none;pointer-events:none;cursor:crosshair}.line-style-panel{position:fixed;z-index:240;top:116px;left:12px;width:min(270px,calc(100vw - 24px));padding:12px;background:#fff;color:#222;border:1px solid #ddd;border-radius:10px;box-shadow:0 8px 28px #0003;font:13px/1.4 Nanum,sans-serif}.line-style-panel[hidden]{display:none}.line-style-panel header,.line-style-panel footer{display:flex;align-items:center;justify-content:space-between;gap:8px}.line-style-panel header strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.line-style-panel label{display:block;margin-top:9px;color:#555;font-size:11px}.line-style-panel input{display:block;width:100%;height:34px;margin-top:4px;border:1px solid #ccc;border-radius:5px;padding:4px 7px;background:#fff;color:#222;font:14px Arial,sans-serif}.line-style-panel .line-style-controls{display:flex;align-items:center;gap:8px}.line-style-panel input[type=color]{width:44px;padding:2px;flex:none}.line-style-panel button{border:1px solid #ddd;border-radius:5px;padding:6px 9px;background:#f3f3f1;color:#222;font:inherit}.line-style-panel output{font-size:10px;color:#666} .line-style-panel footer{margin:0}html[data-layout-editor] .line-style-hit{pointer-events:visibleStroke}html[data-layout-editor] .line-style-point[data-visible=true]{display:block;pointer-events:all}@media print{.line-style-panel,.line-style-hit,.line-style-point{display:none!important}.line-style-overlay{pointer-events:none!important}}`;
  styleTag.textContent += `.line-style-overlay .line-style-hit{stroke:transparent!important}.line-style-overlay rect.line-style-selection{fill:none!important;stroke:#4fa4d2!important;stroke-width:1;vector-effect:non-scaling-stroke;pointer-events:none!important}.line-style-point[data-layout-selected=true]{display:block;pointer-events:none!important}@media print{.line-style-selection,.line-style-point{display:none!important}}`;
  document.head.append(styleTag);
  const panel = document.createElement('aside');
  panel.className = 'line-style-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', '선 편집');
  panel.innerHTML = '<header data-panel-grip><strong>선</strong><button type="button" data-line-close aria-label="닫기">✕</button></header><label class="line-style-color-field">색상<input type="color" data-line-color aria-label="선 색상"></label><section class="line-style-width"><span>두께</span><button type="button" data-line-width-scrub aria-label="두께 조절, 가로로 끌기" title="가로로 끌어 두께 조절"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M3 10h14M3 10l3-3M3 10l3 3m11-3-3-3m3 3-3 3"/></svg></button><input type="number" data-line-width min="0.5" max="30" step="0.5" aria-label="두께 (px)"><span>px</span></section><section class="line-style-choice line-style-dash"><span>선</span><div role="group" aria-label="선 모양"><button type="button" data-line-dash="solid" aria-label="실선" title="실선"><svg viewBox="0 0 36 10" aria-hidden="true"><path d="M3 5H33"/></svg></button><button type="button" data-line-dash="dashed" aria-label="파선" title="파선"><svg viewBox="0 0 36 10" aria-hidden="true"><path d="M3 5H33" stroke-dasharray="7 5"/></svg></button><button type="button" data-line-dash="dotted" aria-label="점선" title="점선"><svg viewBox="0 0 36 10" aria-hidden="true"><path d="M3 5H33" stroke-linecap="round" stroke-dasharray="0.1 5.9"/></svg></button></div></section><section class="line-style-choice"><span>시작</span><div role="group" aria-label="시작 표시"><button type="button" data-line-start="none">없음</button><button type="button" data-line-start="arrow" aria-label="시작 화살표">←</button></div><span>끝</span><div role="group" aria-label="끝 표시"><button type="button" data-line-end="none">없음</button><button type="button" data-line-end="arrow" aria-label="끝 화살표">→</button></div></section><section class="line-style-opacity"><label for="line-style-opacity">불투명도</label><input type="range" id="line-style-opacity" data-line-opacity min="0" max="1" step="0.05"><output data-line-opacity-value></output></section><label class="line-style-cap"><input type="checkbox" data-line-cap> 둥근 끝</label><footer><button type="button" data-line-reset>↺ 초기화</button><output aria-live="polite"></output></footer>';
  document.body.append(panel);
  window.naiFloatingPanels?.register(panel, 'line');
  const color = panel.querySelector('[data-line-color]');
  const width = panel.querySelector('[data-line-width]');
  const widthScrub = panel.querySelector('[data-line-width-scrub]');
  const opacity = panel.querySelector('[data-line-opacity]');
  const opacityValue = panel.querySelector('[data-line-opacity-value]');
  let widthDrag = null;
  const status = panel.querySelector('footer output');
  const snapXGuide=document.createElement('div'), snapYGuide=document.createElement('div');
  snapXGuide.className='layout-snap-guide layout-snap-guide-x'; snapYGuide.className='layout-snap-guide layout-snap-guide-y';
  snapXGuide.dataset.lineSnapGuide=''; snapYGuide.dataset.lineSnapGuide='';
  snapXGuide.hidden=snapYGuide.hidden=true; document.body.append(snapXGuide,snapYGuide);
  function clearSnapGuides() { snapXGuide.hidden=snapYGuide.hidden=true; }
  function paintSnapGuides(matches, slide) {
    clearSnapGuides();
    if (!matches) return;
    const origin=slideOrigin(slide), scale=scaleOf(slide);
    if (matches.x !== null) { snapXGuide.hidden=false; Object.assign(snapXGuide.style,{left:`${origin.left+matches.x*scale}px`,top:`${origin.top}px`,height:`${origin.height}px`}); }
    if (matches.y !== null) { snapYGuide.hidden=false; Object.assign(snapYGuide.style,{left:`${origin.left}px`,top:`${origin.top+matches.y*scale}px`,width:`${origin.width}px`}); }
  }

  function scopeOf(slide) { return slide.dataset.styleScope || (slide.matches('.cover-photo-study') ? 'selected-cover' : `slide-${slides.indexOf(slide) + 1}`); }
  function pathOf(node, slide) {
    const parts = [];
    while (node && node !== slide) {
      let index = 0;
      for (let sibling = node; sibling; sibling = sibling.previousElementSibling) {
        if (sibling.tagName === node.tagName && !sibling.matches('.line-style-overlay,.image-style-frame,.layout-style-box,.layout-style-marquee')) index++;
      }
      parts.unshift(`${node.tagName.toLowerCase()}:${index}`);
      node = node.parentElement;
    }
    return parts.join('/');
  }
  function visibleColor(value) { return typeof value === 'string' && value !== 'none' && !/^(transparent|rgba\([^)]*,\s*0(?:\.0+)?\s*\))$/i.test(value); }
  function isStandaloneEditorCssBox(node, slide = node?.parentElement) {
    if (!node?.matches?.('div[data-editor-id]') || node.parentElement !== slide || !slide?.matches?.('.slide') || node.children.length || node.textContent.trim()) return false;
    const style = getComputedStyle(node);
    if (style.position !== 'absolute' || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0 || !visibleColor(style.backgroundColor)) return false;
    const box = node.getBoundingClientRect(), page = slide.getBoundingClientRect();
    return !!box.width && !!box.height && !(box.width >= page.width * .9 && box.height >= page.height * .9);
  }
  function hasSavedBorderStyle(node, slide, side) {
    const sourceId = node.dataset.editorId || `${scopeOf(slide)}|${pathOf(node, slide)}`;
    return !!clean(saved[`${sourceId}|${side}`]);
  }
  function clean(style) {
    if (!style || typeof style !== 'object' || Array.isArray(style)) return null;
    const out = {};
    if (/^#[\da-f]{6}$/i.test(style.color)) out.color = style.color;
    const stroke = Number(style.width);
    if (Number.isFinite(stroke) && stroke >= .5 && stroke <= 30) out.width = stroke;
    if (Number.isFinite(style.opacity) && style.opacity >= 0 && style.opacity <= 1) out.opacity = style.opacity;
    if (['solid','dashed','dotted'].includes(style.dash)) out.dash = style.dash;
    for (const field of ['start','end']) if (['none','arrow'].includes(style[field])) out[field] = style[field];
    if (['round','butt'].includes(style.cap)) out.cap = style.cap;
    for (const field of ['dx1','dy1','dx2','dy2']) {
      const value = Number(style[field]);
      if (Number.isFinite(value) && value >= -3000 && value <= 3000 && value !== 0) out[field] = value;
    }
    if (style.deleted === true) out.deleted = true;
    return Object.keys(out).length ? out : null;
  }
  function scaleOf(slide) { return slide.offsetWidth ? slide.getBoundingClientRect().width / slide.offsetWidth : 1; }
  function slideOrigin(slide) { return slide.getBoundingClientRect(); }
  function syncLayer(slide, layer = layers.get(slide)) {
    const width=slide.offsetWidth, height=slide.offsetHeight;
    if (layer && width>0 && height>0 && layer.getAttribute('viewBox')!==`0 0 ${width} ${height}`) layer.setAttribute('viewBox',`0 0 ${width} ${height}`);
  }
  function syncRenderLayers(entry) {
    const render=entry.render;
    syncLayer(entry.slide,render.contentLayer);
    if(render.uiLayer!==render.contentLayer)syncLayer(entry.slide,render.uiLayer);
    if(render.rankedLayer)syncLayer(entry.slide,render.rankedLayer);
    if(render.rankedUiLayer)syncLayer(entry.slide,render.rankedUiLayer);
  }
  function addedLineRoot(entry) {
    const root=entry.source.closest('svg[data-added-element-id]');
    return root?.parentElement===entry.slide?root:null;
  }
  function uiLayerFor(slide) {
    let ui=addedUiLayers.get(slide);
    if(!ui){
      ui=document.createElementNS(ns,'svg');ui.classList.add('line-style-overlay','line-style-added-ui');
      ui.setAttribute('viewBox',`0 0 ${slide.offsetWidth||1123} ${slide.offsetHeight||794}`);
      Object.assign(ui.style,{position:'absolute',inset:'0px',width:'100%',height:'100%',overflow:'visible',pointerEvents:'none',zIndex:'10001'});
      slide.append(ui);addedUiLayers.set(slide,ui);
    }
    return ui;
  }
  function rankedUiLayerFor(slide) {
    let value=rankedUiLayers.get(slide);
    if(!value){const layer=document.createElementNS(ns,'svg');layer.classList.add('line-style-overlay','line-style-ranked-ui');layer.dataset.naiLineOrderUi='';layer.setAttribute('viewBox',`0 0 ${slide.offsetWidth||1123} ${slide.offsetHeight||794}`);Object.assign(layer.style,{position:'absolute',inset:'0px',width:'100%',height:'100%',overflow:'visible',pointerEvents:'none',zIndex:'10001'});slide.append(layer);value={layer,entries:new Set()};rankedUiLayers.set(slide,value);}
    return value;
  }
  function orderNodeForLayout(entry) {
    const added=addedLineRoot(entry);if(added)return added;
    if(entry.kind==='hr'&&entry.source.parentElement===entry.slide)return entry.source;
    if(entry.kind==='svg'){
      const root=entry.source.closest('svg'),paint=root?[...root.querySelectorAll('line,rect,circle,ellipse,path,polygon,polyline,text,use,image,foreignObject')].filter(node=>!node.closest('defs,title,desc,metadata')).length:0;
      if(root?.parentElement===entry.slide&&paint===1&&root.querySelector('line')===entry.source)return root;
    }
    return null;
  }
  function orderRankForLayout(entry) {
    const owner=orderNodeForLayout(entry),savedRank=owner&&window.naiLayoutEditor?.stackOrderForNode?.(owner);
    if(savedRank!==undefined)return savedRank;
    const layer=entry.render?.rankedLayer||entry.render?.contentLayer||owner,z=layer?getComputedStyle(layer).zIndex:'auto';
    return z==='auto'?0:Number(z);
  }
  function paintNodeForLayout(entry) {
    const owner=orderNodeForLayout(entry);
    return owner&&owner!==addedLineRoot(entry)?entry.render?.rankedLayer||owner:owner;
  }
  function effectiveLayerZ(entry, owner, rank) {
    if(rank!==undefined)return String(rank);
    const style=clean(saved[entry.id]);
    if(style&&!style.deleted)return getComputedStyle(layers.get(entry.slide)).zIndex;
    return getComputedStyle(owner).zIndex;
  }
  function setProjectionZ(layer, effectiveZ) {
    layer.style.setProperty('z-index',effectiveZ,'important');
  }
  function lineVisualVisible(style, independent, ranked, projectableSource, layoutVisible) {
    return !!((style&&!style.deleted)||independent||ranked||projectableSource)&&!style?.deleted&&layoutVisible;
  }
  function renderLayers(entry) {
    const root=addedLineRoot(entry);
    if(!root)return{content:layers.get(entry.slide),ui:layers.get(entry.slide),root:null};
    let content=addedLayers.get(root);
    if(!content){
      content=document.createElementNS(ns,'svg');
      content.classList.add('line-style-overlay','line-style-added-overlay');
      content.dataset.naiAddedLineLayer='';
      content.setAttribute('viewBox',`0 0 ${entry.slide.offsetWidth||1123} ${entry.slide.offsetHeight||794}`);
      Object.assign(content.style,{position:'absolute',inset:'0px',width:'100%',height:'100%',overflow:'visible',pointerEvents:'none',zIndex:getComputedStyle(root).zIndex});
      root.after(content);
      addedLayers.set(root,content);
    }
    const ui=uiLayerFor(entry.slide);
    return{content,ui,root};
  }
  function elementLine(entry) {
    const { source, slide, kind, side } = entry;
    const scale = scaleOf(slide), origin = slideOrigin(slide), rect = source.getBoundingClientRect();
    const translate = source.matches('.v2-network-lane li') ? getComputedStyle(source).translate.match(/-?[\d.]+px/g)?.map(parseFloat) : null;
    const dx = translate ? translate[0] - entry.baseTranslate[0] : 0, dy = translate ? translate[1] - entry.baseTranslate[1] : 0;
    const left = (rect.left - origin.left) / scale - dx, top = (rect.top - origin.top) / scale - dy;
    if (kind === 'svg') {
      const matrix = source.getScreenCTM();
      if (!matrix) return { x1:left,y1:top,x2:left+rect.width/scale,y2:top+rect.height/scale };
      const point = (x, y) => ({ x: (matrix.a*x + matrix.c*y + matrix.e - origin.left) / scale, y: (matrix.b*x + matrix.d*y + matrix.f - origin.top) / scale });
      const a = point(Number(source.getAttribute('x1')), Number(source.getAttribute('y1')));
      const b = point(Number(source.getAttribute('x2')), Number(source.getAttribute('y2')));
      return { x1:a.x,y1:a.y,x2:b.x,y2:b.y };
    }
    if (kind === 'hr') return { x1:left, y1:top+rect.height/scale/2, x2:left+rect.width/scale, y2:top+rect.height/scale/2 };
    const w = rect.width/scale, h = rect.height/scale, half = entry.baseWidth/2;
    if (side === 'top') return { x1:left,y1:top+half,x2:left+w,y2:top+half };
    if (side === 'bottom') return { x1:left,y1:top+h-half,x2:left+w,y2:top+h-half };
    if (side === 'left') return { x1:left+half,y1:top,x2:left+half,y2:top+h };
    return { x1:left+w-half,y1:top,x2:left+w-half,y2:top+h };
  }
  function currentLine(entry, style = clean(saved[entry.id])) {
    const base = elementLine(entry), s = style || {};
    return { x1:base.x1+(s.dx1||0), y1:base.y1+(s.dy1||0), x2:base.x2+(s.dx2||0), y2:base.y2+(s.dy2||0) };
  }
  function moveGeometry(start, point, dx, dy, shift, axis) {
    if (!point && shift) {
      if (!axis) axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (axis === 'x') dy = 0; else dx = 0;
    } else if (!shift) axis = null;
    const next = { ...start };
    if (point) {
      const first = point === 'start';
      const moving = first ? {x:next.x1+dx,y:next.y1+dy} : {x:next.x2+dx,y:next.y2+dy};
      const fixed = first ? {x:next.x2,y:next.y2} : {x:next.x1,y:next.y1};
      if (shift) {
        const length = Math.hypot(moving.x-fixed.x,moving.y-fixed.y);
        const angle = Math.atan2(moving.y-fixed.y,moving.x-fixed.x);
        const snapped = Math.round(angle/(Math.PI/4))*(Math.PI/4);
        moving.x = fixed.x + Math.cos(snapped)*length;
        moving.y = fixed.y + Math.sin(snapped)*length;
      }
      if (first) { next.x1=moving.x; next.y1=moving.y; } else { next.x2=moving.x; next.y2=moving.y; }
    } else { next.x1+=dx; next.y1+=dy; next.x2+=dx; next.y2+=dy; }
    return { geometry:next, axis };
  }
  function snapGeometry(geometry, point, targets, scale, slide, lockedAxis, angleLocked = false) {
    const xs = point ? [geometry[point === 'start' ? 'x1' : 'x2']] : [geometry.x1, (geometry.x1 + geometry.x2) / 2, geometry.x2];
    const ys = point ? [geometry[point === 'start' ? 'y1' : 'y2']] : [geometry.y1, (geometry.y1 + geometry.y2) / 2, geometry.y2];
    const fixed = point ? (point === 'start' ? {x:geometry.x2,y:geometry.y2} : {x:geometry.x1,y:geometry.y1}) : null;
    const xTargets = [0, slide.offsetWidth / 2, slide.offsetWidth, ...(fixed ? [fixed.x] : []), ...targets.flatMap(rect => [rect.left, (rect.left + rect.right) / 2, rect.right])];
    const yTargets = [0, slide.offsetHeight / 2, slide.offsetHeight, ...(fixed ? [fixed.y] : []), ...targets.flatMap(rect => [rect.top, (rect.top + rect.bottom) / 2, rect.bottom])];
    const nearest = (anchors, values) => {
      let best = null;
      for (const anchor of anchors) for (const target of values) {
        const delta = target - anchor;
        if (Math.abs(delta) <= 10 / scale && (best === null || Math.abs(delta) < Math.abs(best.delta))) best = {delta,target};
      }
      return best;
    };
    if (point && angleLocked) {
      const suffix = point === 'start' ? '1' : '2';
      const dx = geometry[`x${suffix}`] - fixed.x, dy = geometry[`y${suffix}`] - fixed.y;
      const length = Math.hypot(dx, dy);
      if (!Number.isFinite(length) || length <= Number.EPSILON) return {geometry,matches:{x:null,y:null}};
      const ux = dx / length, uy = dy / length;
      const tolerance = 10 / (Number.isFinite(scale) && scale > 0 ? scale : 1);
      let best = null;
      const consider = (target, origin, direction) => {
        if (Math.abs(direction) <= Number.EPSILON) return;
        const distance = (target - origin) / direction - length;
        const along = length + distance;
        if (!Number.isFinite(along) || along < 0 || Math.abs(distance) > tolerance) return;
        if (!best || Math.abs(distance) < Math.abs(best.distance)) best = {along,distance};
      };
      xTargets.forEach(target => consider(target, fixed.x, ux));
      yTargets.forEach(target => consider(target, fixed.y, uy));
      if (!best) return {geometry,matches:{x:null,y:null}};
      const x = fixed.x + ux * best.along, y = fixed.y + uy * best.along;
      geometry[`x${suffix}`] = x; geometry[`y${suffix}`] = y;
      const matchingTarget = (origin, direction, values) => Math.abs(direction) <= Number.EPSILON ? null : values.find(target => Math.abs((target-origin)/direction-best.along) <= 1e-7) ?? null;
      return {geometry,matches:{x:matchingTarget(fixed.x,ux,xTargets),y:matchingTarget(fixed.y,uy,yTargets)}};
    }
    const matchX = lockedAxis === 'y' ? null : nearest(xs, xTargets);
    const matchY = lockedAxis === 'x' ? null : nearest(ys, yTargets);
    const dx = matchX?.delta || 0, dy = matchY?.delta || 0;
    if (point) {
      const suffix = point === 'start' ? '1' : '2';
      geometry[`x${suffix}`] += dx; geometry[`y${suffix}`] += dy;
    } else {
      geometry.x1 += dx; geometry.x2 += dx; geometry.y1 += dy; geometry.y2 += dy;
    }
    return {geometry, matches:{x:matchX?.target ?? null,y:matchY?.target ?? null}};
  }
  function hideOriginal(entry, hidden) {
    const { source } = entry;
    if (entry.kind === 'border') {
      const property = `border-${entry.side}-color`;
      if (hidden) {
        const value = source.style.getPropertyValue(property), priority = source.style.getPropertyPriority(property);
        const owned = entry.hiddenOriginal;
        if (!owned || value !== owned.appliedValue || priority !== owned.appliedPriority) {
          const authored = !owned && !value && !priority && entry.original.value ? entry.original : { value, priority };
          entry.hiddenOriginal = { value: authored.value, priority: authored.priority, appliedValue: 'transparent', appliedPriority: 'important' };
        }
        source.style.setProperty(property, entry.hiddenOriginal.appliedValue, entry.hiddenOriginal.appliedPriority);
      } else if (entry.hiddenOriginal) {
        const owned = entry.hiddenOriginal;
        if (source.style.getPropertyValue(property) === owned.appliedValue && source.style.getPropertyPriority(property) === owned.appliedPriority) {
          if (owned.value) source.style.setProperty(property, owned.value, owned.priority);
          else source.style.removeProperty(property);
        }
        entry.hiddenOriginal = null;
      }
    } else if (entry.kind === 'hr') {
      if (hidden) {
        const value=source.style.getPropertyValue('visibility'),priority=source.style.getPropertyPriority('visibility'),owned=entry.hiddenOriginal;
        if(!owned||value!==owned.appliedValue||priority!==owned.appliedPriority){
          const authored=!owned&&!value&&!priority&&entry.original.value?entry.original:{value,priority};
          entry.hiddenOriginal={value:authored.value,priority:authored.priority,visible:!entry.sourceAuthoredHidden&&!authoredVisibilityHidden(source),appliedValue:'hidden',appliedPriority:'important'};
        }
        source.style.setProperty('visibility',entry.hiddenOriginal.appliedValue,entry.hiddenOriginal.appliedPriority);
      } else if(entry.hiddenOriginal){
        const owned=entry.hiddenOriginal;
        if(source.style.getPropertyValue('visibility')===owned.appliedValue&&source.style.getPropertyPriority('visibility')===owned.appliedPriority){
          if(owned.value)source.style.setProperty('visibility',owned.value,owned.priority);else source.style.removeProperty('visibility');
        }
        entry.hiddenOriginal=null;
      } else if(entry.original.value) source.style.setProperty('visibility',entry.original.value,entry.original.priority);
      else source.style.removeProperty('visibility');
    } else {
      if (hidden) source.style.setProperty('stroke', 'transparent', 'important');
      else if (entry.original.value) source.style.setProperty('stroke', entry.original.value, entry.original.priority);
      else source.style.removeProperty('stroke');
    }
  }
  function restoreOwnedInline(node,property,owned) {
    if(!node||!owned||node.style.getPropertyValue(property)!==owned.appliedValue||node.style.getPropertyPriority(property)!==owned.appliedPriority)return;
    if(owned.value)node.style.setProperty(property,owned.value,owned.priority);else node.style.removeProperty(property);
  }
  function restoreRankedSource(entry) {
    if(entry.hiddenPointer){restoreOwnedInline(entry.source,'pointer-events',{...entry.hiddenPointer,appliedValue:'none',appliedPriority:'important'});entry.hiddenPointer=null;}
    if(entry.hiddenOwner){restoreOwnedInline(entry.hiddenOwner.node,'visibility',entry.hiddenOwner);entry.hiddenOwner=null;}
  }
  function releaseRanked(entry) {
    entry.render?.rankedLayer?.remove();rankedLayers.delete(entry);
    const ui=rankedUiLayers.get(entry.slide);if(ui){ui.entries.delete(entry);if(!ui.entries.size){ui.layer.remove();rankedUiLayers.delete(entry.slide);}}
    if(entry.render){entry.render.rankedLayer=null;entry.render.rankedUiLayer=null;}
    restoreRankedSource(entry);
  }
  function releaseAddedUiLayer(slide, removed) {
    if(entries.some(entry=>entry.slide===slide&&!removed.has(entry)&&entry.render?.addedRoot))return;
    addedUiLayers.get(slide)?.remove();addedUiLayers.delete(slide);
  }
  function paint(entry) {
    if (!entry.source.isConnected) return;
    const orderNode=orderNodeForLayout(entry),rank=window.naiLayoutEditor?.stackOrderForNode?.(orderNode);
    const ranked=!!orderNode&&rank!==undefined;
    const projectableSource=!!orderNode&&orderNode!==addedLineRoot(entry);
    if(projectableSource&&entry.kind==='svg'){
      if(!entry.hiddenPointer)entry.hiddenPointer={value:entry.source.style.getPropertyValue('pointer-events'),priority:entry.source.style.getPropertyPriority('pointer-events')};
      entry.source.style.setProperty('pointer-events','none','important');
    }
    if(projectableSource){
      let layer=rankedLayers.get(entry);
      if(!layer){layer=document.createElementNS(ns,'svg');layer.classList.add('line-style-overlay','line-style-ranked-line-layer');layer.dataset.naiRankedLineLayer='';layer.setAttribute('viewBox',`0 0 ${entry.slide.offsetWidth||1123} ${entry.slide.offsetHeight||794}`);Object.assign(layer.style,{position:'absolute',inset:'0px',width:'100%',height:'100%',overflow:'visible',pointerEvents:'none'});orderNode.after(layer);rankedLayers.set(entry,layer);}
      const effectiveZ=effectiveLayerZ(entry,orderNode,rank);
      setProjectionZ(layer,effectiveZ);
      if(entry.render.visual.parentNode!==layer)layer.append(entry.render.visual,entry.render.hit);
      entry.render.rankedLayer=layer;
      const ui=rankedUiLayerFor(entry.slide);ui.entries.add(entry);
      if(entry.render.selection.parentNode!==ui.layer)ui.layer.append(entry.render.selection,...entry.render.points);
      entry.render.rankedUiLayer=ui.layer;
      if(entry.kind==='svg'){
        const owner=orderNode;if(!entry.hiddenOwner)entry.hiddenOwner={node:owner,value:owner.style.getPropertyValue('visibility'),priority:owner.style.getPropertyPriority('visibility'),visible:!authoredVisibilityHidden(owner),appliedValue:'hidden',appliedPriority:'important'};
        owner.style.setProperty('visibility',entry.hiddenOwner.appliedValue,entry.hiddenOwner.appliedPriority);
      }
    }else if(entry.render.rankedLayer){
      if(entry.render.visual.parentNode!==entry.render.contentLayer)entry.render.contentLayer.append(entry.render.visual,entry.render.hit);
      if(entry.render.selection.parentNode!==entry.render.uiLayer)entry.render.uiLayer.append(entry.render.selection,...entry.render.points);
      releaseRanked(entry);
    }
    if(!projectableSource&&entry.hiddenPointer){const own=entry.hiddenPointer;if(entry.source.style.getPropertyValue('pointer-events')==='none'&&entry.source.style.getPropertyPriority('pointer-events')==='important'){if(own.value)entry.source.style.setProperty('pointer-events',own.value,own.priority);else entry.source.style.removeProperty('pointer-events');}entry.hiddenPointer=null;}
    if(addedLineRoot(entry)&&rank!==undefined)entry.render.contentLayer.style.setProperty('z-index',String(rank),'important');
    if(entry.render.markerDefs.parentNode!==entry.render.visual.parentNode)entry.render.visual.parentNode?.prepend(entry.render.markerDefs);
    syncRenderLayers(entry);
    const style = clean(saved[entry.id]);
    const independent = entry.kind === 'border' && entry.source.matches('.v2-network-lane li');
    hideOriginal(entry, !!style || independent || ranked || projectableSource);
    const geo = currentLine(entry, style);
    const { visual, hit, selection, points } = entry.render;
    const colorValue = style?.color || entry.baseColor;
    const strokeWidth = style?.width || entry.baseWidth;
    for (const line of [visual, hit]) {
      line.setAttribute('x1', geo.x1); line.setAttribute('y1', geo.y1);
      line.setAttribute('x2', geo.x2); line.setAttribute('y2', geo.y2);
    }
    visual.setAttribute('stroke', colorValue);
    visual.setAttribute('stroke-width', strokeWidth);
    const sourceStyle=getComputedStyle(entry.source);
    const dash=style?.dash==='dashed'?'8 5':style?.dash==='dotted'?'1 4':style?.dash==='solid'?'none':sourceStyle.strokeDasharray;
    visual.setAttribute('stroke-dasharray',dash);
    visual.setAttribute('stroke-dashoffset',sourceStyle.strokeDashoffset);
    visual.setAttribute('opacity',String(style?.opacity??(Number(sourceStyle.opacity)||1)));
    visual.setAttribute('stroke-linecap',style?.cap||sourceStyle.strokeLinecap);
    const markerId=`nai-line-arrow-${entry.markerId}`;
    visual.setAttribute('marker-start',style?.start?(style.start==='arrow'?`url(#${markerId}-start)`:'none'):sourceStyle.markerStart);
    visual.setAttribute('marker-end',style?.end?(style.end==='arrow'?`url(#${markerId}-end)`:'none'):sourceStyle.markerEnd);
    entry.render.markerDefs.querySelectorAll('path').forEach(path=>path.setAttribute('fill',colorValue));
    const layoutVisible=visibleForLayout(entry);
    visual.setAttribute('visibility', lineVisualVisible(style,independent,ranked,projectableSource,layoutVisible) ? 'visible' : 'hidden');
    hit.setAttribute('stroke-width', Math.max(14 / (scaleOf(entry.slide) || 1), strokeWidth + 8));
    hit.setAttribute('visibility', style?.deleted||!layoutVisible ? 'hidden' : 'visible');
    hit.classList.toggle('line-style-selected',layoutSelected.has(entry.id)&&!style?.deleted);
    const selected = (layoutSelected.has(entry.id)||active===entry) && !style?.deleted;
    const scale=scaleOf(entry.slide),pad=(Number(style?.width)||entry.baseWidth)/2+.5/scale;
    selection.setAttribute('visibility',selected?'visible':'hidden');
    if(selected){selection.setAttribute('x',Math.min(geo.x1,geo.x2)-pad);selection.setAttribute('y',Math.min(geo.y1,geo.y2)-pad);selection.setAttribute('width',Math.abs(geo.x2-geo.x1)+pad*2);selection.setAttribute('height',Math.abs(geo.y2-geo.y1)+pad*2);}
    const editing = active === entry && !style?.deleted && document.documentElement.hasAttribute('data-layout-editor');
    const layoutPoint = layoutSelected.has(entry.id) && !editing && !style?.deleted;
    points.forEach((point, i) => {
      point.setAttribute('cx', i ? geo.x2 : geo.x1);
      point.setAttribute('cy', i ? geo.y2 : geo.y1);
      point.dataset.visible = String(editing || layoutPoint);
      point.dataset.layoutSelected = String(layoutPoint);
      point.setAttribute('r', layoutPoint ? 4 / (scaleOf(entry.slide) || 1) : 6);
      point.setAttribute('fill', layoutPoint ? '#4fa4d2' : '#fff');
      point.setAttribute('stroke', layoutPoint ? '#4fa4d2' : '#ef685a');
      point.setAttribute('visibility', editing || layoutPoint ? 'visible' : 'hidden');
    });
  }
  function paintSlide(slide) { entries.filter(entry => entry.slide === slide).forEach(paint); }
  function registerTree(root) {
    const slide = root.closest('.slide');
    if (!slide) return;
    const nodes = [root, ...root.querySelectorAll('*')];
    nodes.forEach(node => {
      if (node.matches('hr') && !node.closest('button,.model-controls,table,.icon-definitions')) {
        const css = getComputedStyle(node), width = Math.max(parseFloat(css.borderTopWidth) || 0, parseFloat(css.borderBottomWidth) || 0);
        register(slide, node, 'hr', '', css.borderTopColor || css.borderBottomColor, width);
      } else if (node.matches('svg line') && !node.closest('.line-style-overlay,.icon,.icon-definitions,button,.model-controls')) {
        const css = getComputedStyle(node); register(slide, node, 'svg', '', css.stroke, parseFloat(css.strokeWidth));
      } else if (!(node instanceof SVGElement) && !node.matches('hr,button,input,select,textarea,table,thead,tbody,tfoot,tr,td,th,.image-style-frame,.image-style-panel,.line-style-panel,.layout-style-bar,.layout-style-box,.layout-style-marquee,.icon-definitions,.model-controls') && !node.closest('table,button,.model-controls,.icon-definitions,.image-style-frame,.line-style-overlay')) {
        const css = getComputedStyle(node);
        if (css.borderRadius.includes('%')) return;
        const standaloneBox = isStandaloneEditorCssBox(node, slide);
        for (const side of ['top','right','bottom','left']) {
          if (standaloneBox && !hasSavedBorderStyle(node, slide, side)) continue;
          const capital = side[0].toUpperCase() + side.slice(1), width = parseFloat(css[`border${capital}Width`]), style = css[`border${capital}Style`], colorValue = css[`border${capital}Color`];
          if (style !== 'none' && width >= .5 && width <= 30) register(slide, node, 'border', side, colorValue, width);
        }
      }
    });
  }
  function unregisterRoot(root) {
    const removed = entries.filter(entry => root.contains(entry.source));
    if (active && removed.includes(active)) close();
    removed.forEach(entry => {
      hideOriginal(entry, false);
      releaseRanked(entry);
      [entry.render?.visual, entry.render?.hit, entry.render?.selection, entry.render?.markerDefs, ...(entry.render?.points || [])].forEach(node => node?.remove());
    });
    const removedSet=new Set(removed),addedEntries=removed.filter(entry=>entry.render?.addedRoot),addedRoots=new Set(addedEntries.map(entry=>entry.render.addedRoot)),addedSlides=new Set(addedEntries.map(entry=>entry.slide));
    for(const addedRoot of addedRoots){
      addedLayers.get(addedRoot)?.remove();
      addedLayers.delete(addedRoot);
      addedEntries.filter(entry=>entry.render?.addedRoot===addedRoot).forEach(entry=>{entry.render.contentLayer=null;entry.render.uiLayer=null;entry.render.addedRoot=null;});
    }
    addedSlides.forEach(slide=>releaseAddedUiLayer(slide,removedSet));
  }
  function capture(entry) {
    const geometry = currentLine(entry), slide = entry.slide, width = slide.offsetWidth || 1123, height = slide.offsetHeight || 794;
    const style = clean(saved[entry.id]) || {};
    const sourceStyle=getComputedStyle(entry.source),offset=sourceStyle.strokeDashoffset,cap=sourceStyle.strokeLinecap;
    const dashNumber='(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:px|%)?';
    const dashValid=value=>value==='none'||typeof value==='string'&&value.length<=200&&/^[\x20-\x7E]+$/.test(value)&&new RegExp(`^${dashNumber}(?:(?: *, *| +)${dashNumber}){0,31}$`).test(value)&&[...value.matchAll(/[0-9]+(?:\.[0-9]*)?|\.[0-9]+/g)].every(match=>Number.isFinite(Number(match[0]))&&Number(match[0])<=10000);
    const offsetValid=value=>/^[\x20-\x7E]+$/.test(value)&&/^-?(?:[0-9]+(?:\.\d*)?|\.[0-9]+)(?:px|%)?$/.test(value)&&Number.isFinite(Number.parseFloat(value))&&Math.abs(Number.parseFloat(value))<=10000;
    const computedWidth=Number.parseFloat(sourceStyle.strokeWidth),opacityValue=style.opacity??(Number.isFinite(Number(sourceStyle.opacity))?Number(sourceStyle.opacity):1),lineAttrs={x1:geometry.x1,y1:geometry.y1,x2:geometry.x2,y2:geometry.y2,stroke:style.color||(visibleColor(sourceStyle.stroke)?sourceStyle.stroke:entry.baseColor),'stroke-width':style.width||(Number.isFinite(computedWidth)&&computedWidth<=10000?computedWidth:entry.baseWidth)};
    const dash=style.dash==='dashed'?'8 5':style.dash==='dotted'?'1 4':style.dash==='solid'?'none':sourceStyle.strokeDasharray;
    if(dash&&dashValid(dash))lineAttrs['stroke-dasharray']=dash;
    if(offset&&offset!=='0px'&&offsetValid(offset))lineAttrs['stroke-dashoffset']=offset;
    if(['butt','round','square'].includes(cap))lineAttrs['stroke-linecap']=style.cap||cap;
    const root=entry.source.closest('svg[data-added-element-id]')||entry.source.closest('svg');
    const zIndex=String(root?getComputedStyle(root).zIndex:'auto');
    const children=[{ tag:'line', style:{}, attrs:lineAttrs, children:[] }];
    return { tag:'svg', style:{ position:'absolute', left:'0px', top:'0px', width:`${width}px`, height:`${height}px`, overflow:'visible', pointerEvents:'none', zIndex, opacity:String(opacityValue) }, attrs:{ viewBox:`0 0 ${width} ${height}`, width, height }, children };
  }
  function layoutBounds(entry) {
    const geometry=currentLine(entry), origin=slideOrigin(entry.slide), scale=scaleOf(entry.slide), radius=((clean(saved[entry.id])?.width)||entry.baseWidth)*scale/2;
    const x1=origin.left+geometry.x1*scale,y1=origin.top+geometry.y1*scale,x2=origin.left+geometry.x2*scale,y2=origin.top+geometry.y2*scale;
    const pad=Math.max(.5,radius);
    return {left:Math.min(x1,x2)-pad,top:Math.min(y1,y2)-pad,right:Math.max(x1,x2)+pad,bottom:Math.max(y1,y2)+pad,width:Math.abs(x2-x1)+2*pad,height:Math.abs(y2-y1)+2*pad};
  }
  function intersectsLayout(entry, rect) {
    if (!visibleForLayout(entry)) return false;
    const geometry=currentLine(entry),origin=slideOrigin(entry.slide),scale=scaleOf(entry.slide),slack=((clean(saved[entry.id])?.width)||entry.baseWidth)*scale/2+2;
    const x1=origin.left+geometry.x1*scale,y1=origin.top+geometry.y1*scale,x2=origin.left+geometry.x2*scale,y2=origin.top+geometry.y2*scale;
    const left=rect.left-slack,right=rect.right+slack,top=rect.top-slack,bottom=rect.bottom+slack;
    const dx=x2-x1,dy=y2-y1;let t0=0,t1=1;
    for(const [p,q] of [[-dx,x1-left],[dx,right-x1],[-dy,y1-top],[dy,bottom-y1]]){
      if(Math.abs(p)<1e-12){if(q<0)return false;continue;}
      const t=q/p;if(p<0){if(t>t1)return false;if(t>t0)t0=t;}else{if(t<t0)return false;if(t<t1)t1=t;}
    }
    return true;
  }
  function layoutStyle(entry) { return snapshot(entry); }
  function setLayoutStyle(entry, style) { if(style)saved[entry.id]={...style};else delete saved[entry.id];paint(entry); }
  function setStackOrderForLayout(entry) { if(entry)paint(entry); }
  function moveForLayout(entry, dx, dy, baseline) {
    const style=clean(baseline)||{};
    saved[entry.id]=clean({...style,dx1:(style.dx1||0)+dx,dy1:(style.dy1||0)+dy,dx2:(style.dx2||0)+dx,dy2:(style.dy2||0)+dy})||{};
    paint(entry);
  }
  function deleteForLayout(entry) { saved[entry.id]={...(clean(saved[entry.id])||{}),deleted:true};paint(entry); }
  function selectForLayout(selectedEntries) {
    layoutSelected.clear();
    selectedEntries.forEach(entry=>layoutSelected.add(entry.id));
    entries.forEach(entry=>paint(entry));
  }
  function entriesForLayout(slide) {
    return entries.filter(entry=>entry.slide===slide&&visibleForLayout(entry));
  }
  function authoredVisibilityHidden(node) {
    return getComputedStyle(node).visibility==='hidden'&&(node.style.getPropertyValue('visibility')==='hidden'||getComputedStyle(node.parentElement).visibility!=='hidden');
  }
  function visibleForLayout(entry) {
    if(!entry.source.isConnected||entry.source.getClientRects().length===0||clean(saved[entry.id])?.deleted||entry.sourceAuthoredHidden)return false;
    const sourceHidden=entry.kind==='hr'&&entry.hiddenOriginal?.visible===true&&entry.source.style.getPropertyValue('visibility')===entry.hiddenOriginal.appliedValue&&entry.source.style.getPropertyPriority('visibility')===entry.hiddenOriginal.appliedPriority;
    const ownerHidden=entry.kind==='svg'&&entry.hiddenOwner?.visible===true&&entry.hiddenOwner.node.style.getPropertyValue('visibility')===entry.hiddenOwner.appliedValue&&entry.hiddenOwner.node.style.getPropertyPriority('visibility')===entry.hiddenOwner.appliedPriority;
    if(entry.kind==='svg'&&entry.hiddenOwner?.visible===false||entry.kind==='svg'&&authoredVisibilityHidden(entry.source)||entry.kind==='hr'&&!sourceHidden&&authoredVisibilityHidden(entry.source))return false;
    for(let node=entry.source;node;node=node.parentElement){
      const style=getComputedStyle(node);
      if(style.display==='none'||Number(style.opacity)===0)return false;
      const editorHidOriginal=node===entry.source&&sourceHidden||entry.kind==='svg'&&ownerHidden&&entry.hiddenOwner.node===node||entry.kind==='svg'&&ownerHidden&&entry.hiddenOwner.node.contains(entry.source)&&node===entry.source;
      if(style.visibility==='hidden'&&!editorHidOriginal)return false;
      if(node===entry.slide)break;
    }
    return true;
  }
  function entryForTarget(target) { const hit=target?.closest?.('[data-line-id]');return hit&&byId.get(hit.dataset.lineId)||null; }
  function persistForLayout() { persist(); }
  function snapTargetsFor(slide) {
    const origin=slide.getBoundingClientRect(), scale=scaleOf(slide);
    return [...slide.querySelectorAll('[data-text-style-id],svg.icon,img[data-image-style-id],.ag-flow-icon,svg[data-nai-shape],div[data-added-element-id][data-layout-style-id]')].map(node => {
      if (node.isConnected === false || window.naiLayoutEditor?.isDeleted?.(node)) return null;
      const visual=node.matches('img[data-image-style-id]') ? document.querySelector(`.image-style-frame[data-image-style-id="${CSS.escape(node.dataset.imageStyleId)}"]`) || node : node;
      if (visual.isConnected === false || visual.getClientRects().length === 0) return null;
      for (let ancestor=visual;ancestor;ancestor=ancestor.parentElement) {
        const style=getComputedStyle(ancestor);
        if (style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0) return null;
        if (ancestor===slide) break;
      }
      const rect=visual.getBoundingClientRect();
      return rect.width && rect.height
        ? {left:(rect.left-origin.left)/scale,right:(rect.right-origin.left)/scale,top:(rect.top-origin.top)/scale,bottom:(rect.bottom-origin.top)/scale}
        : null;
    }).filter(Boolean);
  }
  function snapCreation(slide, start, endpoint, shift) {
    const geometry = moveGeometry({ x1:start.x,y1:start.y,x2:start.x,y2:start.y }, 'end', endpoint.x-start.x, endpoint.y-start.y, shift, null).geometry;
    const snapEnabled = document.querySelector('[data-layout-snap]')?.getAttribute('aria-pressed') !== 'false';
    if (!snapEnabled) return { geometry, matches:{x:null,y:null} };
    return snapGeometry(geometry, 'end', snapTargetsFor(slide), scaleOf(slide), slide, null, shift);
  }
  window.naiLineEditor = {
    registerRoot: registerTree,
    unregisterRoot,
    close,
    selected: () => active,
    finishHistory:finishEdit,
    get isBusy() { return !!drag; },
    entriesForLayout,
    orderNodeForLayout,
    orderRankForLayout,
    paintNodeForLayout,
    setStackOrderForLayout,
    boundsForLayout: layoutBounds,
    intersectsLayout,
    visibleForLayout,
    isStandaloneEditorCssBox,
    styleForLayout: layoutStyle,
    setStyleForLayout: setLayoutStyle,
    moveForLayout,
    deleteForLayout,
    selectForLayout,
    persistForLayout,
    entryForTarget,
    selectNode(node) { const entry = entries.find(item => item.source === node); if (entry) choose(entry); return entry; },
    capture,
    snapCreation,
    clearGuides: clearSnapGuides,
    showGuides: paintSnapGuides,
  };
  document.addEventListener('nai-element-lifecycle', event => {
    const { type, node } = event.detail || {};
    if (!node) return;
    if (type === 'remove') unregisterRoot(node); else registerTree(node);
  });
  function persist() {
    try { window.naiWorkspacePersist(key, JSON.stringify(saved)); status.textContent = ''; }
    catch { status.textContent = '저장하지 못했습니다. 다시 시도해 주세요.'; }
  }
  function snapshot(entry) { return clean(saved[entry.id]); }
  function syncControls(entry) {
    if (!entry) return;
    const style=clean(saved[entry.id])||{}, source=getComputedStyle(entry.source), dash=style.dash||(['1','2'].includes(source.strokeDasharray.trim().split(/[ ,]+/)[0])?'dotted':source.strokeDasharray==='none'?'solid':'dashed');
    color.value=style.color||entry.baseColor;
    width.value=style.width||entry.baseWidth;
    opacity.value=style.opacity??(Number(source.opacity)||1);
    opacityValue.textContent=`${Math.round(Number(opacity.value)*100)}%`;
    panel.querySelector('[data-line-cap]').checked=(style.cap||source.strokeLinecap)==='round';
    panel.querySelectorAll('[data-line-dash]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.lineDash===dash)));
    for(const field of ['start','end'])panel.querySelectorAll(`[data-line-${field}]`).forEach(button=>button.setAttribute('aria-pressed',String(button.getAttribute(`data-line-${field}`)===style[field])));
  }
  function restore(entry, style, persistNow = true) {
    if (style) saved[entry.id] = { ...style }; else delete saved[entry.id];
    paint(entry);
    if (active === entry) {
      syncControls(entry);
      if (!drag && document.documentElement.hasAttribute('data-layout-editor') && entry.slide.closest('.page')?.classList.contains('active')) positionPanel(entry);
    }
    if (persistNow) persist();
  }
  function same(a, b) { return JSON.stringify(a || {}) === JSON.stringify(b || {}); }
  function record(entry, before, coalesceKey = null) {
    const after = snapshot(entry);
    if (same(before, after)) return;
    persist();
    window.naiEditHistory?.record({ undo: () => restore(entry, before), redo: () => restore(entry, after), ...(coalesceKey ? { coalesceKey } : {}) });
  }
  function beginEdit() { if (active && !edit) edit = { entry:active, before:snapshot(active) }; }
  function finishEdit() {
    if (!edit) return;
    const current = edit; edit = null;
    record(current.entry, current.before);
  }
  function positionPanel(entry) {
    if (drag) return;
    panel.hidden = false;
    const line = currentLine(entry), origin = slideOrigin(entry.slide), scale = scaleOf(entry.slide);
    const points = [
      {x:origin.left+line.x1*scale,y:origin.top+line.y1*scale},
      {x:origin.left+line.x2*scale,y:origin.top+line.y2*scale},
    ];
    const bounds = {left:Math.min(points[0].x,points[1].x),right:Math.max(points[0].x,points[1].x),top:Math.min(points[0].y,points[1].y),bottom:Math.max(points[0].y,points[1].y)};
    if (document.body.classList.contains('editor-view')) { window.naiFloatingPanels?.place(panel, bounds); return; }
    const width=panel.offsetWidth,height=panel.offsetHeight,gap=14,margin=12;
    const clamp=(value,max)=>Math.max(margin,Math.min(max-margin,value));
    const horizontal=[bounds.left,(bounds.left+bounds.right-width)/2,bounds.right-width];
    const vertical=[bounds.top,(bounds.top+bounds.bottom-height)/2,bounds.bottom-height];
    const candidates=[];
    for(const left of horizontal)candidates.push({left,top:bounds.top-height-gap});
    for(const left of horizontal)candidates.push({left,top:bounds.bottom+gap});
    for(const top of vertical)candidates.push({left:bounds.left-width-gap,top});
    for(const top of vertical)candidates.push({left:bounds.right+gap,top});
    const placed=candidates.map(candidate=>{const left=clamp(candidate.left,innerWidth-width),top=clamp(candidate.top,innerHeight-height);return{left,top,right:left+width,bottom:top+height};});
    const radius=Math.max(10,7*scale),handles=points.map(point=>({left:point.x-radius,right:point.x+radius,top:point.y-radius,bottom:point.y+radius}));
    const controls=[...document.querySelectorAll('.editor-toolbar,.editor-navigation,.layout-style-bar')].filter(node=>!node.hidden&&getComputedStyle(node).display!=='none'&&getComputedStyle(node).visibility!=='hidden').map(node=>node.getBoundingClientRect());
    const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    const score=candidate=>handles.reduce((sum,handle)=>sum+(overlaps(candidate,handle)?100:0),0)+controls.reduce((sum,control)=>sum+(overlaps(candidate,control)?1:0),0);
    const chosen=placed.find(candidate=>score(candidate)===0)||placed.reduce((best,candidate)=>score(candidate)<score(best)?candidate:best,placed[0]);
    panel.style.left=`${chosen.left}px`;
    panel.style.top=`${chosen.top}px`;
  }
  function choose(entry, preserveLayoutSelection = false, deferPanel = false) {
    finishEdit();
    const previous = active;
    active = entry;
    if (previous) paint(previous);
    syncControls(entry);
    paint(entry);
    if (!deferPanel) positionPanel(entry);
    if (!preserveLayoutSelection) window.dispatchEvent(new CustomEvent('nai-line-selected'));
  }
  function close() { if (drag) finish({ pointerId:drag.pointerId }, true); finishEdit(); clearSnapGuides(); const previous = active; active = null; if (previous) paint(previous); panel.hidden = true; }
  function shiftSelectLine(entry) {
    const previous = active;
    if (previous) window.naiLayoutEditor?.addLineSelection?.(previous);
    if (active) close();
    window.naiLayoutEditor?.toggleLineSelection?.(entry);
  }
  function update(field, value) {
    if (!active) return;
    beginEdit();
    const style = clean(saved[active.id]) || {};
    const next = ['color','dash','start','end','cap'].includes(field) ? value : Number(value);
    if (field === 'color' && !/^#[\da-f]{6}$/i.test(next)) return;
    if (field === 'width' && (!Number.isFinite(next) || next < .5 || next > 30)) return;
    if (field === 'opacity' && (!Number.isFinite(next) || next < 0 || next > 1)) return;
    if (field === 'dash' && !['solid','dashed','dotted'].includes(next)) return;
    if (['start','end'].includes(field) && !['none','arrow'].includes(next)) return;
    if (field === 'cap' && !['round','butt'].includes(next)) return;
    style[field] = next;
    saved[active.id] = style;
    status.textContent = '미리보기';
    paint(active);
    syncControls(active);
  }
  function register(slide, source, kind, side, baseColor, baseWidth) {
    if (!visibleColor(baseColor) || !Number.isFinite(baseWidth) || baseWidth < .5 || baseWidth > 30) return;
    const id = `${source.dataset.editorId || `${scopeOf(slide)}|${pathOf(source, slide)}`}|${kind === 'border' ? side : kind}`;
    const existing = byId.get(id);
    if (existing?.source === source) {
      const {content,ui,root}=renderLayers(existing);
      const { visual, hit, selection, points } = existing.render;
      if (visual.parentNode !== content) content.append(visual, hit);
      if (selection.parentNode !== ui) ui.append(selection, ...points);
      Object.assign(existing.render,{contentLayer:content,uiLayer:ui,addedRoot:root});
      paint(existing);
      return existing;
    }
    const originalName = kind === 'border' ? `border-${side}-color` : kind === 'hr' ? 'visibility' : 'stroke';
    const baseTranslate = getComputedStyle(source).translate.match(/-?[\d.]+px/g)?.map(parseFloat) || [0,0];
    const entry = { id, markerId:nextMarkerId++, slide, source, kind, side, baseColor, baseWidth, baseTranslate, sourceAuthoredHidden:authoredVisibilityHidden(source), original:{ value:source.style.getPropertyValue(originalName), priority:source.style.getPropertyPriority(originalName) }, hiddenOriginal:null, hiddenOwner:null, hiddenPointer:null, render:null, label:source.getAttribute('aria-label') || source.title || source.textContent.trim().slice(0,35) || (kind === 'border' ? `테두리 ${side}` : '선') };
    const {content,ui,root}=renderLayers(entry);
    const visual = document.createElementNS(ns, 'line');
    visual.setAttribute('stroke-linecap', 'butt');
    const hit = document.createElementNS(ns, 'line');
    hit.classList.add('line-style-hit');
    hit.dataset.lineId = id;
    hit.setAttribute('role', 'button');
    hit.setAttribute('tabindex', '0');
    hit.setAttribute('aria-label', `선 편집: ${entry.label}`);
    const selection = document.createElementNS(ns, 'rect');
    selection.classList.add('line-style-selection');
    selection.dataset.lineId=id;
    selection.dataset.lineStyleUi='';
    selection.dataset.commentUi='';
    selection.setAttribute('aria-hidden','true');
    const points = ['start','end'].map(point => {
      const circle = document.createElementNS(ns, 'circle');
      circle.classList.add('line-style-point');
      circle.dataset.lineId = id;
      circle.dataset.linePoint = point;
      circle.setAttribute('role', 'button');
      circle.setAttribute('tabindex', '0');
      circle.setAttribute('aria-label', `선 끝점 ${point === 'start' ? '시작' : '끝'} 이동`);
      circle.setAttribute('r', '6');
      circle.setAttribute('fill', '#fff');
      circle.setAttribute('stroke', '#ef685a');
      circle.setAttribute('stroke-width', '1');
      return circle;
    });
    content.append(visual, hit);
    ui.append(selection, ...points);
    const markerDefs=document.createElementNS(ns,'defs');
    for(const [suffix,reverse] of [['start',true],['end',false]]){
      const marker=document.createElementNS(ns,'marker');marker.setAttribute('id',`nai-line-arrow-${entry.markerId}-${suffix}`);marker.setAttribute('viewBox','0 0 10 10');marker.setAttribute('refX',reverse?'1':'9');marker.setAttribute('refY','5');marker.setAttribute('markerWidth','8');marker.setAttribute('markerHeight','8');marker.setAttribute('markerUnits','strokeWidth');marker.setAttribute('orient','auto');
      const path=document.createElementNS(ns,'path');path.setAttribute('d',reverse?'M 10 0 L 0 5 L 10 10 z':'M 0 0 L 10 5 L 0 10 z');path.setAttribute('fill',baseColor);marker.append(path);markerDefs.append(marker);
    }
    entry.render = { visual, hit, selection, points, markerDefs, contentLayer:content, uiLayer:ui, addedRoot:root };
    content.prepend(markerDefs);
    entries.push(entry); byId.set(id, entry);
    if (Object.hasOwn(saved, id)) {
      const style = clean(saved[id]);
      if (style) saved[id] = style; else delete saved[id];
    }
    paint(entry);
  }
  slides.forEach(slide => {
    const layer = document.createElementNS(ns, 'svg');
    layer.classList.add('line-style-overlay');
    layer.setAttribute('viewBox', `0 0 ${slide.offsetWidth || 1123} ${slide.offsetHeight || 794}`);
    layers.set(slide, layer);
    slide.append(layer);
    slide.querySelectorAll('hr').forEach(hr => {
      if (hr.closest('button,.model-controls,table,.icon-definitions')) return;
      const css = getComputedStyle(hr);
      const width = Math.max(parseFloat(css.borderTopWidth) || 0, parseFloat(css.borderBottomWidth) || 0);
      register(slide, hr, 'hr', '', css.borderTopColor || css.borderBottomColor, width);
    });
    slide.querySelectorAll('svg line').forEach(line => {
      if (line.closest('.line-style-overlay,.icon,.icon-definitions,button,.model-controls')) return;
      const css = getComputedStyle(line);
      register(slide, line, 'svg', '', css.stroke, parseFloat(css.strokeWidth));
    });
    slide.querySelectorAll('*').forEach(node => {
      if (node instanceof SVGElement || node.matches('hr,button,input,select,textarea,table,thead,tbody,tfoot,tr,td,th,.image-style-frame,.image-style-panel,.line-style-panel,.layout-style-bar,.layout-style-box,.layout-style-marquee,.icon-definitions,.model-controls') || node.closest('table,button,.model-controls,.icon-definitions,.image-style-frame,.line-style-overlay')) return;
      const css = getComputedStyle(node);
      if (css.borderRadius.includes('%')) return;
      const standaloneBox = isStandaloneEditorCssBox(node, slide);
      for (const side of ['top','right','bottom','left']) {
        if (standaloneBox && !hasSavedBorderStyle(node, slide, side)) continue;
        const width = parseFloat(css[`border${side[0].toUpperCase()}${side.slice(1)}Width`]);
        const style = css[`border${side[0].toUpperCase()}${side.slice(1)}Style`];
        const colorValue = css[`border${side[0].toUpperCase()}${side.slice(1)}Color`];
        if (style !== 'none' && width >= .5 && width <= 30) register(slide, node, 'border', side, colorValue, width);
      }
    });
  });

  color.addEventListener('focus', beginEdit);
  color.addEventListener('pointerdown', beginEdit);
  color.addEventListener('input', () => update('color', color.value));
  color.addEventListener('change', finishEdit);
  color.addEventListener('focusout', finishEdit);
  width.addEventListener('focus', beginEdit);
  width.addEventListener('pointerdown', beginEdit);
  width.addEventListener('input', () => update('width', width.value));
  width.addEventListener('change', finishEdit);
  width.addEventListener('focusout', finishEdit);
  opacity.addEventListener('focus', beginEdit);
  opacity.addEventListener('input', () => update('opacity', opacity.value));
  opacity.addEventListener('change', finishEdit);
  panel.querySelectorAll('[data-line-dash]').forEach(button=>button.addEventListener('click',()=>{finishEdit();update('dash',button.dataset.lineDash);finishEdit();}));
  for(const field of ['start','end'])panel.querySelectorAll(`[data-line-${field}]`).forEach(button=>button.addEventListener('click',()=>{finishEdit();update(field,button.getAttribute(`data-line-${field}`));finishEdit();}));
  panel.querySelector('[data-line-cap]').addEventListener('change',event=>{finishEdit();update('cap',event.target.checked?'round':'butt');finishEdit();});
  panel.querySelector('[data-line-reset]').addEventListener('click',()=>{
    if(!active)return;finishEdit();const entry=active,before=snapshot(entry),next={};for(const field of ['dx1','dy1','dx2','dy2'])if(before&&Object.hasOwn(before,field))next[field]=before[field];if(Object.keys(next).length)saved[entry.id]=next;else delete saved[entry.id];paint(entry);syncControls(entry);status.textContent='초기화 미리보기';record(entry,before);
  });
  widthScrub.addEventListener('pointerdown',event=>{
    if(!active||event.button!==0)return;event.preventDefault();beginEdit();widthDrag={pointerId:event.pointerId,x:event.clientX,start:Number(width.value)||active.baseWidth};widthScrub.setPointerCapture?.(event.pointerId);
  });
  widthScrub.addEventListener('keydown',event=>{
    const delta=event.key==='ArrowRight'||event.key==='ArrowUp'?.5:event.key==='ArrowLeft'||event.key==='ArrowDown'?-.5:0;
    if(!delta)return;event.preventDefault();beginEdit();update('width',Math.max(.5,Math.min(30,(Number(width.value)||active.baseWidth)+delta)));
  });
  widthScrub.addEventListener('keyup',event=>{if(event.key.startsWith('Arrow'))finishEdit();});
  document.addEventListener('pointermove',event=>{
    if(!widthDrag||event.pointerId!==widthDrag.pointerId)return;
    const next=Math.max(.5,Math.min(30,Math.round((widthDrag.start+(event.clientX-widthDrag.x)*.08)*2)/2));
    update('width',next);
  },true);
  document.addEventListener('pointerup',event=>{
    if(!widthDrag||event.pointerId!==widthDrag.pointerId)return;const id=widthDrag.pointerId;widthDrag=null;if(widthScrub.hasPointerCapture?.(id))widthScrub.releasePointerCapture(id);finishEdit();
  },true);
  panel.querySelector('[data-line-close]').addEventListener('click', close);
  document.addEventListener('click', event => {
    if (event.target.closest?.('[data-layout-snap]')?.getAttribute('aria-pressed') === 'false') clearSnapGuides();
  });
  function deleteLine(entry) {
    finishEdit();
    const before = snapshot(entry);
    saved[entry.id] = { ...(clean(saved[entry.id]) || {}), deleted:true };
    paint(entry);
    record(entry, before);
    close();
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && window.naiElementTools?.cancelPending?.()) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    const target = event.target.closest?.('[data-line-id]');
    const entry = target && byId.get(target.dataset.lineId);
    if (entry && document.documentElement.hasAttribute('data-layout-editor') && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); event.stopImmediatePropagation(); choose(entry); return;
    }
    if (!active) return;
    if(window.naiLayoutEditor?.isLineSelected?.(active)&&['Delete','Backspace','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName) || event.target?.isContentEditable || event.target?.closest?.('[contenteditable]')) return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopImmediatePropagation();
      if (drag) finish({ pointerId:drag.pointerId }, true); else close();
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && !/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName) && !event.target?.isContentEditable && !window.getSelection()?.toString()) {
      event.preventDefault(); event.stopImmediatePropagation(); deleteLine(active);
    } else if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) {
      event.preventDefault(); event.stopImmediatePropagation();
      const step = event.shiftKey ? 10 : 1;
      const requestedX = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const requestedY = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      const before = snapshot(active), style = clean(saved[active.id]) || {};
      const xOffsets = [style.dx1 || 0, style.dx2 || 0], yOffsets = [style.dy1 || 0, style.dy2 || 0];
      const dx = requestedX ? Math.max(Math.max(...xOffsets.map(value => -3000 - value)), Math.min(Math.min(...xOffsets.map(value => 3000 - value)), requestedX)) : 0;
      const dy = requestedY ? Math.max(Math.max(...yOffsets.map(value => -3000 - value)), Math.min(Math.min(...yOffsets.map(value => 3000 - value)), requestedY)) : 0;
      saved[active.id] = clean({ ...style, dx1:(style.dx1 || 0)+dx, dy1:(style.dy1 || 0)+dy, dx2:(style.dx2 || 0)+dx, dy2:(style.dy2 || 0)+dy });
      paint(active); persist(); record(active, before, `nudge-line:${active.slide.id}:${active.id}`); if (document.documentElement.hasAttribute('data-layout-editor')) positionPanel(active);
    }
  }, true);
  document.addEventListener('pointerdown', event => {
    if (window.naiElementTools?.handlePointerDown(event, event.target)) return;
    if(event.target.closest?.('.nai-order-tool'))return;
    if (panel.contains(event.target)) return;
    const target = event.target.closest('[data-line-id]');
    const entry = target && byId.get(target.dataset.lineId);
    if (entry && !target.dataset.linePoint && window.naiLayoutEditor?.frontComponentForBorderHit?.(event, entry)) return;
    if(entry&&document.documentElement.hasAttribute('data-layout-editor')&&event.shiftKey&&!target.dataset.linePoint){
      shiftSelectLine(entry);event.preventDefault();event.stopImmediatePropagation();return;
    }
    if(entry&&!target.dataset.linePoint&&window.naiLayoutEditor?.isLineSelected?.(entry))return;
    if (active && !target) {
      const targetElement=event.target instanceof Element?event.target:event.target?.parentElement;
      const hitSlide=targetElement?.closest('.slide'),canvas=targetElement?.closest('.document-canvas');
      const activeCanvas=active.slide.closest('.page')?.classList.contains('active')&&document.querySelector('.document-canvas .page.active > .slide')===active.slide;
      if(event.shiftKey&&event.button===0&&(hitSlide===active.slide||(!hitSlide&&canvas&&activeCanvas)))window.naiLayoutEditor?.addLineSelection?.(active);
      close();
    }
    if (!document.documentElement.hasAttribute('data-layout-editor') || event.button !== 0) return;
    if (!entry) return;
    finishEdit();
    panel.hidden = true;
    if (active !== entry) choose(entry, false, true);
    event.preventDefault(); event.stopImmediatePropagation();
    const base = elementLine(entry), start = currentLine(entry);
    const snapTargets = snapTargetsFor(entry.slide);
    drag = { entry, target, pointerId:event.pointerId, point:target.dataset.linePoint, x:event.clientX, y:event.clientY, base, start, before:snapshot(entry), axis:null, moved:false, snapTargets };
    window.naiEditHistory?.setBusy('line-drag', true);
    target.setPointerCapture?.(event.pointerId);
  }, true);
  function handoffLateDuplicate(event,current) {
    const { entry, before, x, y } = current;
    restore(entry,before,false);
    drag=null;
    window.naiEditHistory?.setBusy('line-drag',false);
    clearSnapGuides();
    window.naiLayoutEditor?.selectNodes?.([entry.source]);
    const rect=entry.slide.getBoundingClientRect(),scale=scaleOf(entry.slide);
    const start={x:(x-rect.left)/scale,y:(y-rect.top)/scale};
    const started=window.naiElementTools?.duplicateLayoutSelection?.(event,current.target,entry.slide,start,false);
    if(!started){drag=current;window.naiEditHistory?.setBusy('line-drag',true);return false;}
    event.preventDefault(); event.stopImmediatePropagation();
    return true;
  }
  document.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (event.pointerType === 'mouse' && event.buttons === 0) return finish(event);
    if (!drag.point && event.altKey && handoffLateDuplicate(event,drag)) return;
    const scale = scaleOf(drag.entry.slide);
    let dx = (event.clientX-drag.x)/scale, dy = (event.clientY-drag.y)/scale;
    if (Math.abs(dx)+Math.abs(dy) > 1) drag.moved = true;
    if (!drag.moved) return;
    panel.hidden = true;
    const moved = moveGeometry(drag.start, drag.point, dx, dy, event.shiftKey, drag.axis);
    drag.axis = moved.axis;
    const snapButton=document.querySelector('[data-layout-snap]');
    const snapEnabled=snapButton?.getAttribute('aria-pressed')!=='false';
    const snapped = snapEnabled
      ? snapGeometry(moved.geometry, drag.point, drag.snapTargets, scale, drag.entry.slide, drag.point ? null : (event.shiftKey ? moved.axis : null), !!(drag.point && event.shiftKey))
      : {geometry:moved.geometry,matches:null};
    const next=snapped.geometry;
    paintSnapGuides(snapped.matches,drag.entry.slide);
    const style = clean(saved[drag.entry.id]) || {};
    for (const [name, point] of [['1', ['x1','y1']],['2',['x2','y2']]]) {
      const [x,y] = point;
      style[`dx${name}`] = next[x]-drag.base[x];
      style[`dy${name}`] = next[y]-drag.base[y];
    }
    saved[drag.entry.id] = clean(style) || {};
    paint(drag.entry);
  }, true);
  function finish(event, cancel = false) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const current = drag; drag = null;
    window.naiEditHistory?.setBusy('line-drag', false);
    clearSnapGuides();
    if (current.target.hasPointerCapture?.(event.pointerId)) current.target.releasePointerCapture(event.pointerId);
    if (cancel && current.moved) restore(current.entry, current.before);
    else if (current.moved) record(current.entry, current.before);
    if (!(cancel && current.moved) && active === current.entry && document.documentElement.hasAttribute('data-layout-editor') && current.entry.slide.closest('.page')?.classList.contains('active')) positionPanel(current.entry);
  }
  document.addEventListener('pointerup', event => finish(event), true);
  document.addEventListener('pointercancel', event => finish(event, true), true);
  function resumeLineCapture(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (event.target !== drag.target && event.target !== document) return;
    // SVG hit paths may be detached during paint. Only an actual cancel rolls back.
    const slide = drag.entry.slide;
    if (drag.target === slide || !slide.isConnected) return;
    try {
      slide.setPointerCapture(event.pointerId);
      drag.target = slide;
    } catch {
      // Document pointerup still finishes a release already in flight.
    }
  }
  document.addEventListener('lostpointercapture', resumeLineCapture, true);
  document.addEventListener('contextmenu', event => {
    if (drag) event.preventDefault();
  }, true);
  window.addEventListener('blur', () => { clearSnapGuides(); if (drag) finish({ pointerId:drag.pointerId }, true); });
  const modeObserver = new MutationObserver(() => {
    if (document.documentElement.hasAttribute('data-layout-editor')) return;
    if (drag) finish({ pointerId:drag.pointerId }, true);
    close();
    entries.forEach(paint);
  });
  modeObserver.observe(document.documentElement, { attributes:true, attributeFilter:['data-layout-editor'] });
  document.querySelectorAll('.page').forEach(page => new MutationObserver(() => {
    if (active && !active.slide.closest('.page')?.classList.contains('active')) close();
    requestAnimationFrame(() => entries.forEach(paint));
  }).observe(page, { attributes:true, attributeFilter:['class'] }));
  document.querySelector('#slide-select')?.addEventListener('change', close);
  window.addEventListener('resize', () => { entries.forEach(paint); if (active && !drag && document.documentElement.hasAttribute('data-layout-editor') && active.slide.closest('.page')?.classList.contains('active')) positionPanel(active); });
  window.addEventListener('nai-layout-change', () => entries.forEach(paint));
  requestAnimationFrame(() => entries.forEach(paint));
})();

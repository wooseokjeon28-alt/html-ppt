(() => {
  const key = 'nai-image-styles-2027-v1';
  const limits = { width: [1, 3000], height: [1, 3000], x: [-3000, 3000], y: [-3000, 3000], rotation: [-180, 180], zoom: [100, 500], cropX: [0, 100], cropY: [0, 100], opacity: [0, 1], imageWidth: [1, 1000000000], imageX: [-1000000000, 1000000000], imageY: [-1000000000, 1000000000] };
  const radiusCorners = ['TL', 'TR', 'BR', 'BL'];
  function validRadius(value) {
    const text = String(value).trim();
    return /^(?:0|(?:\d+(?:\.\d+)?|\.\d+)(?:px|%))(?:\s+(?:0|(?:\d+(?:\.\d+)?|\.\d+)(?:px|%)))?$/.test(text) && [...text.matchAll(/(\d+(?:\.\d+)?|\.\d+)(?:px|%)/g)].every(([, amount]) => Number.isFinite(Number(amount)) && Number(amount) <= 3000);
  }
  function normalizeRadius(value) { return Number.isFinite(value) && value >= 0 && value <= 3000 ? Math.round(value * 100) / 100 : null; }
  function cssPixels(inline, computed, fallback) {
    for (const value of [inline, computed]) {
      const match = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))px$/.exec(String(value).trim());
      if (match) return Number(match[1]);
      if (/^0(?:\.0+)?$/.test(String(value).trim())) return 0;
    }
    return fallback;
  }
  function normalizedAngle(value) { let angle=((value+180)%360+360)%360-180; angle=Math.round(angle*100)/100; return Math.abs(angle)<.01?0:angle; }
  let saved = {};
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (value && typeof value === 'object' && !Array.isArray(value)) saved = value;
  } catch { /* Keep the controls usable when storage is unavailable. */ }
  const slides = [...document.querySelectorAll('.slide')];
  const images = [];
  function sourceFrame(img) {
    const baked=img.closest('[data-nai-baked-image-frame]');
    if(baked)return baked;
    const parent=img.parentElement, css=parent&&getComputedStyle(parent), imageCss=getComputedStyle(img);
    const clipped = css&&/hidden|clip/.test(`${css.overflow} ${css.overflowX} ${css.overflowY}`);
    const added = parent?.matches('[data-added-element-id]') && img.style.position === 'absolute';
    const imageOnly = parent?.children.length === 1 && parent.firstElementChild === img && [...parent.childNodes].every(node => node === img || node.nodeType === 3 && !node.textContent.trim());
    return parent&&parent!==img.closest('.slide')&&imageCss.position==='absolute'&&clipped&&(added||imageOnly)?parent:img;
  }
  function bakedStyle(img, slide) {
    const frame = sourceFrame(img);
    if(frame===img)return null;
    const frameCss = frame && getComputedStyle(frame);
    const imageCss = getComputedStyle(img);
    if (!frame || !/hidden|clip/.test(`${frameCss.overflow} ${frameCss.overflowX} ${frameCss.overflowY}`) || imageCss.position !== 'absolute') return null;
    const scale = slide.offsetWidth ? slide.getBoundingClientRect().width / slide.offsetWidth : 1;
    const transform = frameCss.transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(frameCss.transform);
    const rotation = Math.atan2(transform.b, transform.a) * 180 / Math.PI;
    const width = cssPixels(frame.style.width, frameCss.width, frame.offsetWidth || frame.getBoundingClientRect().width / scale);
    const height = cssPixels(frame.style.height, frameCss.height, frame.offsetHeight || frame.getBoundingClientRect().height / scale);
    const imageWidth = cssPixels(img.style.width, imageCss.width, img.offsetWidth || img.getBoundingClientRect().width / scale);
    const imageHeight = cssPixels(img.style.height, imageCss.height, img.offsetHeight || img.getBoundingClientRect().height / scale);
    const naturalWidth = img.naturalWidth || Number(img.getAttribute('width')) || imageWidth;
    const naturalHeight = img.naturalHeight || Number(img.getAttribute('height')) || imageHeight;
    const fit = imageWidth < width - .5 || imageHeight < height - .5 ? 'contain' : 'cover';
    const fitScale = fit === 'contain' ? Math.min(width / naturalWidth, height / naturalHeight) : Math.max(width / naturalWidth, height / naturalHeight);
    const overflowX = width - imageWidth, overflowY = height - imageHeight;
    const imageX = cssPixels(img.style.left, imageCss.left, img.offsetLeft || 0), imageY = cssPixels(img.style.top, imageCss.top, img.offsetTop || 0);
    return clean({ width, height, x:0, y:0, rotation, zoom:imageWidth / (naturalWidth * fitScale) * 100, cropX:Math.abs(overflowX)<.5?50:imageX / overflowX * 100, cropY:Math.abs(overflowY)<.5?50:imageY / overflowY * 100, fit, imageWidth, imageX, imageY });
  }
  function registerImage(img) {
    if (img.hasAttribute('data-nai-export-image-placeholder')) return null;
    const existing = images.find(item => item.img === img);
    if (existing) { paint(existing); return existing; }
    const slide = img.closest('.slide');
    if (!slide) return null;
    const scope = slide.dataset.styleScope || (slide.matches('.cover-photo-study') ? 'selected-cover' : `deck-${slides.indexOf(slide)}`);
    const id = img.dataset.editorId || `${scope}-${[...slide.querySelectorAll('img')].indexOf(img)}`;
    img.dataset.imageStyleId = id;
    img.title = '클릭해서 이미지 크기·위치·자르기 변경';
    const item = { img, id, slide, frame: null, anchor: null, anchorPointerState:null, seedStyle:bakedStyle(img,slide), originalSrc:img.getAttribute('src')||img.src, originalSrcset:img.getAttribute('srcset'), originalVisibility: img.style.visibility, originalOpacity: img.style.getPropertyValue('opacity'), originalOpacityPriority: img.style.getPropertyPriority('opacity'), originalPointerEvents:img.style.pointerEvents, computedOpacity: getComputedStyle(img).opacity, mode: 'move' };
    images.push(item);
    img.addEventListener('load', () => { paint(item); if (active === item) refresh(); });
    img.addEventListener('animationend', () => paint(item));
    return item;
  }
  document.querySelectorAll('.slide img').forEach(registerImage);
  function clean(style) {
    const result = {};
    for (const [field, [min, max]] of Object.entries(limits)) {
      if (['imageWidth','imageX','imageY'].includes(field)) continue;
      const value = Number(style?.[field]);
      if (Number.isFinite(value) && value >= min && value <= max) result[field] = field === 'rotation' ? normalizedAngle(value) : value;
    }
    if (['cover', 'contain'].includes(style?.fit)) result.fit = style.fit;
    if (style?.flipX === true) result.flipX = true;
    if (style?.flipY === true) result.flipY = true;
    if (typeof style?.src === 'string' && style.src.length <= 440*1024 && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(style.src)) result.src = style.src;
    for (const corner of radiusCorners) if (validRadius(style?.[`radius${corner}`])) result[`radius${corner}`] = String(style[`radius${corner}`]).trim();
    if (['imageWidth','imageX','imageY'].every(field => Number.isFinite(Number(style?.[field])) && style[field] !== null)) {
      for (const field of ['imageWidth','imageX','imageY']) {
        const value = Number(style[field]), [min, max] = limits[field];
        if (value < min || value > max) return result;
        result[field] = value;
      }
    }
    return result;
  }
  function ownsImageAnchor(item) {
    const anchor=item.anchor;
    return !!anchor&&anchor!==item.img&&anchor.parentElement===item.slide&&anchor.children.length===1&&anchor.firstElementChild===item.img&&![...anchor.childNodes].some(node=>node.nodeType===Node.TEXT_NODE&&node.textContent.trim());
  }
  function suppressImageAnchorHit(item) {
    if(!ownsImageAnchor(item))return;
    const anchor=item.anchor;
    if(!item.anchorPointerState)item.anchorPointerState={node:anchor,value:anchor.style.getPropertyValue('pointer-events'),priority:anchor.style.getPropertyPriority('pointer-events'),appliedValue:'none',appliedPriority:'important'};
    if(anchor.style.getPropertyValue('pointer-events')!=='none'||anchor.style.getPropertyPriority('pointer-events')!=='important')anchor.style.setProperty('pointer-events','none','important');
  }
  function restoreImageAnchorHit(item) {
    const state=item.anchorPointerState,node=state?.node;
    if(!state||!node)return;
    if(node.style.getPropertyValue('pointer-events')===state.appliedValue&&node.style.getPropertyPriority('pointer-events')===state.appliedPriority){if(state.value)node.style.setProperty('pointer-events',state.value,state.priority);else node.style.removeProperty('pointer-events');}
    item.anchorPointerState=null;
  }
  const selectionStyle = document.createElement('style');
  selectionStyle.textContent = '.slide img.image-style-active{outline:0!important}.image-crop-scene{position:fixed;inset:0;z-index:210;pointer-events:none;touch-action:none}.image-crop-scene[hidden]{display:none!important}.image-crop-scene[data-fitted="true"] .image-crop-backdrop{position:absolute;inset:0;background:#101519d9;pointer-events:auto}.image-crop-scene [data-crop-photo]{position:absolute;max-width:none;max-height:none;object-fit:fill;pointer-events:auto;user-select:none;-webkit-user-drag:none}.image-crop-frame{position:absolute;box-sizing:border-box;border:2px solid #4fc2df;box-shadow:0 0 0 1px #1118;pointer-events:none}.image-crop-window{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}.image-crop-window [data-crop-inside]{position:absolute;max-width:none;max-height:none;object-fit:fill;pointer-events:none}.image-crop-frame [data-crop-handle]{position:absolute;width:14px;height:14px;box-sizing:border-box;border:2px solid #f7f7f4;background:#167e9d;pointer-events:auto}.image-crop-frame [data-crop-handle="nw"],.image-crop-frame [data-crop-handle="ne"],.image-crop-frame [data-crop-handle="sw"],.image-crop-frame [data-crop-handle="se"]{width:18px;height:18px;background:transparent}.image-crop-frame [data-crop-handle="nw"]{left:-2px;top:-2px;border-right:0;border-bottom:0}.image-crop-frame [data-crop-handle="ne"]{right:-2px;top:-2px;border-left:0;border-bottom:0}.image-crop-frame [data-crop-handle="sw"]{left:-2px;bottom:-2px;border-right:0;border-top:0}.image-crop-frame [data-crop-handle="se"]{right:-2px;bottom:-2px;border-left:0;border-top:0}.image-crop-frame [data-crop-handle="n"],.image-crop-frame [data-crop-handle="s"]{left:50%;transform:translateX(-50%);width:26px;height:10px}.image-crop-frame [data-crop-handle="n"]{top:-5px}.image-crop-frame [data-crop-handle="s"]{bottom:-5px}.image-crop-frame [data-crop-handle="e"],.image-crop-frame [data-crop-handle="w"]{top:50%;transform:translateY(-50%);width:10px;height:26px}.image-crop-frame [data-crop-handle="e"]{right:-5px}.image-crop-frame [data-crop-handle="w"]{left:-5px}.image-crop-scene [data-crop-photo-handle]{position:absolute;width:14px;height:14px;transform:translate(-50%,-50%);border:2px solid white;border-radius:50%;background:#7799a8;box-shadow:0 0 0 2px #304c58;pointer-events:auto}.image-crop-scene [data-crop-photo-handle="nw"],.image-crop-scene [data-crop-photo-handle="se"]{cursor:nwse-resize}.image-crop-scene [data-crop-photo-handle="ne"],.image-crop-scene [data-crop-photo-handle="sw"]{cursor:nesw-resize}.image-crop-scene [data-crop-handle="n"],.image-crop-scene [data-crop-handle="s"]{cursor:ns-resize}.image-crop-scene [data-crop-handle="e"],.image-crop-scene [data-crop-handle="w"]{cursor:ew-resize}.image-crop-scene [data-crop-handle="nw"],.image-crop-scene [data-crop-handle="se"]{cursor:nwse-resize}.image-crop-scene [data-crop-handle="ne"],.image-crop-scene [data-crop-handle="sw"]{cursor:nesw-resize}.image-crop-scene [data-crop-photo]{cursor:move}.image-style-frame[data-portal-crop="true"]{visibility:hidden!important}';
  selectionStyle.textContent += '.image-rotation-overlay{position:fixed;inset:0;z-index:215;pointer-events:none;touch-action:none}.image-rotation-overlay[hidden]{display:none!important}.image-selection-frame{position:absolute;box-sizing:border-box;outline:1px solid #4fa4d2;outline-offset:0;pointer-events:none;transform-origin:center;touch-action:none;user-select:none}.image-selection-frame .image-style-edge,.image-selection-frame .image-style-handle{position:absolute;display:block;box-sizing:border-box;pointer-events:auto;touch-action:none}.image-selection-frame .image-style-edge{z-index:0}.image-selection-frame .image-style-edge[data-resize="n"],.image-selection-frame .image-style-edge[data-resize="s"]{left:9px;right:9px;height:10px}.image-selection-frame .image-style-edge[data-resize="n"]{top:-5px;cursor:ns-resize}.image-selection-frame .image-style-edge[data-resize="s"]{bottom:-5px;cursor:ns-resize}.image-selection-frame .image-style-edge[data-resize="e"],.image-selection-frame .image-style-edge[data-resize="w"]{top:9px;bottom:9px;width:10px}.image-selection-frame .image-style-edge[data-resize="e"]{right:-5px;cursor:ew-resize}.image-selection-frame .image-style-edge[data-resize="w"]{left:-5px;cursor:ew-resize}.image-selection-frame .image-style-handle{z-index:1;width:20px;height:20px;border:0;border-radius:50%;background:transparent;box-shadow:none}.image-selection-frame .image-style-handle::after{content:"";position:absolute;left:50%;top:50%;width:9px;height:9px;transform:translate(-50%,-50%);border:1px solid #fff;border-radius:50%;background:#4fa4d2;box-shadow:0 0 0 1px #4fa4d2}.image-selection-frame .image-style-handle[data-resize="nw"]{top:-10px;left:-10px;cursor:nwse-resize}.image-selection-frame .image-style-handle[data-resize="ne"]{top:-10px;right:-10px;cursor:nesw-resize}.image-selection-frame .image-style-handle[data-resize="sw"]{bottom:-10px;left:-10px;cursor:nesw-resize}.image-selection-frame .image-style-handle[data-resize="se"]{right:-10px;bottom:-10px;cursor:nwse-resize}.image-rotation-overlay [data-image-rotate]{position:absolute;width:20px;height:20px;padding:0;border:0;border-radius:50%;background:transparent;pointer-events:auto;cursor:url(data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org/2000/svg%22%20width%3D%2232%22%20height%3D%2232%22%20viewBox%3D%220%200%2032%2032%22%3E%3Cpath%20d%3D%22M7%2020a10%2010%200%201%201%203%205%22%20fill%3D%22none%22%20stroke%3D%22white%22%20stroke-width%3D%226%22%2F%3E%3Cpath%20d%3D%22M5%2015l2%207%207-2%22%20fill%3D%22none%22%20stroke%3D%22white%22%20stroke-width%3D%226%22%2F%3E%3Cpath%20d%3D%22M7%2020a10%2010%200%201%201%203%205%22%20fill%3D%22none%22%20stroke%3D%22%231e4657%22%20stroke-width%3D%222.4%22%2F%3E%3Cpath%20d%3D%22M5%2015l2%207%207-2%22%20fill%3D%22none%22%20stroke%3D%22%231e4657%22%20stroke-width%3D%222.4%22%2F%3E%3C/svg%3E) 16 16,grab}';
  selectionStyle.textContent += '.image-crop-frame{border:0;outline:1px solid #4fc2df;outline-offset:0;box-shadow:none}.image-crop-photo-outline{position:absolute;box-sizing:border-box;outline:1px solid #4fc2df;outline-offset:0;pointer-events:none;transform-origin:center}.image-crop-frame [data-crop-handle],.image-crop-scene [data-crop-photo-handle]{position:absolute;width:20px;height:20px;box-sizing:border-box;border:0;border-radius:50%;background:transparent;box-shadow:none;pointer-events:auto}.image-crop-frame [data-crop-handle]::after,.image-crop-scene [data-crop-photo-handle]::after{content:"";position:absolute;left:50%;top:50%;width:8px;height:8px;box-sizing:border-box;transform:translate(-50%,-50%);border:1px solid #fff;border-radius:50%;background:#167e9d;box-shadow:0 0 0 1px #167e9d}.image-crop-frame [data-crop-handle="nw"]{left:-10px;top:-10px}.image-crop-frame [data-crop-handle="ne"]{right:-10px;top:-10px}.image-crop-frame [data-crop-handle="sw"]{left:-10px;bottom:-10px}.image-crop-frame [data-crop-handle="se"]{right:-10px;bottom:-10px}.image-crop-frame [data-crop-handle="n"],.image-crop-frame [data-crop-handle="s"]{left:50%;transform:translateX(-50%)}.image-crop-frame [data-crop-handle="n"]{top:-10px}.image-crop-frame [data-crop-handle="s"]{bottom:-10px}.image-crop-frame [data-crop-handle="e"],.image-crop-frame [data-crop-handle="w"]{top:50%;transform:translateY(-50%)}.image-crop-frame [data-crop-handle="e"]{right:-10px}.image-crop-frame [data-crop-handle="w"]{left:-10px}.image-rotation-overlay [data-image-rotate]{cursor:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2220%22%20height%3D%2220%22%20viewBox%3D%220%200%2020%2020%22%3E%3Cpath%20d%3D%22M4%2013a6%206%200%201%201%202%203%22%20fill%3D%22none%22%20stroke%3D%22%23fff%22%20stroke-width%3D%224%22%2F%3E%3Cpath%20d%3D%22M2%209l2%205%205-2%22%20fill%3D%22none%22%20stroke%3D%22%231e4657%22%20stroke-width%3D%221.5%22%2F%3E%3C%2Fsvg%3E") 10 10,grab}';
  selectionStyle.textContent += '.image-style-frame[hidden]{display:none!important}.image-style-frame.layout-style-active[data-image-selection-owner]:not(:focus-visible){outline:0!important}';
  document.head.append(selectionStyle);
  let active = null;
  let drag = null;
  let suppressClick = false;
  let cropDraft = null;
  let previewMotionActive = false;
  let replacementBusy = false;
  const cropScene = document.createElement('div');
  cropScene.className = 'image-crop-scene';
  cropScene.dataset.imageCropUi = '';
  cropScene.dataset.commentUi = '';
  cropScene.hidden = true;
  cropScene.innerHTML = '<div class="image-crop-backdrop"></div><img data-crop-photo alt="" draggable="false"><div class="image-crop-photo-outline"></div><div class="image-crop-frame"><div class="image-crop-window"><img data-crop-inside alt="" draggable="false"></div><span data-crop-handle="nw"></span><span data-crop-handle="n"></span><span data-crop-handle="ne"></span><span data-crop-handle="e"></span><span data-crop-handle="se"></span><span data-crop-handle="s"></span><span data-crop-handle="sw"></span><span data-crop-handle="w"></span></div><span data-crop-photo-handle="nw"></span><span data-crop-photo-handle="ne"></span><span data-crop-photo-handle="sw"></span><span data-crop-photo-handle="se"></span>';
  document.body.append(cropScene);
  const radiusPanel = document.createElement('section');
  radiusPanel.className = 'image-style-panel';
  radiusPanel.dataset.commentUi = '';
  radiusPanel.dataset.toolModeUi = '';
  radiusPanel.hidden = true;
  radiusPanel.innerHTML = '<header data-panel-grip><strong>이미지</strong><button type="button" data-radius-close aria-label="이미지 패널 닫기">×</button></header><div class="image-style-actions"><button type="button" data-image-crop>자르기</button><button type="button" data-image-replace>이미지 교체</button><input type="file" data-image-file accept="image/png,image/jpeg,image/webp" hidden></div><label class="image-style-opacity">불투명도<input type="range" data-image-opacity min="0" max="1" step="0.05"><output data-image-opacity-value></output></label><div class="image-style-flips" role="group" aria-label="뒤집기"><button type="button" data-image-flip="X" aria-pressed="false">좌우 뒤집기</button><button type="button" data-image-flip="Y" aria-pressed="false">상하 뒤집기</button></div><output data-image-status aria-live="polite"></output><div class="image-radius-shared"><label>모서리 반경<input type="number" min="0" max="3000" step="1" data-radius-shared aria-label="모든 모서리 반경 (px)" placeholder="—"></label><button type="button" data-radius-corners aria-label="개별 모서리 반경 편집" aria-pressed="false"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 7V5a3 3 0 0 1 3-3h2m2 0h2a3 3 0 0 1 3 3v2m0 2v2a3 3 0 0 1-3 3h-2m-2 0H5a3 3 0 0 1-3-3v-2"/></svg></button></div><div class="image-radius-corners" data-radius-grid hidden><label title="왼쪽 위 모서리"><svg aria-hidden="true" viewBox="0 0 16 16"><path class="corner-icon-frame" d="M13 3H7a4 4 0 0 0-4 4v6"/><path class="corner-icon-bend" d="M13 3H7a4 4 0 0 0-4 4"/></svg><input type="number" min="0" max="3000" step="1" data-radius="TL" aria-label="왼쪽 위 반경 (px)"></label><label title="오른쪽 위 모서리"><svg aria-hidden="true" viewBox="0 0 16 16"><path class="corner-icon-frame" d="M3 3h6a4 4 0 0 1 4 4v6"/><path class="corner-icon-bend" d="M3 3h6a4 4 0 0 1 4 4"/></svg><input type="number" min="0" max="3000" step="1" data-radius="TR" aria-label="오른쪽 위 반경 (px)"></label><label title="왼쪽 아래 모서리"><svg aria-hidden="true" viewBox="0 0 16 16"><path class="corner-icon-frame" d="M13 13H7a4 4 0 0 1-4-4V3"/><path class="corner-icon-bend" d="M13 13H7a4 4 0 0 1-4-4"/></svg><input type="number" min="0" max="3000" step="1" data-radius="BL" aria-label="왼쪽 아래 반경 (px)"></label><label title="오른쪽 아래 모서리"><svg aria-hidden="true" viewBox="0 0 16 16"><path class="corner-icon-frame" d="M3 13h6a4 4 0 0 0 4-4V3"/><path class="corner-icon-bend" d="M3 13h6a4 4 0 0 0 4-4"/></svg><input type="number" min="0" max="3000" step="1" data-radius="BR" aria-label="오른쪽 아래 반경 (px)"></label></div><button type="button" data-image-reset>↺ 초기화</button>';
  document.body.append(radiusPanel);
  window.naiFloatingPanels?.register(radiusPanel, 'image-radius');

  function objectPositionPercent(value, axis) {
    const tokens = value.split(/\s+/);
    const token = tokens[tokens.length === 1 ? (axis === 'x' ? 0 : -1) : axis === 'x' ? 0 : 1] || '50%';
    if (token === 'left' || token === 'top') return 0;
    if (token === 'right' || token === 'bottom') return 100;
    const percent = Number.parseFloat(token);
    return Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 50;
  }
  function visibleRect(img) {
    const node = sourceFrame(img);
    const rect = node.getBoundingClientRect();
    if(node!==img)return{left:rect.left,top:rect.top,width:rect.width,height:rect.height};
    const visible = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    for (let parent = node.parentElement; parent && parent !== img.closest('.slide'); parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (/hidden|clip|scroll|auto/.test(`${style.overflow} ${style.overflowX} ${style.overflowY}`)) {
        const clip = parent.getBoundingClientRect();
        visible.left = Math.max(visible.left, clip.left); visible.top = Math.max(visible.top, clip.top);
        visible.right = Math.min(visible.right, clip.right); visible.bottom = Math.min(visible.bottom, clip.bottom);
      }
    }
    return { left: visible.left, top: visible.top, width: Math.max(0, visible.right - visible.left), height: Math.max(0, visible.bottom - visible.top) };
  }
  function boundsForLayout(img) {
    const item=images.find(value=>value.img===img),frame=item?.frame;
    if(!frame?.isConnected){const rect=visibleRect(img);return{...rect,right:rect.left+rect.width,bottom:rect.top+rect.height};}
    const rect=frame.getBoundingClientRect(),visible={left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom};
    for(let parent=frame.parentElement;parent&&parent!==item.slide;parent=parent.parentElement){
      const css=getComputedStyle(parent);
      if(/hidden|clip|scroll|auto/.test(`${css.overflow} ${css.overflowX} ${css.overflowY}`)){const clip=parent.getBoundingClientRect();visible.left=Math.max(visible.left,clip.left);visible.top=Math.max(visible.top,clip.top);visible.right=Math.min(visible.right,clip.right);visible.bottom=Math.min(visible.bottom,clip.bottom);}
    }
    return{left:visible.left,top:visible.top,right:visible.right,bottom:visible.bottom,width:Math.max(0,visible.right-visible.left),height:Math.max(0,visible.bottom-visible.top)};
  }
  function snapshotForLayout(img) {
    const item=images.find(value=>value.img===img);
    return item?snapshot(item):undefined;
  }
  function planMoveForLayout(img,dx,dy) {
    const item=images.find(value=>value.img===img);
    if(!item||!Number.isFinite(dx)||!Number.isFinite(dy))throw new Error('이미지 위치를 확인할 수 없습니다.');
    const style=getStyle(item),x=style.x+dx,y=style.y+dy;
    if(!Number.isFinite(x)||!Number.isFinite(y)||x<limits.x[0]||x>limits.x[1]||y<limits.y[0]||y>limits.y[1])throw new Error('이미지 정렬 위치가 허용 범위를 벗어납니다.');
    return{before:snapshot(item),after:clean({...style,x,y})};
  }
  function moveForLayout(img,dx,dy) {
    const item=images.find(value=>value.img===img);
    if(!item)throw new Error('이미지를 찾을 수 없습니다.');
    const plan=planMoveForLayout(img,dx,dy);
    saved[item.id]={...plan.after};paint(item);
    return plan;
  }
  function restoreForLayout(img,value) {
    const item=images.find(item=>item.img===img);
    if(!item)throw new Error('이미지를 찾을 수 없습니다.');
    if(value===undefined||value===null)delete saved[item.id];else saved[item.id]={...value};
    paint(item);
  }
  function persistForLayoutBatch(nodes) {
    if(nodes?.some?.(img=>images.some(item=>item.img===img)))persist();
  }
  function baseRect(item, style = getStyle(item)) {
    const rect = visibleRect(item.img), slideRect = item.slide.getBoundingClientRect(), scale = scaleOf(item.slide);
    const left = (rect.left - slideRect.left) / scale, top = (rect.top - slideRect.top) / scale;
    const source = item.seedStyle;
    if (!source?.rotation) return { left, top };
    const centerX = left + rect.width / scale / 2, centerY = top + rect.height / scale / 2;
    return { left:centerX-source.width/2, top:centerY-source.height/2 };
  }
  const radians = degrees => degrees * Math.PI / 180;
  const rotatePoint = (x, y, angle) => { const a=radians(angle), c=Math.cos(a), s=Math.sin(a); return {x:x*c-y*s,y:x*s+y*c}; };
  function resizeHandlePoint(left,top,oldWidth,oldHeight,width,height,angle,sx,sy) {
    const center={x:left+oldWidth/2,y:top+oldHeight/2}, anchor=rotatePoint(-sx*oldWidth/2,-sy*oldHeight/2,angle), handle=rotatePoint(sx*width,sy*height,angle);
    return {x:center.x+anchor.x+handle.x,y:center.y+anchor.y+handle.y};
  }
  function rotatedBounds(left,top,width,height,angle) {
    const center={x:left+width/2,y:top+height/2},points=[[-width/2,-height/2],[width/2,-height/2],[-width/2,height/2],[width/2,height/2]].map(([x,y])=>{const p=rotatePoint(x,y,angle);return{x:center.x+p.x,y:center.y+p.y};});
    return{left:Math.min(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y)),width:Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x)),height:Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))};
  }
  function photoWorldCenter(frameLeft,frameTop,frameWidth,frameHeight,photoLeft,photoTop,photoWidth,photoHeight,angle) {
    const offset=rotatePoint(photoLeft+photoWidth/2-frameWidth/2,photoTop+photoHeight/2-frameHeight/2,angle);
    return{x:frameLeft+frameWidth/2+offset.x,y:frameTop+frameHeight/2+offset.y};
  }
  function rotatedPhotoBounds(frameLeft,frameTop,frameWidth,frameHeight,photoLeft,photoTop,photoWidth,photoHeight,angle) {
    const center=photoWorldCenter(frameLeft,frameTop,frameWidth,frameHeight,photoLeft,photoTop,photoWidth,photoHeight,angle);
    return rotatedBounds(center.x-photoWidth/2,center.y-photoHeight/2,photoWidth,photoHeight,angle);
  }
  const rotationLayer = document.createElement('div');
  rotationLayer.className = 'image-rotation-overlay';
  rotationLayer.dataset.imageCropUi = '';
  rotationLayer.dataset.commentUi = '';
  rotationLayer.hidden = true;
  rotationLayer.innerHTML = '<div class="image-selection-frame" aria-hidden="true"><span class="image-style-edge" data-resize="n"></span><span class="image-style-edge" data-resize="e"></span><span class="image-style-edge" data-resize="s"></span><span class="image-style-edge" data-resize="w"></span><span class="image-style-handle" data-resize="nw"></span><span class="image-style-handle" data-resize="ne"></span><span class="image-style-handle" data-resize="sw"></span><span class="image-style-handle" data-resize="se"></span></div><button type="button" data-image-rotate="nw" aria-label="회전"></button><button type="button" data-image-rotate="ne" aria-label="회전"></button><button type="button" data-image-rotate="sw" aria-label="회전"></button><button type="button" data-image-rotate="se" aria-label="회전"></button>';
  document.body.append(rotationLayer);
  function syncRotationLayer(item) {
    const show = active === item && item.mode === 'move' && !cropDraft && !!item.frame;
    if (item.frame) item.frame.toggleAttribute('data-image-selection-owner', show);
    if (active !== item) return;
    rotationLayer.hidden = !show;
    if (!show) return;
    const rect = item.frame.getBoundingClientRect(), cx=(rect.left+rect.right)/2, cy=(rect.top+rect.bottom)/2, s=scaleOf(item.slide);
    const style = getStyle(item), w=style.width*s, h=style.height*s, angle=style.rotation || 0;
    const selection=rotationLayer.querySelector('.image-selection-frame');
    Object.assign(selection.style,{left:`${cx-w/2}px`,top:`${cy-h/2}px`,width:`${w}px`,height:`${h}px`,transform:angle?`rotate(${angle}deg)`:''});
    for (const button of rotationLayer.querySelectorAll('[data-image-rotate]')) {
      const corner=button.dataset.imageRotate, sx=corner.endsWith('w')?-1:1, sy=corner.startsWith('n')?-1:1;
      const point=rotatePoint(sx*w/2,sy*h/2,angle), length=Math.hypot(point.x,point.y)||1, offset=22;
      Object.assign(button.style,{left:`${cx+point.x+point.x/length*offset-10}px`,top:`${cy+point.y+point.y/length*offset-10}px`});
    }
  }
  function imageRadius(img) {
    const item = images.find(value => value.img === img);
    const source = getComputedStyle(sourceFrame(img));
    return Object.fromEntries(radiusCorners.map(corner => {
      const name = { TL:'borderTopLeftRadius', TR:'borderTopRightRadius', BR:'borderBottomRightRadius', BL:'borderBottomLeftRadius' }[corner];
      return [name, item ? effectiveRadius(getStyle(item), source[name], corner) : source[name]];
    }));
  }
  function effectiveRadius(style, source, corner) { return style?.[`radius${corner}`] || source; }
  function scaleRadius(value, scale) {
    return value.replace(/(\d+(?:\.\d+)?|\.\d+)px/g, (_, amount) => `${Number(amount) * scale}px`);
  }
  function radiusShorthand(corners) {
    const values = Object.values(corners).map(value => value.trim().split(/\s+/));
    const horizontal = values.map(value => value[0]), vertical = values.map(value => value[1] || value[0]);
    return `${horizontal.join(' ')} / ${vertical.join(' ')}`;
  }
  function radiusSummary(item) {
    const corners = imageRadius(item.img), values = Object.values(corners);
    const scalar = values.map(value => /^\s*(\d+(?:\.\d+)?|\.\d+)px\s*$/.exec(value));
    return scalar.every(Boolean) && scalar.every(value => Number(value[1]) === Number(scalar[0][1])) ? scalar[0][1] : '';
  }
  function refreshRadiusPanel() {
    const selection = window.naiLayoutEditor?.selection?.() || [];
    const show = !!active && active.mode === 'move' && !cropDraft && !drag && selection.length < 2;
    if (!show) { radiusPanel.hidden = true; return; }
    if (radiusPanel.dataset.dismissed === 'true') return;
    const style=getStyle(active),opacityInput=radiusPanel.querySelector('[data-image-opacity]');
    if(document.activeElement!==opacityInput)opacityInput.value=style.opacity??Number(active.computedOpacity||1);
    radiusPanel.querySelector('[data-image-opacity-value]').textContent=`${Math.round(Number(opacityInput.value)*100)}%`;
    for(const button of radiusPanel.querySelectorAll('[data-image-flip]'))button.setAttribute('aria-pressed',String(style[`flip${button.dataset.imageFlip}`]===true));
    const wasHidden = radiusPanel.hidden;
    if (wasHidden) window.naiFloatingPanels?.place(radiusPanel, active.frame || active.img);
    const shared = radiusPanel.querySelector('[data-radius-shared]');
    if (document.activeElement !== shared) shared.value = radiusSummary(active);
    for (const input of radiusPanel.querySelectorAll('[data-radius]')) {
      const source = getComputedStyle(sourceFrame(active.img));
      const value = effectiveRadius(getStyle(active), source[{ TL:'borderTopLeftRadius', TR:'borderTopRightRadius', BR:'borderBottomRightRadius', BL:'borderBottomLeftRadius' }[input.dataset.radius]], input.dataset.radius);
      if (document.activeElement !== input) {
        const scalar = /^\s*(\d+(?:\.\d+)?|\.\d+)px\s*$/.exec(value);
        input.value = scalar?.[1] || '';
        input.placeholder = scalar ? '' : value;
        input.title = scalar ? '' : `원본: ${value}`;
      }
    }
  }
  let radiusEdit = null;
  let panelEdit = null;
  function startRadiusEdit() { if (active && !radiusEdit) radiusEdit = { item:active, before:snapshot(active) }; }
  function finishRadiusEdit(cancel = false) {
    if (!radiusEdit) return;
    const { item, before, invalid } = radiusEdit; radiusEdit = null;
    if (cancel || invalid) {
      restoreSaved(item, before);
      const input = document.activeElement;
      if (cancel && radiusPanel.contains(input)) {
        if (input.matches('[data-radius-shared]')) input.value = radiusSummary(item);
        else if (input.matches('[data-radius]')) {
          const value = imageRadius(item.img)[{ TL:'borderTopLeftRadius', TR:'borderTopRightRadius', BR:'borderBottomRightRadius', BL:'borderBottomLeftRadius' }[input.dataset.radius]];
          const scalar = /^\s*(\d+(?:\.\d+)?|\.\d+)px\s*$/.exec(value);
          input.value = scalar?.[1] || '';
        }
      }
    }
    else if (!sameStyle(before, snapshot(item))) { persist(); recordChange(item, before); }
    refreshRadiusPanel();
  }
  function changeRadius(input) {
    if (active && !radiusEdit) startRadiusEdit();
    const normalized = normalizeRadius(input.valueAsNumber);
    if (!radiusEdit || active !== radiusEdit.item) return;
    if (input.value === '' || normalized === null) { radiusEdit.invalid = true; return; }
    radiusEdit.invalid = false;
    const item = radiusEdit.item, style = getStyle(item), value = `${normalized}px`;
    const corners = input.matches('[data-radius-shared]') ? radiusCorners : [input.dataset.radius];
    corners.forEach(corner => { style[`radius${corner}`] = value; });
    setStyle(item, style); paint(item); refreshRadiusPanel();
  }
  radiusPanel.addEventListener('focusin', event => { if (event.target.matches('input')) startRadiusEdit(); });
  radiusPanel.addEventListener('input', event => { if (event.target.matches('input')) changeRadius(event.target); });
  radiusPanel.addEventListener('focusout', event => { if (event.target.matches('input')) finishRadiusEdit(); });
  radiusPanel.addEventListener('keydown', event => {
    if (!event.target.matches('input')) return;
    if (event.key === 'Enter') { event.preventDefault(); finishRadiusEdit(); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finishRadiusEdit(true); }
  });
  radiusPanel.querySelector('[data-radius-corners]').addEventListener('click', event => {
    const grid = radiusPanel.querySelector('[data-radius-grid]'), expanded = grid.hidden;
    grid.hidden = !expanded; event.currentTarget.setAttribute('aria-pressed', String(expanded));
    refreshRadiusPanel();
  });
  radiusPanel.querySelector('[data-radius-close]').addEventListener('click', () => { finishRadiusEdit(); radiusPanel.dataset.dismissed = 'true'; radiusPanel.hidden = true; });
  radiusPanel.querySelector('[data-image-crop]').addEventListener('click',()=>setMode('crop'));
  const imageFileInput=radiusPanel.querySelector('[data-image-file]');
  radiusPanel.querySelector('[data-image-replace]').addEventListener('click',()=>{if(active&&!replacementBusy)imageFileInput.click();});
  imageFileInput.addEventListener('change',async()=>{const file=imageFileInput.files?.[0];imageFileInput.value='';if(file)await replaceSelectedImage(file);});
  const opacityInput=radiusPanel.querySelector('[data-image-opacity]');
  opacityInput.addEventListener('focus',startPanelEdit);
  opacityInput.addEventListener('input',()=>changeImageOpacity(opacityInput.value));
  opacityInput.addEventListener('change',()=>finishPanelEdit());
  opacityInput.addEventListener('focusout',()=>finishPanelEdit());
  radiusPanel.querySelectorAll('[data-image-flip]').forEach(button=>button.addEventListener('click',()=>toggleImageFlip(button.dataset.imageFlip)));
  radiusPanel.querySelector('[data-image-reset]').addEventListener('click',resetImageStyle);
  function defaultStyle(item) {
    if (item.seedStyle?.width >= 1 && item.seedStyle?.height >= 1) return { ...item.seedStyle };
    const img = item.img;
    const seed = bakedStyle(img, item.slide);
    if (seed?.width >= 1 && seed?.height >= 1) { item.seedStyle = seed; return { ...seed }; }
    const rect = visibleRect(img);
    const scale = item.slide.offsetWidth ? item.slide.getBoundingClientRect().width / item.slide.offsetWidth : 1;
    const computed = getComputedStyle(img);
    return { width: Math.max(1, rect.width / scale), height: Math.max(1, rect.height / scale), x: 0, y: 0, zoom: 100, cropX: objectPositionPercent(computed.objectPosition, 'x'), cropY: objectPositionPercent(computed.objectPosition, 'y'), fit: computed.objectFit === 'contain' ? 'contain' : 'cover' };
  }
  function getStyle(item) { return cropDraft?.item === item ? { ...cropDraft.style } : { ...defaultStyle(item), ...clean(saved[item.id]) }; }
  function setStyle(item, style) {
    const value = clean(style);
    if (cropDraft?.item === item) cropDraft.style = value;
    else saved[item.id] = value;
  }
  function imageGeometry(style, naturalWidth, naturalHeight) {
    if (Number.isFinite(style.imageWidth) && Number.isFinite(style.imageX) && Number.isFinite(style.imageY)) {
      const width = style.imageWidth;
      return { width, height: width * naturalHeight / naturalWidth, left: style.imageX, top: style.imageY };
    }
    const fitScale = style.fit === 'contain' ? Math.min(style.width / naturalWidth, style.height / naturalHeight) : Math.max(style.width / naturalWidth, style.height / naturalHeight);
    const width = naturalWidth * fitScale * style.zoom / 100;
    const height = naturalHeight * fitScale * style.zoom / 100;
    return { width, height, left: (style.width - width) * style.cropX / 100, top: (style.height - height) * style.cropY / 100 };
  }
  function snapshot(item) {
    const style = saved[item.id];
    return style === undefined ? null : style && typeof style === 'object' && !Array.isArray(style) ? { ...style } : style;
  }
  function photoGeometry(style, item) {
    const width = item.img.naturalWidth || Number(item.img.getAttribute('width')) || style.width;
    const height = item.img.naturalHeight || Number(item.img.getAttribute('height')) || style.height;
    return imageGeometry(style, width, height);
  }
  function explicitGeometry(style, item) {
    const geometry = photoGeometry(style, item);
    return { ...style, imageWidth: geometry.width, imageX: geometry.left, imageY: geometry.top };
  }
  function restoreSaved(item, style, persistNow = true) {
    if (style === null) delete saved[item.id];
    else saved[item.id] = style && typeof style === 'object' ? { ...style } : style;
    paint(item);
    if (active === item) refresh();
    if (persistNow) persist();
  }
  function sameStyle(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const fields = Object.keys(a);
    return fields.length === Object.keys(b).length && fields.every(field => a[field] === b[field]);
  }
  function recordChange(item, before, after = snapshot(item)) {
    if (sameStyle(before, after)) return;
    window.naiEditHistory?.record({ undo: () => restoreSaved(item, before), redo: () => restoreSaved(item, after) });
  }
  function freezeMirrorMotion(clone) {
    for (const effect of clone.getAnimations?.() || []) if (effect.constructor?.name === 'CSSAnimation' || effect.constructor?.name === 'CSSTransition') effect.cancel();
    for (const property of ['animation-name','animation-duration','animation-timing-function','animation-delay','animation-iteration-count','animation-direction','animation-fill-mode','animation-play-state','animation-composition','transition-property','transition-duration','transition-timing-function','transition-delay','transition-behavior']) clone.style.removeProperty(property);
    if (clone.style.getPropertyValue('animation') !== 'none' || clone.style.getPropertyPriority('animation') !== 'important') clone.style.setProperty('animation', 'none', 'important');
    if (clone.style.getPropertyValue('transition') !== 'none' || clone.style.getPropertyPriority('transition') !== 'important') clone.style.setProperty('transition', 'none', 'important');
  }
  function mirrorAnimationDescriptors(source, clone) {
    const style = getComputedStyle(source);
    clone.style.removeProperty('animation');
    for (const [property, value] of Object.entries({
      'animation-name':style.animationName,'animation-duration':style.animationDuration,
      'animation-timing-function':style.animationTimingFunction,'animation-delay':style.animationDelay,
      'animation-iteration-count':style.animationIterationCount,'animation-direction':style.animationDirection,
      'animation-fill-mode':style.animationFillMode,'animation-play-state':style.animationPlayState,
      'animation-composition':style.animationComposition || 'replace'
    })) clone.style.setProperty(property, value, 'important');
    for (const [property, value] of Object.entries({
      'transition-property':style.transitionProperty,'transition-duration':style.transitionDuration,
      'transition-timing-function':style.transitionTimingFunction,'transition-delay':style.transitionDelay,
      'transition-behavior':style.transitionBehavior || 'normal'
    })) clone.style.setProperty(property, value, 'important');
  }
  function previewMotion(img, sourceEffect) {
    const item = images.find(value => value.img === img), clone = item?.frame?.querySelector('.image-style-viewport img');
    if (!clone || sourceEffect?.constructor?.name !== 'CSSAnimation') return;
    previewMotionActive = true;
    mirrorAnimationDescriptors(img, clone);
    const name = sourceEffect.animationName;
    const sourceMatches = (img.getAnimations?.() || []).filter(effect => effect.constructor?.name === 'CSSAnimation' && effect.animationName === name);
    const cloneMatches = (clone.getAnimations?.() || []).filter(effect => effect.constructor?.name === 'CSSAnimation' && effect.animationName === name);
    const index = sourceMatches.indexOf(sourceEffect), mirror = cloneMatches[index];
    if (!mirror) return;
    try {
      mirror.updatePlaybackRate?.(sourceEffect.playbackRate);
      if (sourceEffect.startTime != null) mirror.startTime = sourceEffect.startTime;
      mirror.currentTime = sourceEffect.currentTime;
      if (sourceEffect.playState === 'paused') mirror.pause(); else mirror.play();
    } catch (error) { if (error.name !== 'InvalidStateError') throw error; }
  }
  function endPreviewMotion() {
    previewMotionActive = false;
    for (const item of images) {
      const clone = item.frame?.querySelector('.image-style-viewport img');
      if (clone) freezeMirrorMotion(clone);
    }
  }
  function refreshAfterAnimation(img = null) {
    for (const item of images) if (!img || item.img === img) paint(item);
  }
  function scaleOf(slide) { return slide.offsetWidth ? slide.getBoundingClientRect().width / slide.offsetWidth : 1; }
  function paint(item) {
    const img = item.img;
    if (!img.isConnected) return;
    if (window.naiLayoutEditor?.isDeleted?.(img)) {
      img.style.visibility = 'hidden';
      if (item.frame) { item.frame.hidden = true; item.frame.removeAttribute('data-image-selection-owner'); }
      if (active === item) {
        img.classList.remove('image-style-active');
        active = null;
        rotationLayer.hidden = true;
        refresh();
      }
      return;
    }
    const sourceOverride=clean(saved[item.id]).src;
    if(sourceOverride){if(img.getAttribute('src')!==sourceOverride)img.setAttribute('src',sourceOverride);img.removeAttribute('srcset');item.replacementApplied=true;}
    else if(item.replacementApplied){if(item.originalSrc)img.setAttribute('src',item.originalSrc);else img.removeAttribute('src');if(item.originalSrcset!==null)img.setAttribute('srcset',item.originalSrcset);item.replacementApplied=false;}
    if (item.frame) item.frame.hidden = false;
    const rect = visibleRect(img);
    const stackOrder=window.naiLayoutEditor?.stackOrderForNode?.(img);
    if (!Object.keys(clean(saved[item.id])).length && active !== item && stackOrder===undefined) {
      restoreImageAnchorHit(item);
      img.style.visibility = item.originalVisibility;
      img.style.setProperty('opacity', item.originalOpacity, item.originalOpacityPriority);
      img.style.pointerEvents = item.originalPointerEvents;
      item.frame?.removeAttribute('data-image-selection-owner');
      item.frame?.remove();
      item.frame = null;
      syncRotationLayer(item);
      return;
    }
    if (!rect.width || !rect.height) { if (active === item) rotationLayer.hidden = true; return; }
    if (!item.frame) {
      const frame = document.createElement('span');
      frame.className = 'image-style-frame';
      frame.dataset.imageStyleId = item.id;
      frame.setAttribute('aria-hidden', 'true');
      frame.innerHTML = '<span class="image-style-viewport"><img aria-hidden="true"></span>';
      const clone = frame.querySelector('img');
      clone.alt = '';
      clone.draggable = false;
      clone.src = img.currentSrc || img.src;
      let anchor = img;
      while (anchor.parentElement && anchor.parentElement !== item.slide) anchor = anchor.parentElement;
      item.anchor = anchor;
      anchor.after(frame);
      img.style.setProperty('opacity', '0', 'important');
      img.style.pointerEvents = 'none';
      item.frame = frame;
    }
    suppressImageAnchorHit(item);
    const style = getStyle(item);
    const frame = item.frame;
    const anchorZ = getComputedStyle(item.anchor || img).zIndex;
    frame.style.zIndex = stackOrder===undefined?(anchorZ === 'auto' ? '' : anchorZ):String(stackOrder);
    img.style.pointerEvents = 'none';
    const clone = frame.querySelector('img');
    const sourceURL=img.currentSrc||img.src;if(clone.src!==sourceURL)clone.src=sourceURL;
    const scale = scaleOf(item.slide);
    const slideRect = item.slide.getBoundingClientRect();
    frame.style.setProperty('--image-ui-scale',String(1/scale));
    const geometry = imageGeometry(style, img.naturalWidth || style.width, img.naturalHeight || style.height);
    const origin = baseRect(item, style);
    frame.style.left = `${origin.left + style.x}px`;
    frame.style.top = `${origin.top + style.y}px`;
    frame.style.width = `${style.width}px`;
    frame.style.height = `${style.height}px`;
    frame.style.transformOrigin = 'center';
    frame.style.transform = style.rotation ? `rotate(${style.rotation}deg)` : '';
    Object.assign(frame.style, imageRadius(img));
    frame.dataset.selected = String(active === item);
    frame.dataset.mode = item.mode;
    if (Number.isFinite(style.imageWidth) && Number.isFinite(style.imageX) && Number.isFinite(style.imageY)) frame.dataset.naiImageGeometry = 'explicit';
    else delete frame.dataset.naiImageGeometry;
    clone.style.width = `${geometry.width}px`;
    clone.style.height = `${geometry.height}px`;
    clone.style.left = `${geometry.left}px`;
    clone.style.top = `${geometry.top}px`;
    clone.style.transformOrigin='center';
    clone.style.transform=`${style.flipX?'scaleX(-1)':''} ${style.flipY?'scaleY(-1)':''}`.trim();
    img.style.setProperty('opacity', item.originalOpacity, item.originalOpacityPriority);
    item.computedOpacity = style.opacity ?? Number(getComputedStyle(img).opacity);
    img.style.setProperty('opacity', '0', 'important');
    const computed = getComputedStyle(img);
    clone.style.visibility = 'visible';
    clone.style.opacity = String(item.computedOpacity);
    clone.style.filter = computed.filter;
    clone.style.mixBlendMode = computed.mixBlendMode;
    clone.style.border = computed.border;
    if (!previewMotionActive) freezeMirrorMotion(clone);
    syncCropScene(item);
    syncRotationLayer(item);
  }
  function syncCropScene(item = cropDraft?.item) {
    if (!cropDraft || cropDraft.item !== item || !item.frame) {
      cropScene.hidden = true;
      images.forEach(({ frame }) => frame?.removeAttribute('data-portal-crop'));
      return;
    }
    const clone = item.frame.querySelector('.image-style-viewport img');
    if (!clone) return;
    const style=getStyle(item), slideRect=item.slide.getBoundingClientRect(), slideScale=scaleOf(item.slide), origin=baseRect(item,style);
    const frameLeft=slideRect.left+(origin.left+style.x)*slideScale, frameTop=slideRect.top+(origin.top+style.y)*slideScale;
    const frameWidth=style.width*slideScale, frameHeight=style.height*slideScale, photo=photoGeometry(style,item);
    const angle=style.rotation||0, frameCenter={x:frameLeft+frameWidth/2,y:frameTop+frameHeight/2};
    const photoCenterLocal={x:frameLeft+(photo.left+photo.width/2)*slideScale,y:frameTop+(photo.top+photo.height/2)*slideScale};
    const photoCenterDelta=rotatePoint(photoCenterLocal.x-frameCenter.x,photoCenterLocal.y-frameCenter.y,angle);
    const photoCenter={x:frameCenter.x+photoCenterDelta.x,y:frameCenter.y+photoCenterDelta.y};
    const boundsAt=(center,w,h)=>{const points=[[-w/2,-h/2],[w/2,-h/2],[-w/2,h/2],[w/2,h/2]].map(([x,y])=>{const p=rotatePoint(x,y,angle);return{x:center.x+p.x,y:center.y+p.y};});return{left:Math.min(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y)),right:Math.max(...points.map(p=>p.x)),bottom:Math.max(...points.map(p=>p.y))};};
    const frameRect=boundsAt(frameCenter,frameWidth,frameHeight), photoRect=boundsAt(photoCenter,photo.width*slideScale,photo.height*slideScale);
    const left = Math.min(frameRect.left, photoRect.left), top = Math.min(frameRect.top, photoRect.top);
    const right = Math.max(frameRect.right, photoRect.right), bottom = Math.max(frameRect.bottom, photoRect.bottom);
    const width = right - left, height = bottom - top;
    let portal = cropDraft.portal;
    if (!portal || !drag?.crop) {
      const sidebar = document.querySelector('.page-sidebar'), toolbar = document.querySelector('.editor-toolbar,.toolbar');
      const safeLeft = Math.max(24, (sidebar?.getBoundingClientRect().right || 0) + 20), safeRight = innerWidth - 24;
      const safeTop = Math.max(64, (document.querySelector('.canvas-page-navigation')?.getBoundingClientRect().bottom || 0) + 16);
      const safeBottom = Math.min(innerHeight - 24, (toolbar?.getBoundingClientRect().top || innerHeight) - 20);
      const availableWidth = Math.max(1, safeRight - safeLeft - 48), availableHeight = Math.max(1, safeBottom - safeTop - 48);
      const fits = left >= safeLeft + 24 && top >= safeTop + 24 && right <= safeRight - 24 && bottom <= safeBottom - 24;
      const sceneScale = fits ? 1 : Math.min(1, availableWidth / width, availableHeight / height);
      const originX = fits ? 0 : safeLeft + (safeRight - safeLeft - width * sceneScale) / 2 - left * sceneScale;
      const originY = fits ? 0 : safeTop + (safeBottom - safeTop - height * sceneScale) / 2 - top * sceneScale;
      portal = { fits, sceneScale, originX, originY };
      cropDraft.portal = portal;
    }
    const { fits, sceneScale, originX, originY } = portal;
    cropScene.hidden = false;
    cropScene.dataset.fitted = String(!fits);
    cropScene.dataset.sceneScale = String(sceneScale);
    cropScene.dataset.originX = String(originX);
    cropScene.dataset.originY = String(originY);
    const portalPhoto = cropScene.querySelector('[data-crop-photo]');
    if (portalPhoto.src !== (clone.currentSrc || clone.src)) portalPhoto.src = clone.currentSrc || clone.src;
    Object.assign(portalPhoto.style, { left:`${originX+(photoCenter.x-photo.width*slideScale/2)*sceneScale}px`,top:`${originY+(photoCenter.y-photo.height*slideScale/2)*sceneScale}px`,width:`${photo.width*slideScale*sceneScale}px`,height:`${photo.height*slideScale*sceneScale}px`,transformOrigin:'center',transform:`${angle?`rotate(${angle}deg)`:''} ${style.flipX?'scaleX(-1)':''} ${style.flipY?'scaleY(-1)':''}`.trim(),opacity:.38,filter:clone.style.filter,border:clone.style.border });
    const photoOutline=cropScene.querySelector('.image-crop-photo-outline');
    Object.assign(photoOutline.style,{left:`${originX+(photoCenter.x-photo.width*slideScale/2)*sceneScale}px`,top:`${originY+(photoCenter.y-photo.height*slideScale/2)*sceneScale}px`,width:`${photo.width*slideScale*sceneScale}px`,height:`${photo.height*slideScale*sceneScale}px`,transformOrigin:'center',transform:angle?`rotate(${angle}deg)`:'' ,borderRadius:getComputedStyle(clone).borderRadius});
    const portalFrame = cropScene.querySelector('.image-crop-frame');
    const portalRadius = imageRadius(item.img), radiusScale = slideScale * sceneScale;
    Object.assign(portalFrame.style, {left:`${originX+(frameCenter.x-frameWidth/2)*sceneScale}px`,top:`${originY+(frameCenter.y-frameHeight/2)*sceneScale}px`,width:`${frameWidth*sceneScale}px`,height:`${frameHeight*sceneScale}px`,transformOrigin:'center',transform:angle?`rotate(${angle}deg)`:'' ,borderTopLeftRadius:scaleRadius(portalRadius.borderTopLeftRadius,radiusScale),borderTopRightRadius:scaleRadius(portalRadius.borderTopRightRadius,radiusScale),borderBottomRightRadius:scaleRadius(portalRadius.borderBottomRightRadius,radiusScale),borderBottomLeftRadius:scaleRadius(portalRadius.borderBottomLeftRadius,radiusScale)});
    const inside = cropScene.querySelector('[data-crop-inside]');
    if (inside.src !== (clone.currentSrc || clone.src)) inside.src = clone.currentSrc || clone.src;
    Object.assign(inside.style, {
      left:`${photo.left*slideScale*sceneScale}px`, top:`${photo.top*slideScale*sceneScale}px`,
      width:`${photo.width*slideScale*sceneScale}px`, height:`${photo.height*slideScale*sceneScale}px`,
      opacity:item.computedOpacity, filter:clone.style.filter, border:clone.style.border,transform:`${style.flipX?'scaleX(-1)':''} ${style.flipY?'scaleY(-1)':''}`.trim(),transformOrigin:'center'
    });
    for (const handle of cropScene.querySelectorAll('[data-crop-photo-handle]')) {
      const [vertical, horizontal] = handle.dataset.cropPhotoHandle.split('');
      const localX=(horizontal==='w'?-photo.width/2:photo.width/2)*slideScale, localY=(vertical==='n'?-photo.height/2:photo.height/2)*slideScale;
      const offset=rotatePoint(localX,localY,angle);
      Object.assign(handle.style, {
        left:`${originX+(photoCenter.x+offset.x)*sceneScale}px`,top:`${originY+(photoCenter.y+offset.y)*sceneScale}px`
      });
    }
    item.frame.dataset.portalCrop = 'true';
    cropDraft.sceneScale = sceneScale;
    cropDraft.sceneOrigin = { x: originX, y: originY };
    cropDraft.frameRect = frameRect;
    cropDraft.photoRect = photoRect;
  }
  function repaint() { images.forEach(paint); }
  function imageSource(img) {
    const src = img.currentSrc || img.src;
    if (!/^data:image\/svg\+xml(?:;charset=[^,;]+)?(?:;base64)?,/i.test(src) || /;base64,/i.test(src)) return src;
    const payload = decodeURIComponent(src.slice(src.indexOf(',') + 1));
    const bytes = new TextEncoder().encode(payload);
    let binary = '';
    bytes.forEach(byte => { binary += String.fromCharCode(byte); });
    return `data:image/svg+xml;base64,${btoa(binary)}`;
  }
  function captureImage(img) {
    const item = images.find(value => value.img === img);
    if (!item || window.naiLayoutEditor?.isDeleted?.(img)) throw new Error('선택한 이미지를 복제할 수 없습니다.');
    if (cropDraft?.item === item) commitCrop();
    const style = getStyle(item), origin=baseRect(item,style);
    const geometry = imageGeometry(style, img.naturalWidth || style.width, img.naturalHeight || style.height);
    const computed = getComputedStyle(img);
    const anchorZ=getComputedStyle(item.frame||item.anchor||img).zIndex;
    const frameStyle={position:'absolute',left:`${origin.left+style.x}px`,top:`${origin.top+style.y}px`,width:`${style.width}px`,height:`${style.height}px`,overflow:'hidden',borderRadius:radiusShorthand(imageRadius(img)),zIndex:anchorZ};
    if(style.rotation)frameStyle.transform=`rotate(${style.rotation}deg)`;
    const imageStyle={ position:'absolute', left:`${geometry.left}px`, top:`${geometry.top}px`, width:`${geometry.width}px`, height:`${geometry.height}px`, objectFit:'fill', objectPosition:'0% 0%', border:computed.border, opacity:style.opacity??item.computedOpacity, transform:`${style.flipX?'scaleX(-1)':''} ${style.flipY?'scaleY(-1)':''}`.trim(), transformOrigin:'center' };
    return { tag:'div', style:frameStyle, attrs:{}, children:[{ tag:'img', style:imageStyle, attrs:{ src:imageSource(img), alt:img.alt || '', width:img.naturalWidth || 1, height:img.naturalHeight || 1 }, children:[] }] };
  }
  window.naiImageEditor = { capture: captureImage, close, finishHistory:finishRadiusEdit, boundsForLayout, snapshotForLayout, planMoveForLayout, moveForLayout, restoreForLayout, persistForLayoutBatch, enterCrop() { setMode('crop'); }, commitCrop, cancelCrop, previewMotion, endPreviewMotion, refreshAfterAnimation, get isBusy() { return !!drag; }, get isCropping() { return !!cropDraft; }, get selectedNode() { return active?.img || null; }, orderNodeForLayout(img) { return images.find(value=>value.img===img)?img:null; }, paintNodeForLayout(img) { const item=images.find(value=>value.img===img);if(!item)return img;let anchor=item.anchor||img;while(anchor.parentElement&&anchor.parentElement!==item.slide)anchor=anchor.parentElement;return item.frame||anchor; }, selectNode(img) { const item=images.find(value=>value.img===img); if(item) activate(item); }, registerRoot(root) { root.matches?.('img') && registerImage(root); root.querySelectorAll?.('img').forEach(registerImage); }, unregisterRoot(root) {
    if (cropDraft && root.contains(cropDraft.item.img)) cancelCrop();
    const dropped = images.filter(item => root.contains(item.img));
    if (drag && dropped.includes(drag.item)) cancelDrag();
    if (dropped.includes(active)) close();
    dropped.forEach(item => {
      item.frame?.remove(); item.frame = null;
      item.img.style.visibility = item.originalVisibility; item.img.style.setProperty('opacity', item.originalOpacity, item.originalOpacityPriority); item.img.style.pointerEvents = item.originalPointerEvents;
      item.img.classList.remove('image-style-active');
    });
  } };
  document.addEventListener('nai-element-lifecycle', event => {
    const { type, node } = event.detail || {};
    if (!node) return;
    if (type === 'remove') window.naiImageEditor.unregisterRoot(node);
    else window.naiImageEditor.registerRoot(node);
  });
  function setMode(mode) {
    if (!active) return;
    if (mode === 'crop') beginCrop(); else commitCrop();
    if (!active) return;
    active.mode = mode;
    refresh(); paint(active);
  }
  function beginCrop() {
    if (!active || cropDraft) return;
    window.naiLayoutEditor?.clearSnapGuides?.();
    const item = active;
    cropDraft = { item, before: snapshot(item), original: getStyle(item), style: getStyle(item), undo:[], redo:[] };
    item.mode = 'crop';
    window.naiEditHistory?.setBusy('image-crop', true);
    refresh();
  }
  function recordCropGesture(before, after) {
    if (!cropDraft || sameStyle(before,after) || visuallySame(cropDraft.item,before,after)) return;
    cropDraft.undo.push({before:{...before},after:{...after}});
    if(cropDraft.undo.length>50)cropDraft.undo.shift();
    cropDraft.redo.length=0;
  }
  function replayCropGesture(direction) {
    if(!cropDraft||drag)return;
    const from=direction==='undo'?cropDraft.undo:cropDraft.redo,to=direction==='undo'?cropDraft.redo:cropDraft.undo,edit=from.pop();
    if(!edit)return;
    to.push(edit);
    cropDraft.style={...(direction==='undo'?edit.before:edit.after)};
    paint(cropDraft.item);
    if(active===cropDraft.item)refresh();
  }
  function visuallySame(item, before, after) {
    const base = { ...defaultStyle(item), ...clean(before) }, next = { ...defaultStyle(item), ...clean(after) };
    const beforePhoto = photoGeometry(base, item), afterPhoto = photoGeometry(next, item);
    return ['width','height','x','y'].every(key => Math.abs(base[key] - next[key]) < .01) &&
      ['width','height','left','top'].every(key => Math.abs(beforePhoto[key] - afterPhoto[key]) < .01);
  }
  function commitCrop() {
    if (!cropDraft) return;
    if (drag?.crop) cancelDrag();
    window.naiLayoutEditor?.clearSnapGuides?.();
    const draft = cropDraft;
    cropDraft = null;
    draft.item.mode = 'move';
    window.naiEditHistory?.setBusy('image-crop', false);
    let changed = !visuallySame(draft.item, draft.before, draft.style), persisted = true;
    if (changed) {
      saved[draft.item.id] = clean(draft.style);
      persisted = persist();
      recordChange(draft.item, draft.before);
    }
    paint(draft.item);
    if (active === draft.item) {
      refresh();
      if (changed && !persisted) notifyStatus('현재 탭에서만 유지');
    }
    syncCropScene();
  }
  function cancelCrop() {
    if (!cropDraft) return;
    window.naiLayoutEditor?.clearSnapGuides?.();
    const item = cropDraft.item;
    if (drag?.item === item) cancelDrag();
    cropDraft = null;
    item.mode = 'move';
    window.naiEditHistory?.setBusy('image-crop', false);
    syncCropScene();
    paint(item);
    if (active === item) refresh();
  }
  function cancelDrag() {
    if (!drag) return;
    const { frame, item, pointerId, savedBefore, crop, cropBefore, captureTarget, moved } = drag;
    if (crop) cropDraft.style = cropBefore;
    else if (savedBefore) saved[item.id] = savedBefore; else delete saved[item.id];
    drag = null;
    window.naiEditHistory?.setBusy('image-drag', false);
    if (captureTarget?.hasPointerCapture?.(pointerId)) captureTarget.releasePointerCapture?.(pointerId);
    else if (frame?.hasPointerCapture?.(pointerId)) frame.releasePointerCapture?.(pointerId);
    if (moved) suppressClick = true;
    window.naiLayoutEditor?.clearSnapGuides?.();
    paint(item);
    if (active === item) refresh();
  }
  function close() {
    finishRadiusEdit(); radiusPanel.hidden = true;
    cancelDrag();
    commitCrop();
    const previous = active;
    active?.img.classList.remove('image-style-active');
    active = null;
    rotationLayer.hidden = true;
    refresh();
    if (previous) paint(previous);
  }
  function refresh() {
    refreshRadiusPanel();
    document.dispatchEvent(new CustomEvent('nai-image-mode-change', { detail: { active: !!active, cropping: !!cropDraft } }));
  }
  function notifyStatus(message) {
    if (window.naiToolModeStatus?.announce) window.naiToolModeStatus.announce(message);
    else { const status=document.querySelector('#nai-tool-status'); if(status) status.textContent=message; }
  }
  function activate(item) {
    if (active !== item) { close(); item.mode = 'move'; }
    replacementSequence++;
    delete radiusPanel.dataset.dismissed;
    window.naiTextStyleEditor?.close();
    document.activeElement?.blur?.();
    active = item;
    active.img.classList.add('image-style-active');
    refresh();
    paint(active);
  }
  function persist() {
    try { window.naiWorkspacePersist(key, JSON.stringify(saved)); return true; }
    catch { notifyStatus('현재 탭에서만 유지'); return false; }
  }
  let replacementSequence = 0;
  function startPanelEdit() { if(active&&!panelEdit)panelEdit={item:active,before:snapshot(active)}; }
  function finishPanelEdit(cancel=false) {
    if(!panelEdit)return;const edit=panelEdit;panelEdit=null;
    if(cancel)restoreSaved(edit.item,edit.before);
    else if(!sameStyle(edit.before,snapshot(edit.item))){persist();recordChange(edit.item,edit.before);}
    refresh();
  }
  function changeImageOpacity(value) {
    if(!active)return;if(!panelEdit)startPanelEdit();if(panelEdit?.item!==active)return;
    const opacity=Number(value);if(!Number.isFinite(opacity)||opacity<0||opacity>1)return;
    const style=getStyle(active);style.opacity=opacity;setStyle(active,style);paint(active);refresh();
  }
  function toggleImageFlip(axis) {
    if(!active||!['X','Y'].includes(axis)||cropDraft||replacementBusy)return;finishPanelEdit();
    const item=active,before=snapshot(item),style=getStyle(item),field=`flip${axis}`;
    if(style[field])delete style[field];else style[field]=true;
    setStyle(item,style);paint(item);refresh();persist();recordChange(item,before);
  }
  function resetImageStyle() {
    if(!active||cropDraft||replacementBusy)return;finishPanelEdit();
    const item=active,before=snapshot(item),current=getStyle(item),next={...defaultStyle(item)};
    for(const field of ['radiusTL','radiusTR','radiusBR','radiusBL','src'])if(current[field]!==undefined)next[field]=current[field];
    setStyle(item,next);paint(item);refresh();persist();recordChange(item,before);
    radiusPanel.querySelector('[data-image-status]').textContent='초기화했습니다';
  }
  async function replaceSelectedImage(file) {
    const item=active,img=item?.img;if(!item||!img||cropDraft||replacementBusy)return;
    if(window.naiWorkspaceExporting||window.naiCommentBusy||window.parent?.naiWorkspaceExporting||window.parent?.naiCommentBusy)throw new Error('현재 작업이 끝난 뒤 이미지를 교체해 주세요.');
    const sequence=++replacementSequence,documentId=document.querySelector('meta[name="nai-document-id"]')?.content||'',page=item.slide.closest('.page');
    replacementBusy=true;window.naiEditHistory?.setBusy('image-replace',true);radiusPanel.querySelector('[data-image-status]').textContent='이미지를 확인하고 있습니다…';
    try{
      const prepare=window.naiElementTools?.prepareImageDataURL;if(typeof prepare!=='function')throw new Error('이미지 교체 도구를 사용할 수 없습니다.');
      const prepared=await prepare(file);
      if(sequence!==replacementSequence||active!==item||item.img!==img||!img.isConnected||(document.querySelector('meta[name="nai-document-id"]')?.content||'')!==documentId||(page&&!page.classList.contains('active')))throw new Error('선택한 이미지가 바뀌었습니다. 다시 선택해 주세요.');
      if(!prepared?.dataURL||prepared.dataURL.length>440*1024||!/^data:image\/(?:png|jpeg|webp);base64,/i.test(prepared.dataURL))throw new Error('이미지 파일을 확인할 수 없습니다.');
      const before=snapshot(item),style=getStyle(item);style.src=prepared.dataURL;delete style.imageWidth;delete style.imageX;delete style.imageY;
      setStyle(item,style);paint(item);refresh();persist();recordChange(item,before);
      radiusPanel.querySelector('[data-image-status]').textContent='이미지를 교체했습니다';
    }catch(error){if(active===item)radiusPanel.querySelector('[data-image-status]').textContent=error?.message||'이미지를 교체할 수 없습니다.';}
    finally{replacementBusy=false;window.naiEditHistory?.setBusy('image-replace',false);}
  }
  function handoffLateDuplicate(event, current) {
    const { item, savedBefore, x, y } = current;
    restoreSaved(item, savedBefore, false);
    drag = null;
    window.naiEditHistory?.setBusy('image-drag', false);
    window.naiLayoutEditor?.clearSnapGuides?.();
    window.naiLayoutEditor?.selectNodes?.([item.img]);
    const rect=item.slide.getBoundingClientRect(),scale=scaleOf(item.slide);
    const start={x:(x-rect.left)/scale,y:(y-rect.top)/scale};
    const started=window.naiElementTools?.duplicateLayoutSelection?.(event,current.captureTarget||current.frame,item.slide,start,false);
    if(!started){drag=current;window.naiEditHistory?.setBusy('image-drag',true);return false;}
    event.preventDefault(); event.stopImmediatePropagation();
    return true;
  }
  document.addEventListener('pointerdown', event => {
    if (cropDraft && !event.target.closest?.('[data-tool-mode-ui]') && (!cropScene.contains(event.target) || event.target.closest('.image-crop-backdrop'))) commitCrop();
  }, true);
  document.addEventListener('nai-before-save', commitCrop);
  document.addEventListener('nai-before-save', () => finishRadiusEdit());
  document.addEventListener('pointerdown', event => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (event.button !== 0) return;
    if (cropScene.contains(target)) {
      if (!cropDraft) return;
      const item = cropDraft.item;
      let cropHandle = target.closest('[data-crop-handle]'), photoHandle = target.closest('[data-crop-photo-handle]');
      const photo = target.closest('[data-crop-photo]');
      if(cropHandle||photoHandle){
        const candidates=[...cropScene.querySelectorAll('[data-crop-handle],[data-crop-photo-handle]')].flatMap(node=>{
          const rect=node.getBoundingClientRect(),css=getComputedStyle(node),frame=node.closest('.image-crop-frame'),matrix=frame?new DOMMatrix(getComputedStyle(frame).transform):null,angle=matrix?Math.atan2(matrix.b,matrix.a)*180/Math.PI:0,local=rotatePoint(event.clientX-(rect.left+rect.right)/2,event.clientY-(rect.top+rect.bottom)/2,-angle);
          return Math.abs(local.x)<=((parseFloat(css.width)||node.offsetWidth)/2)&&Math.abs(local.y)<=((parseFloat(css.height)||node.offsetHeight)/2)?[{node,distance:local.x*local.x+local.y*local.y}]:[];
        }).sort((a,b)=>a.distance-b.distance);
        const nearest=candidates[0]?.node;
        if(nearest){cropHandle=nearest.matches('[data-crop-handle]')?nearest:null;photoHandle=nearest.matches('[data-crop-photo-handle]')?nearest:null;}
      }
      if (!cropHandle && !photoHandle && !photo) return;
      event.preventDefault();
      const style = getStyle(item), captureTarget = cropHandle || photoHandle || photo;
      drag = { item, frame:item.frame, captureTarget, mode:'crop', crop:true, cropKind:cropHandle ? 'frame' : photoHandle ? 'photo' : 'pan', resize:cropHandle?.dataset.cropHandle || photoHandle?.dataset.cropPhotoHandle, x:event.clientX, y:event.clientY, style, cropBefore:{...style}, pointerId:event.pointerId, scale:scaleOf(item.slide) * cropDraft.sceneScale, moved:false, axis:null, aspectRatio:style.width/style.height };
      window.naiEditHistory?.setBusy('image-drag', true);
      captureTarget.setPointerCapture?.(event.pointerId);
      return;
    }
    const rotationHandle = target?.closest('[data-image-rotate]');
    if (rotationHandle) {
      const item = active;
      if (!item?.frame || item.mode !== 'move' || cropDraft) return;
      event.preventDefault();
      const style = getStyle(item), frameRect = item.frame.getBoundingClientRect();
      const center = { x:(frameRect.left+frameRect.right)/2, y:(frameRect.top+frameRect.bottom)/2 };
      drag = { item, frame:item.frame, captureTarget:rotationHandle, rotate:true, center, startAngle:Math.atan2(event.clientY-center.y,event.clientX-center.x), startRotation:style.rotation||0, x:event.clientX, y:event.clientY, style, savedBefore:snapshot(item), pointerId:event.pointerId, scale:scaleOf(item.slide), moved:false };
      window.naiEditHistory?.setBusy('image-drag', true);
      refreshRadiusPanel();
      rotationHandle.setPointerCapture?.(event.pointerId);
      return;
    }
    const resizeControl = target?.closest('.image-selection-frame [data-resize]');
    if (resizeControl) {
      const item = active;
      if (!item?.frame || item.mode !== 'move' || cropDraft) return;
      event.preventDefault();
      const style = getStyle(item), captureTarget = resizeControl;
      drag = { item, frame:item.frame, captureTarget, mode:'move', resize:resizeControl.dataset.resize, x:event.clientX, y:event.clientY, style, savedBefore:snapshot(item), pointerId:event.pointerId, scale:scaleOf(item.slide), moved:false, axis:null, aspectRatio:style.width/style.height };
      window.naiEditHistory?.setBusy('image-drag', true);
      refreshRadiusPanel();
      captureTarget.setPointerCapture?.(event.pointerId);
      return;
    }
    if (window.naiElementTools?.handlePointerDown(event, target)) return;
    const frame = target?.closest('.image-style-frame');
    const item = frame ? images.find(({ id }) => id === frame.dataset.imageStyleId) : images.find(({ img }) => img === target || img.parentElement !== img.closest('.slide') && img.parentElement === target);
    if (!item || event.button !== 0) return;
    if (active !== item) activate(item);
    event.preventDefault();
    const style = getStyle(item);
    const scale = scaleOf(item.slide);
    drag = { item, frame: item.frame, captureTarget:item.frame, mode:'move', x: event.clientX, y: event.clientY, style, savedBefore: snapshot(item), pointerId: event.pointerId, scale, moved: false, axis: null, aspectRatio: style.width / style.height };
    window.naiEditHistory?.setBusy('image-drag', true);
    refreshRadiusPanel();
    drag.captureTarget.setPointerCapture(event.pointerId);
  });
  document.addEventListener('pointermove', event => {
    if (!drag) return;
    if (!drag.crop && !drag.rotate && !drag.resize && event.altKey && handoffLateDuplicate(event,drag)) return;
    const { item, frame, resize, x, y, style, scale } = drag;
    let dx = (event.clientX - x) / scale;
    let dy = (event.clientY - y) / scale;
    if (drag.rotate) {
      if (Math.hypot(event.clientX-x,event.clientY-y) > 1) drag.moved = true;
      if (!drag.moved) return;
      let angle = drag.startRotation + (Math.atan2(event.clientY-drag.center.y,event.clientX-drag.center.x)-drag.startAngle)*180/Math.PI;
      if (event.shiftKey) angle = Math.round(angle/15)*15;
      setStyle(item,{...style,rotation:normalizedAngle(angle)});
      notifyStatus(`회전 ${normalizedAngle(angle)}° · Shift 15°`);
      paint(item);
      return;
    }
    if (drag.crop && style.rotation) {
      const local=rotatePoint(dx,dy,-style.rotation); dx=local.x; dy=local.y;
    } else if (resize && style.rotation) {
      const local=rotatePoint(dx,dy,-style.rotation); dx=local.x; dy=local.y;
    }
    if (Math.abs(dx) + Math.abs(dy) > 1) drag.moved = true;
    if (!drag.moved) return;
    const constrainAxis = drag.crop ? drag.cropKind === 'pan' : !resize;
    if (event.shiftKey && constrainAxis) {
      if (!drag.axis) drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (drag.axis === 'x') dy = 0; else dx = 0;
    } else if (!event.shiftKey) drag.axis = null;
    if (drag.crop) {
      const photo = photoGeometry(style, item), explicit = explicitGeometry(style, item);
      let next = { ...explicit };
      if (drag.cropKind === 'pan') {
        next.imageX = Math.max(Math.min(0, style.width - photo.width), Math.min(Math.max(0, style.width - photo.width), photo.left + dx));
        next.imageY = Math.max(Math.min(0, style.height - photo.height), Math.min(Math.max(0, style.height - photo.height), photo.top + dy));
        const source=baseRect(item,style), frameLeft = source.left + style.x, frameTop = source.top + style.y;
        if(style.rotation){
          if(drag.axis){
            const center=photoWorldCenter(frameLeft,frameTop,style.width,style.height,next.imageX,next.imageY,photo.width,photo.height,style.rotation);
            const direction=rotatePoint(drag.axis==='x'?1:0,drag.axis==='y'?1:0,style.rotation);
            const snapped=window.naiLayoutEditor?.snapPoint(item.img,center,direction,{extraTargets:[item.frame]});
            if(snapped){
              if(drag.axis==='x')next.imageX+=snapped.delta;else next.imageY+=snapped.delta;
              next.imageX=Math.max(Math.min(0,style.width-photo.width),Math.min(Math.max(0,style.width-photo.width),next.imageX));
              next.imageY=Math.max(Math.min(0,style.height-photo.height),Math.min(Math.max(0,style.height-photo.height),next.imageY));
              const actual=photoWorldCenter(frameLeft,frameTop,style.width,style.height,next.imageX,next.imageY,photo.width,photo.height,style.rotation);
              if(Math.abs(actual[snapped.axis]-snapped.target)>.5)window.naiLayoutEditor?.clearSnapGuides?.();
            }
          }else{
            const proposed=rotatedPhotoBounds(frameLeft,frameTop,style.width,style.height,next.imageX,next.imageY,photo.width,photo.height,style.rotation);
            const snapped=window.naiLayoutEditor?.snapRect(item.img,proposed,{extraTargets:[item.frame]});
            if(snapped){
              const local=rotatePoint(snapped.left-proposed.left,snapped.top-proposed.top,-style.rotation);
              next.imageX+=local.x;next.imageY+=local.y;
              next.imageX=Math.max(Math.min(0,style.width-photo.width),Math.min(Math.max(0,style.width-photo.width),next.imageX));
              next.imageY=Math.max(Math.min(0,style.height-photo.height),Math.min(Math.max(0,style.height-photo.height),next.imageY));
              const actual=rotatedPhotoBounds(frameLeft,frameTop,style.width,style.height,next.imageX,next.imageY,photo.width,photo.height,style.rotation);
              if(Math.abs(actual.left-snapped.left)>.5||Math.abs(actual.top-snapped.top)>.5)window.naiLayoutEditor?.clearSnapGuides?.();
            }
          }
        }else{
          const snapped = window.naiLayoutEditor?.snapRect(item.img, { left:frameLeft+next.imageX, top:frameTop+next.imageY, width:photo.width, height:photo.height }, { extraTargets:[item.frame], lockX:drag.axis==='y', lockY:drag.axis==='x', minLeft:frameLeft+style.width-photo.width, maxRight:frameLeft+style.width, minTop:frameTop+style.height-photo.height, maxBottom:frameTop+style.height });
          if (snapped) { next.imageX = snapped.left-frameLeft; next.imageY = snapped.top-frameTop; }
        }
      } else if (drag.cropKind === 'frame') {
        const source=baseRect(item,style), baseLeft = source.left + style.x, baseTop = source.top + style.y;
        const handle = resize, west = handle.includes('w'), north = handle.includes('n'), east = handle.includes('e'), south = handle.includes('s');
        const oldLeft = baseLeft, oldTop = baseTop, oldRight = oldLeft + style.width, oldBottom = oldTop + style.height;
        let left = west ? oldLeft + dx : oldLeft, right = east ? oldRight + dx : oldRight;
        let top = north ? oldTop + dy : oldTop, bottom = south ? oldBottom + dy : oldBottom;
        if (right - left < 1) { if (west) left = right - 1; else right = left + 1; }
        if (bottom - top < 1) { if (north) top = bottom - 1; else bottom = top + 1; }
        let proposed = { left, top, width:Math.min(3000, right-left), height:Math.min(3000, bottom-top) };
        if(style.rotation){
          const sx=east?1:west?-1:0,sy=south?1:north?-1:0,point=resizeHandlePoint(oldLeft,oldTop,style.width,style.height,proposed.width,proposed.height,style.rotation,sx,sy);
          const direction=sx&&sy?null:rotatePoint(sx,sy,style.rotation);
          const snapped=window.naiLayoutEditor?.snapPoint(item.img,point,direction);
          if(snapped){
            if(direction){
              if(sx)proposed.width=Math.max(1,Math.min(3000,proposed.width+snapped.delta));
              if(sy)proposed.height=Math.max(1,Math.min(3000,proposed.height+snapped.delta));
            }else{
              const local=rotatePoint(snapped.dx,snapped.dy,-style.rotation);
              proposed.width=Math.max(1,Math.min(3000,proposed.width+sx*local.x));
              proposed.height=Math.max(1,Math.min(3000,proposed.height+sy*local.y));
            }
            proposed.left=west?oldLeft+style.width-proposed.width:oldLeft;
            proposed.top=north?oldTop+style.height-proposed.height:oldTop;
            const actual=resizeHandlePoint(oldLeft,oldTop,style.width,style.height,proposed.width,proposed.height,style.rotation,sx,sy);
            const expected=direction?{x:point.x+direction.x*snapped.delta,y:point.y+direction.y*snapped.delta}:{x:point.x+snapped.dx,y:point.y+snapped.dy};
            if(Math.abs(actual.x-expected.x)>.5||Math.abs(actual.y-expected.y)>.5)window.naiLayoutEditor?.clearSnapGuides?.();
          }
        } else {
          const snapped = window.naiLayoutEditor?.snapRect(item.img, proposed, { resizeX:west?'left':east?'right':null, resizeY:north?'top':south?'bottom':null, lockX:!west&&!east, lockY:!north&&!south, minLeft:0, maxRight:item.slide.offsetWidth, minTop:0, maxBottom:item.slide.offsetHeight, maxWidth:3000, maxHeight:3000 });
          if (snapped) proposed = snapped;
        }
        let frameWidth=proposed.width, frameHeight=proposed.height;
        left=proposed.left;top=proposed.top;
        next.imageX += oldLeft - left; next.imageY += oldTop - top;
        const moved=style.rotation?rotatePoint((left+frameWidth/2)-(oldLeft+style.width/2),(top+frameHeight/2)-(oldTop+style.height/2),style.rotation):null;
        if(moved){left=oldLeft+style.width/2+moved.x-frameWidth/2;top=oldTop+style.height/2+moved.y-frameHeight/2;}
        next.x = left - source.left;
        next.y = top - source.top;
        next.width = frameWidth; next.height = frameHeight;
      } else {
        const handle = resize, west = handle.includes('w'), north = handle.includes('n'), east = handle.includes('e'), south = handle.includes('s');
        const deltaX = east ? dx : west ? -dx : 0, deltaY = south ? dy : north ? -dy : 0;
        const ratio = photo.height / photo.width;
        const delta = Math.abs(deltaX) >= Math.abs(deltaY / ratio) ? deltaX : deltaY / ratio;
        let imageWidth = Math.max(1, Math.min(1000000000, photo.width + delta));
        let imageHeight = imageWidth * ratio;
        const source=baseRect(item,style), frameLeft = source.left + style.x, frameTop = source.top + style.y;
        let imageLeft = frameLeft+photo.left+(west?photo.width-imageWidth:0), imageTop = frameTop+photo.top+(north?photo.height-imageHeight:0);
        if(style.rotation){
          const sx=east?1:-1,sy=south?1:-1,localX=imageLeft+(east?imageWidth:0)-frameLeft-style.width/2,localY=imageTop+(south?imageHeight:0)-frameTop-style.height/2,offset=rotatePoint(localX,localY,style.rotation),point={x:frameLeft+style.width/2+offset.x,y:frameTop+style.height/2+offset.y},direction=rotatePoint(sx,sy*ratio,style.rotation);
          const snapped=window.naiLayoutEditor?.snapPoint(item.img,point,direction,{minDelta:1-imageWidth,maxDelta:1000000000-imageWidth});
          if(snapped){imageWidth+=snapped.delta;imageHeight=imageWidth*ratio;imageLeft=frameLeft+photo.left+(west?photo.width-imageWidth:0);imageTop=frameTop+photo.top+(north?photo.height-imageHeight:0);}
        }else{
          const snapped = window.naiLayoutEditor?.snapRect(item.img, { left:imageLeft, top:imageTop, width:imageWidth, height:imageHeight }, { resizeX:west?'left':'right', resizeY:north?'top':'bottom', aspectRatio:1/ratio, minLeft:frameLeft+style.width-imageWidth, maxRight:frameLeft+style.width, minTop:frameTop+style.height-imageHeight, maxBottom:frameTop+style.height });
          if (snapped) { imageWidth=snapped.width; imageHeight=snapped.height; imageLeft=snapped.left; imageTop=snapped.top; }
        }
        next.imageWidth = imageWidth;
        next.imageX = imageLeft-frameLeft;
        next.imageY = imageTop-frameTop;
      }
      setStyle(item, next);
    } else if (resize?.length === 1) {
      const west = resize === 'w', east = resize === 'e', north = resize === 'n', south = resize === 's';
      const source=baseRect(item,style), frameLeft = source.left + style.x, frameTop = source.top + style.y;
      const slideW = item.slide.offsetWidth, slideH = item.slide.offsetHeight, photo = photoGeometry(style,item);
      let left = west ? frameLeft + dx : frameLeft, right = east ? frameLeft + style.width + dx : frameLeft + style.width;
      let top = north ? frameTop + dy : frameTop, bottom = south ? frameTop + style.height + dy : frameTop + style.height;
      if (west) { right = frameLeft + style.width; left = Math.max(0, Math.min(right - 1, left)); }
      else { left = frameLeft; right = Math.min(slideW, Math.max(left + 1, right)); }
      if (north) { bottom = frameTop + style.height; top = Math.max(0, Math.min(bottom - 1, top)); }
      else { top = frameTop; bottom = Math.min(slideH, Math.max(top + 1, bottom)); }
      if (west && right-left > 3000) left = right-3000;
      if (east && right-left > 3000) right = left+3000;
      if (north && bottom-top > 3000) top = bottom-3000;
      if (south && bottom-top > 3000) bottom = top+3000;
      let proposed = { left, top, width:Math.min(3000,right-left), height:Math.min(3000,bottom-top) };
      if(style.rotation){
        const sx=east?1:west?-1:0,sy=south?1:north?-1:0;
        const point=resizeHandlePoint(frameLeft,frameTop,style.width,style.height,proposed.width,proposed.height,style.rotation,sx,sy);
        const direction=rotatePoint(sx,sy,style.rotation);
        const newDimension=sx?proposed.width:proposed.height;
        const snapped=window.naiLayoutEditor?.snapPoint(item.img,point,direction,{minDelta:1-newDimension,maxDelta:3000-newDimension});
        if(snapped){if(sx){proposed.width+=snapped.delta;proposed.left=west?frameLeft+style.width-proposed.width:frameLeft;}else{proposed.height+=snapped.delta;proposed.top=north?frameTop+style.height-proposed.height:frameTop;}}
      } else {
        const snapped = window.naiLayoutEditor?.snapRect(item.img, proposed, { resizeX:west?'left':east?'right':null, resizeY:north?'top':south?'bottom':null, lockX:!west&&!east, lockY:!north&&!south, minLeft:0, maxRight:slideW, minTop:0, maxBottom:slideH, maxWidth:3000, maxHeight:3000 });
        if (snapped) proposed = snapped;
      }
      const factor = Math.max(proposed.width / style.width, proposed.height / style.height), imageWidth = photo.width * factor, imageHeight = photo.height * factor;
      let imageX = west ? frameLeft + photo.left + photo.width - proposed.left - imageWidth : east ? photo.left * factor : (style.width - imageWidth) / 2 + (photo.left - (style.width - photo.width) / 2) * factor;
      let imageY = north ? frameTop + photo.top + photo.height - proposed.top - imageHeight : south ? photo.top * factor : (style.height - imageHeight) / 2 + (photo.top - (style.height - photo.height) / 2) * factor;
      if (style.fit === 'cover') {
        imageX = Math.max(proposed.width-imageWidth, Math.min(0, imageX));
        imageY = Math.max(proposed.height-imageHeight, Math.min(0, imageY));
      }
      let nextLeft=proposed.left,nextTop=proposed.top;
      if(style.rotation){const moved=rotatePoint((proposed.left+proposed.width/2)-(frameLeft+style.width/2),(proposed.top+proposed.height/2)-(frameTop+style.height/2),style.rotation);nextLeft=frameLeft+style.width/2+moved.x-proposed.width/2;nextTop=frameTop+style.height/2+moved.y-proposed.height/2;}
      setStyle(item, { ...style, width:proposed.width, height:proposed.height, x:nextLeft-source.left, y:nextTop-source.top, imageWidth, imageX, imageY });
    } else if (resize) {
      const right = resize.endsWith('e');
      const bottom = resize.startsWith('s');
      const slideRect = item.slide.getBoundingClientRect();
      const source=baseRect(item,style), frameLeft = source.left + style.x;
      const frameTop = source.top + style.y;
      const slideW = item.slide.offsetWidth, slideH = item.slide.offsetHeight;
      let width, height, maxWidth;
      {
        const ratio = drag.aspectRatio;
        const deltaX = right ? dx : -dx, deltaY = bottom ? dy : -dy;
        const widthDelta = Math.abs(deltaX) >= Math.abs(deltaY * ratio) ? deltaX : deltaY * ratio;
        const anchorX=right?frameLeft:frameLeft+style.width,anchorY=bottom?frameTop:frameTop+style.height,minWidth=Math.max(1,ratio);
        maxWidth = Math.max(minWidth,Math.min(3000,3000*ratio,1000000000/Math.max(photoGeometry(style,item).width/style.width,.0001),anchorX>=0&&anchorX<=slideW?(right?slideW-anchorX:anchorX):3000,anchorY>=0&&anchorY<=slideH?(bottom?slideH-anchorY:anchorY)*ratio:3000));
        width = Math.max(minWidth, Math.min(maxWidth, style.width + widthDelta));
        height = width / ratio;
      }
      let left = frameLeft + (right ? 0 : style.width-width);
      let top = frameTop + (bottom ? 0 : style.height-height);
      if(style.rotation){
        const sx=right?1:-1,sy=bottom?1:-1,point=resizeHandlePoint(frameLeft,frameTop,style.width,style.height,width,height,style.rotation,sx,sy),direction=rotatePoint(sx,sy/drag.aspectRatio,style.rotation);
        const snapped=window.naiLayoutEditor?.snapPoint(item.img,point,direction,{minDelta:Math.max(1,drag.aspectRatio)-width,maxDelta:maxWidth-width});
        if(snapped){width+=snapped.delta;height=width/drag.aspectRatio;left=right?frameLeft:frameLeft+style.width-width;top=bottom?frameTop:frameTop+style.height-height;}
      } else {
        const snapped = window.naiLayoutEditor?.snapRect(item.img, { left, top, width, height }, { resizeX:right?'right':'left', resizeY:bottom?'bottom':'top', aspectRatio:drag.aspectRatio, minLeft:0, maxRight:slideW, minTop:0, maxBottom:slideH, maxWidth, maxHeight:maxWidth/drag.aspectRatio });
        if (snapped) { left = snapped.left; top = snapped.top; width=snapped.width; height=snapped.height; }
      }
      const factor=width/style.width, photo=photoGeometry(style,item);
      let nextLeft=left,nextTop=top;
      if(style.rotation){const moved=rotatePoint((left+width/2)-(frameLeft+style.width/2),(top+height/2)-(frameTop+style.height/2),style.rotation);nextLeft=frameLeft+style.width/2+moved.x-width/2;nextTop=frameTop+style.height/2+moved.y-height/2;}
      setStyle(item, { ...style, width, height, x:nextLeft-source.left, y:nextTop-source.top, imageWidth:photo.width*factor, imageX:photo.left*factor, imageY:photo.top*factor });
    } else {
      const source=baseRect(item,style), baseLeft=source.left, baseTop=source.top;
      const next = { ...style, x:Math.max(-3000,Math.min(3000,style.x+dx)), y:Math.max(-3000,Math.min(3000,style.y+dy)) };
      if(style.rotation){
        const proposed=rotatedBounds(baseLeft+next.x,baseTop+next.y,style.width,style.height,style.rotation);
        const minBounds=rotatedBounds(baseLeft-3000,baseTop-3000,style.width,style.height,style.rotation),maxBounds=rotatedBounds(baseLeft+3000,baseTop+3000,style.width,style.height,style.rotation);
        const snapped=window.naiLayoutEditor?.snapRect(item.img,proposed,{lockX:drag.axis==='y',lockY:drag.axis==='x',minLeft:minBounds.left,maxRight:maxBounds.right,minTop:minBounds.top,maxBottom:maxBounds.bottom});
        if(snapped){next.x=Math.max(-3000,Math.min(3000,next.x+snapped.left-proposed.left));next.y=Math.max(-3000,Math.min(3000,next.y+snapped.top-proposed.top));}
      }else{
        const snapped = window.naiLayoutEditor?.snapRect(item.img, { left:baseLeft+next.x, top:baseTop+next.y, width:style.width, height:style.height }, { lockX:drag.axis==='y', lockY:drag.axis==='x', minLeft:baseLeft-3000, maxRight:baseLeft+3000+style.width, minTop:baseTop-3000, maxBottom:baseTop+3000+style.height });
        if (snapped) { next.x = Math.max(-3000,Math.min(3000,snapped.left-baseLeft)); next.y = Math.max(-3000,Math.min(3000,snapped.top-baseTop)); }
      }
      setStyle(item, next);
    }
    paint(item);
  });
  document.addEventListener('pointerup', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const edit = drag, { frame, item, moved, crop, captureTarget } = edit;
    drag = null;
    window.naiEditHistory?.setBusy('image-drag', false);
    if (captureTarget?.hasPointerCapture?.(event.pointerId)) captureTarget.releasePointerCapture(event.pointerId);
    else if (frame?.hasPointerCapture?.(event.pointerId)) frame.releasePointerCapture(event.pointerId);
    if (moved) {
      suppressClick = true;
      if (crop) recordCropGesture(edit.cropBefore,getStyle(item));
      else { persist(); recordChange(item, edit.savedBefore); }
    }
    window.naiLayoutEditor?.clearSnapGuides?.();
    paint(item);
    if (active === item) refresh();
  });
  document.addEventListener('pointercancel', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    cancelDrag();
  });
  document.addEventListener('lostpointercapture', event => {
    if (drag?.pointerId === event.pointerId) cancelDrag();
  });
  document.addEventListener('dragstart', event => { if (event.target.closest('.image-style-frame, .slide img[data-image-style-id]')) event.preventDefault(); });
  document.addEventListener('selectstart', event => { if (event.target?.closest?.('.image-style-frame')) event.preventDefault(); });
  document.addEventListener('click', event => {
    if (suppressClick) { suppressClick = false; return; }
    if (event.target.closest?.('[data-tool-mode-ui]') || cropScene.contains(event.target) || rotationLayer.contains(event.target) || radiusPanel.contains(event.target)) return;
    const id = event.target.closest('[data-image-style-id]')?.dataset.imageStyleId;
    const item = images.find(({ img, id: imageId }) => img === event.target || img.contains(event.target) || imageId === id) || images.find(({ img }) => img.parentElement !== img.closest('.slide') && img.parentElement === event.target);
    if (!item) { close(); return; }
    activate(item);
    if (event.detail === 2 && !cropDraft) setMode('crop');
  });
  document.addEventListener('keydown', event => {
    if (!cropDraft || event.isComposing || event.keyCode===229 || !(event.metaKey||event.ctrlKey) || event.altKey) return;
    const key=event.key?.toLowerCase(),isUndo=key==='z'||event.code==='KeyZ',isRedo=(isUndo&&event.shiftKey)||(!event.shiftKey&&(key==='y'||event.code==='KeyY'));
    if(!isUndo&&!isRedo)return;
    const target=event.target instanceof Element?event.target:event.target?.parentElement;
    if(target?.isContentEditable||target?.closest?.('[contenteditable],input,textarea,select')||/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName))return;
    event.preventDefault();event.stopImmediatePropagation();
    const parent=window.parent;
    if(drag||window.naiWorkspaceExporting||window.naiCommentBusy||parent?.naiWorkspaceExporting||parent?.naiCommentBusy||parent?.document?.querySelector('#save')?.disabled||document.querySelector('dialog[open]')||document.documentElement.classList.contains('nai-comment-cursor'))return;
    replayCropGesture(isRedo?'redo':'undo');
  },true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Enter' && cropDraft && !event.target.closest('input,textarea,select,[contenteditable="true"]')) { event.preventDefault(); commitCrop(); return; }
    if (event.key !== 'Escape') return;
    if (cropDraft) cancelCrop();
    else if (drag) cancelDrag();
    else if (active?.mode === 'crop') setMode('move'); else close();
  });
  document.querySelector('#slide-select')?.addEventListener('change', () => { close(); requestAnimationFrame(repaint); });
  document.querySelector('#overview')?.addEventListener('click', () => requestAnimationFrame(repaint));
  const observer = new MutationObserver(records => { if (records.some(record => record.attributeName === 'class')) requestAnimationFrame(repaint); });
  document.querySelectorAll('.page').forEach(page => observer.observe(page, { attributes: true, attributeFilter: ['class'] }));
  window.addEventListener('scroll', () => { if (!document.querySelector('[data-tool-mode-ui]')?.contains(document.activeElement)) close(); repaint(); }, { passive: true });
  window.addEventListener('resize', () => { if (!document.body.classList.contains('editor-view')) close(); repaint(); });
  window.addEventListener('blur', () => { if (cropDraft) cancelCrop(); else cancelDrag(); });
  window.addEventListener('beforeprint', () => { close(); repaint(); requestAnimationFrame(repaint); });
  window.addEventListener('afterprint', repaint);
  window.addEventListener('nai-layout-change', repaint);
  window.addEventListener('storage', event => {
    if (event.key !== key) return;
    if (cropDraft) cancelCrop();
    try {
      const value = JSON.parse(event.newValue);
      if (!value || typeof value !== 'object' || Array.isArray(value)) return;
      saved = value;
      if (active && !saved[active.id]) close();
      images.forEach(item => {
        if (saved[item.id]) paint(item);
        else { item.img.style.visibility = item.originalVisibility; item.img.style.setProperty('opacity', item.originalOpacity, item.originalOpacityPriority); item.img.style.pointerEvents = item.originalPointerEvents; item.frame?.remove(); item.frame = null; }
      });
      if (active) refresh();
    } catch { /* Ignore malformed edits from another tab. */ }
  });
  images.forEach(paint);
  console.assert(clean({ width: 0, height: 100, zoom: 120, cropX: 25 }).width === undefined && clean({ zoom: 120 }).zoom === 120, 'Image style range normalization');
  const tallCover = imageGeometry({ width: 1123, height: 445, fit: 'cover', zoom: 100, cropX: 50, cropY: 45 }, 1498, 2382);
  console.assert(tallCover.width >= 1123 && tallCover.height >= 445 && tallCover.left <= 0 && tallCover.top <= 0, 'Cover crops never expose blank frame edges');
})();

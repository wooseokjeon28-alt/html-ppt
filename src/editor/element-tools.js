(() => {
  const api = window.naiElements;
  if (!api) return;
  const MIME = 'application/x-nai-elements+json';
  const textButton = document.querySelector('#nai-text-tool');
  const lineButton = document.querySelector('#nai-line-tool');
  const shapeButton = document.querySelector('#nai-shape-tool');
  const shapeMenuToggle = document.querySelector('#nai-shape-menu-toggle');
  const shapeMenu = document.querySelector('#nai-shape-menu');
  const selectButton = document.querySelector('#nai-select-tool');
  const undoButton = document.querySelector('#nai-undo');
  const redoButton = document.querySelector('#nai-redo');
  const status = document.querySelector('#nai-tool-status');
  const imageButton = document.querySelector('#nai-image-tool');
  const imageInput = document.querySelector('#nai-image-upload-input');
  const imageUploadStatus = document.querySelector('#nai-image-upload-status');
  let mode = '', draw = null, duplicate = null, clip = null, clipText = '', clipTime = 0, pasteCount = 0, suppressClick = false;
  const shapeKey = 'nai-shape-tool-preference-v1', shapes = ['circle','rectangle','triangle','star'];
  let selectedShape = 'circle';
  try { const value=localStorage.getItem(shapeKey); if(shapes.includes(value))selectedShape=value; } catch {}
  const handled = new WeakSet();
  const textTags = new Set(['div','section','article','figure','h1','h2','h3','p','span','strong','b','small','li','td','th']);
  const styleFields = ['position','left','top','width','height','maxWidth','maxHeight','minWidth','minHeight','transform','fontSize','fontFamily','fontWeight','fontStyle','lineHeight','letterSpacing','textAlign','textDecoration','textTransform','textIndent','whiteSpace','wordBreak','overflowWrap','color','backgroundColor','border','borderColor','borderWidth','borderStyle','borderRadius','objectFit','objectPosition','opacity','padding','margin','boxSizing','display','overflow','pointerEvents','zIndex','fill','stroke','strokeWidth'];
  function contextMenuPoint(x,y,menuRect,viewport,pad=8){
    const maxLeft=Math.max(pad,viewport.width-menuRect.width-pad),maxTop=Math.max(pad,viewport.height-menuRect.height-pad);
    return {left:Math.max(pad,Math.min(Number(x)||0,maxLeft)),top:Math.max(pad,Math.min(Number(y)||0,maxTop))};
  }
  const announce = message => { if (status) status.textContent = message || ''; };
  function announceError(error, fallback) {
    const message = error?.message || fallback;
    announce(message);
    if (message?.includes('순서 한도')) window.naiToolModeStatus?.announce?.('기존 요소가 많아 새 요소를 맨 위에 추가할 수 없습니다.');
  }
  function reportImageUpload(message, error = true) {
    if (!imageUploadStatus) return;
    imageUploadStatus.textContent = message || '';
    imageUploadStatus.hidden = !message;
    imageUploadStatus.dataset.error = String(error);
  }
  function readAsDataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('이미지를 읽을 수 없습니다.'));
      reader.readAsDataURL(blob);
    });
  }
  function canvasBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('이미지를 변환할 수 없습니다.')), type, quality));
  }
  async function imageDimensions(file, type) {
    const bytes = new Uint8Array(await file.slice(0,Math.min(file.size,1024*1024)).arrayBuffer());
    const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if (type === 'image/png' && bytes.length >= 24) return { width:view.getUint32(16), height:view.getUint32(20) };
    if (type === 'image/webp' && bytes.length >= 30) {
      const chunk = String.fromCharCode(...bytes.slice(12,16));
      if (chunk === 'VP8X') return { width:1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16), height:1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16) };
      if (chunk === 'VP8 ' && bytes.length >= 30 && bytes[23]===0x9d && bytes[24]===0x01 && bytes[25]===0x2a) return { width:view.getUint16(26,true)&0x3fff, height:view.getUint16(28,true)&0x3fff };
      if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20]===0x2f) return { width:1+bytes[21]+((bytes[22]&0x3f)<<8), height:1+(bytes[22]>>6)+(bytes[23]<<2)+((bytes[24]&0x0f)<<10) };
    }
    if (type === 'image/jpeg' && bytes.length >= 4 && bytes[0]===0xff && bytes[1]===0xd8) {
      // shortcut: scans the first 1 MiB of headers; expand only if large-metadata JPEGs need support.
      const frameMarkers = new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
      let offset=2;
      while(offset+4<bytes.length){
        if(bytes[offset]!==0xff){offset++;continue;}
        while(offset<bytes.length && bytes[offset]===0xff)offset++;
        const marker=bytes[offset++];
        if(marker===0xd9||marker===0xda)break;
        if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
        if(offset+2>bytes.length)break;
        const length=view.getUint16(offset);
        if(length<2||offset+length>bytes.length)break;
        if(frameMarkers.has(marker)&&length>=7)return {width:view.getUint16(offset+5),height:view.getUint16(offset+3)};
        offset+=length;
      }
    }
    return null;
  }
  async function prepareImage(file) {
    const accepted = new Set(['image/png','image/jpeg','image/webp']);
    if (!accepted.has(file.type)) throw new Error('PNG, JPEG, WebP 파일만 업로드할 수 있습니다.');
    if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('이미지 파일은 20 MiB 이하만 업로드할 수 있습니다.');
    const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const png = signature.length >= 8 && [137,80,78,71,13,10,26,10].every((value,index) => signature[index] === value);
    const jpeg = signature.length >= 3 && signature[0] === 255 && signature[1] === 216 && signature[2] === 255;
    const webp = signature.length >= 12 && String.fromCharCode(...signature.slice(0,4)) === 'RIFF' && String.fromCharCode(...signature.slice(8,12)) === 'WEBP';
    if (!((file.type === 'image/png' && png) || (file.type === 'image/jpeg' && jpeg) || (file.type === 'image/webp' && webp))) throw new Error('파일 형식과 이미지 내용이 일치하지 않거나 읽을 수 없습니다.');
    const headerDimensions = await imageDimensions(file,file.type);
    if (!headerDimensions || !headerDimensions.width || !headerDimensions.height) throw new Error('이미지 크기 정보를 읽을 수 없습니다.');
    if (headerDimensions.width > 12000 || headerDimensions.height > 12000 || headerDimensions.width * headerDimensions.height > 16_000_000) throw new Error('이미지 크기가 너무 큽니다. 1,600만 픽셀 이하로 줄여 주세요.');
    let bitmap;
    try { bitmap = await createImageBitmap(file); }
    catch { throw new Error('이미지를 열 수 없습니다. 다른 PNG, JPEG 또는 WebP 파일을 선택해 주세요.'); }
    try {
      const width = bitmap.width, height = bitmap.height;
      const matchesHeader = (width === headerDimensions.width && height === headerDimensions.height) || (width === headerDimensions.height && height === headerDimensions.width);
      if (!width || !height || !matchesHeader) throw new Error('이미지 크기 정보가 올바르지 않습니다.');
      if (file.size <= 240 * 1024 && Math.max(width,height) <= 1600) return { blob:file, width, height };
      const scale = Math.min(1, 1600 / Math.max(width,height));
      const targetWidth = Math.max(1, Math.round(width * scale)), targetHeight = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth; canvas.height = targetHeight;
      const context = canvas.getContext('2d', { alpha:true });
      if (!context) throw new Error('이미지를 변환할 수 없습니다.');
      context.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
      let output;
      for (const quality of [0.84,0.75,0.64,0.52]) {
        output = await canvasBlob(canvas,'image/webp',quality);
        if (output.type === 'image/webp' && output.size <= 320 * 1024) break;
      }
      canvas.width = 0; canvas.height = 0;
      if (!output || output.type !== 'image/webp' || output.size > 320 * 1024) throw new Error('이미지 크기를 320 KiB 이하로 줄이지 못했습니다. 더 작은 이미지를 선택해 주세요.');
      return { blob:output, width:targetWidth, height:targetHeight };
    } finally { bitmap.close?.(); }
  }
  async function prepareImageDataURL(file) {
    const prepared=await prepareImage(file),dataURL=await readAsDataURL(prepared.blob);
    if(dataURL.length>440*1024)throw new Error('이미지 저장 데이터가 너무 큽니다. 더 작은 이미지를 선택해 주세요.');
    return {...prepared,dataURL};
  }
  async function uploadImage(file) {
    if (!file) return;
    if (window.naiCommentBusy || window.parent?.naiCommentBusy) throw new Error('수정 요청 작성이 끝난 뒤 이미지를 추가해 주세요.');
    if (uploadBlocked()) throw new Error('현재 작업이 끝난 뒤 이미지를 추가해 주세요.');
    const page = document.querySelector('.document-canvas .page.active');
    const slide = page?.querySelector(':scope > .slide, .slide');
    const documentId = document.querySelector('meta[name="nai-document-id"]')?.content || '';
    if (!slide?.dataset.editorId) throw new Error('이미지를 추가할 페이지를 찾을 수 없습니다.');
    window.naiEditHistory?.setBusy('image-upload',true);
    if (imageButton) imageButton.disabled = true;
    reportImageUpload('이미지를 확인하고 있습니다…',false);
    try {
      window.naiElementTools?.cancelPending?.();
      if (mode) setMode('');
      if (document.documentElement.classList.contains('nai-comment-cursor')) window.naiComments?.cancel?.();
      const prepared = await prepareImage(file);
      if (document.querySelector('.document-canvas .page.active') !== page || page.querySelector('.slide') !== slide || (document.querySelector('meta[name="nai-document-id"]')?.content || '') !== documentId) throw new Error('페이지가 바뀌었습니다. 이미지를 다시 선택해 주세요.');
      const dataURL = await readAsDataURL(prepared.blob);
      if (document.querySelector('.document-canvas .page.active') !== page || page.querySelector('.slide') !== slide || (document.querySelector('meta[name="nai-document-id"]')?.content || '') !== documentId) throw new Error('페이지가 바뀌었습니다. 이미지를 다시 선택해 주세요.');
      if (dataURL.length > 440 * 1024) throw new Error('이미지 저장 데이터가 너무 큽니다. 더 작은 이미지를 선택해 주세요.');
      const slideWidth = slide.offsetWidth, slideHeight = slide.offsetHeight;
      if (!slideWidth || !slideHeight) throw new Error('현재 페이지 크기를 확인할 수 없습니다.');
      const ratio = prepared.width / prepared.height;
      const displayWidth = Math.min(400, slideWidth, slideHeight * ratio);
      const displayHeight = displayWidth / ratio;
      const label = file.name.replace(/[\u0000-\u001f]/g,'').slice(0,240) || '추가한 이미지';
      const item = { slideId:slide.dataset.editorId, node:{ id:crypto.randomUUID(), tag:'img', style:{ position:'absolute', left:`${(slideWidth-displayWidth)/2}px`, top:`${(slideHeight-displayHeight)/2}px`, width:`${displayWidth}px`, height:`${displayHeight}px`, maxWidth:'none', maxHeight:'none', objectFit:'contain', objectPosition:'50% 50%', zIndex:'100' }, attrs:{ src:dataURL, alt:label, width:prepared.width, height:prepared.height }, children:[] } };
      commit([item],'이미지를 추가했습니다');
      reportImageUpload('',false);
    } finally {
      if (imageInput) imageInput.value = '';
      if (imageButton) imageButton.disabled = false;
      window.naiEditHistory?.setBusy('image-upload',false);
    }
  }
  imageButton?.addEventListener('click', () => {
    if (uploadBlocked()) { reportImageUpload('현재 작업이 끝난 뒤 이미지를 추가해 주세요.'); return; }
    reportImageUpload('',false);
    imageInput?.click();
  });
  imageInput?.addEventListener('change', async () => {
    const file = imageInput.files?.[0];
    if (!file) { imageInput.value = ''; return; }
    imageInput.value = '';
    try { await uploadImage(file); }
    catch (error) {
      const message = error?.message || '';
      if (message === 'Added elements exceed size limits') reportImageUpload('문서의 추가 요소 데이터 한도(2 MiB)를 초과했습니다. 더 작은 이미지를 선택하거나 새 문서에서 시도해 주세요.');
      else if (error?.name === 'QuotaExceededError') reportImageUpload('브라우저 저장 공간이 부족해 이미지를 저장하지 못했습니다.');
      else reportImageUpload(message || '이미지를 추가할 수 없습니다.');
    }
  });
  const activeSlide = node => node?.closest?.('.slide');
  const hardBlocked = () => window.naiWorkspaceExporting || window.parent?.naiWorkspaceExporting || window.naiCommentBusy || window.parent?.naiCommentBusy || document.querySelector('dialog[open]');
  const blocked = () => hardBlocked() || window.naiEditHistory?.isBusy;
  const canCancelModeBeforeUpload = () => !!mode || document.documentElement.classList.contains('nai-comment-cursor');
  const uploadBlocked = () => {
    let parentSaving = false;
    try { parentSaving = !!window.parent.document.querySelector('#save')?.disabled; } catch {}
    return hardBlocked() || parentSaving || (!!window.naiEditHistory?.isBusy && !canCancelModeBeforeUpload());
  };
  function editableTarget(target) { const el = target instanceof Element ? target : target?.parentElement; return !!(el?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])') || target?.isContentEditable); }
  function setMode(next) {
    if (next && hardBlocked()) return false;
    if (next) window.naiDeckControls?.cancelZoomMode?.();
    if (next) window.naiComments?.cancel?.();
    if (next && blocked()) return false;
    if (next && mode !== next) {
      document.querySelector('#text-style-close')?.click(); window.naiImageEditor?.close?.(); document.querySelector('[data-line-close]')?.click();
      window.naiLayoutEditor?.close?.();
    }
    mode = mode === next ? '' : next;
    textButton?.setAttribute('aria-pressed', String(mode === 'text'));
    lineButton?.setAttribute('aria-pressed', String(mode === 'line'));
    shapeButton?.setAttribute('aria-pressed', String(mode === 'shape'));
    selectButton?.setAttribute('aria-pressed', String(!mode));
    document.documentElement.dataset.elementTool = mode;
    announce(mode === 'text' ? '텍스트를 놓을 위치를 클릭하세요' : mode === 'line' ? '선을 드래그해 그리세요' : mode === 'shape' ? '도형을 드래그해 그리세요' : '');
    return true;
  }
  textButton?.addEventListener('click', () => setMode('text'));
  lineButton?.addEventListener('click', () => setMode('line'));
  function updateShapeIcon(shape) {
    const icon=shapeButton?.querySelector('svg');
    if(icon){const tag={circle:'circle',rectangle:'rect',triangle:'path',star:'path'}[shape],child=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [name,value] of Object.entries(shape==='circle'?{cx:12,cy:12,r:8}:shape==='rectangle'?{x:4,y:5,width:16,height:14}:shape==='triangle'?{d:'M12 3 22 21H2Z'}:{d:'m12 2 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z'}))child.setAttribute(name,value);icon.replaceChildren(child);}
  }
  function chooseShape(shape) {
    if (!shapes.includes(shape)) return;
    selectedShape=shape;
    try { localStorage.setItem(shapeKey,shape); } catch {}
    updateShapeIcon(shape);
    shapeMenu?.querySelectorAll('[data-shape]').forEach(option=>option.setAttribute('aria-selected',String(option.dataset.shape===shape)));
    if(shapeMenu)shapeMenu.hidden=true; shapeMenuToggle?.setAttribute('aria-expanded','false'); if(mode==='shape')mode=''; setMode('shape');
  }
  function updateShapeMenuIcons() {
    const names={circle:'원',rectangle:'사각형',triangle:'삼각형',star:'별'};
    shapeMenu?.querySelectorAll('[data-shape]').forEach(option=>{
      const shape=option.dataset.shape, {tag,attrs}=shapeGeometry(shape);
      option.replaceChildren();
      const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
      icon.setAttribute('viewBox','-5 -5 110 110'); icon.setAttribute('aria-hidden','true');
      const child=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [name,value] of Object.entries(attrs))child.setAttribute(name,value);
      icon.append(child); option.append(icon);
      option.setAttribute('aria-label',names[shape]); option.title=names[shape];
      option.setAttribute('aria-selected',String(shape===selectedShape));
    });
  }
  shapeButton?.addEventListener('click',()=>setMode('shape'));
  shapeMenuToggle?.addEventListener('click',event=>{ event.stopPropagation(); shapeMenu.hidden=!shapeMenu.hidden; shapeMenuToggle.setAttribute('aria-expanded',String(!shapeMenu.hidden)); });
  shapeMenu?.addEventListener('click',event=>{const option=event.target.closest?.('[data-shape]');if(option)chooseShape(option.dataset.shape);});
  document.addEventListener('pointerdown',event=>{if(shapeMenu&&!event.target.closest?.('#nai-shape-tool-wrap')){shapeMenu.hidden=true;shapeMenuToggle?.setAttribute('aria-expanded','false');}},true);
  if (shapeButton) updateShapeIcon(selectedShape);
  updateShapeMenuIcons();
  selectButton?.addEventListener('click', () => { window.naiComments?.cancel?.(); if (mode) setMode(''); else selectButton.setAttribute('aria-pressed', 'true'); });
  document.querySelector('#comment-mode')?.addEventListener('click', () => selectButton?.setAttribute('aria-pressed', String(!document.documentElement.classList.contains('nai-comment-cursor'))));
  undoButton?.addEventListener('click', () => window.naiEditHistory?.undo());
  redoButton?.addEventListener('click', () => window.naiEditHistory?.redo());
  function updateHistory(event) {
    const state = event.detail || {};
    if (undoButton) undoButton.disabled = !state.canUndo || state.isBusy;
    if (redoButton) redoButton.disabled = !state.canRedo || state.isBusy;
  }
  document.addEventListener('nai-edit-history-change', updateHistory);
  if (selectButton && typeof MutationObserver !== 'undefined') new MutationObserver(() => selectButton.setAttribute('aria-pressed', String(!document.documentElement.classList.contains('nai-comment-cursor') && !mode))).observe(document.documentElement, { attributes:true, attributeFilter:['class'] });
  updateHistory({ detail: { canUndo: !!window.naiEditHistory?.canUndo, canRedo: !!window.naiEditHistory?.canRedo, isBusy: !!window.naiEditHistory?.isBusy } });
  try {
    const saveButton = window.parent.document.querySelector('#save');
    if (saveButton && typeof MutationObserver !== 'undefined') new MutationObserver(() => updateHistory({ detail:{ canUndo:!!window.naiEditHistory?.canUndo, canRedo:!!window.naiEditHistory?.canRedo, isBusy:!!window.naiEditHistory?.isBusy } })).observe(saveButton,{attributes:true,attributeFilter:['disabled']});
  } catch { /* Host save state is unavailable outside the workspace iframe. */ }
  function point(slide, event) {
    const rect = slide.getBoundingClientRect(), scale = slide.offsetWidth ? rect.width / slide.offsetWidth : 1;
    const x = Number.isFinite(event?.clientX) ? (event.clientX - rect.left) / scale : slide.offsetWidth / 2;
    const y = Number.isFinite(event?.clientY) ? (event.clientY - rect.top) / scale : slide.offsetHeight / 2;
    return { x: Math.max(0,Math.min(slide.offsetWidth,x)), y: Math.max(0,Math.min(slide.offsetHeight,y)) };
  }
  const orderUi = '.line-style-overlay,.line-style-added-ui,.element-tool-preview,[data-duplicate-preview],.layout-style-box,.layout-style-marquee,.layout-selection-union,.layout-snap-guide,.layout-spacing-guide,.line-style-point,.line-style-selection,.image-style-handle,.image-style-edge';
  function makesStackingContext(node, style = getComputedStyle(node)) {
    const positioned = ['absolute','relative','fixed','sticky'].includes(style.position);
    const zIndex = style.zIndex !== 'auto';
    const parentDisplay = getComputedStyle(node.parentElement).display;
    return ['fixed','sticky'].includes(style.position)
      || (positioned || ['flex','inline-flex','grid','inline-grid'].includes(parentDisplay)) && zIndex
      || Number(style.opacity) < 1 || style.transform !== 'none' || style.translate !== 'none'
      || style.rotate !== 'none' || style.scale !== 'none' || style.filter !== 'none'
      || style.backdropFilter && style.backdropFilter !== 'none' || style.perspective !== 'none'
      || style.clipPath && style.clipPath !== 'none' || style.mask && style.mask !== 'none'
      || style.isolation === 'isolate' || style.mixBlendMode !== 'normal'
      || /(^|\s)(opacity|transform|translate|rotate|scale|filter|backdrop-filter|perspective|clip-path|mask|mix-blend-mode|isolation)(\s|$)/.test(style.willChange || '')
      || /(^|\s)(paint|layout|strict|content)(\s|$)/.test(style.contain || '')
      || ['auto','hidden'].includes(style.contentVisibility)
      || style.containerType && style.containerType !== 'normal';
  }
  function orderPeers(slide) {
    const peers = [];
    const seen = new Set();
    const visit = parent => {
      for (const node of parent.children || []) {
        if (node.matches?.(orderUi)) continue;
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || Number(style.opacity) === 0) continue;
        if (makesStackingContext(node, style)) { peers.push(node); seen.add(node); }
        else visit(node);
      }
    };
    visit(slide);
    for (const line of window.naiLineEditor?.entriesForLayout?.(slide) || []) {
      const owner=window.naiLineEditor?.orderNodeForLayout?.(line);
      if (owner?.parentElement===slide && !seen.has(owner)) { peers.push(owner); seen.add(owner); }
    }
    return peers;
  }
  function nextStackRank(slide) {
    const lineRanks=new Map((window.naiLineEditor?.entriesForLayout?.(slide)||[]).map(entry=>[window.naiLineEditor?.orderNodeForLayout?.(entry),window.naiLineEditor?.orderRankForLayout?.(entry)]));
    const next = Math.max(0, ...orderPeers(slide).map(node => {
      if(lineRanks.has(node))return lineRanks.get(node);
      const z = getComputedStyle(node).zIndex;
      return z === 'auto' ? 0 : Number(z);
    })) + 1;
    if (!Number.isSafeInteger(next) || next > 10000) throw new Error('페이지의 요소 순서 한도(10000)에 도달해 새 요소를 맨 위에 둘 수 없습니다.');
    return next;
  }
  function rankNew(items) {
    const nextBySlide = new Map(), plans = [];
    for (const item of items) {
      let next = nextBySlide.get(item.slideId);
      if (next === undefined) {
        const slide = document.querySelector(`.document-canvas .slide[data-editor-id="${CSS.escape(item.slideId)}"]`) || document.querySelector(`.slide[data-editor-id="${CSS.escape(item.slideId)}"]`);
        if (!slide) throw new Error('요소를 추가할 페이지를 찾을 수 없습니다.');
        next = nextStackRank(slide);
      }
      if (!Number.isSafeInteger(next) || next > 10000) throw new Error('페이지의 요소 순서 한도(10000)에 도달해 새 요소를 맨 위에 둘 수 없습니다.');
      plans.push(next);
      nextBySlide.set(item.slideId, next + 1);
    }
    return items.map((item,index) => ({ ...item, node:{ ...item.node, style:{ ...item.node.style, zIndex:String(plans[index]) } } }));
  }
  function stackingTrail(node, slide) {
    const trail = [];
    for (let parent = node; parent && parent !== slide; parent = parent.parentElement) {
      if (makesStackingContext(parent)) trail.unshift(parent);
    }
    return trail;
  }
  function domOrder(a, b) {
    if (a === b) return 0;
    const relation = a.compareDocumentPosition?.(b) || 0;
    if (relation & 4) return -1;
    if (relation & 2) return 1;
    const path = node => {
      const values=[];
      for (let current=node;current?.parentElement;current=current.parentElement) values.unshift([...current.parentElement.children].indexOf(current));
      return values;
    };
    const left=path(a),right=path(b);
    for(let index=0;index<Math.min(left.length,right.length);index++) if(left[index]!==right[index]) return left[index]-right[index];
    return left.length-right.length;
  }
  function comparePaintOrder(a, b) {
    const slideA=a.sourceNode.closest('.slide'),slideB=b.sourceNode.closest('.slide');
    if(slideA!==slideB)return domOrder(slideA,slideB);
    const left=stackingTrail(a.sourceNode,slideA),right=stackingTrail(b.sourceNode,slideB);
    const depth=Math.max(left.length,right.length);
    for(let index=0;index<depth;index++){
      const nodeA=left[index] || (index===left.length?a.sourceNode:null),nodeB=right[index] || (index===right.length?b.sourceNode:null);
      if(!nodeA||!nodeB||nodeA===nodeB)continue;
      const rank=node=>{
        const style=getComputedStyle(node), z=style.zIndex==='auto'?0:Number(style.zIndex);
        if(z<0)return [0,z];
        if(z>0)return [3,z];
        if(style.position==='static')return [1,0];
        return [2,0];
      };
      const [bandA,valueA]=rank(nodeA),[bandB,valueB]=rank(nodeB);
      if(bandA!==bandB)return bandA-bandB;
      if(valueA!==valueB)return valueA-valueB;
      return domOrder(nodeA,nodeB);
    }
    return domOrder(a.sourceNode,b.sourceNode);
  }
  function comparePaintNodes(a,b) { return comparePaintOrder({sourceNode:a},{sourceNode:b}); }
  function stackingContextParent(node,slide) {
    for(let parent=node?.parentElement;parent&&parent!==slide;parent=parent.parentElement)if(makesStackingContext(parent))return parent;
    return slide;
  }
  function textNode(slide, x, y, value = '텍스트를 입력하세요') {
    const computed = getComputedStyle(slide);
    x=Math.max(0,Math.min(Math.max(0,slide.offsetWidth-420),x)); y=Math.max(0,Math.min(Math.max(0,slide.offsetHeight-40),y));
    return { slideId: slide.dataset.editorId, node: { id: crypto.randomUUID(), tag:'div', style:{ position:'absolute',left:`${x}px`,top:`${y}px`,width:'max-content',fontSize:'32px',fontFamily:computed.fontFamily,color:'#222222',lineHeight:'1.2',whiteSpace:'pre-wrap',boxSizing:'border-box',zIndex:'100' }, attrs:{}, children:[value] } };
  }
  function lineNode(slide, geo) {
    const width = slide.offsetWidth || 1123, height = slide.offsetHeight || 794;
    const color = '#222222', strokeWidth = 2;
    return { slideId:slide.dataset.editorId, node:{ id:crypto.randomUUID(),tag:'svg',style:{ position:'absolute',left:'0px',top:'0px',width:`${width}px`,height:`${height}px`,overflow:'visible',pointerEvents:'none',zIndex:'100' },attrs:{viewBox:`0 0 ${width} ${height}`,width,height},children:[{id:crypto.randomUUID(),tag:'line',style:{},attrs:{x1:geo.x1,y1:geo.y1,x2:geo.x2,y2:geo.y2,stroke:color,'stroke-width':strokeWidth},children:[]}] } };
  }
  function capturePaintNode(entry) {
    return entry?.lineEntry ? window.naiLineEditor?.paintNodeForLayout?.(entry.lineEntry)||entry.lineEntry.source : entry?.node;
  }
  function shapeGeometry(shape) {
    const tag=shape==='circle'?'circle':shape==='rectangle'?'rect':'path';
    const attrs={...(shape==='circle'?{cx:50,cy:50,r:50}:shape==='rectangle'?{x:0,y:0,width:100,height:100}:{d:shape==='triangle'?'M50 0 100 100H0Z':'M50 0 61 34 100 36 68 58 78 100 50 75 20 100 32 58 0 36 39 34Z'}),'vector-effect':'non-scaling-stroke'};
    return {tag,attrs};
  }
  function shapeNode(slide, rect, shape) {
    const {tag,attrs}=shapeGeometry(shape);
    return {slideId:slide.dataset.editorId,node:{id:crypto.randomUUID(),tag:'svg',style:{position:'absolute',left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`,overflow:'visible',zIndex:'100',fill:'#ffffff',stroke:'#222222',strokeWidth:'2'},attrs:{viewBox:'0 0 100 100',preserveAspectRatio:'none','data-nai-shape':shape,fill:'#ffffff',stroke:'#222222','stroke-width':2},children:[{id:crypto.randomUUID(),tag,style:{fill:'inherit',stroke:'inherit',strokeWidth:'inherit'},attrs,children:[]}]}};
  }
  function commit(items, message = '', editText = false) {
    const orderedItems = rankNew(items);
    window.naiTextStyleEditor?.close?.(); window.naiImageEditor?.close?.(); window.naiLineEditor?.close?.(); window.naiLayoutEditor?.close?.();
    const made = api.createMany(orderedItems);
    orderedItems.forEach((item,index)=>{
      const states=item.sourceBoxStates;
      if(!Array.isArray(states)||!states.length)return;
      const root=document.querySelector(`[data-added-element-id="${CSS.escape(made[index].node.id)}"]`),texts=[...(root?.matches('[data-text-style-id]')?[root]:[]),...(root?.querySelectorAll('[data-text-style-id]')||[])];
      states.forEach((state,textIndex)=>{const node=texts[textIndex];if(node&&state)window.naiTextStyleEditor?.setBoxSizing?.(node,state.textBoxMode,state.textBoxWidth,state.textBoxHeight,false,false);});
      window.naiTextStyleEditor?.persistBoxSizing?.();
    });
    const saved = made.map(record => ({ ...record, deleted: false }));
    const ids = saved.map(record => record.node.id);
    try {
      window.naiEditHistory?.record({ undo:() => { api.removeMany(ids); }, redo:() => { api.restoreMany(saved); } });
    } catch (error) { api.removeMany(ids); throw error; }
    if (message) announce(message);
    window.naiLayoutEditor?.selectRootIds(ids);
    if (saved.length === 1) {
      const root = document.querySelector(`[data-added-element-id="${CSS.escape(ids[0])}"]`);
      const text = root?.matches('[data-text-style-id]') ? root : root?.querySelector('[data-text-style-id]');
      if (text && editText) window.naiTextStyleEditor?.edit(text, true);
      const line = root?.matches('svg') ? root.querySelector('line') : root?.querySelector('svg line');
      if (line) window.naiLineEditor?.selectNode(line);
      const image = root?.matches('img[data-image-style-id]') ? root : root?.querySelector('img[data-image-style-id]');
      if (image) window.naiImageEditor?.selectNode(image);
    }
    return saved;
  }
  function createPreviewLine(slide) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.classList.add('element-tool-preview'); svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none';
    const line = document.createElementNS('http://www.w3.org/2000/svg','line');
    line.setAttribute('stroke','#222'); line.setAttribute('stroke-width','2'); line.setAttribute('stroke-dasharray','6 4'); svg.append(line); slide.append(svg); return {svg,line};
  }
  function createPreviewShape(slide,shape) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.classList.add('element-tool-preview'); svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('preserveAspectRatio','none');svg.style.cssText='position:absolute;overflow:visible;pointer-events:none';
    const {tag,attrs}=shapeGeometry(shape),node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [name,value] of Object.entries(attrs))node.setAttribute(name,value);node.setAttribute('fill','#ffffff55');node.setAttribute('stroke','#222');node.setAttribute('stroke-dasharray','6 4');node.setAttribute('stroke-width','2');svg.append(node);slide.append(svg);return{svg,node,shape};
  }
  function shapeRect(start,end,shift) {
    let dx=end.x-start.x,dy=end.y-start.y;
    if(shift){const size=Math.max(Math.abs(dx),Math.abs(dy));dx=Math.sign(dx||1)*size;dy=Math.sign(dy||1)*size;}
    return {left:Math.min(start.x,start.x+dx),top:Math.min(start.y,start.y+dy),width:Math.max(1,Math.abs(dx)),height:Math.max(1,Math.abs(dy))};
  }
  function updateShapePreview(draw,event) {
    const end=point(draw.slide,event),raw=shapeRect(draw.start,end,event.shiftKey),rect=window.naiLayoutEditor?.snapRect?.(draw.preview.svg,raw,{resizeX:end.x>=draw.start.x?'right':'left',resizeY:end.y>=draw.start.y?'bottom':'top',aspectRatio:event.shiftKey?raw.width/raw.height:null,minLeft:0,maxRight:draw.slide.offsetWidth,minTop:0,maxBottom:draw.slide.offsetHeight,maxWidth:3000,maxHeight:3000})||raw;
    Object.assign(draw.preview.svg.style,{left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`});
    draw.rect=rect; draw.end=end;
  }
  function beginDrawing(event, target, slide) {
    if (mode === 'text') {
      const at = point(slide,event); let failure=null; try { commit([textNode(slide,at.x,at.y)],'',true); } catch (error) { failure=error; }
      suppressClick = true; setMode(''); if(failure)announceError(failure,'텍스트를 만들 수 없습니다');
      event.preventDefault(); event.stopImmediatePropagation(); return true;
    }
    if (mode !== 'line' && mode !== 'shape') return false;
    let zIndex;
    try { zIndex=nextStackRank(slide); }
    catch(error) { announceError(error,'맨 위에 추가할 수 없습니다'); event.preventDefault(); event.stopImmediatePropagation(); return true; }
    const at = point(slide,event), preview = mode==='line'?createPreviewLine(slide):createPreviewShape(slide,selectedShape);
    preview.svg.style.zIndex=String(zIndex);
    draw = { slide, tool:mode, shape:selectedShape, start:{x:at.x,y:at.y}, end:{x:at.x,y:at.y}, preview, pointerId:event.pointerId };
    window.naiEditHistory?.setBusy('element-tool',true);
    const handle = target instanceof Element ? target : slide;
    try { handle.setPointerCapture(event.pointerId); } catch {}
    event.preventDefault(); event.stopImmediatePropagation(); return true;
  }
  function rootsForSelection() { return window.naiLayoutEditor?.selection?.() || []; }
  function naturalTextRoot(node) { return node.dataset.addedElementId && node.tagName === 'DIV' && node.style.width === 'max-content' && [...node.childNodes].every(child => child.nodeType === Node.TEXT_NODE || child.nodeName === 'BR'); }
  function snapshotNode(node, slide, rootRect, root = false) {
    if (node.matches('canvas,video,iframe,object,embed') || node.matches('svg.icon') || node.closest('svg') && !node.matches('line,path,rect,circle,g,svg')) throw new Error('복잡한 아이콘은 복제할 수 없습니다.');
    if (node.matches('img')) {
      const tree = window.naiImageEditor?.capture(node);
      if (!tree) throw new Error('이미지를 복제할 수 없습니다.');
      if (!root) { const rect=node.getBoundingClientRect(), slideRect=slide.getBoundingClientRect(), scale=slide.offsetWidth ? slideRect.width/slide.offsetWidth : 1; tree.style.left=`${(rect.left-rootRect.left)/scale}px`; tree.style.top=`${(rect.top-rootRect.top)/scale}px`; }
      tree.id = crypto.randomUUID(); return tree;
    }
    const tag = node.tagName.toLowerCase();
    const naturalText = root && naturalTextRoot(node);
    if (tag === 'br') return {id:crypto.randomUUID(),tag:'br',style:{},attrs:{},children:[]};
    if (!textTags.has(tag) && !['line','path','rect','circle','g','svg'].includes(tag)) throw new Error('지원하지 않는 요소는 복제할 수 없습니다.');
    const svg = node instanceof SVGElement, style = {};
    const computed = getComputedStyle(node);
    for (const name of styleFields) { const cssName = name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`), value = computed.getPropertyValue(cssName); if (value && value !== 'normal' && value !== 'none' && value !== 'auto' && value !== '0px') style[name] = value; }
    const inlineFlow = !root && ['inline','inline-block','inline-flex'].includes(computed.display);
    if (root || !inlineFlow) {
      const rect=node.getBoundingClientRect(), slideRect=slide.getBoundingClientRect();
      const factor=slide.getBoundingClientRect().width/(slide.offsetWidth||1);
      if(root){style.position='absolute';style.left=`${(rect.left-slideRect.left)/factor}px`;style.top=`${(rect.top-slideRect.top)/factor}px`;}
      else { style.position='absolute';style.left=`${(rect.left-rootRect.left)/factor}px`;style.top=`${(rect.top-rootRect.top)/factor}px`; }
      style.width=`${rect.width/factor}px`; style.height=`${rect.height/factor}px`; style.boxSizing='border-box'; style.margin='0px';
    } else {
      style.display=computed.display;
    }
    if (naturalText) { style.width='max-content'; if (node.style.lineHeight) style.lineHeight=node.style.lineHeight; delete style.height; delete style.minHeight; }
    delete style.transform;
    if(root&&node.matches('svg[data-nai-shape]')){
      const child=node.firstElementChild,tag=child?.tagName.toLowerCase(),attrs={};
      if(!child||!['path','circle','rect'].includes(tag))throw new Error('도형을 복제할 수 없습니다.');
      const geometry=shapeGeometry(node.dataset.naiShape);
      if(node.dataset.naiShape==='rectangle'&&tag==='path'){attrs.d=child.getAttribute('d')||'';const effect=child.getAttribute('vector-effect');if(effect!==null)attrs['vector-effect']=effect;}
      else for(const name of Object.keys(geometry.attrs)){const value=child.getAttribute(name);if(value!==null)attrs[name]=tag==='path'||name==='vector-effect'?value:Number(value);}
      const computedChild=getComputedStyle(child),rectangle=node.dataset.naiShape==='rectangle';
      if(rectangle&&computedChild.strokeWidth)style.strokeWidth=computedChild.strokeWidth;
      return {id:crypto.randomUUID(),tag:'svg',style,attrs:{viewBox:node.getAttribute('viewBox')||'0 0 100 100',width:Number(node.getAttribute('width')||100),height:Number(node.getAttribute('height')||100),preserveAspectRatio:node.getAttribute('preserveAspectRatio')||'none','data-nai-shape':node.dataset.naiShape,fill:rectangle?computedChild.fill||node.getAttribute('fill')||'#ffffff':node.getAttribute('fill')||'#ffffff',stroke:rectangle?computedChild.stroke||node.getAttribute('stroke')||'#222222':node.getAttribute('stroke')||'#222222','stroke-width':Number(rectangle?parseFloat(computedChild.strokeWidth)||node.getAttribute('stroke-width')||2:node.getAttribute('stroke-width')||2)},children:[{id:crypto.randomUUID(),tag,style:{fill:'inherit',stroke:'inherit',strokeWidth:'inherit'},attrs,children:[]}]};
    }
    const nodeAttrs = {};
    if (tag === 'line') for (const name of ['x1','y1','x2','y2']) nodeAttrs[name]=Number(node.getAttribute(name)||0);
    else if (tag === 'path') nodeAttrs.d=node.getAttribute('d')||'';
    else if (tag === 'rect') for (const name of ['x','y','width','height','rx','ry']) { const value=node.getAttribute(name); if(value!==null) nodeAttrs[name]=Number(value); }
    else if (tag === 'circle') for (const name of ['cx','cy','r']) nodeAttrs[name]=Number(node.getAttribute(name)||0);
    if (svg) for (const name of ['fill','stroke','stroke-width','viewBox','width','height']) { const value=node.getAttribute(name); if(value!==null) nodeAttrs[name]=['stroke-width','width','height'].includes(name)?Number(value):value; }
    const children = [];
    if (tag === 'line' || tag === 'path' || tag === 'rect' || tag === 'circle') return {id:crypto.randomUUID(),tag,style,attrs:nodeAttrs,children:[]};
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { if (child.textContent) children.push(child.textContent); }
      else if (child.nodeType === Node.ELEMENT_NODE && !child.matches('button,input,select,textarea,.model-controls,.icon-definitions,.image-style-frame,.line-style-overlay,.layout-style-box,.layout-style-marquee,.layout-selection-union,.layout-snap-guide')) children.push(snapshotNode(child,slide,node.getBoundingClientRect(),false));
    }
    return {id:crypto.randomUUID(),tag,style,attrs:nodeAttrs,children};
  }
  function selectedTrees(selections = rootsForSelection()) {
    const currentLine=window.naiLineEditor?.selected?.();
    if (!selections.length && currentLine) return [{slideId:currentLine.slide.dataset.editorId,node:window.naiLineEditor.capture(currentLine),sourceNode:capturePaintNode({lineEntry:currentLine})}];
    if (!selections.length) return [];
    const records = [];
    const add = (slide,node,sourceNode) => records.push({slideId:slide.dataset.editorId,node,sourceNode});
    for (const entry of selections) {
      const node=entry.node, slide=entry.slide || activeSlide(node);
      if (!slide?.dataset.editorId) continue;
      if(entry.lineEntry){add(slide,window.naiLineEditor.capture(entry.lineEntry),capturePaintNode(entry));continue;}
      if (node.matches('img[data-image-style-id]')) add(slide,window.naiImageEditor.capture(node),node);
      else {
        const line=currentLine;
        if (line?.source === node) add(slide,window.naiLineEditor.capture(line),capturePaintNode({lineEntry:line}));
        else add(slide,snapshotNode(node,slide,node.getBoundingClientRect(),true),node);
      }
    }
    return records.sort(comparePaintOrder).map(({slideId,node,sourceNode})=>({
      slideId,
      node,
      sourceBoxStates:sourceNode?[...(sourceNode.matches?.('[data-text-style-id]')?[sourceNode]:[]),...(sourceNode.querySelectorAll?.('[data-text-style-id]')||[])].map(item=>window.naiTextStyleEditor?.boxState?.(item)||null):[]
    }));
  }
  function copy(event) {
    if (editableTarget(event.target) || window.getSelection?.()?.toString()) return;
    try {
      const trees=selectedTrees(); if (!trees.length) return;
      clip=trees.map(item=>({slideId:item.slideId,node:structuredClone(item.node),sourceBoxStates:item.sourceBoxStates}));
      pasteCount=0;
      clipTime=Date.now();
      const payload=JSON.stringify(clip);
      const collectText=node=>(node.children||[]).map(child=>typeof child==='string'?child:collectText(child)).join('');
      clipText=trees.map(item=>collectText(item.node)).filter(Boolean).join('\n');
      try { event.clipboardData?.setData(MIME,payload); } catch {}
      try { event.clipboardData?.setData('text/plain',clipText); } catch {}
      if (event.clipboardData) event.preventDefault();
      announce('복사했습니다');
    } catch (error) { announce(error.message || '복사할 수 없는 요소입니다'); }
  }
  function offsetTree(node,dx,dy,root=true,depth=0,state={count:0}) {
    if(!node||typeof node!=='object'||Array.isArray(node)||depth>12||++state.count>10000||!Array.isArray(node.children)||node.children.length>300||!node.style||typeof node.style!=='object'||Array.isArray(node.style)||!node.attrs||typeof node.attrs!=='object'||Array.isArray(node.attrs)) throw new Error('요소가 너무 커서 붙여넣을 수 없습니다');
    const copy={...node,style:{...node.style},attrs:{...node.attrs},children:node.children.map(child=>typeof child==='string'?child:offsetTree(child,0,0,false,depth+1,state))};
    if (copy.tag === 'svg' && !copy.attrs['data-nai-shape'] && copy.children?.some(child=>child.tag==='line')) {
      for (const child of copy.children || []) if (child.tag === 'line') { child.attrs.x1 += dx; child.attrs.x2 += dx; child.attrs.y1 += dy; child.attrs.y2 += dy; }
    } else if (root) {
      copy.style={...copy.style,left:`${(parseFloat(copy.style.left)||0)+dx}px`,top:`${(parseFloat(copy.style.top)||0)+dy}px`};
    }
    return copy;
  }
  function pasteSlide(target) { return activeSlide(target) || document.querySelector('.page.active .slide') || document.querySelector('.slide'); }
  function boundedDelta(items,slide,dx,dy) {
    const xs=[],ys=[];
    const visit=node=>{ if(node.tag==='svg'&&!node.attrs?.['data-nai-shape']){for(const child of node.children||[])if(child.tag==='line'){xs.push(child.attrs.x1,child.attrs.x2);ys.push(child.attrs.y1,child.attrs.y2);}return;} const left=parseFloat(node.style?.left)||0,top=parseFloat(node.style?.top)||0;xs.push(left,left+(parseFloat(node.style?.width)||0));ys.push(top,top+(parseFloat(node.style?.height)||0)); };
    items.forEach(item=>visit(item.node));
    if(!xs.length)return{dx,dy};
    return {dx:Math.max(-Math.min(...xs),Math.min(dx,slide.offsetWidth-Math.max(...xs))),dy:Math.max(-Math.min(...ys),Math.min(dy,slide.offsetHeight-Math.max(...ys)))};
  }
  function paste(event) {
    if (editableTarget(event.target) || window.getSelection?.()?.toString() || blocked()) return;
    let items=null;
    try { const raw=event.clipboardData?.getData(MIME); if(raw && raw.length<=2*1024*1024) items=JSON.parse(raw); } catch {}
    const plain=event.clipboardData?.getData('text/plain') || '';
    const clipboardTypes=Array.from(event.clipboardData?.types || []), hasExternalFile=clipboardTypes.some(type=>type==='Files'||type.startsWith('image/'));
    if (!items && clip && Date.now()-clipTime<30000 && plain === clipText && !hasExternalFile) items=clip;
    if (!items && plain && plain.length<=4000) {
      const slide=pasteSlide(event.target); if(slide){const p=point(slide,event);items=[textNode(slide,p.x,p.y,plain)];}
    }
    if (!Array.isArray(items) || !items.length) return;
    try {
      const slide=pasteSlide(event.target); if(!slide) return;
      const desired=16*(pasteCount+1), {dx,dy}=boundedDelta(items,slide,desired,desired), copied=items.map(item=>({...item,slideId:slide.dataset.editorId,node:offsetTree(item.node,dx,dy)}));
      commit(copied,'붙여넣었습니다'); pasteCount++; event.preventDefault();
    } catch (error) {
      if (error.message?.includes('size')) announce('요소가 너무 커서 붙여넣을 수 없습니다');
      else announceError(error,'요소를 붙여넣을 수 없습니다');
    }
  }
  document.addEventListener('copy',copy);
  document.addEventListener('paste',paste);
  function beginDuplicate(event,target,slide,startAt=null,forceSelection=false) {
    if (!event.altKey || (!forceSelection && event.button!==0)) return false;
    const selections=rootsForSelection(), hit=window.naiLayoutEditor?.entryForTarget?.(target,event);
    const inside=selections.some(entry=>entry===hit || (entry.lineEntry ? entry.lineEntry.id===hit?.lineEntry?.id : entry.node===hit?.node || entry.node.contains?.(hit?.node)));
    const sources=forceSelection?selections:inside?selections:hit?[hit]:[];
    if(!sources.length) return false;
    let trees; try { trees=selectedTrees(sources); } catch(error) { announce(error.message || '복제할 수 없습니다'); event.preventDefault(); event.stopImmediatePropagation(); return true; }
    if(!trees.length) return false;
    try { trees=rankNew(trees); }
    catch(error) { announceError(error,'맨 위에 복제할 수 없습니다'); event.preventDefault(); event.stopImmediatePropagation(); return true; }
    const start=startAt||point(slide,event), previewItems=trees.map(item=>({slideId:item.slideId,node:offsetTree(item.node,0,0)}));
    let preview; try { preview=api.preview(previewItems); } catch(error) { announce(error.message || '복제 미리보기를 만들 수 없습니다'); event.preventDefault(); event.stopImmediatePropagation(); return true; }
    duplicate={slide,trees,start,preview,moved:false,pointerId:event.pointerId};
    window.naiEditHistory?.setBusy('element-tool',true);
    try { target.setPointerCapture(event.pointerId); } catch {}
    event.preventDefault(); event.stopImmediatePropagation(); return true;
  }
  function handlePointerDown(event,target) {
    suppressClick=false;
    if (handled.has(event) || event.button!==0 || blocked() || editableTarget(target) || target?.closest?.('[data-tool-mode-ui]')) return false;
    handled.add(event);
    if(event.altKey&&target?.closest?.('.layout-style-box')&&target.closest('[data-layout-resize]'))target=rootsForSelection()[0]?.node||target;
    const slide=activeSlide(target); if(!slide) return false;
    if (mode) return beginDrawing(event,target,slide);
    return beginDuplicate(event,target,slide);
  }
  function duplicateLayoutSelection(event,target,slide,startAt,finishNow=false) {
    if(duplicate||!beginDuplicate(event,target,slide,startAt,true))return false;
    moveDuplicate(event);
    if(finishNow)end(event,false);
    return true;
  }
  window.naiElementTools={handlePointerDown,duplicateLayoutSelection,prepareImageDataURL,cancelPending(){ if(!draw&&!duplicate)return false; end(null,true); return true; },orderHelpers:{makesStackingContext,comparePaintNodes,stackingContextParent}};
  let contextLanguage='en';
  try { const preference=localStorage.getItem('slideform.language'),locale=preference&&preference!=='system'?preference:navigator.language||'en';contextLanguage=locale.toLowerCase().startsWith('ko')?'ko':'en'; }
  catch { try { contextLanguage=(navigator.language||'en').toLowerCase().startsWith('ko')?'ko':'en'; } catch {} }
  const contextLabels=contextLanguage==='ko'
    ? {menu:'개체 메뉴',order:'레이어 순서',align:'정렬 및 분배',backward:'뒤로',forward:'앞으로',back:'맨 뒤로',front:'맨 앞으로',left:'왼쪽 맞춤',top:'위쪽 맞춤',center:'가운데 맞춤',middle:'세로 가운데',right:'오른쪽 맞춤',bottom:'아래쪽 맞춤',distributeX:'가로 분배',distributeY:'세로 분배'}
    : {menu:'Object actions',order:'Layer order',align:'Align and distribute',backward:'Send backward',forward:'Bring forward',back:'Send to back',front:'Bring to front',left:'Align left',top:'Align top',center:'Center horizontally',middle:'Center vertically',right:'Align right',bottom:'Align bottom',distributeX:'Distribute horizontally',distributeY:'Distribute vertically'};
  const contextMenu=document.createElement('div');contextMenu.id='nai-element-context-menu';contextMenu.className='nai-order-tool nai-element-context-menu';contextMenu.dataset.toolModeUi='';contextMenu.setAttribute('role','menu');contextMenu.setAttribute('aria-label',contextLabels.menu);contextMenu.hidden=true;
  contextMenu.innerHTML=`<div data-context-order role="group" aria-label="${contextLabels.order}"><strong aria-hidden="true">${contextLabels.order}</strong><button type="button" role="menuitem" data-order-action="backward">${contextLabels.backward}</button><button type="button" role="menuitem" data-order-action="forward">${contextLabels.forward}</button><button type="button" role="menuitem" data-order-action="back">${contextLabels.back}</button><button type="button" role="menuitem" data-order-action="front">${contextLabels.front}</button></div><div data-context-align role="group" aria-label="${contextLabels.align}" hidden><strong aria-hidden="true">${contextLabels.align}</strong><button type="button" role="menuitem" data-align-action="left">${contextLabels.left}</button><button type="button" role="menuitem" data-align-action="top">${contextLabels.top}</button><button type="button" role="menuitem" data-align-action="center">${contextLabels.center}</button><button type="button" role="menuitem" data-align-action="middle">${contextLabels.middle}</button><button type="button" role="menuitem" data-align-action="right">${contextLabels.right}</button><button type="button" role="menuitem" data-align-action="bottom">${contextLabels.bottom}</button><button type="button" role="menuitem" data-align-action="distribute-horizontal">${contextLabels.distributeX}</button><button type="button" role="menuitem" data-align-action="distribute-vertical">${contextLabels.distributeY}</button></div>`;
  const orderButtons=[...contextMenu.querySelectorAll('[data-order-action]')],alignButtons=[...contextMenu.querySelectorAll('[data-align-action]')],orderSection=contextMenu.querySelector('[data-context-order]'),alignSection=contextMenu.querySelector('[data-context-align]');
  let contextReturnFocus=null,contextMenuMounted=false;
  function refreshContextMenu(){
    const layout=window.naiLayoutEditor, order=layout?.orderAvailability?.(), align=layout?.alignmentAvailability?.();
    orderSection.hidden=!(order?.selected>0);
    alignSection.hidden=(align?.selected||0)<2;
    orderButtons.forEach(button=>{const item=order?.actions?.[button.dataset.orderAction];button.disabled=!item||item.disabled;button.title=item?.reason||button.textContent;});
    alignButtons.forEach(button=>{const item=align?.actions?.[button.dataset.alignAction];button.disabled=!item||item.disabled;button.title=item?.reason||button.textContent;});
    return !orderSection.hidden||!alignSection.hidden;
  }
  function closeContextMenu(returnFocus=false){if(contextMenu.hidden)return;contextMenu.hidden=true;if(returnFocus)contextReturnFocus?.focus?.();contextReturnFocus=null;}
  function openContextMenuAt(x,y,focusTarget=null){
    if(!refreshContextMenu())return false;
    if(!contextMenuMounted){document.body?.append?.(contextMenu);contextMenuMounted=true;}
    contextReturnFocus=focusTarget;
    contextMenu.hidden=false;contextMenu.style.left='0px';contextMenu.style.top='0px';
    const rect=contextMenu.getBoundingClientRect(),viewport={width:window.innerWidth||document.documentElement.clientWidth,height:window.innerHeight||document.documentElement.clientHeight},point=contextMenuPoint(x,y,rect,viewport);
    contextMenu.style.left=`${point.left}px`;
    contextMenu.style.top=`${point.top}px`;
    contextMenu.querySelector('button:not(:disabled)')?.focus?.();
    return true;
  }
  function contextSelectionRect(entries){
    const rects=entries.map(entry=>entry.node?.getBoundingClientRect?.()).filter(rect=>rect&&[rect.left,rect.right,rect.top,rect.bottom].every(Number.isFinite));
    if(!rects.length)return null;
    return {left:Math.min(...rects.map(rect=>rect.left)),right:Math.max(...rects.map(rect=>rect.right)),top:Math.min(...rects.map(rect=>rect.top)),bottom:Math.max(...rects.map(rect=>rect.bottom))};
  }
  document.addEventListener('contextmenu',event=>{
    if(editableTarget(event.target)||blocked()||event.target?.closest?.('[data-tool-mode-ui],#nai-element-context-menu'))return;
    const hit=window.naiLayoutEditor?.entryForTarget?.(event.target,event);
    if(!hit)return;
    const selections=rootsForSelection();
    if(!selections.includes(hit))window.naiLayoutEditor?.selectNodes?.([hit.node]);
    if(!refreshContextMenu())return;
    event.preventDefault();
    openContextMenuAt(event.clientX,event.clientY,event.target instanceof Element?event.target:null);
  },true);
  document.addEventListener('keydown',event=>{
    if(event.repeat||editableTarget(event.target)||blocked())return;
    const isContext=event.key==='ContextMenu'||event.key==='F10'&&event.shiftKey;
    if(!isContext)return;
    const selections=rootsForSelection();
    if(!selections.length)return;
    const rect=contextSelectionRect(selections);if(!rect)return;
    if(openContextMenuAt(rect.right,rect.bottom,selections[0].node)){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  contextMenu.addEventListener('click',event=>{
    const order=event.target.closest?.('[data-order-action]'),align=event.target.closest?.('[data-align-action]');
    if(order&&!order.disabled){try{window.naiLayoutEditor?.orderSelection?.(order.dataset.orderAction);}catch(error){window.naiToolModeStatus?.announce?.(error?.message||'순서를 바꿀 수 없습니다.');}}
    else if(align&&!align.disabled){try{window.naiLayoutEditor?.alignSelection?.(align.dataset.alignAction);}catch(error){window.naiToolModeStatus?.announce?.(error?.message||'정렬할 수 없습니다.');}}
    else return;
    closeContextMenu(false);
  });
  contextMenu.addEventListener('keydown',event=>{
    const items=[...contextMenu.querySelectorAll('button:not(:disabled)')];
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeContextMenu(true);return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();
    const index=items.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?items.length-1:event.key==='ArrowDown'?(index+1)%items.length:(index-1+items.length)%items.length;
    items[next]?.focus?.();
  });
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!contextMenu.hidden){event.preventDefault();event.stopImmediatePropagation();closeContextMenu(true);}},true);
  document.addEventListener('pointerdown',event=>{if(!contextMenu.contains(event.target)&&!contextMenu.hidden)closeContextMenu(false);},true);
  contextMenu.addEventListener('focusout',event=>{if(!contextMenu.contains(event.relatedTarget))closeContextMenu(false);});
  function moveDuplicate(event) {
    if(!duplicate||event.pointerId!==duplicate.pointerId)return;
    const at=point(duplicate.slide,event);let dx=at.x-duplicate.start.x,dy=at.y-duplicate.start.y;
    if(event.shiftKey){if(Math.abs(dx)>=Math.abs(dy))dy=0;else dx=0;}
    duplicate.moved ||= Math.abs(dx)+Math.abs(dy)>1;
    const bounded=boundedDelta(duplicate.trees,duplicate.slide,dx,dy);
    duplicate.preview.remove(); duplicate.preview=api.preview(duplicate.trees.map(item=>({slideId:item.slideId,node:offsetTree(item.node,bounded.dx,bounded.dy)})));
    duplicate.dx=bounded.dx; duplicate.dy=bounded.dy; event.preventDefault();
  }
  document.addEventListener('pointermove', event => {
    if (draw) {
      if(event.pointerId !== draw.pointerId) return;
      if(draw.tool==='shape'){updateShapePreview(draw,event);event.preventDefault();return;}
      const at=point(draw.slide,event), snap=window.naiLineEditor?.snapCreation(draw.slide,draw.start,at, event.shiftKey), snapped=snap?.geometry || {x1:draw.start.x,y1:draw.start.y,x2:at.x,y2:at.y};
      draw.end={x:snapped.x2,y:snapped.y2};
      draw.preview.line.setAttribute('x1',snapped.x1); draw.preview.line.setAttribute('y1',snapped.y1); draw.preview.line.setAttribute('x2',snapped.x2); draw.preview.line.setAttribute('y2',snapped.y2);
      window.naiLineEditor?.showGuides?.(snap?.matches,draw.slide);
      event.preventDefault();
    } else if (duplicate) moveDuplicate(event);
  },true);
  function end(event,cancel=false) {
    if(draw) {
      if(event?.pointerId != null && event.pointerId !== draw.pointerId) return;
      const current=draw; current.preview.svg.remove(); draw=null;
      suppressClick=true;
      let failure=''; try { if(!cancel && current.tool==='shape') { const width=Math.min(56,current.slide.offsetWidth),height=Math.min(56,current.slide.offsetHeight),rect=current.rect||{left:Math.min(current.slide.offsetWidth-width,Math.max(0,current.start.x-width/2)),top:Math.min(current.slide.offsetHeight-height,Math.max(0,current.start.y-height/2)),width,height}; commit([shapeNode(current.slide,rect,current.shape)]); } else if(!cancel && Math.hypot(current.end.x-current.start.x,current.end.y-current.start.y)>2) commit([lineNode(current.slide,{x1:current.start.x,y1:current.start.y,x2:current.end.x,y2:current.end.y})]); }
      catch(error){failure=error;}
      window.naiLineEditor?.clearGuides?.(); window.naiLayoutEditor?.clearSnapGuides?.(); window.naiEditHistory?.setBusy('element-tool',false);
      mode=''; textButton?.setAttribute('aria-pressed','false'); lineButton?.setAttribute('aria-pressed','false'); shapeButton?.setAttribute('aria-pressed','false'); selectButton?.setAttribute('aria-pressed','true'); delete document.documentElement.dataset.elementTool; if(failure)announceError(failure,'선을 만들 수 없습니다'); return;
    }
    if(duplicate) {
      if(event?.pointerId != null && event.pointerId !== duplicate.pointerId) return;
      const current=duplicate; current.preview.remove(); duplicate=null;
      suppressClick=true;
      try { if(!cancel && current.moved) commit(current.trees.map(item=>({...item,node:offsetTree(item.node,current.dx,current.dy)})),'복제했습니다'); }
      catch(error){announceError(error,'복제할 수 없습니다');}
      window.naiEditHistory?.setBusy('element-tool',false);
    }
  }
  document.addEventListener('pointerup',event=>end(event,false),true);
  document.addEventListener('pointercancel',event=>end(event,true),true);
  document.addEventListener('lostpointercapture',event=>end(event,true),true);
  window.addEventListener('blur',()=>{end(null,true);if(mode)setMode('');if(shapeMenu){shapeMenu.hidden=true;shapeMenuToggle?.setAttribute('aria-expanded','false');}});
  document.addEventListener('click',event=>{ if(suppressClick){suppressClick=false;event.preventDefault();event.stopImmediatePropagation();} },true);
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape' && (draw||duplicate||mode||shapeMenu&&!shapeMenu.hidden)) { end(event,true); setMode(''); if(shapeMenu){shapeMenu.hidden=true;shapeMenuToggle?.setAttribute('aria-expanded','false');shapeMenuToggle?.focus?.();} return; }
    if(event.repeat||editableTarget(event.target)||hardBlocked()||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
    const key=event.key?.toLowerCase(), code=event.code;
    if(code==='KeyT'||key==='t'||key==='ㅅ'){if(setMode('text'))event.preventDefault();}
    else if(code==='KeyL'||key==='l'||key==='ㅣ'){if(setMode('line'))event.preventDefault();}
  },true);
})();

(() => {
  const KEY = 'nai-comments-2027-v1';
  const button = document.querySelector('#comment-mode');
  const slides = [...document.querySelectorAll('.slide')];
  if (!button || !slides.length) return;
  let active = false, drag = null, renderedNotes = {};
  const style = document.createElement('style');
  style.textContent = '.nai-comment-pin{position:absolute;z-index:300;display:grid;place-items:center;box-sizing:border-box;min-width:24px;height:24px;padding:0 4px;border:2px solid white;border-radius:999px;background:#bd4b3d;color:white;font:bold 12px Arial;box-shadow:0 1px 5px #0005;cursor:pointer}.nai-comment-region,.nai-comment-marquee{position:absolute;z-index:299;box-sizing:border-box;border:2px solid #bd4b3d;background:#bd4b3d22;pointer-events:none}.nai-comment-marquee{position:fixed}.nai-comment-hover{position:fixed;z-index:298;box-sizing:border-box;border:1px solid #ef685a;pointer-events:none}';
  document.head.append(style);
  const marquee = document.createElement('div');
  marquee.className = 'nai-comment-marquee'; marquee.dataset.commentUi = ''; marquee.hidden = true;
  document.body.append(marquee);
  const hover = document.createElement('div');
  hover.className = 'nai-comment-hover'; hover.dataset.commentUi = ''; hover.hidden = true;
  document.body.append(hover);
  const preview=document.createElement('div'); preview.dataset.commentPreview=''; preview.dataset.commentUi=''; preview.hidden=true;
  Object.assign(preview.style,{position:'fixed',zIndex:'2147483000',width:'min(360px,calc(100vw - 24px))',maxHeight:'min(240px,calc(100vh - 24px))',overflow:'auto',padding:'10px 12px',border:'1px solid #d9ddd8',borderRadius:'8px',background:'#fff',color:'#202520',boxShadow:'0 8px 28px #0003',whiteSpace:'pre-wrap',overflowWrap:'anywhere'});
  document.body.append(preview);
  let previewTimer;
  preview.addEventListener('mouseenter',()=>clearTimeout(previewTimer));
  preview.addEventListener('mouseleave',()=>{preview.hidden=true;});
  const pageOf = slide => slide.closest('.page');
  const scaleOf = slide => slide.getBoundingClientRect().width / (slide.offsetWidth || slide.getBoundingClientRect().width) || 1;
  const clamp = (value, maximum) => Math.max(0, Math.min(maximum, value));
  const visualNode = node => node?.matches('img[data-image-style-id]')
    ? document.querySelector(`.image-style-frame[data-image-style-id="${CSS.escape(node.dataset.imageStyleId)}"]`) || node : node;
  const targetFor = target => {
    const frame = target?.closest('.image-style-frame');
    const image = frame ? document.querySelector(`img[data-image-style-id="${CSS.escape(frame.dataset.imageStyleId)}"]`) : null;
    const anchored = image || target?.closest('[data-editor-id]');
    return { anchored, visual:frame || visualNode(anchored) };
  };
  const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const numberedNotes = notes => Object.entries(notes).sort(([aId,a],[bId,b]) => compareText(String(a?.createdAt ?? ''),String(b?.createdAt ?? '')) || compareText(aId,bId)).map(([id,note],index) => [id,note,note.number||index+1]);
  const editKeys = ['nai-text-styles-2027-v1','nai-text-content-2027-v1','nai-image-styles-2027-v1','nai-background-styles-2027-v1','nai-line-styles-2027-v1','nai-layout-styles-2027-v1', ...(document.querySelector('meta[name="nai-document-id"]') ? ['nai-elements-2027-v1'] : [])];
  const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])) : value;
  const editSnapshot = () => JSON.stringify(stable(Object.fromEntries(editKeys.map(key => [key,JSON.parse(localStorage.getItem(key) || '{}')]))));
  const hideHover = () => { hover.hidden = true; };
  const cancelDrag = () => { drag = null; marquee.hidden = true; hideHover(); };
  const updateMarquee = event => {
    if (!drag) return;
    const box = drag.slide.getBoundingClientRect(), scale = scaleOf(drag.slide);
    const x = clamp((Math.min(drag.x,event.clientX)-box.left)/scale, drag.slide.offsetWidth), y = clamp((Math.min(drag.y,event.clientY)-box.top)/scale, drag.slide.offsetHeight);
    const right = clamp((Math.max(drag.x,event.clientX)-box.left)/scale, drag.slide.offsetWidth), bottom = clamp((Math.max(drag.y,event.clientY)-box.top)/scale, drag.slide.offsetHeight);
    const width = right-x, height = bottom-y;
    if (width < 2 || height < 2) { marquee.hidden = true; return; }
    marquee.hidden = false;
    Object.assign(marquee.style,{left:`${box.left+x*scale}px`,top:`${box.top+y*scale}px`,width:`${width*scale}px`,height:`${height*scale}px`});
  };
  const emit = selection => window.parent.postMessage({ type:'nai-comment-selection', selection }, location.origin);
  const toggleMode = () => {
    if (window.naiCommentBusy || window.naiDeckControls?.isPresenting) return;
    if (!active) document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    else { cancelDrag(); emit(null); }
    setMode(!active);
  };
  const setMode = value => {
    if (value) window.naiDeckControls?.cancelZoomMode?.();
    active = value; if (!active) hideHover(); button.setAttribute('aria-pressed', String(active));
    window.naiEditHistory?.setBusy('comment-mode', active);
    document.documentElement.classList.toggle('nai-comment-cursor', active);
    if (document.body.classList?.contains?.('editor-view') && button.querySelector?.('span')) {
      button.setAttribute('aria-label', active ? '수정 요청 취소' : '수정 요청 추가');
      button.title = active ? '수정 요청 취소 (Esc)' : '수정 요청 추가 (C)';
      button.querySelector('span').textContent = active ? '×' : 'C';
    } else {
      button.setAttribute('aria-label', active ? '수정 요청 취소' : '수정 요청 추가');
      button.title = active ? '수정 요청 취소 (Esc)' : '수정 요청 추가 (C)';
      if (button.querySelector?.('span')) button.querySelector('span').textContent = active ? '×' : 'C';
      else button.textContent = active ? '선택 취소' : '코멘트 추가 · C';
    }
  };
  const editable = '[contenteditable]:not([contenteditable="false"])';
  const focusEditor = () => { window.focus(); document.body.tabIndex = -1; document.body.focus({preventScroll:true}); };
  window.naiComments = { cancel:() => { cancelDrag(); setMode(false); }, toggle:toggleMode, materialSnapshot:editSnapshot };
  document.addEventListener('pointerdown', event => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!target?.closest(`input,textarea,select,button,${editable},.text-style-panel,.image-style-panel,.line-style-panel,.background-style-panel`)) focusEditor();
  }, true);
  button.addEventListener('click', toggleMode);
  document.addEventListener('keydown', event => {
    if (window.naiCommentBusy || window.naiDeckControls?.isPresenting) return;
    const target = event.target;
    const editing = target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName || '') || document.querySelector('.workspace-conflict-dialog[open]');
    if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.repeat && !editing && (event.code === 'KeyC' || ['c','C','ㅊ'].includes(event.key))) { event.preventDefault(); event.stopImmediatePropagation(); toggleMode(); return; }
    if (event.key === 'Escape' && (active || drag)) { event.preventDefault(); event.stopImmediatePropagation(); cancelDrag(); setMode(false); emit(null); }
    if (['PageDown','PageUp','Home','End'].includes(event.key)) hideHover();
    if (active && !editing && (['Backspace','Delete','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter',' '].includes(event.key) || ((event.ctrlKey || event.metaKey) && ['z','y'].includes(event.key.toLowerCase())))) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  document.addEventListener('pointerdown', event => {
    if (!active || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (target?.closest(`[data-comment-ui],[data-tool-mode-ui],input,textarea,select,button,${editable}`)) return;
    const slide = target?.closest('.slide');
    if (!slide) return;
    hideHover();
    event.preventDefault(); event.stopImmediatePropagation();
    const rect = slide.getBoundingClientRect(), scale = scaleOf(slide);
    const { anchored, visual } = targetFor(target);
    drag = { slide, x:event.clientX, y:event.clientY, startX:clamp((event.clientX-rect.left)/scale,slide.offsetWidth), startY:clamp((event.clientY-rect.top)/scale,slide.offsetHeight), anchored, visual, pointerId:event.pointerId };
    slide.setPointerCapture?.(event.pointerId);
  }, true);
  document.addEventListener('pointermove', event => {
    if (!active || drag) { hideHover(); return; }
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    const slide = target?.closest('.slide');
    if (!slide || target.closest(`[data-comment-ui],[data-tool-mode-ui],input,textarea,select,button,${editable},.text-style-panel,.image-style-panel,.line-style-panel,.background-style-panel`)) { hideHover(); return; }
    const { anchored, visual } = targetFor(target);
    if (!anchored || anchored === slide || anchored.closest('.slide') !== slide || !visual) { hideHover(); return; }
    const rect = visual.getBoundingClientRect();
    if (!rect.width || !rect.height) { hideHover(); return; }
    hover.hidden = false;
    Object.assign(hover.style,{left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`});
  }, true);
  document.addEventListener('pointerout', event => { if (!event.relatedTarget) hideHover(); }, true);
  document.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault(); event.stopImmediatePropagation(); updateMarquee(event);
  }, true);
  document.addEventListener('pointerup', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const picked = drag; cancelDrag();
    const scale = scaleOf(picked.slide), page = pageOf(picked.slide), pageIndex = [...document.querySelectorAll('.page')].indexOf(page);
    const rect = picked.slide.getBoundingClientRect();
    const endX = clamp((event.clientX-rect.left)/scale,picked.slide.offsetWidth), endY = clamp((event.clientY-rect.top)/scale,picked.slide.offsetHeight);
    const x = Math.min(picked.startX, endX), y = Math.min(picked.startY, endY);
    const width = Math.abs(endX-picked.startX), height = Math.abs(endY-picked.startY);
    let region = null, targetIds = [], snippet = '', kind = 'region';
    if (width > 8 && height > 8) {
      region = { x, y, width, height };
      const box = { left:x, top:y, right:x+width, bottom:y+height };
      targetIds = [...new Set([...picked.slide.querySelectorAll('[data-editor-id]')].filter(node => {
        const r = visualNode(node).getBoundingClientRect(), nr = { left:(r.left-rect.left)/scale, top:(r.top-rect.top)/scale, right:(r.right-rect.left)/scale, bottom:(r.bottom-rect.top)/scale };
        return nr.right > box.left && nr.left < box.right && nr.bottom > box.top && nr.top < box.bottom;
      }).map(node => node.dataset.editorId))];
      const selectedNodes = targetIds.map(id => picked.slide.querySelector(`[data-editor-id="${CSS.escape(id)}"]`)).filter(Boolean);
      snippet = selectedNodes.filter(node => !selectedNodes.some(other => other !== node && other.contains(node))).map(node => (node.innerText ?? node.textContent).trim()).filter(Boolean).join(' ').replace(/\s+/g,' ').slice(0,240);
    } else if (picked.anchored) {
      kind = 'element';
      targetIds = [picked.anchored.dataset.editorId];
      snippet = (picked.anchored.textContent || picked.anchored.getAttribute('alt') || '').trim().replace(/\s+/g,' ').slice(0,240);
      const r = picked.visual.getBoundingClientRect(), left=clamp((r.left-rect.left)/scale,picked.slide.offsetWidth), top=clamp((r.top-rect.top)/scale,picked.slide.offsetHeight), right=clamp((r.right-rect.left)/scale,picked.slide.offsetWidth), bottom=clamp((r.bottom-rect.top)/scale,picked.slide.offsetHeight);
      if(right<=left || bottom<=top) return;
      region = { x:left, y:top, width:right-left, height:bottom-top };
    }
    if (!region) return;
    const sourceRevision = document.querySelector('meta[name="nai-source-revision"]')?.content || '';
    emit({ kind, pageId:page.dataset.editorId, pageIndex, targetIds, rect:region, snippet, anchor:{x:event.clientX,y:event.clientY}, sourceRevision, materialSnapshot:editSnapshot() });
    setMode(false);
  }, true);
  document.addEventListener('pointercancel', cancelDrag, true);
  document.addEventListener('lostpointercapture', cancelDrag, true);
  window.addEventListener('blur', cancelDrag);
  window.addEventListener('scroll', hideHover, {passive:true,capture:true});
  window.addEventListener('hashchange', hideHover);
  document.querySelector('#slide-select')?.addEventListener('change', hideHover);
  ['#previous','#next','#overview'].forEach(selector => document.querySelector(selector)?.addEventListener('click', hideHover));
  function renderPins(notes) {
    document.querySelectorAll('.nai-comment-pin,.nai-comment-region').forEach(node => node.remove());
    preview.hidden=true;
    renderedNotes = notes;
    numberedNotes(notes).forEach(([id,note,number]) => {
      if (!note || note.resolved || !note.pageId || !note.rect) return;
      const page = slides.map(pageOf).find(item => item.dataset.editorId === note.pageId);
      const slide = page?.querySelector('.slide');
      if (!slide) return;
      let x=note.rect.x, y=note.rect.y;
      const target = note.targetIds?.map(id => slide.querySelector(`[data-editor-id="${CSS.escape(id)}"]`)).find(Boolean);
      if (note.kind === 'element' && target) {
        const visual=visualNode(target), tr=visual.getBoundingClientRect();
        if (tr.width > 0 && tr.height > 0) { const sr=slide.getBoundingClientRect(), scale=scaleOf(slide); x=(tr.left-sr.left)/scale; y=(tr.top-sr.top)/scale; }
      }
      const pin = document.createElement('button');
      pin.type = 'button'; pin.className = 'nai-comment-pin'; pin.dataset.commentUi = ''; pin.dataset.lineStyleUi = '';
      pin.textContent = String(number); pin.setAttribute('aria-label', `코멘트 #${number} 미리보기: ${note.body}`);
      pin.style.left = `${x}px`; pin.style.top = `${y}px`;
      const show = () => {
        clearTimeout(previewTimer);
        try { const compose=window.parent.document.querySelector('#comment-compose'); if(compose&&!compose.hidden)return; } catch {}
        const heading=document.createElement('strong'), text=document.createElement('div');
        heading.textContent=`코멘트 #${number}`; heading.style.display='block'; heading.style.marginBottom='6px'; text.textContent=note.body;
        preview.replaceChildren(heading,text); preview.hidden=false;
        const r=pin.getBoundingClientRect(),w=document.documentElement.clientWidth,h=document.documentElement.clientHeight,gap=6,pad=12;
        preview.style.maxHeight=`${Math.max(1,Math.min(240,h-pad*2))}px`;
        let size=preview.getBoundingClientRect(),top,left=r.left;
        const below=h-pad-r.bottom-gap,above=r.top-pad-gap,right=w-pad-r.right-gap,leftSpace=r.left-pad-gap;
        if(size.height<=below) top=r.bottom+gap;
        else if(size.height<=above) top=r.top-gap-size.height;
        else if(right>=size.width||leftSpace>=size.width) {
          left=right>=size.width?r.right+gap:r.left-gap-size.width;
          top=Math.max(pad,Math.min(h-size.height-pad,r.top));
        } else {
          preview.style.maxHeight=`${Math.max(1,Math.min(240,h-pad*2,Math.max(below,above)))}px`;
          size=preview.getBoundingClientRect();
          top=below>=above?r.bottom+gap:r.top-gap-size.height;
        }
        preview.style.left=`${Math.max(pad,Math.min(w-size.width-pad,left))}px`;
        preview.style.top=`${Math.max(pad,Math.min(h-size.height-pad,top))}px`;
      };
      pin.addEventListener('mouseenter',show); pin.addEventListener('focus',show);
      pin.addEventListener('mouseleave',()=>{previewTimer=setTimeout(()=>{if(!preview.matches(':hover'))preview.hidden=true;},80);}); pin.addEventListener('blur',()=>{if(!preview.matches(':hover'))preview.hidden=true;});
      pin.addEventListener('click', event => { event.preventDefault(); event.stopImmediatePropagation(); clearTimeout(previewTimer); preview.hidden=true; window.parent.postMessage({type:'nai-comment-open',id},location.origin); });
      slide.append(pin);
    });
  }
  window.addEventListener('nai-comments-render', event => renderPins(event.detail || {}));
  window.addEventListener('nai-layout-change', () => { hideHover(); renderPins(renderedNotes); });
  window.addEventListener('nai-page-change', () => { hideHover(); renderPins(renderedNotes); });
  window.addEventListener('resize', () => { hideHover(); renderPins(renderedNotes); });
})();

(() => {
  const positions = new Map();
  const panels = new Map();
  const clamp = (value, size, viewport) => Math.max(8, Math.min(value, Math.max(8, viewport - size - 8)));
  const visibleRect = element => element && getComputedStyle(element).display !== 'none' && !element.hidden ? element.getBoundingClientRect() : null;
  function availableArea() {
    const navBottom = visibleRect(document.querySelector('.canvas-page-navigation'))?.bottom || 0;
    const optionsBottom = visibleRect(document.querySelector('.selection-options'))?.bottom || 0;
    const toolbarTop = visibleRect(document.querySelector('.editor-toolbar'))?.top;
    return { top:Math.max(8,navBottom,optionsBottom)+8, bottom:toolbarTop == null ? innerHeight-8 : Math.min(innerHeight-8,toolbarTop-8) };
  }
  function textPanelArea() {
    const vertical=availableArea(), sidebarRight=visibleRect(document.querySelector('.page-sidebar'))?.right || 0;
    return { left:Math.max(8,sidebarRight)+8, right:innerWidth-8, top:vertical.top, bottom:vertical.bottom };
  }
  function clampToArea(value,size,min,max) {
    return max-min<size?null:Math.max(min,Math.min(value,max-size));
  }
  function overlaps(a,b) { return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top; }
  function textPanelPosition(anchor,size,area) {
    const width=size.width,height=size.height;
    if(width>area.right-area.left||height>area.bottom-area.top)return null;
    const a={left:anchor.left,top:anchor.top,right:anchor.right??anchor.left+(anchor.width||0),bottom:anchor.bottom??anchor.top+(anchor.height||0)};
    const centeredLeft=a.left+Math.max(0,((a.right-a.left)-width)/2);
    const candidates=[
      {side:'below',left:centeredLeft,top:a.bottom+10},
      {side:'above',left:centeredLeft,top:a.top-height-10},
      {side:'right',left:a.right+10,top:a.top},
      {side:'left',left:a.left-width-10,top:a.top}
    ];
    for(const candidate of candidates){
      const left=clampToArea(candidate.left,width,area.left,area.right),top=clampToArea(candidate.top,height,area.top,area.bottom);
      if(left===null||top===null)continue;
      const rect={left,top,right:left+width,bottom:top+height};
      if(overlaps(rect,a))continue;
      return {left,top,side:candidate.side};
    }
    const left=clampToArea(centeredLeft,width,area.left,area.right),top=clampToArea(a.bottom+10,height,area.top,area.bottom);
    return left===null||top===null?null:{left,top,side:'below'};
  }
  function boundedText(panel,left,top) {
    const area=textPanelArea(),width=panel.offsetWidth,height=panel.offsetHeight;
    const x=clampToArea(left,width,area.left,area.right),y=clampToArea(top,height,area.top,area.bottom);
    return {left:x===null?area.left:x,top:y===null?area.top:y};
  }
  function setTextPosition(panel,left,top) {
    const point=boundedText(panel,left,top);
    panel.style.left=`${point.left}px`; panel.style.top=`${point.top}px`;
    return point;
  }
  function bounded(panel,left,top) {
    const area=availableArea(), width=panel.offsetWidth, height=panel.offsetHeight;
    const fits=area.bottom-area.top>=height;
    return { left:clamp(left,width,innerWidth), top:fits ? Math.max(area.top,Math.min(top,area.bottom-height)) : clamp(top,height,innerHeight) };
  }
  function setPosition(panel,left,top) {
    const point=bounded(panel,left,top);
    panel.style.left=`${point.left}px`; panel.style.top=`${point.top}px`;
    return point;
  }
  function place(panel, anchor) {
    const state = panels.get(panel);
    if (!state || !panel.isConnected) return;
    panel.hidden = false;
    if(state.key==='text'&&anchor?.getBoundingClientRect)state.anchor=anchor;
    if (positions.has(state.key)) {
      const saved = positions.get(state.key);
      const point=state.key==='text'?setTextPosition(panel,saved.left,saved.top):setPosition(panel,saved.left,saved.top);
      saved.left=point.left; saved.top=point.top;
      return;
    }
    const rect = anchor?.getBoundingClientRect?.() || anchor;
    if (!rect) return;
    if(state.key==='text'){
      const point=textPanelPosition(rect,{width:panel.offsetWidth,height:panel.offsetHeight},textPanelArea());
      if(point){panel.style.left=`${point.left}px`;panel.style.top=`${point.top}px`;}
      return;
    }
    const width = panel.offsetWidth, height = panel.offsetHeight;
    const left = clamp(rect.left + Math.max(0, ((rect.width || 0) - width) / 2), width, innerWidth);
    const area=availableArea();
    let top=(rect.bottom ?? rect.top)+10;
    if (top+height>area.bottom) top=rect.top-height-10;
    top=Math.max(area.top,top);
    setPosition(panel,left,top);
  }
  function register(panel, key) {
    if (!panel || panels.has(panel)) return;
    const grip = panel.querySelector('[data-panel-grip]');
    panels.set(panel, { key, grip, anchor:null });
    if (!document.body.classList.contains('editor-view') || !grip) return;
    let drag = null;
    let suppressClick = false;
    document.addEventListener('pointerdown', event => {
      suppressClick = false;
      if (!grip.contains(event.target) || event.button !== 0 || event.target.closest('button,input,select,textarea,[contenteditable]')) return;
      const imageCropPanelDrag=panel.matches('.image-style-panel')&&window.naiImageEditor?.isCropping&&!window.naiImageEditor?.isBusy;
      const externalBusy=window.naiWorkspaceExporting||window.naiCommentBusy||window.parent?.naiWorkspaceExporting||window.parent?.naiCommentBusy||window.parent?.document?.querySelector('#save')?.disabled||document.querySelector('dialog[open]')||document.documentElement.classList.contains('nai-comment-cursor');
      if ((window.naiEditHistory?.isBusy&&!imageCropPanelDrag)||externalBusy) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const rect = panel.getBoundingClientRect();
      drag = { id:event.pointerId, x:event.clientX, y:event.clientY, left:rect.left, top:rect.top, moved:false };
      try { document.documentElement.setPointerCapture?.(event.pointerId); } catch {}
      window.naiEditHistory?.setBusy('floating-panel-drag', true);
    }, true);
    const finish = event => {
      if (!drag || (event?.pointerId != null && drag.id !== event.pointerId)) return;
      if (drag.moved) { positions.set(key, { left:panel.offsetLeft, top:panel.offsetTop }); suppressClick = true; }
      const pointerId = drag.id;
      drag = null;
      window.naiEditHistory?.setBusy('floating-panel-drag', false);
      try { if (document.documentElement.hasPointerCapture?.(pointerId)) document.documentElement.releasePointerCapture(pointerId); } catch {}
    };
    document.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      const point=key==='text'?boundedText(panel,drag.left+event.clientX-drag.x,drag.top+event.clientY-drag.y):bounded(panel,drag.left+event.clientX-drag.x,drag.top+event.clientY-drag.y);
      const {left,top}=point;
      if (Math.abs(event.clientX-drag.x)+Math.abs(event.clientY-drag.y)>2) drag.moved = true;
      panel.style.left = `${left}px`; panel.style.top = `${top}px`;
      if (drag.moved) positions.set(key, { left, top });
      event.preventDefault(); event.stopImmediatePropagation();
    }, true);
    for (const name of ['pointerup','pointercancel','lostpointercapture']) document.addEventListener(name, finish, true);
    document.addEventListener('click', event => {
      if (!suppressClick) return;
      suppressClick = false; event.preventDefault(); event.stopImmediatePropagation();
    }, true);
    window.addEventListener('blur', finish);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') finish(); }, true);
  }
  let repositionFrame=0;
  function reposition() {
    for (const [panel, state] of panels) {
      if (panel.hidden) continue;
      const position = positions.get(state.key);
      const point=position
        ? state.key==='text'?setTextPosition(panel,position.left,position.top):setPosition(panel,position.left,position.top)
        : state.key==='text'&&state.anchor?.isConnected?textPanelPosition(state.anchor.getBoundingClientRect(),{width:panel.offsetWidth,height:panel.offsetHeight},textPanelArea())
        : setPosition(panel,panel.offsetLeft,panel.offsetTop);
      if(point){panel.style.left=`${point.left}px`;panel.style.top=`${point.top}px`;}
      if (position) { position.left=point.left; position.top=point.top; }
    }
  }
  function scheduleReposition() {
    if(repositionFrame)return;
    repositionFrame=requestAnimationFrame(()=>{repositionFrame=requestAnimationFrame(()=>{repositionFrame=0;reposition();});});
  }
  window.naiFloatingPanels = { register, place, clamp, textPanelPosition, hasPosition(panel) { const state=panels.get(panel); return !!state&&positions.has(state.key); } };
  window.addEventListener('resize', scheduleReposition);
  window.addEventListener('nai-layout-change', event=>{if(event.detail?.viewportOnly)scheduleReposition();});
})();

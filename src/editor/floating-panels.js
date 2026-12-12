(() => {
  const positions = new Map();
  const panels = new Map();
  const clamp = (value, size, viewport) => Math.max(8, Math.min(value, Math.max(8, viewport - size - 8)));
  const visibleRect = element => {
    if(!element||element.hidden)return null;
    const style=getComputedStyle(element);
    return style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)!==0?element.getBoundingClientRect():null;
  };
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
  function overlapArea(a,b) { return Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)); }
  function rectGap(a,b) { const dx=Math.max(0,b.left-a.right,a.left-b.right),dy=Math.max(0,b.top-a.bottom,a.top-b.bottom); return Math.hypot(dx,dy); }
  function linePanelPosition(anchor,size,area,obstacles=[],preferNonAbove=false) {
    const width=size.width,height=size.height;
    if(width>area.right-area.left||height>area.bottom-area.top)return null;
    const a={left:anchor.left,top:anchor.top,right:anchor.right??anchor.left+(anchor.width||0),bottom:anchor.bottom??anchor.top+(anchor.height||0)};
    const candidates=[
      {side:'below',left:(a.left+a.right-width)/2,top:a.bottom+10},
      {side:'above',left:(a.left+a.right-width)/2,top:a.top-height-10},
      {side:'right',left:a.right+10,top:a.top+(a.bottom-a.top-height)/2},
      {side:'left',left:a.left-width-10,top:a.top+(a.bottom-a.top-height)/2},
      {side:'right',left:area.right-width,top:a.top},
      {side:'right',left:area.right-width,top:a.bottom-height},
      {side:'left',left:area.left,top:a.top},
      {side:'left',left:area.left,top:a.bottom-height},
      {side:'below',left:a.left,top:area.bottom-height},
      {side:'above',left:a.left,top:area.top},
      {side:'below',left:a.left,top:a.bottom+10},
      {side:'below',left:a.right-width,top:a.bottom+10},
      {side:'above',left:a.left,top:a.top-height-10},
      {side:'above',left:a.right-width,top:a.top-height-10},
    ];
    const blocked=[{left:a.left-8,top:a.top-8,right:a.right+8,bottom:a.bottom+8,hard:true},...obstacles.filter(obstacle=>obstacle.hard!==false)];
    const artwork=obstacles.filter(obstacle=>obstacle.hard===false);
    const placed=candidates.flatMap((candidate,index)=>{
      const left=clampToArea(candidate.left,width,area.left,area.right),top=clampToArea(candidate.top,height,area.top,area.bottom);
      if(left===null||top===null)return[];
      const rect={left,top,right:left+width,bottom:top+height};
      const lineOverlap=overlapArea(rect,blocked[0]);
      const overlap=blocked.slice(1).reduce((sum,obstacle)=>sum+overlapArea(rect,obstacle),0);
      const candidateGap=rectGap(a,rect);
      const artworkOverlap=artwork.reduce((sum,obstacle)=>{
        if(!overlapArea(rect,obstacle))return sum;
        return sum+(candidateGap>60?2:18);
      },0);
      const dx=(rect.left+rect.right-a.left-a.right)/2,dy=(rect.top+rect.bottom-a.top-a.bottom)/2;
      const abovePenalty=preferNonAbove&&candidate.side==='above'?80:0;
      return[{...candidate,left,top,score:abovePenalty+lineOverlap*1e9+overlap*1e9+artworkOverlap+Math.hypot(dx,dy)+index*.01}];
    });
    return placed.sort((a,b)=>a.score-b.score)[0]||null;
  }
  function lineObstacles(excludePanel=null) {
    const slide=document.querySelector('.page.active .slide');
    if(!slide)return[];
    const slideRect=slide.getBoundingClientRect();
    const artwork=[...slide.querySelectorAll('[data-nai-shape],[data-added-element-id],.ag-flow-icon,img,[data-text-style-id],.layout-style-active,.image-style-active,.text-style-active,.line-style-selected,[data-selected="true"]'),...slide.querySelectorAll('.line-style-overlay .line-style-hit')].filter(node=>{
      if(!node.matches('svg[data-added-element-id]')||!node.querySelector('line'))return true;
      const rect=node.getBoundingClientRect();
      return rect.width<slideRect.width*.8||rect.height<slideRect.height*.8;
    });
    const controls=[...document.querySelectorAll('.editor-toolbar,.editor-navigation,.page-sidebar,.canvas-page-navigation,.selection-options,.layout-style-bar,.text-style-panel,.line-style-panel,.image-style-panel')].filter(node=>node!==excludePanel);
    const selected=node=>node.matches('.layout-style-active,.image-style-active,.text-style-active,.line-style-selected,[data-selected="true"]');
    return [...artwork.map(node=>({node,hard:selected(node)})),...controls.map(node=>({node,hard:true}))].flatMap(({node,hard})=>{
      const rect=visibleRect(node);if(!rect)return[];
      // SVG lines and hairline artwork can report a zero-height/width box. Give
      // those visible strokes a small hit area so overlap scoring can see them.
      const width=Math.max(8,rect.width||0),height=Math.max(8,rect.height||0);
      const cx=(rect.left+rect.right)/2,cy=(rect.top+rect.bottom)/2;
      return [{left:cx-width/2,top:cy-height/2,right:cx+width/2,bottom:cy+height/2,hard}];
    });
  }
  function radiusGridExpanded(panel) {
    const grid=panel.querySelector?.('[data-shape-radius-grid],[data-radius-grid]');
    return !!grid&&!grid.hidden;
  }
  function radiusToggleVisible(panel,state) {
    const selector=state.key==='layout'?'[data-shape-radius-toggle]':'[data-radius-corners]';
    return !!visibleRect(panel.querySelector?.(selector));
  }
  function automaticPosition(panel,state,anchor) {
    const radiusToggle=['layout','image-radius'].includes(state.key)&&radiusToggleVisible(panel,state);
    const area=textPanelArea(),height=panel.offsetHeight;
    const radiusReserve=radiusToggle&&!radiusGridExpanded(panel)&&height+70<=area.bottom-area.top?70:0;
    const size={width:panel.offsetWidth,height:height+radiusReserve};
    if(['text','layout','image-radius','line'].includes(state.key))return linePanelPosition(anchor,size,area,lineObstacles(panel),radiusToggle);
    return textPanelPosition(anchor,size,area);
  }
  function keepRadiusInputPosition(panel,state) {
    const active=document.activeElement;
    return ['layout','image-radius'].includes(state.key)&&radiusGridExpanded(panel)&&panel.contains?.(active)&&/^(INPUT|TEXTAREA|SELECT)$/.test(active?.tagName||'');
  }
  function textPanelPosition(anchor,size,area) { return linePanelPosition(anchor,size,area); }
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
    if(anchor?.getBoundingClientRect||anchor?.left!==undefined)state.anchor=anchor;
    if (positions.has(state.key)) {
      const saved = positions.get(state.key);
      const point=state.key==='text'?setTextPosition(panel,saved.left,saved.top):setPosition(panel,saved.left,saved.top);
      saved.left=point.left; saved.top=point.top;
      return;
    }
    const rect = anchor?.getBoundingClientRect?.() || anchor;
    if (!rect) return;
    if(state.key==='text'||state.key==='layout'||state.key==='image-radius'||state.key==='line'){
      const point=automaticPosition(panel,state,rect);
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
    panels.set(panel, { key, grip, anchor:null, radiusExpanded:radiusGridExpanded(panel) });
    if((key==='layout'||key==='image-radius')&&panelResizeObserver)panelResizeObserver.observe(panel);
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
      const autoAnchor=state.anchor?.getBoundingClientRect?state.anchor.isConnected&&state.anchor.getBoundingClientRect():state.anchor;
      const point=position
        ? state.key==='text'?setTextPosition(panel,position.left,position.top):setPosition(panel,position.left,position.top)
        : autoAnchor&&(state.key==='text'||state.key==='layout'||state.key==='image-radius'||state.key==='line')
          ? keepRadiusInputPosition(panel,state)?setPosition(panel,panel.offsetLeft,panel.offsetTop):automaticPosition(panel,state,autoAnchor)
          : setPosition(panel,panel.offsetLeft,panel.offsetTop);
      if(point){panel.style.left=`${point.left}px`;panel.style.top=`${point.top}px`;}
      if (position) { position.left=point.left; position.top=point.top; }
    }
  }
  const panelResizeObserver=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{
    let changed=false;
    for(const {target} of entries){const state=panels.get(target);if(!state||!['layout','image-radius'].includes(state.key))continue;const expanded=radiusGridExpanded(target);if(expanded!==state.radiusExpanded){state.radiusExpanded=expanded;changed=true;}}
    if(changed)scheduleReposition();
  }):null;
  function scheduleReposition() {
    if(repositionFrame)return;
    repositionFrame=requestAnimationFrame(()=>{repositionFrame=requestAnimationFrame(()=>{repositionFrame=0;reposition();});});
  }
  window.naiFloatingPanels = { register, place, clamp, textPanelPosition, linePanelPosition, hasPosition(panel) { const state=panels.get(panel); return !!state&&positions.has(state.key); } };
  window.addEventListener('resize', scheduleReposition);
  window.addEventListener('nai-layout-change', event=>{if(event.detail?.viewportOnly)scheduleReposition();});
})();
/* Shared property controls: HEX, recent colors, and radius scrubbing. */
(() => {
  if(typeof window==='undefined'||typeof document==='undefined'||typeof document.addEventListener!=='function'||typeof document.querySelectorAll!=='function'||typeof document.createElement!=='function'||typeof window.addEventListener!=='function'||typeof setTimeout!=='function')return;
  const recentKey='nai-recent-colors-v1', colors=new Set(['.line-style-panel input[type="color"]','.shape-style-panel input[type="color"]','.text-style-panel:not(.background-style-panel) input[type="color"]','.background-style-panel input[type="color"]']);
  const colorSelector=[...colors].join(','), panelSelector='.line-style-panel,.shape-style-panel,.text-style-panel:not(.background-style-panel),.background-style-panel,.image-style-panel';
  document.addEventListener('dblclick', event => {
    const input = event.target;
    if (!input.matches?.('input') || !input.closest(panelSelector + ',.shared-color-popup')) return;
    if (['text','number','search','url','tel'].includes(input.type) && !input.readOnly) {
      event.preventDefault();
      input.focus({preventScroll:true});
      input.select();
    }
  }, true);

  const initializedColors=new WeakSet(), popups=new WeakMap(), initializedScrubs=new WeakSet();
  let recent=[];
  try { const value=JSON.parse(localStorage.getItem(recentKey)); if(Array.isArray(value))recent=value.filter(color=>/^#[\da-f]{6}$/i.test(color)).slice(0,6); } catch {}
  const emit=(node,type)=>node.dispatchEvent(new Event(type,{bubbles:true}));
  const valid=value=>/^#[\da-f]{6}$/i.test(value||'');
  function remember(value){if(!valid(value))return;recent=[value.toLowerCase(),...recent.filter(color=>color.toLowerCase()!==value.toLowerCase())].slice(0,6);try{localStorage.setItem(recentKey,JSON.stringify(recent));}catch{};document.querySelectorAll('[data-shared-recent-colors]').forEach(renderRecent);}
  function pairedHex(input){const panel=input.closest(panelSelector);if(!panel)return null;if(input.matches('[data-background-color]'))return panel.querySelector('[data-background-hex]');if(input.matches('[data-workspace-color]'))return panel.querySelector('[data-workspace-hex]');return null;}
  function installPicker(popup,apply) {
    popup.classList.add('paint-picker');
    popup.insertAdjacentHTML('afterbegin',`
      <div class="paint-plane" aria-hidden="true"><i></i></div>
      <div class="paint-tools">
        <button type="button" data-sample title="스포이드" aria-label="스포이드"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="m14 6 3-3a3 3 0 0 1 4 4l-3 3m-7-6 9 9M13 6 4 15l-1 6 6-1 9-9"/></svg></button>
        <input type="range" min="0" max="359" value="0" aria-label="색조" data-hue>
      </div>
      <div class="paint-alpha" hidden><span>불투명도</span><input type="range" aria-label="불투명도" data-alpha min="0" max="100"><output></output></div>
    `);
    const plane=popup.querySelector('.paint-plane'),hue=popup.querySelector('[data-hue]');
    const alpha=popup.querySelector('[data-alpha]'),drop=popup.querySelector('[data-sample]');
    let saturation=0,brightness=0,painting=false,opacity=null;
    function draw(){
      plane.style.backgroundColor='hsl('+hue.value+' 100% 50%)';
      plane.firstChild.style.left=saturation*100+'%';
      plane.firstChild.style.top=(1-brightness)*100+'%';
    }
    popup.syncColor=value=>{
      if(painting)return;
      const [r,g,b]=value.slice(1).match(/../g).map(v=>parseInt(v,16)/255);
      brightness=Math.max(r,g,b);
      const diff=brightness-Math.min(r,g,b);
      saturation=brightness?diff/brightness:0;
      if(diff)hue.value=(360+60*(brightness===r?(g-b)/diff:brightness===g?2+(b-r)/diff:4+(r-g)/diff))%360;
      draw();
    };
    popup.syncPicker=input=>{
      popup.syncColor(input.value);
      opacity=input.closest('.shape-style-paint-row')?.querySelector('input[type=range]');
      alpha.parentNode.hidden=!opacity;
      if(opacity){
        alpha.value=Math.round(Number(opacity.value)*100);
        alpha.nextElementSibling.value=alpha.value+'%';
      }
    };
    function paintColor(commit){
      const color=[5,3,1].map(n=>{
        const k=(n+Number(hue.value)/60)%6;
        const v=brightness*(1-saturation*Math.max(0,Math.min(k,4-k,1)));
        return Math.round(v*255).toString(16).padStart(2,'0');
      }).join('');
      painting=true;
      try{draw();apply('#'+color,commit);}finally{painting=false;}
    }
    function pick(event,commit){
      const rect=plane.getBoundingClientRect();
      saturation=Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width));
      brightness=1-Math.min(1,Math.max(0,(event.clientY-rect.top)/rect.height));
      paintColor(commit);
    }
    plane.addEventListener('pointerdown',e=>{e.preventDefault();plane.setPointerCapture(e.pointerId);pick(e,false);});
    plane.addEventListener('pointermove',e=>{if(plane.hasPointerCapture(e.pointerId))pick(e,false);});
    plane.addEventListener('pointerup',e=>{if(plane.hasPointerCapture(e.pointerId))pick(e,true);});
    hue.addEventListener('input',()=>paintColor(false));
    hue.addEventListener('change',()=>paintColor(true));
    alpha.addEventListener('input',()=>{
      if(!opacity)return;
      opacity.value=Number(alpha.value)/100;
      alpha.nextElementSibling.value=alpha.value+'%';
      emit(opacity,'input');
    });
    alpha.addEventListener('change',()=>{if(opacity)emit(opacity,'change');});
    let picker;
    try { picker=window.top.EyeDropper; } catch { /* Cross-origin embeds use the system picker. */ }
    drop.hidden=!picker;
    drop.addEventListener('click',async()=>{
      const target=popup._target;
      try{
        popup._sampling=true;
        const {sRGBHex}=await new picker().open();
        if(target===popup._target)apply(sRGBHex,true);
      }catch(error){
        if(error.name!=='AbortError')popup.querySelector('[data-shared-native]').click();
      }finally{popup._sampling=false;}
    });
  }
  function popupFor(panel,input){
    let popup=popups.get(panel);if(popup)return popup;
    popup=document.createElement('section');popup.className='shared-color-popup';popup.hidden=true;popup.setAttribute('aria-label','색상 HEX와 최근 색상');
    const inlineHex=pairedHex(input);popup._inlineHex=inlineHex;
    popup.innerHTML=inlineHex?'<div data-shared-recent-colors role="group" aria-label="최근 색상"></div>':'<label>HEX<input type="text" data-shared-hex maxlength="7" spellcheck="false" inputmode="text" aria-label="색상 HEX"></label><button type="button" data-shared-native>색상 선택</button><div data-shared-recent-colors role="group" aria-label="최근 색상"></div>';
    panel.append(popup);popups.set(panel,popup);
    const hex=popup.querySelector('[data-shared-hex]');
    function beginTarget(input){if(popup._startedTarget===input)return;input.dispatchEvent(new Event('focus'));popup._startedTarget=input;}
    function apply(value,commit){const input=popup._target;if(!input||!valid(value))return;beginTarget(input);input.value=value.toLowerCase();emit(input,'input');if(commit){emit(input,'change');popup._startedTarget=null;const focusHex=hex||popup._inlineHex;if(focusHex){focusHex.value=value.toLowerCase();focusHex.focus({preventScroll:true});}remember(value);}}
    if(hex)installPicker(popup,apply);
    if(hex){hex.addEventListener('input',()=>{hex.setCustomValidity(valid(hex.value)?'':'6자리 HEX를 입력하세요. 예: #336699');if(valid(hex.value)){beginTarget(popup._target);popup._target.value=hex.value.toLowerCase();emit(popup._target,'input');}});hex.addEventListener('change',()=>{if(valid(hex.value))apply(hex.value,true);else if(hex.value)hex.reportValidity();});hex.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();hex.dispatchEvent(new Event('change',{bubbles:true}));}});}
    popup.querySelector('[data-shared-native]')?.addEventListener('click',()=>{const input=popup._target;if(!input)return;try{if(typeof input.showPicker==='function'){input.showPicker();return;}}catch{}input._sharedPickerBypass=true;input.click();input._sharedPickerBypass=false;});
    popup.addEventListener('click',event=>{const swatch=event.target.closest('[data-recent-color]');if(swatch)apply(swatch.dataset.recentColor,true);});
    popup.addEventListener('focusout',()=>setTimeout(()=>{if(!popup.hidden&&!popup._sampling&&!popup.contains(document.activeElement))closePopup(panel,false);},0));
    renderRecent(popup.querySelector('[data-shared-recent-colors]'));
    return popup;
  }
  function renderRecent(root){if(!root)return;root.replaceChildren();for(let index=0;index<6;index++){const value=recent[index],swatch=document.createElement('button');swatch.type='button';if(value){swatch.dataset.recentColor=value;swatch.title=`${value} 최근 색상 ${index+1}`;swatch.setAttribute('aria-label',`${value} 최근 색상`);swatch.style.backgroundColor=value;}else{swatch.disabled=true;swatch.className='shared-color-empty';swatch.setAttribute('aria-hidden','true');}root.append(swatch);}}
  function closePopup(panel,restoreFocus){const popup=popups.get(panel);if(!popup||popup.hidden)return;const opener=popup._opener,input=popup._target;if(popup._startedTarget&&input)emit(input,'change');popup.hidden=true;popup._target=null;popup._opener=null;popup._startedTarget=null;if(restoreFocus)opener?.focus({preventScroll:true});}
  function placePopup(panel,popup,opener){const anchor=opener.getBoundingClientRect(),bounds=panel.getBoundingClientRect(),width=Math.min(228,window.innerWidth-16),height=popup.offsetHeight;let left=Math.max(8,Math.min(anchor.left,bounds.right-width));let top=anchor.bottom+6;if(top+height>window.innerHeight-8)top=Math.max(8,anchor.top-height-6);popup.style.left=`${left}px`;popup.style.top=`${top}px`;popup.style.width=`${width}px`;}
  function openPopup(panel,popup,input,opener){if(!popup.hidden&&popup._target===input){closePopup(panel,false);return;}document.querySelectorAll('.shared-color-popup:not([hidden])').forEach(open=>{const owner=open.closest(panelSelector);if(owner)closePopup(owner,false);});popup._target=input;popup._opener=opener;popup._inlineHex=pairedHex(input);popup._startedTarget=null;popup.hidden=false;const hex=popup.querySelector('[data-shared-hex]');if(hex){hex.value=input.value;hex.setCustomValidity('');}popup.syncPicker?.(input);placePopup(panel,popup,opener);hex?.focus({preventScroll:true});renderRecent(popup.querySelector('[data-shared-recent-colors]'));}
  function attachColor(input){if(initializedColors.has(input))return;const panel=input.closest(panelSelector);if(!panel)return;initializedColors.add(input);const inlineHex=pairedHex(input),popup=popupFor(panel,input);let swatch=null;
    if(!inlineHex)input.addEventListener('click',event=>{if(input._sharedPickerBypass){input._sharedPickerBypass=false;return;}event.preventDefault();openPopup(panel,popup,input,input);});
    input.addEventListener('input',()=>{const visible=popups.get(panel);const hex=visible?.querySelector('[data-shared-hex]');if(visible&&!visible.hidden&&visible._target===input&&hex){hex.value=input.value;visible.syncColor?.(input.value);}});input.addEventListener('change',()=>remember(input.value));
    if(inlineHex)inlineHex.addEventListener('focus',()=>openPopup(panel,popup,input,inlineHex));
  }
  document.addEventListener('pointerdown',event=>{document.querySelectorAll('.shared-color-popup:not([hidden])').forEach(popup=>{const panel=popup.closest(panelSelector);if(panel&&!popup.contains(event.target)&&event.target!==popup._opener)closePopup(panel,false);});},true);
  document.addEventListener('keydown',event=>{
    const open=[...document.querySelectorAll('.shared-color-popup:not([hidden])')];if(!open.length)return;
    if(event.key==='Escape'){const popup=open.at(-1),panel=popup.closest(panelSelector);if(panel){event.preventDefault();event.stopPropagation();closePopup(panel,true);}return;}
    if(event.key==='Tab')setTimeout(()=>open.forEach(popup=>{const panel=popup.closest(panelSelector);if(panel&&!popup.contains(document.activeElement))closePopup(panel,false);}),0);
  },true);
  for(const [name,selector] of [['nai-layout-selection-change','.shape-style-panel'],['nai-line-selected','.line-style-panel'],['nai-text-selection-change','.text-style-panel:not(.background-style-panel)']])window.addEventListener(name,()=>document.querySelectorAll(`${selector} .shared-color-popup:not([hidden])`).forEach(popup=>{const panel=popup.closest(panelSelector);if(panel)closePopup(panel,false);}));
  function radiusInputFor(svg,panel){const label=svg.closest('label');if(label){const field=label.querySelector('input[type="number"]');if(field)return field;}const button=svg.closest('[data-shape-radius-toggle],[data-radius-corners]');if(button)return panel.querySelector('[data-shape-radius-shared],[data-radius-shared]');return null;}
  function attachScrub(svg,panel){if(initializedScrubs.has(svg))return;const input=radiusInputFor(svg,panel);if(!input)return;initializedScrubs.add(svg);svg.classList.add('shared-radius-scrub-icon');let drag=null,ignoreClick=false;
    svg.addEventListener('pointerdown',event=>{if(event.button!==0)return;const amount=input.valueAsNumber;drag={id:event.pointerId,x:event.clientX,start:Number.isFinite(amount)?amount:Number(input.min)||0,moved:false};try{svg.setPointerCapture(event.pointerId);}catch{}});
    svg.addEventListener('pointermove',event=>{if(!drag||drag.id!==event.pointerId)return;const delta=event.clientX-drag.x;if(!drag.moved&&Math.abs(delta)<3)return;if(!drag.moved){drag.moved=true;input.focus({preventScroll:true});}event.preventDefault();const min=Number(input.min)||0,max=Number(input.max)||3000,step=Number(input.step)||1,next=Math.min(max,Math.max(min,drag.start+Math.round(delta/4/step)*step));input.value=String(Math.round(next*100)/100);emit(input,'input');});
    const end=(event,cancel=false)=>{if(!drag||drag.id!==event.pointerId)return;const moved=drag.moved;drag=null;if(!moved)return;event.preventDefault();ignoreClick=true;setTimeout(()=>ignoreClick=false,0);if(cancel){input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));}else{emit(input,'change');input.blur();}};
    svg.addEventListener('pointerup',event=>end(event,false));svg.addEventListener('pointercancel',event=>end(event,true));svg.addEventListener('click',event=>{if(ignoreClick){event.preventDefault();event.stopImmediatePropagation();}},true);
  }
  function scan(root=document){const nodes=root.matches?.(colorSelector)?[root]:[];root.querySelectorAll?.(colorSelector).forEach(node=>nodes.push(node));nodes.forEach(attachColor);const icons=[...(root.matches?.('.layout-radius-corners svg,.image-radius-corners svg,[data-shape-radius-toggle] svg,[data-radius-corners] svg')?[root]:[]),...(root.querySelectorAll?.('.layout-radius-corners svg,.image-radius-corners svg,[data-shape-radius-toggle] svg,[data-radius-corners] svg')||[])];icons.forEach(svg=>attachScrub(svg,svg.closest(panelSelector)));}
  const start=()=>scan();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else setTimeout(start,0);
  window.addEventListener('resize',()=>document.querySelectorAll('.shared-color-popup:not([hidden])').forEach(popup=>{const panel=popup.closest(panelSelector);if(panel)placePopup(panel,popup,popup._opener);}));
  window.addEventListener('scroll',()=>document.querySelectorAll('.shared-color-popup:not([hidden])').forEach(popup=>{const panel=popup.closest(panelSelector);if(panel)placePopup(panel,popup,popup._opener);}),{passive:true});
})();

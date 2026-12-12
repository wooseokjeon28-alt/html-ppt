(() => {
  const key = 'nai-layout-styles-2027-v1';
  const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  document.documentElement.setAttribute('data-layout-editor', '');
  const sourceRoot=document.body.classList.contains('editor-view')?(document.querySelector('.document-canvas')||document):document;
  const slides = [...sourceRoot.querySelectorAll('.slide')];
  const entries = [];
  const byNode = new Map();
  const lineWrappers = new Map();
  let saved = {};
  let selected = [];
  let drag = null;
  let groupPick = false;
  let snapEnabled = true;
  const { nearestSnap, snapAxisEnabled, gapSnap, resolveAxisSnap, snapRectGeometry } = window.naiLayoutSnap;
  const { clean, paint, iconScale } = window.naiLayoutStyleState;
  let suppressClick = false;
  let spacePressed = false;
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (value && typeof value === 'object' && !Array.isArray(value)) saved = value;
  } catch { /* Keep the editor usable when storage is unavailable. */ }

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
  function isAddedCssBox(node, slide = node.parentElement) {
    if (window.naiLineEditor?.isStandaloneEditorCssBox?.(node, slide)) return true;
    if (!node.matches('div[data-added-element-id]') || node.children.length || node.textContent.trim()) return false;
    const style = getComputedStyle(node);
    const visible = color => color !== 'transparent' && !/^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/i.test(color);
    if (visible(style.backgroundColor)) return true;
    return ['Top', 'Right', 'Bottom', 'Left'].some(side =>
      style[`border${side}Style`] !== 'none' && parseFloat(style[`border${side}Width`]) > 0 && visible(style[`border${side}Color`])
    );
  }
  const radiusNames = { TL:'borderTopLeftRadius', TR:'borderTopRightRadius', BR:'borderBottomRightRadius', BL:'borderBottomLeftRadius' };
  function register(node, slide, candidate = true, icon = false) {
    if (byNode.has(node)) {
      const existing = byNode.get(node);
      if (node.isConnected) paint(existing, styleOf(existing));
      return existing;
    }
    const scope = slide.dataset.styleScope || `slide-${slides.indexOf(slide) + 1}`;
    const computed = getComputedStyle(node);
    const computedTranslate = getComputedStyle(node).translate;
    const child = node.firstElementChild;
    const vectorRectangle = node.matches('svg[data-nai-shape="rectangle"]') && ['rect','path'].includes(child?.tagName.toLowerCase());
    const vectorShape = node.matches('svg[data-nai-shape],svg[role="img"],svg[data-editor-id]');
    const shape = node.matches('.ag-flow-icon,[data-nai-shape]') || isAddedCssBox(node, slide);
    const polygon = node.matches('svg[data-nai-shape="triangle"],svg[data-nai-shape="star"]') && child?.tagName.toLowerCase()==='path'
      ? {kind:node.dataset.naiShape, path:child, original:child.getAttribute('d')} : null;
    const radiusShape = !!polygon || vectorRectangle || shape && !vectorShape && !node.matches('.ag-flow-icon');
    const originalRadiusStyles = Object.fromEntries(Object.values(radiusNames).map(name => [name, node.style[name]]));
    const authoredRadiusSource = Object.values(radiusNames).map(name => computed[name] || '0px');
    const rectBox = vectorRectangle ? (() => { try { const box = child.getBBox(); return { x:box.x,y:box.y,width:box.width,height:box.height }; } catch { return null; } })() : null;
    const inline = computed.display === 'inline' && !icon && !node.matches('img');
    const xSide = computed.left !== 'auto' ? 'left' : computed.right !== 'auto' ? 'right' : 'left';
    const ySide = computed.top !== 'auto' ? 'top' : computed.bottom !== 'auto' ? 'bottom' : 'top';
    const shapePaintNodes=vectorShape?[...node.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line')].map(paintNode=>({node:paintNode,original:{fill:paintNode.style.fill,stroke:paintNode.style.stroke,fillOpacity:paintNode.style.fillOpacity,strokeOpacity:paintNode.style.strokeOpacity,strokeWidth:paintNode.style.strokeWidth,strokeDasharray:paintNode.style.strokeDasharray,strokeLinecap:paintNode.style.strokeLinecap}})):[];
    const entry = {
      node, slide, candidate, icon, shape, vectorShape, vectorRectangle, polygon, radiusShape, originalShapeChild:vectorRectangle?child:null, rectBox, svgRectanglePath:vectorRectangle&&child.tagName.toLowerCase()==='path', svgRectangleMetadata:vectorRectangle&&child.tagName.toLowerCase()==='path', id:node.dataset.editorId||`${scope}|${pathOf(node,slide)}`,
      originalTranslate: node.style.translate,
      baseTranslate: computedTranslate === 'none' ? '' : computedTranslate,
      originalScale: node.style.scale,
      originalComputedScale: computed.scale,
      originalVisibility: node.style.visibility,
      originalBackgroundColor: node.style.backgroundColor, originalBorderColor: node.style.borderColor,
      originalBorderWidth: node.style.borderWidth, originalBorderStyle: node.style.borderStyle, originalBoxSizing: node.style.boxSizing,
      originalFillOpacity: node.style.fillOpacity, originalStrokeOpacity: node.style.strokeOpacity,
      originalStrokeWidthStyle: node.style.strokeWidth, originalStrokeDasharray: node.style.strokeDasharray, originalStrokeLinecap: node.style.strokeLinecap,
      shapePaintNodes,
      originalShapeFill:node.getAttribute('fill')||'#ffffff',originalShapeBorder:node.getAttribute('stroke')||'#222222',originalWidth:node.style.width,originalHeight:node.style.height,
      originalBorderRadius:node.style.borderRadius, originalRadiusStyles,
      originalPreserveAspectRatio:node.getAttribute('preserveAspectRatio'),
      defaultShapeFill: computed.backgroundColor, defaultShapeBorder: computed.borderTopColor,
      inline, originalPosition: node.style.position, originalPositionPriority:node.style.getPropertyPriority('position'), originalZIndex:node.style.getPropertyValue('z-index'), originalZIndexPriority:node.style.getPropertyPriority('z-index'), position: computed.position,
      originalLeft: node.style.left, originalRight: node.style.right, originalTop: node.style.top, originalBottom: node.style.bottom,
      xSide, ySide,
      baseX: computed[xSide] === 'auto' ? '0px' : computed[xSide],
      baseY: computed[ySide] === 'auto' ? '0px' : computed[ySide],
      radiusSource() {
        if (!vectorRectangle || this.originalShapeChild?.tagName.toLowerCase() === 'path') return authoredRadiusSource;
        const rect = this.originalShapeChild, view = (node.getAttribute('viewBox') || '0 0 100 100').trim().split(/[ ,]+/).map(Number);
        const cssWidth = parseFloat(getComputedStyle(node).width) || rect.getBoundingClientRect().width, cssHeight = parseFloat(getComputedStyle(node).height) || rect.getBoundingClientRect().height;
        const vbWidth = view[2] || 100, vbHeight = view[3] || 100;
        const rxAttr = rect.getAttribute('rx'), ryAttr = rect.getAttribute('ry');
        const rxValue = rxAttr === null ? ryAttr || '0' : rxAttr, ryValue = ryAttr === null ? rxAttr || '0' : ryAttr;
        const length = (value, span, css, vb) => { const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(%)?$/.exec(value || '0'); return match ? Number(match[1]) * (match[2] ? span / 100 : 1) * css / vb : 0; };
        const rx = length(rxValue, this.rectBox?.width || 0, cssWidth, vbWidth), ry = length(ryValue, this.rectBox?.height || 0, cssHeight, vbHeight);
        return Array(4).fill(rx && ry ? `${rx}px ${ry}px` : '0px');
      },
      rectGeometry:() => rectBox || { x:0,y:0,width:100,height:100 },
      baseIconSize: (icon || node.matches('.ag-flow-icon')) && !node.matches('[data-nai-shape]') ? Math.max(node.offsetWidth || parseFloat(computed.width) || 28, node.offsetHeight || parseFloat(computed.height) || 28) : 0
    };
    node.dataset.layoutStyleId = entry.id;
    entries.push(entry);
    byNode.set(node, entry);
    paint(entry, styleOf(entry));
    return entry;
  }
  slides.forEach(slide => {
    slide.querySelectorAll('[data-text-style-id],svg.icon,img[data-image-style-id],.ag-flow-icon,svg[data-nai-shape],svg[role="img"],svg[data-editor-id],div[data-editor-id],[data-added-element-id]').forEach(node => {
      if (node.closest('.icon-definitions,button,.model-controls') || node.isContentEditable) return;
      if (node.matches('[data-text-style-id],svg.icon,img[data-image-style-id],.ag-flow-icon,svg[data-nai-shape],svg[role="img"],svg[data-editor-id]') || isAddedCssBox(node, slide)) register(node, slide, true, node.matches('svg.icon'));
    });
    slide.querySelectorAll('article,figure,[role="group"],[data-layout-group],div,section:not(.slide)').forEach(node => {
      if (node.children.length > 1) register(node, slide, false, false);
    });
  });

  function isLine(entry) { return !!entry?.lineEntry; }
  function lineOnlySvgContainers(slide,candidates=lineCandidates(slide)) {
    const registered=new Set(candidates.filter(isLine).map(entry=>entry.lineEntry.source.closest('svg')).filter(Boolean));
    const containers=new Set();
    for(const source of registered){
      const paintNodes=[...source.querySelectorAll('line,rect,circle,ellipse,path,polygon,polyline,text,use,image,foreignObject')].filter(node=>!node.closest('defs,title,desc,metadata'));
      if(paintNodes.length&&paintNodes.every(node=>node.tagName.toLowerCase()==='line'))containers.add(source);
    }
    return containers;
  }
  function lineWrapper(lineEntry) {
    let wrapper=lineWrappers.get(lineEntry.id);
    if(!wrapper){wrapper={id:`line:${lineEntry.id}`,node:lineEntry.source,slide:lineEntry.slide,candidate:true,lineEntry};lineWrappers.set(lineEntry.id,wrapper);}
    else if(wrapper.lineEntry!==lineEntry){wrapper.node=lineEntry.source;wrapper.slide=lineEntry.slide;wrapper.lineEntry=lineEntry;}
    return wrapper;
  }
  function lineCandidates(slide) { return (window.naiLineEditor?.entriesForLayout?.(slide)||[]).map(lineWrapper); }
  function orderNode(entry) { return isLine(entry)?window.naiLineEditor?.orderNodeForLayout?.(entry.lineEntry):entry.node.matches?.('img[data-image-style-id]')?window.naiImageEditor?.orderNodeForLayout?.(entry.node):entry.node; }
  function orderPaintNode(entry) { return isLine(entry)?window.naiLineEditor?.paintNodeForLayout?.(entry.lineEntry)||orderNode(entry)||entry.lineEntry.source:entry.node.matches?.('img[data-image-style-id]')?window.naiImageEditor?.paintNodeForLayout?.(entry.node)||entry.node:entry.node; }
  function layoutCandidates(slide) {
    const lines=lineCandidates(slide), owners=new Set(lines.map(entry=>window.naiLineEditor?.orderNodeForLayout?.(entry.lineEntry)).filter(Boolean));
    return [...entries.filter(entry=>entry.slide===slide&&!owners.has(entry.node)),...lines];
  }
  function stackOrderForNode(node) { const id=node?.dataset?.editorId;return uuidPattern.test(id||'')?clean(saved[id])?.stackOrder:undefined; }
  function setStackOrder(node, value) {
    const id=node?.dataset?.editorId;if(!uuidPattern.test(id||''))throw new Error('요소 순서를 저장할 식별자가 없습니다.');
    if(value!==undefined&&(!Number.isInteger(value)||value<0||value>10000))throw new Error('유효하지 않은 요소 순서입니다.');
    const current=clean(saved[id])||{};if(value===undefined)delete current.stackOrder;else current.stackOrder=value;
    if(Object.keys(current).length)saved[id]=current;else delete saved[id];
  }
  function styleOf(entry) {
    const base=isLine(entry)?window.naiLineEditor?.styleForLayout?.(entry.lineEntry):clean(saved[entry.id]);
    const rank=stackOrderForNode(orderNode(entry));return base&&rank===undefined?base:{...(base||{}),...(rank===undefined?{}:{stackOrder:rank})};
  }
  function moveSelectedInOrder(items,selected,action) {
    const result=[...items],isSelected=item=>selected.has(item);
    if(action==='front')return [...result.filter(item=>!isSelected(item)),...result.filter(isSelected)];
    if(action==='back')return [...result.filter(isSelected),...result.filter(item=>!isSelected(item))];
    if(action==='forward'){
      for(let i=0;i<result.length;){if(!isSelected(result[i])){i++;continue;}let end=i+1;while(end<result.length&&isSelected(result[end]))end++;if(end<result.length){const peer=result.splice(end,1)[0];result.splice(i,0,peer);i=end+1;}else i=end;}
      return result;
    }
    if(action==='backward'){
      for(let end=result.length-1;end>=0;){if(!isSelected(result[end])){end--;continue;}let start=end-1;while(start>=0&&isSelected(result[start]))start--;if(start>=0){const peer=result.splice(start,1)[0];result.splice(end,0,peer);end=start-1;}else end=start;}
      return result;
    }
    throw new Error('알 수 없는 레이어 순서 명령입니다.');
  }
  function alignmentDeltas(items, action) {
    if (!Array.isArray(items) || items.length < (action.startsWith('distribute-') ? 3 : 2)) throw new Error('정렬할 항목을 더 선택해 주세요.');
    const alignX = action === 'left' || action === 'center' || action === 'right' || action === 'distribute-horizontal';
    const start = alignX ? 'left' : 'top', end = alignX ? 'right' : 'bottom';
    for (const item of items) {
      const bounds = item.bounds;
      if (!bounds || ![bounds.left,bounds.right,bounds.top,bounds.bottom].every(Number.isFinite) || bounds.right <= bounds.left || bounds.bottom <= bounds.top) throw new Error('선택 항목의 보이는 크기를 확인할 수 없습니다.');
    }
    if (action.startsWith('distribute-')) {
      const sorted = [...items].sort((a,b) => a.bounds[start] - b.bounds[start] || a.index - b.index);
      const first = sorted[0], last = sorted.at(-1), extent = last.bounds[end] - first.bounds[start];
      const total = sorted.reduce((sum,item) => sum + item.bounds[end] - item.bounds[start], 0);
      const gap = (extent - total) / (sorted.length - 1);
      let cursor = first.bounds[end] + gap;
      const result = new Map(items.map(item => [item.entry,{dx:0,dy:0}]));
      for (const item of sorted.slice(1,-1)) {
        const delta = cursor - item.bounds[start];
        result.set(item.entry, alignX ? {dx:delta,dy:0} : {dx:0,dy:delta});
        cursor += item.bounds[end] - item.bounds[start] + gap;
      }
      return result;
    }
    if (!['left','center','right','top','middle','bottom'].includes(action)) throw new Error('알 수 없는 정렬 명령입니다.');
    const minimum = Math.min(...items.map(item => item.bounds[start])), maximum = Math.max(...items.map(item => item.bounds[end]));
    const center = (minimum + maximum) / 2, result = new Map();
    for (const item of items) {
      const bounds = item.bounds;
      const delta = action === 'left' || action === 'top' ? minimum - bounds[start]
        : action === 'right' || action === 'bottom' ? maximum - bounds[end]
          : center - (bounds[start] + bounds[end]) / 2;
      result.set(item.entry, alignX ? {dx:delta,dy:0} : {dx:0,dy:delta});
    }
    return result;
  }
  function orderSelectionEntries() {
    if(selected.length)return [...selected];
    const result=[],text=window.naiTextStyleEditor?.selectedNode,image=window.naiImageEditor?.selectedNode,line=window.naiLineEditor?.selected?.();
    if(text&&byNode.has(text))result.push(byNode.get(text));
    if(image&&byNode.has(image))result.push(byNode.get(image));
    if(line)result.push(lineWrapper(line));
    return [...new Set(result)];
  }
  function orderBlocked() {
    let parentSaving=false;try{parentSaving=!!window.parent.document.querySelector('#save')?.disabled;}catch{}
    return !!(window.naiEditHistory?.isBusy||window.naiWorkspaceExporting||window.parent?.naiWorkspaceExporting||window.naiCommentBusy||window.parent?.naiCommentBusy||document.querySelector('dialog[open]')||parentSaving||window.naiImageEditor?.isCropping||window.naiImageEditor?.isBusy||window.naiLineEditor?.isBusy);
  }
  function orderPlans(action) {
    const chosen=orderSelectionEntries();if(!chosen.length)return{selected:false,changes:[]};
    if(!['backward','forward','back','front'].includes(action))throw new Error('알 수 없는 레이어 순서 명령입니다.');
    if(orderBlocked())throw new Error('현재 작업이 끝난 뒤 레이어 순서를 바꿔 주세요.');
    const helpers=window.naiElementTools?.orderHelpers;if(!helpers?.comparePaintNodes||!helpers?.stackingContextParent)throw new Error('레이어 순서 기능을 초기화할 수 없습니다.');
    const owners=new Map();
    for(const entry of chosen){const owner=orderNode(entry);if(!owner||!uuidPattern.test(owner.dataset?.editorId||''))throw new Error('선택 항목은 독립적으로 순서를 바꿀 수 없습니다.');owners.set(owner,entry);}
    const slideSet=new Set([...owners.keys()].map(node=>node.closest('.slide')));if(slideSet.has(null))throw new Error('선택 항목의 페이지를 찾을 수 없습니다.');
    const unsupported=[];
    for(const slide of slideSet){
      const values=layoutCandidates(slide).filter(entry=>entry.candidate&&entry.slide===slide&&(isLine(entry)?window.naiLineEditor?.visibleForLayout?.(entry.lineEntry):entry.node.isConnected&&entry.node.getClientRects().length&&getComputedStyle(visualNode(entry)).display!=='none'&&getComputedStyle(visualNode(entry)).visibility!=='hidden'&&Number(getComputedStyle(visualNode(entry)).opacity)!==0));
      for(const entry of values){const owner=orderNode(entry);if(owner&&!owners.has(owner))owners.set(owner,entry);else if(!owner)unsupported.push(entry);}
    }
    for(const owner of owners.keys())if(!owner.isConnected||owner.closest('.slide')==null)throw new Error('선택 항목의 순서를 확인할 수 없습니다.');
    const groups=new Map();
    for(const [owner,entry] of owners){const paintNode=orderPaintNode(entry),slide=paintNode.closest('.slide')||owner.closest('.slide'),context=helpers.stackingContextParent(paintNode,slide),key=context;let group=groups.get(key);if(!group)groups.set(key,group={slide,context,peers:[],selected:new Set()});group.peers.push(owner);if(chosen.some(value=>orderNode(value)===owner))group.selected.add(owner);}
    const plans=[];
    for(const group of groups.values()){
      if(group.peers.some(owner=>!uuidPattern.test(owner.dataset?.editorId||''))||unsupported.some(entry=>{const paint=orderPaintNode(entry);return helpers.stackingContextParent(paint,group.slide)===group.context;}))throw new Error('이 쌓임 맥락에 독립적으로 순서를 바꿀 수 없는 항목이 있습니다.');
      if(group.peers.some(owner=>{const value=saved[owner.dataset.editorId]?.stackOrder;return value!==undefined&&(!Number.isInteger(value)||value<0||value>10000);}))throw new Error('저장된 레이어 순서 값이 올바르지 않습니다.');
      if(group.peers.length>10001)throw new Error('이 쌓임 맥락의 요소가 너무 많아 순서를 안전하게 저장할 수 없습니다.');
      group.peers.sort((a,b)=>helpers.comparePaintNodes(orderPaintNode(owners.get(a)),orderPaintNode(owners.get(b))));
      const next=moveSelectedInOrder(group.peers,group.selected,action);
      if(group.selected.size!==[...group.selected].filter(node=>group.peers.includes(node)).length)throw new Error('선택 항목의 쌓임 맥락을 확인할 수 없습니다.');
      if(next.some((node,index)=>node!==group.peers[index]))next.forEach((owner,index)=>plans.push({entry:owners.get(owner),owner,rank:index}));
    }
    const unique=new Map();for(const plan of plans)unique.set(plan.owner,plan);
    return{selected:true,changes:[...unique.values()]};
  }
  function orderAvailability() {
    const chosen=orderSelectionEntries();if(!chosen.length)return{selected:false,actions:{}};
    const actions={};let reason='';
    for(const action of ['backward','forward','back','front'])try{const plan=orderPlans(action);actions[action]={disabled:!plan.changes.length};}catch(error){reason=reason||error.message;actions[action]={disabled:true,reason:error.message};}
    return{selected:true,disabled:orderBlocked(),reason:reason||undefined,actions};
  }
  function orderSelection(action) {
    if(orderBlocked())throw new Error('현재 작업이 끝난 뒤 레이어 순서를 바꿔 주세요.');
    const plan=orderPlans(action);if(!plan.changes.length)return false;
    const changes=plan.changes.map(({entry,rank})=>({entry,before:snapshotEntry(entry),after:{...(snapshotEntry(entry)||{}),stackOrder:rank}}));
    window.naiTextStyleEditor?.finishHistory?.();window.naiImageEditor?.finishHistory?.();window.naiLineEditor?.finishHistory?.();
    window.naiEditHistory?.breakCoalescing?.();
    try{
      changes.forEach(({entry,after})=>assignEntryStyle(entry,after));
      persistEntries(changes);fireLayoutChange();recordUndo(changes);refresh();
      return true;
    }catch(error){
      changes.forEach(({entry,before})=>assignEntryStyle(entry,before));persistEntries(changes);fireLayoutChange();refresh();throw error;
    }
  }
  function alignmentBlocked() {
    return orderBlocked() || !!(drag || window.naiImageEditor?.isBusy || window.naiLineEditor?.isBusy || window.naiImageEditor?.isCropping);
  }
  function alignmentPlan(action) {
    if (!['left','center','right','top','middle','bottom','distribute-horizontal','distribute-vertical'].includes(action)) throw new Error('알 수 없는 정렬 명령입니다.');
    const chosen=[...selected];
    if(chosen.length<(action.startsWith('distribute-')?3:2))return{selected:chosen.length,changes:[],disabled:false};
    if(alignmentBlocked())return{selected:chosen.length,changes:[],disabled:true,reason:'현재 작업이 끝난 뒤 정렬해 주세요.'};
    const slide=chosen[0].slide;
    if(chosen.some(entry=>entry.slide!==slide))return{selected:chosen.length,changes:[],disabled:true,reason:'같은 페이지의 항목만 정렬할 수 있습니다.'};
    const slideRect=slide.getBoundingClientRect(),scale=slideRect.width/(slide.offsetWidth||slideRect.width);
    if(!Number.isFinite(scale)||scale<=0)throw new Error('페이지 배율을 확인할 수 없습니다.');
    const items=chosen.map((entry,index)=>{
      const node=visualNode(entry),css=getComputedStyle(node),rect=visualRect(entry);
      if(!entry.node.isConnected||!rect||css.display==='none'||css.visibility==='hidden'||Number(css.opacity)===0||!rect.width||!rect.height||![rect.left,rect.right,rect.top,rect.bottom].every(Number.isFinite))throw new Error('선택 항목의 보이는 크기를 확인할 수 없습니다.');
      return{entry,index,style:styleOf(entry),before:snapshotEntry(entry),bounds:{left:(rect.left-slideRect.left)/scale,right:(rect.right-slideRect.left)/scale,top:(rect.top-slideRect.top)/scale,bottom:(rect.bottom-slideRect.top)/scale}};
    });
    const deltas=alignmentDeltas(items,action),changes=[];
    for(const item of items){
      const delta=deltas.get(item.entry)||{dx:0,dy:0};
      if(![delta.dx,delta.dy].every(Number.isFinite))throw new Error('정렬 위치가 올바르지 않습니다.');
      if(Math.abs(delta.dx)<.01&&Math.abs(delta.dy)<.01)continue;
      if(item.entry.node.matches('img[data-image-style-id]')){
        const imageEditor=window.naiImageEditor;
        if(!imageEditor?.planMoveForLayout||!imageEditor?.restoreForLayout||!imageEditor?.persistForLayoutBatch)throw new Error('이미지 정렬 기능을 초기화할 수 없습니다.');
        const imagePlan=imageEditor.planMoveForLayout(item.entry.node,delta.dx,delta.dy);
        changes.push({...item,delta,imageBefore:imagePlan.before,imageAfter:imagePlan.after});
        continue;
      }
      for(const axis of ['x','y']){const amount=axis==='x'?delta.dx:delta.dy;if(!amount)continue;const range=movementRange([{entry:item.entry,style:item.style}],axis);if(amount<range.min-.001||amount>range.max+.001)throw new Error('정렬 위치가 허용 범위를 벗어납니다.');}
      changes.push({...item,delta});
    }
    return{selected:chosen.length,changes,disabled:false};
  }
  function alignmentAvailability(){
    const actions={};
    for(const action of ['left','center','right','top','middle','bottom','distribute-horizontal','distribute-vertical'])try{const plan=alignmentPlan(action);actions[action]={disabled:plan.disabled||!plan.changes.length,reason:plan.reason};}catch(error){actions[action]={disabled:true,reason:error.message};}
    return{selected:selected.length,actions,disabled:alignmentBlocked()};
  }
  function alignSelection(action){
    const plan=alignmentPlan(action);if(plan.disabled)throw new Error(plan.reason||'현재 정렬할 수 없습니다.');if(!plan.changes.length)return false;
    window.naiTextStyleEditor?.finishHistory?.();window.naiImageEditor?.finishHistory?.();window.naiLineEditor?.finishHistory?.();window.naiEditHistory?.breakCoalescing?.();
    const changes=plan.changes.map(({entry,before,imageBefore,imageAfter})=>({entry,before,imageBefore,imageAfter}));
    const imageNodes=changes.filter(({entry})=>entry.node.matches('img[data-image-style-id]')).map(({entry})=>entry.node);
    const restore=property=>{
      for(const change of changes){
        if(change.entry.node.matches('img[data-image-style-id]'))window.naiImageEditor?.restoreForLayout?.(change.entry.node,property==='before'?change.imageBefore:change.imageAfter);
        else assignEntryStyle(change.entry,change[property]);
      }
      persistEntries(changes);window.naiImageEditor?.persistForLayoutBatch?.(imageNodes);fireLayoutChange();refresh();
    };
    try{
      for(const {entry,style,delta} of plan.changes){if(entry.node.matches('img[data-image-style-id]'))window.naiImageEditor.moveForLayout(entry.node,delta.dx,delta.dy);else if(isLine(entry))window.naiLineEditor?.moveForLayout?.(entry.lineEntry,delta.dx,delta.dy,style);else assignEntryStyle(entry,{...style,x:(style.x||0)+delta.dx,y:(style.y||0)+delta.dy});}
      persistEntries(changes);window.naiImageEditor?.persistForLayoutBatch?.(imageNodes);fireLayoutChange();
      changes.forEach(change=>{change.after=change.entry.node.matches('img[data-image-style-id]')?change.imageAfter:snapshotEntry(change.entry);});
      if(changes.some(change=>JSON.stringify(change.entry.node.matches('img[data-image-style-id]')?change.imageBefore:change.before||{})!==JSON.stringify(change.entry.node.matches('img[data-image-style-id]')?change.imageAfter:change.after||{})))window.naiEditHistory?.record({undo:()=>restore('before'),redo:()=>restore('after')});
      refresh();return true;
    }catch(error){restore('before');throw error;}
  }
  function movementRange(starts, axis) {
    const fields = axis === 'x' ? ['x','dx1','dx2'] : ['y','dy1','dy2'];
    const offsets = starts.flatMap(({ entry, style }) => isLine(entry) ? fields.slice(1).map(field => style?.[field] || 0) : [style?.[fields[0]] || 0]);
    return { min: Math.max(...offsets.map(value => -3000 - value)), max: Math.min(...offsets.map(value => 3000 - value)) };
  }
  function clippedMove(value, range) { return Math.max(range.min, Math.min(range.max, value)); }
  function paintEntry(entry) { if(isLine(entry))return window.naiLineEditor?.setStyleForLayout?.(entry.lineEntry,styleOf(entry));paint(entry,styleOf(entry)); }
  function colorHex(value) {
    const rgb = value.match(/[\d.]+/g)?.slice(0, 3) || [0, 0, 0];
    return '#' + rgb.map(part => Math.round(Number(part)).toString(16).padStart(2, '0')).join('');
  }
  function colorInput(value, fallback) {
    if(typeof value==='string'&&/^rgba?\(/i.test(value)&&!/^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/i.test(value))value=colorHex(value);
    const short = /^#([\da-f])([\da-f])([\da-f])$/i.exec(String(value || ''));
    const normalized = short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : value;
    return /^#[\da-f]{6}$/i.test(normalized || '') ? normalized : fallback;
  }
  function closest(target, selector) {
    const element = target instanceof Element ? target : target?.parentElement;
    return element?.closest(selector) || null;
  }
  function visualRect(entry) {
    if(isLine(entry))return window.naiLineEditor?.boundsForLayout?.(entry.lineEntry)||{left:0,top:0,right:0,bottom:0,width:0,height:0};
    if (entry.node.matches('img[data-image-style-id]')) {
      const visible=window.naiImageEditor?.boundsForLayout?.(entry.node);
      if(visible)return visible;
      const frame = document.querySelector(`.image-style-frame[data-image-style-id="${CSS.escape(entry.node.dataset.imageStyleId)}"]`);
      if (frame) return frame.getBoundingClientRect();
    }
    return entry.node.getBoundingClientRect();
  }
  function visualNode(entry) {
    if(isLine(entry))return entry.lineEntry.render.visual;
    if (entry.node.matches('img[data-image-style-id]')) return document.querySelector(`.image-style-frame[data-image-style-id="${CSS.escape(entry.node.dataset.imageStyleId)}"]`) || entry.node;
    return entry.node;
  }
  function clearSnapGuides() {
    snapXGuide.hidden = snapYGuide.hidden = true;
    snapXGuide.style.zIndex = snapYGuide.style.zIndex = '';
  }
  function snapTargets(node, slide, extraTargets = []) {
    const slideRect = slide.getBoundingClientRect(), scale = slideRect.width / (slide.offsetWidth || slideRect.width);
    const peers = layoutCandidates(slide).filter(entry => entry.candidate && entry.slide === slide && entry.node !== node && !entry.node.contains(node) && !node.contains(entry.node)).map(entry => {
      const visual = visualNode(entry), bounds = visualRect(entry), css = getComputedStyle(visual);
      if (!bounds.width || !bounds.height || (isLine(entry)?!window.naiLineEditor?.visibleForLayout?.(entry.lineEntry):(css.display === 'none' || css.visibility === 'hidden' || Number(css.opacity) === 0))) return null;
      return { left:(bounds.left-slideRect.left)/scale, right:(bounds.right-slideRect.left)/scale, top:(bounds.top-slideRect.top)/scale, bottom:(bounds.bottom-slideRect.top)/scale };
    }).filter(Boolean);
    extraTargets.forEach(target => {
      const bounds = target?.getBoundingClientRect?.();
      if (bounds?.width && bounds?.height) peers.push({ left:(bounds.left-slideRect.left)/scale, right:(bounds.right-slideRect.left)/scale, top:(bounds.top-slideRect.top)/scale, bottom:(bounds.bottom-slideRect.top)/scale });
    });
    const xTargets = [0,slide.offsetWidth/2,slide.offsetWidth,...peers.flatMap(peer=>[peer.left,(peer.left+peer.right)/2,peer.right])];
    const yTargets = [0,slide.offsetHeight/2,slide.offsetHeight,...peers.flatMap(peer=>[peer.top,(peer.top+peer.bottom)/2,peer.bottom])];
    return { slideRect, scale, xTargets, yTargets };
  }
  function showSnapGuides(guideX, guideY, slideRect, scale) {
    const cropScene = document.querySelector('.image-crop-scene:not([hidden])');
    const portalScale = cropScene ? Number(cropScene.dataset.sceneScale) || 1 : 1;
    const originX = cropScene ? Number(cropScene.dataset.originX) || 0 : 0, originY = cropScene ? Number(cropScene.dataset.originY) || 0 : 0;
    const projectX = value => originX + (slideRect.left + value*scale)*portalScale;
    const projectY = value => originY + (slideRect.top + value*scale)*portalScale;
    const guideZ = cropScene ? '215' : '';
    snapXGuide.hidden = !guideX; snapYGuide.hidden = !guideY;
    snapXGuide.style.zIndex = snapYGuide.style.zIndex = guideZ;
    if (guideX) Object.assign(snapXGuide.style,{left:`${projectX(guideX.target)}px`,top:'0px',height:`${innerHeight}px`});
    if (guideY) Object.assign(snapYGuide.style,{left:'0px',top:`${projectY(guideY.target)}px`,width:`${innerWidth}px`});
  }
  function snapRect(node, rect, options = {}) {
    const slide = closest(node, '.slide');
    if (!slide || !rect?.width || !rect?.height) return null;
    if (Array.isArray(options)) options = { extraTargets:options };
    const { extraTargets = [], resizeX = null, resizeY = null, aspectRatio = null, lockX = false, lockY = false } = options;
    const {slideRect,scale,xTargets,yTargets}=snapTargets(node,slide,extraTargets);
    const xAnchors = resizeX === 'left' ? [rect.left] : resizeX === 'right' ? [rect.left+rect.width] : [rect.left, rect.left+rect.width/2, rect.left+rect.width];
    const yAnchors = resizeY === 'top' ? [rect.top] : resizeY === 'bottom' ? [rect.top+rect.height] : [rect.top, rect.top+rect.height/2, rect.top+rect.height];
    const cropScene=document.querySelector('.image-crop-scene:not([hidden])'),portalScale=cropScene?Number(cropScene.dataset.sceneScale)||1:1;
    const threshold = 6 / (scale * portalScale);
    const x = lockX || !snapEnabled ? null : nearestSnap(xAnchors,xTargets,threshold), y = lockY || !snapEnabled ? null : nearestSnap(yAnchors,yTargets,threshold);
    const { rect:snapped, guideX, guideY } = snapRectGeometry(rect,{xSnap:x,ySnap:y,resizeX,resizeY,aspectRatio,limits:{minLeft:options.minLeft??-Infinity,maxRight:options.maxRight??Infinity,minTop:options.minTop??-Infinity,maxBottom:options.maxBottom??Infinity,maxWidth:options.maxWidth??Infinity,maxHeight:options.maxHeight??Infinity}});
    showSnapGuides(guideX,guideY,slideRect,scale);
    return snapped;
  }
  function snapPoint(node, point, direction, options = {}) {
    const slide=closest(node,'.slide');
    if(!slide) return null;
    if(!snapEnabled){clearSnapGuides();return null;}
    const {slideRect,scale,xTargets,yTargets}=snapTargets(node,slide,options.extraTargets||[]);
    const cropScene=document.querySelector('.image-crop-scene:not([hidden])'),portalScale=cropScene?Number(cropScene.dataset.sceneScale)||1:1;
    const threshold=6/(scale*portalScale);
    if(!direction){
      const x=snapEnabled?nearestSnap([point.x],xTargets,threshold):null,y=snapEnabled?nearestSnap([point.y],yTargets,threshold):null;
      const guideX=x?{target:x.target}:null,guideY=y?{target:y.target}:null;
      showSnapGuides(guideX,guideY,slideRect,scale);
      if(!x&&!y)return null;
      return{dx:x?.delta||0,dy:y?.delta||0,axis:x&&y?'xy':x?'x':'y'};
    }
    const candidates=[];
    if(Math.abs(direction.x)>.0001){const match=nearestSnap([point.x],xTargets,threshold);if(match)candidates.push({delta:match.delta/direction.x,target:match.target,axis:'x',distance:Math.abs(match.delta/direction.x)*Math.hypot(direction.x,direction.y)});}
    if(Math.abs(direction.y)>.0001){const match=nearestSnap([point.y],yTargets,threshold);if(match)candidates.push({delta:match.delta/direction.y,target:match.target,axis:'y',distance:Math.abs(match.delta/direction.y)*Math.hypot(direction.x,direction.y)});}
    const match=candidates.filter(value=>value.distance<=threshold).sort((a,b)=>a.distance-b.distance)[0];
    const guideX=match?.axis==='x'?{target:match.target}:null,guideY=match?.axis==='y'?{target:match.target}:null;
    showSnapGuides(guideX,guideY,slideRect,scale);
    if(!match)return null;
    const min=options.minDelta??-Infinity,max=options.maxDelta??Infinity;
    if(match.distance>threshold*Math.hypot(direction.x,direction.y)||match.delta<min||match.delta>max){showSnapGuides(null,null,slideRect,scale);return null;}
    return {delta:match.delta,axis:match.axis,target:match.target};
  }
  function persist() {
    try { window.naiWorkspacePersist(key, JSON.stringify(saved)); }
    catch { label.textContent = '현재 탭에서만 유지'; }
  }
  function snapshotEntry(entry) { const value=styleOf(entry);return value&&Object.keys(value).length?{...value}:null; }
  function assignEntryStyle(entry,style) {
    const base=style?{...style}:null, rank=base?.stackOrder; if(base)delete base.stackOrder;
    const owner=orderNode(entry), ownerId=owner?.dataset?.editorId, hasOwner=uuidPattern.test(ownerId||''), previousRank=hasOwner?stackOrderForNode(owner):undefined;
    if(rank!==undefined&&!Number.isInteger(rank)||rank!==undefined&&(rank<0||rank>10000))throw new Error('유효하지 않은 요소 순서입니다.');
    if(rank!==undefined&&!hasOwner)throw new Error('요소 순서를 저장할 식별자가 없습니다.');
    if(isLine(entry))window.naiLineEditor?.setStyleForLayout?.(entry.lineEntry,base);
    else if(base)saved[entry.id]={...base};else delete saved[entry.id];
    if(rank!==undefined||previousRank!==undefined)setStackOrder(owner,rank);
    if(!isLine(entry))paint(entry,styleOf(entry));else window.naiLineEditor?.setStackOrderForLayout?.(entry.lineEntry,rank);
  }
  function persistEntries(changes) { persist();if(changes.some(({entry})=>isLine(entry)))window.naiLineEditor?.persistForLayout?.(); }
  function activeSlide() { return document.querySelector('.document-canvas .page.active > .slide') || slides.find(slide=>slide.closest('.document-canvas .page.active')) || slides[0] || null; }
  function fireLayoutChange() { window.dispatchEvent(new Event('nai-layout-change')); }

  const bar = document.createElement('div');
  bar.className = 'layout-style-bar layout-style-panel shape-style-panel';
  bar.setAttribute('aria-label', '배치 편집');
  bar.innerHTML = `<header data-panel-grip><strong data-panel-title>도형</strong><button type="button" data-shape-close aria-label="닫기">×</button></header><span hidden data-layout-label aria-live="polite"></span><button type="button" data-layout-group aria-pressed="false">그룹 선택</button><button type="button" data-layout-snap aria-pressed="true" title="가장자리와 중심에 맞춰 자동 정렬">스냅</button><section class="layout-alignment-controls" data-alignment-controls hidden role="group" aria-label="정렬"><button type="button" data-align-action="left" aria-label="왼쪽 맞춤" title="왼쪽 맞춤"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 3v18M8 6h11M8 12h8M8 18h11"/></svg></button><button type="button" data-align-action="center" aria-label="가로 가운데 맞춤" title="가로 가운데 맞춤"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v18M5 6h14M7 12h10M5 18h14"/></svg></button><button type="button" data-align-action="right" aria-label="오른쪽 맞춤" title="오른쪽 맞춤"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M19 3v18M5 6h11M8 12h8M5 18h11"/></svg></button><span aria-hidden="true"></span><button type="button" data-align-action="distribute-horizontal" aria-label="가로 간격 분배" title="가로 간격 분배"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 5v14M9 8v8M15 8v8M20 5v14M6 12h2m8 0h2"/></svg></button><button type="button" data-align-action="top" aria-label="위쪽 맞춤" title="위쪽 맞춤"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 5h18M6 8v11M12 8v8M18 8v11"/></svg></button><button type="button" data-align-action="middle" aria-label="세로 가운데 맞춤" title="세로 가운데 맞춤"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 12h18M6 5v14M12 7v10M18 5v14"/></svg></button><button type="button" data-align-action="bottom" aria-label="아래쪽 맞춤" title="아래쪽 맞춤"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 19h18M6 5v11M12 8v8M18 5v11"/></svg></button><span aria-hidden="true"></span><button type="button" data-align-action="distribute-vertical" aria-label="세로 간격 분배" title="세로 간격 분배"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 4h14M8 9h8M8 15h8M5 20h14M12 6v2m0 8v2"/></svg></button></section><section class="shape-style-controls" data-shape-controls hidden aria-label="도형 스타일"><div class="shape-style-row shape-style-paint-row"><label data-layout-fill hidden>채우기<input type="color"></label><button type="button" data-shape-fill-none aria-pressed="false">없음</button><span class="shape-style-opacity"><input type="range" min="0" max="1" step="0.01" data-shape-fill-opacity aria-label="채우기 불투명도"><output data-shape-fill-opacity-value></output></span></div><div class="shape-style-row shape-style-paint-row"><label data-layout-border hidden>테두리<input type="color"></label><button type="button" data-shape-stroke-none aria-pressed="false">없음</button><span class="shape-style-opacity"><input type="range" min="0" max="1" step="0.01" data-shape-stroke-opacity aria-label="테두리 불투명도"><output data-shape-stroke-opacity-value></output></span></div><div class="shape-style-row shape-style-stroke-row"><label>두께<input type="number" min="0" max="300" step="0.5" data-shape-stroke-width aria-label="선 두께 (px)" placeholder="—"><span aria-hidden="true">px</span></label><div class="shape-style-dashes" role="group" aria-label="선 모양"><span aria-hidden="true">선</span><button type="button" data-shape-stroke-style="solid" aria-pressed="true" title="실선" aria-label="실선"><svg viewBox="0 0 36 10" aria-hidden="true"><path d="M3 5H33"/></svg></button><button type="button" data-shape-stroke-style="dashed" aria-pressed="false" title="파선" aria-label="파선"><svg viewBox="0 0 36 10" aria-hidden="true"><path d="M3 5H33" stroke-dasharray="7 5"/></svg></button><button type="button" data-shape-stroke-style="dotted" aria-pressed="false" title="점선" aria-label="점선"><svg viewBox="0 0 36 10" aria-hidden="true"><path d="M3 5H33" stroke-linecap="round" stroke-dasharray="0.1 5.9"/></svg></button></div></div></section><section class="layout-radius" data-layout-radius hidden><div class="layout-radius-shared"><label>모서리 반경<input type="number" min="0" max="3000" step="1" data-shape-radius-shared aria-label="모든 모서리 반경 (px)" placeholder="—"></label><button type="button" data-shape-radius-toggle aria-label="개별 모서리 반경 편집" aria-pressed="false"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 7V5a3 3 0 0 1 3-3h2m2 0h2a3 3 0 0 1 3 3v2m0 2v2a3 3 0 0 1-3 3h-2m-2 0H5a3 3 0 0 1-3-3v-2"/></svg></button></div><div class="layout-radius-corners" data-shape-radius-grid hidden><label title="왼쪽 위 모서리"><svg aria-hidden="true" viewBox="0 0 16 16"><path class="corner-icon-frame" d="M13 3H7a4 4 0 0 0-4 4v6"/><path class="corner-icon-bend" d="M13 3H7a4 4 0 0 0-4 4"/></svg><input type="number" min="0" max="3000" step="1" data-shape-radius="TL" aria-label="왼쪽 위 반경 (px)"></label><label title="오른쪽 위 모서리"><svg aria-hidden="true" viewBox="0 0 16 16"><path class="corner-icon-frame" d="M3 3h6a4 4 0 0 1 4 4v6"/><path class="corner-icon-bend" d="M3 3h6a4 4 0 0 1 4 4"/></svg><input type="number" min="0" max="3000" step="1" data-shape-radius="TR" aria-label="오른쪽 위 반경 (px)"></label><label title="왼쪽 아래 모서리"><svg aria-hidden="true" viewBox="0 0 16 16"><path class="corner-icon-frame" d="M13 13H7a4 4 0 0 1-4-4V3"/><path class="corner-icon-bend" d="M13 13H7a4 4 0 0 1-4-4"/></svg><input type="number" min="0" max="3000" step="1" data-shape-radius="BL" aria-label="왼쪽 아래 반경 (px)"></label><label title="오른쪽 아래 모서리"><svg aria-hidden="true" viewBox="0 0 16 16"><path class="corner-icon-frame" d="M3 13h6a4 4 0 0 0 4-4V3"/><path class="corner-icon-bend" d="M3 13h6a4 4 0 0 0 4-4"/></svg><input type="number" min="0" max="3000" step="1" data-shape-radius="BR" aria-label="오른쪽 아래 반경 (px)"></label></div></section><button type="button" data-shape-reset aria-label="도형 스타일 초기화" title="초기화">↺ 초기화</button>`;
  const modernWorkspace = document.body.classList.contains('editor-view');
  bar.hidden = modernWorkspace;
  const selectionOptions = document.querySelector('#selection-options-content');
  if (selectionOptions) selectionOptions.append(bar);
  else document.body.append(bar);
  window.naiFloatingPanels?.register(bar,'layout');
  const label = bar.querySelector('[data-layout-label]');
  const groupButton = bar.querySelector('[data-layout-group]');
  const snapButton = bar.querySelector('[data-layout-snap]');
  const closeButton = bar.querySelector('[data-shape-close]');
  const fillField = bar.querySelector('[data-layout-fill] input');
  const borderField = bar.querySelector('[data-layout-border] input');
  const panelTitle = bar.querySelector('[data-panel-title]');
  const alignmentControls = bar.querySelector('[data-alignment-controls]');
  const alignmentButtons = [...alignmentControls.querySelectorAll('[data-align-action]')];
  let pendingShapeColor = null;
  const shapeControls = bar.querySelector('[data-shape-controls]');
  let pendingShapeStyle = null;
  const radiusPanel = bar.querySelector('[data-layout-radius]'), sharedRadius = bar.querySelector('[data-shape-radius-shared]'), radiusToggle = bar.querySelector('[data-shape-radius-toggle]');
  let pendingShapeRadius = null;
  const styleTag = document.createElement('style');
  styleTag.textContent = `
    @media screen {
      .layout-style-bar { position: static; display: flex; align-items: center; gap: 4px; max-width: 320px; padding: 0; background: transparent; color: #222; border: 0; box-shadow: none; font: 11px/1.25 Nanum, sans-serif; }
      .layout-style-bar[hidden], .layout-style-bar [hidden] { display: none !important; }
      .layout-style-bar button { border: 1px solid #ccc; border-radius: 5px; padding: 4px 6px; background: #f7f6f3; color: #222; white-space: nowrap; }
      .layout-style-bar button[aria-pressed="true"] { background: #fbe3de; border-color: #ef685a; }
      .layout-style-bar button:disabled { opacity: .45; cursor: default; }
      .layout-style-bar label { display: flex; align-items: center; gap: 4px; white-space: nowrap; }
      .layout-style-bar input[type="color"] { width: 28px; height: 26px; padding: 2px; border: 1px solid #ccc; border-radius: 4px; background: white; }
      html[data-layout-editor] [data-layout-style-id].layout-style-active { outline: 1px solid #ef685a; outline-offset: 1px; cursor: move; }
      html[data-layout-editor] .image-style-frame.layout-style-active { outline: 1px solid #ef685a; outline-offset: 1px; cursor: move; }
      html[data-layout-editor] [data-layout-style-id].layout-style-active.layout-style-frame-active:not(:focus-visible) { outline: 0!important; }
      html[data-layout-editor] [data-layout-style-id] { touch-action: none; }
      html[data-layout-editor] .slide { user-select: none; -webkit-user-select: none; }
      html[data-layout-editor] [contenteditable], html[data-layout-editor] [contenteditable] * { user-select: text !important; -webkit-user-select: text !important; }
      .layout-style-box, .layout-style-marquee { position: fixed; z-index: 188; pointer-events: none; }
      .layout-style-box { border: 1px solid #ef685a; }
      .layout-selection-union { position: fixed; inset: 0; z-index: 188; pointer-events: none; }
      .layout-selection-union[hidden] { display: none; }
      .layout-selection-union > div { position: fixed; box-sizing: border-box; outline: 1px solid #4fa4d2; outline-offset: 1px; border: 0; border-radius: 0; pointer-events: none; }
      .layout-style-box[hidden], .layout-style-marquee[hidden] { display: none; }
      .layout-style-marquee { border: 1px solid #e95546; background: #ef685a26; }
      .layout-style-edge { position: absolute; z-index: 0; pointer-events: auto; touch-action: none; }
      .layout-style-edge[data-layout-resize="n"], .layout-style-edge[data-layout-resize="s"] { left: 9px; right: 9px; height: 10px; }
      .layout-style-edge[data-layout-resize="n"] { top: -5px; cursor: ns-resize; }
      .layout-style-edge[data-layout-resize="s"] { bottom: -5px; cursor: ns-resize; }
      .layout-style-box[data-compact-text="true"] .layout-style-edge[data-layout-resize="n"] { top: var(--compact-text-edge-offset); }
      .layout-style-box[data-compact-text="true"] .layout-style-edge[data-layout-resize="s"] { bottom: var(--compact-text-edge-offset); }
      .layout-style-edge[data-layout-resize="e"], .layout-style-edge[data-layout-resize="w"] { top: 9px; bottom: 9px; width: 10px; }
      .layout-style-edge[data-layout-resize="e"] { right: -5px; cursor: ew-resize; }
      .layout-style-edge[data-layout-resize="w"] { left: -5px; cursor: ew-resize; }
      .layout-style-box[data-shape-resize="true"]:not([data-compact-text="true"]) .layout-style-edge[data-layout-resize="n"] { top: -9px; }
      .layout-style-box[data-shape-resize="true"]:not([data-compact-text="true"]) .layout-style-edge[data-layout-resize="s"] { bottom: -9px; }
      .layout-style-box[data-shape-resize="true"]:not([data-compact-text="true"]) .layout-style-edge[data-layout-resize="e"] { right: -9px; }
      .layout-style-box[data-shape-resize="true"]:not([data-compact-text="true"]) .layout-style-edge[data-layout-resize="w"] { left: -9px; }
      .layout-style-box:not([data-resize-sides="true"]) .layout-style-edge { display: none; }
      .layout-style-handle { position: absolute; z-index: 1; width: 10px; height: 10px; border: 1px solid #b93227; border-radius: 2px; background: white; pointer-events: auto; touch-action: none; }
      .layout-style-handle[data-layout-resize="nw"] { left: -6px; top: -6px; cursor: nwse-resize; }
      .layout-style-handle[data-layout-resize="ne"] { right: -6px; top: -6px; cursor: nesw-resize; }
      .layout-style-handle[data-layout-resize="sw"] { left: -6px; bottom: -6px; cursor: nesw-resize; }
      .layout-style-handle[data-layout-resize="se"] { right: -6px; bottom: -6px; cursor: nwse-resize; }
      @media (max-width: 900px) { .layout-style-bar { flex-wrap: wrap; max-width: 100%; } }
    }
    @media print { .layout-style-bar,.layout-style-box,.layout-style-marquee,.layout-selection-union,.layout-snap-guide,.layout-spacing-guide { display:none!important; } html[data-layout-editor] [data-layout-style-id].layout-style-active, html[data-layout-editor] .image-style-frame.layout-style-active { outline:0!important; } }
  `;
  document.head.append(styleTag);
  const box = document.createElement('div');
  box.className = 'layout-style-box';
  box.hidden = true;
  box.innerHTML = ['n','e','s','w'].map(side => `<span class="layout-style-edge" data-layout-resize="${side}" aria-label="크기 조절"></span>`).join('') + ['nw','ne','sw','se'].map(corner => `<span class="layout-style-handle" data-layout-resize="${corner}" aria-label="크기 조절"></span>`).join('');
  document.body.append(box);
  const unionBox = document.createElement('div');
  unionBox.className = 'layout-selection-union';
  unionBox.hidden = true;
  document.body.append(unionBox);
  const multiSelectionBoxes = new Map();
  const marquee = document.createElement('div');
  marquee.className = 'layout-style-marquee';
  marquee.hidden = true;
  document.body.append(marquee);
  const snapXGuide = document.createElement('div');
  const snapYGuide = document.createElement('div');
  snapXGuide.className = 'layout-snap-guide layout-snap-guide-x';
  snapYGuide.className = 'layout-snap-guide layout-snap-guide-y';
  snapXGuide.hidden = snapYGuide.hidden = true;
  document.body.append(snapXGuide, snapYGuide);
  styleTag.textContent += `.layout-snap-guide{position:fixed;z-index:187;background:#ef685a;pointer-events:none}.layout-snap-guide[hidden]{display:none}.layout-snap-guide-x{width:1px}.layout-snap-guide-y{height:1px}.layout-spacing-guide{position:fixed;z-index:186;pointer-events:none;color:#9c3f35;font:10px Arial,sans-serif}.layout-spacing-guide[hidden]{display:none}.layout-spacing-x{height:0;border-top:1px solid #ef685a}.layout-spacing-y{width:0;border-left:1px solid #ef685a}.layout-spacing-guide span{position:absolute;padding:1px 3px;border-radius:2px;background:#fff;white-space:nowrap}.layout-spacing-x span{left:50%;top:-15px;transform:translateX(-50%)}.layout-spacing-y span{left:4px;top:50%;transform:translateY(-50%)}`;
  const spacingGuides = ['x-left','x-right','y-top','y-bottom'].map(name => {
    const guide = document.createElement('div');
    guide.className = `layout-spacing-guide layout-spacing-${name[0]}`;
    guide.hidden = true;
    guide.innerHTML = '<span></span>';
    document.body.append(guide);
    return guide;
  });

  function compactTextResizeEdgeOffset(height) {
    if (!Number.isFinite(height) || height <= 0 || height >= 20) return null;
    const edgeHeight = 10, boxBorder = 1;
    const inward = Math.min(2, Math.max(0, (height - 1) / 2));
    return -edgeHeight - boxBorder + inward;
  }
  function textAlignmentAnchorCorrection(beforeRect, afterRect, alignment, scale) {
    const factor = Number(scale);
    if (!Number.isFinite(factor) || factor <= 0 || !beforeRect || !afterRect) return 0;
    if (alignment === 'right') return (beforeRect.right - afterRect.right) / factor;
    if (alignment === 'center') return ((beforeRect.left + beforeRect.right - afterRect.left - afterRect.right) / 2) / factor;
    return 0;
  }
  function updateBox() {
    const entry = selected.length === 1 && (selected[0].icon || selected[0].shape || selected[0].svgComponent || selected[0].node.matches('[data-text-style-id]')) ? selected[0] : null;
    if (entry) {
      const rect = entry.node.getBoundingClientRect();
      const isText = entry.node.matches('[data-text-style-id]');
      const textEdgeOffset = isText ? compactTextResizeEdgeOffset(rect.height) : null;
      box.dataset.resizeSides = String(!!(entry.shape || entry.vectorShape || isText));
      box.dataset.shapeResize = String(!!(entry.shape || entry.vectorShape));
      box.dataset.compactText = String(textEdgeOffset !== null);
      if (textEdgeOffset !== null) box.style.setProperty('--compact-text-edge-offset', `${textEdgeOffset}px`);
      else box.style.removeProperty('--compact-text-edge-offset');
      box.hidden = !rect.width || !rect.height;
      Object.assign(box.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    } else box.hidden = true;
    const fallbackImage = selected.length === 1 && selected[0].node.matches('img[data-image-style-id]') && !selected[0].node.classList.contains('image-style-active');
    const framedEntries = selected.length > 1 ? selected.filter(entry => !isLine(entry)) : fallbackImage ? [selected[0]] : [];
    const currentEntries = new Set(framedEntries);
    for (const [entry, frame] of multiSelectionBoxes) {
      if (!currentEntries.has(entry)) {
        frame.remove();
        multiSelectionBoxes.delete(entry);
      }
    }
    framedEntries.forEach(entry => {
      let frame = multiSelectionBoxes.get(entry);
      if (!frame) {
        frame = document.createElement('div');
        frame.setAttribute('aria-hidden', 'true');
        unionBox.append(frame);
        multiSelectionBoxes.set(entry, frame);
      }
      const rect = visualRect(entry);
      frame.hidden = !rect.width || !rect.height;
      Object.assign(frame.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    });
    unionBox.hidden = !framedEntries.length;
  }
  const radiusCorners = ['TL','TR','BR','BL'];
  function effectiveShapeRadii(entry) {
    const style = styleOf(entry), source = entry.radiusSource();
    return radiusCorners.map((corner, index) => style[`shapeRadius${corner}`] || source[index]);
  }
  function shapeRadiusNumber(value) {
    const match = /^\s*(\d+(?:\.\d+)?|\.\d+)px(?:\s+(\d+(?:\.\d+)?|\.\d+)px)?\s*$/.exec(value);
    return match && (!match[2] || Number(match[1]) === Number(match[2])) ? Number(match[1]) : null;
  }
  function refreshShapeRadius() {
    const entry = selected.length === 1 && selected[0].radiusShape ? selected[0] : null;
    radiusPanel.hidden = !entry;
    if (!entry) return;
    radiusToggle.hidden = !!entry.polygon;
    radiusPanel.querySelector('.layout-radius-corners').hidden = !!entry.polygon || radiusToggle.getAttribute('aria-pressed')!=='true';
    const values = effectiveShapeRadii(entry), numbers = values.map(shapeRadiusNumber);
    if (document.activeElement !== sharedRadius) sharedRadius.value = numbers.every(value => value !== null && value === numbers[0]) ? String(numbers[0]) : '';
    for (const input of radiusPanel.querySelectorAll('[data-shape-radius]')) {
      const value = values[radiusCorners.indexOf(input.dataset.shapeRadius)], number = shapeRadiusNumber(value);
      if (document.activeElement !== input) {
        input.value = number === null ? '' : String(number);
        input.placeholder = number === null ? value : '';
        input.title = number === null ? `원본: ${value}` : '';
      }
    }
  }
  function refreshShapeControls(entries) {
    const values = field => entries.map(entry => clean(saved[entry.id])?.[field]);
    const mixed = list => list.some(value => value !== list[0]);
    const fillNone = values('shapeFillNone'), strokeNone = values('shapeStrokeNone');
    const setPressed = (selector, list, active) => { const button=shapeControls.querySelector(selector);button.setAttribute('aria-pressed', mixed(list)?'mixed':String(active(list[0]))); };
    setPressed('[data-shape-fill-none]', fillNone, value => value === true);
    setPressed('[data-shape-stroke-none]', strokeNone, value => value === true);
    for (const [field, selector, outputSelector] of [
      ['shapeFillOpacity','[data-shape-fill-opacity]','[data-shape-fill-opacity-value]'],
      ['shapeStrokeOpacity','[data-shape-stroke-opacity]','[data-shape-stroke-opacity-value]']
    ]) {
      const disabled = field === 'shapeFillOpacity' ? fillNone : strokeNone;
      const list=values(field).map((value,index)=>disabled[index]?0:(value??1)), input=shapeControls.querySelector(selector), output=shapeControls.querySelector(outputSelector), isMixed=mixed(list);
      input.dataset.mixed=String(isMixed);input.value=String(list[0]??1);output.textContent=isMixed?'혼합':`${Math.round(list[0]*100)}%`;
    }
    const widths=entries.map(entry=>{const override=clean(saved[entry.id])?.shapeStrokeWidth;if(override!==undefined)return override;const target=entry.vectorShape?(entry.node.querySelector('path,rect,circle,ellipse,polygon,polyline,line')||entry.node):entry.node,computed=getComputedStyle(target),amount=parseFloat(entry.vectorShape?computed.strokeWidth:computed.borderTopWidth);return Number.isFinite(amount)?amount:undefined;}), widthInput=shapeControls.querySelector('[data-shape-stroke-width]');
    widthInput.dataset.mixed=String(mixed(widths));if(document.activeElement!==widthInput)widthInput.value=mixed(widths)?'':widths[0]===undefined?'':String(widths[0]);
    const styles=values('shapeStrokeStyle').map(value=>value||'solid');
    for(const button of shapeControls.querySelectorAll('[data-shape-stroke-style]'))button.setAttribute('aria-pressed',mixed(styles)?'mixed':String(styles[0]===button.dataset.shapeStrokeStyle));
  }
  function beginShapeStyleEdit() {
    if(pendingShapeStyle)return;
    const entries=selected.filter(entry=>entry.shape);if(!entries.length)return;
    pendingShapeStyle={changes:entries.map(entry=>({entry,before:snapshotEntry(entry)}))};
  }
  function previewShapeStyle(field,value,remove=false) {
    if(!pendingShapeStyle)beginShapeStyleEdit();if(!pendingShapeStyle)return;
    for (const {entry} of pendingShapeStyle.changes) {
      const style = {...(styleOf(entry)||{})};
      if (remove) delete style[field];
      else style[field] = value;
      if (field === 'shapeFillOpacity') delete style.shapeFillNone;
      if (field === 'shapeStrokeOpacity') delete style.shapeStrokeNone;
      style.shapeDeleted = false;
      saved[entry.id] = clean(style);
      paint(entry,styleOf(entry));
    }
    persist();refreshShapeControls(selected.filter(entry=>entry.shape));
  }
  function finishShapeStyle() {
    const pending=pendingShapeStyle;if(!pending)return;pendingShapeStyle=null;
    const changes=pending.changes.filter(({entry,before})=>JSON.stringify(before||{})!==JSON.stringify(snapshotEntry(entry)||{}));
    if(changes.length){persistEntries(changes);fireLayoutChange();recordUndo(changes);}
    refresh();
  }
  function refresh() {
    if (!selected.length) label.textContent = groupPick ? '그룹 영역을 클릭하세요' : '항목을 드래그해 이동';
    else if (selected.length > 1) label.textContent = `${selected.length}개 선택됨`;
    else label.textContent = selected[0].shape ? '원형 배경 · 이동 / 모서리 크기 조절' : selected[0].icon ? '아이콘 · 이동 / 모서리 크기 조절' : selected[0].node.matches('[data-text-style-id]') ? '텍스트 이동 / 상자 크기 조절' : selected[0].node.tagName.toLowerCase() === 'img' ? '사진 이동' : '텍스트·그룹 이동';
    const shapeSelection = selected.length > 0 && selected.every(entry => entry.shape);
    const alignmentSelection = selected.length >= 2;
    const singleShape = selected.length === 1 && selected[0].shape;
    panelTitle.textContent = alignmentSelection ? '정렬' : '도형';
    alignmentControls.hidden = !alignmentSelection;
    groupButton.hidden = alignmentSelection;
    snapButton.hidden = alignmentSelection;
    bar.querySelector('[data-shape-reset]').hidden = !shapeSelection;
    const alignmentAvailability = alignmentSelection ? window.naiLayoutEditor?.alignmentAvailability?.() : null;
    alignmentButtons.forEach(button => {
      const action = alignmentAvailability?.actions?.[button.dataset.alignAction];
      button.disabled = !!action?.disabled;
      button.title = action?.reason || button.getAttribute('aria-label');
    });
    bar.querySelector('[data-layout-fill]').hidden = !shapeSelection;
    bar.querySelector('[data-layout-border]').hidden = !shapeSelection;
    fillField.hidden = !singleShape;
    borderField.hidden = !singleShape;
    shapeControls.hidden = !shapeSelection;
    refreshShapeControls(shapeSelection ? selected : []);
    if (selected.length === 1 && selected[0].shape) {
      const style = styleOf(selected[0]);
      const computed=getComputedStyle(selected[0].node);
      fillField.value = style.shapeFill || (selected[0].vectorShape?colorInput(selected[0].originalShapeFill,colorInput(computed.fill,colorHex(selected[0].defaultShapeFill))):colorHex(selected[0].defaultShapeFill));
      borderField.value = style.shapeBorder || (selected[0].vectorShape?colorInput(selected[0].originalShapeBorder,colorInput(computed.stroke,colorHex(selected[0].defaultShapeBorder))):colorHex(selected[0].defaultShapeBorder));
    }
    refreshShapeRadius();
    if(modernWorkspace){
      bar.hidden=!(shapeSelection||alignmentSelection);
      if(!bar.hidden){
        if(alignmentSelection){
          const bounds=selected.map(visualRect).filter(rect=>rect&&[rect.left,rect.right,rect.top,rect.bottom].every(Number.isFinite));
          const anchor=bounds.length?{left:Math.min(...bounds.map(rect=>rect.left)),right:Math.max(...bounds.map(rect=>rect.right)),top:Math.min(...bounds.map(rect=>rect.top)),bottom:Math.max(...bounds.map(rect=>rect.bottom))}:visualRect(selected[0]);
          window.naiFloatingPanels?.place(bar,anchor);
        }else window.naiFloatingPanels?.place(bar,selected[0].node);
      }
    }
    updateBox();
  }
  function paintGapGuides(gapX, gapY, slideRect, scale) {
    spacingGuides.forEach(guide => { guide.hidden = true; });
    if (gapX) gapX.segments.forEach(([start, end], index) => {
      const guide = spacingGuides[index];
      if (end <= start) return;
      guide.hidden = false;
      Object.assign(guide.style, { left: `${slideRect.left + start * scale}px`, top: `${slideRect.top + gapX.cross * scale}px`, width: `${(end - start) * scale}px` });
      guide.firstElementChild.textContent = `${Math.round(gapX.gap)}px`;
    });
    if (gapY) gapY.segments.forEach(([start, end], index) => {
      const guide = spacingGuides[index + 2];
      if (end <= start) return;
      guide.hidden = false;
      Object.assign(guide.style, { left: `${slideRect.left + gapY.cross * scale}px`, top: `${slideRect.top + start * scale}px`, height: `${(end - start) * scale}px` });
      guide.firstElementChild.textContent = `${Math.round(gapY.gap)}px`;
    });
  }
  function setSelection(next) {
    const previousSelection = selected;
    if(pendingShapeStyle&&(!Array.isArray(next)||next.length!==selected.length||next.some((entry,index)=>entry!==selected[index])))finishShapeStyle();
    if (pendingShapeRadius && !next.includes(pendingShapeRadius.entry)) finishShapeRadius();
    selected.filter(entry=>!isLine(entry)).forEach(entry => { entry.node.classList.remove('layout-style-active','layout-style-frame-active','layout-style-multi-frame-active'); visualNode(entry).classList.remove('layout-style-active','layout-style-frame-active','layout-style-multi-frame-active'); });
    const unique = [...new Set(next)];
    selected = unique.filter(entry => isLine(entry)
      ? !unique.some(parent=>!isLine(parent)&&parent.slide===entry.slide&&parent.node.contains(entry.node))
      : !unique.some(parent => !isLine(parent)&&parent !== entry && parent.node.contains(entry.node)));
    if (previousSelection.length !== selected.length || previousSelection.some((entry, index) => selected[index] !== entry)) window.naiEditHistory?.breakCoalescing?.();
    const frameOwner = selected.length === 1 && (selected[0].icon || selected[0].shape || selected[0].svgComponent || selected[0].node.matches('[data-text-style-id]')) ? selected[0] : null;
    selected.filter(entry=>!isLine(entry)).forEach(entry => {
      entry.node.classList.add('layout-style-active'); visualNode(entry).classList.add('layout-style-active');
      if (entry === frameOwner) { entry.node.classList.add('layout-style-frame-active'); visualNode(entry).classList.add('layout-style-frame-active'); }
      if (selected.length > 1 || (selected.length === 1 && entry.node.matches('img[data-image-style-id]') && !entry.node.classList.contains('image-style-active'))) { entry.node.classList.add('layout-style-multi-frame-active'); visualNode(entry).classList.add('layout-style-multi-frame-active'); }
    });
    window.naiLineEditor?.selectForLayout?.(selected.filter(isLine).map(entry=>entry.lineEntry));
    refresh();
    window.dispatchEvent(new Event('nai-layout-selection-change'));
  }
  function frontComponentForBorderHit(event, lineEntry) {
    if (!event || lineEntry?.kind !== 'border' || lineEntry.source.matches('.v2-network-lane li') || window.naiLineEditor?.styleForLayout?.(lineEntry)) return null;
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    const hit = closest(target, '[data-line-id]');
    if (!hit || hit.dataset.lineId !== lineEntry.id || closest(hit, '[data-line-point]')) return null;
    const stack = document.elementsFromPoint(event.clientX, event.clientY), hitIndex = stack.indexOf(event.target);
    if (hitIndex < 0) return null;
    const blockedUi = '[data-image-crop-ui],[data-tool-mode-ui],[data-line-point],[data-layout-resize],.editor-toolbar,.editor-navigation,.page-sidebar,.text-style-panel,.text-style-quickbar,.background-style-panel,.line-style-panel,.layout-style-bar,[data-line-style-ui],.image-crop-scene,.image-crop-toolbar,.image-crop-panel';
    for (const node of stack.slice(hitIndex + 1)) {
      if (closest(node, '.line-style-overlay')) continue;
      if (closest(node, blockedUi)) return null;
      const entry = entryFromTarget(node);
      if (!entry || isLine(entry) || entry.slide !== lineEntry.slide) continue;
      if (entry.node === lineEntry.source) return null;
      return entry;
    }
    return null;
  }
  function entryFromTarget(target, event) {
    const line=window.naiLineEditor?.entryForTarget?.(target);
    if(line)return frontComponentForBorderHit(event,line)||lineWrapper(line);
    const node = closest(target, '[data-layout-style-id]');
    if (node && byNode.has(node) && byNode.get(node).candidate) return byNode.get(node);
    const frame = closest(target, '.image-style-frame[data-image-style-id]');
    if (frame) return entries.find(entry => entry.node.dataset.imageStyleId === frame.dataset.imageStyleId) || null;
    return null;
  }
  function groupFor(node, slide) {
    for (let parent = node.parentElement; parent && parent !== slide; parent = parent.parentElement) {
      if (parent.matches('article,figure,[role="group"],[data-layout-group]')) return byNode.get(parent) || register(parent, slide, false);
      if (parent.matches('div,section') && parent.children.length > 1) return byNode.get(parent) || register(parent, slide, false);
    }
    return null;
  }
  function registerRoot(root) {
    const slide = root.closest('.slide');
    if (!slide) return;
    const nodes = [root, ...root.querySelectorAll('[data-text-style-id],img[data-image-style-id],svg.icon,svg[data-nai-shape],svg[role="img"],svg[data-editor-id],div[data-editor-id],.ag-flow-icon,article,figure,[role="group"],[data-layout-group],div,section:not(.slide)')];
    nodes.forEach(node => {
      if (node.closest('.icon-definitions,button,.model-controls') || node.isContentEditable) return;
      if (node.matches('[data-text-style-id],svg.icon,img[data-image-style-id],.ag-flow-icon,svg[data-nai-shape],svg[role="img"],svg[data-editor-id]') || isAddedCssBox(node, slide)) register(node, slide, true, node.matches('svg.icon'));
      else if (node.matches('article,figure,[role="group"],[data-layout-group],div,section:not(.slide)') && node.children.length > 1) register(node, slide, false, false);
    });
  }
  function unregisterRoot(root) {
    if (drag && drag.starts.some(({ entry }) => root.contains(entry.node))) finish({ pointerId:drag.pointerId }, true);
    const remaining = selected.filter(entry => !root.contains(entry.node));
    setSelection(remaining);
  }
  window.naiLayoutEditor = {
    registerRoot,
    unregisterRoot,
    snapRect,
    snapPoint,
    clearSnapGuides,
    selection: () => [...selected],
    stackOrderForNode,
    preserveTextAlignmentAnchor(node, beforeRect, afterRect, alignment, scale) {
      const entry = byNode.get(node);
      const delta = textAlignmentAnchorCorrection(beforeRect, afterRect, alignment, scale);
      if (!entry || !Number.isFinite(delta) || Math.abs(delta) < 0.001) return null;
      const before = snapshotEntry(entry), style = styleOf(entry) || {};
      saved[entry.id] = clean({ ...style, x: (style.x || 0) + delta });
      paint(entry, styleOf(entry));
      persist(); fireLayoutChange();
      return { before, after: snapshotEntry(entry) };
    },
    restoreTextAnchor(node, snapshot) {
      const entry = byNode.get(node);
      if (!entry) return;
      assignEntryStyle(entry, snapshot);
      persist(); fireLayoutChange(); refresh();
    },
    orderAvailability,
    orderSelection,
    alignmentAvailability,
    alignSelection,
    moveSelectedInOrder,
    isDeleted(node) { const entry=byNode.get(node);return !!entry&&styleOf(entry)?.deleted===true; },
    isLineSelected(line) { return selected.some(entry=>isLine(entry)&&entry.lineEntry===line); },
    frontComponentForBorderHit,
    entryForTarget(target,event) { return entryFromTarget(target,event); },
    toggleLineSelection(line) { const wrapper=lineWrapper(line);setSelection(selected.includes(wrapper)?selected.filter(item=>item!==wrapper):[...selected,wrapper]); },
    addLineSelection(line) { if(!line||line.slide!==activeSlide()||!line.slide.closest('.page')?.classList.contains('active'))return false;const wrapper=lineWrapper(line);if(!selected.includes(wrapper))setSelection([...selected,wrapper]);return true; },
    selectNodes(nodes) { setSelection(nodes.map(node => selectionEntryForNode(node)).filter(Boolean)); },
    selectRootIds(ids) { setSelection(ids.map(id => {
      const root = document.querySelector(`[data-added-element-id="${CSS.escape(id)}"]`);
      return root && (selectionEntryForNode(root) || [...root.querySelectorAll('[data-layout-style-id]')].map(node => selectionEntryForNode(node)).find(Boolean));
    }).filter(Boolean)); },
    close() { if (drag) finish({ pointerId:drag.pointerId }, true); setSelection([]); }
  };
  function selectionEntryForNode(node) {
    if (!node) return null;
    const slide = node.closest?.('.slide');
    const lines = slide ? lineCandidates(slide) : [];
    const line = lines.find(entry => entry.lineEntry.source === node || window.naiLineEditor?.orderNodeForLayout?.(entry.lineEntry) === node);
    return line || byNode.get(node) || null;
  }
  document.addEventListener('nai-element-lifecycle', event => {
    const { type, node } = event.detail || {};
    if (!node) return;
    if (type === 'remove') unregisterRoot(node); else registerRoot(node);
  });
  window.dispatchEvent(new Event('nai-layout-change'));
  function recordUndo(changes, restoreSelection = null, coalesceKey = null) {
    const snapshots = changes.map(({ entry, before, textBefore }) => ({ entry, before, after: snapshotEntry(entry), textBefore, textAfter: entry.node.matches?.('[data-text-style-id]') ? window.naiTextStyleEditor?.boxState?.(entry.node) : null }));
    const differs = ({ before, after, textBefore, textAfter }) => JSON.stringify(before || {}) !== JSON.stringify(after || {}) || JSON.stringify(textBefore || {}) !== JSON.stringify(textAfter || {});
    const changed = coalesceKey ? snapshots : snapshots.filter(differs);
    if (!snapshots.some(differs)) return;
    const restore = property => {
      changed.forEach(({ entry, [property]: style, textBefore, textAfter }) => {
        assignEntryStyle(entry,style);
        if (entry.node.matches?.('[data-text-style-id]')) window.naiTextStyleEditor?.restoreBoxState?.(entry.node, property === 'before' ? textBefore : textAfter);
      });
      persistEntries(changed); fireLayoutChange(); if(restoreSelection)setSelection(property==='before'?restoreSelection:[]); else refresh();
    };
    window.naiEditHistory?.record({ undo: () => restore('before'), redo: () => restore('after'), ...(coalesceKey ? { coalesceKey } : {}) });
  }
  function updateShapeColor(field, value) {
    const entry = selected.length === 1 && selected[0].shape ? selected[0] : null;
    if (!entry) return;
    const noneField=field==='shapeFill'?'shapeFillNone':'shapeStrokeNone';
    saved[entry.id] = clean({ ...styleOf(entry), [field]: value, [noneField]:false, shapeDeleted: false });
    paint(entry, styleOf(entry)); persist();
    refreshShapeControls(selected.filter(item=>item.shape));
  }
  function deleteEntries(entries) {
    if(!entries.length)return;
    const changes=entries.map(entry=>({entry,before:snapshotEntry(entry)}));
    changes.forEach(({entry})=>{if(isLine(entry))window.naiLineEditor?.deleteForLayout?.(entry.lineEntry);else{const next=clean({...styleOf(entry),...(entry.vectorShape?{deleted:true}:entry.shape?{shapeDeleted:true}:{deleted:true})});assignEntryStyle(entry,next);}});
    if(entries.some(entry=>entry.node.classList?.contains('text-style-active')))window.naiTextStyleEditor?.close?.();
    if(entries.some(entry=>entry.node.matches?.('img[data-image-style-id]')))window.naiImageEditor?.close?.();
    persistEntries(changes);recordUndo(changes,entries);setSelection([]);fireLayoutChange();
  }

  groupButton.addEventListener('click', () => {
    groupPick = !groupPick;
    groupButton.setAttribute('aria-pressed', String(groupPick));
    if (groupPick) setSelection([]);
    refresh();
  });
  snapButton.addEventListener('click', () => {
    snapEnabled = !snapEnabled;
    snapButton.setAttribute('aria-pressed', String(snapEnabled));
    if (!snapEnabled) snapXGuide.hidden = snapYGuide.hidden = true;
  });
  [fillField, borderField].forEach((input, index) => {
    const field = index ? 'shapeBorder' : 'shapeFill';
    input.addEventListener('focus', () => {
      const entry = selected.length === 1 && selected[0].shape ? selected[0] : null;
      pendingShapeColor = entry ? { entry, field, before: Object.keys(saved[entry.id] || {}).length ? { ...saved[entry.id] } : null } : null;
    });
    input.addEventListener('input', () => updateShapeColor(field, input.value));
    input.addEventListener('change', () => {
      if (pendingShapeColor?.field === field) recordUndo([pendingShapeColor]);
      pendingShapeColor = null;
    });
  });
  closeButton.addEventListener('click', () => { finishShapeStyle(); setSelection([]); });
  alignmentControls.addEventListener('click', event => {
    const button=event.target.closest('[data-align-action]');
    if(!button||button.disabled)return;
    try{window.naiLayoutEditor?.alignSelection?.(button.dataset.alignAction);}catch(error){window.naiToolModeStatus?.announce?.(error?.message||'정렬할 수 없습니다.');}
  });
  shapeControls.addEventListener('focusin', event => { if(event.target.matches('input'))beginShapeStyleEdit(); });
  shapeControls.addEventListener('input', event => {
    const input=event.target;
    if(input.matches('[data-shape-fill-opacity]'))previewShapeStyle('shapeFillOpacity',Number(input.value));
    else if(input.matches('[data-shape-stroke-opacity]'))previewShapeStyle('shapeStrokeOpacity',Number(input.value));
    else if(input.matches('[data-shape-stroke-width]')){
      if(input.value==='')previewShapeStyle('shapeStrokeWidth',undefined,true);
      else if(Number.isFinite(input.valueAsNumber)&&input.valueAsNumber>=0&&input.valueAsNumber<=300)previewShapeStyle('shapeStrokeWidth',input.valueAsNumber);
    }
  });
  // Clicking the thumb at the first object's value fires no input event.
  shapeControls.addEventListener('click', event => {
    const input = event.target;
    if (input.dataset.mixed !== 'true' || !input.matches('[data-shape-fill-opacity],[data-shape-stroke-opacity]')) return;
    previewShapeStyle(input.matches('[data-shape-fill-opacity]')?'shapeFillOpacity':'shapeStrokeOpacity',Number(input.value));
    finishShapeStyle();
  });
  shapeControls.addEventListener('change', event => { if(event.target.matches('input'))finishShapeStyle(); });
  shapeControls.addEventListener('focusout', event => { if(event.target.matches('input'))finishShapeStyle(); });
  shapeControls.addEventListener('click', event => {
    const button=event.target.closest('button');if(!button)return;
    if(button.matches('[data-shape-fill-none]')){beginShapeStyleEdit();const none=button.getAttribute('aria-pressed')!=='true';previewShapeStyle('shapeFillNone',none);finishShapeStyle();}
    else if(button.matches('[data-shape-stroke-none]')){beginShapeStyleEdit();const none=button.getAttribute('aria-pressed')!=='true';previewShapeStyle('shapeStrokeNone',none);finishShapeStyle();}
    else if(button.matches('[data-shape-stroke-style]')){beginShapeStyleEdit();previewShapeStyle('shapeStrokeStyle',button.dataset.shapeStrokeStyle);finishShapeStyle();}

  });
  bar.querySelector('[data-shape-reset]').addEventListener('click', () => {
    beginShapeStyleEdit();if(!pendingShapeStyle)return;
    for(const {entry} of pendingShapeStyle.changes){const style={...(styleOf(entry)||{})};for(const field of ['shapeFill','shapeBorder','shapeFillNone','shapeStrokeNone','shapeFillOpacity','shapeStrokeOpacity','shapeStrokeWidth','shapeStrokeStyle','shapeDeleted',...radiusCorners.map(corner=>`shapeRadius${corner}`)])delete style[field];saved[entry.id]=clean(style);paint(entry,styleOf(entry));}
    persist();finishShapeStyle();
  });
  function previewShapeRadius(input) {
    if (!pendingShapeRadius && selected.length === 1 && selected[0].radiusShape) pendingShapeRadius = { entry:selected[0], before:snapshotEntry(selected[0]) };
    if (!pendingShapeRadius || selected.length !== 1 || selected[0] !== pendingShapeRadius.entry) return;
    const { entry } = pendingShapeRadius, number = input.valueAsNumber;
    if (input.value === '' || !Number.isFinite(number) || number < 0 || number > 3000) { pendingShapeRadius.invalid = true; return; }
    pendingShapeRadius.invalid = false;
    const style = styleOf(entry), value = `${Math.round(number * 100) / 100}px`;
    const corners = input.matches('[data-shape-radius-shared]') ? radiusCorners : [input.dataset.shapeRadius];
    corners.forEach(corner => { style[`shapeRadius${corner}`] = value; });
    style.shapeDeleted = false;
    saved[entry.id] = clean(style);
    paint(entry, styleOf(entry));
    refreshShapeRadius();
  }
  function finishShapeRadius(cancel = false) {
    const change = pendingShapeRadius;
    if (!change) return;
    pendingShapeRadius = null;
    if (cancel || change.invalid) {
      assignEntryStyle(change.entry, change.before);
      persist();
      const input = document.activeElement;
      if (cancel && radiusPanel.contains(input)) {
        const values = effectiveShapeRadii(change.entry);
        if (input.matches('[data-shape-radius-shared]')) {
          const numbers = values.map(shapeRadiusNumber);
          input.value = numbers.every(value => value !== null && value === numbers[0]) ? String(numbers[0]) : '';
        } else if (input.matches('[data-shape-radius]')) {
          const value = shapeRadiusNumber(values[radiusCorners.indexOf(input.dataset.shapeRadius)]);
          input.value = value === null ? '' : String(value);
        }
      }
    } else if (JSON.stringify(change.before || {}) !== JSON.stringify(snapshotEntry(change.entry) || {})) {
      persist();
      recordUndo([change]);
    }
    refreshShapeRadius();
  }
  radiusPanel.addEventListener('focusin', event => {
    if (event.target.matches('input') && !pendingShapeRadius && selected.length === 1) pendingShapeRadius = { entry:selected[0], before:snapshotEntry(selected[0]) };
  });
  radiusPanel.addEventListener('input', event => { if (event.target.matches('input')) previewShapeRadius(event.target); });
  radiusPanel.addEventListener('focusout', event => { if (event.target.matches('input') && pendingShapeRadius) finishShapeRadius(); });
  radiusPanel.addEventListener('keydown', event => {
    if (!event.target.matches('input')) return;
    if (event.key === 'Enter') { event.preventDefault(); finishShapeRadius(); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finishShapeRadius(true); }
  });
  document.addEventListener('nai-before-save', () => finishShapeRadius());
  document.addEventListener('nai-before-save', () => finishShapeStyle());
  radiusToggle.addEventListener('click', event => {
    const grid = bar.querySelector('[data-shape-radius-grid]'), expanded = grid.hidden;
    grid.hidden = !expanded; event.currentTarget.setAttribute('aria-pressed', String(expanded)); refreshShapeRadius();
  });
  document.addEventListener('pointerdown', event => {
    const hitTarget = event.target === document.documentElement || event.target === document.body ? document.elementFromPoint(event.clientX, event.clientY) : event.target;
    if (window.naiElementTools?.handlePointerDown(event, hitTarget)) return;
    if (spacePressed || event.button !== 0 || window.naiCommentBusy || document.documentElement.classList.contains('nai-comment-cursor') || document.documentElement.dataset.elementTool || closest(hitTarget,'[data-image-crop-ui],[data-tool-mode-ui]') || bar.contains(hitTarget) || closest(hitTarget, '.editor-toolbar,.editor-navigation,.page-sidebar,.text-style-panel,.text-style-quickbar,.background-style-panel,.line-style-panel,[data-line-style-ui]') || hitTarget?.isContentEditable || closest(hitTarget, '[contenteditable]')) return;
    suppressClick = false;
    const resize = closest(hitTarget, '[data-layout-resize]')?.dataset.layoutResize;
    const clickedText = closest(hitTarget, '[data-text-style-id]');
    if (clickedText && event.detail > 1 && !event.shiftKey && !resize && !groupPick) return;
    let entry = resize && selected.length === 1 ? selected[0] : entryFromTarget(hitTarget, event);
    const lineOnlyBlank = !resize && entry && !isLine(entry) && lineOnlySvgContainers(entry.slide).has(entry.node);
    if(lineOnlyBlank)entry=null;
    const collapseOnClick = entry && !event.shiftKey && !resize && selected.length > 1 && selected.includes(entry) ? entry : null;
    if (!resize && entry) entry = selected.find(item => item !== entry && item.node.contains(entry.node)) || entry;
    if (!resize && !entry && !lineOnlyBlank) entry = selected.find(item => item.node.contains(hitTarget)) || null;
    if (entry && event.detail > 1 && !event.shiftKey && !resize && !groupPick && !entry.icon && entry.node.matches('[data-text-style-id]')) return;
    const onSlide = closest(hitTarget, '.slide');
    const canvas = closest(hitTarget, '.document-canvas');
    let slide = entry?.slide || onSlide || (!entry&&canvas?activeSlide():null);
    if (!entry && !slide) {
      setSelection([]);
      groupPick = false;
      groupButton.setAttribute('aria-pressed', 'false');
      document.querySelector('#text-style-close')?.click();
      window.naiImageEditor?.close?.();
      document.querySelector('[data-background-close]')?.click();
      document.querySelector('[data-line-close]')?.click();
      return;
    }
    if(!entry&&!onSlide&&!canvas)return;
    if(!entry&&slide?.closest('.page')&&!slide.closest('.page').classList.contains('active'))return;
    if (groupPick && entry && !resize) {
      entry = groupFor(entry.node, entry.slide);
      if (!entry) return;
      groupPick = false;
      groupButton.setAttribute('aria-pressed', 'false');
      setSelection([entry]);
    } else if (entry && event.shiftKey && !resize) {
      setSelection(selected.includes(entry) ? selected.filter(item => item !== entry) : [...selected, entry]);
      document.querySelector('#text-style-close')?.click();
      suppressClick = true;
      event.preventDefault(); event.stopImmediatePropagation();
      return;
    } else if (entry && !selected.includes(entry)) setSelection([entry]);
    if (entry && entry.node.matches('img[data-image-style-id]') && selected.length === 1) return;
    document.querySelector('#text-style-close')?.click(); window.naiImageEditor?.close?.(); document.querySelector('[data-background-close]')?.click(); document.querySelector('[data-line-close]')?.click(); document.activeElement?.blur?.();
    if (!entry && !event.shiftKey) setSelection([]);
    event.preventDefault(); event.stopImmediatePropagation();
    const target = resize ? event.target : hitTarget instanceof Element ? hitTarget : entry?.node || event.target;
    const scale = slide.offsetWidth ? slide.getBoundingClientRect().width / slide.offsetWidth : 1;
    const starts = selected.map(item => {
      const computed=getComputedStyle(item.node),borderBox=computed.boxSizing==='border-box',cssWidth=parseFloat(computed.width),cssHeight=parseFloat(computed.height),extraWidth=borderBox?0:['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((sum,key)=>sum+(parseFloat(computed[key])||0),0),extraHeight=borderBox?0:['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth'].reduce((sum,key)=>sum+(parseFloat(computed[key])||0),0);
      return { entry:item,style:styleOf(item),before:snapshotEntry(item),textBefore:item.node.matches?.('[data-text-style-id]')?window.naiTextStyleEditor?.boxState?.(item.node):null,rect:visualRect(item),cssWidth,cssHeight,extraWidth,extraHeight };
    });
    const selectedNodes = selected.map(item => item.node);
    const slideRect = slide.getBoundingClientRect();
    const snapTargets = layoutCandidates(slide).filter(item => item.candidate && item.slide === slide && !selectedNodes.some(node => node === item.node || node.contains(item.node) || item.node.contains(node))).map(item => {
      const node = visualNode(item);
      const rect = visualRect(item);
      const style = getComputedStyle(node);
      if (!rect.width || !rect.height || (isLine(item)?!window.naiLineEditor?.visibleForLayout?.(item.lineEntry):(style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0))) return null;
      return { left: (rect.left - slideRect.left) / scale, right: (rect.right - slideRect.left) / scale, top: (rect.top - slideRect.top) / scale, bottom: (rect.bottom - slideRect.top) / scale };
    }).filter(Boolean);
    const mode = entry ? resize ? 'resize' : 'move' : 'marquee';
    drag = { pointerId: event.pointerId, target, slide, scale, mode, resize, x: event.clientX, y: event.clientY, lastX:event.clientX, lastY:event.clientY, starts, snapTargets, moved: false, collapseOnClick };
    window.naiEditHistory?.setBusy('layout-drag', true);
    if (mode === 'marquee') {
      drag.keepExisting = event.shiftKey;
      drag.existing = [...selected];
      drag.startX = event.clientX; drag.startY = event.clientY;
    }
    target.setPointerCapture?.(event.pointerId);
  }, true);
  function moveDrag(event, allowDuplicate=true) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const current = drag;
    if(allowDuplicate&&event.altKey&&current.mode==='move'&&current.starts.length&&handoffDuplicate(current,event,false))return;
    current.lastX=event.clientX; current.lastY=event.clientY;
    const dx = event.clientX - current.x, dy = event.clientY - current.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) current.moved = true;
    if (!current.moved) return;
    if (!current.panelClosed) {
      current.panelClosed = true;
      document.querySelector('#text-style-close')?.click();
      window.naiImageEditor?.close?.();
    }
    if (current.mode === 'marquee') {
      marquee.hidden = false;
      const left = Math.min(current.startX, event.clientX), top = Math.min(current.startY, event.clientY);
      const width = Math.abs(dx), height = Math.abs(dy);
      Object.assign(marquee.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      const rect = { left, top, right: left + width, bottom: top + height };
      const candidates=layoutCandidates(current.slide),lineOnlySvgs=lineOnlySvgContainers(current.slide,candidates);
      const hits = candidates.filter(item => item.candidate && item.slide === current.slide && !(lineOnlySvgs.has(item.node))).filter(item => {
        if(isLine(item))return window.naiLineEditor?.intersectsLayout?.(item.lineEntry,rect)||false;
        const r = visualRect(item),css=getComputedStyle(visualNode(item));
        return css.display!=='none'&&css.visibility!=='hidden'&&Number(css.opacity)!==0&&r.width&&r.height&&r.left<rect.right&&r.right>rect.left&&r.top<rect.bottom&&r.bottom>rect.top;
      });
      const leaves = hits.filter(item => isLine(item)
        ? !hits.some(parent=>!isLine(parent)&&parent.slide===item.slide&&parent.node.contains(item.node)&&window.naiLineEditor?.orderNodeForLayout?.(item.lineEntry)!==parent.node)
        : !hits.some(parent=>!isLine(parent)&&parent!==item&&parent.node.contains(item.node)));
      setSelection([...(current.keepExisting ? current.existing : []), ...leaves]);
      return;
    }
    if (current.mode === 'resize') {
      const start = current.starts[0];
      if (start.entry.node.matches?.('[data-text-style-id]')) {
        const rect=start.rect,west=current.resize.endsWith('w'),east=current.resize.endsWith('e'),north=current.resize.startsWith('n'),south=current.resize.startsWith('s'),resizeX=west||east,resizeY=north||south,slideRect=current.slide.getBoundingClientRect();
        const left0=(rect.left-slideRect.left)/current.scale,top0=(rect.top-slideRect.top)/current.scale,width0=rect.width/current.scale,height0=rect.height/current.scale;
        const right0=left0+width0,bottom0=top0+height0;
        let width=resizeX?Math.max(20,west?width0-dx/current.scale:width0+dx/current.scale):width0;
        let height=resizeY?Math.max(20,north?height0-dy/current.scale:height0+dy/current.scale):height0;
        let left=west?right0-width:left0,top=north?bottom0-height:top0;
        const snapped=snapRect(start.entry.node,{left,top,width,height},{resizeX:west?'left':east?'right':null,resizeY:north?'top':south?'bottom':null,lockX:!resizeX,lockY:!resizeY,minLeft:0,maxRight:current.slide.offsetWidth,minTop:0,maxBottom:current.slide.offsetHeight,maxWidth:3000,maxHeight:3000});
        if(snapped){left=snapped.left;top=snapped.top;width=snapped.width;height=snapped.height;}
        const prior=start.textBefore?.textBoxMode || window.naiTextStyleEditor?.inferBoxMode?.(start.entry.node) || 'autoHeight';
        const mode=resizeY?'fixed':window.naiTextStyleEditor?.nextBoxMode?.(prior,resizeX)|| (resizeX&&prior!=='fixed'?'autoHeight':'fixed');
        window.naiTextStyleEditor?.setBoxSizing?.(start.entry.node,mode,width,height,false,false);
        saved[start.entry.id]=clean({...styleOf(start.entry),x:start.style.x||0,y:start.style.y||0});
        paint(start.entry,styleOf(start.entry));
        const rendered=start.entry.node.getBoundingClientRect();
        const offsets=window.naiLayoutStyleState?.textResizeOffsets?.(start.style,rendered,{left:slideRect.left+left*current.scale,top:slideRect.top+top*current.scale},current.scale);
        saved[start.entry.id]=clean({...styleOf(start.entry),...(offsets||{})});
        paint(start.entry,styleOf(start.entry)); fireLayoutChange(); updateBox();
        return;
      }
      if(start.entry.vectorShape||start.entry.shape){
        const rect=start.rect,west=current.resize.endsWith('w'),east=current.resize.endsWith('e'),north=current.resize.startsWith('n'),south=current.resize.startsWith('s'),resizeX=west||east,resizeY=north||south,slideRect=current.slide.getBoundingClientRect();
        const left0=(rect.left-slideRect.left)/current.scale,top0=(rect.top-slideRect.top)/current.scale,width0=rect.width/current.scale,height0=rect.height/current.scale;
        const fixedRight=Math.max(1,left0+width0),fixedBottom=Math.max(1,top0+height0),roomW=Math.max(1,Math.min(3000,west?fixedRight:current.slide.offsetWidth-left0)),roomH=Math.max(1,Math.min(3000,north?fixedBottom:current.slide.offsetHeight-top0)),aspect=width0/height0;
        const cssWidth=start.cssWidth||width0-start.extraWidth,cssHeight=start.cssHeight||height0-start.extraHeight;
        const legacyIcon=start.entry.icon&&start.style.iconSize&&!start.style.vectorWidth&&!start.style.vectorHeight;
        const legacyIconScale=legacyIcon?iconScale(start.style.iconSize,start.entry.baseIconSize):1;
        const sourceScale=(start.entry.originalComputedScale||'none').split(/\s+/).map(Number);
        const restoreScaleX=legacyIcon&&Number.isFinite(sourceScale[0])?Math.abs(sourceScale[0]):1;
        const restoreScaleY=legacyIcon&&Number.isFinite(sourceScale[1])?Math.abs(sourceScale[1]):restoreScaleX;
        const scaleX=width0/(cssWidth+start.extraWidth)/legacyIconScale*restoreScaleX,scaleY=height0/(cssHeight+start.extraHeight)/legacyIconScale*restoreScaleY;
        let width=resizeX?Math.max(1,Math.min(roomW,west?width0-dx/current.scale:width0+dx/current.scale)):width0,height=resizeY?Math.max(1,Math.min(roomH,north?height0-dy/current.scale:height0+dy/current.scale)):height0;
        if(event.shiftKey&&resizeX&&resizeY){if(Math.abs(dx)>=Math.abs(dy))height=width/aspect;else width=height*aspect;const factor=Math.min(1,roomW/width,roomH/height);width=Math.max(1,width*factor);height=Math.max(1,height*factor);}
        let left=west?fixedRight-width:left0,top=north?fixedBottom-height:top0;
        const snapped=snapRect(start.entry.node,{left,top,width,height},{resizeX:west?'left':east?'right':null,resizeY:north?'top':south?'bottom':null,aspectRatio:event.shiftKey&&resizeX&&resizeY?aspect:null,lockX:!resizeX,lockY:!resizeY,minLeft:0,maxRight:current.slide.offsetWidth,minTop:0,maxBottom:current.slide.offsetHeight,maxWidth:3000,maxHeight:3000});
        if(snapped){left=snapped.left;top=snapped.top;width=snapped.width;height=snapped.height;}
        const vectorWidth=Math.max(1,Math.min(3000,width/scaleX-start.extraWidth)),vectorHeight=Math.max(1,Math.min(3000,height/scaleY-start.extraHeight)),positionX=left-left0+(start.style.x||0),positionY=top-top0+(start.style.y||0);
        saved[start.entry.id]=clean({...start.style,vectorWidth,vectorHeight,x:positionX,y:positionY});
        paint(start.entry,styleOf(start.entry));
        const rendered=start.entry.node.getBoundingClientRect(),correctionX=((slideRect.left+(west?fixedRight:left0)*current.scale)-(west?rendered.right:rendered.left))/current.scale,correctionY=((slideRect.top+(north?fixedBottom:top0)*current.scale)-(north?rendered.bottom:rendered.top))/current.scale;
        saved[start.entry.id]=clean({...styleOf(start.entry),x:positionX+correctionX,y:positionY+correctionY});
        paint(start.entry,styleOf(start.entry));updateBox();return;
      }
      const signX = current.resize.endsWith('e') ? 1 : -1, signY = current.resize.startsWith('s') ? 1 : -1;
      const sizeKey = start.entry.shape ? 'shapeSize' : 'iconSize';
      const baseSize = start.style[sizeKey] || start.entry.baseIconSize;
      const slideRect = current.slide.getBoundingClientRect();
      const left = (start.rect.left - slideRect.left) / current.scale;
      const top = (start.rect.top - slideRect.top) / current.scale;
      const right = left + start.rect.width / current.scale;
      const bottom = top + start.rect.height / current.scale;
      const west=current.resize.endsWith('w'),north=current.resize.startsWith('n'),roomX=west?right:current.slide.offsetWidth-left,roomY=north?bottom:current.slide.offsetHeight-top;
      let size = Math.max(8, Math.min(300, roomX, roomY, baseSize + (dx * signX + dy * signY) / (2 * current.scale)));
      const proposed={left:west?right-size:left,top:north?bottom-size:top,width:size,height:size};
      const snapped=snapRect(start.entry.node,proposed,{resizeX:west?'left':'right',resizeY:north?'top':'bottom',aspectRatio:1,maxWidth:300,maxHeight:300,minLeft:0,maxRight:current.slide.offsetWidth,minTop:0,maxBottom:current.slide.offsetHeight});
      const snappedValid=snapped&&snapped.width>=8&&snapped.height>=8&&snapped.width<=300&&snapped.height<=300;
      if(snappedValid)size=Math.max(8,Math.min(300,snapped.width));else clearSnapGuides();
      const halfChange = (size - baseSize) / 2;
      saved[start.entry.id] = clean({ ...start.style, [sizeKey]: size, x: (start.style.x || 0) + signX*halfChange, y: (start.style.y || 0) + signY*halfChange });
      paint(start.entry, styleOf(start.entry)); updateBox();
      return;
    }
    const slideRect = current.slide.getBoundingClientRect();
    const minX = Math.min(...current.starts.map(start => start.rect.left - slideRect.left)) / current.scale;
    const minY = Math.min(...current.starts.map(start => start.rect.top - slideRect.top)) / current.scale;
    const maxX = Math.max(...current.starts.map(start => start.rect.right - slideRect.left)) / current.scale;
    const maxY = Math.max(...current.starts.map(start => start.rect.bottom - slideRect.top)) / current.scale;
    const lockX = event.shiftKey && Math.abs(dx) >= Math.abs(dy);
    const lockY = event.shiftKey && Math.abs(dy) > Math.abs(dx);
    const xRange = movementRange(current.starts, 'x'), yRange = movementRange(current.starts, 'y');
    const { min:minMoveX, max:maxMoveX } = xRange, { min:minMoveY, max:maxMoveY } = yRange;
    let moveX = lockY ? 0 : Math.max(minMoveX, Math.min(maxMoveX, dx / current.scale));
    let moveY = lockX ? 0 : Math.max(minMoveY, Math.min(maxMoveY, dy / current.scale));
    const xAnchors = [minX + moveX, (minX + maxX) / 2 + moveX, maxX + moveX];
    const yAnchors = [minY + moveY, (minY + maxY) / 2 + moveY, maxY + moveY];
    const xTargets = [0, current.slide.offsetWidth / 2, current.slide.offsetWidth, ...current.snapTargets.flatMap(rect => [rect.left, (rect.left + rect.right) / 2, rect.right])];
    const yTargets = [0, current.slide.offsetHeight / 2, current.slide.offsetHeight, ...current.snapTargets.flatMap(rect => [rect.top, (rect.top + rect.bottom) / 2, rect.bottom])];
    const snapX = Math.abs(dx)>6 ? nearestSnap(xAnchors, xTargets, 6 / current.scale, snapAxisEnabled(snapEnabled, lockY)) : null;
    const snapY = Math.abs(dy)>6 ? nearestSnap(yAnchors, yTargets, 6 / current.scale, snapAxisEnabled(snapEnabled, lockX)) : null;
    const gapX = snapEnabled && Math.abs(dx)>6 && !lockY ? gapSnap('x', { left: minX + moveX, right: maxX + moveX, top: minY + moveY, bottom: maxY + moveY }, current.snapTargets, 6 / current.scale) : null;
    const snapMoveX = resolveAxisSnap(moveX, minMoveX, maxMoveX, snapX, gapX);
    moveX = snapMoveX.move;
    snapXGuide.hidden = snapMoveX.guideTarget === null;
    if (!snapXGuide.hidden) Object.assign(snapXGuide.style, { left: `${slideRect.left + snapMoveX.guideTarget * current.scale}px`, top: `${slideRect.top}px`, height: `${slideRect.height}px` });
    const movingAfterX = { left: minX + moveX, right: maxX + moveX, top: minY + moveY, bottom: maxY + moveY };
    const gapY = snapEnabled && Math.abs(dy)>6 && !lockX ? gapSnap('y', movingAfterX, current.snapTargets, 6 / current.scale) : null;
    const snapMoveY = resolveAxisSnap(moveY, minMoveY, maxMoveY, snapY, gapY);
    moveY = snapMoveY.move;
    snapYGuide.hidden = snapMoveY.guideTarget === null;
    if (!snapYGuide.hidden) Object.assign(snapYGuide.style, { left: `${slideRect.left}px`, top: `${slideRect.top + snapMoveY.guideTarget * current.scale}px`, width: `${slideRect.width}px` });
    const finalMoving = { left: minX + moveX, right: maxX + moveX, top: minY + moveY, bottom: maxY + moveY };
    const exactGapX = snapEnabled && Math.abs(dx)>6 && !lockY ? gapSnap('x', finalMoving, current.snapTargets, .001) : null;
    const exactGapY = snapEnabled && Math.abs(dy)>6 && !lockX ? gapSnap('y', finalMoving, current.snapTargets, .001) : null;
    paintGapGuides(exactGapX, exactGapY, slideRect, current.scale);
    current.starts.forEach(start => {
      if(isLine(start.entry))window.naiLineEditor?.moveForLayout?.(start.entry.lineEntry,moveX,moveY,start.style);
      else {saved[start.entry.id] = clean({ ...start.style,x: (start.style.x || 0) + moveX,y: (start.style.y || 0) + moveY});paintEntry(start.entry);}
    });
    fireLayoutChange(); updateBox();
  }
  function handoffDuplicate(current,event,finishNow) {
    current.starts.forEach(({entry,before})=>assignEntryStyle(entry,before));
    fireLayoutChange();
    marquee.hidden=true;
    spacingGuides.forEach(guide=>{guide.hidden=true;});
    clearSnapGuides();
    updateBox();
    drag=null;
    window.naiEditHistory?.setBusy('layout-drag',false);
    const start={x:(current.x-current.slide.getBoundingClientRect().left)/current.scale,y:(current.y-current.slide.getBoundingClientRect().top)/current.scale};
    const started=window.naiElementTools?.duplicateLayoutSelection?.(event,current.target,current.slide,start,finishNow);
    if(started)return true;
    drag=current;
    return false;
  }
  document.addEventListener('pointermove', moveDrag, true);
  function finish(event, cancel = false) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!cancel && event.type === 'pointerup' && event.altKey && drag.mode==='move' && drag.starts.length && handoffDuplicate(drag,event,true)) return;
    if (!cancel && event.type === 'pointerup' && (event.clientX !== drag.lastX || event.clientY !== drag.lastY)) moveDrag(event);
    const current = drag;
    drag = null;
    window.naiEditHistory?.setBusy('layout-drag', false);
    if (current.target.hasPointerCapture?.(event.pointerId)) current.target.releasePointerCapture(event.pointerId);
    marquee.hidden = true;
    snapXGuide.hidden = snapYGuide.hidden = true;
    spacingGuides.forEach(guide => { guide.hidden = true; });
    if (cancel && current.mode !== 'marquee') {
      current.starts.forEach(({ entry, before }) => assignEntryStyle(entry,before));
      fireLayoutChange();
    } else if(cancel&&current.mode==='marquee') {
      setSelection(current.keepExisting?current.existing:[]);
    } else if (current.moved && current.mode !== 'marquee') {
      recordUndo(current.starts.map(({ entry, before, textBefore }) => ({ entry, before, textBefore })));
      persistEntries(current.starts); suppressClick = true;
      current.starts.filter(({entry})=>entry.node.matches?.('[data-text-style-id]')).forEach(({entry})=>window.naiTextStyleEditor?.persistBoxSizing?.());
    } else if (!cancel && current.collapseOnClick) {
      setSelection([current.collapseOnClick]);
    }
    refresh();
  }
  document.addEventListener('pointerup', event => finish(event), true);
  document.addEventListener('pointercancel', event => finish(event, true), true);
  document.addEventListener('lostpointercapture', event => finish(event, true), true);
  window.addEventListener('blur', () => { if (drag) finish({ pointerId: drag.pointerId }, true); });
  document.addEventListener('click', event => {
    if (bar.contains(event.target) || closest(event.target, '.text-style-panel,.background-style-panel,.line-style-panel,[data-line-style-ui],[data-tool-mode-ui]') || event.target.isContentEditable || closest(event.target, '[contenteditable]')) return;
    if (suppressClick) { suppressClick = false; event.preventDefault(); event.stopImmediatePropagation(); return; }
    if (entryFromTarget(event.target)) event.preventDefault();
  }, true);
  document.addEventListener('keydown', event => {
    if(event.code==='Space'&&!event.repeat&&!event.target?.isContentEditable&&!closest(event.target,'input,textarea,select,[contenteditable]'))spacePressed=true;
    const panelTarget = closest(event.target, '.layout-style-bar,.text-style-panel,.text-style-quickbar,.background-style-panel,.line-style-panel,.line-style-overlay,.line-style-hit,.line-style-point,[data-line-style-ui],[role="menu"],[role="listbox"]');
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName) || event.target?.isContentEditable || closest(event.target, '[contenteditable]');
    if (event.key === 'Shift' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && !drag && !window.naiImageEditor?.isBusy && !window.naiImageEditor?.isCropping && selected.length && !typing && !panelTarget && !document.querySelector('dialog[open]')) {
      document.querySelector('#text-style-close')?.click();
      window.naiImageEditor?.close?.();
      document.querySelector('[data-background-close]')?.click();
      document.querySelector('[data-line-close]')?.click();
    }
    if (panelTarget || typing) return;
    if (event.key === 'Escape') {
      if (drag) { finish({ pointerId: drag.pointerId }, true); return; }
      setSelection([]);
      groupPick = false;
      groupButton.setAttribute('aria-pressed', 'false');
    } else if (['Delete', 'Backspace'].includes(event.key)) {
      if(window.naiImageEditor?.isBusy||window.naiImageEditor?.isCropping)return;
      const activeImage=window.naiImageEditor?.selectedNode;
      const imageEntry=activeImage&&byNode.get(activeImage);
      const targets=imageEntry?(selected.includes(imageEntry)?selected:[imageEntry]):selected;
      if(!targets.length)return;
      event.preventDefault();
      event.stopImmediatePropagation();
      deleteEntries([...targets]);
    } else if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key) && selected.length) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const step = event.shiftKey ? 10 : 1;
      const rawDx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const rawDy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      const starts = selected.map(entry => ({ entry, style: styleOf(entry) }));
      const dx = rawDx ? clippedMove(rawDx, movementRange(starts, 'x')) : 0;
      const dy = rawDy ? clippedMove(rawDy, movementRange(starts, 'y')) : 0;
      const changes = selected.map(entry => ({ entry, before: snapshotEntry(entry) }));
      changes.forEach(({ entry }) => { if(isLine(entry))window.naiLineEditor?.moveForLayout?.(entry.lineEntry,dx,dy,styleOf(entry));else{saved[entry.id] = clean({ ...styleOf(entry), x: (styleOf(entry).x || 0) + dx, y: (styleOf(entry).y || 0) + dy });paintEntry(entry);} });
      persistEntries(changes); fireLayoutChange(); recordUndo(changes, null, `nudge:${selected.map(entry => `${entry.slide.dataset.pageId || entry.slide.id}:${entry.id}`).sort().join(',')}`); updateBox();
    }
  }, true);
  document.addEventListener('keyup',event=>{if(event.code==='Space')spacePressed=false;},true);
  window.addEventListener('blur',()=>{spacePressed=false;});
  document.querySelector('#slide-select')?.addEventListener('change', () => setSelection([]));
  document.querySelector('#overview')?.addEventListener('click', () => requestAnimationFrame(updateBox));
  window.addEventListener('resize', updateBox);
  window.addEventListener('scroll', updateBox, { passive: true });
  window.addEventListener('nai-layout-change', updateBox);
  document.addEventListener('nai-image-mode-change', () => {
    const entry = selected.length === 1 && selected[0].node.matches('img[data-image-style-id]') ? selected[0] : null;
    if (!entry) return;
    const fallback = !entry.node.classList.contains('image-style-active');
    entry.node.classList.toggle('layout-style-multi-frame-active', fallback);
    visualNode(entry).classList.toggle('layout-style-multi-frame-active', fallback);
    updateBox();
  });
  window.addEventListener('nai-line-selected', () => setSelection([]));
  window.addEventListener('beforeprint', () => { box.hidden = true; marquee.hidden = true; snapXGuide.hidden = snapYGuide.hidden = true; spacingGuides.forEach(guide => { guide.hidden = true; }); });
  window.addEventListener('afterprint', updateBox);
  fireLayoutChange();
})();

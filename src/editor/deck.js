(() => {
  const editorView = document.body.classList.contains('editor-view');
  const sourceRoot = editorView ? document.querySelector('.document-canvas') : document;
  const pages = [...sourceRoot.querySelectorAll('.page')];
  function matchingDimensionRule(element, property, skipEditorSheet = false) {
    if (element.style?.getPropertyValue(property)) return true;
    for (const styleElement of document.querySelectorAll('style')) {
      let rules;
      try { rules = styleElement.sheet?.cssRules; } catch { continue; }
      for (const rule of rules || []) {
        if (!rule.selectorText || !rule.style?.getPropertyValue(property)) continue;
        if (skipEditorSheet && rule.selectorText.trim() === '.document-canvas .editor-generated-slide') continue;
        for (const selector of rule.selectorText.split(',')) {
          try { if (element.matches(selector.trim())) return true; } catch {}
        }
      }
    }
    return false;
  }
  function prepareGeneratedSingleSlide() {
    if (!editorView || !pages.length) return;
    const slide = pages[0].querySelector('.slide');
    if (!slide?.classList?.contains('editor-generated-slide')) return;
    const slideWidthAuthored = matchingDimensionRule(slide, 'width', true);
    const slideHeightAuthored = matchingDimensionRule(slide, 'height', true);
    const body = document.body;
    const bodyWidthAuthored = matchingDimensionRule(body, 'width');
    const bodyHeightAuthored = matchingDimensionRule(body, 'height');
    if (!bodyWidthAuthored && !bodyHeightAuthored && slideHeightAuthored) return;
    const bodyStyle = getComputedStyle(body);
    const slideStyle = getComputedStyle(slide);
    const width = slideWidthAuthored ? slide.style.width || slideStyle.width : bodyWidthAuthored ? bodyStyle.width : slideStyle.width;
    const declaredHeight = slideHeightAuthored ? slide.style.height || slideStyle.height : bodyHeightAuthored ? bodyStyle.height : slideStyle.height;
    const baselineHeight = parseFloat(declaredHeight) || slide.offsetHeight || 794;
    const runtimeTarget = slide.dataset.editorId ? `[data-editor-id="${CSS.escape(slide.dataset.editorId)}"]` : '.slide.editor-generated-slide';
    const slideRule = `.editor-view .document-canvas ${runtimeTarget}`;
    const runtimeStyle = document.createElement('style');
    runtimeStyle.dataset.editorViewportRuntime = '';
    let rules = '';
    if (bodyWidthAuthored || bodyHeightAuthored) {
      rules += `body.editor-view{${bodyWidthAuthored ? 'width:auto!important;' : ''}${bodyHeightAuthored ? 'height:auto!important;' : ''}}`;
    }
    const slideDimensions = `${bodyWidthAuthored ? `width:${width}!important;` : ''}${bodyHeightAuthored ? `height:${declaredHeight}!important;` : ''}`;
    if (slideDimensions) rules += `${slideRule}{${slideDimensions}}`;
    if (slideHeightAuthored) {
      if (rules) { runtimeStyle.textContent = rules; document.head.append(runtimeStyle); }
      return;
    }
    runtimeStyle.textContent = rules + `${slideRule}{height:auto!important}`;
    document.head.append(runtimeStyle);
    const naturalHeight = Math.max(slide.scrollHeight, slide.offsetHeight);
    runtimeStyle.textContent = rules + `${slideRule}{height:${generatedSlideHeight(naturalHeight, baselineHeight)}px!important}`;
  }
  function generatedSlideHeight(naturalHeight, baselineHeight) {
    return Math.min(5000, Math.max(baselineHeight, naturalHeight));
  }
  function fitSlideScale(widthScale, heightScale, allPages, tallSlide, presenting) {
    const fitScale = Math.min(widthScale, allPages ? 1 : tallSlide && !presenting ? Infinity : heightScale, presenting ? Infinity : 1.25);
    return Number.isFinite(fitScale) && fitScale > 0 ? fitScale : .15;
  }
  function captureCanvasScroll(canvas) {
    return { top:canvas?.scrollTop || 0, left:canvas?.scrollLeft || 0 };
  }
  function restoreCanvasScroll(canvas, position) {
    if (!canvas || !position) return;
    canvas.scrollTop = position.top;
    canvas.scrollLeft = position.left;
  }
  prepareGeneratedSingleSlide();
  const pageParent = pages[0]?.parentElement;
  if (editorView && pageParent && pageParent !== sourceRoot && pages.every(page => page.parentElement === pageParent) && !pageParent.closest('.deck')) pageParent.classList.add('deck');
  const select = document.querySelector('#slide-select');
  const previous = document.querySelector('#previous');
  const next = document.querySelector('#next');
  const overview = document.querySelector('#overview');
  const status = document.querySelector('#page-status');
  const pageNav = document.querySelector('.canvas-page-navigation');
  const zoomOutput = document.querySelector('#zoom-level');
  const sidebar = document.querySelector('.page-sidebar');
  let current = 0;
  let allPages = false;
  let relativeZoom = 1;
  let zoomMode = false, zoomDrag = null;
  let presentationState = null;
  const editorProjection = '.image-style-frame,.image-crop-scene,.image-rotation-overlay,.line-style-overlay,.line-style-hit,.line-style-selection,.line-style-point,.layout-style-box,.layout-selection-union,.layout-style-marquee,.layout-snap-guide,.layout-spacing-guide,.comment-pin,.comment-marker,.element-tool-preview,[data-comment-ui],[data-tool-mode-ui],[data-image-crop-ui],[data-line-style-ui],[data-layout-ui]';
  const stableLoopTimes = new WeakMap();
  const effectsByTarget = new WeakMap();
  const authorPausedEffects = new WeakSet();
  const sourcePageFor = target => editorView && pages.find(page => target === page || page.contains(target));
  const isSourceEffect = (page, effect) => {
    const target = effect.effect?.target;
    return !!target && (target === page || page.contains(target)) && !target.closest?.(editorProjection);
  };
  const cssAnimations = target => (target.getAnimations?.() || []).filter(effect => effect.constructor?.name === 'CSSAnimation');
  const pageAnimations = page => page.getAnimations?.({subtree:true}) || [];
  function authoredEffectMap(target) {
    let effects = effectsByTarget.get(target);
    if (!effects) effectsByTarget.set(target, effects = new Map());
    for (const [key, effect] of effects) if (effect.playState === 'idle' || effect.effect?.target !== target) effects.delete(key);
    return effects;
  }
  const animationKey = (target, effect) => {
    const name = effect.animationName || '';
    return `${name}:${cssAnimations(target).filter(item => item.animationName === name).indexOf(effect)}`;
  };
  function rememberAuthoredEffect(target, effect) {
    if (effect.constructor?.name !== 'CSSAnimation') return;
    const index = cssAnimations(target).filter(item => item.animationName === effect.animationName).indexOf(effect);
    if (index < 0) return;
    authoredEffectMap(target).set(`${effect.animationName || ''}:${index}`, effect);
  }
  const authorPaused = (target, effect) => {
    const states = getComputedStyle(target).animationPlayState.split(',').map(value => value.trim());
    const index = cssAnimations(target).indexOf(effect);
    return states[index % states.length] === 'paused';
  };
  function settleAuthoredPage(page) {
    if (!editorView || !page) return;
    let refreshImages = false;
    for (const effect of pageAnimations(page)) {
      if (!isSourceEffect(page, effect)) continue;
      const kind = effect.constructor?.name;
      if (kind !== 'CSSAnimation' && kind !== 'CSSTransition') continue;
      const target = effect.effect?.target;
      refreshImages ||= target.localName === 'img';
      if (kind === 'CSSAnimation') {
        rememberAuthoredEffect(target, effect);
        if (authorPaused(target, effect)) { authorPausedEffects.add(effect); continue; }
        if (authorPausedEffects.has(effect)) continue;
        const key = animationKey(target, effect);
        let times = stableLoopTimes.get(target);
        if (!times) stableLoopTimes.set(target, times = new Map());
        const timing = effect.effect?.getComputedTiming?.();
        if (!Number.isFinite(timing?.endTime)) {
          if (!times.has(key)) times.set(key, effect.currentTime);
          else if (effect.currentTime !== times.get(key)) effect.currentTime = times.get(key);
        }
        try {
          if (Number.isFinite(timing?.endTime) && timing.endTime > 0) effect.finish();
          else effect.pause();
        } catch (error) { if (error.name !== 'InvalidStateError') throw error; }
      } else {
        try { effect.finish(); } catch (error) { if (error.name !== 'InvalidStateError') throw error; }
      }
    }
    if (refreshImages) window.naiImageEditor?.refreshAfterAnimation?.();
  }
  function replayAuthoredPage(page) {
    if (!editorView || !page) return;
    for (const effect of pageAnimations(page)) {
      if (isSourceEffect(page, effect) && effect.constructor?.name === 'CSSAnimation') rememberAuthoredEffect(effect.effect.target, effect);
    }
    for (const target of [page, ...(page.querySelectorAll?.('*') || [])]) {
      const effects = authoredEffectMap(target);
      if (!effects.size || (target !== page && !page.contains(target)) || target.closest?.(editorProjection)) continue;
      const names = getComputedStyle(target).animationName.split(',').map(name => name.trim());
      for (const [key, effect] of effects) {
        if (!names.includes(effect.animationName) || authorPausedEffects.has(effect) || authorPaused(target, effect)) {
          if (!names.includes(effect.animationName) || effect.playState === 'idle') effects.delete(key);
          continue;
        }
        const timing = effect.effect?.getComputedTiming?.();
        if (!Number.isFinite(timing?.endTime)) {
          let times = stableLoopTimes.get(target);
          if (!times) stableLoopTimes.set(target, times = new Map());
          if (!times.has(key)) times.set(key, effect.currentTime);
        }
        try {
          effect.currentTime = 0;
          effect.play();
          if (target.localName === 'img') window.naiImageEditor?.previewMotion?.(target, effect);
        } catch (error) { if (error.name !== 'InvalidStateError') throw error; }
      }
    }
  }
  function pauseAuthoredPage(page) {
    if (!editorView || !page) return;
    for (const target of [page, ...(page.querySelectorAll?.('*') || [])]) {
      if (target !== page && (!page.contains(target) || target.closest?.(editorProjection))) continue;
      for (const effect of authoredEffectMap(target).values()) {
        const timing = effect.effect?.getComputedTiming?.();
        if (!authorPausedEffects.has(effect) && !Number.isFinite(timing?.endTime)) effect.pause();
      }
    }
  }
  function settleAuthoredDocument() {
    if (!editorView) return;
    for (const page of pages) settleAuthoredPage(page);
  }
  if (editorView) {
    settleAuthoredDocument();
    for (const type of ['animationstart', 'transitionrun']) sourceRoot.addEventListener(type, event => {
      if (presentationState) return;
      const page = sourcePageFor(event.target);
      if (page) settleAuthoredPage(page);
    }, true);
  }
  const zoomMarquee = document.createElement('div');
  zoomMarquee.className = 'canvas-zoom-marquee';
  zoomMarquee.dataset.toolModeUi = '';
  zoomMarquee.dataset.commentUi = '';
  zoomMarquee.hidden = true;
  document.body.append(zoomMarquee);
  const presentationExit = document.createElement('button');
  presentationExit.id = 'presentation-exit';
  presentationExit.type = 'button';
  presentationExit.textContent = '×';
  presentationExit.setAttribute('aria-label', '프레젠테이션 종료');
  presentationExit.hidden = true;
  document.body.append(presentationExit);
  let presentationExitTimer = null;
  let lastMousePosition = null;
  const clearPresentationExitTimer = () => {
    if (presentationExitTimer !== null) clearTimeout(presentationExitTimer);
    presentationExitTimer = null;
  };
  const hidePresentationExit = () => {
    clearPresentationExitTimer();
    if (!presentationState || presentationExit.matches(':hover') || presentationExit.matches(':focus')) return;
    presentationExit.classList.add('is-hidden');
  };
  const schedulePresentationExitHide = () => {
    clearPresentationExitTimer();
    if (!presentationState || presentationExit.matches(':hover') || presentationExit.matches(':focus')) return;
    presentationExitTimer = setTimeout(hidePresentationExit, 3000);
  };
  const revealPresentationExit = () => {
    if (!presentationState) return;
    presentationExit.classList.remove('is-hidden');
    schedulePresentationExitHide();
  };
  presentationExit.addEventListener('pointerenter', clearPresentationExitTimer);
  presentationExit.addEventListener('pointerleave', schedulePresentationExitHide);
presentationExit.addEventListener('focus', () => {
  clearPresentationExitTimer();
  presentationExit.classList.remove('is-hidden');
});
  presentationExit.addEventListener('blur', schedulePresentationExitHide);

  function isZoomBlocked() {
    let parentBlocked = false;
    try { parentBlocked = !!(window.parent?.naiWorkspaceExporting || window.parent?.naiCommentBusy || window.parent?.document.querySelector('dialog[open],.comment-compose:not([hidden])')); } catch {}
    return !!(document.querySelector('[data-export-ui-hidden],dialog[open]') || window.naiWorkspaceExporting || window.naiCommentBusy || parentBlocked || window.naiEditHistory?.isBusy);
  }

  pages.forEach((page, index) => {
    const option = document.createElement('option');
    option.value = index;
    option.textContent = `${String(index + 1).padStart(2, '0')} · ${page.dataset.title || page.getAttribute('aria-label') || `Page ${index + 1}`}`;
    select.append(option);
  });

  function resize() {
    if (isZoomBlocked()) return;
    const slide = pages[current]?.querySelector('.slide') || pages[0].querySelector('.slide');
    const editorView = document.body.classList.contains('editor-view');
    const size = getComputedStyle(slide);
    const width = editorView ? (slide.offsetWidth || parseFloat(size.width)) : parseFloat(size.width);
    const height = editorView ? (slide.offsetHeight || parseFloat(size.height)) : parseFloat(size.height);
    let widestPage = width;
    if (editorView) {
      for (const page of pages) {
        const pageSlide = page.querySelector('.slide');
        if (!pageSlide) continue;
        const pageStyle = getComputedStyle(pageSlide);
        const pageWidth = pageSlide.offsetWidth || parseFloat(pageStyle.width);
        const pageHeight = pageSlide.offsetHeight || parseFloat(pageStyle.height);
        if (!(pageWidth > 0 && pageHeight > 0)) continue;
        page.style?.setProperty('--page-width', `${pageWidth}px`);
        page.style?.setProperty('--page-height', `${pageHeight}px`);
        widestPage = Math.max(widestPage, pageWidth);
      }
    }
    const tallSingleSlide = editorView && !allPages && height >= width * 1.8;
    document.body.classList.toggle('tall-slide-view', tallSingleSlide && !presentationState);
    document.documentElement.style.setProperty('--editor-slide-width', `${width}px`);
    document.documentElement.style.setProperty('--editor-slide-height', `${height}px`);
    const canvas = editorView ? document.querySelector('.document-canvas') : null;
    const deck = editorView ? canvas?.querySelector('.deck') : null;
    const viewport = canvas || document.documentElement;
    const margin = editorView ? 32 : 240;
    const style = editorView ? getComputedStyle(canvas) : null;
    const availableWidth = viewport.clientWidth - (style ? parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) : (viewport.clientWidth < 650 ? 24 : 64));
    const widthScale = availableWidth / (allPages ? widestPage : width);
    const heightScale = ((deck?.clientHeight || viewport.clientHeight) - (editorView ? 0 : margin)) / height;
    const fitScale = fitSlideScale(widthScale, heightScale, allPages, tallSingleSlide, !!presentationState);
    const scale = fitScale * relativeZoom;
    document.documentElement.style.setProperty('--scale', scale);
    if (zoomOutput) zoomOutput.value = `${Math.round(relativeZoom * 100)}%`;
    window.dispatchEvent(new CustomEvent('nai-layout-change', { detail:{ viewportOnly:true } }));
  }

  function show(index, scroll = true) {
    const nextPage = Math.max(0, Math.min(pages.length - 1, index));
    if (nextPage !== current) {
      if (presentationState) {
        window.naiImageEditor?.endPreviewMotion?.();
        pauseAuthoredPage(pages[current]);
      }
      window.naiElementTools?.cancelPending?.();
      window.naiTextStyleEditor?.close?.();
      window.naiImageEditor?.close?.();
      window.naiLineEditor?.close?.();
      window.naiLayoutEditor?.close?.();
      document.querySelector('[data-background-close]')?.click();
    }
    current = nextPage;
    pages.forEach((page, i) => {
      page.classList.toggle('active', i === current);
      page.setAttribute('aria-hidden', String(!allPages && i !== current));
    });
    resize();
    if (editorView) {
      if (presentationState) replayAuthoredPage(pages[current]);
      else settleAuthoredPage(pages[current]);
    }
    select.value = current;
    previous.disabled = current === 0;
    next.disabled = current === pages.length - 1;
    previous.hidden = current === 0;
    next.hidden = current === pages.length - 1;
    if (pageNav) pageNav.hidden = pages.length < 2;
    status.textContent = `${String(current + 1).padStart(2, '0')} / ${pages.length}`;
    window.dispatchEvent(new Event('nai-page-change'));
    history.replaceState(null, '', `#slide-${current + 1}`);
    if (allPages && scroll) pages[current].scrollIntoView({ block: 'center' });
  }

  function readHash() {
    const match = location.hash.match(/^#slide-(\d+)$/);
    show(match ? Number(match[1]) - 1 : current);
  }

  previous.addEventListener('click', () => show(current - 1));
  next.addEventListener('click', () => show(current + 1));
  select.addEventListener('change', () => show(Number(select.value)));
  overview.addEventListener('click', () => {
    allPages = !allPages;
    document.body.classList.toggle('all-pages', allPages);
    overview.setAttribute('aria-pressed', String(allPages));
    const label = allPages ? '한 장씩 보기' : '전체 보기';
    overview.setAttribute('aria-label', label);
    overview.title = label;
    resize();
    show(current);
  });
  const editableTarget = target => !!(target?.isContentEditable || target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'));
  const presentationBlocked = () => {
    let parentBlocked = false;
    try { parentBlocked = !!(window.parent?.naiWorkspaceExporting || window.parent?.naiCommentBusy || window.parent?.document.querySelector('dialog[open],.comment-compose:not([hidden])')); } catch { parentBlocked = true; }
    return !!(window.naiEditHistory?.isBusy || window.naiWorkspaceExporting || window.naiCommentBusy || window.naiImageEditor?.isCropping || zoomMode || zoomDrag || pan || document.documentElement.dataset.elementTool || document.documentElement.classList.contains('nai-comment-cursor') || document.querySelector('dialog[open]') || parentBlocked);
  };
  const preparePresentation = () => {
    if (presentationState || presentationBlocked() || editableTarget(document.activeElement)) return false;
    presentationState = { allPages, relativeZoom, activeElement:document.activeElement, bodyTabIndex:document.body.getAttribute('tabindex'), canvasScroll:captureCanvasScroll(document.querySelector('.document-canvas')) };
    settleAuthoredDocument();
    allPages = false;
    document.body.classList.remove('all-pages');
    document.body.classList.add('presentation-mode');
    presentationExit.hidden = false;
    presentationExit.classList.add('is-hidden');
    lastMousePosition = null;
    overview.setAttribute('aria-pressed', 'false');
    overview.setAttribute('aria-label', '전체 보기');
    overview.title = '전체 보기';
    relativeZoom = 1;
    resize();
    replayAuthoredPage(pages[current]);
    document.body.tabIndex = -1;
    document.body.focus?.({preventScroll:true});
    return true;
  };
  const restorePresentation = () => {
    if (!presentationState) return;
    const state = presentationState;
    clearPresentationExitTimer();
    window.naiImageEditor?.endPreviewMotion?.();
    for (const page of pages) pauseAuthoredPage(page);
    presentationState = null;
    document.body.classList.remove('presentation-mode');
    presentationExit.hidden = true;
    presentationExit.classList.remove('is-hidden');
    if (state.bodyTabIndex === null) document.body.removeAttribute('tabindex');
    else document.body.setAttribute('tabindex', state.bodyTabIndex);
    allPages = state.allPages;
    document.body.classList.toggle('all-pages', allPages);
    overview.setAttribute('aria-pressed', String(allPages));
    const label = allPages ? '한 장씩 보기' : '전체 보기';
    overview.setAttribute('aria-label', label);
    overview.title = label;
    relativeZoom = state.relativeZoom;
    resize();
    settleAuthoredDocument();
    if (state.activeElement?.isConnected) state.activeElement.focus?.({preventScroll:true});
    restoreCanvasScroll(document.querySelector('.document-canvas'), state.canvasScroll);
  };
  const presentationKey = event => {
    const target = event.target?.closest?.('#presentation-exit') ? null : event.target;
    if (!presentationState || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat || editableTarget(target) || target?.closest?.('a,button,[tabindex]:not([tabindex="-1"]),audio,video,[contenteditable]') || presentationBlocked()) return false;
    const destination = event.key === 'ArrowRight' ? current + 1 : event.key === 'ArrowLeft' ? current - 1 : null;
    if (destination === null || destination < 0 || destination >= pages.length) return false;
    event.preventDefault();
    show(destination);
    return true;
  };
  document.addEventListener('keydown', event => {
    if (!presentationState) return;
    if (event.key === 'Escape') {
      let nativeFullscreen = false;
      try { nativeFullscreen = window.parent.document.fullscreenElement === window.frameElement; } catch {}
      if (!nativeFullscreen) {
        event.preventDefault();
        window.parent.naiWorkspaceExitPresentation?.();
      }
      event.stopImmediatePropagation();
      return;
    }
    presentationKey(event);
    event.stopImmediatePropagation();
  }, true);
  ['keyup','pointerdown','pointermove','pointerup','pointercancel'].forEach(type => document.addEventListener(type, event => {
    if (presentationState) {
      if (type === 'pointermove' && event.isTrusted && event.pointerType === 'mouse') {
        const position = `${event.clientX}:${event.clientY}`;
        if (position !== lastMousePosition) {
          lastMousePosition = position;
          revealPresentationExit();
        }
      } else if (type === 'pointerdown' && event.pointerType === 'touch') revealPresentationExit();
      event.stopImmediatePropagation();
    }
  }, true));
  document.addEventListener('click', event => {
    if (!presentationState) return;
    if (event.target?.closest?.('#presentation-exit')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      window.parent.naiWorkspaceExitPresentation?.();
      return;
    }
    event.stopImmediatePropagation();
  }, true);
  const setZoom = (next, anchor = null) => {
    if (isZoomBlocked()) return;
    const oldScale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scale')) || 1;
    const rect = canvas?.getBoundingClientRect();
    const slide = pages[current]?.querySelector('.slide');
    const slideRect = slide?.getBoundingClientRect();
    const anchorContent = anchor && rect && slideRect ? {
      x: (anchor.x - slideRect.left) / oldScale,
      y: (anchor.y - slideRect.top) / oldScale,
      viewportX: (anchor.targetX ?? anchor.x) - rect.left,
      viewportY: (anchor.targetY ?? anchor.y) - rect.top
    } : null;
    relativeZoom = Math.max(.2, Math.min(3, next));
    resize();
    if (anchorContent && canvas) {
      const newScale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scale')) || oldScale;
      const newRect = canvas.getBoundingClientRect();
      const newSlideRect = slide.getBoundingClientRect();
      canvas.scrollLeft = canvas.scrollLeft + newSlideRect.left - newRect.left + anchorContent.x * newScale - anchorContent.viewportX;
      canvas.scrollTop = canvas.scrollTop + newSlideRect.top - newRect.top + anchorContent.y * newScale - anchorContent.viewportY;
    }
  };
  document.querySelectorAll('[data-zoom]').forEach(button => button.addEventListener('click', event => {
    if (document.querySelector('[data-export-ui-hidden]') || window.naiEditHistory?.isBusy) return;
    const rect = canvas?.getBoundingClientRect();
    const style = canvas && getComputedStyle(canvas);
    const paddingLeft = parseFloat(style?.paddingLeft) || 0, paddingRight = parseFloat(style?.paddingRight) || 0;
    const paddingTop = parseFloat(style?.paddingTop) || 0, paddingBottom = parseFloat(style?.paddingBottom) || 0;
    setZoom(relativeZoom + (button.dataset.zoom === 'in' ? .1 : -.1), rect && { x:rect.left + paddingLeft + (canvas.clientWidth-paddingLeft-paddingRight)/2, y:rect.top + paddingTop + (canvas.clientHeight-paddingTop-paddingBottom)/2 });
    event.stopPropagation();
  }));
  const workArea = () => {
    if (!canvas) return null;
    const rect=canvas.getBoundingClientRect(), style=getComputedStyle(canvas);
    const left=rect.left+canvas.clientLeft+(parseFloat(style.paddingLeft)||0);
    const top=rect.top+canvas.clientTop+(parseFloat(style.paddingTop)||0);
    const right=rect.left+canvas.clientLeft+canvas.clientWidth-(parseFloat(style.paddingRight)||0);
    const bottom=rect.top+canvas.clientTop+canvas.clientHeight-(parseFloat(style.paddingBottom)||0);
    return {left,top,right,bottom,width:Math.max(0,right-left),height:Math.max(0,bottom-top)};
  };
  const setZoomMode = active => {
    if (active) {
      if (document.querySelector('[data-export-ui-hidden],dialog[open]') || window.naiWorkspaceExporting || window.naiCommentBusy || window.naiImageEditor?.isCropping) return false;
      const root=document.documentElement;
      if (root.classList.contains('nai-comment-cursor')) window.naiComments?.cancel?.();
      if (window.naiEditHistory?.isBusy || window.parent?.naiWorkspaceExporting || window.parent?.naiCommentBusy) return false;
      if (root.dataset.elementTool) document.querySelector('#nai-select-tool')?.click();
      if (isZoomBlocked()) return false;
      window.naiTextStyleEditor?.close?.(); window.naiImageEditor?.close?.(); window.naiLineEditor?.close?.(); window.naiLayoutEditor?.close?.();
      document.querySelector('[data-background-close]')?.click();
    }
    zoomMode=!!active;
    if (zoomMode) {
      document.documentElement.dataset.canvasZoomMode='true';
      if (document.activeElement!==document.body) document.activeElement?.blur?.();
      document.body.tabIndex=-1; document.body.focus?.({preventScroll:true});
    }
    else delete document.documentElement.dataset.canvasZoomMode;
    return true;
  };
  const cancelZoomDrag = event => {
    if (!zoomDrag || (event?.pointerId != null && zoomDrag.id!==event.pointerId)) return;
    try { if (canvas?.hasPointerCapture?.(zoomDrag.id)) canvas.releasePointerCapture?.(zoomDrag.id); } catch {}
    zoomDrag=null; zoomMarquee.hidden=true;
    delete document.documentElement.dataset.canvasZoomDragging;
    suppressClick=true;
    window.naiEditHistory?.setBusy('canvas-region-zoom',false);
  };
  const updateZoomDrag = event => {
    if (!zoomDrag || zoomDrag.id!==event.pointerId) return;
    const area=workArea(); if (!area) return;
    const x=Math.max(area.left,Math.min(area.right,event.clientX)), y=Math.max(area.top,Math.min(area.bottom,event.clientY));
    const left=Math.min(zoomDrag.x,x), top=Math.min(zoomDrag.y,y), width=Math.abs(x-zoomDrag.x), height=Math.abs(y-zoomDrag.y);
    Object.assign(zoomMarquee.style,{left:`${left}px`,top:`${top}px`,width:`${width}px`,height:`${height}px`});
    zoomMarquee.hidden=width<4||height<4;
  };
  const finishZoomDrag = (event, cancelled=false) => {
    if (!zoomDrag || (event?.pointerId != null && zoomDrag.id!==event.pointerId)) return;
    const drag=zoomDrag, endX=drag.lastX, endY=drag.lastY, area=workArea();
    try { if (canvas?.hasPointerCapture?.(drag.id)) canvas.releasePointerCapture?.(drag.id); } catch {}
    zoomDrag=null; zoomMarquee.hidden=true;
    delete document.documentElement.dataset.canvasZoomDragging;
    suppressClick=true;
    window.naiEditHistory?.setBusy('canvas-region-zoom',false);
    if (cancelled || !area || isZoomBlocked()) return;
    const left=Math.min(drag.x,endX), top=Math.min(drag.y,endY), width=Math.abs(endX-drag.x), height=Math.abs(endY-drag.y);
    if (width<8||height<8) return;
    const factor=Math.min(area.width/width,area.height/height);
    const centerX=(left+width/2), centerY=(top+height/2);
    setZoom(relativeZoom*factor,{x:centerX,y:centerY,targetX:(area.left+area.right)/2,targetY:(area.top+area.bottom)/2});
  };
  const shortcutEditable = target => !!(target?.isContentEditable || target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'));
  const handleZoomShortcut = event => {
    if (!event || event.defaultPrevented || presentationState) return false;
    const code=event.code||'', key=event.key||'';
    if ((event.ctrlKey||event.metaKey) && !event.altKey) {
      const direction=(key==='+'||key==='='||code==='Equal'||code==='NumpadAdd')?1:(key==='-'||code==='Minus'||code==='NumpadSubtract')?-1:0;
      if (!direction) return false;
      event.preventDefault?.();
      if (!isZoomBlocked()) {
        const area=workArea(), anchor=area?{x:(area.left+area.right)/2,y:(area.top+area.bottom)/2}:null;
        setZoom(relativeZoom+direction*.1,anchor);
      }
      return true;
    }
    if (shortcutEditable(event.target)) return false;
    if (event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.repeat) return false;
    if (code==='KeyZ'||['z','Z','ㅋ'].includes(key)) {
      if (zoomMode) { event.preventDefault?.(); return true; }
      if (!setZoomMode(true)) return false;
      event.preventDefault?.();
      return true;
    }
    return false;
  };
  window.naiDeckControls={handleShortcut:handleZoomShortcut,cancelZoomMode(){cancelZoomDrag(null);setZoomMode(false);},preparePresentation,restorePresentation,handlePresentationKey:presentationKey,get isZoomMode(){return zoomMode;},get isPresenting(){return !!presentationState;}};
  document.addEventListener('keydown',event=>{
    if (handleZoomShortcut(event)) event.stopImmediatePropagation();
    else if (event.key==='Escape' && (zoomMode||zoomDrag)) { cancelZoomDrag(event); setZoomMode(false); event.preventDefault(); event.stopImmediatePropagation(); }
  },true);
  document.addEventListener('pointerdown',event=>{
    if (!zoomMode||spaceHeld||event.defaultPrevented||event.button!==0||isZoomBlocked()||!canvas?.contains(event.target)) return;
    if (event.target?.closest?.('[data-tool-mode-ui],.page-sidebar,.canvas-page-navigation,.canvas-zoom,.editor-toolbar,.history-controls,.selection-options,.text-style-panel,.image-style-panel,.line-style-panel,.background-style-panel')) return;
    const area=workArea(); if (!area||event.clientX<area.left||event.clientX>area.right||event.clientY<area.top||event.clientY>area.bottom) return;
    zoomDrag={id:event.pointerId,x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY};
    zoomMarquee.hidden=true; document.documentElement.dataset.canvasZoomDragging='true'; canvas.setPointerCapture?.(event.pointerId); window.naiEditHistory?.setBusy('canvas-region-zoom',true);
    event.preventDefault(); event.stopImmediatePropagation();
  },true);
  document.addEventListener('pointermove',event=>{
    if (!zoomDrag||zoomDrag.id!==event.pointerId) return;
    const area=workArea();
    zoomDrag.lastX=Math.max(area.left,Math.min(area.right,event.clientX)); zoomDrag.lastY=Math.max(area.top,Math.min(area.bottom,event.clientY));
    updateZoomDrag({pointerId:event.pointerId,clientX:zoomDrag.lastX,clientY:zoomDrag.lastY});
    event.preventDefault(); event.stopImmediatePropagation();
  },true);
  document.addEventListener('pointerup',event=>{if(!zoomDrag||zoomDrag.id!==event.pointerId)return;finishZoomDrag(event,false);event.preventDefault();event.stopImmediatePropagation();},true);
  document.addEventListener('pointercancel',event=>{if(!zoomDrag||zoomDrag.id!==event.pointerId)return;finishZoomDrag(event,true);event.preventDefault();event.stopImmediatePropagation();},true);
  document.addEventListener('lostpointercapture',event=>{if(!zoomDrag||zoomDrag.id!==event.pointerId)return;finishZoomDrag(event,true);},true);
  const chromePointer = target => target?.closest?.('.canvas-zoom,#page-sidebar-toggle,.history-controls,.selection-options');
  document.querySelector('#page-sidebar-toggle')?.addEventListener('click', event => {
    sidebar?.classList.toggle('collapsed');
    const expanded = !sidebar?.classList.contains('collapsed');
    document.body.classList.toggle('page-sidebar-collapsed', !expanded);
    event.currentTarget.setAttribute('aria-expanded', String(expanded));
    event.currentTarget.setAttribute('aria-label', expanded ? '페이지 목록 접기' : '페이지 목록 펼치기');
    event.currentTarget.title = expanded ? '페이지 목록 접기' : '페이지 목록 펼치기';
    event.currentTarget.textContent = expanded ? '‹' : '›';
    resize();
    event.stopPropagation();
  });
  document.querySelector('#print').addEventListener('click', () => window.print());
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || presentationState) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
    const destinations = { ArrowRight: current + 1, ArrowLeft: current - 1, PageDown: current + 1, PageUp: current - 1, Home: 0, End: pages.length - 1 };
    if (Object.hasOwn(destinations, event.key)) {
      event.preventDefault();
      show(destinations[event.key]);
    }
  });
  window.addEventListener('hashchange', readHash);
  window.addEventListener('resize', resize);
  const canvas = document.querySelector('.document-canvas');
  let layoutQueued = false;
  canvas?.addEventListener('scroll', () => {
    if (layoutQueued) return;
    layoutQueued = true;
    requestAnimationFrame(() => { layoutQueued = false; window.dispatchEvent(new CustomEvent('nai-layout-change', { detail:{ viewportOnly:true } })); });
  }, { passive:true });
  canvas?.addEventListener('wheel', event => {
    if (presentationState) return;
    if (!(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    setZoom(relativeZoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1), { x:event.clientX, y:event.clientY });
  }, { passive:false });
  let spaceHeld = false, pan = null, suppressClick = false;
  const isUiTarget = target => target?.closest?.('[data-tool-mode-ui],button,input,select,textarea,a,[contenteditable],.page-sidebar,.canvas-page-navigation,.canvas-zoom,.editor-toolbar,.history-controls,.selection-options');
  document.addEventListener('keydown', event => {
    if (presentationState) return;
    if (event.code !== 'Space' || event.repeat || event.target?.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(event.target?.tagName)) return;
    spaceHeld = true;
    if (!isUiTarget(event.target)) event.preventDefault();
  });
  document.addEventListener('keyup', event => { if (event.code === 'Space') spaceHeld = false; });
  document.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (chromePointer(event.target)) { event.stopImmediatePropagation(); return; }
    if (!spaceHeld || !canvas?.contains(event.target) || event.button !== 0 || isUiTarget(event.target) || window.naiEditHistory?.isBusy) return;
    pan = { id:event.pointerId, x:event.clientX, y:event.clientY, left:canvas.scrollLeft, top:canvas.scrollTop, moved:false };
    canvas.setPointerCapture(event.pointerId);
    window.naiEditHistory?.setBusy('canvas-pan', true);
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  document.addEventListener('pointermove', event => {
    if (!pan || pan.id !== event.pointerId) return;
    if (Math.abs(event.clientX-pan.x)+Math.abs(event.clientY-pan.y)>2) pan.moved = true;
    canvas.scrollLeft = pan.left + pan.x - event.clientX;
    canvas.scrollTop = pan.top + pan.y - event.clientY;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  const finishPan = event => {
    if (!pan || (event.pointerId != null && pan.id !== event.pointerId)) return;
    suppressClick = pan.moved; pan = null;
    window.naiEditHistory?.setBusy('canvas-pan', false);
  };
  document.addEventListener('pointerup', event => { if (!pan || pan.id !== event.pointerId) return; finishPan(event); event.stopImmediatePropagation(); }, true);
  document.addEventListener('pointercancel', event => { if (!pan || pan.id !== event.pointerId) return; finishPan(event); event.stopImmediatePropagation(); }, true);
  window.addEventListener('blur', () => { spaceHeld = false; finishPan({}); cancelZoomDrag(null); setZoomMode(false); });
  document.addEventListener('click', event => {
    const target=event.target?.closest?event.target:event.target?.parentElement;
    if (!suppressClick && !(zoomMode&&canvas?.contains(target)&&!target?.closest?.('.canvas-zoom,.page-sidebar,.canvas-page-navigation,.editor-toolbar,.history-controls,.selection-options'))) return;
    suppressClick = false; event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  let scrollQueued = false;
  (canvas || window).addEventListener('scroll', () => {
    if (!allPages || scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      if (!allPages) return;
      const distances = pages.map(page => {
        const rect = page.getBoundingClientRect();
        return Math.abs(rect.top + rect.height / 2 - innerHeight / 2);
      });
      const closest = distances.indexOf(Math.min(...distances));
      if (closest !== current) show(closest, false);
    });
  }, { passive: true });
  resize();
  readHash();
})();

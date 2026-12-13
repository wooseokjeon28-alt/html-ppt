(() => {
  if (!document.body.classList.contains('editor-view') || window.__naiExportRender) return;
  const pages = [...document.querySelectorAll('.document-canvas .page')];
  const list = document.querySelector('#page-thumbnails');
  const select = document.querySelector('#slide-select');
  if (!list || !select) return;
  const sidebar = document.querySelector('.page-sidebar');
  let language = 'en';
  try {
    const preference = localStorage.getItem('slideform.language');
    language = (preference && preference !== 'system' ? preference : navigator.language || 'en').toLowerCase().startsWith('ko') ? 'ko' : 'en';
  } catch { language = (navigator.language || 'en').toLowerCase().startsWith('ko') ? 'ko' : 'en'; }
  const text = language === 'ko'
    ? { add:'빈 페이지 추가', page:'페이지', delete:'페이지 삭제', confirm:'이 페이지를 삭제할까요?', cancel:'취소', confirmDelete:'삭제', stale:'최신 문서를 불러온 뒤 다시 시도해 주세요.', comments:'코멘트가 있는 페이지는 삭제할 수 없습니다.', last:'마지막 페이지는 삭제할 수 없습니다.', saving:'페이지를 저장하는 중…', saved:'페이지를 저장했습니다.', failed:'페이지를 저장하지 못했습니다.' }
    : { add:'Add blank page', page:'Page', delete:'Delete page', confirm:'Delete this page?', cancel:'Cancel', confirmDelete:'Delete', stale:'Reload the latest document, then try again.', comments:'A page with comments cannot be deleted.', last:'The last page cannot be deleted.', saving:'Saving page…', saved:'Page saved.', failed:'Could not save the page.' };
  const normalizeTitle = page => {
    const title = (page.dataset.title || '').trim();
    const heading = (page.querySelector('h1,h2,h3')?.textContent || '').trim();
    const generic = /^(?:page|페이지)(?:\s+\d+)?$/i.test(title);
    const raw = generic ? heading : title || heading;
    return raw.replace(/^\s*\d{1,3}\s*[.·]\s*/, '').trim() || text.page;
  };
  const number = index => String(index + 1).padStart(2, '0');
  const visible = button => {
    const item = button.getBoundingClientRect(), rail = list.getBoundingClientRect();
    return !rail || (item.width > 0 && item.height > 0 && item.bottom > rail.top && item.top < rail.bottom && item.right > rail.left && item.left < rail.right);
  };
  const thumbWidths = new WeakMap();
  let revealActiveThumbnail = () => {};
  const thumbnailObserver = window.IntersectionObserver ? new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting || !visible(entry.target)) return;
      thumbnailObserver.unobserve(entry.target);
      const preview = entry.target.querySelector('.page-thumbnail-preview');
      if (!preview?.querySelector(':scope > *') || thumbWidths.get(preview) !== Math.round(preview.clientWidth)) entry.target.refresh();
    });
  }, { root: list }) : null;
  const items = pages.map((page, index) => {
    const item = document.createElement('li');
    item.dataset.pageIndex = String(index);
    item.dataset.pageId = page.dataset.editorId || '';
    const button = document.createElement('button');
    button.className = 'page-thumbnail';
    button.type = 'button';
    button.setAttribute('aria-label', `${number(index)}. ${normalizeTitle(page)}${language === 'ko' ? ' 선택' : ''}`);
    button.tabIndex = index ? -1 : 0;
    const preview = document.createElement('div');
    preview.className = 'page-thumbnail-preview';
    const label = document.createElement('span');
    label.textContent = `${number(index)}. ${normalizeTitle(page)}`;
    button.pageLabel = label;
    button.append(preview, label);
    button.addEventListener('click', () => { select.value = String(index); select.dispatchEvent(new Event('change', { bubbles: true })); });
    button.draggable = false;
    const remove = document.createElement('button');
    remove.className = 'page-thumbnail-delete';
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `${text.delete} ${number(index)}`);
    remove.hidden = pages.length < 2;
    const confirmation = document.createElement('div');
    confirmation.className = 'page-delete-confirmation';
    confirmation.hidden = true;
    confirmation.setAttribute('role', 'group');
    const question = document.createElement('span');
    question.textContent = text.confirm;
    const cancel = document.createElement('button');
    cancel.type = 'button'; cancel.textContent = text.cancel;
    const confirm = document.createElement('button');
    confirm.type = 'button'; confirm.className = 'page-delete-confirm'; confirm.textContent = text.confirmDelete;
    confirmation.append(question, cancel, confirm);
    item.append(button, remove, confirmation); list.append(item);
    button.refresh = () => {
      const slide = page.querySelector('.slide');
      const clone = slide?.cloneNode(true);
      preview.replaceChildren();
      if (!clone) return;
      const sourceNodes = [slide, ...slide.querySelectorAll('*')];
      const cloneNodes = [clone, ...clone.querySelectorAll('*')];
      cloneNodes.forEach((node, index) => {
        const style = getComputedStyle(sourceNodes[index]);
        node.style.cssText = '';
        for (const property of style) node.style.setProperty(property, style.getPropertyValue(property), style.getPropertyPriority(property));
      });
      const ids = new Map(cloneNodes.filter(node => node.id).map(node => [node.id, `nai-thumb-${index}-${node.id}`]));
      const rewrite = value => value.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g, (match, quote, id) => ids.has(id) ? `url(${quote}#${ids.get(id)}${quote})` : match);
      clone.querySelectorAll('.layout-style-box,.layout-style-marquee,.layout-selection-union,.line-style-hit,.line-style-point,.comment-pin,.comment-marker,.image-style-handle,.image-style-edge,[data-comment-ui]').forEach(node => node.remove());
      [clone, ...clone.querySelectorAll('*')].forEach(node => {
        const selected = node.classList.contains('text-style-active') || node.classList.contains('image-style-active') || node.classList.contains('layout-style-active') || node.getAttribute('data-selected') === 'true';
        if (ids.has(node.id)) node.id = ids.get(node.id);
        node.removeAttribute('contenteditable'); node.removeAttribute('tabindex');
        [...node.attributes].filter(attr => attr.name.startsWith('data-') || attr.name.startsWith('on')).forEach(attr => node.removeAttribute(attr.name));
        [...node.attributes].forEach(attr => {
          if ((attr.name === 'href' || attr.name === 'xlink:href') && attr.value.startsWith('#') && ids.has(attr.value.slice(1))) node.setAttribute(attr.name, `#${ids.get(attr.value.slice(1))}`);
          else if (attr.name === 'aria-labelledby' || attr.name === 'aria-describedby') node.setAttribute(attr.name, attr.value.split(/\s+/).map(id => ids.get(id) || id).join(' '));
        });
        node.style.cssText = rewrite(node.style.cssText);
        if (selected) {
          node.style.setProperty('outline', 'none', 'important'); node.style.removeProperty('outline-offset');
        }
        node.classList.remove('text-style-active','image-style-active','layout-style-active','image-style-frame','image-style-viewport','image-style-handle');
      });
      clone.inert = true;
      clone.setAttribute('aria-hidden', 'true');
      preview.append(clone);
      const slideStyle = getComputedStyle(slide);
      const slideWidth = Number.parseFloat(slideStyle.width) || slide.offsetWidth || 1123;
      const slideHeight = Number.parseFloat(slideStyle.height) || slide.offsetHeight || 794;
      preview.style.aspectRatio = `${slideWidth} / ${slideHeight}`;
      const scale = preview.clientWidth / slideWidth;
      preview.style.height = `${slideHeight * scale}px`;
      preview.style.setProperty('--thumb-scale', String(scale));
      if (preview.clientWidth > 0) thumbWidths.set(preview, Math.round(preview.clientWidth));
      if (page.classList.contains('active')) requestAnimationFrame(() => requestAnimationFrame(revealActiveThumbnail));
    };
    if (page.classList.contains('active')) button.refresh();
    else thumbnailObserver?.observe(button);
    return button;
  });
  const pendingPreviewRefresh = new WeakSet();
  const previewResizer = window.ResizeObserver ? new ResizeObserver(entries => entries.forEach(entry => {
    const button = entry.target.closest('.page-thumbnail');
    const width = Math.round(entry.contentRect.width);
    if (!button || width < 1 || thumbWidths.get(entry.target) === width || !visible(button) || pendingPreviewRefresh.has(entry.target)) return;
    pendingPreviewRefresh.add(entry.target);
    requestAnimationFrame(() => {
      pendingPreviewRefresh.delete(entry.target);
      const currentWidth = Math.round(entry.target.clientWidth);
      if (!button.isConnected || currentWidth < 1 || thumbWidths.get(entry.target) === currentWidth || !visible(button)) return;
      button.refresh();
    });
  })) : null;
  items.forEach(button => previewResizer?.observe(button.querySelector('.page-thumbnail-preview')));
  if (!previewResizer) window.addEventListener('resize', () => items.forEach(button => button.refresh()));
  const addButton = document.createElement('button');
  addButton.id = 'page-add';
  addButton.type = 'button';
  addButton.setAttribute('aria-label', text.add);
  addButton.textContent = '+';
  addButton.title = text.add;
  const status = document.createElement('p');
  status.className = 'page-management-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const addRow = document.createElement('li');
  addRow.className = 'page-add-row';
  addRow.append(addButton);
  list.append(addRow);
  list.after(status);
  revealActiveThumbnail = () => {
    const activeIndex = pages.findIndex(page => page.classList.contains('active'));
    if (activeIndex < 0) return;
    const button = items[activeIndex];
    if (activeIndex === pages.length - 1) list.scrollTop = Math.max(0, list.scrollHeight - list.clientHeight);
    else button.scrollIntoView({ block:'nearest' });
  };
  const editKeys = ['nai-text-styles-2027-v1','nai-text-content-2027-v1','nai-image-styles-2027-v1','nai-background-styles-2027-v1','nai-line-styles-2027-v1','nai-layout-styles-2027-v1','nai-elements-2027-v1','nai-comments-2027-v1'];
  const canonical = value => Array.isArray(value) ? `[${value.map(canonical).join(',')}]` : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
    : JSON.stringify(value);
  const sourceRevision = () => document.querySelector('meta[name="nai-source-revision"]')?.content || '';
  const report = message => { status.textContent = message; };
  let operationBusy = false;
  const preflight = async lock => {
    const id = document.querySelector('meta[name="nai-document-id"]')?.content;
    if (!id) throw new Error(text.stale);
    if (window.naiWorkspaceExporting || window.naiCommentBusy || window.parent?.naiWorkspaceExporting || window.parent?.naiCommentBusy || window.naiCommentHasDraft?.() || window.parent?.naiCommentHasDraft?.() || window.naiEditHistory?.isBusy || document.querySelector('dialog[open], [contenteditable="true"]')) throw new Error(language === 'ko' ? '현재 작업을 마친 뒤 다시 시도해 주세요.' : 'Finish the current edit, then try again.');
    const save = window.parent?.naiWorkspaceHostSave;
    if (typeof save !== 'function') throw new Error(text.stale);
    if (await save.call(window.parent) === false) throw new Error(text.stale);
    lock();
    if (window.naiWorkspacePendingWrites) throw new Error(text.stale);
    const storage = window.localStorage;
    const base = JSON.parse(storage.getItem('nai-edits-file-base-v1') || '{}');
    for (const key of editKeys) {
      const local = JSON.parse(storage.getItem(key) || '{}');
      if (canonical(local) !== canonical(base[key] || {})) throw new Error(text.stale);
    }
    const head = await fetch(`/api/documents/${encodeURIComponent(id)}`, { method:'HEAD', cache:'no-store' });
    if (!head.ok) throw new Error(`${text.stale} (HTTP ${head.status})`);
    const etag = head.headers.get('ETag'), remoteSource = head.headers.get('X-Source-Revision');
    if (!etag || !remoteSource || remoteSource !== sourceRevision()) throw new Error(text.stale);
    const response = await fetch(`/api/documents/${encodeURIComponent(id)}`, { cache:'no-store' });
    if (!response.ok) throw new Error(`${text.stale} (HTTP ${response.status})`);
    if (response.headers.get('ETag') !== etag) throw new Error(text.stale);
    const payload = await response.json();
    if (typeof payload.html !== 'string' || !payload.edits || typeof payload.edits !== 'object') throw new Error(text.stale);
    return { id, payload, etag };
  };
  const stripPageEdits = (edits, page, index) => {
    const slide = page.querySelector('.slide');
    const ids = new Set([...page.querySelectorAll('[data-editor-id],[data-text-style-id],[data-image-style-id],[data-layout-style-id],[data-line-id],[data-added-element-id]')]
      .flatMap(node => ['data-editor-id','data-text-style-id','data-image-style-id','data-layout-style-id','data-line-id','data-added-element-id'].map(name => node.getAttribute(name)).filter(Boolean)));
    if (page.dataset.editorId) ids.add(page.dataset.editorId);
    const scopes = new Set([slide?.dataset.editorId, slide?.dataset.styleScope, slide?.matches('.cover-photo-study') ? 'selected-cover' : null, `deck-${index}`].filter(Boolean));
    const removedElements = Object.entries(edits['nai-elements-2027-v1'] || {}).filter(([, entry]) => entry?.slideId === slide?.dataset.editorId);
    const collectElementIds = node => {
      if (!node || typeof node !== 'object') return;
      if (node.id) ids.add(node.id);
      for (const child of node.children || []) collectElementIds(child);
    };
    for (const [, entry] of removedElements) collectElementIds(entry.node);
    for (const key of ['nai-text-styles-2027-v1','nai-text-content-2027-v1','nai-image-styles-2027-v1','nai-layout-styles-2027-v1']) {
      for (const id of ids) delete edits[key]?.[id];
    }
    for (const id of ids) delete edits['nai-line-styles-2027-v1']?.[id];
    for (const key of Object.keys(edits['nai-line-styles-2027-v1'] || {})) if (ids.has(key.split('|', 1)[0])) delete edits['nai-line-styles-2027-v1'][key];
    for (const id of scopes) delete edits['nai-background-styles-2027-v1']?.[id];
    for (const [id] of removedElements) delete edits['nai-elements-2027-v1'][id];
    const comments = Object.values(edits['nai-comments-2027-v1'] || {});
    if (comments.some(note => note.pageId === page.dataset.editorId || note.pageIndex === index)) throw new Error(text.comments);
  };
  const documentPages = payload => {
    const parsed = new DOMParser().parseFromString(payload.html, 'text/html');
    const root = parsed.querySelector('.document-canvas') || parsed.body || parsed;
    const sourcePages = [...root.querySelectorAll('.page')];
    const currentIds = pages.map(page => page.dataset.editorId || '');
    if (sourcePages.length !== currentIds.length || sourcePages.some((page, index) => (page.dataset.editorId || '') !== currentIds[index]) || sourcePages.some(page => page.parentElement !== sourcePages[0]?.parentElement)) throw new Error(text.stale);
    if (!sourcePages.length || sourcePages.some(page => !page.querySelector('.slide'))) throw new Error(text.stale);
    return { parsed, root, sourcePages };
  };
  const persistPages = async (change, selectedId, selectedIndex, focusId) => {
    if (operationBusy) return false;
    operationBusy = true;
    addButton.disabled = true;
    report(text.saving);
    let heldBusy = false;
    const previousHash = location.hash;
    try {
      const { id, payload, etag } = await preflight(() => {
        window.naiEditHistory?.setBusy('page-management', true);
        heldBusy = true;
      });
      const { parsed, root, sourcePages } = documentPages(payload);
      const edits = JSON.parse(JSON.stringify(payload.edits));
      const changed = change({ parsed, root, sourcePages, edits, selectedId, selectedIndex }) || {};
      const html = `<!doctype html>${parsed.documentElement.outerHTML}`;
      const targetId = changed.selectedId || selectedId;
      const foundIndex = targetId ? sourcePages.findIndex(page => page.dataset.editorId === targetId) : -1;
      const index = Math.max(0, Math.min(foundIndex >= 0 ? foundIndex : selectedIndex, sourcePages.length - 1));
      history.replaceState(null, '', `#slide-${index + 1}`);
      const body = { html };
      if (canonical(payload.edits) !== canonical(edits)) body.edits = edits;
      const response = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
        method:'PUT',
        headers:{ 'Content-Type':'application/json', 'If-Match':etag },
        body:JSON.stringify(body)
      });
      if (response.status === 409) throw new Error(text.stale);
      if (!response.ok) throw new Error((await response.text()).slice(0, 240) || text.failed);
      report(text.saved);
      if (focusId) try { sessionStorage.setItem(`nai-page-focus:${id}`, focusId); } catch {}
      location.reload();
      return true;
    } catch (error) {
      history.replaceState(null, '', previousHash || location.pathname + location.search);
      report(error.message || text.failed);
      return false;
    } finally {
      if (heldBusy) window.naiEditHistory?.setBusy('page-management', false);
      operationBusy = false;
      addButton.disabled = false;
    }
  };
  window.naiWorkspaceResizePages = size => {
    const scope = size?.scope;
    if (scope !== undefined && scope !== 'current' && scope !== 'all') return Promise.resolve(false);
    const presetId = size?.presetId;
    if (presetId != null && (typeof presetId !== 'string' || !/^[a-z0-9-]{1,64}$/.test(presetId))) return Promise.resolve(false);
    const cssLength = value => typeof value === 'string' && /^(?:\d+(?:\.\d+)?)(?:px|mm)$/.test(value) ? value : '';
    const width = cssLength(size?.width), height = cssLength(size?.height);
    const pixels = value => Number.parseFloat(value) * (value.endsWith('mm') ? 96 / 25.4 : 1);
    if (!width || !height || pixels(width) < 1 || pixels(height) < 1 || pixels(width) > 5000 || pixels(height) > 5000) return Promise.resolve(false);
    const current = document.querySelector('.document-canvas .page.active') || pages[0];
    const selectedId = current?.dataset.editorId || '';
    if (scope === 'current' && (!selectedId || pages.filter(page => page.dataset.editorId === selectedId).length !== 1)) return Promise.resolve(false);
    const selectedIndex = Math.max(0, pages.indexOf(current));
    return persistPages(({ sourcePages }) => {
      const targets = scope === 'current'
        ? sourcePages.filter(page => page.dataset.editorId === selectedId)
        : sourcePages;
      if (!targets.length || (scope === 'current' && targets.length !== 1)) throw new Error(text.stale);
      targets.forEach(page => {
        const slide = page.querySelector('.slide');
        if (!slide) throw new Error(text.stale);
        slide.style.setProperty('width', width);
        slide.style.setProperty('height', height);
        slide.style.setProperty('box-sizing', 'border-box');
        if (presetId == null) slide.removeAttribute('data-slideform-preset');
        else slide.setAttribute('data-slideform-preset', presetId);
      });
    }, selectedId, selectedIndex);
  };
  const addPage = () => persistPages(({ parsed, sourcePages }) => {
    const current = document.querySelector('.document-canvas .page.active') || pages[0];
    const activeSlide = current?.querySelector('.slide');
    const style = activeSlide && getComputedStyle(activeSlide);
    const inlineWidth = activeSlide?.style.width || '';
    const inlineHeight = activeSlide?.style.height || '';
    const width = /^(?:\d+(?:\.\d+)?)(?:px|mm)$/.test(inlineWidth) ? inlineWidth : `${Number.parseFloat(style?.width) || activeSlide?.offsetWidth || 1123}px`;
    const height = /^(?:\d+(?:\.\d+)?)(?:px|mm)$/.test(inlineHeight) ? inlineHeight : `${Number.parseFloat(style?.height) || activeSlide?.offsetHeight || 794}px`;
    const cssPixels = value => Number.parseFloat(value) * (value.endsWith('mm') ? 96 / 25.4 : 1);
    if (!(cssPixels(width) > 0 && cssPixels(width) <= 5000 && cssPixels(height) > 0 && cssPixels(height) <= 5000)) throw new Error(text.stale);
    const page = parsed.createElement('div');
    page.className = 'page editor-generated-page';
    page.dataset.title = text.page;
    page.dataset.editorId = crypto.randomUUID();
    const slide = parsed.createElement('section');
    slide.className = 'slide editor-generated-slide';
    slide.dataset.editorId = crypto.randomUUID();
    slide.style.cssText = `width:${width};height:${height};box-sizing:border-box`;
    const activePresetId = activeSlide?.getAttribute('data-slideform-preset');
    if (activePresetId && /^[a-z0-9-]{1,64}$/.test(activePresetId)) slide.setAttribute('data-slideform-preset', activePresetId);
    page.append(slide);
    const parent = sourcePages.at(-1)?.parentElement;
    if (!parent) throw new Error(text.stale);
    parent.insertBefore(page, sourcePages.at(-1).nextSibling);
    sourcePages.push(page);
    return { selectedId:page.dataset.editorId };
  }, '', pages.length);
  const deletePage = index => {
    if (pages.length <= 1) { report(text.last); return; }
    const page = pages[index];
    if (!page) return;
    const activePage = pages.find(candidate => candidate.classList.contains('active'));
    const selectedPage = activePage === page ? pages[Math.min(index, pages.length - 2)] : activePage;
    const targetId = selectedPage?.dataset.editorId || '';
    const targetIndex = pages.indexOf(selectedPage) > index ? pages.indexOf(selectedPage) - 1 : pages.indexOf(selectedPage);
    persistPages(({ sourcePages, edits }) => {
      const sourcePage = sourcePages[index];
      if (!sourcePage || sourcePage.dataset.editorId !== page.dataset.editorId || sourcePages.length <= 1) throw new Error(text.stale);
      stripPageEdits(edits, sourcePage, index);
      sourcePage.remove();
      sourcePages.splice(index, 1);
      if (!sourcePages.length) throw new Error(text.last);
      const positions = new Map(sourcePages.map((node, index) => [node.dataset.editorId, index]));
      for (const note of Object.values(edits['nai-comments-2027-v1'] || {})) if (positions.has(note.pageId)) note.pageIndex = positions.get(note.pageId);
    }, targetId, targetIndex);
  };
  const reorderPage = (from, to) => {
    if (from === to || from < 0 || to < 0 || from >= pages.length || to >= pages.length) return;
    const selectedId = pages[from].dataset.editorId || '';
    persistPages(({ sourcePages, edits }) => {
      const target = sourcePages[to];
      const [page] = sourcePages.splice(from, 1);
      sourcePages.splice(to, 0, page);
      const parent = page.parentElement;
      parent.insertBefore(page, to > from ? target.nextSibling : target);
      const positions = new Map(sourcePages.map((node, index) => [node.dataset.editorId, index]));
      for (const note of Object.values(edits['nai-comments-2027-v1'] || {})) if (positions.has(note.pageId)) note.pageIndex = positions.get(note.pageId);
    }, selectedId, to, selectedId);
  };
  const closeConfirmations = except => items.forEach((button, index) => { if (index !== except) button.parentElement.querySelector('.page-delete-confirmation').hidden = true; });
  items.forEach((button, index) => {
    const remove = button.parentElement.querySelector('.page-thumbnail-delete');
    const confirmation = button.parentElement.querySelector('.page-delete-confirmation');
    const cancel = confirmation.querySelector('button:not(.page-delete-confirm)');
    const confirm = confirmation.querySelector('.page-delete-confirm');
    remove.addEventListener('click', event => { event.stopPropagation(); closeConfirmations(index); confirmation.hidden = false; cancel.focus(); });
    cancel.addEventListener('click', () => { confirmation.hidden = true; remove.focus(); });
    confirm.addEventListener('click', () => deletePage(index));
  });
  addButton.addEventListener('click', addPage);
  let pointerDrag = null;
  let suppressDragClick = false;
  const dropIndicator = document.createElement('li');
  dropIndicator.className = 'page-drop-indicator';
  dropIndicator.setAttribute('aria-hidden', 'true');
  const clearDropMarkers = () => dropIndicator.remove();
  const markDropTarget = (x, y) => {
    if (!pointerDrag) return;
    const rows = [...list.querySelectorAll(':scope > li[data-page-index]')];
    let gap = 0;
    while (gap < rows.length && y >= rows[gap].getBoundingClientRect().top + rows[gap].getBoundingClientRect().height / 2) gap++;
    pointerDrag.gap = gap;
    const next = rows[gap] || addRow;
    list.insertBefore(dropIndicator, next);
  };
  const updateDragGhost = (x, y) => {
    const ghost = pointerDrag?.ghost;
    if (!ghost) return;
    const { width, height } = ghost.getBoundingClientRect();
    const left = Math.max(8, Math.min(x + 14, window.innerWidth - width - 8));
    const below = y + 14 + height <= window.innerHeight - 8;
    const top = below ? y + 14 : y - height - 14;
    ghost.style.left = `${left}px`;
    ghost.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;
  };
  const autoScroll = () => {
    const drag = pointerDrag;
    if (!drag?.active) return;
    const bounds = list.getBoundingClientRect();
    if (drag.x < bounds.left || drag.x > bounds.right || drag.y < bounds.top || drag.y > bounds.bottom) { drag.scrollFrame = 0; return; }
    const edge = 44;
    let velocity = 0;
    if (drag.y < bounds.top + edge) velocity = -Math.ceil((bounds.top + edge - drag.y) / 5);
    else if (drag.y > bounds.bottom - edge) velocity = Math.ceil((drag.y - (bounds.bottom - edge)) / 5);
    if (velocity) {
      const before = list.scrollTop;
      list.scrollTop += Math.max(-22, Math.min(22, velocity));
      if (before !== list.scrollTop) markDropTarget(drag.x, drag.y);
      drag.scrollFrame = requestAnimationFrame(autoScroll);
    } else drag.scrollFrame = 0;
  };
  const endPointerDrag = (event, cancelled = false) => {
    if (!pointerDrag || (event?.pointerId != null && pointerDrag.id !== event.pointerId)) return;
    const drag = pointerDrag;
    pointerDrag = null;
    if (drag.scrollFrame) cancelAnimationFrame(drag.scrollFrame);
    try { if (drag.captureTarget?.hasPointerCapture?.(drag.id)) drag.captureTarget.releasePointerCapture(drag.id); } catch {}
    drag.item.classList.remove('is-dragging');
    drag.ghost?.remove();
    clearDropMarkers();
    const bounds = list.getBoundingClientRect();
    const insideList = event && event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
    if (!cancelled && drag.active && insideList && Number.isInteger(drag.gap)) {
      suppressDragClick = true;
      setTimeout(() => { suppressDragClick = false; }, 0);
      const from = Number(drag.item.dataset.pageIndex);
      let to = drag.gap;
      if (to > from) to -= 1;
      if (to !== from) {
        reorderPage(from, to);
      }
    }
  };
  list.addEventListener('pointerdown', event => {
    const thumb = event.target.closest?.('.page-thumbnail');
    const item = thumb?.closest('li[data-page-index]');
    if (!item || event.button !== 0 || !event.isPrimary || operationBusy || window.naiEditHistory?.isBusy) return;
    pointerDrag = { item, captureTarget:thumb, id:event.pointerId, x:event.clientX, y:event.clientY, startX:event.clientX, startY:event.clientY, gap:null, active:false, scrollFrame:0, ghost:null };
  });
  list.addEventListener('pointermove', event => {
    if (!pointerDrag || pointerDrag.id !== event.pointerId) return;
    pointerDrag.x = event.clientX;
    pointerDrag.y = event.clientY;
    const dx = event.clientX - pointerDrag.startX, dy = event.clientY - pointerDrag.startY;
    if (!pointerDrag.active && Math.hypot(dx, dy) < 8) return;
    if (!pointerDrag.active) {
      pointerDrag.active = true;
      pointerDrag.item.classList.add('is-dragging');
      const ghost = document.createElement('div');
      ghost.className = 'page-drag-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      const preview = pointerDrag.item.querySelector('.page-thumbnail-preview')?.cloneNode(true);
      const sourcePreviewWidth = pointerDrag.item.querySelector('.page-thumbnail-preview')?.getBoundingClientRect().width || 108;
      ghost.style.width = `${Math.ceil(sourcePreviewWidth + 14)}px`;
      preview?.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
      if (preview?.id) preview.removeAttribute('id');
      const label = document.createElement('span');
      label.textContent = pointerDrag.item.querySelector('.page-thumbnail')?.pageLabel?.textContent || '';
      if (preview) ghost.append(preview);
      ghost.append(label);
      document.body.append(ghost);
      pointerDrag.ghost = ghost;
      try { pointerDrag.captureTarget.setPointerCapture(event.pointerId); } catch {}
    }
    event.preventDefault();
    updateDragGhost(event.clientX, event.clientY);
    const bounds = list.getBoundingClientRect();
    if (event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom) markDropTarget(event.clientX, event.clientY);
    else { pointerDrag.gap = null; clearDropMarkers(); }
    if (!pointerDrag.scrollFrame) pointerDrag.scrollFrame = requestAnimationFrame(autoScroll);
  });
  window.addEventListener('keydown', event => { if (event.key === 'Escape' && pointerDrag?.active) { event.preventDefault(); endPointerDrag(null, true); } }, true);
  list.addEventListener('pointerup', event => endPointerDrag(event));
  list.addEventListener('pointercancel', event => endPointerDrag(event, true));
  window.addEventListener('blur', () => endPointerDrag(null, true));
  list.addEventListener('click', event => {
    if (!suppressDragClick) return;
    event.preventDefault(); event.stopImmediatePropagation(); suppressDragClick = false;
  }, true);
  try {
    const restoreKey = `nai-page-focus:${document.querySelector('meta[name="nai-document-id"]')?.content || ''}`;
    const focusId = sessionStorage.getItem(restoreKey);
    if (focusId) {
      sessionStorage.removeItem(restoreKey);
      const focusIndex = items.findIndex(button => button.parentElement.dataset.pageId === focusId);
      if (focusIndex >= 0) requestAnimationFrame(() => items[focusIndex].focus({ preventScroll:true }));
    }
  } catch {}
  function update() {
    items.forEach((button, index) => {
      const active = pages[index].classList.contains('active');
      const title = normalizeTitle(pages[index]);
      button.setAttribute('aria-label', `${number(index)}. ${title}${language === 'ko' ? ' 선택' : ''}`);
      button.pageLabel.textContent = `${number(index)}. ${title}`;
      const option = select.options[index];
      if (option) option.textContent = `${number(index)}. ${title}`;
      button.parentElement.dataset.pageIndex = String(index);
      button.parentElement.dataset.pageId = pages[index].dataset.editorId || '';
      button.parentElement.querySelector('.page-thumbnail-delete').hidden = pages.length < 2;
      button.classList.toggle('active', active);
      button.setAttribute('aria-current', active ? 'page' : 'false');
      button.tabIndex = active ? 0 : -1;
      if (active && !button.querySelector('.page-thumbnail-preview > *')) {
        thumbnailObserver?.unobserve(button);
        button.refresh();
      }
    });
    requestAnimationFrame(() => requestAnimationFrame(revealActiveThumbnail));
  }
  select.addEventListener('change', update);
  window.addEventListener('nai-page-change', update);
  list.addEventListener('keydown', event => {
    const confirmation = event.target.closest?.('.page-delete-confirmation');
    if (event.key === 'Escape' && confirmation) {
      event.preventDefault();
      event.stopImmediatePropagation();
      confirmation.hidden = true;
      confirmation.parentElement.querySelector('.page-thumbnail')?.focus();
      return;
    }
    const focusedIndex = items.indexOf(document.activeElement);
    if (focusedIndex >= 0 && ['Backspace','Delete'].includes(event.key)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeConfirmations(focusedIndex);
      const confirmation = items[focusedIndex].parentElement.querySelector('.page-delete-confirmation');
      confirmation.hidden = false;
      confirmation.querySelector('button:not(.page-delete-confirm)').focus();
      return;
    }
    if (!['ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
    const from = items.indexOf(document.activeElement);
    if (from < 0) return;
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : Math.max(0, Math.min(items.length - 1, from + (event.key === 'ArrowDown' ? 1 : -1)));
    event.preventDefault(); event.stopImmediatePropagation(); items[target]?.focus();
  });
  document.querySelector('#previous')?.addEventListener('click', update);
  document.querySelector('#next')?.addEventListener('click', update);
  document.querySelector('#overview')?.addEventListener('click', update);
  const dirty = new Set();
  let refreshQueued = false;
  const flush = () => {
    refreshQueued = false;
    if (window.naiEditHistory?.isBusy || document.querySelector('[data-export-ui-hidden]')) return;
    dirty.forEach(page => items[pages.indexOf(page)]?.refresh());
    dirty.clear();
  };
  const schedule = page => {
    dirty.add(page);
    if (refreshQueued || window.naiEditHistory?.isBusy || document.querySelector('[data-export-ui-hidden]')) return;
    refreshQueued = true; requestAnimationFrame(flush);
  };
  pages.forEach(page => new MutationObserver(() => schedule(page)).observe(page.querySelector('.slide') || page, {
    childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['style','src','class']
  }));
  window.addEventListener('nai-layout-change', event => {
    if (!event.detail?.viewportOnly) schedule(pages.find(page => page.classList.contains('active')) || pages[0]);
  });
  document.addEventListener('nai-edit-history-change', event => { if (!event.detail?.isBusy && dirty.size) { refreshQueued = true; requestAnimationFrame(flush); } });
  document.addEventListener('pointerup', () => { if (dirty.size && !window.naiEditHistory?.isBusy) schedule(pages.find(page => page.classList.contains('active')) || pages[0]); }, true);
  document.addEventListener('pointercancel', () => { if (dirty.size && !window.naiEditHistory?.isBusy) schedule(pages.find(page => page.classList.contains('active')) || pages[0]); }, true);
  update();
})();

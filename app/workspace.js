(() => {
  const responseError = async response => {
    const body = await response.text();
    const message = [...new DOMParser().parseFromString(body, 'text/html').querySelectorAll('p')].map(node => node.textContent.trim()).find(text => /^Message:/i.test(text));
    return message?.replace(/^Message:\s*/i, '') || body.slice(0, 220) || `HTTP ${response.status}`;
  };
  const id = location.pathname.startsWith('/editor/') ? location.pathname.split('/')[2] : null;
  if (!id) {
    const list = document.querySelector('#documents'), status = document.querySelector('#list-status'), input = document.querySelector('#file-input');
    document.querySelector('#import-button').addEventListener('click', () => input.click());
    const search = document.querySelector('#document-search'), languageSelect = document.querySelector('#language-select');
    const count = document.querySelector('#document-count'), titleText = document.querySelector('#library-title-text');
    const emptyState = document.querySelector('#empty-state'), noResults = document.querySelector('#no-results');
    const deleteDialog = document.querySelector('#delete-dialog'), deleteName = document.querySelector('#delete-document-name');
    const deleteStatus = document.querySelector('#delete-dialog-status'), deleteConfirm = document.querySelector('#delete-confirm');
    const deleteCancel = document.querySelector('#delete-cancel');
    const languageKey = 'slideform.language', languages = new Set(['system','en','ko']);
    const messages = {
      en: {
        title:'My documents', documentCount:n=>`${n} ${n===1?'document':'documents'}`, search:'Search documents', open:'Open HTML',
        documents:'Documents', loading:'Loading documents…', loadError:'Could not load documents:', importError:'Could not open this file:',
        emptyTitle:'No documents yet', emptyDescription:'Open an HTML file to add your first document.',
        noResultsTitle:'No matching documents', noResultsDescription:'Try another title or clear your search.',
        previewLoading:'Loading slide preview…',
        updated:'Updated', unknownDate:'Date unavailable', delete:'Delete document', deleteAria:title=>`Delete ${title}`,
        deleteTitle:'Delete this document?', deleteDescription:'This document will move to local trash and disappear from this library.',
        deleteConfirm:'Delete entire document', cancel:'Cancel', checking:'Checking document…', deleting:'Moving to local trash…',
        deleteLoadError:'Could not verify this document. It remains in your library.', etagMissing:'Could not verify the document version. Close this dialog and try again.',
        notFound:'This document could not be found. It remains in your library.',
        conflict:'This document changed. Close this dialog, review the latest version, then try again.',
        deleteError:'Could not delete this document. It remains in your library.',
      },
      ko: {
        title:'내 문서', documentCount:n=>`${n}개 문서`, search:'문서 검색', open:'HTML 열기',
        documents:'문서', loading:'문서를 불러오는 중…', loadError:'문서 목록을 불러오지 못했습니다:', importError:'파일을 열지 못했습니다:',
        emptyTitle:'아직 문서가 없습니다', emptyDescription:'HTML 파일을 열어 첫 문서를 추가하세요.',
        noResultsTitle:'일치하는 문서가 없습니다', noResultsDescription:'다른 제목을 검색하거나 검색어를 지우세요.',
        previewLoading:'슬라이드 미리보기를 불러오는 중…',
        updated:'수정', unknownDate:'날짜 정보 없음', delete:'문서 삭제', deleteAria:title=>`${title} 삭제`,
        deleteTitle:'이 문서를 삭제할까요?', deleteDescription:'문서는 로컬 휴지통으로 이동하며 이 목록에서 사라집니다.',
        deleteConfirm:'문서 전체 삭제', cancel:'취소', checking:'문서를 확인하는 중…', deleting:'로컬 휴지통으로 이동하는 중…',
        deleteLoadError:'문서를 확인하지 못했습니다. 문서는 목록에 남아 있습니다.', etagMissing:'문서 버전을 확인하지 못했습니다. 대화상자를 닫고 다시 시도하세요.',
        notFound:'문서를 찾을 수 없습니다. 문서는 목록에 남아 있습니다.',
        conflict:'문서가 변경되었습니다. 대화상자를 닫고 최신 버전을 확인한 뒤 다시 시도하세요.',
        deleteError:'문서를 삭제하지 못했습니다. 문서는 목록에 남아 있습니다.',
      },
    };
    let languagePreference = 'system';
    try {
      const savedLanguage = localStorage.getItem(languageKey);
      if (languages.has(savedLanguage)) languagePreference = savedLanguage;
    } catch {}
    languageSelect.value = languagePreference;
    let language = 'en', locale = 'en-US', copy = messages.en, documents = [], query = '', listState = 'loading', deleteTarget = null, deleteEtag = null, deleteInFlight = false, loadError = '';
    const preview = document.createElement('div'), previewImage = document.createElement('img'), previewLabel = document.createElement('span');
    preview.className = 'document-preview';
    preview.hidden = true;
    preview.setAttribute('aria-hidden','true');
    previewImage.alt = '';
    previewLabel.className = 'document-preview-loading';
    preview.append(previewImage,previewLabel);
    document.body.append(preview);
    let previewTimer = 0, previewToken = 0, previewTarget = null, previewBusy = false;
    let previewDisposed = false;
    const previewCache = new Map();
    const hidePreview = () => {
      clearTimeout(previewTimer);
      previewTimer = 0;
      previewToken++;
      previewTarget = null;
      preview.hidden = true;
    };
    const positionPreview = row => {
      const rect = row.getBoundingClientRect(), width = Math.min(300, window.innerWidth - 24), height = Math.min(190, window.innerHeight - 24);
      preview.style.width = `${width}px`;
      preview.style.left = `${Math.max(12,Math.min(window.innerWidth - width - 12,rect.left + rect.width / 2 - width / 2))}px`;
      preview.style.top = rect.bottom + height + 12 <= window.innerHeight ? `${rect.bottom + 8}px` : `${Math.max(12,rect.top - height - 8)}px`;
    };
    const showPreview = (target, url) => {
      if (!target || previewTarget !== target) return;
      positionPreview(target.row);
      previewLabel.hidden = true;
      previewImage.src = url;
      previewImage.hidden = false;
      preview.hidden = false;
    };
    const cachePreview = (key, url) => {
      if (previewCache.has(key)) URL.revokeObjectURL(previewCache.get(key));
      previewCache.delete(key);
      previewCache.set(key,url);
      while (previewCache.size > 8) {
        const oldest = previewCache.keys().next().value;
        URL.revokeObjectURL(previewCache.get(oldest));
        previewCache.delete(oldest);
      }
    };
    const loadPreview = async (target, token) => {
      if (previewBusy || token !== previewToken) return;
      previewBusy = true;
      preview.hidden = false;
      positionPreview(target.row);
      previewImage.hidden = true;
      previewLabel.textContent = copy.previewLoading;
      previewLabel.hidden = false;
      try {
        const url = `/api/documents/${encodeURIComponent(target.id)}`;
        const head = await fetch(url,{method:'HEAD',cache:'no-store'});
        if (!head.ok) { if (token === previewToken) hidePreview(); return; }
        const etag = head.headers?.get?.('ETag');
        if (!etag) { if (token === previewToken) hidePreview(); return; }
        const key = `${target.id}\u0000${etag}`;
        if (previewCache.has(key)) {
          const cached = previewCache.get(key);
          previewCache.delete(key); previewCache.set(key,cached);
          if (token === previewToken) showPreview(target,cached);
          return;
        }
        if (token !== previewToken) return;
        const response = await fetch(`${url}/export`,{method:'POST',headers:{'Content-Type':'application/json','If-Match':etag},body:JSON.stringify({format:'jpeg',pageIndex:0})});
        if (!response.ok) { if (token === previewToken) hidePreview(); return; }
        const blob = await response.blob(), objectUrl = URL.createObjectURL(blob);
        if (previewDisposed) { URL.revokeObjectURL(objectUrl); return; }
        cachePreview(key,objectUrl);
        if (token === previewToken) showPreview(target,objectUrl);
      } catch { if (token === previewToken) hidePreview(); }
      finally {
        previewBusy = false;
        if (previewTarget && previewTarget !== target && !previewTimer) loadPreview(previewTarget,previewToken);
      }
    };
    const schedulePreview = (item,row) => {
      hidePreview();
      const target = {id:item.id,row};
      previewTarget = target;
      const token = previewToken;
      previewTimer = setTimeout(() => {
        previewTimer = 0;
        if (previewBusy) return;
        loadPreview(target,token);
      },250);
    };
    const effectiveLanguage = () => languagePreference === 'system'
      ? (String(navigator.language || '').toLowerCase().startsWith('ko') ? 'ko' : 'en')
      : languagePreference;
    const formatDate = value => {
      const date = new Date(value);
      return value && !Number.isNaN(date.getTime())
        ? new Intl.DateTimeFormat(locale, {dateStyle:'medium',timeStyle:'short'}).format(date)
        : copy.unknownDate;
    };
    const setDeleteStatus = (message, role='status') => {
      deleteStatus.textContent = message;
      deleteStatus.setAttribute('role',role);
    };
    const renderRows = () => {
      hidePreview();
      const normalizedQuery = query.trim().toLocaleLowerCase(locale);
      const visible = documents.filter(item => String(item.title ?? '').toLocaleLowerCase(locale).includes(normalizedQuery));
      list.replaceChildren();
      for (const item of visible) {
        const title = String(item.title ?? ''), row = document.createElement('li'), link = document.createElement('a');
        row.className = 'document-row';
        link.className = 'document-link';
        link.href = `/editor/${encodeURIComponent(item.id)}`;
        const fileIcon = document.createElement('span');
        fileIcon.className = 'document-file-icon';
        fileIcon.setAttribute('aria-hidden','true');
        fileIcon.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 2.75h7l5 5V21.25H6z"></path><path d="M13 2.75v5h5M9 13h6M9 16.5h6"></path></svg>';
        const details = document.createElement('span');
        details.className = 'document-copy';
        const name = document.createElement('span');
        name.className = 'document-title';
        name.textContent = title;
        const updated = document.createElement('span');
        updated.className = 'document-updated';
        const updatedLabel = document.createElement('span');
        updatedLabel.textContent = `${copy.updated} · `;
        const date = document.createElement('time');
        date.dateTime = item.updatedAt || '';
        date.textContent = formatDate(item.updatedAt);
        updated.append(updatedLabel,date);
        details.append(name,updated);
        const arrow = document.createElement('span');
        arrow.className = 'document-arrow';
        arrow.setAttribute('aria-hidden','true');
        arrow.innerHTML = '<svg viewBox="0 0 20 20"><path d="M4 10h11M10 5l5 5-5 5"></path></svg>';
        link.append(fileIcon,details,arrow);
        const deleteButton = document.createElement('button');
        deleteButton.className = 'delete-document-button';
        deleteButton.type = 'button';
        deleteButton.setAttribute('aria-label',copy.deleteAria(title));
        deleteButton.title = copy.delete;
        deleteButton.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 5.5h13M7 5.5v-2h6v2m-8 0 .8 11h8.4l.8-11M8.5 8.5v5.5m3-5.5v5.5"></path></svg>';
        deleteButton.addEventListener('click',() => openDeleteDialog(item));
        row.append(link,deleteButton);
        link.addEventListener('pointerenter',event => { if (event.pointerType !== 'touch') schedulePreview(item,row); });
        link.addEventListener('focus',() => { if (link.matches?.(':focus-visible')) schedulePreview(item,row); });
        link.addEventListener('pointerleave',hidePreview);
        link.addEventListener('blur',hidePreview);
        deleteButton.addEventListener('focus',hidePreview);
        row.addEventListener('pointerleave',hidePreview);
        list.append(row);
      }
      list.setAttribute('aria-label',copy.documents);
      count.textContent = String(documents.length);
      count.setAttribute('aria-label',copy.documentCount(documents.length));
      titleText.textContent = copy.title;
      document.querySelector('#search-label').textContent = copy.search;
      search.placeholder = copy.search;
      document.querySelector('#import-label').textContent = copy.open;
      emptyState.hidden = !(listState === 'ready' && documents.length === 0);
      noResults.hidden = !(listState === 'ready' && documents.length > 0 && visible.length === 0);
      document.querySelector('#empty-title').textContent = copy.emptyTitle;
      document.querySelector('#empty-description').textContent = copy.emptyDescription;
      document.querySelector('#no-results-title').textContent = copy.noResultsTitle;
      document.querySelector('#no-results-description').textContent = copy.noResultsDescription;
    };
    const applyLanguage = () => {
      language = effectiveLanguage();
      locale = language === 'ko' ? 'ko-KR' : 'en-US';
      copy = messages[language];
      document.documentElement.lang = language;
      document.title = `Slideform · ${copy.title}`;
      renderRows();
      if (listState === 'loading') status.textContent = copy.loading;
      else if (listState === 'error') status.textContent = `${copy.loadError} ${loadError}`;
      if (deleteTarget && deleteDialog.open) {
        deleteName.textContent = deleteTarget.title;
        document.querySelector('#delete-title').textContent = copy.deleteTitle;
        document.querySelector('#delete-description').textContent = copy.deleteDescription;
        deleteConfirm.textContent = copy.deleteConfirm;
        deleteCancel.textContent = copy.cancel;
      }
    };
    const refresh = async () => {
      hidePreview();
      listState = 'loading';
      status.textContent = copy.loading;
      renderRows();
      try {
        const response = await fetch('/api/documents');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = await response.json();
        documents = Array.isArray(result) ? result : [];
        listState = 'ready';
        status.textContent = '';
        renderRows();
      } catch (error) {
        loadError = error.message;
        listState = 'error';
        status.textContent = `${copy.loadError} ${error.message}`;
        renderRows();
      }
    };
    const openDeleteDialog = async item => {
      hidePreview();
      const target = {id:item.id,title:String(item.title ?? '')};
      deleteTarget = target;
      deleteEtag = null;
      deleteConfirm.disabled = true;
      deleteName.textContent = target.title;
      document.querySelector('#delete-title').textContent = copy.deleteTitle;
      document.querySelector('#delete-description').textContent = copy.deleteDescription;
      deleteConfirm.textContent = copy.deleteConfirm;
      deleteCancel.textContent = copy.cancel;
      setDeleteStatus(copy.checking);
      deleteDialog.showModal();
      deleteCancel.focus();
      try {
        const response = await fetch(`/api/documents/${encodeURIComponent(target.id)}`);
        if (deleteTarget !== target || !deleteDialog.open) return;
        if (response.status === 404) { setDeleteStatus(copy.notFound,'alert'); return; }
        if (!response.ok) { setDeleteStatus(copy.deleteLoadError,'alert'); return; }
        const current = await response.json();
        if (deleteTarget !== target || !deleteDialog.open) return;
        if (typeof current?.title === 'string') {
          target.title = current.title;
          deleteName.textContent = target.title;
        }
        const etag = response.headers?.get?.('ETag');
        if (!etag) { setDeleteStatus(copy.etagMissing,'alert'); return; }
        deleteEtag = etag;
        setDeleteStatus('');
        deleteConfirm.disabled = false;
      } catch {
        if (deleteTarget === target && deleteDialog.open) setDeleteStatus(copy.deleteLoadError,'alert');
      }
    };
    deleteDialog.addEventListener('close',() => {
      deleteTarget = null;
      deleteEtag = null;
      deleteInFlight = false;
      deleteCancel.disabled = false;
      deleteConfirm.disabled = true;
      deleteName.textContent = '';
      setDeleteStatus('');
    });
    deleteDialog.addEventListener('cancel',event => {
      if (deleteInFlight) event.preventDefault();
    });
    deleteCancel.addEventListener('click',() => deleteDialog.close());
    deleteConfirm.addEventListener('click',async () => {
      if (!deleteTarget || !deleteEtag || deleteConfirm.disabled) return;
      const target = deleteTarget;
      deleteInFlight = true;
      deleteCancel.disabled = true;
      deleteConfirm.disabled = true;
      setDeleteStatus(copy.deleting);
      try {
        const response = await fetch(`/api/documents/${encodeURIComponent(target.id)}`, {method:'DELETE',headers:{'If-Match':deleteEtag}});
        if (deleteTarget !== target || !deleteDialog.open) return;
        if (response.status === 409) { deleteInFlight = false; deleteCancel.disabled = false; setDeleteStatus(copy.conflict,'alert'); return; }
        if (response.status === 404) { deleteInFlight = false; deleteCancel.disabled = false; setDeleteStatus(copy.notFound,'alert'); return; }
        if (!response.ok) {
          const detail = await responseError(response);
          if (deleteTarget !== target || !deleteDialog.open) return;
          deleteInFlight = false;
          deleteCancel.disabled = false;
          setDeleteStatus(`${copy.deleteError} ${detail}`,'alert');
          deleteConfirm.disabled = false;
          return;
        }
        deleteDialog.close();
        await refresh();
      } catch (error) {
        if (deleteTarget === target && deleteDialog.open) {
          deleteInFlight = false;
          deleteCancel.disabled = false;
          setDeleteStatus(`${copy.deleteError} ${error.message}`,'alert');
          deleteConfirm.disabled = false;
        }
      }
    });
    search.addEventListener('input',() => { hidePreview(); query = search.value; renderRows(); });
    window.addEventListener('scroll',hidePreview,true);
    window.addEventListener('resize',hidePreview);
    document.addEventListener('keydown',event => { if (event.key === 'Escape') hidePreview(); },true);
    window.addEventListener('pagehide',() => { previewDisposed = true; hidePreview(); for (const url of previewCache.values()) URL.revokeObjectURL(url); previewCache.clear(); });
    window.addEventListener('pageshow',() => { previewDisposed = false; });
    languageSelect.addEventListener('change',() => {
      if (!languages.has(languageSelect.value)) return;
      languagePreference = languageSelect.value;
      try { localStorage.setItem(languageKey,languagePreference); } catch {}
      applyLanguage();
    });
    input.addEventListener('change', async () => {
      const file = input.files?.[0]; if (!file) return;
      status.textContent = language === 'ko' ? 'HTML을 여는 중…' : 'Opening HTML…';
      try {
        const source = await file.text();
        const response = await fetch('/api/documents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: file.name.replace(/\.html?$/i, '') || 'Untitled', html: source }) });
        if (!response.ok) throw new Error(await responseError(response));
        location.href = `/editor/${encodeURIComponent((await response.json()).id)}`;
      } catch (error) { status.textContent = `${language === 'ko' ? '파일을 열지 못했습니다:' : 'Could not open this file:'} ${error.message}`; input.value = ''; }
    });
    applyLanguage();
    refresh(); return;
  }
  const title = document.querySelector('#document-title'), save = document.querySelector('#save'), status = document.querySelector('#save-status'), dirtyStatus = document.querySelector('#dirty-status'), saveLabel = document.querySelector('#save-label'), frame = document.querySelector('#document-frame');
  if (document.head?.append) { const languageLoader = document.createElement('script'); languageLoader.src = '/app/language.js'; languageLoader.onload = () => window.naiSlideformLanguage?.start(frame); document.head.append(languageLoader); }
  const presentationButton = document.querySelector('#presentation-toggle'), presentationStatus = document.querySelector('#presentation-status');
  const presentationMessage = document.querySelector('#presentation-message');
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { status.title = status.textContent; }).observe(status, { childList:true, characterData:true, subtree:true });
  let savedTitle = title.value;
  let hostSaving = false;
  let saveFailed = false;
  const editKeys = ['nai-text-styles-2027-v1','nai-text-content-2027-v1','nai-image-styles-2027-v1','nai-background-styles-2027-v1','nai-line-styles-2027-v1','nai-layout-styles-2027-v1','nai-elements-2027-v1','nai-comments-2027-v1'];
  const isDirty = () => {
    try {
      const win = frame.contentWindow, storage = win.localStorage, rawBase = storage.getItem('nai-edits-file-base-v1'), revision = storage.getItem('nai-edits-file-revision-v1');
      if (!rawBase) return true;
      if (!revision) return true;
      const base = JSON.parse(rawBase);
      if (!base || typeof base !== 'object' || editKeys.some(key => !Object.hasOwn(base, key))) return true;
      return editKeys.some(key => JSON.stringify(JSON.parse(storage.getItem(key) || '{}')) !== JSON.stringify(base[key] || {})) || !!win.naiWorkspacePendingWrites || title.value !== savedTitle;
    } catch { return true; }
  };
  const renderSaveState = () => {
    const dirty = isDirty();
    save.classList.toggle('is-saving', hostSaving);
    save.classList.toggle('is-dirty', !hostSaving && dirty);
    save.classList.toggle('is-saved', !hostSaving && !dirty && !saveFailed);
    save.classList.toggle('is-failed', !hostSaving && saveFailed);
    const label = hostSaving ? '저장 중' : saveFailed ? '다시 저장' : dirty ? '저장' : '저장됨';
    if (saveLabel.textContent !== label) saveLabel.textContent = label;
    save.title = label;
    dirtyStatus.textContent = '';
  };
  const setTitle = value => { title.value = value; savedTitle = value; document.title = `${value} · 편집`; frame.title = value; dirtyStatus.textContent = ''; };
  const chooseTitle = (remoteTitle, localTitle) => new Promise(resolve => {
    const dialog = document.querySelector('#title-conflict');
    dialog.returnValue = '';
    dialog.querySelector('#title-conflict-remote').textContent = remoteTitle;
    dialog.querySelector('#title-conflict-local').textContent = localTitle;
    const click = event => {
      const choice = event.target.closest('[data-title-choice]')?.dataset.titleChoice;
      if (choice) { dialog.returnValue = choice; dialog.close(); }
    };
    dialog.addEventListener('click', click);
    dialog.addEventListener('close', () => { dialog.removeEventListener('click', click); resolve(dialog.returnValue || 'cancel'); }, {once:true});
    dialog.showModal();
  });
  const frameReady = () => {
    if (!frame.contentDocument?.URL || frame.contentDocument.URL === 'about:blank') { save.disabled = true; status.textContent = '불러오는 중'; return; }
    const ready = typeof frame.contentWindow.naiWorkspaceSave === 'function';
    save.disabled = window.naiWorkspaceExporting || !ready; status.textContent = ready ? '' : '편집기를 불러오지 못했습니다.';
    if (ready) renderSaveState();
  };
  frame.addEventListener('load', frameReady);
  const watchFrameEdits = () => {
    for (const event of ['nai-workspace-edit','nai-edit-history-change','nai-comments-render']) frame.contentDocument?.addEventListener(event, renderSaveState);
    for (const event of ['nai-layout-change','nai-comments-render']) frame.contentWindow?.addEventListener(event, renderSaveState);
    renderSaveState();
  };
  frame.addEventListener('load', watchFrameEdits);
  let presentationFallback = false;
  let presentationReturnFocus = null;
  let presentationShortcutWindow = null;
  let presentationShortcutWindowHandler = null;
  const presentationError = message => {
    presentationMessage.textContent = message;
    presentationStatus.hidden = !message;
  };
  const exitPresentation = () => {
    if (!presentationFallback) return;
    presentationFallback = false;
    document.body.classList.remove('presentation-window-mode');
    frame.contentWindow?.naiDeckControls?.restorePresentation?.();
    presentationError('');
    const focus = presentationReturnFocus?.isConnected ? presentationReturnFocus : presentationButton;
    presentationReturnFocus = null;
    focus?.focus({preventScroll:true});
  };
  window.naiWorkspaceExitPresentation = exitPresentation;
  const enterWindowPresentation = (invoker = presentationButton) => {
    presentationError('');
    const deck = frame.contentWindow?.naiDeckControls;
    if (hostSaving || window.naiWorkspaceExporting || save.disabled || !deck?.preparePresentation) {
      presentationError('저장·내보내기가 끝난 뒤 미리보기를 시작할 수 있습니다.');
      return false;
    }
    if (!deck.preparePresentation()) {
      presentationError('편집 중인 입력이나 조작을 마친 뒤 창 발표를 시작해 주세요.');
      return false;
    }
    presentationReturnFocus = invoker;
    presentationFallback = true;
    document.body.classList.add('presentation-window-mode');
    frame.contentWindow.focus();
    return true;
  };
  document.querySelector('#presentation-dismiss')?.addEventListener('click', () => presentationError(''));
  presentationButton?.addEventListener('click', () => enterWindowPresentation(presentationButton));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (!presentationStatus.hidden) { presentationError(''); event.preventDefault(); }
    else if (presentationFallback) { event.preventDefault(); exitPresentation(); }
  }, true);
  const toggleCommentFromPresentation = event => {
    const target = event.target;
    const presentationExitFocused = target?.id === 'presentation-exit';
    if (!presentationFallback || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || !(event.code === 'KeyC' || ['c','C','ㅊ'].includes(event.key)) || target?.isContentEditable
        || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName || '') || (target?.tagName === 'BUTTON' && !presentationExitFocused) || document.querySelector('dialog[open]')
        || frame.contentDocument?.querySelector('dialog[open]') || frame.contentWindow?.naiCommentBusy) return false;
    const editor = frame.contentWindow?.naiComments;
    if (!editor) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    exitPresentation();
    editor.toggle();
    frame.contentWindow.focus();
    return true;
  };
  const wirePresentationCommentShortcut = () => {
    const win = frame.contentWindow;
    if (!win) return;
    if (presentationShortcutWindow && presentationShortcutWindowHandler) presentationShortcutWindow.removeEventListener?.('keydown', presentationShortcutWindowHandler, true);
    presentationShortcutWindow = win;
    presentationShortcutWindowHandler = toggleCommentFromPresentation;
    win.addEventListener('keydown', presentationShortcutWindowHandler, true);
  };
  frame.addEventListener('load', wirePresentationCommentShortcut);
  if (frame.contentDocument?.readyState === 'complete') frameReady();
  if (frame.contentDocument?.readyState === 'complete') watchFrameEdits();
  if (frame.contentDocument?.readyState === 'complete') wirePresentationCommentShortcut();
  document.addEventListener('keydown', event => {
    const target=event.target;
    const deck=frame.contentWindow?.naiDeckControls;
    if (deck?.isPresenting && !event.defaultPrevented && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (target === document.body || target === frame) && deck.handlePresentationKey(event)) {
      event.stopImmediatePropagation();
      return;
    }
    const zoomCommand=(event.ctrlKey||event.metaKey)&&!event.altKey&&(event.key==='+'||event.key==='='||event.key==='-'||['Equal','Minus','NumpadAdd','NumpadSubtract'].includes(event.code));
    const editing=target?.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName||'')||target?.closest?.('[contenteditable]:not([contenteditable="false"])');
    const modal=document.querySelector('dialog[open],.comment-compose:not([hidden])');
    if (event.defaultPrevented || (editing&&!zoomCommand) || (modal&&!zoomCommand)) return;
    let handled=false;
    try {
      const deck=frame.contentWindow.naiDeckControls;
      handled=!!deck?.handleShortcut(event);
      if (handled&&deck.isZoomMode) frame.contentWindow.focus?.();
    } catch {}
    if (handled) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key?.toLowerCase() === 's') {
      event.preventDefault();
      const child = frame.contentWindow, childDocument = frame.contentDocument;
      if (!event.repeat && !hostSaving && !window.naiWorkspaceExporting && !child.naiCommentBusy && !save.disabled && !childDocument?.querySelector('#workspace-save')?.disabled && !document.querySelector('dialog[open]') && !childDocument?.querySelector('dialog[open]')) window.naiWorkspaceHostSave().catch(() => {});
      return;
    }
    if (toggleCommentFromPresentation(event)) return;
    if (presentationFallback) return;
    const target = event.target;
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !(event.code === 'KeyC' || ['c','C','ㅊ'].includes(event.key)) || target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target?.tagName || '') || document.querySelector('dialog[open]')) return;
    const editor = frame.contentWindow?.naiComments;
    if (!editor) return;
    event.preventDefault();
    editor.toggle();
    frame.contentWindow.focus();
  }, true);
  window.naiWorkspaceHostSave = async () => {
    if (hostSaving) throw new Error('저장이 이미 진행 중입니다');
    const localTitle = title.value, titleBaseline = savedTitle;
    hostSaving = true; saveFailed = false; save.disabled = true; status.textContent = ''; renderSaveState();
    title.disabled = true;
    try {
      const result = await frame.contentWindow.naiWorkspaceSave();
      if (result === false) { status.textContent = '저장 취소'; return false; }
      const current = await fetch(`/api/documents/${id}`); if (!current.ok) throw new Error(`문서 확인 실패 (HTTP ${current.status})`);
      const etag = current.headers.get('ETag');
      const payload = await current.json();
      const localChanged = localTitle !== titleBaseline, remoteChanged = payload.title !== titleBaseline;
      let titleChoice = localChanged ? 'local' : 'remote';
      if (localChanged && remoteChanged && localTitle !== payload.title) titleChoice = await chooseTitle(payload.title, localTitle);
      if (titleChoice === 'cancel') { status.textContent = '제목 선택을 취소했습니다. 두 제목을 보존했습니다.'; return false; }
      if (titleChoice === 'remote' || localTitle === payload.title) setTitle(payload.title);
      else if (localTitle !== payload.title) {
        const response = await fetch(`/api/documents/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': etag }, body: JSON.stringify({ title: localTitle }) });
        if (!response.ok) throw new Error((await response.text()).slice(0, 220));
        setTitle(localTitle);
      }
      saveFailed = false; renderSaveState();
      return true;
    } catch (error) { saveFailed = true; status.textContent = `저장 실패: ${error.message}`; throw error; }
    finally { hostSaving = false; title.disabled = false; save.disabled = window.naiWorkspaceExporting || typeof frame.contentWindow.naiWorkspaceSave !== 'function'; renderSaveState(); }
  };
  title.addEventListener('input', renderSaveState);
  save.addEventListener('click', () => window.naiWorkspaceHostSave().catch(() => {}));
  const menuToggle = document.querySelector('#editor-menu-toggle'), menu = document.querySelector('#editor-menu');
  if (menuToggle && menu) {
    const setMenuOpen = open => { menu.hidden = !open; menuToggle.setAttribute('aria-expanded', String(open)); };
    menuToggle.addEventListener('click', () => setMenuOpen(menu.hidden));
    document.addEventListener('pointerdown', event => { if (!event.target.closest?.('.editor-menu-wrap')) setMenuOpen(false); });
    const wireFrameMenuDismiss = () => frame.contentDocument?.addEventListener('pointerdown', () => setMenuOpen(false));
    frame.addEventListener('load', wireFrameMenuDismiss);
    if (frame.contentDocument?.readyState === 'complete') wireFrameMenuDismiss();
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden) { setMenuOpen(false); menuToggle.focus(); } });
    document.querySelector('#export-button').addEventListener('click', () => setMenuOpen(false));
    document.querySelector('#menu-preview')?.addEventListener('click', () => { setMenuOpen(false); enterWindowPresentation(menuToggle); });
  }
  const home = document.querySelector('.workspace-bar>a');
  home.addEventListener('click', async event => {
    event.preventDefault();
    if (window.naiWorkspaceExporting) return;
    const compose = document.querySelector('#comment-compose'), commentBody = document.querySelector('#comment-body');
    if (compose && window.naiCommentHasDraft?.()) {
      document.querySelector('#comment-status').textContent = '작성 중인 코멘트를 먼저 저장하거나 취소해 주세요.';
      commentBody.focus(); return;
    }
    try {
      if (await window.naiWorkspaceHostSave() === false) return;
      location.href = home.href;
    } catch (error) { status.textContent = `저장하지 못해 이동을 취소했습니다: ${error.message}`; }
  });
  window.addEventListener('beforeunload', event => {
    let dirty = title.value !== savedTitle;
    const doc = frame.contentDocument, win = frame.contentWindow;
    try {
      doc?.dispatchEvent(new win.Event('nai-before-save'));
      const storage = win.localStorage, base = JSON.parse(storage.getItem('nai-edits-file-base-v1') || '{}');
      const keys = ['nai-text-styles-2027-v1','nai-text-content-2027-v1','nai-image-styles-2027-v1','nai-background-styles-2027-v1','nai-line-styles-2027-v1','nai-layout-styles-2027-v1','nai-elements-2027-v1','nai-comments-2027-v1'];
      dirty ||= keys.some(key => JSON.stringify(JSON.parse(storage.getItem(key) || '{}')) !== JSON.stringify(base[key] || {}));
    } catch { dirty = true; }
    dirty ||= !!win.naiWorkspacePendingWrites;
    dirty ||= !!window.naiCommentHasDraft?.();
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  });
  let polling = false;
  const pollRevision = async () => {
    const frameDocument = frame.contentDocument;
    if (frameDocument?.readyState === 'complete' && typeof frame.contentWindow?.naiWorkspaceSave === 'function') renderSaveState();
    if (polling || hostSaving || presentationFallback || window.naiWorkspaceExporting || !frameDocument || frameDocument.URL === 'about:blank'
        || frameDocument.readyState !== 'complete' || typeof frame.contentWindow?.naiWorkspaceSave !== 'function') return;
    polling = true;
    try {
      const response = await fetch(`/api/documents/${id}`, {method:'HEAD',cache:'no-store'});
      if (!response.ok || presentationFallback) return;
      const remote = response.headers.get('ETag'), source = response.headers.get('X-Source-Revision');
      const encodedTitle = response.headers.get('X-Document-Title');
      const remoteTitle = encodedTitle ? decodeURIComponent(encodedTitle) : savedTitle;
      const titleFocused = document.activeElement === title;
      if (remoteTitle !== savedTitle && title.value === savedTitle && !titleFocused) setTitle(remoteTitle);
      const win = frame.contentWindow, storage = win.localStorage;
      const revisionKey = 'nai-edits-file-revision-v1';
      const editing = frame.contentDocument.activeElement?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(frame.contentDocument.activeElement?.tagName || '') || titleFocused || !document.querySelector('#comment-compose').hidden || win.naiEditHistory?.isBusy;
      const dirty = isDirty();
      renderSaveState();
      const sourceChanged = !!(source && frame.contentDocument.querySelector('meta[name="nai-source-revision"]')?.content !== source);
      if (remote && (remote !== storage.getItem(revisionKey) || sourceChanged)) {
        if (dirty || editing) { status.textContent = '새 수정이 있습니다. 저장하면 합쳐집니다.'; return; }
        const page = frame.contentDocument.querySelector('#slide-select')?.value || '0';
        frame.contentWindow.location.hash = `slide-${Number(page)+1}`;
        frame.contentWindow.location.reload();
      }
    } catch { /* Retry on the next short poll while the frame reloads. */ }
    finally { polling = false; }
  };
  window.setInterval(pollRevision, 3000);
})();

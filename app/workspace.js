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
    const exampleButton = document.querySelector('#sample-example');
    exampleButton.addEventListener('click', async () => {
      if (exampleButton.disabled) return;
      exampleButton.disabled = true; status.textContent = '시작 예제를 복사하는 중';
      try {
        const response = await fetch('/api/examples/sample/clone', {method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
        if (!response.ok) throw new Error(await responseError(response));
        location.href = `/editor/${(await response.json()).id}`;
      } catch (error) { status.textContent = `예제를 복사하지 못했습니다: ${error.message}`; exampleButton.disabled = false; }
    });
    const refresh = async () => {
      status.textContent = '불러오는 중';
      try {
        const response = await fetch('/api/documents'); if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const documents = await response.json(); list.replaceChildren();
        for (const item of documents) {
          const row = document.createElement('li'), link = document.createElement('a'), date = document.createElement('time');
          link.href = `/editor/${item.id}`; link.textContent = item.title;
          date.dateTime = item.updatedAt; date.textContent = new Date(item.updatedAt).toLocaleString();
          row.append(link, date); list.append(row);
        }
        status.textContent = documents.length ? '' : 'HTML 파일을 열어 첫 문서를 추가하세요.';
      } catch (error) { status.textContent = `문서 목록을 불러오지 못했습니다: ${error.message}`; }
    };
    input.addEventListener('change', async () => {
      const file = input.files?.[0]; if (!file) return;
      status.textContent = 'HTML을 여는 중';
      try {
        const source = await file.text();
        const response = await fetch('/api/documents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: file.name.replace(/\.html?$/i, '') || 'Untitled', html: source }) });
        if (!response.ok) throw new Error(await responseError(response));
        location.href = `/editor/${(await response.json()).id}`;
      } catch (error) { status.textContent = `열지 못했습니다: ${error.message}`; input.value = ''; }
    });
    refresh(); return;
  }
  const title = document.querySelector('#document-title'), save = document.querySelector('#save'), status = document.querySelector('#save-status'), dirtyStatus = document.querySelector('#dirty-status'), saveLabel = document.querySelector('#save-label'), frame = document.querySelector('#document-frame');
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

(() => {
  const id = location.pathname.startsWith('/editor/') ? location.pathname.split('/')[2] : null;
  const frame = document.querySelector('#document-frame');
  const format = document.querySelector('#export-format');
  const button = document.querySelector('#export-button');
  const status = document.querySelector('#export-status');
  if (!id || !frame || !format || !button) return;
  let exporting = false;

  const responseError = async response => {
    const body = await response.text();
    const message = [...new DOMParser().parseFromString(body, 'text/html').querySelectorAll('p')].map(node => node.textContent.trim()).find(text => /^Message:/i.test(text));
    return message?.replace(/^Message:\s*/i, '') || body.slice(0, 220) || `HTTP ${response.status}`;
  };
  const headDocument = async () => {
    const response = await fetch(`/api/documents/${id}`, {method:'HEAD',cache:'no-store'});
    if (!response.ok) throw new Error(`문서 revision 확인 실패 (HTTP ${response.status})`);
    const revision = response.headers.get('ETag'), source = response.headers.get('X-Source-Revision');
    if (!revision || !source) throw new Error('문서 revision을 읽을 수 없습니다.');
    return {revision, source};
  };
  const waitForSource = expected => new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      try {
        const doc = frame.contentDocument;
        if (doc?.readyState === 'complete' && frame.contentWindow?.naiWorkspaceSave
            && doc.querySelector('meta[name="nai-source-revision"]')?.content === expected) {
          clearInterval(timer); resolve(doc); return;
        }
      } catch {}
      if (Date.now() - started > 12_000) {
        clearInterval(timer); reject(new Error('편집 화면이 최신 문서를 불러오지 못했습니다. 다시 시도해 주세요.'));
      }
    }, 50);
  });
  const filenameFrom = response => {
    const value = response.headers.get('Content-Disposition') || '';
    const encoded = value.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
    if (encoded) { try { return decodeURIComponent(encoded); } catch {} }
    return value.match(/filename="([^"]+)"/i)?.[1] || `document.${format.value}`;
  };

  button.addEventListener('click', async () => {
    if (exporting) return;
    const commentCompose = document.querySelector('#comment-compose');
    const commentBody = document.querySelector('#comment-body');
    if (commentCompose && !commentCompose.hidden) {
      status.hidden = false; status.textContent = commentBody?.value.trim()
        ? '작성 중인 코멘트를 먼저 저장하거나 취소해 주세요.'
        : '코멘트 작성 화면을 닫은 뒤 내보내 주세요.';
      return;
    }
    exporting = true;
    window.naiWorkspaceExporting = true;
    const formatValue = format.value;
    const initialDoc = frame.contentDocument;
    const activePageId = formatValue === 'png' || formatValue === 'jpeg'
      ? initialDoc?.querySelector('.page.active')?.dataset.editorId : null;
    const home = document.querySelector('.workspace-bar>a');
    const controls = [format, button, document.querySelector('#save'), document.querySelector('#comments-toggle'), document.querySelector('#document-title')];
    controls.forEach(control => { if (control) control.disabled = true; });
    if (home) home.inert = true;
    frame.inert = true;
    const commentsPanel = document.querySelector('#comments-panel');
    if (commentsPanel) commentsPanel.inert = true;
    status.hidden = false; status.title = ''; status.textContent = '저장하고 내보내는 중';
    try {
      if (typeof window.naiWorkspaceHostSave !== 'function') throw new Error('편집기가 아직 저장할 수 있는 상태가 아닙니다.');
      if (await window.naiWorkspaceHostSave() === false) throw new Error('저장이 취소되어 내보내지 않았습니다.');
      controls.forEach(control => { if (control) control.disabled = true; });
      const current = await headDocument();
      const doc = await waitForSource(current.source);
      let pageIndex = 0;
      if (formatValue === 'png' || formatValue === 'jpeg') {
        const pages = [...doc.querySelectorAll('.page')];
        pageIndex = pages.findIndex(page => page.dataset.editorId === activePageId);
        if (!activePageId || pageIndex < 0) throw new Error('저장 후 현재 페이지가 바뀌었습니다. 페이지를 다시 선택해 주세요.');
      }
      const response = await fetch(`/api/documents/${id}/export`, {
        method: 'POST',
        headers: {'Content-Type':'application/json','If-Match':current.revision},
        body: JSON.stringify({format:formatValue,pageIndex}),
      });
      if (!response.ok) {
        const error = new Error(await responseError(response));
        error.status = response.status;
        throw error;
      }
      const blob = await response.blob();
      const latest = await headDocument();
      if (latest.revision !== current.revision) throw new Error('문서가 내보내는 동안 바뀌었습니다. 파일을 버렸습니다. 다시 내보내 주세요.');
      const link = document.createElement('a'), objectUrl = URL.createObjectURL(blob);
      link.href = objectUrl; link.download = filenameFrom(response); document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      status.textContent = '파일을 내려받았습니다.';
    } catch (error) {
      status.title = error.message;
      status.textContent = error.status === 409 ? '문서 변경 · 다시 내보내기' : `내보내지 못했습니다: ${error.message}`;
    } finally {
      frame.inert = false;
      if (commentsPanel) commentsPanel.inert = false;
      controls.forEach(control => { if (control) control.disabled = false; });
      const save = document.querySelector('#save');
      if (save) save.disabled = typeof frame.contentWindow?.naiWorkspaceSave !== 'function';
      if (home) home.inert = false;
      exporting = false; window.naiWorkspaceExporting = false;
    }
  });
})();

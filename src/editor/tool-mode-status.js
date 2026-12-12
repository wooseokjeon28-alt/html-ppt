(() => {
  const hint = document.createElement('aside');
  hint.className = 'tool-mode-hint';
  hint.dataset.toolModeUi = '';
  hint.dataset.commentUi = '';
  hint.setAttribute('role', 'status');
  hint.setAttribute('aria-live', 'polite');
  hint.hidden = true;
  hint.innerHTML = '<span data-mode-message></span><span class="tool-mode-actions" data-crop-actions hidden><button type="button" data-crop-cancel>취소</button><button type="button" data-crop-done>완료</button></span>';
  document.body.append(hint);
  const message = hint.querySelector('[data-mode-message]');
  const actions = hint.querySelector('[data-crop-actions]');
  let notice = '';
  let noticeTimer;
  function render() {
    const root = document.documentElement;
    const cropping = !!window.naiImageEditor?.isCropping;
    const zooming = root.dataset.canvasZoomMode === 'true';
    const tool = root.dataset.elementTool || (root.classList.contains('nai-comment-cursor') ? 'comment' : '');
    const label = cropping ? '이미지 자르기 · Enter 완료 / Esc 취소' : zooming ? '확대할 영역을 드래그하세요 · Esc 종료' : ({
      text: '텍스트를 놓을 위치를 클릭하세요 · Esc 취소',
      line: '선을 드래그하세요 · Esc 취소',
      shape: '도형을 드래그하세요 · Esc 취소',
      comment: '요소를 클릭하거나 영역을 드래그하세요 · Esc 취소',
    })[tool] || notice;
    hint.hidden = !label;
    document.documentElement.classList.toggle('tool-mode-hint-active', !!label);
    actions.hidden = !cropping;
    message.textContent = notice && !cropping ? notice : label;
  }
  hint.addEventListener('click', event => {
    if (event.target.closest('[data-crop-done]')) window.naiImageEditor?.commitCrop?.();
    if (event.target.closest('[data-crop-cancel]')) window.naiImageEditor?.cancelCrop?.();
  });
  document.addEventListener('nai-image-mode-change', render);
  const observer = new MutationObserver(render);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-element-tool', 'data-canvas-zoom-mode'] });
  window.naiToolModeStatus = {
    announce(value) {
      notice = String(value || '');
      clearTimeout(noticeTimer);
      render();
      if (notice) noticeTimer = setTimeout(() => { notice = ''; render(); }, 3500);
    },
  };
  render();
})();

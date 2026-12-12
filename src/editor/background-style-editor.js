(() => {
  const key = 'nai-background-styles-2027-v1';
  const workspaceKey = 'nai-workspace-background-2027-v1';
  const validColor = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
  let saved = Object.create(null);
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [id, color] of Object.entries(value)) if (validColor(color)) saved[id] = color;
    }
  } catch { /* Keep editing available when browser storage is unavailable. */ }

  const style = document.createElement('style');
  style.textContent = '.background-style-open{position:fixed;z-index:52;height:30px;padding:4px 9px;border:1px solid #ffffff40;border-radius:5px;background:#191919;color:#e2e8df;font:11px/1.2 Nanum,sans-serif;cursor:pointer}.background-style-panel{width:min(250px,calc(100vw - 16px));padding:5px 8px;display:flex;align-items:center;gap:7px}.background-style-panel header{display:flex;align-items:center;margin:0;gap:4px;white-space:nowrap}.background-style-panel header strong,.background-style-panel footer{display:none}.background-style-panel .background-style-row{display:flex;align-items:center;gap:5px;white-space:nowrap}.background-style-panel .background-style-label{display:none}.background-style-panel .text-style-color{display:flex;align-items:center;gap:5px}.background-style-panel .text-style-color input[type=color]{width:34px;height:30px}.background-style-panel .text-style-color input[type=text]{width:90px;min-width:0;height:30px}.background-style-panel[hidden],.background-style-panel [hidden]{display:none!important}@media print{.background-style-open,.background-style-panel{display:none!important}}';
  document.head.append(style);
  const button = document.createElement('button');
  button.id = 'background-style-open';
  button.className = 'background-style-open';
  button.type = 'button';
  button.innerHTML = '<span class="background-style-chip" aria-hidden="true"><span data-background-chip></span></span><span data-background-button-label></span>';
  button.setAttribute('aria-label', '현재 페이지 배경색');
  button.title = '현재 페이지 배경색';

  const panel = document.createElement('aside');
  panel.className = 'text-style-panel background-style-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', '현재 페이지 배경색 편집');
  panel.innerHTML = '<header data-panel-grip><div class="editor-panel-heading"><strong>배경</strong><span data-background-title>페이지 배경색</span></div><button type="button" data-background-close aria-label="닫기">✕</button></header><label class="background-style-row"><span class="background-style-label">Canvas color</span><span class="text-style-color"><input type="color" data-background-color aria-label="Canvas color 선택"><input type="text" id="background-style-hex" data-background-hex maxlength="7" spellcheck="false" aria-label="Canvas color HEX"></span></label><label class="background-style-row" data-workspace-row hidden><span class="background-style-label">Background color</span><span class="text-style-color"><input type="color" data-workspace-color aria-label="Background color 선택"><input type="text" data-workspace-hex maxlength="7" spellcheck="false" aria-label="Background color HEX"></span></label><footer><output aria-live="polite"></output></footer>';
  document.body.append(panel);
  window.naiFloatingPanels?.register(panel, 'background');
  const originalColors = new Map([...document.querySelectorAll('.page .slide')].map(slide => [slide, slide.style.backgroundColor]));
  const color = panel.querySelector('[data-background-color]');
  const hex = panel.querySelector('[data-background-hex]');
  const status = panel.querySelector('output');
  const pageChip = button.querySelector('[data-background-chip]');
  const workspaceChip = button.querySelector('.background-style-chip');
  const buttonLabel = button.querySelector('[data-background-button-label]');
  const workspaceColor = panel.querySelector('[data-workspace-color]');
  const workspaceHex = panel.querySelector('[data-workspace-hex]');
  const workspaceRow = panel.querySelector('[data-workspace-row]');
  let workspaceBackground = null;
  try {
    const value = localStorage.getItem(workspaceKey);
    if (validColor(value)) workspaceBackground = value;
  } catch { /* Keep the default editor background when browser storage is unavailable. */ }
  if (workspaceBackground) document.querySelector('.document-canvas')?.style.setProperty('--editor-workspace-background', workspaceBackground);
  let active = null;
  let editSession = null;

  function scopeOf(slide) {
    const slides = [...document.querySelectorAll('.page .slide')];
    return slide.dataset.editorId || slide.dataset.styleScope || (slide.matches('.cover-photo-study') ? 'selected-cover' : `deck-${slides.indexOf(slide)}`);
  }
  function placeButton() {
    const toolbar = document.body.classList.contains('editor-view') && document.querySelector('.toolbar-actions');
    if (toolbar) {
      if (button.parentElement !== toolbar) toolbar.insertBefore(button, document.querySelector('#overview'));
      const workspaceMode = document.body.classList.contains('editor-view') && !!document.querySelector('.document-canvas');
      workspaceChip.hidden = !workspaceMode;
      buttonLabel.textContent = workspaceMode ? '' : '배경';
      if (workspaceMode) {
        button.setAttribute('aria-label', 'Canvas color 및 Background color');
        button.title = tooltipValues();
      } else {
        button.setAttribute('aria-label', '현재 페이지 배경색');
        button.title = '현재 페이지 배경색';
      }
      return;
    }
    workspaceChip.hidden = true;
    buttonLabel.textContent = '배경색';
    button.setAttribute('aria-label', '현재 페이지 배경색');
    button.title = '현재 페이지 배경색';
    if (!button.isConnected) document.body.append(button);
    const slide = document.querySelector('.page.active .slide');
    if (!slide) return;
    const rect = slide.getBoundingClientRect();
    Object.assign(button.style, { left: `${Math.max(4, rect.left)}px`, top: `${Math.max(68, rect.top - 34)}px` });
  }
  function placePanel() {
    const slide = active?.slide;
    if (!slide) return;
    const rect = slide.getBoundingClientRect();
    if (document.body.classList.contains('editor-view')) { window.naiFloatingPanels?.place(panel, button.getBoundingClientRect()); return; }
    panel.style.left = `${Math.max(4, rect.left)}px`;
    panel.style.top = `${Math.max(60, rect.top - panel.offsetHeight - 8)}px`;
  }
  function close() {
    finishEdit();
    panel.hidden = true;
    button.hidden = false;
    button.setAttribute('aria-pressed', 'false');
    active = null;
  }
  function open() {
    const slide = document.querySelector('.page.active .slide');
    if (!slide) return;
    const workspaceMode = document.body.classList.contains('editor-view') && !!document.querySelector('.document-canvas');
    finishEdit();
    document.activeElement?.blur?.();
    document.querySelector('#text-style-close')?.click();
    window.naiImageEditor?.close?.();
    document.querySelector('[data-line-close]')?.click();
    if (workspaceMode) window.naiLayoutEditor?.selectNodes?.([]);
    active = { slide, id: scopeOf(slide) };
    workspaceRow.hidden = !workspaceMode;
    panel.classList.toggle('background-style-workspace', workspaceMode);
    panel.querySelector('[data-background-title]').textContent = workspaceMode ? '' : slide.closest('.page').dataset.title || '페이지 배경색';
    const current = saved[active.id] || getComputedStyle(slide).backgroundColor;
    const rgb = current.match(/[\d.]+/g)?.slice(0, 3).map(value => Math.round(Number(value)).toString(16).padStart(2, '0'));
    const value = validColor(current) ? current : rgb?.length === 3 ? `#${rgb.join('')}` : '#ffffff';
    color.value = value;
    hex.value = value;
    if (workspaceMode) {
      const background = workspaceBackground || '#171c20';
      workspaceColor.value = background;
      workspaceHex.value = background;
    }
    hex.setCustomValidity('');
    status.textContent = '';
    panel.hidden = false;
    placePanel();
    button.setAttribute('aria-pressed', 'true');
    updateChip(value);
    button.title = tooltipValues(value);
    color.focus({ preventScroll: true });
  }
  function updateChip(pageValue) {
    const slide = active?.slide || document.querySelector('.page.active .slide');
    if (!slide) return;
    const current = pageValue || saved[scopeOf(slide)] || getComputedStyle(slide).backgroundColor;
    const rgb = current.match(/[\d.]+/g)?.slice(0, 3).map(value => Math.round(Number(value)).toString(16).padStart(2, '0'));
    const pageColor = validColor(current) ? current : rgb?.length === 3 ? `#${rgb.join('')}` : '#ffffff';
    pageChip.style.backgroundColor = pageColor;
    workspaceChip.style.backgroundColor = workspaceBackground || 'transparent';
    workspaceChip.style.backgroundImage = workspaceBackground ? 'none' : 'radial-gradient(ellipse at 50% 45%,#252c31 0%,#171c20 68%,#13171a 100%)';
    button.title = tooltipValues(pageColor);
  }
  function tooltipValues(pageValue) {
    const slide = active?.slide || document.querySelector('.page.active .slide');
    const current = pageValue || (slide && (saved[scopeOf(slide)] || getComputedStyle(slide).backgroundColor));
    const rgb = current?.match(/[\d.]+/g)?.slice(0, 3).map(value => Math.round(Number(value)).toString(16).padStart(2, '0'));
    const canvas = validColor(current) ? current : rgb?.length === 3 ? `#${rgb.join('')}` : '#ffffff';
    return `Canvas color: ${canvas}\nBackground color: ${workspaceBackground || 'default gradient'}`;
  }
  function beginEdit() {
    if (!active || (editSession?.id === active.id && editSession.slide === active.slide)) return;
    finishEdit();
    editSession = {
      ...active,
      beforeSaved: Object.hasOwn(saved, active.id) ? saved[active.id] : undefined,
      beforeInline: active.slide.style.backgroundColor,
      beforeColor: color.value,
      changed: false
    };
  }
  function persist() {
    try {
      window.naiWorkspacePersist(key, JSON.stringify(saved));
      status.textContent = '';
    } catch { status.textContent = '현재 탭에서만 유지'; }
  }
  function restore(edit, value, inline) {
    if (value === undefined) delete saved[edit.id]; else saved[edit.id] = value;
    edit.slide.style.backgroundColor = inline;
    persist();
    updateChip();
  }
  function finishEdit() {
    const edit = editSession;
    if (!edit) return;
    editSession = null;
    if (!edit.changed) return;
    persist();
    const afterSaved = saved[edit.id], afterInline = edit.slide.style.backgroundColor;
    window.naiEditHistory?.record({ undo: () => restore(edit, edit.beforeSaved, edit.beforeInline), redo: () => restore(edit, afterSaved, afterInline) });
  }
  function update(value) {
    if (!active || !validColor(value)) return;
    beginEdit();
    if (value.toLowerCase() === editSession.beforeColor.toLowerCase()) {
      editSession.changed = false;
      if (editSession.beforeSaved === undefined) delete saved[editSession.id];
      else saved[editSession.id] = editSession.beforeSaved;
      editSession.slide.style.backgroundColor = editSession.beforeInline;
      return;
    }
    editSession.slide.style.backgroundColor = value;
    saved[editSession.id] = value;
    editSession.changed = true;
    status.textContent = '미리보기';
    updateChip(value);
  }

  function updateWorkspace(value) {
    if (!validColor(value)) return;
    workspaceBackground = value;
    document.querySelector('.document-canvas')?.style.setProperty('--editor-workspace-background', value);
    workspaceChip.style.backgroundColor = value;
    workspaceChip.style.backgroundImage = 'none';
    button.title = tooltipValues();
    status.textContent = '미리보기';
    try {
      localStorage.setItem(workspaceKey, value);
      status.textContent = '';
    } catch { status.textContent = '현재 탭에서만 유지'; }
  }

  const pages = document.querySelectorAll('.page');
  pages.forEach(page => {
    const slide = page.querySelector('.slide');
    const value = slide && saved[scopeOf(slide)];
    if (value) slide.style.backgroundColor = value;
  });
  placeButton();
  updateChip();
  button.addEventListener('click', open);
  panel.querySelector('[data-background-close]').addEventListener('click', close);
  [color, hex].forEach(input => {
    input.addEventListener('focus', beginEdit);
    input.addEventListener('pointerdown', beginEdit);
    input.addEventListener('change', finishEdit);
    input.addEventListener('focusout', finishEdit);
  });
  color.addEventListener('input', () => {
    hex.value = color.value;
    hex.setCustomValidity('');
    update(color.value);
  });
  hex.addEventListener('input', () => {
    const value = hex.value.startsWith('#') ? hex.value : `#${hex.value}`;
    const valid = validColor(value);
    hex.setCustomValidity(valid ? '' : '6자리 색상 코드를 입력하세요. 예: #e0180a');
    if (valid) { color.value = value; update(value); }
  });
  hex.addEventListener('change', () => {
    if (hex.value && !validColor(hex.value.startsWith('#') ? hex.value : `#${hex.value}`)) hex.reportValidity();
  });
  workspaceColor.addEventListener('input', () => { workspaceHex.value = workspaceColor.value; updateWorkspace(workspaceColor.value); });
  workspaceHex.addEventListener('input', () => {
    const value = workspaceHex.value.startsWith('#') ? workspaceHex.value : `#${workspaceHex.value}`;
    const valid = validColor(value);
    workspaceHex.setCustomValidity(valid ? '' : '6자리 색상 코드를 입력하세요. 예: #e0180a');
    if (valid) { workspaceColor.value = value; updateWorkspace(value); }
  });
  workspaceHex.addEventListener('change', () => {
    if (workspaceHex.value && !validColor(workspaceHex.value.startsWith('#') ? workspaceHex.value : `#${workspaceHex.value}`)) workspaceHex.reportValidity();
  });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); button.focus({ preventScroll: true }); }
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) close(); });
  document.querySelector('#slide-select')?.addEventListener('change', close);
  new MutationObserver(() => {
    if (active && document.querySelector('.page.active .slide') !== active.slide) close();
    requestAnimationFrame(() => { placeButton(); updateChip(); });
  }).observe(document.querySelector('#deck'), { subtree: true, attributes: true, attributeFilter: ['class'] });
  new MutationObserver(records => {
    const workspaceMode = document.body.classList.contains('editor-view') && !!document.querySelector('.document-canvas');
    const selectors = '.text-style-panel,.image-style-panel,.background-style-panel,.line-style-panel' + (workspaceMode ? ',.layout-style-panel' : '');
    const opened = records.map(record => record.target).filter(node => node.matches?.(selectors) && !node.hidden).at(-1);
    if (!opened) return;
    document.querySelectorAll(selectors).forEach(node => {
      if (node === opened || node.hidden) return;
      if (node.matches('.layout-style-panel')) { window.naiLayoutEditor?.selectNodes?.([]); return; }
      if (node.matches('.image-style-panel')) { window.naiImageEditor?.close?.(); return; }
      node.querySelector('#text-style-close,[data-background-close],[data-line-close]')?.click();
    });
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('resize', () => { placeButton(); if (!panel.hidden) placePanel(); });
  window.addEventListener('scroll', () => { placeButton(); if (!panel.hidden) placePanel(); }, { passive: true });
  window.addEventListener('storage', event => {
    if (event.key === workspaceKey) {
      if (validColor(event.newValue)) {
        workspaceBackground = event.newValue;
        document.querySelector('.document-canvas')?.style.setProperty('--editor-workspace-background', workspaceBackground);
        workspaceChip.style.backgroundColor = workspaceBackground;
        workspaceChip.style.backgroundImage = 'none';
        button.title = tooltipValues();
      }
      return;
    }
    if (event.key !== key) return;
    finishEdit();
    try {
      const value = JSON.parse(event.newValue);
      if (!value || typeof value !== 'object' || Array.isArray(value)) return;
      saved = Object.fromEntries(Object.entries(value).filter(([, color]) => validColor(color)));
      pages.forEach(page => {
        const slide = page.querySelector('.slide');
        if (slide) slide.style.backgroundColor = saved[scopeOf(slide)] || originalColors.get(slide);
      });
      updateChip();
    } catch { /* Ignore malformed storage from another tab. */ }
  });
})();

(() => {
  const documentId = document.querySelector('meta[name="nai-document-id"]')?.content;
  const keys = ['nai-text-styles-2027-v1','nai-text-content-2027-v1','nai-image-styles-2027-v1','nai-background-styles-2027-v1','nai-line-styles-2027-v1','nai-layout-styles-2027-v1', ...(documentId ? ['nai-elements-2027-v1','nai-comments-2027-v1'] : [])];
  const status = document.querySelector('#workspace-save-status');
  const button = document.querySelector('#workspace-save');
  const revisionKey = 'nai-edits-file-revision-v1';
  const baseKey = 'nai-edits-file-base-v1';
  const sourceKey = 'nai-edits-source-revision-v1';
  const ownerKeys = [...keys.slice(0, 6), ...(documentId ? ['nai-comments-2027-v1'] : [])];
  const pendingWrites = new Map();
  const cancelledAfterPost = Symbol('cancelled after post');
  window.naiWorkspacePersist = (key, value) => {
    if (!ownerKeys.includes(key) || typeof value !== 'string') throw new Error('지원하지 않는 브라우저 편집값입니다');
    try { localStorage.setItem(key, value); pendingWrites.delete(key); document.dispatchEvent(new Event('nai-workspace-edit')); }
    catch (error) { pendingWrites.set(key, value); document.dispatchEvent(new Event('nai-workspace-edit')); throw error; }
  };
  Object.defineProperty(window, 'naiWorkspacePendingWrites', { get: () => pendingWrites.size > 0 });
  const retryPendingWrites = () => {
    for (const [key, value] of pendingWrites) {
      try { localStorage.setItem(key, value); pendingWrites.delete(key); }
      catch { throw new Error('현재 탭 편집 유지. 공간을 확보한 뒤 다시 저장하세요.'); }
    }
  };
  const endpoint = documentId ? `/__nai_edits?document=${encodeURIComponent(documentId)}` : '/__nai_edits';
  const merge = window.naiWorkspaceMerge;
  const ownValue = (object, key) => object && Object.hasOwn(object, key) ? object[key] : undefined;
  const empty = () => Object.fromEntries(keys.map(key => [key, Object.create(null)]));
  document.addEventListener('keydown', event => {
    const saveShortcut = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key?.toLowerCase() === 's';
    if (saveShortcut) event.preventDefault();
    if (document.querySelector('.workspace-conflict-dialog[open]')) event.stopImmediatePropagation();
    if (!saveShortcut) return;
    const parent = window.parent;
    const parentDocument = parent && parent !== window ? parent.document : null;
    if (event.repeat || saving || window.naiWorkspaceExporting || parent?.naiWorkspaceExporting || window.naiCommentBusy || button.disabled || document.querySelector('dialog[open]') || parentDocument?.querySelector('dialog[open]') || parentDocument?.querySelector('#save')?.disabled) return;
    const hostSave = parent !== window && parent?.naiWorkspaceHostSave;
    if (hostSave) hostSave().catch(() => {});
    else button.click();
  }, true);
  let available = false;
  let base = null;
  let unknownBase = false;
  let saving = false;
  let blockedMessage = null;
  let sourceChanged = false;
  const readEdits = () => {
    const edits = empty();
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      let value;
      try { value = raw === null ? Object.create(null) : JSON.parse(raw); } catch { throw new Error(`브라우저 편집값(${key})이 올바른 JSON이 아니어서 저장을 막았습니다. 편집값을 그대로 보존했습니다.`); }
      if (!merge.plain(value) || !merge.safe(value)) throw new Error(`브라우저 편집값(${key})에 안전하지 않거나 지원하지 않는 값이 있어 저장을 막았습니다.`);
      edits[key] = value;
    }
    return edits;
  };
  const normalizeFile = payload => {
    if (payload?.version !== 1 || !merge.plain(payload.edits) || !merge.safe(payload.edits)) throw new Error('저장 파일 형식이 올바르지 않습니다');
    const edits = empty();
    for (const key of keys) {
      const value = payload.edits[key] ?? Object.create(null);
      if (!merge.plain(value) || !merge.safe(value)) throw new Error(`저장 파일의 ${key} 값이 올바르지 않습니다`);
      edits[key] = value;
    }
    return edits;
  };
  const same = (a, b) => keys.every(key => merge.equal(a[key], b[key]));
  const saveState = (edits, nextRevision, nextBase, sourceRevision = null) => {
    if (pendingWrites.size) throw new Error('브라우저 편집값을 저장하지 못했습니다. 다시 저장해 주세요.');
    const stateKeys = [...keys, revisionKey, baseKey, sourceKey];
    const before = Object.fromEntries(stateKeys.map(key => [key, localStorage.getItem(key)]));
    try {
      for (const key of keys) {
        if (Object.keys(edits[key]).length) localStorage.setItem(key, JSON.stringify(edits[key]));
        else localStorage.removeItem(key);
      }
      localStorage.setItem(revisionKey, nextRevision);
      localStorage.setItem(baseKey, JSON.stringify(nextBase));
      if (sourceRevision) localStorage.setItem(sourceKey, sourceRevision);
    } catch (error) {
      for (const key of stateKeys) {
        try { before[key] === null ? localStorage.removeItem(key) : localStorage.setItem(key, before[key]); } catch { /* Keep the original error; the browser may be out of storage. */ }
      }
      throw new Error(`브라우저 저장소 쓰기에 실패했습니다. 기존 편집값은 복구를 시도했습니다. ${error.message}`);
    }
  };
  const getLatest = async () => {
    const response = await fetch(endpoint);
    if (!response.ok) throw new Error(`최신 저장 파일을 읽지 못했습니다 (HTTP ${response.status})`);
    const etag = response.headers.get('ETag');
    if (!etag) throw new Error('저장 파일 revision을 읽을 수 없습니다');
    return { edits: normalizeFile(await response.json()), revision: etag, sourceRevision: response.headers.get('X-Source-Revision') };
  };
  const conflictLabel = path => {
    const key = path[0], id = path[1], property = path.length > 2 ? path.at(-1) : null;
    const labels = { 'nai-text-styles-2027-v1': '글자 스타일', 'nai-text-content-2027-v1': '글 내용', 'nai-image-styles-2027-v1': '이미지', 'nai-background-styles-2027-v1': '배경', 'nai-line-styles-2027-v1': '선', 'nai-layout-styles-2027-v1': '배치', 'nai-elements-2027-v1': '추가한 요소' };
    const attr = { 'nai-text-styles-2027-v1':'data-text-style-id', 'nai-text-content-2027-v1':'data-text-style-id', 'nai-image-styles-2027-v1':'data-image-style-id', 'nai-layout-styles-2027-v1':'data-layout-style-id', 'nai-line-styles-2027-v1':'data-line-id', 'nai-elements-2027-v1':'data-added-element-id' }[key];
    const node = id === undefined || !attr ? null : [...document.querySelectorAll(`[${attr}]`)].find(element => element.getAttribute(attr) === id);
    const slide = key === 'nai-background-styles-2027-v1' ? [...document.querySelectorAll('.slide')].find(element => element.dataset.editorId === id || (element.dataset.styleScope || (element.matches('.cover-photo-study') ? 'selected-cover' : `deck-${[...document.querySelectorAll('.slide')].indexOf(element)}`)) === id) : null;
    const page = node?.closest('.page') || slide?.closest('.page');
    const number = page ? [...document.querySelectorAll('.page')].indexOf(page) + 1 : null;
    const snippet = (node?.textContent || (node?.getAttribute('alt') ?? '')).trim().replace(/\s+/g, ' ').slice(0, 54);
    if (id === undefined) return `${labels[key] || '편집'} · 여러 항목`;
    const itemName = key === 'nai-background-styles-2027-v1' ? '배경' : key === 'nai-line-styles-2027-v1' ? '장식 선' : labels[key] || '요소';
    return `${number ? `${number}페이지 · ` : ''}${itemName}${snippet ? ` · “${snippet}”` : ''}${property ? ` · ${propertyNames[property] || '속성'}` : ''}`;
  };
  const propertyNames = { x:'가로 위치', y:'세로 위치', width:'너비', height:'높이', rotation:'회전', vectorWidth:'너비', vectorHeight:'높이', shapeFill:'채우기', shapeBorder:'테두리', imageWidth:'사진 너비', imageX:'사진 가로 위치', imageY:'사진 세로 위치', color:'색상', fontSize:'글자 크기', text:'내용', zoom:'확대', cropX:'가로 자르기', cropY:'세로 자르기', fit:'사진 맞춤', opacity:'투명도', lineHeight:'줄 간격', letterSpacing:'자간', letterSpacingPercent:'자간', backgroundColor:'배경색', borderRadius:'모서리', dx1:'선 시작 가로', dy1:'선 시작 세로', dx2:'선 끝 가로', dy2:'선 끝 세로', fontFamily:'글꼴', fontWeight:'굵기', textAlign:'정렬' };
  const valueText = (key, value) => {
    if (value === undefined) return '편집 없음 · 기본 모양';
    if (value === null) return '없음';
    if (typeof value === 'string') return value;
    if (typeof value === 'number') {
      const amount = Math.round(value * 10) / 10;
      if (key === 'lineHeight' && value <= 4) return `${Math.round(value * 100)}%`;
      if (key === 'opacity') return `${Math.round(value * 100)}%`;
      if (key === 'rotation') return `${amount}°`;
      return `${amount}${['x','y','width','height','vectorWidth','vectorHeight','imageWidth','imageX','imageY','fontSize','lineHeight','letterSpacing','dx1','dy1','dx2','dy2'].includes(key) ? ' px' : ['zoom','cropX','cropY','letterSpacingPercent'].includes(key) ? '%' : ''}`;
    }
    if (typeof value === 'boolean') return value ? '켜짐' : '꺼짐';
    return '세부 편집값';
  };
  const elementSummary = (key, state, other) => {
    if (state === undefined) return ['기본 모양 · 편집 없음'];
    if (typeof state === 'string') return [state];
    if (!state || typeof state !== 'object') return [valueText('', state)];
    const names = new Set([...Object.keys(state), ...Object.keys(merge.plain(other) ? other : {})]);
    return [...names].filter(name => !['id','uuid','kind','element','selector'].includes(name) && !merge.equal(ownValue(state, name), ownValue(other, name))).map(name => `${propertyNames[name] || '기타 설정'}: ${valueText(name, ownValue(state, name))}`);
  };
  const attachPhoto = (card, conflict, side, state) => {
    if (conflict.path[0] !== 'nai-image-styles-2027-v1') return;
    const img = [...document.querySelectorAll('img[data-image-style-id]')].find(node => node.getAttribute('data-image-style-id') === conflict.path[1]);
    if (!img || !(img.currentSrc || img.src)) return;
    const frame = document.createElement('div'); frame.className = 'wc-photo';
    const photo = document.createElement('img'); photo.src = img.currentSrc || img.src; photo.alt = '';
    const drawnFrame = [...document.querySelectorAll('.image-style-frame[data-image-style-id]')].find(node => node.getAttribute('data-image-style-id') === conflict.path[1]);
    const bounds = img.getBoundingClientRect();
    let objectPosition = '50% 50%';
    try { objectPosition = getComputedStyle(img).objectPosition || objectPosition; } catch { /* Use centered crop when computed style is unavailable. */ }
    const position = objectPosition.split(/\s+/).map(value => ['left','top'].includes(value) ? 0 : ['right','bottom'].includes(value) ? 100 : Number.isFinite(Number.parseFloat(value)) ? Number.parseFloat(value) : 50);
    let defaultFit = 'cover';
    try { defaultFit = getComputedStyle(img).objectFit === 'contain' ? 'contain' : defaultFit; } catch { /* Use cover when computed style is unavailable. */ }
    const style = { width: Number.parseFloat(drawnFrame?.style.width) || bounds.width || 180, height: Number.parseFloat(drawnFrame?.style.height) || bounds.height || 110, cropX: position[0], cropY: position[1], zoom: 100, fit: defaultFit, ...(state && typeof state === 'object' ? state : {}) };
    const fit = style.fit === 'contain' ? 'contain' : 'cover';
    const viewport = document.createElement('span'); viewport.className = 'wc-photo-viewport';
    const width = Math.max(1, Number(style.width) || 180), height = Math.max(1, Number(style.height) || 110);
    const scale = Math.min(200 / width, 110 / height);
    viewport.style.width = `${width * scale}px`; viewport.style.height = `${height * scale}px`;
    photo.style.objectFit = 'fill';
    const draw = () => {
      const nw = photo.naturalWidth || width, nh = photo.naturalHeight || height;
      if (Number.isFinite(style.imageWidth) && Number.isFinite(style.imageX) && Number.isFinite(style.imageY)) {
        photo.style.width = `${style.imageWidth * scale}px`; photo.style.height = `${style.imageWidth * nh / nw * scale}px`;
        photo.style.left = `${style.imageX * scale}px`; photo.style.top = `${style.imageY * scale}px`;
        return;
      }
      const fitScale = fit === 'contain' ? Math.min(width / nw, height / nh) : Math.max(width / nw, height / nh);
      const drawWidth = nw * fitScale * (Number(style.zoom) || 100) / 100 * scale;
      const drawHeight = nh * fitScale * (Number(style.zoom) || 100) / 100 * scale;
      photo.style.width = `${drawWidth}px`; photo.style.height = `${drawHeight}px`;
      photo.style.left = `${(width * scale - drawWidth) * (Number.isFinite(Number(style.cropX)) ? Number(style.cropX) : 50) / 100}px`;
      photo.style.top = `${(height * scale - drawHeight) * (Number.isFinite(Number(style.cropY)) ? Number(style.cropY) : 50) / 100}px`;
    };
    photo.addEventListener('load', draw); draw(); viewport.append(photo); frame.append(viewport);
    const label = document.createElement('span'); label.className = 'wc-photo-label'; label.textContent = '사진 크롭 예시'; frame.append(label); card.append(frame);
  };
  const attachTextExample = (card, conflict, side, state) => {
    if (!['nai-text-styles-2027-v1','nai-text-content-2027-v1'].includes(conflict.path[0])) return;
    const node = [...document.querySelectorAll('[data-text-style-id]')].find(item => item.getAttribute('data-text-style-id') === conflict.path[1]);
    if (!node) return;
    const sample = document.createElement('span'); sample.className = 'wc-text-example';
    const value = conflict.path[0] === 'nai-text-content-2027-v1' && (side === 'local' ? conflict.local : conflict.remote);
    sample.textContent = (typeof value === 'string' ? value : node.textContent || '글자 예시').trim() || '글자 예시';
    try { const computed = getComputedStyle(node); sample.style.color = computed.color; sample.style.fontSize = conflict.path[0] === 'nai-text-content-2027-v1' ? '17px' : `${Math.max(12, Math.min(26, Number.parseFloat(computed.fontSize) || 17))}px`; sample.style.fontWeight = computed.fontWeight; } catch { /* Keep the readable preview defaults. */ }
    if (state && typeof state === 'object') {
      if (typeof state.color === 'string') sample.style.color = state.color;
      if (Number.isFinite(state.fontSize)) sample.style.fontSize = `${Math.max(12, Math.min(26, state.fontSize))}px`;
      if (typeof state.fontWeight === 'string' || typeof state.fontWeight === 'number') sample.style.fontWeight = state.fontWeight;
      if (typeof state.fontFamily === 'string') sample.style.fontFamily = state.fontFamily;
    }
    const previewBox = document.createElement('span'); previewBox.className = 'wc-text-preview';
    const label = document.createElement('span'); label.className = 'wc-photo-label'; label.textContent = '글자 예시';
    previewBox.append(sample, label);
    const rgb = sample.style.color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
    const lightText = !rgb || rgb.reduce((sum, value, index) => sum + value * [0.2126,0.7152,0.0722][index], 0) > 145;
    previewBox.style.background = lightText ? '#28332f' : '#f3f4f2'; label.style.color = lightText ? '#f3f4f2' : '#34433e';
    card.append(previewBox);
  };
  const askConflicts = (conflicts, resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'workspace-conflict-dialog';
    dialog.setAttribute('aria-labelledby', 'workspace-conflict-title');
    if (!document.querySelector('#workspace-conflict-style')) {
      const style = document.createElement('style'); style.id = 'workspace-conflict-style';
      style.textContent = `.workspace-conflict-dialog{box-sizing:border-box;display:flex;flex-direction:column;width:min(1120px,calc(100vw - 40px));max-width:none;max-height:calc(100vh - 32px);padding:0;border:1px solid #cbd2d0;border-radius:16px;background:#f6f7f5;color:#182220;font:16px/1.45 system-ui,sans-serif;box-shadow:0 24px 90px #0006;overflow:hidden}.workspace-conflict-dialog::backdrop{background:#101715b8}.workspace-conflict-dialog *{box-sizing:border-box}.workspace-conflict-dialog h2,.workspace-conflict-dialog h3,.workspace-conflict-dialog p{font-family:system-ui,sans-serif;letter-spacing:normal;text-transform:none}.wc-head{flex:none;padding:24px 28px 16px;background:#f6f7f5;border-bottom:1px solid #d9dfdc}.wc-head h2{margin:0 0 6px;font-size:24px;line-height:1.25}.wc-head p{margin:0;color:#56625e}.wc-progress{display:block;margin-top:12px;color:#42524c;font-size:14px;font-weight:650}.wc-body{flex:1;min-height:0;overflow-y:auto;padding:20px 28px 40px}.workspace-conflict-row{margin:0 0 20px;padding:0 0 20px;border:0;border-bottom:1px solid #d7ded9}.workspace-conflict-row h3{margin:0 0 12px;font-size:17px}.wc-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.wc-choice{display:flex;align-items:flex-start;gap:12px;min-width:0;min-height:132px;padding:16px;border:2px solid #bac5bf;border-radius:12px;background:#fff;color:#1d2824;cursor:pointer}.wc-choice:has(input:checked){border-color:#13795b;background:#eaf5f0;box-shadow:0 0 0 2px #13795b22}.wc-choice:focus-within{outline:3px solid #2073bf;outline-offset:2px}.wc-choice input{width:22px;height:22px;flex:none;margin:0;accent-color:#13795b}.wc-choice-main{min-width:0;flex:1}.wc-choice-title{display:block;margin-bottom:8px;font-weight:750}.wc-choice-summary{display:grid;gap:4px;color:#34433e;font-size:14px;overflow-wrap:anywhere}.wc-photo{display:flex;flex-direction:column;align-items:center;gap:4px;margin-top:10px}.wc-photo-viewport{position:relative;display:block;overflow:hidden;border-radius:7px;background:#e1e5e2}.wc-photo-viewport img{position:absolute;max-width:none;max-height:none;border:0;outline:0;object-fit:fill;transform:none;pointer-events:none}.wc-photo-label{color:#4b5a54;font-size:12px}.wc-text-preview{display:flex;flex-direction:column;gap:5px;margin-top:10px;padding:8px 10px;border-radius:7px;background:#28332f;color:#fff;overflow-wrap:anywhere}.wc-text-example{color:#fff;font-size:17px;line-height:1.25;pointer-events:none}.wc-color-swatch{display:inline-block;width:18px;height:18px;margin-left:6px;border:1px solid #79847f;border-radius:4px;vertical-align:middle}.wc-foot{flex:none;display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px 28px;background:#fff;border-top:1px solid #d9dfdc}.wc-actions{display:flex;gap:10px}.wc-foot button{min-height:48px;padding:8px 18px;border:1px solid #67746e;border-radius:9px;background:#fff;color:#1d2824;font:650 15px system-ui,sans-serif;cursor:pointer}.wc-foot #wc-confirm{border-color:#176b51;background:#176b51;color:#fff}.wc-foot #wc-confirm:disabled{border-color:#aeb7b2;background:#d9dedb;color:#56615c;cursor:not-allowed}.workspace-conflict-dialog :focus-visible{outline:3px solid #2073bf;outline-offset:2px}@media(max-width:760px){.wc-choices{grid-template-columns:1fr}.wc-head,.wc-body{padding-left:18px;padding-right:18px}.wc-foot{padding:12px 18px}}`;
      style.textContent += `.wc-choice-summary,.wc-text-example{white-space:pre-wrap}.workspace-conflict-dialog .wc-head,.workspace-conflict-dialog .wc-foot{position:static;inset:auto;width:auto;height:auto;margin:0}.workspace-conflict-dialog .wc-body{position:static;inset:auto;width:auto;height:auto;margin:0;display:block}.workspace-conflict-dialog .wc-choice{display:grid;grid-template-columns:22px minmax(0,1fr)}.workspace-conflict-dialog .wc-choice-main{grid-column:2;min-width:0}.workspace-conflict-dialog .wc-photo,.workspace-conflict-dialog .wc-text-preview{grid-column:1/-1;min-width:0;width:100%}.workspace-conflict-dialog .wc-text-preview .wc-photo-label{color:#f3f4f2}`;
      if (document.head) document.head.append(style); else document.body.append(style);
    }
    const head = document.createElement('header'); head.className = 'wc-head';
    const title = document.createElement('h2');
    title.id = 'workspace-conflict-title';
    title.textContent = '어떤 수정을 남길까요?';
    const lead = document.createElement('p');
    lead.textContent = '각 항목의 선택을 마쳐야 저장할 수 있습니다. 취소하면 브라우저 편집과 저장 파일을 그대로 둡니다.';
    const progress = document.createElement('span'); progress.className = 'wc-progress';
    const form = document.createElement('main'); form.className = 'wc-body';
    const choices = Object.create(null);
    const confirm = document.createElement('button');
    confirm.id = 'wc-confirm'; confirm.type = 'button'; confirm.textContent = '선택한 내용 저장'; confirm.disabled = true;
    const cancel = document.createElement('button');
    cancel.type = 'button'; cancel.textContent = '취소';
    const updateProgress = () => {
      const count = Object.keys(choices).length;
      progress.textContent = count === conflicts.length ? `${conflicts.length}개 중 ${count}개 선택됨 · 저장할 수 있습니다` : `${conflicts.length}개 중 ${count}개 선택 · ${conflicts.length - count}개 남음`;
      confirm.disabled = count !== conflicts.length;
    };
    conflicts.forEach((conflict, index) => {
      const row = document.createElement('section'); row.className = 'workspace-conflict-row';
      const heading = document.createElement('h3'); heading.textContent = conflictLabel(conflict.path); row.append(heading);
      const cards = document.createElement('div'); cards.className = 'wc-choices';
      const property = conflict.path.length > 2 ? conflict.path.at(-1) : null;
      const entity = conflict.entity || {};
      const stateFor = side => property ? (side === 'local' ? entity.local : entity.remote) : (side === 'local' ? conflict.local : conflict.remote);
      for (const [side, label] of [['local','지금 화면 유지'],['remote','저장된 수정 사용']]) {
        const choice = document.createElement('label'); choice.className = 'wc-choice';
        const radio = document.createElement('input'); radio.type = 'radio'; radio.name = `workspace-conflict-${index}`; radio.value = side;
        radio.addEventListener('change', () => { choices[JSON.stringify(conflict.path)] = side; updateProgress(); });
        const main = document.createElement('span'); main.className = 'wc-choice-main';
        const caption = document.createElement('span'); caption.className = 'wc-choice-title'; caption.textContent = label;
        const summary = document.createElement('span'); summary.className = 'wc-choice-summary';
        const state = stateFor(side);
        if (conflict.path[0] === 'nai-text-content-2027-v1') summary.textContent = '글 내용';
        else if (property) summary.textContent = `${propertyNames[property] || '기타 설정'}: ${valueText(property, side === 'local' ? conflict.local : conflict.remote)}`;
        else elementSummary(conflict.path[0], state, stateFor(side === 'local' ? 'remote' : 'local')).forEach(line => { const item = document.createElement('span'); item.textContent = line; summary.append(item); });
        const color = property === 'color' || property === 'backgroundColor' ? (side === 'local' ? conflict.local : conflict.remote) : typeof state === 'string' && conflict.path[0] === 'nai-background-styles-2027-v1' ? state : state && (state.color || state.backgroundColor);
        if (typeof color === 'string' && typeof CSS !== 'undefined' && CSS.supports('color', color)) { const swatch = document.createElement('span'); swatch.className = 'wc-color-swatch'; swatch.style.backgroundColor = color; swatch.setAttribute('aria-label', '색상 미리보기'); summary.append(swatch); }
        main.append(caption, summary); choice.append(radio, main); attachPhoto(choice, conflict, side, state); attachTextExample(choice, conflict, side, state); cards.append(choice);
      }
      row.append(cards); form.append(row);
    });
    cancel.addEventListener('click', () => dialog.close('cancel'));
    confirm.addEventListener('click', () => dialog.close('resolve'));
    const footer = document.createElement('footer'); footer.className = 'wc-foot';
    const hint = document.createElement('span'); hint.setAttribute('aria-live', 'polite'); footer.append(hint);
    const actions = document.createElement('div'); actions.className = 'wc-actions'; actions.append(cancel, confirm); footer.append(actions);
    head.append(title, lead, progress); dialog.append(head, form, footer); document.body.append(dialog); updateProgress();
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'resolve' ? choices : null); });
    dialog.showModal();
  };
  const mergeEdits = (local, remote, baseEdits, unknownBase = false) => {
    const merged = empty(); const conflicts = [];
    for (const key of keys) {
      if (unknownBase) {
        merged[key] = Object.assign(Object.create(null), remote[key]);
        for (const id of new Set([...Object.keys(local[key]), ...Object.keys(remote[key])])) {
          const localValue = ownValue(local[key], id), remoteValue = ownValue(remote[key], id);
          if (merge.equal(localValue, remoteValue)) continue;
          conflicts.push({ path: [key, id], base: undefined, local: localValue, remote: remoteValue });
        }
        continue;
      }
      const result = merge.merge(unknownBase ? Object.create(null) : baseEdits[key], local[key], remote[key], unknownBase);
      merged[key] = result.value;
      conflicts.push(...result.conflicts.map(item => ({ ...item, path: [key, ...item.path], entity: { local: item.path.length > 1 ? ownValue(local[key], item.path[0]) : undefined, remote: item.path.length > 1 ? ownValue(remote[key], item.path[0]) : undefined } })));
    }
    return { edits: merged, conflicts };
  };
  const commitStartup = (latest, result) => {
    const edits = merge.resolve(result.edits, result.conflicts, Object.create(null));
    saveState(edits, latest.revision, latest.edits, latest.sourceRevision);
    base = latest.edits; available = true;
    status.textContent = '워크스페이스 저장 가능';
    if (sourceChanged) location.reload();
  };
  try {
    const request = new XMLHttpRequest();
    request.open('GET', endpoint, false); request.send();
    if (request.status !== 200) throw new Error(`최신 저장 파일을 읽지 못했습니다 (HTTP ${request.status})`);
    const latestRevision = request.getResponseHeader('ETag');
    if (!latestRevision) throw new Error('저장 파일 revision을 읽을 수 없습니다');
    const sourceRevision = request.getResponseHeader('X-Source-Revision');
    const loadedSourceRevision = document.querySelector('meta[name="nai-source-revision"]')?.content;
    sourceChanged = !!(sourceRevision && loadedSourceRevision && sourceRevision !== loadedSourceRevision);
    const latest = { edits: normalizeFile(JSON.parse(request.responseText)), revision: latestRevision, sourceRevision };
    const local = readEdits();
    const priorRevision = localStorage.getItem(revisionKey);
    let storedBase = null;
    try { const raw = localStorage.getItem(baseKey); storedBase = raw && priorRevision ? normalizeFile({ version: 1, edits: JSON.parse(raw) }) : null; } catch { storedBase = null; }
    const legacySameRevision = !storedBase && priorRevision === latest.revision;
    const hasNoLocalState = same(local, empty()) && priorRevision === null && !storedBase;
    const hasUnknownBase = !storedBase && !legacySameRevision && (priorRevision !== null || !same(local, empty()));
    const result = mergeEdits(local, latest.edits, storedBase || latest.edits, hasUnknownBase);
    if (hasNoLocalState) commitStartup(latest, { edits: latest.edits, conflicts: [] });
    else if (!result.conflicts.length) commitStartup(latest, result);
    else {
      blockedMessage = '저장 파일과 브라우저 편집이 겹칩니다. 각 충돌 항목을 골라 저장하세요.';
      status.textContent = blockedMessage;
      base = storedBase || latest.edits; unknownBase = hasUnknownBase;
      available = true;
      const showStartupConflict = () => saveCurrent().catch(error => { status.textContent = `저장하지 않았습니다: ${error.message}`; });
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showStartupConflict, { once: true });
      else window.setTimeout(showStartupConflict, 0);
    }
  } catch (error) {
    blockedMessage = error.message;
    status.textContent = blockedMessage;
    button.disabled = true;
  }
  const finishPost = async (edits, expectedRevision, rawSnapshot, snapshotLocal, sourceRevision = null, forceReload = false, attempt = 0, needsReload = false) => {
    const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'If-Match': expectedRevision }, body: JSON.stringify({ version: 1, edits }) });
    if (response.status === 409) return false;
    if (!response.ok) {
      const detail = (await response.text()).trim();
      throw new Error(detail && !detail.startsWith('<') ? detail.slice(0, 240) : `저장 서버가 요청을 거부했습니다 (HTTP ${response.status})`);
    }
    const nextRevision = response.headers.get('ETag');
    if (!nextRevision) throw new Error('저장은 완료됐지만 새 revision을 받지 못했습니다');
    retryPendingWrites();
    const currentRaw = Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)]));
    const current = readEdits();
    const changedWhilePending = rawSnapshot && keys.some(key => localStorage.getItem(key) !== rawSnapshot[key]);
    if (changedWhilePending) {
      const pending = mergeEdits(current, edits, snapshotLocal || edits);
      let selected = pending.edits;
      if (pending.conflicts.length) {
        const choices = await new Promise(resolve => askConflicts(pending.conflicts, resolve));
        if (!choices) { retryPendingWrites(); available = true; button.disabled = false; throw new Error('저장된 편집은 반영됐지만 진행 중 새 편집이 남아 있습니다. 다시 저장하세요.'); }
        retryPendingWrites();
        if (keys.some(key => localStorage.getItem(key) !== currentRaw[key])) {
          available = true; button.disabled = false;
          const retried = await saveCurrentWork(attempt + 1, needsReload);
          return retried === false ? cancelledAfterPost : true;
        }
        selected = merge.resolve(pending.edits, pending.conflicts, choices);
      }
      const reloadAfterSave = needsReload || !same(selected, current);
      saveState(selected, nextRevision, edits, sourceRevision);
      base = edits; unknownBase = false; available = true;
      if (await saveCurrentWork(attempt + 1, reloadAfterSave) === false) return cancelledAfterPost;
      return true;
    }
    const changed = forceReload || !same(edits, current);
    saveState(edits, nextRevision, edits, sourceRevision);
    base = edits; unknownBase = false; available = true; button.disabled = false;
    if (changed || needsReload) location.reload();
    else status.textContent = '워크스페이스에 저장됨';
    return true;
  };
  const saveCurrentWork = async (startAttempt = 0, needsReload = false) => {
    needsReload ||= sourceChanged;
    if (!available) throw new Error(blockedMessage || '저장 서버를 사용할 수 없습니다');
    for (let attempt = startAttempt; attempt < 4; attempt++) {
      retryPendingWrites();
      const rawSnapshot = Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)]));
      const local = readEdits();
      const latest = await getLatest();
      retryPendingWrites();
      const loadedSource = document.querySelector('meta[name="nai-source-revision"]')?.content;
      if (loadedSource && latest.sourceRevision && loadedSource !== latest.sourceRevision) needsReload = true;
      const result = mergeEdits(local, latest.edits, base, unknownBase);
      if (result.conflicts.length) {
        available = false; button.disabled = true;
        return await new Promise((resolve, reject) => askConflicts(result.conflicts, async choices => {
          try {
            if (!choices) { available = true; button.disabled = false; status.textContent = '충돌 선택을 취소했습니다. 브라우저 편집은 저장하지 않았습니다.'; return resolve(false); }
            retryPendingWrites();
            if (keys.some(key => localStorage.getItem(key) !== rawSnapshot[key])) { available = true; button.disabled = false; return resolve(await saveCurrentWork(attempt + 1, needsReload)); }
            const selected = merge.resolve(result.edits, result.conflicts, choices);
            const saved = await finishPost(selected, latest.revision, rawSnapshot, local, latest.sourceRevision, true, attempt, needsReload);
            if (saved === cancelledAfterPost) return resolve(false);
            if (saved) return resolve(true);
            available = true; button.disabled = false;
            resolve(await saveCurrentWork(attempt + 1, needsReload));
          } catch (error) { available = true; button.disabled = false; reject(error); }
        }));
      }
      if (keys.some(key => localStorage.getItem(key) !== rawSnapshot[key])) continue;
      const saved = await finishPost(result.edits, latest.revision, rawSnapshot, local, latest.sourceRevision, false, attempt, needsReload);
      if (saved === cancelledAfterPost) return false;
      if (saved) return true;
    }
    throw new Error('저장 파일이 계속 바뀌었습니다. 잠시 후 다시 저장하세요. 브라우저 편집은 보존했습니다.');
  };
  const saveCurrent = async () => {
    if (saving) throw new Error('저장이 이미 진행 중입니다');
    saving = true;
    try { document.dispatchEvent(new Event('nai-before-save')); return await saveCurrentWork(); }
    finally { saving = false; }
  };
  window.naiWorkspaceSave = saveCurrent;
  button.addEventListener('click', async () => {
    button.disabled = true; status.textContent = '저장 중';
    try { await saveCurrent(); }
    catch (error) { status.textContent = `저장 실패: ${error.message}`; }
    finally { button.disabled = !available; }
  });
})();

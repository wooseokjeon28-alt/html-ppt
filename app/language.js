(() => {
  const STORAGE_KEY = 'slideform.language';
  const TEXT = {
    '내 문서': 'My documents',
    '내 문서로 돌아가기': 'Back to my documents',
    '문서 제목': 'Document title',
    '불러오는 중': 'Loading',
    '저장': 'Save',
    '저장 중': 'Saving',
    '저장됨': 'Saved',
    '다시 저장': 'Save again',
    '수정 요청': 'Review request',
    '수정 요청 목록': 'Review requests',
    '수정 요청 닫기': 'Close review requests',
    '현재 페이지부터 발표': 'Present from current page',
    '더 보기': 'More options',
    '내보내기 형식': 'Export format',
    'PDF · 모든 페이지': 'PDF · All pages',
    'HTML · 모든 페이지': 'HTML · All pages',
    'PNG · 현재 페이지': 'PNG · Current page',
    'JPEG · 현재 페이지': 'JPEG · Current page',
    '내보내기': 'Export',
    '미리보기': 'Preview',
    '저장하고 내보내는 중': 'Saving and exporting',
    '파일을 내려받았습니다.': 'File downloaded.',
    '문서 변경 · 다시 내보내기': 'Document changed · export again',
    '코멘트 작성 화면을 닫은 뒤 내보내 주세요.': 'Close the review request before exporting.',
    '작성 중인 코멘트를 먼저 저장하거나 취소해 주세요.': 'Save or cancel the comment draft before continuing.',
    '인쇄 / PDF': 'Print / PDF',
    '프레젠테이션 안내': 'Presentation notice',
    '프레젠테이션 종료': 'Exit presentation',
    '안내 닫기': 'Dismiss notice',
    '닫기': 'Close',
    '문서 제목이 바뀌었습니다': 'The document title has changed',
    '최신 제목:': 'Latest title:',
    '내 입력:': 'Your title:',
    '최신 제목 사용': 'Use latest title',
    '내 제목 사용': 'Use my title',
    '취소': 'Cancel',
    '수정 요청 작성': 'Write a review request',
    '원하는 수정을 적어 주세요': 'Describe the requested change',
    '코멘트 복사': 'Copy comment',
    '코멘트 삭제': 'Delete comment',
    '코멘트 저장': 'Save comment',
    '변경 저장': 'Save changes',
    '선택': 'Select',
    '수정 요청 추가': 'Add review request',
    '수정 요청 취소': 'Cancel review request',
    '텍스트 추가': 'Add text',
    '선 추가': 'Add line',
    '도형 추가': 'Add shape',
    '도형 선택': 'Choose shape',
    '도형 종류': 'Shape type',
    '원': 'Circle',
    '사각형': 'Rectangle',
    '삼각형': 'Triangle',
    '별': 'Star',
    '이미지 업로드': 'Upload image',
    '전체 보기': 'Overview',
    '페이지 목록': 'Page list',
    '페이지 목록 접기': 'Collapse page list',
    '페이지 목록 펼치기': 'Expand page list',
    '이전 페이지': 'Previous page',
    '다음 페이지': 'Next page',
    '페이지 선택': 'Select page',
    '축소': 'Zoom out',
    '확대': 'Zoom in',
    '배경': 'Background',
    '배경색': 'Background color',
    '배경 색상': 'Background color',
    '현재 페이지 배경색': 'Current page background color',
    '현재 페이지 배경색 편집': 'Edit current page background',
    '페이지 색상': 'Page color',
    '페이지 색상 선택': 'Choose page color',
    '페이지 색상 HEX': 'Page color HEX',
    '페이지 색상 초기화': 'Reset page color',
    '모든 페이지에 적용': 'Apply to all pages',
    '작업공간 색상': 'Workspace color',
    '페이지 색상 및 작업공간 색상': 'Page and workspace colors',
    '초기화': 'Reset',
    '초기화 미리보기': 'Preview reset',
    '텍스트': 'Text',
    '텍스트 박스': 'Text box',
    '선택한 텍스트 스타일': 'Selected text style',
    '글꼴': 'Font',
    '글꼴 검색': 'Search fonts',
    '포함된 폰트': 'Included fonts',
    'Mac / 시스템 폰트': 'Mac / system fonts',
    '폰트 미리보기': 'Font preview',
    '원래 폰트': 'Original font',
    '굵기': 'Weight',
    '글꼴 굵기': 'Font weight',
    '크기': 'Size',
    '글자 크기 미리 설정': 'Font size presets',
    '문자 서식': 'Text formatting',
    '굵게': 'Bold',
    '기울임꼴': 'Italic',
    '밑줄': 'Underline',
    '취소선': 'Strikethrough',
    '글자 색상': 'Text color',
    '색상 선택': 'Choose color',
    '색상 코드': 'Color code',
    '글자 정렬': 'Text alignment',
    '왼쪽 정렬': 'Align left',
    '가운데 정렬': 'Align center',
    '오른쪽 정렬': 'Align right',
    '양쪽 정렬': 'Justify',
    '줄 간격': 'Line spacing',
    '줄 간격 가로 조절': 'Adjust line spacing horizontally',
    '자간': 'Letter spacing',
    '자간 가로 조절': 'Adjust letter spacing horizontally',
    '드래그하거나 화살표 키로 줄 간격 조절': 'Drag or use arrow keys to adjust line spacing',
    '드래그하거나 화살표 키로 자간 조절': 'Drag or use arrow keys to adjust letter spacing',
    '텍스트 상자 크기 방식': 'Text box sizing',
    '자동 너비': 'Auto width',
    '자동 너비 · 한 줄 길이에 맞춰 너비 조절': 'Auto width · fit to one line',
    '자동 높이': 'Auto height',
    '자동 높이 · 너비에 맞춰 줄 바꿈, 높이 자동 조절': 'Auto height · wrap to width and adjust height',
    '고정 크기': 'Fixed size',
    '고정 크기 · 너비와 높이 유지': 'Fixed size · keep width and height',
    '텍스트 속성 초기화': 'Reset text properties',
    '서식 초기화': 'Reset formatting',
    '원래 서식': 'Original formatting',
    '이미지': 'Image',
    '불투명도': 'Opacity',
    '뒤집기': 'Flip',
    '좌우 뒤집기': 'Flip horizontally',
    '상하 뒤집기': 'Flip vertically',
    '이미지 교체': 'Replace image',
    '이미지를 확인하고 있습니다…': 'Checking image…',
    '이미지를 교체했습니다': 'Image replaced',
    '이미지를 교체할 수 없습니다.': 'Could not replace image.',
    '선 편집': 'Edit line',
    '선': 'Line',
    '색상': 'Color',
    '선 색상': 'Line color',
    '두께': 'Width',
    '두께 조절, 가로로 끌기': 'Adjust width by dragging horizontally',
    '가로로 끌어 두께 조절': 'Drag horizontally to adjust width',
    '선 두께 (px)': 'Line width (px)',
    '선 모양': 'Line style',
    '실선': 'Solid',
    '파선': 'Dashed',
    '점선': 'Dotted',
    '시작': 'Start',
    '끝': 'End',
    '시작 표시': 'Start marker',
    '끝 표시': 'End marker',
    '시작 화살표': 'Start arrow',
    '끝 화살표': 'End arrow',
    '둥근 끝': 'Rounded ends',
    '선 끝점 시작 이동': 'Move line start point',
    '선 끝점 끝 이동': 'Move line end point',
    '배치 편집': 'Layout editing',
    '정렬': 'Align',
    '정렬 및 분배': 'Align and distribute',
    '왼쪽 맞춤': 'Align left',
    '가로 가운데 맞춤': 'Align horizontally centered',
    '오른쪽 맞춤': 'Align right',
    '위쪽 맞춤': 'Align top',
    '세로 가운데 맞춤': 'Align vertically centered',
    '아래쪽 맞춤': 'Align bottom',
    '가로 간격 분배': 'Distribute horizontally',
    '세로 간격 분배': 'Distribute vertically',
    '가로 분배': 'Distribute horizontally',
    '세로 분배': 'Distribute vertically',
    '도형 스타일': 'Shape style',
    '채우기': 'Fill',
    '테두리': 'Border',
    '채우기 불투명도': 'Fill opacity',
    '테두리 불투명도': 'Border opacity',
    '없음': 'None',
    '모서리 반경': 'Corner radius',
    '모든 모서리 반경 (px)': 'All corner radii (px)',
    '개별 모서리 반경 편집': 'Edit individual corner radii',
    '왼쪽 위 모서리': 'Top-left corner',
    '오른쪽 위 모서리': 'Top-right corner',
    '왼쪽 아래 모서리': 'Bottom-left corner',
    '오른쪽 아래 모서리': 'Bottom-right corner',
    '왼쪽 위 반경 (px)': 'Top-left radius (px)',
    '오른쪽 위 반경 (px)': 'Top-right radius (px)',
    '왼쪽 아래 반경 (px)': 'Bottom-left radius (px)',
    '오른쪽 아래 반경 (px)': 'Bottom-right radius (px)',
    '레이어 순서': 'Layer order',
    '뒤로': 'Backward',
    '앞으로': 'Forward',
    '맨 뒤로': 'Send to back',
    '맨 앞으로': 'Bring to front',
    '레이어 순서 앞으로': 'Bring forward',
    '레이어 순서 뒤로': 'Send backward',
    '스냅': 'Snap',
    '가장자리와 중심에 맞춰 자동 정렬': 'Snap to edges and center',
    '그룹 선택': 'Select group',
    '그룹 영역을 클릭하세요': 'Click a group area',
    '항목을 드래그해 이동': 'Drag an item to move it',
    '개 선택됨': 'selected',
    '원형 배경 · 이동 / 모서리 크기 조절': 'Circle background · move / resize corners',
    '아이콘 · 이동 / 모서리 크기 조절': 'Icon · move / resize corners',
    '텍스트 이동 / 상자 크기 조절': 'Move text / resize box',
    '사진 이동': 'Move image',
    '텍스트·그룹 이동': 'Move text or group',
    '크기 조절': 'Resize',
    '현재 탭에서만 유지': 'Kept in this tab only',
    '저장하지 못했습니다. 다시 시도해 주세요.': 'Could not save. Try again.',
    '미리보기 · 클릭하면 확정': 'Preview · click to apply',
    '모든 페이지에 적용했습니다': 'Applied to all pages',
    '페이지 색상을 초기화했습니다': 'Page color reset',
    '선택 취소': 'Cancel selection',
    '요소': 'Element',
    '영역': 'Region',
    '미상': 'Unknown',
    '선택한 내용 저장': 'Save selected changes',
    '어떤 수정을 남길까요?': 'Which changes should be kept?',
    '각 항목의 선택을 마쳐야 저장할 수 있습니다. 취소하면 브라우저 편집과 저장 파일을 그대로 둡니다.': 'Choose an option for each item before saving. Cancel to leave browser edits and the saved file unchanged.',
    '워크스페이스 저장 가능': 'Workspace ready to save',
    '워크스페이스에 저장됨': 'Saved to workspace',
    '선택한 글꼴을 찾을 수 없습니다.': 'Selected font could not be found.',
    '충돌 선택을 취소했습니다. 브라우저 편집은 저장하지 않았습니다.': 'Conflict selection canceled. Browser edits were not saved.',
    '저장 취소': 'Save canceled',
    '삭제 중': 'Deleting',
    '코멘트를 복사했습니다.': 'Comment copied.',
    '코멘트를 복사하지 못했습니다. 클립보드 권한을 확인해 주세요.': 'Could not copy comment. Check clipboard permission.',
    '저장 중인 코멘트를 먼저 저장하거나 취소해 주세요.': 'Save or cancel the comment in progress first.',
    '코멘트가 저장되지 않았습니다. 브라우저 편집은 보존했습니다. 다시 저장해 주세요.': 'Comment was not saved. Browser edits are preserved. Try saving again.',
    '대상을 찾을 수 없습니다. 스크린샷에서 확인해 주세요.': 'Target not found. Check the screenshot.',
    '현재 코멘트를 먼저 저장하거나 취소해 주세요.': 'Save or cancel the current comment first.',
    '문서가 바뀌었습니다. 새로고침한 뒤 다시 삭제해 주세요.': 'The document changed. Reload and try deleting again.',
    '문서 revision을 확인하지 못했습니다.': 'Could not check the document revision.',
    '편집기를 아직 저장할 수 없습니다.': 'The editor is not ready to save yet.',
    '저장·내보내기가 끝난 뒤 미리보기를 시작할 수 있습니다.': 'Wait for saving and export to finish before starting the preview.',
    '편집 중인 입력이나 조작을 마친 뒤 창 발표를 시작해 주세요.': 'Finish editing before starting the presentation window.',
    '선택한 요소': 'Selected element',
    '영역 코멘트': 'Region comment',
    '글 내용': 'Text content',
    '색상 HEX': 'Color HEX',
    '색상 HEX와 최근 색상': 'Color HEX and recent colors',
    '색조': 'Hue',
    '스포이드': 'Eyedropper',
    '최근 색상': 'Recent colors',
  };

  const HOST_ROOTS = [
    '.workspace-bar', '#editor-menu', '#title-conflict', '#comments-panel',
    '#comment-compose', '#presentation-status', '#save-status', '#export-status',
    '#comment-status',
  ].join(',');
  const HOST_TEXT = [
    '.workspace-bar button', '#editor-menu label', '#editor-menu button',
    '.workspace-bar [aria-label]', '.workspace-bar [title]', '.workspace-bar [placeholder]',
    '#editor-menu option', '#title-conflict h2', '#title-conflict p',
    '#title-conflict button', '#comments-panel h2', '#comments-panel button',
    '#comments-panel summary', '#comments-panel .comment-meta',
    '#comment-compose label', '#comment-compose button', '#comment-compose textarea',
    '#comment-target', '#presentation-status button', '#presentation-status p', '#save-label', '#save-status',
    '#export-status', '#comment-status',
  ].join(',');
  const FRAME_ROOTS = [
    '.editor-toolbar', '.page-sidebar', '.canvas-page-navigation', '.canvas-zoom',
    '.background-style-open', '.background-style-panel', '.text-style-panel', '.image-style-panel',
    '.line-style-panel', '.layout-style-bar', '.shared-color-popup',
    '#nai-shape-menu', '#nai-order-menu', '#nai-align-menu', '#presentation-exit',
    '.workspace-conflict-dialog', '#nai-tool-status',
  ].join(',');
  const FRAME_TEXT = [
    '.editor-toolbar button', '.editor-toolbar label', '.editor-toolbar option', '.editor-toolbar [role="status"]',
    '#workspace-save', '#workspace-save-status',
    '#page-sidebar-toggle', '.canvas-page-navigation button', '.canvas-page-navigation select', '.canvas-zoom button',
    '.background-style-open', '.background-style-panel button', '.background-style-panel label',
    '.background-style-panel [aria-label]', '.background-style-panel [title]', '.background-style-panel [placeholder]',
    '.background-style-panel .editor-panel-heading', '.background-style-panel [data-background-title]',
    '.background-style-panel .background-style-label', '.background-style-panel strong',
    '.text-style-panel button', '.text-style-panel label', '.text-style-panel option',
    '.text-style-panel [role="group"]', '.text-style-panel .editor-panel-heading',
    '.text-style-panel strong', '.text-style-panel span', '.text-style-panel input',
    '.text-style-panel select', '.text-style-panel .text-style-font-group',
    '.text-style-panel [aria-label]', '.text-style-panel [title]', '.text-style-panel [placeholder]',
    '.image-style-panel button', '.image-style-panel label', '.image-style-panel option',
    '.image-style-panel [role="group"]', '.image-style-panel .editor-panel-heading',
    '.image-style-panel [aria-label]', '.image-style-panel [title]', '.image-style-panel [placeholder]',
    '.line-style-panel button', '.line-style-panel label', '.line-style-panel span',
    '.line-style-panel [role="group"]', '.line-style-panel header strong',
    '.line-style-panel [aria-label]', '.line-style-panel [title]', '.line-style-panel [placeholder]',
    '.layout-style-bar button', '.layout-style-bar label', '.layout-style-bar span',
    '.layout-style-bar strong', '.layout-style-bar [role="group"]',
    '.layout-style-bar [aria-label]', '.layout-style-bar [title]', '.layout-style-bar [placeholder]',
    '.shared-color-popup button', '.shared-color-popup label', '.shared-color-popup span',
    '.shared-color-popup input', '.shared-color-popup [aria-label]', '.shared-color-popup [title]', '.shared-color-popup [placeholder]',
    '#nai-shape-menu button', '#nai-order-menu button', '#nai-align-menu button',
    '.workspace-conflict-dialog .wc-head h2', '.workspace-conflict-dialog .wc-head p',
    '.workspace-conflict-dialog .wc-progress', '.workspace-conflict-dialog .wc-choice-title',
    '.workspace-conflict-dialog #wc-confirm', '.workspace-conflict-dialog .wc-foot button',
    '#nai-tool-status',
  ].join(',');
  const UI_ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'aria-description'];
  const observedRoots = new WeakSet();
  const observedDocuments = new WeakMap();

  const translate = value => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    const start = value.indexOf(trimmed);
    const end = start + trimmed.length;
    const prefix = value.slice(0, start), suffix = value.slice(end);
    let result = TEXT[trimmed];
    let match;
    if (result === undefined && (match = /^(줄 간격|자간) (?:자동 )?(\d+(?:\.\d+)?%) · 드래그하거나 화살표 키로 조절$/.exec(trimmed))) result = `${match[1] === '줄 간격' ? 'Line spacing' : 'Letter spacing'} ${match[2]} · Drag or use arrow keys to adjust`;
    if (result === undefined && (match = /^(.+?) \(([^()]*)\)$/.exec(trimmed))) {
      const label = TEXT[match[1]];
      if (label) result = `${label} (${match[2]})`;
    }
    if (result === undefined && (match = /^페이지 (\d+) 선택$/.exec(trimmed))) result = `Select page ${match[1]}`;
    if (result === undefined && (match = /^코멘트 #(\d+) 미리보기: ([\s\S]*)$/.exec(trimmed))) result = `Comment #${match[1]} preview: ${match[2]}`;
    if (result === undefined && (match = /^코멘트 #(\d+) · (\d+)페이지 · 수정 노트 편집$/.exec(trimmed))) result = `Edit comment #${match[1]} · page ${match[2]}`;
    if (result === undefined && (match = /^새 코멘트 · (\d+)페이지 · ([\s\S]*)$/.exec(trimmed))) result = `New comment · page ${match[1]} · ${match[2]}`;
    if (result === undefined && (match = /^코멘트 #(\d+) · (\d+)페이지 · (완료|대기 중)$/.exec(trimmed))) result = `Comment #${match[1]} · page ${match[2]} · ${match[3] === '완료' ? 'Done' : 'Pending'}`;
    if (result === undefined && (match = /^완료\((\d+)\)$/.exec(trimmed))) result = `Done (${match[1]})`;
    if (result === undefined && (match = /^(\d+)개 선택됨$/.exec(trimmed))) result = `${match[1]} selected`;
    if (result === undefined && (match = /^원래 폰트 \((.*)\)$/.exec(trimmed))) result = `Original font (${match[1]})`;
    if (result === undefined && (match = /^저장 실패: ([\s\S]*)$/.exec(trimmed))) result = `Save failed: ${match[1]}`;
    if (result === undefined && (match = /^저장하지 못했습니다: ([\s\S]*)$/.exec(trimmed))) result = `Could not save: ${match[1]}`;
    if (result === undefined && (match = /^내보내지 못했습니다: ([\s\S]*)$/.exec(trimmed))) result = `Could not export: ${match[1]}`;
    if (result === undefined && (match = /^페이지 색상: ([^\n]+)\n작업공간 색상: ([^\n]+)$/.exec(trimmed))) result = `Page color: ${match[1]}\nWorkspace color: ${match[2] === '기본 그라데이션' ? 'default gradient' : match[2]}`;
    return result === undefined ? value : `${prefix}${result}${suffix}`;
  };

  const shouldUseEnglish = (preference, language) => {
    if (preference === 'ko') return false;
    if (preference === 'en') return true;
    const locale = String(language || '').toLowerCase();
    return !!locale && !locale.startsWith('ko');
  };

  const textAllowed = (element, documentKind) => {
    if (documentKind === 'host') return element.matches(HOST_TEXT);
    if (element.closest('.page-sidebar, .document-canvas, .slide, .page')) return false;
    return element.matches(FRAME_TEXT);
  };

  const translateElement = (element, documentKind) => {
    if (!element || element.nodeType !== 1) return;
    if (element.closest?.('.document-canvas') && !element.matches('.nai-comment-pin')) return;
    for (const attribute of UI_ATTRIBUTES) {
      const current = element.getAttribute(attribute);
      const next = translate(current);
      if (next !== current) element.setAttribute(attribute, next);
    }
    if (documentKind === 'host' && element.matches('#document-title')) return;
    if (element.matches('.page-sidebar')) return;
    if (!textAllowed(element, documentKind)) return;
    for (const child of element.childNodes) {
      if (child.nodeType !== 3 || !child.nodeValue.trim()) continue;
      const next = translate(child.nodeValue);
      if (next !== child.nodeValue) {
        child.nodeValue = next;
      }
    }
  };

  const rootSelector = kind => kind === 'host' ? HOST_ROOTS : FRAME_ROOTS;
  const textSelector = kind => kind === 'host' ? HOST_TEXT : FRAME_TEXT;
  const scanRoot = (root, kind) => {
    if (root.nodeType !== 1) return;
    if (root.matches(rootSelector(kind))) translateElement(root, kind);
    if (root.matches(textSelector(kind))) translateElement(root, kind);
    for (const node of root.querySelectorAll(rootSelector(kind))) translateElement(node, kind);
    if (kind === 'host') {
      for (const node of root.querySelectorAll(HOST_TEXT)) translateElement(node, kind);
    } else {
      for (const node of root.querySelectorAll(FRAME_TEXT)) translateElement(node, kind);
      // Pin labels contain user-authored comment text; translate only the fixed prefix.
      if (root.matches('.nai-comment-pin')) translateElement(root, kind);
      for (const pin of root.querySelectorAll('.nai-comment-pin')) translateElement(pin, kind);
    }
  };

  const observeRoot = (root, kind) => {
    if (observedRoots.has(root)) return;
    observedRoots.add(root);
    const doc = root.ownerDocument;
    const observer = new doc.defaultView.MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes' || record.type === 'characterData') {
          const target = record.target.nodeType === 3 ? record.target.parentElement : record.target;
          if (target) scanRoot(target.closest?.(rootSelector(kind)) || target, kind);
        }
        for (const added of record.addedNodes || []) {
          if (added.nodeType === 1) {
            scanRoot(added, kind);
            for (const nested of added.querySelectorAll(rootSelector(kind))) observeRoot(nested, kind);
          } else if (added.nodeType === 3 && added.parentElement) {
            translateElement(added.parentElement, kind);
          }
        }
      }
    });
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: UI_ATTRIBUTES, characterData: true });
  };

  const watchDocument = (doc, kind) => {
    if (!doc?.body || observedDocuments.has(doc)) return;
    const state = { roots: [] };
    observedDocuments.set(doc, state);
    if (kind === 'host') {
      doc.documentElement.lang = 'en';
      const updateTitle = () => {
        const current = doc.title;
        if (current.endsWith(' · 편집')) doc.title = `${current.slice(0, -5)} · Edit`;
      };
      updateTitle();
      const titleNode = doc.querySelector('title');
      if (titleNode) new doc.defaultView.MutationObserver(updateTitle).observe(titleNode, { childList: true, characterData: true, subtree: true });
    } else {
      doc.documentElement.lang = 'en';
    }
    const roots = [...doc.querySelectorAll(rootSelector(kind))];
    for (const root of roots) {
      scanRoot(root, kind);
      observeRoot(root, kind);
      state.roots.push(root);
    }
    if (kind === 'host') {
      for (const node of doc.querySelectorAll(HOST_TEXT)) translateElement(node, kind);
    } else {
      for (const node of doc.querySelectorAll(FRAME_TEXT)) translateElement(node, kind);
      for (const pin of doc.querySelectorAll('.nai-comment-pin')) translateElement(pin, kind);
      doc.defaultView.addEventListener('nai-comments-render', () => {
        for (const pin of doc.querySelectorAll('.nai-comment-pin')) translateElement(pin, kind);
      });
    }
    const bodyObserver = new doc.defaultView.MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes || []) {
        if (node.nodeType !== 1) continue;
        const candidates = [];
        if (node.matches(rootSelector(kind))) candidates.push(node);
        candidates.push(...node.querySelectorAll(rootSelector(kind)));
        for (const root of candidates) {
          scanRoot(root, kind);
          observeRoot(root, kind);
        }
      }
    });
    bodyObserver.observe(doc.body, { childList: true });
  };

  const start = frame => {
    if (typeof window === 'undefined' || !window.document) return false;
    let preference = null;
    try { preference = window.localStorage?.getItem(STORAGE_KEY); } catch {}
    if (!shouldUseEnglish(preference, window.navigator?.language)) return false;
    watchDocument(window.document, 'host');
    const watchFrame = () => {
      try { watchDocument(frame?.contentDocument, 'frame'); } catch {}
    };
    frame?.addEventListener('load', watchFrame);
    watchFrame();
    return true;
  };

  const api = { start, translate, shouldUseEnglish };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.naiSlideformLanguage = api;
})();

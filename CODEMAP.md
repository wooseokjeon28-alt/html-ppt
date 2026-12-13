# 코드 지도

- `serve_editor.py`: loopback HTTP 서버, 문서 API와 generic sample seed
- `workspace_store.py`: 문서와 코멘트 검증·저장, 문서 휴지통 이동
- `preview_cache.py` 저장 후 첫 페이지 미리보기 생성과 이전 버전 정리
- `workspace_render.py`, `render_exports.py`: 편집 UI, Chromium 기반 내보내기
- `workspace_template.py`: 기존 편집 키를 보존하는 legacy template migration helpers
- `app/`: 문서 검색과 삭제, 편집기 외곽 UI, 언어 설정과 번역
- `src/editor/`: browser editor modules, fonts and font notices
- `src/editor/page-sidebar.js` 페이지 썸네일, 추가, 삭제, 순서 저장
- `editor_cli.py`: local agent context/apply commands
- `examples/sample-flowchart.html`: 승인된 시작 예제; 출처와 사용 메모, 별도 upstream MIT notice 첨부

## 문서 크기

- `app/workspace.js`에서 새 문서와 기존 문서의 크기 설정을 공유한다. 기존 문서는 `src/editor/page-sidebar.js`에서 현재 페이지 또는 모든 페이지의 크기와 프리셋 이름을 저장하고 편집값을 보존한다.
- `workspace_store.py`가 일반 HTML의 인라인 본문 치수를 가져오고 `src/editor/deck.js`가 긴 문서의 화면 맞춤과 스크롤을 처리한다.
- `render_exports.py`가 크기가 다른 페이지마다 PDF 용지 규격을 지정하고 이미지 출력 원점을 설정한다.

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

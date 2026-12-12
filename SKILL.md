---
name: slideform
description: "Create and edit HTML slide decks, presentations, infographics and diagrams with a local visual editor. Use for 발표자료, PPT, 슬라이드, 인포그래픽 제작, 편집 및 코멘트 반영. Supports browser presentation and PDF or image export."
---

# Slideform

- 별도 형식 요청이 없으면 편집 가능한 HTML을 만들고 편집기에 등록해 링크를 전달한다. 사용자가 지정한 형식과 범위를 따른다.
- 인포그래픽, 차트, 다이어그램은 `~/.agents/skills/diagram-design/SKILL.md`가 있을 때 함께 읽고 적용한다.
- 슬라이드는 `.page` 안에 `.slide`를 두고 첫 `.page`에 `active`를 붙인다. 막대·라벨·그림·선은 각각 편집 가능한 객체로 둔다.
- Orca 브라우저가 없으면 사용 가능한 브라우저 UI로 편집 링크를 열거나 사용자에게 링크를 전달해 직접 열게 한다.

## 편집기 경로

기존 편집기가 있으면 HCE_HOME을 그 폴더로 지정한다. 자동 업데이트되는 스킬 폴더 안에 문서를 만들지 않는다. 일반 제작 요청만으로는 소프트웨어를 설치하거나 서버를 시작하지 않는다. 편집기가 없으면 편집 가능한 HTML로 제공하고 편집기 연결을 검증하지 못했다고 알린다.

Windows PowerShell에서는 아래 변수를 설정한다. 이후 명령 예시에서 `"$PY" "$CLI"`는 `& $PY $CLI`로 바꾼다.

```powershell
if (-not $env:HCE_HOME) { $env:HCE_HOME = Join-Path $HOME '.local\share\slideform' }
$PY = Join-Path $env:HCE_HOME '.venv\Scripts\python.exe'
$CLI = Join-Path $env:HCE_HOME 'editor_cli.py'
$WORK = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
$ORIGIN = 'http://127.0.0.1:8766'
$env:PYTHONUTF8 = '1'
```

macOS와 Linux에서는 다음을 사용한다.

```bash
export HCE_HOME="${HCE_HOME:-$HOME/.local/share/slideform}"
PY="$HCE_HOME/.venv/bin/python"
CLI="$HCE_HOME/editor_cli.py"
ORIGIN="${ORIGIN:-http://127.0.0.1:8766}"
export WORK="${WORK:-$(mktemp -d)}"
```

사용자가 편집기 설치 또는 실행을 요청한 경우에만 해당 작업을 진행한다. 설치 시 동봉된 패키지의 FILE-MANIFEST.json과 파일 해시를 대조한다. 파일이 누락되거나 변경된 경우 실행하지 않는다. 새로 설치할 때는 검증한 패키지 파일만 비어 있는 HCE_HOME에 복사하고 기존 문서는 덮어쓰지 않는다. 동봉된 README.md의 운영체제별 절차를 따른다. 스킬 파일만 있고 본체가 없다면 Slideform 공식 배포본(wooseokjeon28-alt/slideform)의 버전과 출처를 확인한다. 임의로 최신 브랜치 코드를 받아 실행하지 않는다. 로컬 주소가 다르면 CLI에 `--origin "$ORIGIN"`을 전달한다.

## 문서 작업

- 새 문서는 `"$PY" "$CLI" create 자료.html --title "제목"`으로 등록한다.
- 기존 문서는 URL의 `/editor/` 뒤 ID를 쓴다. 수정 전에 `"$PY" "$CLI" context ID --out "$WORK"`를 실행한다. `source.html`, `context.json`, revision, 코멘트와 스냅샷을 읽고 사용자 편집과 객체 ID를 보존한다.
- HTML이나 편집 데이터를 반영할 때는 context에서 읽은 revision을 명시한다: `"$PY" "$CLI" apply ID --revision REV --html 수정본.html`. 코멘트 처리도 같은 apply 요청에 `--resolve COMMENT_ID`를 붙여 해결한다. 오래된 revision 충돌이면 context를 다시 읽고 병합한다.
- 반영 후 `"$PY" "$CLI" check ID --context "$WORK/context.json"`로 확인한다. 코멘트 요청 내용이 context 이후 바뀌었거나 새 요청이 생기면 이를 검토하고 새 context로 확인한다.
- 네이티브 객체를 만들거나 검사할 때는 `validate` 및 `apply --spec`/`check --spec`을 사용하고 CLI 도움말을 따른다.

## 코멘트 삭제

기본은 요청을 반영하고 `apply --resolve`로 해결 표시하는 것이다. 사용자가 명시적으로 깨끗한 삭제를 원한다고 한 경우에만 삭제한다. 먼저 작업을 시작할 때 저장한 `context.json`의 `requiredComments`와 최신 문서의 코멘트를 대조한다. ID와 요청 내용( `resolved`, `number`, `snapshot` 제외)이 같을 때만 그 코멘트를 삭제한다. 바뀌었거나 context에 없으면 삭제하지 말고 새 요청을 검토한다.

Windows에서는 아래 Python 본문만 UTF-8 임시 파일로 저장하고 `& $PY 임시파일.py $ID "$WORK/context.json" $COMMENT_ID $ORIGIN`으로 실행한다.

각 코멘트마다 최신 revision을 다시 읽고, 검증한 동일 ID에만 전용 API를 호출한다. 다음 예시는 한 건을 삭제한다. 여러 건은 매번 전체 블록을 다시 실행해 새 revision을 받는다.

```bash
export HCE_HOME="${HCE_HOME:-$HOME/.local/share/slideform}"
"$HCE_HOME/.venv/bin/python" - "$ID" "$WORK/context.json" "$COMMENT_ID" "$ORIGIN" <<'PY'
import json, os, sys
from pathlib import Path

doc_id, context_path, comment_id, origin = sys.argv[1:]
home = os.environ["HCE_HOME"]
sys.path.insert(0, home)
import editor_cli

manifest = json.loads(Path(context_path).read_text(encoding="utf-8"))
if manifest.get("id") != doc_id:
    raise SystemExit("Context document id mismatch")
frozen = {item["id"]: item["request"] for item in manifest.get("requiredComments", [])}
if comment_id not in frozen:
    raise SystemExit("Comment is not in the frozen task context")
record, revision = editor_cli.read_context(origin, doc_id)
notes = record.get("edits", {}).get(editor_cli.COMMENTS, {})
current = notes.get(comment_id)
clean = lambda note: {k: v for k, v in note.items() if k not in ("resolved", "number", "snapshot")}
if current is None or clean(current) != clean(frozen[comment_id]):
    raise SystemExit("Comment changed or disappeared; review the latest context")
if not current.get("resolved"):
    raise SystemExit("Resolve the verified comment before deleting it")
editor_cli.request(origin, f"/api/documents/{doc_id}/comments/{comment_id}", "DELETE", revision=revision)
print(f"Deleted verified comment {comment_id}")
PY
```

삭제 뒤 새 `context --out`을 만들고 `check`에 그 context를 넘긴다. 최신 context에서 삭제 대상 ID가 없는지, `check` 결과가 `complete`이고 `openOrStale`가 비었는지 확인한다. 남은 코멘트나 핀이 있으면 다른 데이터를 지우지 말고 사용자에게 알린다. 삭제 후에도 편집 링크를 열어 화면에 핀이 남지 않았는지 확인한다.

## 검증

가능하면 Orca 브라우저에서 복사본을 열어 객체 선택·수정·저장·재열기를 확인하고 선 접합, 잘림, 줄바꿈을 살핀다. Orca를 쓸 수 없으면 사용 가능한 브라우저로 편집 링크를 확인한다. 테스트 변경은 원본에 남기지 않고, 확인하지 못한 범위는 밝힌다. `preview-url ID`로 편집 링크를 얻는다.

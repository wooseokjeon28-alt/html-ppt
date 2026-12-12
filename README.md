# Slideform

Create editable HTML presentations, infographics and diagrams with an AI agent. Edit text, shapes, connectors and images in a local browser, leave comments, present with animations, and export HTML, PDF, PNG or JPEG.

에이전트가 만든 발표자료를 브라우저에서 직접 편집하고 코멘트로 수정을 요청하세요. [편집 가능한 흐름도 예제](examples/sample-flowchart.html)에서 각 단계의 글자와 연결선을 따로 바꿀 수 있습니다. Python 3.10 이상이 필요합니다.

## 에이전트로 설치하기

> GitHub의 wooseokjeon28-alt/slideform 저장소에서 Slideform 스킬과 편집기를 설치하고 예제가 열리는지 확인해 줘.

Node.js가 있다면 아래 명령으로 스킬을 설치할 수 있습니다. 편집기와 저장 문서는 스킬을 업데이트해도 유지되도록 스킬 폴더 밖에 두세요.

```sh
npx skills add wooseokjeon28-alt/slideform --skill slideform
```

스킬 폴더를 지정하는 도구에서는 [skills/slideform](https://github.com/wooseokjeon28-alt/slideform/tree/main/skills/slideform)을 사용하세요. 이미 스킬을 설치했다면 같은 스킬을 다시 설치할 필요가 없습니다.

## 사용 예시

> $slideform 1분기 120명, 2분기 180명, 3분기 270명의 구독자 증가를 한 장짜리 인포그래픽으로 만들어 줘. 수치와 막대는 개별 편집할 수 있게 하고 발표할 때 분기별로 나타나게 해 줘.

## 받기

[slideform.zip 다운로드](https://github.com/wooseokjeon28-alt/slideform/releases/latest/download/slideform.zip) 후 압축을 풀거나 `git clone https://github.com/wooseokjeon28-alt/slideform.git`을 실행하세요.

## macOS

압축을 풀고 `Start Editor.command`를 더블클릭하세요. 첫 실행은 프로젝트 안 `.venv`를 만들고 Python 패키지와 Playwright Chromium을 내려받습니다. 인터넷 연결에 따라 수 분 걸릴 수 있습니다. 다음 실행은 설치된 환경을 재사용합니다. 종료는 실행된 터미널에서 Control-C입니다. 다시 실행하면 같은 `.workspace/` 문서를 엽니다. 서버는 이 컴퓨터의 `127.0.0.1`에만 열립니다.

기본 포트 8766이 사용 중이면 실행기는 다른 서버에 연결하지 않고 종료합니다. 터미널에서 `HCE_PORT=8880 './Start Editor.command'`처럼 대체 포트를 지정할 수 있습니다.

## 에이전트 스킬 설치 (macOS)

편집기 폴더를 계속 둘 위치로 옮긴 뒤 `Install Skill.command`를 실행하세요. 터미널에서는 이 폴더에서 `bash "Install Skill.command"`를 입력해도 됩니다. 설치 대상은 `~/.agents/skills/slideform/SKILL.md` 한 파일입니다. 기존에 다른 버전이 있으면 덮어쓰지 않습니다.

편집기를 켜고 스킬을 지원하는 에이전트의 새 대화에서 아래처럼 요청하세요.

> $slideform 구독 매출 변화를 편집 가능한 슬라이드 두 장으로 만들어 줘.

> 이 문서에 저장된 코멘트를 읽고 수정해 줘. 반영을 검증한 요청만 삭제해 줘.

두 번째 요청에는 편집 링크도 붙여 주세요. 차트를 만들 때는 별도로 설치된 [Diagram Design](https://github.com/cathrynlavery/diagram-design)이 있으면 함께 사용합니다.

## 문서와 페이지

문서 목록의 지구본 메뉴에서 시스템 언어, English 또는 한국어를 선택합니다. 시스템 언어가 한국어가 아니면 영어를 사용합니다. 사용자 문서의 제목과 본문은 번역하지 않습니다.

- 검색창에 제목 일부를 입력하면 목록을 좁힐 수 있습니다.
- 문서에 마우스를 올리거나 Tab으로 이동하면 저장한 첫 장이 표시됩니다. 미리보기는 저장 후 로컬에서 생성해 `.workspace/previews/`에 보관합니다. 저장 직후나 기존 문서를 처음 준비할 때는 잠시 걸릴 수 있습니다.
- 문서 행의 휴지통은 문서 전체를 대상으로 합니다. 확인한 문서는 `.workspace/trash/`로 이동합니다.
- 편집기 왼쪽 아래 ＋로 한 장을 추가하고 썸네일을 드래그해 순서를 바꿉니다. 썸네일에 마우스를 올려 ×를 누르거나 썸네일에 포커스가 있을 때 Backspace를 누르면 해당 장을 삭제할 수 있습니다.

페이지를 추가하거나 이동하거나 삭제하면 문서가 저장되고 편집기가 다시 열립니다. 이전 편집의 실행 취소 기록은 초기화됩니다. 한 장만 남았거나 해당 장에 코멘트가 있으면 삭제할 수 없습니다. 페이지 구조 변경은 각 장이 같은 부모 아래에 있는 Slideform 문서에서 지원합니다.

## 발표

상단 ▶를 누르면 현재 장이 브라우저 안을 채웁니다. ←와 →로 이동하고 Esc로 돌아옵니다. 마우스를 움직이면 오른쪽 위에 종료 버튼 ×가 나타납니다. 버튼 밖에서 3초간 움직이지 않으면 다시 숨겨집니다. C나 ㅊ을 누르면 현재 장에서 코멘트를 남길 수 있습니다.

## Windows (PowerShell)

압축을 푼 폴더에서 PowerShell을 여세요. 첫 줄은 스킬 설치용입니다. 이미 설치했다면 건너뛰세요. 스크립트 실행 정책 변경은 이 명령의 프로세스에만 적용됩니다.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Install Skill.ps1"
$env:PYTHONUTF8 = "1"
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe serve_editor.py
```

## Linux

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m playwright install chromium
.venv/bin/python serve_editor.py
```

Linux는 실행 검증 전입니다. 포트 변경 시 Windows PowerShell은 `$env:HCE_PORT=8880; .\.venv\Scripts\python.exe serve_editor.py`, Linux는 `HCE_PORT=8880 .venv/bin/python serve_editor.py`를 사용하세요. 기본 포트는 `http://127.0.0.1:8766/`입니다. macOS 실행기는 `HCE_PORT=8880`처럼 다른 포트로 실행할 수 있습니다; Windows/Linux 직접 실행 명령은 기본 포트 8766을 사용합니다. Windows/Linux는 터미널에서 서버가 실행 중인 동안 브라우저를 직접 열고, 종료는 Control-C입니다.

문서는 프로젝트의 `.workspace/` 폴더에 저장됩니다. 업데이트 전 이 폴더를 백업하고, 새 버전으로 옮길 때 `.workspace/`만 복사하세요. HTML 파일은 문서 목록에서 열 수 있습니다.

## 로컬 에이전트 사용

먼저 최신 문서와 revision, 미완료 코멘트를 읽습니다.

```sh
.venv/bin/python editor_cli.py context <문서ID> --out /tmp/editor-context
```

확인 후 `.venv/bin/python editor_cli.py apply <문서ID> --revision <context의 revision> --html /tmp/editor-context/source.html --edits <JSON merge patch>`로 적용합니다. 실제 수정과 검증을 마친 코멘트만 `--resolve <코멘트ID>`로 완료 처리합니다. 완료 코멘트는 기록에 남고 아이콘만 사라집니다. 실패하거나 미완료한 코멘트는 해결하거나 삭제하지 않습니다. 수동 편집, `data-editor-id`, 무관한 코멘트를 보존하고, 적용 전마다 최신 context를 다시 읽습니다. 자세한 옵션은 `.venv/bin/python editor_cli.py --help`를 확인하세요. Windows PowerShell에서는 `.\.venv\Scripts\python.exe editor_cli.py ...`를 사용하세요.

## 시작 예제

문서 목록에서 HTML 열기 버튼을 누르고 `examples/sample-flowchart.html`을 선택하세요. 텍스트를 바꾸려면 글자를 더블클릭해 편집 모드로 들어간 뒤, macOS에서는 Command+A, Windows/Linux에서는 Ctrl+A로 해당 텍스트를 선택하고 입력합니다. 예제는 [SAMPLE-USAGE.ko.md](examples/SAMPLE-USAGE.ko.md) 메모에 따라 제품 편집기에서 각 텍스트, 도형, 선을 편집하고 저장 후 다시 열어 확인할 수 있도록 구성했습니다. 이 샘플 파일의 upstream MIT 고지는 [SAMPLE-LICENSE.txt](examples/SAMPLE-LICENSE.txt)에 있습니다. 제품 코드에는 새 라이선스를 부여하지 않았습니다. CSS keyframe/transition 애니메이션이 있는 문서는 상단의 “더 보기” → “미리보기”에서 확인할 수 있고, 이미지와 PDF에는 정지 상태가 담깁니다. JavaScript 타임라인 애니메이션의 재생·기록은 보장하지 않습니다.

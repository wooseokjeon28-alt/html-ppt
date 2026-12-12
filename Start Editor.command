#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

if [[ -x .venv/bin/python ]] && ! .venv/bin/python -c 'import sys; raise SystemExit(sys.version_info < (3, 10))'; then
  echo "기존 .venv의 Python이 3.10보다 오래되었습니다. .venv 폴더 이름을 바꾼 뒤 이 파일을 다시 열어 주세요."
  read -r -p "Return 키를 누르면 닫힙니다..."
  exit 1
fi

if [[ ! -x .venv/bin/python ]]; then
  PYTHON=""
  for candidate in python3.12 python3.11 python3.10 python3; do
    if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c 'import sys; raise SystemExit(sys.version_info < (3, 10))'; then
      PYTHON="$(command -v "$candidate")"
      break
    fi
  done
  if [[ -z "$PYTHON" ]]; then
    echo "Python 3.10 이상이 필요합니다. Python을 설치한 뒤 이 파일을 다시 열어 주세요."
    read -r -p "Return 키를 누르면 닫힙니다..."
    exit 1
  fi
  "$PYTHON" -m venv .venv
fi

if ! .venv/bin/python -c 'import playwright' >/dev/null 2>&1; then
  .venv/bin/python -m pip install -r requirements.txt
fi

PLAYWRIGHT_CHROMIUM="$(.venv/bin/python -c 'from playwright.sync_api import sync_playwright; p=sync_playwright().start(); print(p.chromium.executable_path); p.stop()')"
if [[ ! -x "$PLAYWRIGHT_CHROMIUM" ]]; then
  if ! .venv/bin/python -m playwright install chromium; then
    echo "Playwright Chromium 설치에 실패했습니다. 인터넷 연결을 확인한 뒤 다시 실행해 주세요."
    read -r -p "Return 키를 누르면 닫힙니다..."
    exit 1
  fi
fi

PORT="${HCE_PORT:-8766}"
URL="http://127.0.0.1:$PORT"
if .venv/bin/python -c 'import socket,sys; s=socket.socket(); s.settimeout(.4); sys.exit(0 if s.connect_ex(("127.0.0.1",int(__import__("os").environ.get("HCE_PORT","8766")))) == 0 else 1)'; then
  echo "${PORT} 포트가 이미 사용 중입니다. 이 실행기는 다른 서버에 연결하지 않습니다. 터미널에서 HCE_PORT=8880 './Start Editor.command'처럼 다른 포트를 지정해 실행하세요."
  read -r -p "Return 키를 누르면 닫힙니다..."
  exit 1
fi

HCE_PORT="$PORT" .venv/bin/python serve_editor.py &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
for _ in {1..40}; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "편집기 서버가 시작 중 종료되었습니다. 위 오류 메시지를 확인해 주세요."
    read -r -p "Return 키를 누르면 닫힙니다..."
    exit 1
  fi
  if curl --silent --fail "$URL/api/documents" >/dev/null && kill -0 "$SERVER_PID" 2>/dev/null; then
    open "$URL"
    wait "$SERVER_PID"
    exit $?
  fi
  sleep 0.25
done
echo "편집기 서버가 준비되지 않았습니다: $URL"
read -r -p "Return 키를 누르면 닫힙니다..."
exit 1

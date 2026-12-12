#!/bin/bash
set -euo pipefail

if [[ "$(uname -s)" != "Darwin" ]]; then
  printf 'This installer supports macOS only.\n' >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
EDITOR_ROOT="$SCRIPT_DIR"
DEST_ROOT="${HOME}/.agents/skills"

MODE="slideform"
if [[ $# -gt 1 ]]; then
  printf 'Usage: %s [--legacy]\n' "${0##*/}" >&2
  exit 2
fi
if [[ $# -eq 1 ]]; then
  if [[ "$1" != "--legacy" ]]; then
    printf 'Usage: %s [--legacy]\n' "${0##*/}" >&2
    exit 2
  fi
  MODE="html-ppt"
fi

if [[ "$MODE" == "html-ppt" ]]; then
  SOURCE="$SCRIPT_DIR/skills/html-ppt/SKILL.md"
else
  SOURCE="$SCRIPT_DIR/skills/slideform/SKILL.md"
fi
DEST_DIR="$DEST_ROOT/$MODE"
DEST="$DEST_DIR/SKILL.md"

if [[ ! -f "$EDITOR_ROOT/editor_cli.py" ]]; then
  printf 'Could not find editor_cli.py at checkout root: %s\n' "$EDITOR_ROOT" >&2
  exit 1
fi
if [[ ! -f "$SOURCE" ]]; then
  printf 'Could not find skill source: %s\n' "$SOURCE" >&2
  exit 1
fi
if [[ -L "$DEST_DIR" || -L "$DEST" ]]; then
  printf 'Refusing to install through a symlink: %s\n' "$DEST_DIR" >&2
  exit 1
fi
if [[ -e "$DEST_DIR" && ! -d "$DEST_DIR" ]]; then
  printf 'Refusing to replace non-directory: %s\n' "$DEST_DIR" >&2
  exit 1
fi
if [[ -d "$DEST_DIR" ]] && find "$DEST_DIR" -mindepth 1 -maxdepth 1 ! -name SKILL.md -print -quit | grep -q .; then
  printf 'Refusing to modify a skill directory with other files: %s\n' "$DEST_DIR" >&2
  exit 1
fi

TEMP_FILE="$(mktemp "${TMPDIR:-/tmp}/html-ppt-skill.XXXXXX")"
trap 'rm -f "$TEMP_FILE"' EXIT
HCE_HOME_SHELL="$(printf '%q' "$EDITOR_ROOT")"
HCE_HOME_DEFAULT='$HOME/.local/share/html-ppt'
HCE_HOME_EXPRESSION="\$(printf %s $HCE_HOME_SHELL)"
SKILL_TEXT="$(<"$SOURCE")"
SKILL_TEXT="${SKILL_TEXT//"$HCE_HOME_DEFAULT"/$HCE_HOME_EXPRESSION}"
printf '%s\n' "$SKILL_TEXT" > "$TEMP_FILE"

if [[ -e "$DEST" ]]; then
  if cmp -s "$TEMP_FILE" "$DEST"; then
    printf 'Skill already installed: %s\n' "$DEST"
    exit 0
  fi
  printf 'Refusing to overwrite a different skill: %s\n' "$DEST" >&2
  exit 1
fi

mkdir -p "$DEST_DIR"
mv "$TEMP_FILE" "$DEST"
trap - EXIT
printf 'Installed %s skill: %s\n' "$MODE" "$DEST"

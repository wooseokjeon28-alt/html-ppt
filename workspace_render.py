"""Minimal outer workspace and isolated editor-frame rendering."""

import html
import hashlib
from pathlib import Path
import re
import secrets
from html.parser import HTMLParser


_ASSET_ROOT = Path(__file__).resolve().parent
_EDITOR_SCRIPTS = (
    'local-storage-scope.js', 'workspace-merge.js', 'workspace-save.js', 'comments.js', 'deck.js', 'edit-history.js',
    'elements.js', 'floating-panels.js', 'text-style-editor.js', 'image-style-editor.js', 'background-style-editor.js', 'line-style-editor.js',
    'layout-snap.js', 'layout-style-state.js', 'layout-style-editor.js', 'element-tools.js', 'page-sidebar.js', 'tool-mode-status.js')
_INTERNAL_ASSETS = {
    '/app/workspace.css': 'app/workspace.css',
    '/app/workspace.js': 'app/workspace.js',
    '/app/export.js': 'app/export.js',
    '/app/comments.js': 'app/comments.js',
    '/src/editor/editor.css': 'src/editor/editor.css',
    '/src/editor/fonts.css': 'src/editor/fonts.css',
    **{f'/src/editor/{name}': f'src/editor/{name}' for name in _EDITOR_SCRIPTS},
}


def _versioned_asset_url(url):
    relative_path = _INTERNAL_ASSETS.get(url)
    if relative_path is None:
        raise ValueError('Unknown internal asset')
    digest = hashlib.sha256((_ASSET_ROOT / relative_path).read_bytes()).hexdigest()[:16]
    return f'{url}?v={digest}'


def _ensure_head(source):
    if re.search(r"</head\s*>", source, re.I):
        return source
    if re.search(r"<html\b", source, re.I):
        return re.sub(r"(<html\b[^>]*>)", r"\1<head></head>", source, count=1, flags=re.I)
    return f"<!doctype html><html><head></head>{source}</html>"


def _strip_editor_metadata(source):
    offsets = [0, *(match.end() for match in re.finditer("\n", source))]
    remove = []
    class MetadataParser(HTMLParser):
        def handle_starttag(self, tag, attrs):
            if tag != "meta": return
            values = {name.lower(): (value or "").strip().casefold() for name, value in attrs}
            if values.get("name") not in {"nai-document-id", "nai-source-revision"} and values.get("http-equiv") != "content-security-policy": return
            line, column = self.getpos()
            start = offsets[line - 1] + column
            remove.append((start, start + len(self.get_starttag_text())))
        handle_startendtag = handle_starttag
    parser = MetadataParser()
    parser.feed(source)
    for start, end in reversed(remove): source = source[:start] + source[end:]
    return source


def editor_shell(record, ident):
    title = html.escape(record["title"])
    workspace_css = _versioned_asset_url('/app/workspace.css')
    workspace_js = _versioned_asset_url('/app/workspace.js')
    export_js = _versioned_asset_url('/app/export.js')
    comments_js = _versioned_asset_url('/app/comments.js')
    return f'''<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} · 편집</title><link rel="stylesheet" href="{workspace_css}"><body class="editor-shell"><header class="workspace-bar"><a class="workspace-back" href="/" aria-label="내 문서로 돌아가기" title="내 문서"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></a><input id="document-title" value="{title}" aria-label="문서 제목"><span id="dirty-status" aria-hidden="true"></span><span id="save-status" role="status" aria-live="polite" title="불러오는 중">불러오는 중</span><button id="save" class="save-button" disabled><span class="save-icon" aria-hidden="true"></span><span id="save-label" aria-live="polite" aria-atomic="true">저장</span></button><button id="comments-toggle" class="request-button" type="button" aria-expanded="false">수정 요청</button><button id="presentation-toggle" class="presentation-button" type="button" aria-label="현재 페이지부터 발표" title="현재 페이지부터 발표"><svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 2.5v15L18 10z"/></svg></button><div class="editor-menu-wrap"><button id="editor-menu-toggle" class="menu-toggle" type="button" aria-label="더 보기" aria-expanded="false" aria-controls="editor-menu"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></button><div id="editor-menu" class="editor-menu" hidden><label for="export-format">내보내기 형식</label><select id="export-format" aria-label="내보내기 형식"><option value="pdf">PDF · 모든 페이지</option><option value="html">HTML · 모든 페이지</option><option value="png">PNG · 현재 페이지</option><option value="jpeg">JPEG · 현재 페이지</option></select><button id="export-button" type="button">내보내기</button><button id="menu-preview" type="button">미리보기</button></div></div><span id="export-status" class="export-status" role="status" aria-live="polite" hidden></span><section id="presentation-status" class="presentation-status" aria-label="프레젠테이션 안내" hidden><p id="presentation-message" role="status" aria-live="polite"></p><button id="presentation-dismiss" type="button" aria-label="안내 닫기">닫기</button></section></header><dialog id="title-conflict" aria-labelledby="title-conflict-heading"><h2 id="title-conflict-heading">문서 제목이 바뀌었습니다</h2><p>최신 제목: <strong id="title-conflict-remote"></strong></p><p>내 입력: <strong id="title-conflict-local"></strong></p><footer><button type="button" data-title-choice="remote">최신 제목 사용</button><button type="button" data-title-choice="local">내 제목 사용</button><button type="button" data-title-choice="cancel">취소</button></footer></dialog><main class="editor-content"><iframe id="document-frame" title="{title}" src="/documents/{ident}/view" allowfullscreen></iframe><aside id="comments-panel" class="comments-panel" aria-label="수정 요청 목록" hidden><header><h2>수정 요청</h2><button id="comments-close" type="button" aria-label="수정 요청 닫기">닫기</button></header><div id="comment-list" class="comment-list"></div></aside></main><section id="comment-compose" class="comment-compose" role="dialog" aria-label="수정 요청 작성" hidden><p id="comment-target" class="comment-target"></p><label for="comment-body">수정 요청</label><textarea id="comment-body" maxlength="4000" rows="5" placeholder="원하는 수정을 적어 주세요"></textarea><div class="comment-actions"><span class="comment-actions-left"><button id="comment-copy" type="button" aria-label="코멘트 복사" title="코멘트 복사"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg></button><button id="comment-delete" type="button" aria-label="코멘트 삭제" title="코멘트 삭제" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></span><span class="comment-actions-right"><button id="comment-cancel" type="button" aria-label="취소" title="취소"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button><button id="comment-save" type="button" aria-label="코멘트 저장" title="코멘트 저장" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg></button></span></div></section><p id="comment-status" class="comment-status" role="status" aria-live="polite"></p><script src="{workspace_js}"></script><script src="{export_js}"></script><script src="{comments_js}"></script></body></html>'''


def inject_editor(record, ident):
    nonce = secrets.token_urlsafe(18)
    html_source = _ensure_head(_strip_editor_metadata(record["html"]))
    body_rules = []
    # shortcut: use body rules before the first print block; use CSSOM extraction if later conditional body styles must be supported.
    screen_source = re.split(r"@media\s+print\b", html_source, maxsplit=1, flags=re.I)[0]
    for declarations in re.findall(r"(?<![-\w.])body\s*\{([^}]*)\}", screen_source, re.I):
        body_rules.extend(item.strip() for item in declarations.split(";") if item.strip() and ":" in item)
    canvas_rules = [rule for rule in body_rules if not rule.split(":", 1)[0].strip().lower().startswith("background")]
    page_background = [re.sub(r"\s*!important\s*$", "", rule, flags=re.I) for rule in body_rules if rule.split(":", 1)[0].strip().lower().startswith("background")]
    canvas_style = ";".join(canvas_rules)
    generated_css = f'.document-canvas .editor-generated-slide{{{";".join(body_rules)}}}' if "editor-generated-slide" in html_source else ''
    canvas_css = '' if generated_css else canvas_style
    page_background_css = f':where(.document-canvas .page){{{";".join(page_background)}}}' if page_background else ''
    toolbar = '''<header class="editor-toolbar"><div class="toolbar-actions"><button id="workspace-save" type="button" hidden>저장</button><span id="workspace-save-status" role="status" hidden></span><button id="nai-select-tool" type="button" aria-label="선택" title="선택" aria-pressed="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 3 14 11-7 1-3 6z"/></svg></button><button id="comment-mode" type="button" aria-label="수정 요청 추가" title="수정 요청 추가 (C)" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.7-3A7.5 7.5 0 1 1 20 11.5Z"/></svg><span class="visually-hidden">C</span></button><span class="toolbar-divider" aria-hidden="true"></span><button id="nai-text-tool" type="button" aria-label="텍스트 추가" title="텍스트 추가 (T)" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M12 5v14m-4 0h8"/></svg></button><button id="nai-line-tool" type="button" aria-label="선 추가" title="선 추가 (L)" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 19 14-14"/></svg></button><div id="nai-shape-tool-wrap" class="shape-tool-wrap"><button id="nai-shape-tool" type="button" aria-label="도형 추가" title="도형 추가" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg></button><button id="nai-shape-menu-toggle" type="button" aria-label="도형 선택" title="도형 선택" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button><div id="nai-shape-menu" role="listbox" aria-label="도형 종류" hidden><button type="button" data-shape="circle" role="option" aria-label="원" title="원" aria-selected="true"><svg viewBox="0 0 100 100" aria-hidden="true"></svg></button><button type="button" data-shape="rectangle" role="option" aria-label="사각형" title="사각형" aria-selected="false"><svg viewBox="0 0 100 100" aria-hidden="true"></svg></button><button type="button" data-shape="triangle" role="option" aria-label="삼각형" title="삼각형" aria-selected="false"><svg viewBox="0 0 100 100" aria-hidden="true"></svg></button><button type="button" data-shape="star" role="option" aria-label="별" title="별" aria-selected="false"><svg viewBox="0 0 100 100" aria-hidden="true"></svg></button></div></div><button id="nai-image-tool" type="button" aria-label="이미지 업로드" title="이미지 업로드"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m5 17 5-5 3 3 2-2 4 4"/></svg></button><input id="nai-image-upload-input" type="file" accept="image/png,image/jpeg,image/webp" hidden><span id="nai-image-upload-status" role="status" aria-live="polite" hidden></span><span class="toolbar-divider" aria-hidden="true"></span><button id="overview" type="button" aria-label="전체 보기" aria-pressed="false" title="전체 보기"><svg class="overview-grid-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></svg><svg class="overview-single-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="1.5"/><path d="M7 7h10M7 11h10M7 15h7"/></svg></button><span id="nai-tool-status" role="status" aria-live="polite" class="visually-hidden"></span><button id="print" type="button" hidden>인쇄 / PDF</button></div></header>'''
    navigation = '''<aside class="page-sidebar" aria-label="페이지 목록"><button id="page-sidebar-toggle" type="button" aria-expanded="true" aria-label="페이지 목록 접기" title="페이지 목록 접기">‹</button><ol id="page-thumbnails"></ol></aside><nav class="canvas-page-navigation" aria-label="페이지 이동"><button id="previous" type="button" aria-label="이전 페이지" title="이전 페이지">‹</button><span id="page-status" class="live-status" aria-live="polite"></span><select id="slide-select" aria-label="페이지 선택"></select><button id="next" type="button" aria-label="다음 페이지" title="다음 페이지">›</button></nav><div class="canvas-zoom" aria-label="캔버스 확대/축소"><button type="button" data-zoom="out" aria-label="축소">−</button><output id="zoom-level">100%</output><button type="button" data-zoom="in" aria-label="확대">+</button></div>'''
    scripts = ''.join('<script nonce="{}" src="{}"></script>'.format(nonce, _versioned_asset_url('/src/editor/' + name)) for name in _EDITOR_SCRIPTS)
    # Keep source body content under its own canvas; editor chrome stays outside it.
    body = re.search(r'(<body\b[^>]*>)(.*?)(</body\s*>)', html_source, re.I | re.S)
    if body:
        canvas = '<div class="document-canvas">' + body.group(2) + '</div>'
        body_open = body.group(1)
        if re.search(r'\bclass\s*=', body_open, re.I):
            body_open = re.sub(r'\bclass\s*=\s*(["\'])(.*?)\1', lambda match: f'class={match.group(1)}{match.group(2)} editor-view{match.group(1)}', body_open, count=1, flags=re.I)
        else:
            body_open = body_open[:-1] + ' class="editor-view">'
        html_source = html_source[:body.start()] + body_open + toolbar + navigation + canvas + scripts + body.group(3) + html_source[body.end():]
    else:
        html_source += '<body class="editor-view">' + toolbar + '<div class="document-canvas"></div>' + navigation + scripts + '</body>'
    csp = f"default-src 'self' data: https: http:; script-src 'nonce-{nonce}'; script-src-attr 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; img-src 'self' data: blob: https: http:; font-src 'self' data: https: http:; style-src 'self' 'unsafe-inline' data: https: http:; connect-src 'self'"
    source_revision = '"' + hashlib.sha256(record["html"].encode("utf-8")).hexdigest() + '"'
    editor_css = _versioned_asset_url('/src/editor/editor.css')
    fonts_css = _versioned_asset_url('/src/editor/fonts.css')
    injected = f'<meta name="nai-document-id" content="{ident}"><meta name="nai-source-revision" content="{html.escape(source_revision, quote=True)}"><meta http-equiv="Content-Security-Policy" content="{html.escape(csp, quote=True)}"><link rel="stylesheet" href="{editor_css}"><link rel="stylesheet" href="{fonts_css}"><style nonce="{nonce}">html,body{{margin:0;min-height:100%;background:#15191c}}body{{padding:0!important}}.document-canvas{{min-height:calc(100vh - 88px);padding:0;box-sizing:border-box;{canvas_css}}}{generated_css}{page_background_css}</style>'
    html_source, head_count = re.subn(r"</head\s*>", lambda _: injected + "</head>", html_source, count=1, flags=re.I)
    if head_count != 1:
        raise ValueError("Document head could not be prepared for the editor")
    return html_source, csp

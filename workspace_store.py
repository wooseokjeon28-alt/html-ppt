"""Canonical document storage and safe HTML import helpers."""

import hashlib
import base64
import binascii
from datetime import datetime, timezone
from html import escape
from html.parser import HTMLParser
import json
import math
import os
import re
import struct
from pathlib import Path
import tempfile
from threading import Lock
import uuid
import zlib


KEYS = {
    "nai-text-styles-2027-v1", "nai-text-content-2027-v1",
    "nai-image-styles-2027-v1", "nai-background-styles-2027-v1",
    "nai-line-styles-2027-v1", "nai-layout-styles-2027-v1",
    "nai-elements-2027-v1",
    "nai-comments-2027-v1",
}
COMMENT_KEY = "nai-comments-2027-v1"
ELEMENT_KEY = "nai-elements-2027-v1"
ELEMENT_HTML_TAGS = {"div", "section", "article", "figure", "h1", "h2", "h3", "p", "span", "strong", "b", "small", "li", "td", "th", "img", "br", "svg"}
ELEMENT_SVG_TAGS = {"svg", "g", "line", "path", "rect", "circle"}
ELEMENT_HTML_ATTRS = {"src", "alt", "width", "height"}
ELEMENT_SVG_ATTRS = {"viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "d", "fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-dashoffset", "stroke-linecap", "preserveAspectRatio", "data-nai-shape", "vector-effect"}
ELEMENT_STYLES = {"position", "left", "top", "width", "height", "maxWidth", "maxHeight", "minWidth", "minHeight", "transform", "fontSize", "fontFamily", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textAlign", "textDecoration", "textTransform", "textIndent", "whiteSpace", "wordBreak", "overflowWrap", "color", "backgroundColor", "border", "borderColor", "borderWidth", "borderStyle", "borderRadius", "objectFit", "objectPosition", "opacity", "padding", "margin", "boxSizing", "display", "overflow", "pointerEvents", "zIndex", "fill", "stroke", "strokeWidth"}
ELEMENT_NUMERIC_STYLES = {"left", "top", "width", "height", "maxWidth", "maxHeight", "minWidth", "minHeight", "transform", "fontSize", "lineHeight", "letterSpacing", "textIndent", "border", "borderWidth", "borderRadius", "objectPosition", "opacity", "padding", "margin", "zIndex", "strokeWidth"}
_DROP = {"script", "iframe", "frame", "object", "embed", "applet", "input", "textarea", "select", "meta-refresh", "base", "audio", "video", "source", "track"}
_VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}


def revision(raw):
    return '"' + hashlib.sha256(raw).hexdigest() + '"'


def _valid_png(image):
    if not image.startswith(b"\x89PNG\r\n\x1a\n") or len(image) < 45: return False
    offset = 8; dimensions = None; compressed = bytearray(); ended = False
    while offset + 12 <= len(image):
        length = struct.unpack_from(">I", image, offset)[0]
        end = offset + 12 + length
        if length > len(image) or end > len(image): return False
        kind = image[offset+4:offset+8]; data = image[offset+8:offset+8+length]
        expected_crc = struct.unpack_from(">I", image, offset+8+length)[0]
        if zlib.crc32(kind + data) & 0xffffffff != expected_crc: return False
        if offset == 8:
            if kind != b"IHDR" or length != 13: return False
            width, height = struct.unpack_from(">II", data)
            if not 0 < width <= 2048 or not 0 < height <= 2048 or width * height > 4_194_304: return False
            dimensions = width, height
        elif kind == b"IDAT": compressed.extend(data)
        elif kind == b"IEND":
            if length != 0 or end != len(image): return False
            ended = True; break
        offset = end
    if not dimensions or not compressed or not ended: return False
    try:
        decoder = zlib.decompressobj()
        decoder.decompress(bytes(compressed), 20_000_001)
        return decoder.eof and not decoder.unconsumed_tail
    except zlib.error:
        return False


def _static_body_dimensions(style):
    dimensions = {}
    for declaration in style.split(";"):
        name, separator, value = declaration.partition(":")
        name = name.strip().lower()
        value = value.strip()
        if not separator or name not in {"width", "height"}:
            continue
        match = re.fullmatch(r"([0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:px|mm)", value, re.I)
        if not match:
            continue
        try:
            parsed = float(match.group(1))
        except (OverflowError, ValueError):
            continue
        if math.isfinite(parsed) and parsed > 0:
            dimensions[name] = value
    return dimensions


class _Sanitizer(HTMLParser):
    def __init__(self, source, preserve_ids=False):
        super().__init__(convert_charrefs=False)
        self.output = []
        self.skip = 0
        self.ids = set()
        self.has_body = False
        self.has_pages = False
        self.source_has_pages = False
        self.has_slide = False
        self.body_dimensions = {}
        self.preserve_ids = preserve_ids
        self.stack = []
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        meta_name = (attrs.get("name") or "").strip().casefold() if tag == "meta" else ""
        meta_equiv = (attrs.get("http-equiv") or "").strip().casefold() if tag == "meta" else ""
        if tag in _DROP or (tag == "meta" and (meta_equiv in {"refresh", "content-security-policy"} or meta_name in {"nai-document-id", "nai-source-revision"})):
            if tag not in _VOID: self.skip += 1
            return
        if self.skip:
            return
        if tag == "body":
            if not self.has_body:
                self.body_dimensions = _static_body_dimensions(attrs.get("style") or "")
            self.has_body = True
        if "page" in (attrs.get("class") or "").split(): self.has_pages = self.source_has_pages = True
        if tag in {"section", "div"} and "slide" in (attrs.get("class") or "").split(): self.has_slide = True
        clean = []
        for name, value in attrs.items():
            if value is None or name.lower().startswith("on") or name.lower() in {"srcdoc", "formaction", "data-editor-id", "data-nai-static-export"}:
                continue
            if name.lower() in {"href", "src", "xlink:href", "poster"} and re.match(r"\s*(?:javascript|vbscript):", value, re.I):
                continue
            if name.lower() == "href" and tag == "a":
                # The editor displays source links but never follows them.
                clean.append(("data-editor-href", value)); continue
            clean.append((name, value))
        if tag not in {"html", "head", "body", "title", "meta", "link", "style"}:
            ident = attrs.get("data-editor-id") if self.preserve_ids else None
            if ident:
                if self.preserve_ids:
                    try:
                        if str(uuid.UUID(ident)) != ident: raise ValueError
                    except (ValueError, AttributeError, TypeError) as error:
                        raise ValueError("Updated HTML contains an invalid data-editor-id") from error
                if ident in self.ids: raise ValueError("HTML contains duplicate data-editor-id values")
                self.ids.add(ident)
            else:
                ident = str(uuid.uuid4())
                self.ids.add(ident)
            clean.append(("data-editor-id", ident))
        if tag in {"section", "div"} and "slide" in (attrs.get("class") or "").split() and not self.source_has_pages:
            wrapper_id = str(uuid.uuid4())
            self.output.append(f'<div class="page active" data-title="Page" data-editor-id="{wrapper_id}">')
            self.has_pages = True
            generated_wrapper = True
        else:
            generated_wrapper = False
        self.output.append("<" + tag + "".join(f' {name}="{escape(value, quote=True)}"' for name, value in clean) + ">")
        if tag not in _VOID: self.stack.append((tag, generated_wrapper))

    def handle_endtag(self, tag):
        if tag in _DROP:
            if self.skip: self.skip -= 1
            return
        if not self.skip and tag not in _VOID:
            self.output.append(f"</{tag}>")
            for index in range(len(self.stack) - 1, -1, -1):
                if self.stack[index][0] == tag:
                    _, generated = self.stack.pop(index)
                    if generated: self.output.append("</div>")
                    break

    def handle_data(self, data):
        if not self.skip: self.output.append(data)

    def handle_entityref(self, name):
        if not self.skip: self.output.append(f"&{name};")

    def handle_charref(self, name):
        if not self.skip: self.output.append(f"&#{name};")

    def handle_comment(self, data):
        if not self.skip: self.output.append(f"<!--{data}-->")

    def handle_decl(self, decl):
        if not self.skip: self.output.append(f"<!{decl}>")


def sanitize_html(source, preserve_ids=False):
    if not isinstance(source, str) or not source.strip() or len(source.encode("utf-8")) > 16 * 1024 * 1024:
        raise ValueError("HTML is empty or too large (16 MB maximum)")
    parser = _Sanitizer(source, preserve_ids)
    if parser.source_has_pages and not parser.has_slide:
        raise ValueError('Each .page must contain a .slide. For a single HTML page, remove the .page class or add a .slide wrapper.')
    local_refs = re.findall(r"<(?:img|link)\b[^>]*(?:src|href)\s*=\s*['\"]([^'\"]+)['\"][^>]*>|url\(\s*['\"]?([^\s)'\"]+)", source, re.I)
    for groups in local_refs:
        url = next((value for value in groups if value), "").strip()
        if url and not re.match(r"^(?:https?:|data:|#|//)", url, re.I):
            raise ValueError("같은 폴더의 로컬 이미지·CSS·폰트 파일은 가져올 수 없습니다. HTML 안에 넣거나 data URL 또는 절대 http(s) 주소를 사용하세요.")
    html = "".join(parser.output)
    body_match = re.search(r"<body\b[^>]*>(.*)</body\s*>", html, re.I | re.S)
    if not parser.has_body:
        body = body_match.group(1) if body_match else html
        head_match = re.search(r"<head\b[^>]*>(.*?)</head\s*>", html, re.I | re.S)
        head = head_match.group(1) if head_match else ""
        title_match = re.search(r"<title\b[^>]*>(.*?)</title\s*>", head, re.I | re.S)
        title = title_match.group(1) if title_match else ""
        styles = "".join(re.findall(r"<style\b[^>]*>.*?</style>|<link\b[^>]*>", head, re.I | re.S))
        html = f"<!doctype html><html><head><meta charset=\"utf-8\"><title>{title}</title>{styles}</head><body>{body}</body></html>"
        body_match = re.search(r"<body\b[^>]*>(.*)</body\s*>", html, re.I | re.S)
    if body_match and parser.has_pages and 'id="deck"' not in html:
        html = re.sub(r"<body\b[^>]*>", '<body><main id="deck" class="deck" tabindex="-1">', html, count=1, flags=re.I)
        html = re.sub(r"</body\s*>", "</main></body>", html, count=1, flags=re.I)
        body_match = re.search(r"<body\b[^>]*>(.*)</body\s*>", html, re.I | re.S)
    if body_match and not parser.has_pages:
        body = body_match.group(1)
        if parser.has_slide:
            wrapped = re.sub(r"<body\b[^>]*>", '<body><main id="deck" class="deck" tabindex="-1">', html, count=1, flags=re.I)
            html = re.sub(r"</body\s*>", "</main></body>", wrapped, count=1, flags=re.I)
        else:
            page_id, slide_id = str(uuid.uuid4()), str(uuid.uuid4())
            slide_style = ""
            if parser.body_dimensions:
                style = ";".join(f"{name}:{parser.body_dimensions[name]}" for name in ("width", "height") if name in parser.body_dimensions)
                slide_style = f' style="{escape(style, quote=True)}"'
            html = re.sub(r"<body\b[^>]*>", f'<body><main id="deck" class="deck" tabindex="-1"><div class="page active editor-generated-page" data-title="Page 1" data-editor-id="{page_id}"><section class="slide editor-generated-slide" data-editor-id="{slide_id}"{slide_style}>', html, count=1, flags=re.I)
            html = re.sub(r"</body\s*>", "</section></div></main></body>", html, count=1, flags=re.I)
    # The editor injects document identity and runtime CSS into <head>. Keep that
    # insertion point canonical even when an imported fragment only had <body>.
    if not re.search(r"<html\b", html, re.I):
        html = f"<!doctype html><html><head></head>{html}</html>"
    elif not re.search(r"<head\b", html, re.I):
        html = re.sub(r"(<html\b[^>]*>)", r"\1<head></head>", html, count=1, flags=re.I)
    return html


def _record_bytes(record):
    return (json.dumps(record, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


class DocumentStore:
    def __init__(self, root, on_write=None, on_delete=None):
        self.directory = Path(root) / ".workspace" / "documents"
        self.lock = Lock()
        self.on_write = on_write
        self.on_delete = on_delete

    def _path(self, ident):
        try: parsed = str(uuid.UUID(ident))
        except (ValueError, TypeError, AttributeError): raise ValueError("Invalid document id")
        return self.directory / f"{parsed}.json"

    def _read(self, ident):
        raw = self._path(ident).read_bytes()
        record = json.loads(raw)
        # Older documents gain the new map in memory; the next real save migrates them.
        record.setdefault("edits", {}).setdefault(COMMENT_KEY, {})
        record.setdefault("edits", {}).setdefault(ELEMENT_KEY, {})
        return record, revision(raw)

    def list(self):
        if not self.directory.exists(): return []
        items = []
        for path in self.directory.glob("*.json"):
            try:
                record = json.loads(path.read_bytes())
                items.append({key: record[key] for key in ("id", "title", "createdAt", "updatedAt")})
            except (OSError, ValueError, KeyError):
                continue
        return sorted(items, key=lambda item: item["updatedAt"], reverse=True)

    def create(self, title, source):
        title = title.strip() if isinstance(title, str) else ""
        if not title or len(title) > 200: raise ValueError("Title must be 1–200 characters")
        html = sanitize_html(source)
        now = datetime.now(timezone.utc).isoformat()
        record = {"version": 1, "id": str(uuid.uuid4()), "title": title, "html": html, "edits": {key: {} for key in sorted(KEYS)}, "createdAt": now, "updatedAt": now}
        with self.lock: self._write(record)
        return record

    def create_seeded(self, title, source, edits):
        """Atomically create a trusted template with preserved IDs and initial edit maps."""
        title = title.strip() if isinstance(title, str) else ""
        if not title or len(title) > 200: raise ValueError("Title must be 1–200 characters")
        html = sanitize_html(source, preserve_ids=True)
        edits = self.validate_edits(edits)
        self.validate_elements(edits[ELEMENT_KEY], html)
        now = datetime.now(timezone.utc).isoformat()
        record = {"version": 1, "id": str(uuid.uuid4()), "title": title, "html": html, "edits": edits, "createdAt": now, "updatedAt": now}
        with self.lock: self._write(record)
        return record

    def get(self, ident):
        with self.lock: return self._read(ident)

    def delete_document(self, ident, expected):
        """Move a matching document record into local trash without discarding it."""
        with self.lock:
            source = self._path(ident)
            if source.is_symlink(): raise ValueError("Invalid document file")
            record, etag = self._read(ident)
            if expected != etag: return None

            trash = self.directory.parent / "trash"
            if trash.is_symlink(): raise OSError("Trash directory must not be a symlink")
            trash.mkdir(parents=True, exist_ok=True)
            if not trash.is_dir(): raise OSError("Trash path is not a directory")

            fd, destination = tempfile.mkstemp(prefix=f"{uuid.UUID(ident)}-", suffix=".json", dir=trash)
            try:
                os.close(fd)
                os.replace(source, destination)
            except OSError:
                try: os.close(fd)
                except OSError: pass
                try: os.unlink(destination)
                except OSError: pass
                raise
            if self.on_delete:
                try: self.on_delete(str(uuid.UUID(ident)))
                except Exception: pass
            return record

    def update(self, ident, payload, expected):
        with self.lock:
            record, etag = self._read(ident)
            if expected != etag: return None
            if not isinstance(payload, dict): raise ValueError("Invalid document update")
            if not payload or set(payload) - {"title", "html", "edits"}: raise ValueError("Invalid document update fields")
            updated = dict(record)
            if "title" in payload:
                title = payload["title"].strip() if isinstance(payload["title"], str) else ""
                if not title or len(title) > 200: raise ValueError("Title must be 1–200 characters")
                updated["title"] = title
            if "html" in payload:
                updated["html"] = sanitize_html(payload["html"], preserve_ids=True)
            if "edits" in payload:
                merged = dict(updated["edits"])
                merged.update(payload["edits"])
                if COMMENT_KEY in payload["edits"]:
                    previous_comments = record["edits"].get(COMMENT_KEY, {})
                    if merged[COMMENT_KEY] == {} and previous_comments: merged[COMMENT_KEY] = previous_comments
                    else: merged = self._resolve_comment_snapshots(record["id"], merged, previous_comments)
                updated["edits"] = self.validate_edits(merged)
                self.validate_elements(updated["edits"][ELEMENT_KEY], updated["html"])
            if "html" in payload:
                self._protect_html(updated)
            updated["updatedAt"] = datetime.now(timezone.utc).isoformat()
            self._write(updated)
            return updated, revision(_record_bytes(updated))

    def update_edits(self, ident, payload, expected):
        return self.update(ident, {"edits": payload}, expected)

    @staticmethod
    def validate_edits(edits):
        if not isinstance(edits, dict) or set(edits) - KEYS or any(not isinstance(value, dict) for value in edits.values()): raise ValueError("Invalid edit maps")
        def safe(value):
            if isinstance(value, dict):
                return all(key not in {"__proto__", "constructor", "prototype"} and safe(item) for key, item in value.items())
            if isinstance(value, list): return all(safe(item) for item in value)
            if isinstance(value, float): return math.isfinite(value)
            return value is None or isinstance(value, (str, int, bool, float))
        try:
            if not safe(edits): raise ValueError("Invalid or unsafe edit values")
        except RecursionError as error:
            raise ValueError("Edit values are nested too deeply") from error
        result = {key: edits.get(key, {}) for key in sorted(KEYS)}
        result[COMMENT_KEY] = DocumentStore.validate_comments(result[COMMENT_KEY])
        result[ELEMENT_KEY] = DocumentStore.validate_elements(result[ELEMENT_KEY])
        return result

    @staticmethod
    def validate_elements(elements, html=None):
        if not isinstance(elements, dict) or len(elements) > 1000:
            raise ValueError("Invalid added elements map")
        source_ids = set(re.findall(r'data-editor-id="([^"]+)"', html or ""))
        slide_ids = set()
        for match in re.finditer(r'<(?:section|div)\b([^>]*)>', html or "", re.I):
            attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', match.group(1)))
            if "slide" in attrs.get("class", "").split() and attrs.get("data-editor-id"):
                slide_ids.add(attrs["data-editor-id"])
        seen = set(source_ids)
        count = 0

        def valid_id(value):
            try: return isinstance(value, str) and str(uuid.UUID(value)) == value
            except (ValueError, TypeError, AttributeError): return False

        def finite(value, limit=10000):
            return type(value) in (int, float) and math.isfinite(value) and abs(value) <= limit

        dash_number = r"(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:px|%)?"
        dash_array_pattern = re.compile(rf"{dash_number}(?:(?: *, *| +){dash_number}){{0,31}}\Z", re.ASCII)
        dash_offset_pattern = re.compile(rf"-?{dash_number}\Z", re.ASCII)

        def valid_dasharray(value):
            if not isinstance(value, str) or len(value) > 200:
                return False
            if value == "none":
                return True
            if not dash_array_pattern.fullmatch(value):
                return False
            parts = re.findall(r"[0-9]+(?:\.[0-9]*)?|\.[0-9]+", value, re.ASCII)
            return all(math.isfinite(float(part)) and float(part) <= 10000 for part in parts)

        def visit(node, depth=0, inside_svg=False):
            nonlocal count
            count += 1
            if count > 10000 or depth > 12 or not isinstance(node, dict) or set(node) != {"id", "tag", "style", "attrs", "children"}:
                raise ValueError("Invalid or oversized added element tree")
            node_id, tag = node["id"], node["tag"]
            if not valid_id(node_id) or node_id in seen: raise ValueError("Invalid or duplicate added element ID")
            seen.add(node_id)
            if not isinstance(tag, str) or tag not in (ELEMENT_SVG_TAGS if inside_svg else ELEMENT_HTML_TAGS):
                raise ValueError("Unsupported added element tag")
            is_svg = inside_svg or tag == "svg"
            attrs, style, children = node["attrs"], node["style"], node["children"]
            if not isinstance(attrs, dict) or not isinstance(style, dict) or not isinstance(children, list) or len(children) > 300:
                raise ValueError("Invalid added element fields")
            if set(attrs) - (ELEMENT_SVG_ATTRS if is_svg else ELEMENT_HTML_ATTRS) or set(style) - ELEMENT_STYLES:
                raise ValueError("Unsupported added element attribute or style")
            if tag == "img":
                src = attrs.get("src")
                if not isinstance(src, str) or len(src) > 2_000_000 or not re.fullmatch(r"(?:https?://[^\s]+|data:image/(?:png|jpeg|gif|webp|avif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2})", src, re.I):
                    raise ValueError("Invalid added image URL")
                if src.lower().startswith("data:"):
                    try: base64.b64decode(src.split(",", 1)[1], validate=True)
                    except (binascii.Error, ValueError) as error: raise ValueError("Invalid added image URL") from error
            for name, value in attrs.items():
                if name == "src": continue
                if name == "data-nai-shape":
                    if tag != "svg" or value not in {"circle", "rectangle", "triangle", "star"}: raise ValueError("Invalid added SVG shape")
                    continue
                if name == "stroke-dasharray":
                    if not valid_dasharray(value): raise ValueError("Invalid added SVG dash pattern")
                    continue
                if name == "stroke-dashoffset":
                    if not isinstance(value, str) or len(value) > 200 or not dash_offset_pattern.fullmatch(value): raise ValueError("Invalid added SVG dash offset")
                    number = float(re.sub(r"(?:px|%)$", "", value))
                    if not math.isfinite(number) or abs(number) > 10000: raise ValueError("Invalid added SVG dash offset")
                    continue
                if name == "stroke-linecap":
                    if value not in {"butt", "round", "square"}: raise ValueError("Invalid added SVG line cap")
                    continue
                if name == "preserveAspectRatio" and value != "none": raise ValueError("Invalid added SVG aspect setting")
                if name == "vector-effect" and value != "non-scaling-stroke": raise ValueError("Invalid added SVG vector effect")
                if name == "alt":
                    if not isinstance(value, str) or len(value) > 1000 or any(ord(char) < 32 for char in value): raise ValueError("Invalid image alternative text")
                    continue
                if name in {"width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "stroke-width"}:
                    if not finite(value): raise ValueError("Invalid added SVG geometry")
                elif not isinstance(value, str) or len(value) > 20000 or not re.fullmatch(r"[A-Za-z0-9#.,()%+_ /-]*", value):
                    raise ValueError("Invalid added SVG attribute")
            for name, value in style.items():
                allowed_value = (re.fullmatch(r"[\w\s\"',-]+", value, re.UNICODE) if name == "fontFamily" and isinstance(value, str)
                                 else isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9#.,()%+_ /-]*", value))
                if not allowed_value or not value or len(value) > 200 or re.search(r"(?:url|var|expression|javascript)", value, re.I):
                    raise ValueError("Invalid added element style")
                numeric_value = re.sub(r"#[\da-f]{3,8}\b", "", value, flags=re.I)
                if name in ELEMENT_NUMERIC_STYLES and any(abs(float(raw)) > 10000 for raw in re.findall(r"-?\d+(?:\.\d+)?", numeric_value)):
                    raise ValueError("Added element style is out of range")
            if tag in {"img", "br"} and children: raise ValueError("Void elements cannot have children")
            for child in children:
                if isinstance(child, str):
                    if is_svg or tag == "img" or len(child) > 4000: raise ValueError("Invalid added element text")
                else: visit(child, depth + 1, is_svg)

        for key, record in elements.items():
            if (not valid_id(key) or (html is not None and key in source_ids) or not isinstance(record, dict)
                    or set(record) - {"slideId", "node", "deleted"} or not valid_id(record.get("slideId"))
                    or (html is not None and record.get("slideId") not in slide_ids) or type(record.get("deleted", False)) is not bool):
                raise ValueError("Invalid added element record or slide")
            if not isinstance(record.get("node"), dict) or record["node"].get("id") != key:
                raise ValueError("Added element key must match its root ID")
            visit(record["node"])
        if len(json.dumps(elements, ensure_ascii=False).encode("utf-8")) > 2 * 1024 * 1024:
            raise ValueError("Added elements exceed 2 MB")
        return elements

    @staticmethod
    def validate_comments(comments):
        if not isinstance(comments, dict): raise ValueError("Invalid comments map")
        for ident, note in comments.items():
            if not isinstance(ident, str) or len(ident) > 80 or not isinstance(note, dict): raise ValueError("Invalid comment")
            try:
                if str(uuid.UUID(ident)) != ident or note.get("id") != ident: raise ValueError
            except (ValueError, AttributeError, TypeError) as error: raise ValueError("Invalid comment id") from error
            body = note.get("body")
            if not isinstance(body, str) or not body.strip() or len(body) > 4000: raise ValueError("Comment body must be 1–4000 characters")
            if "number" in note and (type(note["number"]) is not int or note["number"] < 1): raise ValueError("Invalid comment number")
            try:
                if str(uuid.UUID(note.get("pageId"))) != note["pageId"]: raise ValueError
            except (ValueError, AttributeError, TypeError) as error: raise ValueError("Invalid comment page") from error
            if type(note.get("pageIndex")) is not int or note["pageIndex"] < 0: raise ValueError("Invalid comment page index")
            if not isinstance(note.get("targetIds"), list) or len(note["targetIds"]) > 100: raise ValueError("Invalid comment targets")
            for target_id in note["targetIds"]:
                try:
                    if str(uuid.UUID(target_id)) != target_id: raise ValueError
                except (ValueError, AttributeError, TypeError) as error: raise ValueError("Invalid comment targets") from error
            rect = note.get("rect")
            if not isinstance(rect, dict) or set(rect) != {"x", "y", "width", "height"} or any(type(rect.get(key)) not in (int, float) or not math.isfinite(rect[key]) for key in rect): raise ValueError("Invalid comment region")
            if any(rect[key] < 0 for key in ("x", "y")) or any(rect[key] <= 0 for key in ("width", "height")) or rect["x"]+rect["width"] > 5000 or rect["y"]+rect["height"] > 5000: raise ValueError("Invalid comment region")
            snapshot = note.get("snapshot", "")
            if not isinstance(snapshot, str) or not snapshot.startswith("data:image/png;base64,"): raise ValueError("Invalid or oversized comment snapshot")
            try: image = base64.b64decode(snapshot[22:], validate=True)
            except (binascii.Error, ValueError) as error: raise ValueError("Invalid or oversized comment snapshot") from error
            if len(image) > 1024 * 1024 or not _valid_png(image): raise ValueError("Invalid or oversized comment snapshot")
            if not isinstance(note.get("createdAt"), str) or len(note["createdAt"]) > 80 or type(note.get("resolved")) is not bool or not isinstance(note.get("sourceRevision"), str) or len(note["sourceRevision"]) > 100: raise ValueError("Invalid comment metadata")
            if "kind" in note and note["kind"] not in {"element","region"}: raise ValueError("Invalid comment kind")
            if "snippet" in note and (not isinstance(note["snippet"], str) or len(note["snippet"]) > 240): raise ValueError("Invalid comment snippet")
        return comments

    @staticmethod
    def _resolve_comment_snapshots(document_id, edits, previous_comments):
        comments = edits.get(COMMENT_KEY, {})
        if not isinstance(comments, dict): raise ValueError("Invalid comments map")
        resolved = {}
        for ident, note in comments.items():
            if not isinstance(note, dict): raise ValueError("Invalid comment")
            snapshot = note.get("snapshot")
            expected = f"/api/documents/{document_id}/comments/{ident}/snapshot"
            if snapshot != expected or ident not in previous_comments:
                raise ValueError("Comment snapshots must reference the same saved comment")
            resolved[ident] = {**note, "snapshot": previous_comments[ident]["snapshot"]}
        edits[COMMENT_KEY] = resolved
        return edits

    @staticmethod
    def public_record(record):
        result = dict(record)
        result["edits"] = DocumentStore.public_edits(record["id"], record.get("edits", {}))
        return result

    @staticmethod
    def public_edits(document_id, edits):
        result = dict(edits)
        comments = {}
        for ident, note in result.get(COMMENT_KEY, {}).items():
            comments[ident] = {**note, "snapshot": f"/api/documents/{document_id}/comments/{ident}/snapshot"}
        result[COMMENT_KEY] = comments
        return result

    def create_comment(self, document_id, note, expected):
        with self.lock:
            record, etag = self._read(document_id)
            if etag != expected: return None
            comments = dict(record["edits"].get(COMMENT_KEY, {}))
            if not isinstance(note, dict) or note.get("id") in comments: raise ValueError("Invalid or duplicate comment id")
            comments = self._number_comments(comments)
            note = {**note, "number": max((item["number"] for item in comments.values()), default=0) + 1}
            comments[note.get("id")] = note
            record["edits"][COMMENT_KEY] = self.validate_comments(comments)
            self._protect_html(record)
            record["updatedAt"] = datetime.now(timezone.utc).isoformat()
            self._write(record)
            return record, revision(_record_bytes(record))

    def delete_comment(self, document_id, comment_id, expected):
        try:
            if str(uuid.UUID(comment_id)) != comment_id: raise ValueError
        except (ValueError, AttributeError, TypeError) as error:
            raise ValueError("Invalid comment id") from error
        with self.lock:
            record, etag = self._read(document_id)
            if etag != expected: return None
            comments = dict(record["edits"].get(COMMENT_KEY, {}))
            comments = self._number_comments(comments)
            comments.pop(comment_id, None)
            record["edits"][COMMENT_KEY] = self.validate_comments(comments)
            record["updatedAt"] = datetime.now(timezone.utc).isoformat()
            self._write(record)
            return record, revision(_record_bytes(record))

    @staticmethod
    def _number_comments(comments):
        ordered = sorted(comments.items(), key=lambda item: (str(item[1].get("createdAt", "")), item[0]))
        used = {note["number"] for _, note in ordered if type(note.get("number")) is int and note["number"] > 0}
        next_number = 1
        for _, note in ordered:
            if "number" not in note:
                while next_number in used: next_number += 1
                note["number"] = next_number
                used.add(next_number)
        return comments

    def comment_snapshot(self, document_id, comment_id):
        try:
            if str(uuid.UUID(comment_id)) != comment_id: raise ValueError
        except (ValueError, AttributeError, TypeError) as error:
            raise ValueError("Invalid comment id") from error
        record, _ = self.get(document_id)
        note = record.get("edits", {}).get(COMMENT_KEY, {}).get(comment_id)
        if not note: raise FileNotFoundError
        try: return base64.b64decode(note["snapshot"][22:], validate=True)
        except (binascii.Error, KeyError, TypeError, ValueError) as error: raise ValueError("Saved comment snapshot is invalid") from error

    @staticmethod
    def _protect_html(record):
        present = set(re.findall(r'data-editor-id="([^"]+)"', record["html"]))
        elements = DocumentStore.validate_elements(record["edits"].get(ELEMENT_KEY, {}), record["html"])
        def add_ids(node):
            present.add(node["id"])
            for child in node["children"]:
                if isinstance(child, dict): add_ids(child)
        for item in elements.values(): add_ids(item["node"])
        references = set(record["edits"].get("nai-background-styles-2027-v1", {}))
        for key in KEYS - {"nai-background-styles-2027-v1", COMMENT_KEY}:
            ids = record["edits"].get(key, {})
            references.update(item.split("|", 1)[0] if key == "nai-line-styles-2027-v1" else item for item in ids)
        comments = record["edits"].get(COMMENT_KEY, {})
        references.update(ident for note in comments.values() if not note["resolved"] for ident in [note["pageId"], *note["targetIds"]])
        if references - present: raise ValueError("HTML update removes elements with saved edits or open comment targets")

    def _write(self, record):
        self.directory.mkdir(parents=True, exist_ok=True)
        target = self._path(record["id"])
        encoded = _record_bytes(record)
        fd, temporary = tempfile.mkstemp(prefix=".document-", dir=self.directory)
        try:
            with os.fdopen(fd, "wb", closefd=True) as output:
                output.write(encoded); output.flush(); os.fsync(output.fileno())
            os.replace(temporary, target)
            if self.on_write:
                try: self.on_write(str(uuid.UUID(record["id"])), revision(encoded))
                except Exception: pass
        except OSError:
            try: os.unlink(temporary)
            except OSError: pass
            raise

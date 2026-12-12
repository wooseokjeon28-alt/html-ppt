"""Local loopback editor server; saved documents live in .workspace."""

import hashlib
import json
import math
import os
import re
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import tempfile
from threading import Lock
import unicodedata
from urllib.parse import parse_qs, quote, urlsplit

from workspace_store import DocumentStore, revision as document_revision
from preview_cache import PreviewCache
from workspace_render import editor_shell, inject_editor
from workspace_template import parse_sidecar, prepare_nai_example


ROOT = Path(__file__).resolve().parent
SIDECAR = ROOT / ".nai-korea-2027-review-edits.json"
KEYS = {
    "nai-text-styles-2027-v1",
    "nai-text-content-2027-v1",
    "nai-image-styles-2027-v1",
    "nai-background-styles-2027-v1",
    "nai-line-styles-2027-v1",
    "nai-layout-styles-2027-v1",
}
MAX_BODY = 8 * 1024 * 1024
MAX_IMPORT_BODY = 24 * 1024 * 1024
SIDECAR_LOCK = Lock()
DOCUMENTS = DocumentStore(ROOT)
PREVIEWS = None


def _start_preview_cache(port):
    global PREVIEWS
    PREVIEWS = PreviewCache(ROOT, DOCUMENTS)
    DOCUMENTS.on_write = PREVIEWS.enqueue
    DOCUMENTS.on_delete = PREVIEWS.delete
    PREVIEWS.start(port)
    PREVIEWS.backfill()


def sidecar_revision(raw):
    return "missing" if raw is None else hashlib.sha256(raw).hexdigest()


def read_sidecar():
    try:
        return SIDECAR.read_bytes()
    except FileNotFoundError:
        return None


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_error(self, code, message=None, explain=None):
        """Return UTF-8 error details while keeping the HTTP status phrase ASCII."""
        try:
            short, long = self.responses[code]
        except KeyError:
            short, long = "???", "???"
        message = short if message is None else str(message)
        explain = long if explain is None else str(explain)
        self.log_error("code %d, message %s", code, message)
        self.send_response(code)
        self.send_header("Connection", "close")
        body = None
        if code not in (HTTPStatus.NO_CONTENT, HTTPStatus.RESET_CONTENT, HTTPStatus.NOT_MODIFIED):
            content = self.error_message_format % {
                "code": code,
                "message": self._quote_html(message),
                "explain": self._quote_html(explain),
            }
            body = content.encode("utf-8", "replace")
            self.send_header("Content-Type", self.error_content_type)
            self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD" and body:
            self.wfile.write(body)

    @staticmethod
    def _quote_html(value):
        import html
        return html.escape(value, quote=False)

    def do_GET(self):
        parsed = urlsplit(self.path)
        if parsed.path.startswith(("/.workspace", "/.venv")): return self.send_error(404)
        if parsed.path == "/": return self._html((ROOT / "app" / "index.html").read_text(encoding="utf-8"))
        if parsed.path == "/api/documents": return self._json(DOCUMENTS.list())
        preview_match = re.fullmatch(r"/api/documents/([^/]+)/preview", parsed.path)
        if preview_match:
            ident = preview_match.group(1)
            try:
                _, etag = DOCUMENTS.get(ident)
                if PREVIEWS is None:
                    return self._json({"error": "Preview cache is unavailable"}, status=503)
                state, image = PREVIEWS.get(ident, etag)
                if state == "ready": return self._bytes(image, "image/jpeg", etag)
                if state == "failed": return self._json({"error": "Preview rendering failed"}, status=503, extra={"Retry-After": "5"})
                return self._json({"status": "pending"}, status=202, extra={"Retry-After": "1"})
            except FileNotFoundError: return self.send_error(404, "Document not found")
            except ValueError: return self.send_error(400, "Invalid document id")
        snapshot_match = re.fullmatch(r"/api/documents/([^/]+)/comments/([^/]+)/snapshot", parsed.path)
        if snapshot_match:
            try: return self._bytes(DOCUMENTS.comment_snapshot(*snapshot_match.groups()), "image/png")
            except FileNotFoundError: return self.send_error(404, "Comment snapshot not found")
            except ValueError as error: return self.send_error(400, str(error))
        if parsed.path.startswith("/api/documents/"):
            ident = parsed.path.split("/")[3]
            try:
                record, etag = DOCUMENTS.get(ident)
                return self._json(DOCUMENTS.public_record(record), etag)
            except FileNotFoundError: return self.send_error(404, "Document not found")
            except ValueError: return self.send_error(400, "Invalid document id")
        if parsed.path.startswith("/documents/") and parsed.path.endswith("/source"):
            ident = parsed.path.split("/")[2]
            try:
                record, etag = DOCUMENTS.get(ident)
                return self._bytes(record["html"].encode("utf-8"), "text/html; charset=utf-8", etag)
            except FileNotFoundError: return self.send_error(404, "Document not found")
            except ValueError: return self.send_error(400, "Invalid document id")
        if parsed.path.startswith("/documents/") and parsed.path.endswith("/view"):
            ident = parsed.path.split("/")[2]
            try:
                record, etag = DOCUMENTS.get(ident)
                rendered, csp = inject_editor(record, ident)
                return self._html(rendered, etag, {"Content-Security-Policy": csp})
            except FileNotFoundError: return self.send_error(404, "Document not found")
            except ValueError: return self.send_error(400, "Invalid document id")
        if parsed.path.startswith("/editor/"):
            ident = parsed.path.split("/")[2]
            try:
                record, _ = DOCUMENTS.get(ident)
                return self._html(editor_shell(record, ident))
            except FileNotFoundError: return self.send_error(404, "Document not found")
            except ValueError: return self.send_error(400, "Invalid document id")
        if parsed.path == "/__nai_edits" and parse_qs(parsed.query).get("document"):
            return self._get_document_edits(parse_qs(parsed.query)["document"][0])
        if parsed.path != "/__nai_edits": return super().do_GET()
        try:
            with SIDECAR_LOCK:
                raw = read_sidecar()
                revision = sidecar_revision(raw)
                payload = json.loads(raw) if raw is not None else {"version": 1, "edits": {}}
            edits = payload.get("edits") if isinstance(payload, dict) else None
            if not isinstance(payload, dict) or payload.get("version") != 1 or not isinstance(edits, dict) or set(edits) - KEYS or any(not isinstance(value, dict) for value in edits.values()):
                raise ValueError("Invalid sidecar format")
        except (OSError, ValueError, json.JSONDecodeError):
            return self.send_error(500, "Saved edits file is invalid; it was left unchanged")
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("ETag", f'"{revision}"')
        self.end_headers()
        self.wfile.write(body)

    def do_HEAD(self):
        parsed = urlsplit(self.path)
        if not parsed.path.startswith("/api/documents/"): return self.send_error(404)
        ident = parsed.path.split("/")[3]
        try:
            record, etag = DOCUMENTS.get(ident)
            source = document_revision(record["html"].encode("utf-8"))
            self.send_response(200); self.send_header("ETag", etag); self.send_header("X-Source-Revision", source); self.send_header("X-Document-Title", quote(record["title"], safe=""))
            self.send_header("Cache-Control", "no-store"); self.send_header("Content-Length", "0"); self.end_headers()
        except FileNotFoundError: self.send_error(404, "Document not found")
        except ValueError: self.send_error(400, "Invalid document id")

    def do_POST(self):
        parsed = urlsplit(self.path)
        if parsed.path == "/api/documents": return self._create_document()
        if parsed.path == "/api/examples/sample/clone": return self._create_sample_example()
        export_match = re.fullmatch(r"/api/documents/([^/]+)/export", parsed.path)
        if export_match: return self._export_document(export_match.group(1))
        comment_match = re.fullmatch(r"/api/documents/([^/]+)/comments", parsed.path)
        if comment_match: return self._create_comment(comment_match.group(1))
        if parsed.path.startswith("/api/documents/") and parsed.path.endswith("/snapshot"):
            return self._snapshot_document(parsed.path.split("/")[3])
        if parsed.path == "/__nai_edits" and parse_qs(parsed.query).get("document"):
            return self._post_document_edits(parse_qs(parsed.query)["document"][0])
        if parsed.path != "/__nai_edits": return self.send_error(404)
        if self.headers.get_content_type() != "application/json":
            return self.send_error(415, "Expected application/json")
        try:
            length = int(self.headers.get("Content-Length", "-1"))
        except ValueError:
            length = -1
        if not 0 <= length <= MAX_BODY:
            return self.send_error(413, "Invalid or oversized request body")
        expected_revision = self.headers.get("If-Match")
        if not expected_revision:
            return self.send_error(428, "A saved edits revision is required")
        try:
            payload = json.loads(self.rfile.read(length))
            edits = payload["edits"]
            if payload.get("version") != 1 or not isinstance(edits, dict) or set(edits) - KEYS:
                raise ValueError("Invalid edit keys or version")
            if any(not isinstance(value, dict) for value in edits.values()):
                raise ValueError("Each edit collection must be an object")
            saved = {"version": 1, "edits": {key: edits.get(key, {}) for key in sorted(KEYS)}}
            encoded = json.dumps(saved, ensure_ascii=False, indent=2).encode("utf-8") + b"\n"
        except (UnicodeDecodeError, json.JSONDecodeError, KeyError, TypeError, ValueError, RecursionError):
            return self.send_error(400, "Invalid saved edits")

        temp_path = None
        try:
            fd, temp_path = tempfile.mkstemp(prefix=".nai-edits-", dir=ROOT)
            with os.fdopen(fd, "wb") as output:
                output.write(encoded)
                output.flush()
                os.fsync(output.fileno())
            with SIDECAR_LOCK:
                if expected_revision != f'"{sidecar_revision(read_sidecar())}"':
                    os.unlink(temp_path)
                    return self.send_error(409, "Saved edits file changed; reload before saving")
                os.replace(temp_path, SIDECAR)
                temp_path = None
        except OSError:
            if temp_path:
                try:
                    os.unlink(temp_path)
                except OSError:
                    pass
            return self.send_error(500, "Could not save edits; previous file was preserved")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("ETag", f'"{hashlib.sha256(encoded).hexdigest()}"')
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"{}")

    def do_PUT(self):
        parsed = urlsplit(self.path)
        if not parsed.path.startswith("/api/documents/"): return self.send_error(404)
        ident = parsed.path.split("/")[3]
        payload = self._read_json(MAX_IMPORT_BODY)
        if payload is None: return
        expected = self.headers.get("If-Match")
        if not expected: return self.send_error(428, "A document revision is required")
        try:
            result = DOCUMENTS.update(ident, payload, expected)
            if result is None: return self.send_error(409, "Document changed; reload before saving")
            record, etag = result
            self._json(DOCUMENTS.public_record(record), etag)
        except FileNotFoundError: self.send_error(404, "Document not found")
        except ValueError as error: self.send_error(400, str(error))
        except OSError: self.send_error(500, "Could not save document; previous file was preserved")

    def _read_json(self, limit=MAX_BODY):
        if self.headers.get_content_type() != "application/json":
            self.send_error(415, "Expected application/json"); return None
        try: length = int(self.headers.get("Content-Length", "-1"))
        except ValueError: length = -1
        if not 0 <= length <= limit:
            self.send_error(413, "Invalid or oversized request body"); return None
        try:
            value = json.loads(self.rfile.read(length))
            if not isinstance(value, dict): raise ValueError
            return value
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError, RecursionError):
            self.send_error(400, "Invalid JSON request"); return None

    def _create_document(self):
        payload = self._read_json(MAX_IMPORT_BODY)
        if payload is None: return
        try: self._json(DOCUMENTS.create(payload.get("title", ""), payload.get("html", "")), status=201)
        except ValueError as error: self.send_error(400, str(error))
        except OSError: self.send_error(500, "Could not import document")

    def _create_sample_example(self):
        payload = self._read_json(4096)
        if payload is None: return
        if payload: return self.send_error(400, "Invalid sample request")
        try:
            source = (ROOT / "examples" / "sample-flowchart.html").read_text(encoding="utf-8")
            record = DOCUMENTS.create("시작 예제", source)
            return self._json({"id": record["id"]}, status=201)
        except (OSError, ValueError) as error:
            return self.send_error(500, f"Could not create sample: {error}")

    def _export_document(self, ident):
        payload = self._read_json(4096)
        if payload is None: return
        if set(payload) - {"format", "pageIndex"}:
            return self.send_error(400, "Invalid export options")
        output_format = payload.get("format")
        extensions = {"pdf": ("application/pdf", "pdf"), "html": ("text/html; charset=utf-8", "html"),
                      "png": ("image/png", "png"), "jpeg": ("image/jpeg", "jpg")}
        if not isinstance(output_format, str) or output_format not in extensions:
            return self.send_error(400, "Choose PDF, HTML, PNG, or JPEG")
        page_index = payload.get("pageIndex", 0)
        if type(page_index) is not int or page_index < 0:
            return self.send_error(400, "Invalid current page index")
        expected = self.headers.get("If-Match")
        if not expected:
            return self.send_error(428, "A document revision is required before export")
        try:
            record, before = DOCUMENTS.get(ident)
            if before != expected:
                return self.send_error(409, "Document changed before export; save again and retry")
            from render_exports import render_document
            url = f"http://127.0.0.1:{self.server.server_port}/documents/{ident}/view"
            content = render_document(url, output_format, page_index=page_index)
            _, after = DOCUMENTS.get(ident)
            if after != expected:
                return self.send_error(409, "Document changed during export; save again and retry")
            content_type, extension = extensions[output_format]
            filename = _attachment_name(record["title"], extension)
            return self._bytes(content, content_type, after, {"Content-Disposition": filename, "X-Content-Type-Options": "nosniff"})
        except FileNotFoundError:
            self.send_error(404, "Document not found")
        except ValueError as error:
            self.send_error(400, str(error))
        except RuntimeError as error:
            self.send_error(422, str(error))
        except Exception as error:
            self.send_error(500, f"Could not export document: {error}")

    def _get_document_edits(self, ident):
        try:
            record, etag = DOCUMENTS.get(ident)
            self._json({"version": 1, "edits": DOCUMENTS.public_edits(ident, record["edits"])}, etag, extra={"X-Source-Revision": document_revision(record["html"].encode("utf-8"))})
        except FileNotFoundError: self.send_error(404, "Document not found")
        except ValueError: self.send_error(400, "Invalid document id")

    def _post_document_edits(self, ident):
        payload = self._read_json()
        if payload is None: return
        if payload.get("version") != 1: return self.send_error(400, "Invalid saved edits")
        expected = self.headers.get("If-Match")
        if not expected: return self.send_error(428, "A document revision is required")
        try:
            result = DOCUMENTS.update_edits(ident, payload.get("edits"), expected)
            if result is None: return self.send_error(409, "Document changed; reload before saving")
            _, etag = result
            self._json({}, etag)
        except FileNotFoundError: self.send_error(404, "Document not found")
        except ValueError as error: self.send_error(400, str(error))
        except OSError: self.send_error(500, "Could not save edits; previous document was preserved")

    def _create_comment(self, ident):
        payload = self._read_json()
        if payload is None: return
        expected = self.headers.get("If-Match")
        if not expected: return self.send_error(428, "A document revision is required")
        try:
            result = DOCUMENTS.create_comment(ident, payload.get("note"), expected)
            if result is None: return self.send_error(409, "Document changed; reload before saving comment")
            record, etag = result
            note_id = payload["note"]["id"]
            note = DOCUMENTS.public_edits(ident, {"nai-comments-2027-v1":{note_id:record["edits"]["nai-comments-2027-v1"][note_id]}})["nai-comments-2027-v1"][note_id]
            self._json({"note":note}, etag)
        except (KeyError, TypeError, ValueError) as error: self.send_error(400, str(error))
        except FileNotFoundError: self.send_error(404, "Document not found")
        except OSError: self.send_error(500, "Could not save comment; previous document was preserved")

    def _snapshot_document(self, ident):
        payload = self._read_json(4096)
        if payload is None: return
        expected = self.headers.get("If-Match")
        if not expected: return self.send_error(428, "A document revision is required")
        page_index, region = payload.get("pageIndex", 0), payload.get("region")
        if type(page_index) is not int or not 0 <= page_index < 100: return self.send_error(400, "Invalid page index")
        if region is not None:
            if not isinstance(region, dict) or set(region) != {"x", "y", "width", "height"} or any(type(region.get(key)) not in (int, float) or not math.isfinite(region[key]) for key in region): return self.send_error(400, "Invalid snapshot region")
            if region["x"] < 0 or region["y"] < 0 or region["width"] <= 0 or region["height"] <= 0: return self.send_error(400, "Invalid snapshot region")
        try:
            from render_exports import render_comment_snapshot
            _, before = DOCUMENTS.get(ident)
            if before != expected: return self.send_error(409, "Document changed; select the comment target again")
            url = f"http://127.0.0.1:{self.server.server_port}/documents/{ident}/view"
            image = render_comment_snapshot(url, page_index=page_index, region=region)
            _, after = DOCUMENTS.get(ident)
            if after != expected: return self.send_error(409, "Document changed during snapshot; select the comment target again")
            return self._bytes(image, "image/png", after)
        except FileNotFoundError: self.send_error(404, "Document not found")
        except ValueError as error: self.send_error(400, str(error))
        except Exception as error: self.send_error(500, f"Could not capture comment snapshot: {error}")

    def _json(self, payload, etag=None, status=200, extra=None):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status); self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body))); self.send_header("Cache-Control", "no-store")
        if etag: self.send_header("ETag", etag)
        for key, value in (extra or {}).items(): self.send_header(key, value)
        self.end_headers(); self.wfile.write(body)

    def do_DELETE(self):
        document_match = re.fullmatch(r"/api/documents/([^/]+)", urlsplit(self.path).path)
        if document_match:
            document_id = document_match.group(1)
            expected = self.headers.get("If-Match")
            if not expected: return self.send_error(428, "A document revision is required")
            try:
                result = DOCUMENTS.delete_document(document_id, expected)
                if result is None: return self.send_error(409, "Document changed; reload before deleting")
                self.send_response(204)
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", "0")
                return self.end_headers()
            except FileNotFoundError: return self.send_error(404, "Document not found")
            except ValueError as error: return self.send_error(400, str(error))
            except OSError: return self.send_error(500, "Could not move document to local trash; original was preserved")

        match = re.fullmatch(r"/api/documents/([^/]+)/comments/([^/]+)", urlsplit(self.path).path)
        if not match: return self.send_error(404)
        document_id, comment_id = match.groups()
        expected = self.headers.get("If-Match")
        if not expected: return self.send_error(428, "A document revision is required")
        try:
            result = DOCUMENTS.delete_comment(document_id, comment_id, expected)
            if result is None: return self.send_error(409, "Document changed; reload before deleting comment")
            record, etag = result
            self._json({"comments":DOCUMENTS.public_edits(document_id, record["edits"])["nai-comments-2027-v1"]}, etag)
        except FileNotFoundError: return self.send_error(404, "Document not found")
        except ValueError as error: return self.send_error(400, str(error))
        except OSError: return self.send_error(500, "Could not delete comment; previous document was preserved")

    def _bytes(self, body, content_type, etag=None, extra=None):
        self.send_response(200); self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body))); self.send_header("Cache-Control", "no-store")
        if etag: self.send_header("ETag", etag)
        for key, value in (extra or {}).items(): self.send_header(key, value)
        self.end_headers(); self.wfile.write(body)

    def _html(self, value, etag=None, extra=None):
        body = value.encode("utf-8")
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body))); self.send_header("Cache-Control", "no-store")
        if etag: self.send_header("ETag", etag)
        for key, header in (extra or {}).items(): self.send_header(key, header)
        self.end_headers(); self.wfile.write(body)


def _attachment_name(title, extension):
    stem = re.sub(r'[\x00-\x1f\x7f/\\:*?"<>|]+', "_", title).strip(" .")[:160] or "document"
    full_name = f"{stem}.{extension}"
    ascii_stem = unicodedata.normalize("NFKD", stem).encode("ascii", "ignore").decode()
    ascii_stem = re.sub(r"[^A-Za-z0-9._-]", "_", ascii_stem).strip("._") or "document"
    ascii_name = f"{ascii_stem}.{extension}"
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(full_name, safe='')}"


if __name__ == "__main__":
    port = int(os.environ.get("HCE_PORT", "8766"))
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    _start_preview_cache(server.server_port)
    print(f"Serving http://127.0.0.1:{port}/", flush=True)
    server.serve_forever()

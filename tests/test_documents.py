import json
import base64
import hashlib
import struct
import zlib
from http.server import ThreadingHTTPServer
from pathlib import Path
import re
import shutil
import tempfile
from threading import Thread
import unittest
import uuid
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import unquote
from urllib.request import Request, urlopen

import serve_editor
from workspace_store import ELEMENT_KEY, DocumentStore, sanitize_html
from workspace_render import _EDITOR_SCRIPTS, _strip_editor_metadata, _versioned_asset_url, inject_editor


class DocumentApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)
        self.old_root, self.old_store, self.old_sidecar = serve_editor.ROOT, serve_editor.DOCUMENTS, serve_editor.SIDECAR
        serve_editor.ROOT = self.root
        (self.root / "examples").mkdir()
        shutil.copy2(Path(__file__).resolve().parents[1] / "examples" / "sample-flowchart.html", self.root / "examples" / "sample-flowchart.html")
        serve_editor.DOCUMENTS = DocumentStore(self.root)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), serve_editor.Handler)
        self.thread = Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join()
        serve_editor.ROOT, serve_editor.DOCUMENTS, serve_editor.SIDECAR = self.old_root, self.old_store, self.old_sidecar
        self.temp_dir.cleanup()

    def request(self, path, method="GET", payload=None, etag=None):
        headers = {"Content-Type": "application/json"} if payload is not None else {}
        if etag: headers["If-Match"] = etag
        data = json.dumps(payload).encode() if payload is not None else None
        request = Request(self.base + path, data=data, headers=headers, method=method)
        try:
            with urlopen(request) as response:
                raw = response.read()
                if "json" in response.headers.get("Content-Type", ""): return response.status, response.headers, json.loads(raw)
                if response.headers.get_content_type() == "image/png": return response.status, response.headers, raw
                return response.status, response.headers, raw.decode()
        except HTTPError as error:
            return error.code, error.headers, error.read().decode()

    def create(self, source):
        status, headers, record = self.request("/api/documents", "POST", {"title": "Report", "html": source})
        self.assertEqual(status, 201)
        return record

    def test_import_sanitizes_active_markup_assigns_ids_and_lists_metadata(self):
        record = self.create('<!doctype html><html><head><title>Report</title></head><body><input value="discard"><h1 onclick="alert(1)">After input</h1><script>window.bad=true</script></body></html>')
        self.assertIn("After input", record["html"])
        self.assertNotIn("<input", record["html"])
        self.assertNotIn("onclick", record["html"])
        self.assertNotIn("window.bad", record["html"])
        ids = re.findall(r'data-editor-id="([^"]+)"', record["html"])
        self.assertEqual(len(ids), len(set(ids)))
        status, _, listed = self.request("/api/documents")
        self.assertEqual(status, 200)
        self.assertEqual(set(listed[0]), {"id", "title", "createdAt", "updatedAt"})

    def test_import_and_view_replace_reserved_editor_metadata_but_keep_trusted_csp(self):
        source = '''<!doctype html><html><head>
            <META NAME = " NAI-DOCUMENT-ID " content="old-id">
            <meta name='nai-source-revision ' content='old-revision'>
            <meta HTTP-EQUIV = " Content-Security-Policy " content="script-src 'none'">
            <title>Report</title></head><body><h1>Report</h1></body></html>'''
        record = self.create(source)
        self.assertNotRegex(record["html"], r"(?i)nai-document-id|nai-source-revision|content-security-policy")

        legacy = dict(record)
        legacy["html"] = legacy["html"].replace("</head>", '''<META NAME = " NAI-DOCUMENT-ID " content="stale-id">
            <meta name='nai-source-revision ' content='stale-revision'>
            <meta HTTP-EQUIV = " Content-Security-Policy " content="script-src 'none'"></head>''')
        rendered, csp = inject_editor(legacy, record["id"])
        self.assertEqual(len(re.findall(r'(?i)<meta[^>]*http-equiv="Content-Security-Policy"', rendered)), 1)
        self.assertEqual(len(re.findall(r'(?i)<meta[^>]*name="nai-document-id"', rendered)), 1)
        self.assertEqual(len(re.findall(r'(?i)<meta[^>]*name="nai-source-revision"', rendered)), 1)
        self.assertIn(f'<meta name="nai-document-id" content="{record["id"]}">', rendered)
        self.assertIn(csp.replace("'", "&#x27;"), rendered)

    def test_runtime_metadata_cleanup_uses_meta_attributes_not_tag_text(self):
        source = '''<head><meta name="description" content="name= nai-document-id">
            <meta name="nai-document-id" content="old"><style>.x{content:"<meta name='nai-source-revision'>"}</style>
            <!-- <meta http-equiv="content-security-policy"> --></head>'''
        cleaned = _strip_editor_metadata(source)
        self.assertIn('<meta name="description" content="name= nai-document-id">', cleaned)
        self.assertIn("<style>.x{content:\"<meta name='nai-source-revision'>\"}</style>", cleaned)
        self.assertIn('<!-- <meta http-equiv="content-security-policy"> -->', cleaned)
        self.assertNotIn('<meta name="nai-document-id"', cleaned)
        self.assertNotIn('data-nai-static-export', sanitize_html('<html data-nai-static-export><body><h1>Test</h1></body></html>'))

    def test_import_replaces_non_uuid_ids_and_preserving_rewrites_them_once(self):
        record = self.create('<body><h1 data-editor-id="headline">Title</h1></body>')
        ident = re.search(r'<h1 data-editor-id="([^"]+)"', record["html"])[1]
        self.assertNotEqual(ident, "headline")
        self.assertEqual(str(uuid.UUID(ident)), ident)
        preserved = sanitize_html(record["html"], preserve_ids=True)
        ids = re.findall(r'data-editor-id="([^"]+)"', preserved)
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(ids.count(ident), 1)

    def test_document_source_put_accepts_the_supported_import_size(self):
        record = self.create('<body><h1>Small</h1></body>')
        etag = self.request(f"/api/documents/{record['id']}")[1]["ETag"]
        text = "x" * (8 * 1024 * 1024 + 1024)
        status, _, updated = self.request(f"/api/documents/{record['id']}", "PUT", {"html":f"<body><div>{text}</div></body>"}, etag)
        self.assertEqual(status, 200)
        self.assertIn(text[:128], updated["html"])
        self.assertGreater(len(updated["html"].encode("utf-8")), 8 * 1024 * 1024)

    def test_body_fragment_has_editor_head_identity_and_scoped_edits_route(self):
        record = self.create('<body><h1>Fragment title</h1></body>')
        self.assertRegex(record["html"], r"<html[^>]*><head>")
        view_status, _, view = self.request(f"/documents/{record['id']}/view")
        self.assertEqual(view_status, 200)
        self.assertIn(f'<meta name="nai-document-id" content="{record["id"]}">', view)
        self.assertRegex(view, r'href="/src/editor/editor\.css\?v=[0-9a-f]{16}"')
        edits_status, _, edits = self.request(f"/__nai_edits?document={record['id']}")
        self.assertEqual(edits_status, 200)
        self.assertEqual(edits["version"], 1)

    def test_editor_shell_and_view_use_stable_content_versioned_internal_assets(self):
        record = self.create('<body><h1>Versioned assets</h1></body>')
        shell_url = f"/editor/{record['id']}"
        view_url = f"/documents/{record['id']}/view"
        shell = self.request(shell_url)[2]
        view = self.request(view_url)[2]
        asset_paths = ["/app/workspace.css", "/app/workspace.js", "/app/export.js", "/app/comments.js", "/src/editor/editor.css", *(f"/src/editor/{name}" for name in _EDITOR_SCRIPTS)]
        extract = lambda source: re.findall(r'(?:src|href)="((?:/app|/src/editor)/[^"?]+\?v=[0-9a-f]{16})"', source)
        shell_assets, view_assets = extract(shell), extract(view)
        self.assertTrue(all(any(url.startswith(path + "?v=") for url in shell_assets) for path in asset_paths[:4]))
        self.assertTrue(all(any(url.startswith(path + "?v=") for url in view_assets) for path in asset_paths[4:]))
        self.assertEqual(extract(self.request(shell_url)[2]), shell_assets)
        self.assertEqual(extract(self.request(view_url)[2]), view_assets)
        source_revision = re.search(r'<meta name="nai-source-revision" content="&quot;([0-9a-f]{64})&quot;">', view)[1]
        self.assertEqual(source_revision, hashlib.sha256(record["html"].encode("utf-8")).hexdigest())

    def test_content_asset_version_changes_only_when_fixed_asset_bytes_change(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            asset = root / "workspace.js"
            asset.write_bytes(b"first version")
            with patch("workspace_render._ASSET_ROOT", root), patch.dict("workspace_render._INTERNAL_ASSETS", {"/app/workspace.js": "workspace.js"}):
                first = _versioned_asset_url("/app/workspace.js")
                self.assertEqual(_versioned_asset_url("/app/workspace.js"), first)
                asset.write_bytes(b"second version")
                self.assertNotEqual(_versioned_asset_url("/app/workspace.js"), first)

    def test_sample_clone_requires_json_and_creates_clean_seed(self):
        status, _, created = self.request("/api/examples/sample/clone", "POST", {})
        self.assertEqual(status, 201)
        record = self.request(f"/api/documents/{created['id']}")[2]
        self.assertEqual(record["title"], "시작 예제")
        self.assertIn("Start, edit, done", record["html"])
        self.assertNotIn("nai-review.css", record["html"])
        bad = Request(self.base + "/api/examples/sample/clone", data=b"", headers={"Content-Type":"application/x-www-form-urlencoded"}, method="POST")
        with self.assertRaises(HTTPError) as rejected: urlopen(bad)
        self.assertEqual(rejected.exception.code, 415)

    def test_export_requires_valid_format_and_one_whole_record_revision(self):
        record = self.create('<body><h1>Résumé</h1></body>')
        ident = record["id"]
        _, headers, _ = self.request(f"/api/documents/{ident}")
        etag = headers["ETag"]
        self.assertEqual(self.request(f"/api/documents/{ident}/export", "POST", {"format":["pdf"]}, etag)[0], 400)
        self.assertEqual(self.request(f"/api/documents/{ident}/export", "POST", {"format":"pdf"})[0], 428)
        with patch("render_exports.render_document", return_value=b"pdf-data") as render:
            status, response_headers, content = self.request(f"/api/documents/{ident}/export", "POST", {"format":"pdf","pageIndex":1}, etag)
        self.assertEqual((status, content), (200, "pdf-data"))
        self.assertEqual(response_headers.get_content_type(), "application/pdf")
        self.assertIn("filename*=UTF-8''", response_headers["Content-Disposition"])
        self.assertEqual(render.call_args.args[1:], ("pdf",))
        self.assertEqual(render.call_args.kwargs["page_index"], 1)
        def change_during_render(*args, **kwargs):
            current, revision = serve_editor.DOCUMENTS.get(ident)
            serve_editor.DOCUMENTS.update(ident, {"title":"Changed"}, revision)
            return b"wrong revision"
        with patch("render_exports.render_document", side_effect=change_during_render):
            status, _, _ = self.request(f"/api/documents/{ident}/export", "POST", {"format":"html"}, self.request(f"/api/documents/{ident}")[1]["ETag"])
        self.assertEqual(status, 409)

    def test_document_revision_is_whole_record_conditional_and_source_edits_share_it(self):
        record = self.create('<body><h1>First</h1></body>')
        ident = record["id"]
        status, headers, current = self.request(f"/api/documents/{ident}")
        self.assertEqual(status, 200)
        etag = headers["ETag"]
        _, source_headers, source = self.request(f"/documents/{ident}/source")
        self.assertEqual(source, current["html"])
        self.assertNotEqual(source_headers["ETag"], "")
        status, changed_headers, _ = self.request(f"/api/documents/{ident}", "PUT", {"title": "Updated"}, etag)
        self.assertEqual(status, 200)
        self.assertNotEqual(changed_headers["ETag"], etag)
        _, head_headers, _ = self.request(f"/api/documents/{ident}", "HEAD")
        self.assertEqual(unquote(head_headers["X-Document-Title"]), "Updated")
        self.assertEqual(self.request(f"/api/documents/{ident}", "PUT", {"title": "Lost"}, etag)[0], 409)
        status, edit_headers, _ = self.request(f"/__nai_edits?document={ident}")
        self.assertEqual(status, 200)
        self.assertTrue(edit_headers.get("X-Source-Revision"))
        self.assertEqual(self.request(f"/__nai_edits?document={ident}", "POST", {"version": 1, "edits": {"nai-text-content-2027-v1": {"x": "saved"}}}, changed_headers["ETag"])[0], 200)

    def test_reorder_preserves_saved_ids_and_removing_edited_id_is_rejected(self):
        record = self.create('<body><p>Alpha</p><p>Beta</p></body>')
        ident, current_etag = record["id"], self.request(f"/api/documents/{record['id']}")[1]["ETag"]
        paragraphs = re.findall(r'<p data-editor-id="([^"]+)">([^<]+)</p>', record["html"])
        first, second = paragraphs
        payload = {"edits": {"nai-text-content-2027-v1": {first[0]: "Human change"}}}
        status, headers, _ = self.request(f"/api/documents/{ident}", "PUT", payload, current_etag)
        self.assertEqual(status, 200)
        reordered = record["html"].replace(f'<p data-editor-id="{first[0]}">Alpha</p><p data-editor-id="{second[0]}">Beta</p>', f'<p data-editor-id="{second[0]}">Beta</p><p data-editor-id="{first[0]}">Alpha</p>')
        status, headers, _ = self.request(f"/api/documents/{ident}", "PUT", {"html": reordered}, headers["ETag"])
        self.assertEqual(status, 200)
        removed = reordered.replace(f'<p data-editor-id="{first[0]}">Alpha</p>', "")
        self.assertEqual(self.request(f"/api/documents/{ident}", "PUT", {"html": removed}, headers["ETag"])[0], 400)

    def test_added_element_tree_saves_reopens_and_keeps_source_references_protected(self):
        record = self.create('<body><section class="slide"><p>Source text</p></section></body>')
        ident, source_html = record["id"], record["html"]
        slide_id = re.search(r'<section\b[^>]*class="[^"]*\bslide\b[^"]*"[^>]*data-editor-id="([^"]+)"', source_html)[1]
        source_text_id = re.search(r'<p data-editor-id="([^"]+)">Source text</p>', source_html)[1]
        root_id, svg_id, line_id = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
        node = {"id":root_id,"tag":"div","style":{"position":"absolute","left":"10px","top":"20px","fontFamily":"'나눔고딕', Nanum, sans-serif","fontSize":"24px","color":"#222222","border":"1px solid #111111"},"attrs":{},"children":["추가된 글",{"id":svg_id,"tag":"svg","style":{},"attrs":{"viewBox":"0 0 100 100","width":100,"height":100},"children":[{"id":line_id,"tag":"line","style":{},"attrs":{"x1":0,"y1":0,"x2":100,"y2":100,"stroke":"#000000","stroke-width":2},"children":[]}]},{"id":str(uuid.uuid4()),"tag":"img","style":{"width":"40px"},"attrs":{"src":"data:image/svg+xml;base64,PHN2Zy8+","alt":"설명 그림","width":160,"height":90},"children":[]}]}
        edits = {ELEMENT_KEY:{root_id:{"slideId":slide_id,"node":node}},"nai-text-styles-2027-v1":{source_text_id:{"fontSize":32}}}
        status, headers, _ = self.request(f"/api/documents/{ident}", "PUT", {"edits":edits}, self.request(f"/api/documents/{ident}")[1]["ETag"])
        self.assertEqual(status, 200)
        reopened = self.request(f"/api/documents/{ident}")[2]
        self.assertEqual(reopened["edits"][ELEMENT_KEY][root_id]["node"], node)
        self.assertEqual(reopened["html"], source_html)
        rendered, _ = inject_editor(reopened, ident)
        self.assertRegex(rendered, r'/src/editor/elements\.js\?v=[0-9a-f]{16}')
        self.assertEqual(self.request(f"/api/documents/{ident}", "PUT", {"html":source_html}, headers["ETag"])[0], 200)
        removed_source_text = re.sub(rf'<p data-editor-id="{source_text_id}">Source text</p>', "", source_html)
        current_etag = self.request(f"/api/documents/{ident}")[1]["ETag"]
        self.assertEqual(self.request(f"/api/documents/{ident}", "PUT", {"html":removed_source_text}, current_etag)[0], 400)
        removed_slide = source_html.replace('class="slide"', 'class="slide-other"')
        self.assertEqual(self.request(f"/api/documents/{ident}", "PUT", {"html":removed_slide}, current_etag)[0], 400)

    def test_older_document_gets_empty_elements_map_only_in_memory(self):
        record = self.create('<body><h1>Old document</h1></body>')
        path = serve_editor.DOCUMENTS._path(record["id"])
        on_disk = json.loads(path.read_bytes())
        on_disk["edits"].pop(ELEMENT_KEY)
        path.write_text(json.dumps(on_disk), encoding="utf-8")
        loaded, _ = serve_editor.DOCUMENTS.get(record["id"])
        self.assertEqual(loaded["edits"][ELEMENT_KEY], {})
        self.assertNotIn(ELEMENT_KEY, json.loads(path.read_bytes())["edits"])

    def test_added_element_validation_rejects_active_fields_and_duplicate_ids(self):
        record = self.create('<body><section class="slide"></section></body>')
        slide_id = re.search(r'<section\b[^>]*class="[^"]*\bslide\b[^"]*"[^>]*data-editor-id="([^"]+)"', record["html"])[1]
        ident = record["id"]
        invalid_nodes = [
            {"tag":"script","style":{},"attrs":{},"children":[]},
            {"tag":"div","style":{},"attrs":{"onclick":"run()"},"children":[]},
            {"tag":"img","style":{},"attrs":{"src":"javascript:alert(1)"},"children":[]},
            {"tag":"div","style":{"width":"10001px"},"attrs":{},"children":[]},
        ]
        for invalid in invalid_nodes:
            root_id = str(uuid.uuid4())
            node = {"id":root_id,**invalid}
            status, _, _ = self.request(f"/api/documents/{ident}", "PUT", {"edits":{ELEMENT_KEY:{root_id:{"slideId":slide_id,"node":node}}}}, self.request(f"/api/documents/{ident}")[1]["ETag"])
            self.assertEqual(status, 400)
        root_id = str(uuid.uuid4())
        unsafe = {"id":root_id,"tag":"div","style":{"__proto__":"polluted"},"attrs":{},"children":[]}
        status, _, _ = self.request(f"/api/documents/{ident}", "PUT", {"edits":{ELEMENT_KEY:{root_id:{"slideId":slide_id,"node":unsafe}}}}, self.request(f"/api/documents/{ident}")[1]["ETag"])
        self.assertEqual(status, 400)
        root_id = str(uuid.uuid4())
        node = {"id":root_id,"tag":"div","style":{},"attrs":{},"children":[{"id":root_id,"tag":"span","style":{},"attrs":{},"children":[]}]}
        status, _, _ = self.request(f"/api/documents/{ident}", "PUT", {"edits":{ELEMENT_KEY:{root_id:{"slideId":slide_id,"node":node}}}}, self.request(f"/api/documents/{ident}")[1]["ETag"])
        self.assertEqual(status, 400)

    def test_source_updates_preserve_existing_editor_ids(self):
        record = self.create('<body><p>Alpha</p></body>')
        ident = record["id"]
        target = re.search(r'<p data-editor-id="([^"]+)">', record["html"])[1]
        edited_source = record["html"].replace("Alpha", "Changed")
        _, headers, _ = self.request(f"/api/documents/{ident}")
        status, _, updated = self.request(f"/api/documents/{ident}", "PUT", {"html":edited_source}, headers["ETag"])
        self.assertEqual(status, 200)
        self.assertIn(f'data-editor-id="{target}"', updated["html"])
        self.assertIn("Changed", updated["html"])

    def test_body_only_styles_move_onto_generated_slide_and_survive_source_put(self):
        record = self.create('<!doctype html><html><head><style>body{padding:60px;background:#fff8e9;color:#2a3b30}</style></head><body><h1>One page</h1></body></html>')
        ident = record["id"]
        rendered, csp = inject_editor(record, ident)
        self.assertIn('.editor-generated-slide{padding:60px;background:#fff8e9;color:#2a3b30}', rendered)
        self.assertIn("script-src 'nonce-", csp)
        self.assertIn("style-src 'self' 'unsafe-inline'", csp)
        revision = self.request(f"/api/documents/{ident}")[1]["ETag"]
        changed = record["html"].replace("#fff8e9", "#e7ece9")
        status, _, _ = self.request(f"/api/documents/{ident}", "PUT", {"html": changed}, revision)
        self.assertEqual(status, 200)
        latest = self.request(f"/api/documents/{ident}")[2]
        rendered, _ = inject_editor(latest, ident)
        self.assertIn("background:#e7ece9", rendered)

    def test_body_background_is_a_page_fallback_not_workspace_background(self):
        source = '<!doctype html><html><head><style>body{background:#f5f3ee!important;background-image:linear-gradient(#eee,#eee);background-size:cover;color:#222}.page{background:#fff}</style></head><body><div class="page"><div class="slide"></div></div></body></html>'
        rendered, _ = inject_editor({"html": source, "title": "Colors"}, "fixture")
        editor_styles = re.findall(r'<style nonce="[^"]+">(.*?)</style>', rendered, re.S)
        self.assertEqual(len(editor_styles), 1)
        self.assertIn(':where(.document-canvas .page){background:#f5f3ee;background-image:linear-gradient(#eee,#eee);background-size:cover}', editor_styles[0])
        self.assertNotIn('!important', editor_styles[0].split(':where(.document-canvas .page)', 1)[1])
        self.assertIn('.document-canvas{min-height:calc(100vh - 88px);padding:0;box-sizing:border-box;color:#222}', editor_styles[0])
        self.assertIn('.page{background:#fff}', rendered)

        transparent = source.replace('.page{background:#fff}', '').replace('<div class="slide"></div>', '<div class="slide" style="background:transparent"></div>')
        rendered, _ = inject_editor({"html": transparent, "title": "Colors"}, "fixture")
        self.assertIn(':where(.document-canvas .page){background:#f5f3ee;background-image:linear-gradient(#eee,#eee);background-size:cover}', rendered)

        generated = source.replace('<div class="page"><div class="slide"></div></div>', '<div class="page"><div class="slide editor-generated-slide"></div></div>')
        rendered, _ = inject_editor({"html": generated, "title": "Colors"}, "fixture")
        self.assertIn('.document-canvas .editor-generated-slide{background:#f5f3ee!important;background-image:linear-gradient(#eee,#eee);background-size:cover;color:#222}', rendered)

    def test_print_only_body_rules_do_not_shrink_screen_canvas(self):
        source = '<!doctype html><html><head><style>body{padding:24px;background:#fff8e9;color:#2a3b30}@media print{body{width:297mm;background:white}}</style></head><body><h1>Title</h1></body></html>'
        record = self.create(source)
        rendered, _ = inject_editor(record, record["id"])
        editor_styles = re.findall(r'<style nonce="[^"]+">(.*?)</style>', rendered, re.S)
        self.assertEqual(len(editor_styles), 1)
        self.assertIn('.document-canvas .editor-generated-slide{padding:24px;background:#fff8e9;color:#2a3b30}', editor_styles[0])
        self.assertNotIn("width:297mm", editor_styles[0])

    def test_slide_only_html_becomes_multiple_stable_pages(self):
        record = self.create('<body><section class="slide"><h1>One</h1></section><section class="slide"><h1>Two</h1></section></body>')
        pages = re.findall(r'<div class="page active" data-title="Page" data-editor-id="([^"]+)">', record["html"])
        self.assertEqual(len(pages), 2)
        self.assertEqual(len(set(pages)), 2)
        self.assertEqual(len(re.findall(r'class="slide"', record["html"])), 2)

    def test_local_assets_are_rejected_with_actionable_message(self):
        status, _, message = self.request("/api/documents", "POST", {"title": "Local", "html": '<body><img src="images/photo.png"></body>'})
        self.assertEqual(status, 400)
        self.assertIn("Message:", message)
        self.assertIn("로컬 이미지", message)

    def test_page_without_slide_is_rejected_with_actionable_message(self):
        status, _, message = self.request("/api/documents", "POST", {"title": "Broken page", "html": '<body><div class="page"><h1>Text</h1></div></body>'})
        self.assertEqual(status, 400)
        self.assertIn("Each .page must contain a .slide", message)

    def test_edit_endpoint_isolated_between_documents(self):
        first, second = self.create('<body><h1>First</h1></body>'), self.create('<body><h1>Second</h1></body>')
        first_etag = self.request(f"/api/documents/{first['id']}")[1]["ETag"]
        status, _, _ = self.request(f"/__nai_edits?document={first['id']}", "POST", {"version": 1, "edits": {"nai-text-content-2027-v1": {"a": "first only"}}}, first_etag)
        self.assertEqual(status, 200)
        self.assertEqual(self.request(f"/__nai_edits?document={second['id']}")[2]["edits"]["nai-text-content-2027-v1"], {})

    def test_comments_protect_only_open_targets_and_validate_snapshots(self):
        record = self.create('<body><p>Keep me</p></body>')
        ident = record["id"]
        target = re.search(r'<p data-editor-id="([^"]+)">', record["html"])[1]
        page = re.search(r'class="page active[^"]*" data-title="[^"]*" data-editor-id="([^"]+)"', record["html"])[1]
        _, headers, _ = self.request(f"/api/documents/{ident}")
        note_id = str(uuid.uuid4())
        png = self.png_1x1()
        note = {"id":note_id,"body":"Change this paragraph","pageId":page,"pageIndex":0,"targetIds":[target],"rect":{"x":1,"y":2,"width":20,"height":10},"createdAt":"2026-12-06T00:00:00Z","resolved":False,"snapshot":"data:image/png;base64,"+base64.b64encode(png).decode(),"sourceRevision":"test"}
        status, headers, created = self.request(f"/api/documents/{ident}/comments", "POST", {"note":note}, headers["ETag"])
        self.assertEqual(status, 200)
        self.assertEqual(created["note"]["snapshot"],f"/api/documents/{ident}/comments/{note_id}/snapshot")
        self.assertNotIn(note["snapshot"],json.dumps(self.request(f"/api/documents/{ident}")[2]))
        self.assertEqual(self.request(created["note"]["snapshot"])[2],png)
        second = dict(note,id=str(uuid.uuid4()),body="Second note")
        status, headers, _ = self.request(f"/api/documents/{ident}/comments", "POST", {"note":second}, headers["ETag"])
        self.assertEqual(status,200)
        status, headers, _ = self.request(f"/api/documents/{ident}", "PUT", {"edits":{"nai-layout-styles-2027-v1":{}}}, headers["ETag"])
        self.assertEqual(status,200)
        self.assertEqual(len(self.request(f"/api/documents/{ident}")[2]["edits"]["nai-comments-2027-v1"]),2)
        removed = record["html"].replace(f'<p data-editor-id="{target}">Keep me</p>', "")
        self.assertEqual(self.request(f"/api/documents/{ident}", "PUT", {"html":removed}, headers["ETag"])[0], 400)
        public = self.request(f"/api/documents/{ident}")[2]["edits"]["nai-comments-2027-v1"]
        comments = {key:{**value,"resolved":True} for key,value in public.items()}
        status, headers, _ = self.request(f"/api/documents/{ident}", "PUT", {"edits":{"nai-comments-2027-v1":comments}}, self.request(f"/api/documents/{ident}")[1]["ETag"])
        self.assertEqual(status, 200)
        snapshot_url=created["note"]["snapshot"]
        self.assertEqual(self.request(f"/api/documents/{ident}", "PUT", {"edits":{"nai-comments-2027-v1":{note_id:{**comments[note_id],"snapshot":"/api/documents/other/comments/n1/snapshot"}}}}, headers["ETag"])[0], 400)
        self.assertEqual(self.request(f"/api/documents/{ident}", "PUT", {"html":removed}, headers["ETag"])[0], 200)
        self.assertEqual(self.request(snapshot_url)[2], png)

    def test_delete_comment_is_atomic_preserves_numbers_and_rejects_stale_saves(self):
        record = self.create('<body><p>Keep me</p></body>')
        ident = record["id"]
        target = re.search(r'<p data-editor-id="([^"]+)"', record["html"])[1]
        page = re.search(r'class="page active[^"]*" data-title="[^"]*" data-editor-id="([^"]+)"', record["html"])[1]
        png = "data:image/png;base64," + base64.b64encode(self.png_1x1()).decode()
        etag = self.request(f"/api/documents/{ident}")[1]["ETag"]
        ids = [str(uuid.uuid4()) for _ in range(3)]
        status, headers, _ = self.request(f"/api/documents/{ident}", "PUT", {"edits":{"nai-background-styles-2027-v1":{page:"#ffffff"}}}, etag)
        self.assertEqual(status, 200); etag = headers["ETag"]
        for index, note_id in enumerate(ids):
            note = {"id":note_id,"body":f"note {index}","pageId":page,"pageIndex":0,"targetIds":[target],"rect":{"x":1,"y":2,"width":20,"height":10},"createdAt":f"2026-12-06T00:00:0{index}Z","resolved":False,"snapshot":png,"sourceRevision":"test"}
            status, headers, _ = self.request(f"/api/documents/{ident}/comments", "POST", {"note":note}, etag)
            self.assertEqual(status, 200); etag = headers["ETag"]
        comments = self.request(f"/api/documents/{ident}")[2]["edits"]["nai-comments-2027-v1"]
        invalid = {**comments, ids[0]:{**comments[ids[0]],"number":True}}
        self.assertEqual(self.request(f"/api/documents/{ident}", "PUT", {"edits":{"nai-comments-2027-v1":invalid}}, etag)[0], 400)
        comments[ids[0]].pop("number"); comments[ids[2]].pop("number")
        status, headers, _ = self.request(f"/api/documents/{ident}", "PUT", {"edits":{"nai-comments-2027-v1":comments}}, etag)
        self.assertEqual(status, 200); etag = headers["ETag"]
        stale = etag
        status, headers, _ = self.request(f"/api/documents/{ident}/comments/{ids[1]}", "DELETE", etag=etag)
        self.assertEqual(status, 200)
        public = self.request(f"/api/documents/{ident}")[2]["edits"]["nai-comments-2027-v1"]
        self.assertEqual(set(public), {ids[0], ids[2]})
        self.assertEqual([public[note_id]["number"] for note_id in (ids[0], ids[2])], [1, 3])
        new_id = str(uuid.uuid4()); new_note = {**note,"id":new_id,"body":"new legacy-compatible note","createdAt":"2026-12-07T00:00:00Z"}
        status, headers, created = self.request(f"/api/documents/{ident}/comments", "POST", {"note":new_note}, headers["ETag"])
        self.assertEqual(status, 200)
        numbered = self.request(f"/api/documents/{ident}")[2]["edits"]["nai-comments-2027-v1"]
        self.assertEqual([numbered[note_id]["number"] for note_id in (ids[0], ids[2], new_id)], [1, 3, 4])
        self.assertEqual(self.request(f"/api/documents/{ident}")[2]["edits"]["nai-background-styles-2027-v1"], {page:"#ffffff"})
        self.assertEqual(self.request(f"/api/documents/{ident}", "PUT", {"edits":{"nai-comments-2027-v1":{**numbered,ids[1]:{"id":ids[1]}}}}, stale)[0], 409)
        self.assertEqual(set(self.request(f"/api/documents/{ident}")[2]["edits"]["nai-comments-2027-v1"]), {ids[0], ids[2], new_id})
        _, current_headers, current = self.request(f"/api/documents/{ident}")
        host_edits = {"nai-comments-2027-v1":current["edits"]["nai-comments-2027-v1"],"nai-text-content-2027-v1":{"unrelated":{"text":"saved after delete"}}}
        status, _, _ = self.request(f"/__nai_edits?document={ident}", "POST", {"version":1,"edits":host_edits}, current_headers["ETag"])
        self.assertEqual(status, 200)
        after_host_save = self.request(f"/api/documents/{ident}")[2]["edits"]
        self.assertNotIn(ids[1], after_host_save["nai-comments-2027-v1"])
        self.assertEqual(after_host_save["nai-text-content-2027-v1"], {"unrelated":{"text":"saved after delete"}})
        fresh = self.request(f"/api/documents/{ident}")[1]["ETag"]
        status, headers, _ = self.request(f"/api/documents/{ident}/comments/{ids[0]}", "DELETE", etag=fresh)
        self.assertEqual(status, 200)
        status, headers, _ = self.request(f"/api/documents/{ident}/comments/{ids[2]}", "DELETE", etag=headers["ETag"])
        self.assertEqual(status, 200)
        status, headers, _ = self.request(f"/api/documents/{ident}/comments/{new_id}", "DELETE", etag=headers["ETag"])
        self.assertEqual(status, 200)
        self.assertEqual(self.request(f"/api/documents/{ident}")[2]["edits"]["nai-comments-2027-v1"], {})

    @staticmethod
    def png_1x1():
        def chunk(kind,data): return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)
        header=struct.pack(">IIBBBBB",1,1,8,6,0,0,0)
        return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",header)+chunk(b"IDAT",zlib.compress(b"\x00\x00\x00\x00\x00"))+chunk(b"IEND",b"")

    def test_head_and_snapshot_guard_use_canonical_revision(self):
        record = self.create('<body><h1>Report</h1></body>')
        ident = record["id"]
        status, headers, _ = self.request(f"/api/documents/{ident}", "HEAD")
        self.assertEqual(status, 200)
        self.assertEqual(headers["X-Source-Revision"], serve_editor.document_revision(record["html"].encode()))
        etag = headers["ETag"]
        with patch("render_exports.render_comment_snapshot", return_value=b"png-data") as render:
            status, snap_headers, png = self.request(f"/api/documents/{ident}/snapshot", "POST", {"pageIndex":0,"region":{"x":2,"y":3,"width":20,"height":10}}, etag)
        self.assertEqual((status,png), (200,b"png-data"))
        self.assertEqual(snap_headers["ETag"], etag)
        self.assertEqual(render.call_args.args[0], f"http://127.0.0.1:{self.server.server_port}/documents/{ident}/view")
        self.assertEqual(render.call_args.args[1:], ())
        self.assertEqual(render.call_args.kwargs, {"page_index":0,"region":{"x":2,"y":3,"width":20,"height":10}})
        changed = False
        def change_during_render(*args, **kwargs):
            nonlocal changed
            current, current_etag = serve_editor.DOCUMENTS.get(ident)
            serve_editor.DOCUMENTS.update(ident, {"title":"Changed during capture"}, current_etag)
            changed = True
            return b"wrong-image"
        with patch("render_exports.render_comment_snapshot", side_effect=change_during_render):
            status, _, _ = self.request(f"/api/documents/{ident}/snapshot", "POST", {"pageIndex":0}, self.request(f"/api/documents/{ident}")[1]["ETag"])
        self.assertTrue(changed)
        self.assertEqual(status, 409)


if __name__ == "__main__":
    unittest.main()

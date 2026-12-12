from contextlib import redirect_stdout
from io import StringIO
import json
import base64
import re
import shlex
import struct
import zlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import uuid

import serve_editor
from workspace_store import DocumentStore

import editor_cli


def png():
    def chunk(kind,data): return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)
    return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",1,1,8,6,0,0,0))+chunk(b"IDAT",zlib.compress(b"\x00\x00\x00\x00\x00"))+chunk(b"IEND",b"")


class EditorCliTests(unittest.TestCase):
    def setUp(self):
        self.png = b"\x89PNG\r\n\x1a\nfixture"
        self.note = {"id":"n1","body":"Change this","pageId":"page-1","pageIndex":0,"targetIds":["el-1"],"snippet":"A paragraph","createdAt":"2026-12-06T00:00:00Z","resolved":False,"snapshot":"/api/documents/doc-1/comments/n1/snapshot","sourceRevision":"source"}
        self.record = {"id":"doc-1","title":"Report","html":"<body>source</body>","edits":{"nai-text-content-2027-v1":{"el-1":"Human"},editor_cli.COMMENTS:{"n1":self.note}}}

    def test_context_writes_source_and_snapshot_but_never_prints_base64(self):
        with tempfile.TemporaryDirectory() as directory:
            args = type("Args",(),{"origin":"http://127.0.0.1:8766","id":"doc-1","out":directory})()
            output = StringIO()
            with patch.object(editor_cli,"read_context",return_value=(self.record,'"rev"')), patch.object(editor_cli,"request",return_value=(200,{},self.png)), redirect_stdout(output): editor_cli.context_command(args)
            summary = output.getvalue()
            self.assertNotIn("base64", summary)
            self.assertIn("Human", str((Path(directory)/"context.json").read_text()))
            self.assertEqual((Path(directory)/"source.html").read_text(), self.record["html"])
            self.assertEqual((Path(directory)/"comment-n1.png").read_bytes(), self.png)

    def test_context_numbering_includes_resolved_notes_and_matches_exported_comments(self):
        notes = {
            "z-id": {**self.note,"id":"z-id","createdAt":"2026-01-02T00:00:00Z","resolved":False,"snapshot":"/api/documents/doc-1/comments/z-id/snapshot"},
            "a-id": {**self.note,"id":"a-id","createdAt":"2026-01-02T00:00:00Z","resolved":True},
            "first-id": {**self.note,"id":"first-id","createdAt":"2026-01-01T00:00:00Z","resolved":False,"snapshot":"/api/documents/doc-1/comments/first-id/snapshot"},
        }
        record = {**self.record,"edits":{**self.record["edits"],editor_cli.COMMENTS:notes}}
        with tempfile.TemporaryDirectory() as directory:
            args = type("Args",(),{"origin":"http://127.0.0.1:8766","id":"doc-1","out":directory})()
            output = StringIO()
            with patch.object(editor_cli,"read_context",return_value=(record,'"rev"')), patch.object(editor_cli,"request",return_value=(200,{},self.png)), redirect_stdout(output): editor_cli.context_command(args)
            summary = json.loads(output.getvalue())
            context = json.loads((Path(directory)/"context.json").read_text(encoding="utf-8"))
        self.assertEqual([(note["id"],note["number"]) for note in summary["openComments"]],[('first-id',1),('z-id',3)])
        self.assertEqual([(note["id"],note["number"]) for note in context["comments"]],[('first-id',1),('z-id',3)])
        self.assertNotIn("number", context["edits"][editor_cli.COMMENTS]["first-id"])

    def test_context_freezes_pending_requests_and_gate_reports_omissions(self):
        notes = {"n1":self.note,"n2":{**self.note,"id":"n2","body":"Second"}}
        record = {**self.record,"edits":{**self.record["edits"],editor_cli.COMMENTS:notes}}
        with tempfile.TemporaryDirectory() as directory:
            args = type("Args",(),{"origin":"http://localhost","id":"doc-1","out":directory})()
            with patch.object(editor_cli,"read_context",return_value=(record,'"r1"')), patch.object(editor_cli,"request",return_value=(200,{},self.png)), redirect_stdout(StringIO()): editor_cli.context_command(args)
            context = Path(directory)/"context.json"
            manifest = json.loads(context.read_text())
            self.assertEqual({item["id"] for item in manifest["requiredComments"]},{"n1","n2"})
            check = type("Args",(),{"origin":"http://localhost","id":"doc-1","context":str(context)})()
            latest = {**record,"edits":{**record["edits"],editor_cli.COMMENTS:{"n1":{**self.note,"resolved":True},"n2":notes["n2"]}}}
            output=StringIO()
            with patch.object(editor_cli,"read_context",return_value=(latest,'"r2"')), redirect_stdout(output):
                with self.assertRaisesRegex(editor_cli.APIError,r"n2 \(open\)"): editor_cli.check_command(check)
            self.assertIn('"n2 (open)"',output.getvalue())

    def test_gate_accepts_empty_and_all_explicitly_resolved_but_flags_new_missing_changed(self):
        with tempfile.TemporaryDirectory() as directory:
            context=Path(directory)/"context.json"
            args=type("Args",(),{"origin":"http://localhost","id":"doc-1","context":str(context)})()
            context.write_text(json.dumps({"id":"doc-1","requiredComments":[]}))
            with patch.object(editor_cli,"read_context",return_value=({**self.record,"edits":{**self.record["edits"],editor_cli.COMMENTS:{}}},'"r1"')), redirect_stdout(StringIO()): editor_cli.check_command(args)
            frozen={"n1":self.note}
            context.write_text(json.dumps({"id":"doc-1","requiredComments":[{"id":"n1","request":self.note}]}))
            output=StringIO()
            all_done={**self.record,"edits":{**self.record["edits"],editor_cli.COMMENTS:{"n1":{**self.note,"resolved":True}}}}
            with patch.object(editor_cli,"read_context",return_value=(all_done,'"r2"')), redirect_stdout(output): editor_cli.check_command(args)
            self.assertIn('"status": "complete"',output.getvalue())
            latest={**self.record,"edits":{**self.record["edits"],editor_cli.COMMENTS:{"n1":{**self.note,"resolved":True},"late":{**self.note,"id":"late"}}}}
            with patch.object(editor_cli,"read_context",return_value=(latest,'"r2"')), redirect_stdout(output):
                with self.assertRaisesRegex(editor_cli.APIError,r"late \(new open request"): editor_cli.check_command(args)
            deleted={**self.record,"edits":{**self.record["edits"],editor_cli.COMMENTS:{}}}
            with patch.object(editor_cli,"read_context",return_value=(deleted,'"r2"')), redirect_stdout(StringIO()):
                with self.assertRaisesRegex(editor_cli.APIError,r"n1 \(missing"): editor_cli.check_command(args)
            changed={**self.note,"body":"Changed"}
            with patch.object(editor_cli,"read_context",return_value=({**self.record,"edits":{**self.record["edits"],editor_cli.COMMENTS:{"n1":changed}}},'"r2"')), redirect_stdout(StringIO()):
                with self.assertRaisesRegex(editor_cli.APIError,r"n1 \(changed"): editor_cli.check_command(args)

    def test_cli_completion_gate_against_temporary_server_and_store(self):
        with tempfile.TemporaryDirectory() as directory:
            old_store = serve_editor.DOCUMENTS
            serve_editor.DOCUMENTS = DocumentStore(Path(directory))
            server = ThreadingHTTPServer(("127.0.0.1",0),serve_editor.Handler)
            thread = Thread(target=server.serve_forever,daemon=True); thread.start()
            origin=f"http://127.0.0.1:{server.server_port}"
            def cli(*argv):
                output=StringIO()
                with redirect_stdout(output): code=editor_cli.main(["--origin",origin,*argv])
                return code,output.getvalue()
            def get(ident):
                with urlopen(f"{origin}/api/documents/{ident}") as response: return json.load(response),response.headers["ETag"]
            def comment(ident,body):
                record,etag=get(ident)
                page_id=re.search(r'class="page active[^"]*" data-title="[^"]*" data-editor-id="([^"]+)',record["html"])[1]
                target_id=re.search(r'<p data-editor-id="([^"]+)',record["html"])[1]
                note={"id":str(uuid.uuid4()),"body":body,"pageId":page_id,"pageIndex":0,"targetIds":[target_id],"rect":{"x":1,"y":1,"width":10,"height":10},"createdAt":str(uuid.uuid4()),"resolved":False,"sourceRevision":"test","snapshot":"data:image/png;base64,"+base64.b64encode(png()).decode()}
                req=Request(f"{origin}/api/documents/{ident}/comments",data=json.dumps({"note":note}).encode(),headers={"Content-Type":"application/json","If-Match":etag},method="POST")
                with urlopen(req): pass
                return note["id"]
            try:
                source=Path(directory)/"input.html"; source.write_text("<html><body><p>Generic</p></body></html>")
                self.assertEqual(cli("create",str(source),"--title","Generic")[0],0)
                ident=json.loads(cli("list")[1])[0]["id"]
                first,second=comment(ident,"First"),comment(ident,"Second")
                record,etag=get(ident)
                # Confirm endpoint-created notes carry stable display numbers.
                self.assertEqual([note["number"] for note in record["edits"][editor_cli.COMMENTS].values()],[1,2])
                context_dir=Path(directory)/"task"
                self.assertEqual(cli("context",ident,"--out",str(context_dir))[0],0)
                html=Path(directory)/"result.html"; html.write_text(record["html"].replace("</body>","<p>Edited</p></body>"))
                patch_path=Path(directory)/"edits.json"; target_id=re.search(r'<p data-editor-id="([^\"]+)',record["html"])[1]
                patch_path.write_text(json.dumps({"nai-text-content-2027-v1":{target_id:"Keep this edit"}}))
                args=["apply",ident,"--revision",etag,"--html",str(html),"--edits",str(patch_path),"--resolve",first]
                self.assertEqual(cli(*args)[0],0)
                check=("check",ident,"--context",str(context_dir/"context.json"))
                code,out=cli(*check); self.assertEqual(code,1); self.assertIn(second,out)
                record,etag=get(ident)
                self.assertEqual(record["edits"][editor_cli.COMMENTS][first]["resolved"],True)
                self.assertEqual(record["edits"][editor_cli.COMMENTS][second]["resolved"],False)
                self.assertEqual(record["edits"]["nai-text-content-2027-v1"][target_id],"Keep this edit")
                self.assertEqual(cli("apply",ident,"--revision",etag,"--resolve",second)[0],0)
                self.assertEqual(cli(*check)[0],0)
                late=comment(ident,"Late"); code,out=cli(*check); self.assertEqual(code,1); self.assertIn(late,out)
                # Resolve late, then exercise deletion, reopen, and changed request detection.
                record,etag=get(ident); self.assertEqual(cli("apply",ident,"--revision",etag,"--resolve",late)[0],0)
                record,etag=get(ident); notes=record["edits"][editor_cli.COMMENTS]; notes[second]["resolved"]=False
                req=Request(f"{origin}/api/documents/{ident}",data=json.dumps({"edits":record["edits"]}).encode(),headers={"Content-Type":"application/json","If-Match":etag},method="PUT")
                with urlopen(req): pass
                code,out=cli(*check); self.assertEqual(code,1); self.assertIn(second,out)
                record,etag=get(ident); notes=record["edits"][editor_cli.COMMENTS]; notes[second]["body"]="Changed request"
                req=Request(f"{origin}/api/documents/{ident}",data=json.dumps({"edits":record["edits"]}).encode(),headers={"Content-Type":"application/json","If-Match":etag},method="PUT")
                with urlopen(req): pass
                code,out=cli(*check); self.assertEqual(code,1); self.assertIn("changed",out)
                record,etag=get(ident); edits=record["edits"]; edits[editor_cli.COMMENTS].pop(second)
                req=Request(f"{origin}/api/documents/{ident}",data=json.dumps({"edits":edits}).encode(),headers={"Content-Type":"application/json","If-Match":etag},method="PUT")
                with urlopen(req): pass
                code,out=cli(*check); self.assertEqual(code,1); self.assertIn("missing",out)

            finally:
                server.shutdown(); server.server_close(); thread.join(); serve_editor.DOCUMENTS=old_store

    def test_generation_roundtrip_preserves_maps_and_is_atomic_on_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            old_store = serve_editor.DOCUMENTS
            serve_editor.DOCUMENTS = DocumentStore(Path(directory))
            server = ThreadingHTTPServer(("127.0.0.1", 0), serve_editor.Handler)
            thread = Thread(target=server.serve_forever, daemon=True); thread.start()
            origin = f"http://127.0.0.1:{server.server_port}"

            def cli(*argv):
                output = StringIO()
                with redirect_stdout(output): code = editor_cli.main(["--origin", origin, *argv])
                return code, output.getvalue()

            def get(ident):
                with urlopen(f"{origin}/api/documents/{ident}") as response:
                    return json.load(response), response.headers["ETag"]

            try:
                source = Path(directory) / "input.html"
                source.write_text("<html><head><style>@keyframes pulse{50%{opacity:.6}}.pulse{animation:pulse 3s infinite}</style></head><body><p class=\"pulse\">Original</p></body></html>", encoding="utf-8")
                code, output = cli("create", str(source), "--title", "Generation roundtrip")
                self.assertEqual(code, 0, output)
                ident = json.loads(output)["id"]
                record, etag = get(ident)
                source_id = re.search(r"<p\b[^>]*data-editor-id=\"([^\"]+)", record["html"])[1]
                page_id = re.search(r'class="slide[^\"]*"[^>]*data-editor-id="([^\"]+)', record["html"])[1]
                edits = dict(record["edits"])
                edits["nai-text-content-2027-v1"] = {source_id: "Human value"}
                note = {"id": str(uuid.uuid4()), "body": "Keep this request", "pageId": page_id, "pageIndex": 0, "targetIds": [source_id], "rect": {"x": 1, "y": 1, "width": 10, "height": 10}, "createdAt": "2026-12-12T00:00:00Z", "resolved": False, "sourceRevision": "test", "snapshot": "data:image/png;base64," + base64.b64encode(png()).decode()}
                request = Request(f"{origin}/api/documents/{ident}", data=json.dumps({"edits": edits}).encode(), headers={"Content-Type": "application/json", "If-Match": etag}, method="PUT")
                with urlopen(request): pass
                record, etag = get(ident)
                request = Request(f"{origin}/api/documents/{ident}/comments", data=json.dumps({"note": note}).encode(), headers={"Content-Type": "application/json", "If-Match": etag}, method="POST")
                with urlopen(request): pass
                record, etag = get(ident)

                spec = {"version": 1, "canvas": {"width": 900, "height": 600}, "grid": {"columns": 8, "cellWidth": 100, "cellHeight": 60, "gap": 10}, "elements": [
                    {"name": "caption", "kind": "text", "text": "Generated heading", "grid": {"column": 0, "row": 0, "columnSpan": 3, "rowSpan": 1}},
                    {"name": "source-box", "kind": "rect", "x": 80, "y": 120, "width": 150, "height": 90, "fill": "#e5eef7"},
                    {"name": "target-circle", "kind": "circle", "x": 380, "y": 120, "width": 90, "height": 90},
                    {"name": "photo", "kind": "image", "x": 540, "y": 110, "width": 150, "height": 100, "src": "data:image/png;base64," + base64.b64encode(png()).decode(), "alt": "Sample"},
                    {"name": "divider", "kind": "line", "x1": 70, "y1": 280, "x2": 340, "y2": 280},
                    {"name": "flow", "kind": "connector", "page": 0, "from": {"shape": "source-box", "anchor": "right"}, "to": {"shape": "target-circle", "anchor": "left"}}
                ]}
                spec_path = Path(directory) / "spec.json"
                spec_path.write_text(json.dumps(spec), encoding="utf-8")
                code, output = cli("validate", ident, "--spec", str(spec_path))
                self.assertEqual(code, 0, output)
                checked = json.loads(output)
                self.assertFalse(checked["rendered"])
                self.assertEqual(checked["connectors"][0]["proposedGeometry"], {"x1": 230, "y1": 165, "x2": 380, "y2": 165})

                code, output = cli("apply", ident, "--revision", etag, "--spec", str(spec_path))
                self.assertEqual(code, 0, output)
                saved, new_etag = get(ident)
                elements = saved["edits"]["nai-elements-2027-v1"]
                self.assertEqual(saved["html"], record["html"])
                self.assertIn("@keyframes pulse", saved["html"])
                self.assertIn("animation:pulse 3s infinite", saved["html"])
                self.assertEqual(len(elements), 6)
                self.assertEqual(saved["edits"]["nai-text-content-2027-v1"][source_id], "Human value")
                self.assertEqual(saved["edits"][editor_cli.COMMENTS][note["id"]]["body"], note["body"])
                self.assertEqual(elements[editor_cli._stable_id(ident, "flow")]["node"]["children"][0]["attrs"]["x2"], 380)
                reopened, _ = DocumentStore(Path(directory)).get(ident)
                self.assertEqual(reopened["edits"]["nai-elements-2027-v1"], elements)
                code, output = cli("validate", ident, "--spec", str(spec_path))
                self.assertEqual(code, 0, output)
                code, output = cli("apply", ident, "--revision", new_etag, "--spec", str(spec_path))
                self.assertEqual(code, 0, output)
                repeated, new_etag = get(ident)
                self.assertEqual(repeated["edits"], saved["edits"])
                saved = repeated
                raw_before = serve_editor.DOCUMENTS._path(ident).read_bytes()
                stale_request = Request(f"{origin}/api/documents/{ident}", data=json.dumps({"edits": saved["edits"]}).encode(), headers={"Content-Type": "application/json", "If-Match": etag}, method="PUT")
                with self.assertRaises(HTTPError) as conflict:
                    urlopen(stale_request)
                self.assertEqual(conflict.exception.code, 409)
                self.assertEqual(serve_editor.DOCUMENTS._path(ident).read_bytes(), raw_before)

                old_spec_path = Path(directory) / "prior-spec.json"
                old_spec_path.write_text(json.dumps(spec), encoding="utf-8")
                changed_spec = json.loads(json.dumps(spec))
                changed_spec["elements"][1]["x"] = 100
                changed_spec_path = Path(directory) / "changed-spec.json"
                changed_spec_path.write_text(json.dumps(changed_spec), encoding="utf-8")
                code, output = cli("validate", ident, "--spec", str(changed_spec_path), "--previous-spec", str(old_spec_path))
                self.assertEqual(code, 0, output)
                self.assertEqual(json.loads(output)["connectors"][0]["proposedGeometry"]["x1"], 250)
                flow_id = editor_cli._stable_id(ident, "flow")
                flow_child = elements[flow_id]["node"]["children"][0]["id"]
                user_offsets = {editor_cli._stable_id(ident, "source-box"): {"x": 1}, editor_cli._stable_id(ident, "target-circle"): {"x": 1}}
                line_offsets = {f"{flow_child}|svg": {"dx1": 1, "dx2": 1}}
                request = Request(f"{origin}/api/documents/{ident}", data=json.dumps({"edits": {"nai-layout-styles-2027-v1": user_offsets, "nai-line-styles-2027-v1": line_offsets}}).encode(), headers={"Content-Type": "application/json", "If-Match": new_etag}, method="PUT")
                with urlopen(request): pass
                _, new_etag = get(ident)
                code, output = cli("apply", ident, "--revision", new_etag, "--spec", str(changed_spec_path), "--previous-spec", str(old_spec_path))
                self.assertEqual(code, 0, output)
                updated, new_etag = get(ident)
                elements = updated["edits"]["nai-elements-2027-v1"]
                self.assertEqual(updated["edits"]["nai-layout-styles-2027-v1"], user_offsets)
                self.assertEqual(updated["edits"]["nai-line-styles-2027-v1"], line_offsets)
                self.assertEqual(elements[editor_cli._stable_id(ident, "flow")]["node"]["children"][0]["attrs"]["x1"], 250)
                current_note = updated["edits"][editor_cli.COMMENTS][note["id"]]
                context_path = Path(directory) / "context.json"
                context_path.write_text(json.dumps({"id": ident, "requiredComments": [{"id": note["id"], "request": current_note}]}), encoding="utf-8")
                code, output = cli("check", ident, "--context", str(context_path), "--spec", str(changed_spec_path))
                self.assertEqual(code, 1)
                checked = json.loads(output)
                self.assertEqual(checked["geometry"]["status"], "valid")
                self.assertEqual(checked["status"], "incomplete")
                self.assertTrue(any("(open)" in item for item in checked["openOrStale"]))

                edited_record = json.loads(json.dumps(elements))
                edited_record[editor_cli._stable_id(ident, "caption")]["node"]["children"][0] = "User changed this"
                update = Request(f"{origin}/api/documents/{ident}", data=json.dumps({"edits": {"nai-elements-2027-v1": edited_record}}).encode(), headers={"Content-Type": "application/json", "If-Match": new_etag}, method="PUT")
                with urlopen(update): pass
                current, new_etag = get(ident)
                elements = edited_record
                raw_before = serve_editor.DOCUMENTS._path(ident).read_bytes()
                code, output = cli("apply", ident, "--revision", new_etag, "--spec", str(changed_spec_path), "--previous-spec", str(old_spec_path))
                self.assertEqual(code, 1)
                self.assertEqual(serve_editor.DOCUMENTS._path(ident).read_bytes(), raw_before)

                code, output = cli("apply", ident, "--revision", etag, "--spec", str(spec_path))
                self.assertEqual(code, 1)
                after_conflict, _ = get(ident)
                self.assertEqual(after_conflict["edits"]["nai-elements-2027-v1"], elements)

                bad_spec = dict(spec); bad_spec["elements"] = [dict(spec["elements"][-1], **{"from": {"shape": "missing", "anchor": "right"}})]
                bad_path = Path(directory) / "bad.json"; bad_path.write_text(json.dumps(bad_spec), encoding="utf-8")
                raw_before = serve_editor.DOCUMENTS._path(ident).read_bytes()
                code, output = cli("apply", ident, "--revision", new_etag, "--spec", str(bad_path))
                self.assertEqual(code, 1)
                self.assertEqual(serve_editor.DOCUMENTS._path(ident).read_bytes(), raw_before)

                invalid_edits = Path(directory) / "invalid-edits.json"
                invalid_edits.write_text(json.dumps({"nai-elements-2027-v1": {"not-a-uuid": {}}}), encoding="utf-8")
                code, output = cli("apply", ident, "--revision", new_etag, "--edits", str(invalid_edits))
                self.assertEqual(code, 1)
                self.assertEqual(serve_editor.DOCUMENTS._path(ident).read_bytes(), raw_before)
            finally:
                server.shutdown(); server.server_close(); thread.join(); serve_editor.DOCUMENTS = old_store

    def test_completion_geometry_check_uses_saved_moves_sizes_and_line_deltas(self):
        with tempfile.TemporaryDirectory() as directory:
            old_store = serve_editor.DOCUMENTS
            serve_editor.DOCUMENTS = DocumentStore(Path(directory))
            server = ThreadingHTTPServer(("127.0.0.1", 0), serve_editor.Handler)
            thread = Thread(target=server.serve_forever, daemon=True); thread.start()
            origin = f"http://127.0.0.1:{server.server_port}"

            def cli(*argv):
                output = StringIO()
                with redirect_stdout(output): code = editor_cli.main(["--origin", origin, *argv])
                return code, output.getvalue()

            def get(ident):
                with urlopen(f"{origin}/api/documents/{ident}") as response:
                    return json.load(response), response.headers["ETag"]

            def put(ident, edits, etag):
                req = Request(f"{origin}/api/documents/{ident}", data=json.dumps({"edits": edits}).encode(), headers={"Content-Type": "application/json", "If-Match": etag}, method="PUT")
                with urlopen(req): pass
                return get(ident)

            try:
                source = Path(directory) / "input.html"
                source.write_text("<body><p>Geometry</p></body>", encoding="utf-8")
                code, output = cli("create", str(source), "--title", "Saved connector geometry")
                self.assertEqual(code, 0, output)
                ident = json.loads(output)["id"]
                spec = {"version": 1, "canvas": {"width": 700, "height": 400}, "elements": [
                    {"name": "left", "kind": "rect", "x": 80, "y": 100, "width": 100, "height": 60},
                    {"name": "right", "kind": "circle", "x": 300, "y": 100, "width": 80, "height": 80},
                    {"name": "wire", "kind": "connector", "from": {"shape": "left", "anchor": "right"}, "to": {"shape": "right", "anchor": "left"}}
                ]}
                spec_path = Path(directory) / "spec.json"; spec_path.write_text(json.dumps(spec), encoding="utf-8")
                context_path = Path(directory) / "context.json"; context_path.write_text(json.dumps({"id": ident, "requiredComments": []}), encoding="utf-8")
                _, etag = get(ident)
                code, output = cli("apply", ident, "--revision", etag, "--spec", str(spec_path))
                self.assertEqual(code, 0, output)
                record, etag = get(ident)
                elements = record["edits"]["nai-elements-2027-v1"]
                left_id = editor_cli._stable_id(ident, "left")
                right_id = editor_cli._stable_id(ident, "right")
                wire_id = editor_cli._stable_id(ident, "wire")
                wire_child_id = elements[wire_id]["node"]["children"][0]["id"]
                layout = {left_id: {"x": 1, "vectorWidth": 120}, right_id: {"x": 1}}
                line_styles = {f"{wire_child_id}|svg": {"dx1": 21, "dx2": 1}}
                record, etag = put(ident, {"nai-layout-styles-2027-v1": layout, "nai-line-styles-2027-v1": line_styles}, etag)
                code, output = cli("check", ident, "--context", str(context_path), "--spec", str(spec_path))
                self.assertEqual(code, 0, output)
                good = json.loads(output)
                self.assertEqual(good["geometry"]["mode"], "saved-geometry")
                self.assertFalse(good["geometry"]["rendered"])
                connector = good["geometry"]["connectors"][0]
                self.assertEqual(connector["status"], "ok")
                self.assertEqual(connector["proposedGeometry"]["x1"], 180)
                self.assertEqual(connector["effectiveAnchors"]["x1"], 201)
                self.assertEqual(connector["savedEffectiveGeometry"]["x1"], 201)

                layout[right_id]["x"] = 3
                record, etag = put(ident, {"nai-layout-styles-2027-v1": layout}, etag)
                code, output = cli("check", ident, "--context", str(context_path), "--spec", str(spec_path))
                self.assertEqual(code, 1)
                stale = json.loads(output)
                self.assertEqual(stale["geometry"]["connectors"][0]["status"], "failed")
                self.assertIn("endpoints do not meet moved shape anchors", stale["openOrStale"][0])

                layout[right_id]["transform"] = "rotate(10deg)"
                record, etag = put(ident, {"nai-layout-styles-2027-v1": layout}, etag)
                code, output = cli("check", ident, "--context", str(context_path), "--spec", str(spec_path))
                self.assertEqual(code, 1)
                unsupported = json.loads(output)
                self.assertIn("Unsupported saved layout transform", unsupported["geometry"]["connectors"][0]["error"])
            finally:
                server.shutdown(); server.server_close(); thread.join(); serve_editor.DOCUMENTS = old_store

    def test_completion_spec_gate_checks_every_expected_root_and_bounds(self):
        with tempfile.TemporaryDirectory() as directory:
            old_store = serve_editor.DOCUMENTS
            serve_editor.DOCUMENTS = DocumentStore(Path(directory))
            server = ThreadingHTTPServer(("127.0.0.1", 0), serve_editor.Handler)
            thread = Thread(target=server.serve_forever, daemon=True); thread.start()
            origin = f"http://127.0.0.1:{server.server_port}"

            def cli(*argv):
                output = StringIO()
                with redirect_stdout(output): code = editor_cli.main(["--origin", origin, *argv])
                return code, output.getvalue()

            def get(ident):
                with urlopen(f"{origin}/api/documents/{ident}") as response:
                    return json.load(response), response.headers["ETag"]

            def put(ident, edits, etag):
                req = Request(f"{origin}/api/documents/{ident}", data=json.dumps({"edits": edits}).encode(), headers={"Content-Type": "application/json", "If-Match": etag}, method="PUT")
                with urlopen(req): pass
                return get(ident)

            def checked(ident, spec_path, context_path):
                code, output = cli("check", ident, "--context", str(context_path), "--spec", str(spec_path))
                return code, json.loads(output)

            try:
                source = Path(directory) / "two-pages.html"
                source.write_text('<body><div class="page active" data-title="One"><section class="slide"><p>One</p></section></div><div class="page" data-title="Two"><section class="slide"><p>Two</p></section></div></body>', encoding="utf-8")
                code, output = cli("create", str(source), "--title", "All expected elements")
                self.assertEqual(code, 0, output)
                ident = json.loads(output)["id"]
                record, etag = get(ident)
                pages = editor_cli._document_pages(record["html"])
                spec = {"version": 1, "canvas": {"width": 700, "height": 400}, "elements": [
                    {"name": "title", "kind": "text", "page": 0, "text": "Named title", "x": 10, "y": 20, "width": 300, "height": 50},
                    {"name": "photo", "kind": "image", "page": 1, "x": 20, "y": 40, "width": 100, "height": 80, "src": "data:image/png;base64," + base64.b64encode(png()).decode(), "alt": "Fixture"},
                    {"name": "box", "kind": "rect", "page": 0, "x": 420, "y": 80, "width": 100, "height": 80}
                ]}
                spec_path = Path(directory) / "all-elements.json"; spec_path.write_text(json.dumps(spec), encoding="utf-8")
                context_path = Path(directory) / "context.json"; context_path.write_text(json.dumps({"id": ident, "requiredComments": []}), encoding="utf-8")
                code, output = cli("apply", ident, "--revision", etag, "--spec", str(spec_path))
                self.assertEqual(code, 0, output)
                record, etag = get(ident)
                elements = record["edits"]["nai-elements-2027-v1"]
                title_id, photo_id, box_id = (editor_cli._stable_id(ident, name) for name in ("title", "photo", "box"))
                code, result = checked(ident, spec_path, context_path)
                self.assertEqual(code, 0)
                self.assertEqual([item["name"] for item in result["geometry"]["elements"]], ["title", "photo", "box"])

                unapplied_spec = json.loads(json.dumps(spec)); unapplied_spec["elements"][0]["name"] = "never-applied"
                unapplied_path = Path(directory) / "unapplied-name.json"; unapplied_path.write_text(json.dumps(unapplied_spec), encoding="utf-8")
                code, result = checked(ident, unapplied_path, context_path)
                self.assertEqual(code, 1)
                self.assertIn("never-applied", next(item for item in result["geometry"]["elements"] if item["name"] == "never-applied")["error"])

                missing = dict(elements); missing.pop(title_id)
                manual_id = str(uuid.uuid4())
                missing[manual_id] = {"slideId": pages[0], "node": {"id": manual_id, "tag": "div", "style": {"position": "absolute", "left": "5px", "top": "5px", "width": "80px", "height": "20px"}, "attrs": {}, "children": ["Unrelated manual element"]}}
                record, etag = put(ident, {"nai-elements-2027-v1": missing}, etag)
                code, result = checked(ident, spec_path, context_path)
                self.assertEqual(code, 1)
                title_result = next(item for item in result["geometry"]["elements"] if item["name"] == "title")
                self.assertIn("is missing", title_result["error"])
                self.assertFalse(any(manual_id in failure for failure in result["openOrStale"]))

                record, etag = put(ident, {"nai-elements-2027-v1": elements}, etag)
                wrong_kind = json.loads(json.dumps(elements)); wrong_kind[title_id]["node"]["tag"] = "p"
                record, etag = put(ident, {"nai-elements-2027-v1": wrong_kind}, etag)
                code, result = checked(ident, spec_path, context_path)
                self.assertEqual(code, 1)
                self.assertIn("expected div", next(item for item in result["geometry"]["elements"] if item["name"] == "title")["error"])

                record, etag = put(ident, {"nai-elements-2027-v1": elements}, etag)
                wrong_primitive = json.loads(json.dumps(elements)); wrong_primitive[box_id]["node"]["children"][0]["tag"] = "circle"
                record, etag = put(ident, {"nai-elements-2027-v1": wrong_primitive}, etag)
                code, result = checked(ident, spec_path, context_path)
                self.assertEqual(code, 1)
                self.assertIn("wrong SVG shape", next(item for item in result["geometry"]["elements"] if item["name"] == "box")["error"])

                record, etag = put(ident, {"nai-elements-2027-v1": elements}, etag)
                wrong_page = json.loads(json.dumps(elements)); wrong_page[photo_id]["slideId"] = pages[0]
                record, etag = put(ident, {"nai-elements-2027-v1": wrong_page}, etag)
                code, result = checked(ident, spec_path, context_path)
                self.assertEqual(code, 1)
                self.assertIn("expected", next(item for item in result["geometry"]["elements"] if item["name"] == "photo")["error"])

                record, etag = put(ident, {"nai-elements-2027-v1": elements}, etag)
                record, etag = put(ident, {"nai-layout-styles-2027-v1": {photo_id: {"x": 650}}}, etag)
                code, result = checked(ident, spec_path, context_path)
                self.assertEqual(code, 1)
                self.assertIn("overflow", next(item for item in result["geometry"]["elements"] if item["name"] == "photo")["error"])

                record, etag = put(ident, {"nai-layout-styles-2027-v1": {photo_id: {"deleted": True}}}, etag)
                code, result = checked(ident, spec_path, context_path)
                self.assertEqual(code, 1)
                self.assertIn("hidden or deleted", next(item for item in result["geometry"]["elements"] if item["name"] == "photo")["error"])

                record, etag = put(ident, {"nai-elements-2027-v1": {**elements, photo_id: {**elements[photo_id], "deleted": True}}, "nai-layout-styles-2027-v1": {}}, etag)
                code, result = checked(ident, spec_path, context_path)
                self.assertEqual(code, 1)
                self.assertIn("marked deleted", next(item for item in result["geometry"]["elements"] if item["name"] == "photo")["error"])

                record, etag = put(ident, {"nai-elements-2027-v1": elements, "nai-layout-styles-2027-v1": {box_id: {"shapeDeleted": True}}}, etag)
                code, result = checked(ident, spec_path, context_path)
                self.assertEqual(code, 1)
                self.assertIn("deleted", next(item for item in result["geometry"]["elements"] if item["name"] == "box")["error"])
            finally:
                server.shutdown(); server.server_close(); thread.join(); serve_editor.DOCUMENTS = old_store

    def test_check_rejects_malformed_and_duplicate_context_entries(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/"context.json"; args=type("Args",(),{"origin":"http://localhost","id":"doc-1","context":str(path)})()
            for manifest, message in [({"id":"doc-1","requiredComments":{}},"must be a list"),({"id":"doc-1","requiredComments":[{"id":"x","request":{}},{"id":"x","request":{}}]},"duplicate comment id"),({"id":"doc-1","requiredComments":[{"id":1,"request":{}}]},"nonempty string id")]:
                path.write_text(json.dumps(manifest))
                with self.assertRaisesRegex(editor_cli.APIError,message): editor_cli.check_command(args)

    def test_apply_reports_acknowledged_result_without_post_write_get(self):
        args=type("Args",(),{"origin":"http://localhost","id":"doc-1","revision":"rev","edits":None,"resolve":["n1"],"html":None})()
        updated={**self.record,"edits":{**self.record["edits"],editor_cli.COMMENTS:{"n1":{**self.note,"resolved":True}}}}
        output=StringIO()
        with patch.object(editor_cli,"read_context",return_value=(self.record,"rev")) as read, patch.object(editor_cli,"request",return_value=(200,{"ETag":"next"},updated)), redirect_stdout(output):
            editor_cli.apply_command(args)
        read.assert_called_once()
        result=json.loads(output.getvalue())
        self.assertEqual(result["status"],"applied")
        self.assertEqual(result["revision"],"next")
        self.assertEqual(result["completion"]["remainingOpenIds"],[])
        self.assertFalse(result["completion"]["final"])

    def test_context_completion_command_quotes_path_with_spaces(self):
        with tempfile.TemporaryDirectory(prefix="item28 path ") as parent:
            out_dir=Path(parent)/"task files"
            args=type("Args",(),{"origin":"http://localhost","id":"doc-1","out":str(out_dir)})()
            output=StringIO()
            with patch.object(editor_cli,"read_context",return_value=({**self.record,"edits":{editor_cli.COMMENTS:{}}},"rev")), redirect_stdout(output): editor_cli.context_command(args)
            result=json.loads(output.getvalue())
            command=result["completion"]["instruction"].split("then run: ",1)[-1]
            argv=shlex.split(command)
            self.assertEqual(argv[-1],str((out_dir/"context.json").resolve()))
            self.assertEqual(argv[-3:], ["check","doc-1","--context",str((out_dir/"context.json").resolve())][-3:])
            self.assertIn("--context",argv)

    def test_apply_rejects_stale_revision_before_put(self):
        args = type("Args",(),{"origin":"http://127.0.0.1:8766","id":"doc-1","revision":"old","edits":None,"resolve":[],"html":None})()
        with patch.object(editor_cli,"read_context",return_value=(self.record,'"new"')), patch.object(editor_cli,"request") as request:
            with self.assertRaisesRegex(editor_cli.APIError,"Stale revision"):
                editor_cli.apply_command(args)
            request.assert_not_called()

    def test_generation_rejects_invalid_or_unsupported_specs(self):
        page_id = str(uuid.uuid4())
        html = f'<div class="page"><section class="slide" data-editor-id="{page_id}"></section></div>'
        base = {"version": 1, "canvas": {"width": 500, "height": 400}, "elements": [{"name": "box", "kind": "rect", "x": 10, "y": 10, "width": 80, "height": 50}]}
        cases = [
            (dict(base, elements=base["elements"] + [dict(base["elements"][0])]), "Duplicate element name"),
            (dict(base, elements=[{**base["elements"][0], "x": "nan"}]), "Invalid x"),
            (dict(base, elements=[{**base["elements"][0], "x": 450}]), "overflows"),
            (dict(base, elements=[{"name": "photo", "kind": "image", "x": 1, "y": 1, "width": 20, "height": 20, "src": "https://"}]), "Invalid image URL"),
            (dict(base, elements=[{"name": "vector", "kind": "path", "x": 1, "y": 1, "width": 20, "height": 20}]), "Unsupported editable element kind"),
            (dict(base, elements=[{"name": "wire", "kind": "line", "x1": 2, "y1": 2, "x2": 2, "y2": 2}]), "endpoints must differ"),
            (dict(base, grid={"columns": 3, "cellWidth": 100, "cellHeight": 40}, elements=[{"name": "grid-box", "kind": "rect", "grid": {"column": 2, "row": 0, "columnSpan": 2}}]), "grid placement"),
            (dict(base, elements=[{"name": "wire", "kind": "connector", "from": {"shape": "later", "anchor": "left"}, "to": {"shape": "box", "anchor": "right"}}]), "references missing"),
        ]
        for spec, message in cases:
            with self.subTest(message=message), self.assertRaisesRegex(editor_cli.APIError, message):
                editor_cli.generate_elements(str(uuid.uuid4()), html, spec)

    def test_previous_spec_cannot_authorize_a_foreign_nested_id_collision(self):
        document_id, page_id = str(uuid.uuid4()), str(uuid.uuid4())
        html = f'<div class="page"><section class="slide" data-editor-id="{page_id}"></section></div>'
        spec = {"version": 1, "elements": [{"name": "box", "kind": "rect", "x": 10, "y": 10, "width": 80, "height": 50}]}
        foreign_id = editor_cli._stable_id(document_id, "box", "shape")
        foreign = {foreign_id: {"slideId": page_id, "node": {"id": foreign_id, "tag": "div", "style": {"position": "absolute", "left": "1px", "top": "1px", "width": "20px", "height": "20px"}, "attrs": {}, "children": ["User node"]}}}
        with self.assertRaisesRegex(editor_cli.APIError, "unrelated saved content"):
            editor_cli.prepare_spec_elements(document_id, html, spec, foreign, spec)

    def test_geometry_check_flags_unreadable_or_applicable_css_transforms(self):
        self.assertIn("may apply", editor_cli._unsupported_geometry_css('<style>.slide svg[data-nai-shape]{transform:rotate(10deg)}</style>'))
        self.assertIn("may hide", editor_cli._unsupported_geometry_css('<style>.slide img{display:none!important}</style>'))
        self.assertIn("External CSS", editor_cli._unsupported_geometry_css('<link rel="stylesheet" href="https://example.invalid/slide.css">'))
        self.assertIsNone(editor_cli._unsupported_geometry_css('<style>.pulse{animation:pulse 3s infinite}@keyframes pulse{50%{opacity:.6}}</style>'))

    def test_merge_patch_null_removes_only_named_override(self):
        value = {"nai-layout-styles-2027-v1":{"el-1":{"x":10,"y":20},"el-2":{"x":30}}}
        result = editor_cli.merge_patch(value,{"nai-layout-styles-2027-v1":{"el-1":{"x":None}}})
        self.assertEqual(result,{"nai-layout-styles-2027-v1":{"el-1":{"y":20},"el-2":{"x":30}}})


if __name__ == "__main__":
    unittest.main()

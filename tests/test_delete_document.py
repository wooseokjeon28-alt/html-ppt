import json
from http.server import ThreadingHTTPServer
from pathlib import Path
import tempfile
from threading import Thread
import unittest
import uuid
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import serve_editor
from workspace_store import COMMENT_KEY, DocumentStore, revision


class DocumentDeleteApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)
        self.old_root, self.old_store = serve_editor.ROOT, serve_editor.DOCUMENTS
        serve_editor.ROOT = self.root
        serve_editor.DOCUMENTS = DocumentStore(self.root)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), serve_editor.Handler)
        self.thread = Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        serve_editor.ROOT, serve_editor.DOCUMENTS = self.old_root, self.old_store
        self.temp_dir.cleanup()

    def request(self, path, method="GET", etag=None):
        headers = {"If-Match": etag} if etag is not None else {}
        request = Request(self.base + path, headers=headers, method=method)
        try:
            with urlopen(request) as response:
                return response.status, response.headers, response.read()
        except HTTPError as error:
            try: return error.code, error.headers, error.read()
            finally: error.close()

    def create_document(self):
        return serve_editor.DOCUMENTS.create("Delete test", "<!doctype html><html><body><h1>Keep this</h1></body></html>")

    def test_delete_moves_original_record_and_embedded_snapshot_to_hidden_trash(self):
        record = self.create_document()
        comment_id = str(uuid.uuid4())
        record, _ = serve_editor.DOCUMENTS.get(record["id"])
        record["edits"][COMMENT_KEY][comment_id] = {
            "id": comment_id,
            "resolved": True,
            "snapshot": "data:image/png;base64,c25hcHNob3Q=",
        }
        serve_editor.DOCUMENTS._write(record)
        source = serve_editor.DOCUMENTS._path(record["id"])
        original_bytes = source.read_bytes()
        etag = revision(original_bytes)

        status, headers, body = self.request(f"/api/documents/{record['id']}", "DELETE", etag)

        self.assertEqual(status, 204)
        self.assertEqual(body, b"")
        self.assertEqual(headers.get("Cache-Control"), "no-store")
        self.assertFalse(source.exists())
        self.assertEqual(serve_editor.DOCUMENTS.list(), [])
        trash = self.root / ".workspace" / "trash"
        archived = list(trash.glob(f"{record['id']}-*.json"))
        self.assertEqual(len(archived), 1)
        self.assertEqual(archived[0].read_bytes(), original_bytes)
        saved = json.loads(archived[0].read_bytes())
        self.assertEqual(saved["id"], record["id"])
        self.assertEqual(saved["title"], "Delete test")
        self.assertEqual(saved["edits"][COMMENT_KEY][comment_id]["snapshot"], "data:image/png;base64,c25hcHNob3Q=")
        self.assertEqual(self.request(f"/api/documents/{record['id']}")[0], 404)

    def test_delete_requires_revision_and_maps_invalid_missing_and_stale_records(self):
        record = self.create_document()
        path = serve_editor.DOCUMENTS._path(record["id"])
        _, etag = serve_editor.DOCUMENTS.get(record["id"])

        self.assertEqual(self.request(f"/api/documents/{record['id']}", "DELETE")[0], 428)
        self.assertEqual(self.request("/api/documents/not-a-uuid", "DELETE", etag)[0], 400)
        missing_id = str(uuid.uuid4())
        self.assertEqual(self.request(f"/api/documents/{missing_id}", "DELETE", etag)[0], 404)
        self.assertEqual(self.request(f"/api/documents/{record['id']}", "DELETE", '"stale"')[0], 409)
        self.assertTrue(path.exists())
        self.assertEqual(len(serve_editor.DOCUMENTS.list()), 1)
        self.assertFalse((self.root / ".workspace" / "trash").exists())

    def test_filesystem_failure_preserves_listed_original_and_cleans_reservation(self):
        record = self.create_document()
        source = serve_editor.DOCUMENTS._path(record["id"])
        before = source.read_bytes()
        _, etag = serve_editor.DOCUMENTS.get(record["id"])

        with patch("workspace_store.os.replace", side_effect=OSError("simulated move failure")):
            status, _, _ = self.request(f"/api/documents/{record['id']}", "DELETE", etag)

        self.assertEqual(status, 500)
        self.assertTrue(source.exists())
        self.assertEqual(source.read_bytes(), before)
        self.assertEqual(len(serve_editor.DOCUMENTS.list()), 1)
        self.assertEqual(list((self.root / ".workspace" / "trash").glob("*.json")), [])


if __name__ == "__main__":
    unittest.main()

import tempfile
import threading
import time
import unittest
from pathlib import Path

from preview_cache import PreviewCache
from workspace_store import DocumentStore


JPEG = b"\xff\xd8\xfffake-jpeg"


class PreviewCacheTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.store = DocumentStore(Path(self.temp.name))
        self.record = self.store.create("Preview", "<!doctype html><html><body><h1>First</h1></body></html>")

    def tearDown(self):
        self.temp.cleanup()

    def wait_for(self, predicate):
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline:
            if predicate():
                return True
            time.sleep(.01)
        return predicate()

    def test_latest_saved_revision_wins_and_old_render_is_not_published(self):
        started, release = threading.Event(), threading.Event()
        calls = []

        def render(url, output_format, page_index=0):
            calls.append(url)
            if len(calls) == 1:
                started.set()
                release.wait(2)
            return JPEG

        cache = PreviewCache(self.temp.name, self.store, renderer=render)
        self.store.on_write = cache.enqueue
        cache.start(8766)
        _, old_etag = self.store.get(self.record["id"])
        cache.enqueue(self.record["id"], old_etag)
        self.assertTrue(started.wait(2))
        updated = self.store.update(self.record["id"], {"title": "Latest"}, old_etag)
        new_etag = updated[1]
        release.set()
        self.assertTrue(self.wait_for(lambda: cache.get(self.record["id"], new_etag)[0] == "ready"))
        self.assertEqual(len(calls), 2)
        self.assertEqual(cache.get(self.record["id"], old_etag)[0], "pending")
        files = list((Path(self.temp.name) / ".workspace" / "previews").glob("*.jpg"))
        self.assertEqual(len(files), 1)

    def test_deleted_document_during_render_cannot_publish_and_cleans_cache(self):
        started, release = threading.Event(), threading.Event()

        def render(url, output_format, page_index=0):
            started.set()
            release.wait(2)
            return JPEG

        cache = PreviewCache(self.temp.name, self.store, renderer=render)
        self.store.on_write = cache.enqueue
        self.store.on_delete = cache.delete
        cache.start(8766)
        _, etag = self.store.get(self.record["id"])
        cache.enqueue(self.record["id"], etag)
        self.assertTrue(started.wait(2))
        self.store.delete_document(self.record["id"], etag)
        release.set()
        self.assertTrue(self.wait_for(lambda: not cache._active))
        self.assertEqual(list((Path(self.temp.name) / ".workspace" / "previews").glob("*.jpg")), [])

    def test_render_failure_has_bounded_retries(self):
        calls = []

        def render(*args, **kwargs):
            calls.append(1)
            raise RuntimeError("render failed")

        cache = PreviewCache(self.temp.name, self.store, renderer=render, max_failures=2)
        cache.start(8766)
        _, etag = self.store.get(self.record["id"])
        self.assertEqual(cache.get(self.record["id"], etag)[0], "pending")
        self.assertTrue(self.wait_for(lambda: cache._failures.get(self.record["id"], (None, 0))[1] == 1))
        self.assertEqual(cache.get(self.record["id"], etag)[0], "pending")
        self.assertTrue(self.wait_for(lambda: cache._failures.get(self.record["id"], (None, 0))[1] == 2))
        self.assertEqual(cache.get(self.record["id"], etag)[0], "failed")
        self.assertEqual(len(calls), 2)

    def test_existing_revision_is_not_rendered_again(self):
        calls = []
        cache = PreviewCache(self.temp.name, self.store, renderer=lambda *a, **k: calls.append(1) or JPEG)
        cache.start(8766)
        _, etag = self.store.get(self.record["id"])
        cache.enqueue(self.record["id"], etag)
        self.assertTrue(self.wait_for(lambda: cache.get(self.record["id"], etag)[0] == "ready"))
        cache.enqueue(self.record["id"], etag)
        time.sleep(.05)
        self.assertEqual(len(calls), 1)

    def test_callback_errors_do_not_turn_committed_writes_into_failures(self):
        self.store.on_write = lambda *_: (_ for _ in ()).throw(RuntimeError("callback"))
        record = self.store.create("Callback", "<!doctype html><html><body><h1>Saved</h1></body></html>")
        self.assertTrue(self.store._path(record["id"]).exists())
        self.store.on_delete = lambda *_: (_ for _ in ()).throw(RuntimeError("callback"))
        _, etag = self.store.get(record["id"])
        self.assertIsNotNone(self.store.delete_document(record["id"], etag))


if __name__ == "__main__":
    unittest.main()

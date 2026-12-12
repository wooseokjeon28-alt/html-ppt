"""Asynchronous first-page JPEG cache for saved documents."""

from collections import OrderedDict
from hashlib import sha256
import os
from pathlib import Path
import tempfile
from threading import Condition, Thread
import uuid


class PreviewCache:
    def __init__(self, root, store, renderer=None, max_pending=64, max_failures=3):
        self.root = Path(root)
        self.store = store
        self.renderer = renderer
        self.max_pending = max_pending
        self.max_failures = max_failures
        self.directory = self.root / ".workspace" / "previews"
        self._condition = Condition()
        self._pending = OrderedDict()
        self._backfill = []
        self._active = set()
        self._failures = {}
        self._thread = None

    def start(self, port):
        with self._condition:
            if self._thread is not None:
                return
            self.port = port
            self._thread = Thread(target=self._run, name="document-preview-cache", daemon=True)
            self._thread.start()

    def enqueue(self, ident, etag):
        try:
            ident = str(uuid.UUID(ident))
        except (ValueError, TypeError, AttributeError):
            return
        key = (ident, etag)
        with self._condition:
            if self._thread is None:
                return
            failures = self._failures.get(ident)
            if failures and failures[0] == etag and failures[1] >= self.max_failures:
                return
            if key in self._active:
                return
            self._pending.pop(key, None)
            self._pending[key] = None
            while len(self._pending) > self.max_pending:
                self._pending.popitem(last=False)
            self._condition.notify()

    def get(self, ident, etag):
        if not self._directory_safe():
            self.enqueue(ident, etag)
            return "pending", None
        path = self._preview_path(ident, etag)
        try:
            if path.is_symlink():
                return "missing", None
            image = path.read_bytes()
            if image.startswith(b"\xff\xd8\xff"):
                return "ready", image
            self.enqueue(ident, etag)
            return "pending", None
        except FileNotFoundError:
            self.enqueue(ident, etag)
            with self._condition:
                failure = self._failures.get(str(uuid.UUID(ident)))
                if failure and failure[0] == etag and failure[1] >= self.max_failures:
                    return "failed", None
            return "pending", None
        except OSError:
            return "missing", None

    def delete(self, ident):
        ident = str(uuid.UUID(ident))
        with self._condition:
            for key in [key for key in self._pending if key[0] == ident]:
                self._pending.pop(key, None)
            self._failures.pop(ident, None)
        self._remove_files(ident)

    def backfill(self):
        with self._condition:
            self._backfill = [(item["id"], None) for item in self.store.list()]
            self._condition.notify()

    def _preview_path(self, ident, etag):
        ident = str(uuid.UUID(ident))
        suffix = sha256(etag.encode("ascii", "replace")).hexdigest()
        return self.directory / f"{ident}.{suffix}.jpg"

    def _ensure_directory(self):
        workspace = self.root / ".workspace"
        if workspace.is_symlink() or self.directory.is_symlink():
            raise OSError("Preview directory must not be a symlink")
        self.directory.mkdir(parents=True, exist_ok=True)
        if not self.directory.is_dir():
            raise OSError("Preview path is not a directory")

    def _directory_safe(self):
        workspace = self.root / ".workspace"
        return not workspace.is_symlink() and not self.directory.is_symlink()

    def _remove_files(self, ident):
        try:
            self._ensure_directory()
            for path in self.directory.glob(f"{ident}.*.jpg"):
                if not path.is_symlink() and path.is_file():
                    path.unlink()
        except OSError:
            pass

    def _render(self, url):
        renderer = self.renderer
        if renderer is None:
            from render_exports import render_document
            renderer = render_document
        return renderer(url, "jpeg", page_index=0)

    def _run(self):
        while True:
            with self._condition:
                while not self._pending and not self._backfill:
                    self._condition.wait()
                if self._pending:
                    ident, etag = self._pending.popitem(last=True)[0]
                else:
                    ident, etag = self._backfill.pop(0)
                key = (ident, etag) if etag is not None else None
                if key:
                    self._active.add(key)
            try:
                if etag is None:
                    with self.store.lock:
                        _, etag = self.store._read(ident)
                    key = (ident, etag)
                    with self._condition:
                        self._active.add(key)
                if self._has_preview(ident, etag):
                    continue
                with self.store.lock:
                    try:
                        _, current = self.store._read(ident)
                    except (OSError, ValueError, KeyError):
                        continue
                if current != etag:
                    continue
                image = self._render(f"http://127.0.0.1:{self.port}/documents/{ident}/view")
                if not isinstance(image, bytes) or not image.startswith(b"\xff\xd8\xff"):
                    raise ValueError("Renderer did not return a JPEG")
                self._publish_if_current(ident, etag, image)
            except FileNotFoundError:
                continue
            except Exception:
                with self._condition:
                    old = self._failures.get(ident)
                    attempts = old[1] + 1 if old and old[0] == etag else 1
                    self._failures[ident] = (etag, attempts)
            finally:
                if key:
                    with self._condition:
                        self._active.discard(key)

    def _has_preview(self, ident, etag):
        if not self._directory_safe():
            return False
        path = self._preview_path(ident, etag)
        try:
            return not path.is_symlink() and path.is_file() and path.read_bytes().startswith(b"\xff\xd8\xff")
        except OSError:
            return False

    def _publish_if_current(self, ident, etag, image):
        with self.store.lock:
            try:
                _, current = self.store._read(ident)
            except (OSError, ValueError, KeyError):
                return
            if current != etag:
                return
            self._ensure_directory()
            target = self._preview_path(ident, etag)
            if target.is_symlink():
                return
            temporary = None
            try:
                fd, temporary = tempfile.mkstemp(prefix=f".{ident}-", suffix=".tmp", dir=self.directory)
                with os.fdopen(fd, "wb") as output:
                    output.write(image)
                    output.flush()
                    os.fsync(output.fileno())
                os.replace(temporary, target)
                temporary = None
            finally:
                if temporary:
                    try:
                        os.unlink(temporary)
                    except OSError:
                        pass
            for path in self.directory.glob(f"{ident}.*.jpg"):
                if path != target and not path.is_symlink() and path.is_file():
                    path.unlink()
        with self._condition:
            failure = self._failures.get(ident)
            if failure and failure[0] == etag:
                self._failures.pop(ident, None)

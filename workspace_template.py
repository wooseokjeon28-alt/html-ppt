"""Seed a document from the bundled NAI example and its legacy edit maps."""

from html.parser import HTMLParser
import json
import re

from workspace_store import COMMENT_KEY, KEYS, sanitize_html


LEGACY_KEYS = KEYS - {COMMENT_KEY, "nai-elements-2027-v1"}
_VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
_EXCLUDED_SIBLINGS = {"line-style-overlay", "image-style-frame", "layout-style-box", "layout-style-marquee"}
_TEXT_TAGS = {"h1", "h2", "h3", "p", "span", "strong", "b", "small", "li", "td", "th", "div"}


class _Element:
    def __init__(self, tag, attrs, parent=None):
        self.tag, self.attrs, self.parent = tag, dict(attrs), parent
        self.children, self.text = [], []

    @property
    def classes(self):
        return set(self.attrs.get("class", "").split())

    def descendants(self):
        for child in self.children:
            yield child
            yield from child.descendants()


class _Tree(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.root = _Element("#document", {})
        self.stack = [self.root]
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        node = _Element(tag, attrs, self.stack[-1])
        self.stack[-1].children.append(node)
        if tag not in _VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(_Element(tag, attrs, self.stack[-1]))

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                return

    def handle_data(self, data):
        self.stack[-1].text.append(data)


def _inside(node, tag_or_class):
    while node:
        if node.tag == tag_or_class or tag_or_class in node.classes:
            return True
        node = node.parent
    return False


def _slide_scope(slide, index, *, layout=False):
    scope = slide.attrs.get("data-style-scope")
    if scope:
        return scope
    if not layout and "cover-photo-study" in slide.classes:
        return "selected-cover"
    return f"slide-{index + 1}" if layout else f"deck-{index}"


def _at_path(slide, path):
    node = slide
    for part in path.split("/"):
        tag, index = part.rsplit(":", 1)
        matches = [item for item in node.children if item.tag == tag and not (_EXCLUDED_SIBLINGS & item.classes)]
        number = int(index)
        if not 1 <= number <= len(matches):
            return None
        node = matches[number - 1]
    return node


def _record(mapping, old_id, node):
    ident = node.attrs.get("data-editor-id")
    if not ident:
        raise ValueError(f"Canonical editor ID is missing for legacy edit {old_id}")
    mapping.setdefault(old_id, set()).add(ident)


def _prepare_maps(html, legacy_edits):
    tree = _Tree(html)
    all_nodes = [tree.root, *tree.root.descendants()]
    slides = [node for node in all_nodes if "slide" in node.classes]
    pages = [node for node in all_nodes if "page" in node.classes]
    if not slides or len(slides) != len(pages):
        raise ValueError("NAI template must have a page and slide for every page")

    mapping = {key: {} for key in LEGACY_KEYS}
    for index, slide in enumerate(slides):
        text_prefix = slide.attrs.get("data-style-scope") or ("selected-cover" if "cover-photo-study" in slide.classes else f"deck-{index}")
        text_offset = int(slide.attrs.get("data-text-style-offset", "0"))
        text_nodes = [node for node in slide.descendants()
                      if node.tag in _TEXT_TAGS and not any(_inside(parent, excluded)
                          for parent in [node] for excluded in ("svg", "button", "model-controls"))
                      and any(part.strip() for part in node.text)]
        for candidate_index, node in enumerate(text_nodes):
            _record(mapping["nai-text-styles-2027-v1"], f"{text_prefix}-{candidate_index + text_offset}", node)

        image_scope = slide.attrs.get("data-style-scope") or ("selected-cover" if "cover-photo-study" in slide.classes else f"deck-{index}")
        for image_index, node in enumerate(item for item in slide.descendants() if item.tag == "img"):
            _record(mapping["nai-image-styles-2027-v1"], f"{image_scope}-{image_index}", node)

        background_scope = _slide_scope(slide, index)
        _record(mapping["nai-background-styles-2027-v1"], background_scope, slide)

    for index, slide in enumerate(slides):
        layout_scope = _slide_scope(slide, index, layout=True)
        for legacy_id in legacy_edits.get("nai-layout-styles-2027-v1", {}):
            scope, separator, path = legacy_id.partition("|")
            if separator and scope == layout_scope:
                node = _at_path(slide, path)
                if node:
                    _record(mapping["nai-layout-styles-2027-v1"], legacy_id, node)

        line_scope = _slide_scope(slide, index)
        for legacy_id in legacy_edits.get("nai-line-styles-2027-v1", {}):
            base, separator, suffix = legacy_id.rpartition("|")
            scope, path_separator, path = base.partition("|")
            if separator and path_separator and suffix and scope == line_scope:
                node = _at_path(slide, path)
                if node:
                    _record(mapping["nai-line-styles-2027-v1"], legacy_id, node)

    remapped = {key: {} for key in sorted(KEYS)}
    mapping["nai-text-content-2027-v1"] = mapping["nai-text-styles-2027-v1"]
    for key in LEGACY_KEYS:
        values = legacy_edits.get(key, {})
        if not isinstance(values, dict):
            raise ValueError(f"Invalid legacy edit map: {key}")
        for old_id, value in values.items():
            new_ids = mapping[key].get(old_id)
            if not new_ids:
                raise ValueError(f"Cannot map saved NAI edit to source element: {old_id}")
            if len(new_ids) != 1:
                raise ValueError(f"Saved NAI edit maps ambiguously to source elements: {old_id}")
            target_map = remapped[key]
            for new_id in new_ids:
                if key == "nai-line-styles-2027-v1":
                    new_id = f"{new_id}|{old_id.rsplit('|', 1)[1]}"
                if new_id in target_map and target_map[new_id] != value:
                    raise ValueError(f"Conflicting legacy edits map to the same source element: {old_id}")
                target_map[new_id] = value
    return remapped


def prepare_nai_example(source_path, css_path, legacy_edits):
    """Return sanitized source and remapped maps without touching either input file."""
    if not isinstance(legacy_edits, dict) or set(legacy_edits) - LEGACY_KEYS:
        raise ValueError("Invalid saved NAI edit maps")
    for key, values in legacy_edits.items():
        if not isinstance(values, dict):
            raise ValueError(f"Invalid saved NAI edit map: {key}")
    source = source_path.read_text(encoding="utf-8")
    css = css_path.read_text(encoding="utf-8")
    if re.search(r"\bdata-editor-id\s*=", source, re.I):
        raise ValueError("NAI source IDs changed; refusing to remap saved edits")
    link = re.compile(r"<link\b(?=[^>]*\brel=[\"']stylesheet[\"'])(?=[^>]*\bhref=[\"'](?:\./)?nai-review\.css[\"'])[^>]*>", re.I)
    source, stylesheet_count = link.subn(lambda _: f"<style>{css}</style>", source, count=1)
    if stylesheet_count != 1:
        raise ValueError("NAI stylesheet link was not found exactly once")
    source, toolbar_count = re.subn(r"<header\b(?=[^>]*\bclass=[\"'][^\"']*\btoolbar\b[^\"']*[\"'])[^>]*>.*?</header\s*>", "", source, count=1, flags=re.I | re.S)
    source, navigation_count = re.subn(r"<nav\b(?=[^>]*\bclass=[\"'][^\"']*\bnavigation\b[^\"']*[\"'])[^>]*>.*?</nav\s*>", "", source, count=1, flags=re.I | re.S)
    if toolbar_count != 1 or navigation_count != 1:
        raise ValueError("NAI editor toolbar/navigation structure changed; refusing to clone incomplete content")
    safe_html = sanitize_html(source)
    return safe_html, _prepare_maps(safe_html, legacy_edits)


def parse_sidecar(raw):
    """Validate the legacy sidecar envelope, returning only its six edit maps."""
    payload = json.loads(raw) if raw is not None else {"version": 1, "edits": {}}
    edits = payload.get("edits") if isinstance(payload, dict) else None
    if not isinstance(payload, dict) or payload.get("version") != 1 or not isinstance(edits, dict) or set(edits) - LEGACY_KEYS:
        raise ValueError("Saved NAI sidecar is invalid; it was left unchanged")
    if any(not isinstance(value, dict) for value in edits.values()):
        raise ValueError("Saved NAI sidecar is invalid; it was left unchanged")
    return edits

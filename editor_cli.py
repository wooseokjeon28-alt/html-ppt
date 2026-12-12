#!/usr/bin/env python3
"""Small CLI for an agent to inspect and update one editor document."""

import argparse
import math
import json
import re
import shlex
import sys
import uuid
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

COMMENTS = "nai-comments-2027-v1"
ELEMENTS = "nai-elements-2027-v1"
DEFAULT_CANVAS = {"width": 1123, "height": 794}


class APIError(Exception):
    pass


def request(origin, path, method="GET", value=None, revision=None):
    data = None if value is None else json.dumps(value, ensure_ascii=False).encode()
    headers = {"Content-Type": "application/json"} if data is not None else {}
    if revision: headers["If-Match"] = revision
    req = Request(origin.rstrip("/") + path, data=data, headers=headers, method=method)
    try:
        with urlopen(req, timeout=20) as response:
            raw = response.read()
            return response.status, response.headers, json.loads(raw) if raw and response.headers.get_content_type() == "application/json" else raw
    except HTTPError as error:
        detail = error.read().decode("utf-8", "replace").strip()
        if error.code == 409: raise APIError(f"Stale revision; current document changed. Re-read context before applying. {detail}") from error
        raise APIError(f"HTTP {error.code}: {detail}") from error
    except URLError as error:
        raise APIError(f"Could not reach editor at {origin}: {error.reason}") from error


def merge_patch(target, patch):
    if not isinstance(patch, dict): return patch
    result = dict(target) if isinstance(target, dict) else {}
    for key, value in patch.items():
        if value is None: result.pop(key, None)
        elif isinstance(value, dict): result[key] = merge_patch(result.get(key), value)
        else: result[key] = value
    return result


def _finite_number(value, name, minimum=None, maximum=10000):
    if type(value) not in (int, float) or not math.isfinite(value) or abs(value) > maximum or (minimum is not None and value < minimum):
        raise APIError(f"Invalid {name}")
    return value


def _document_pages(html):
    class Pages(HTMLParser):
        def __init__(self):
            super().__init__()
            self.pages = []

        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            if tag in {"div", "section"} and "slide" in (attrs.get("class") or "").split():
                ident = attrs.get("data-editor-id")
                if ident:
                    self.pages.append(ident)

    parser = Pages()
    parser.feed(html)
    return parser.pages


def _stable_id(document_id, name, suffix="root"):
    try:
        namespace = uuid.UUID(document_id)
    except (ValueError, TypeError, AttributeError) as error:
        raise APIError("Invalid document id for stable element IDs") from error
    return str(uuid.uuid5(namespace, f"editor-cli:v1:{name}:{suffix}"))


def _spec_rect(item, spec, canvas):
    placement = item.get("grid")
    if placement is not None:
        grid = spec.get("grid")
        if not isinstance(grid, dict) or set(grid) - {"columns", "cellWidth", "cellHeight", "gap"}:
            raise APIError("Invalid grid definition")
        columns = grid.get("columns")
        if type(columns) is not int or columns < 1 or columns > 100:
            raise APIError("Grid columns must be an integer from 1 to 100")
        cell_w = _finite_number(grid.get("cellWidth"), "grid cellWidth", 1)
        cell_h = _finite_number(grid.get("cellHeight"), "grid cellHeight", 1)
        gap = _finite_number(grid.get("gap", 0), "grid gap", 0)
        if not isinstance(placement, dict) or set(placement) - {"column", "row", "columnSpan", "rowSpan"}:
            raise APIError("Invalid element grid placement")
        col, row = placement.get("column"), placement.get("row")
        col_span, row_span = placement.get("columnSpan", 1), placement.get("rowSpan", 1)
        if any(type(value) is not int for value in (col, row, col_span, row_span)) or col < 0 or row < 0 or col_span < 1 or row_span < 1 or col + col_span > columns:
            raise APIError("Invalid or overflowing grid placement")
        rect = {"x": col * (cell_w + gap), "y": row * (cell_h + gap), "width": col_span * cell_w + (col_span - 1) * gap, "height": row_span * cell_h + (row_span - 1) * gap}
    else:
        rect = {key: item.get(key) for key in ("x", "y", "width", "height")}
        if any(value is None for value in rect.values()):
            raise APIError("Each element needs x, y, width, height or grid placement")
    rect["x"] = _finite_number(rect["x"], "x", 0)
    rect["y"] = _finite_number(rect["y"], "y", 0)
    rect["width"] = _finite_number(rect["width"], "width", 0.001)
    rect["height"] = _finite_number(rect["height"], "height", 0.001)
    if rect["x"] + rect["width"] > canvas["width"] or rect["y"] + rect["height"] > canvas["height"]:
        raise APIError("Element geometry overflows the declared canvas")
    return rect


def generate_elements(document_id, html, spec):
    if not isinstance(spec, dict) or set(spec) - {"version", "canvas", "grid", "elements"} or spec.get("version") != 1 or not isinstance(spec.get("elements"), list) or not spec["elements"]:
        raise APIError("Invalid generation spec; expected version 1 and a nonempty elements list")
    canvas = dict(DEFAULT_CANVAS)
    if "canvas" in spec:
        if not isinstance(spec["canvas"], dict) or set(spec["canvas"]) != {"width", "height"}:
            raise APIError("Canvas needs width and height")
        canvas = {key: _finite_number(spec["canvas"][key], f"canvas {key}", 1) for key in ("width", "height")}
    pages = _document_pages(html)
    if not pages:
        raise APIError("Document has no editable .slide pages")

    by_name = {}
    for item in spec["elements"]:
        if not isinstance(item, dict) or not isinstance(item.get("name"), str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{0,63}", item["name"]):
            raise APIError("Each element needs a unique name using letters, digits, _ or -")
        if item["name"] in by_name:
            raise APIError(f"Duplicate element name: {item['name']}")
        by_name[item["name"]] = item
        if not isinstance(item.get("kind"), str): raise APIError(f"Invalid kind for {item['name']}")

    shapes = {}
    for name, item in by_name.items():
        if item.get("kind") in {"rect", "circle"}:
            page = item.get("page", 0)
            if type(page) is not int or page < 0 or page >= len(pages):
                raise APIError(f"Invalid page for {name}")
            rect = _spec_rect(item, spec, canvas)
            shapes[name] = (page, rect)

    made = {}
    for name, item in by_name.items():
        kind = item.get("kind")
        common = {"name", "kind", "page", "x", "y", "width", "height", "grid"}
        page = item.get("page", 0)
        if type(page) is not int or page < 0 or page >= len(pages):
            raise APIError(f"Invalid page for {name}")
        root_id = _stable_id(document_id, name)
        if kind == "text":
            allowed = common | {"text", "fontSize", "color", "fontFamily"}
            if set(item) - allowed or not isinstance(item.get("text"), str) or not item["text"] or len(item["text"]) > 4000:
                raise APIError(f"Invalid text element {name}")
            rect = _spec_rect(item, spec, canvas)
            style = {"position": "absolute", "left": f"{rect['x']}px", "top": f"{rect['y']}px", "width": f"{rect['width']}px", "height": f"{rect['height']}px", "fontSize": f"{_finite_number(item.get('fontSize', 24), 'fontSize', 1)}px", "color": item.get("color", "#222222"), "whiteSpace": "pre-wrap", "boxSizing": "border-box", "zIndex": "100"}
            if "fontFamily" in item: style["fontFamily"] = item["fontFamily"]
            node = {"id": root_id, "tag": "div", "style": style, "attrs": {}, "children": [item["text"]]}
        elif kind in {"rect", "circle"}:
            if set(item) - (common | {"fill", "stroke", "strokeWidth"}): raise APIError(f"Unsupported {kind} element fields for {name}")
            rect = shapes[name][1]
            if kind == "circle" and rect["width"] != rect["height"]: raise APIError(f"Circle {name} must have equal width and height")
            child_id = _stable_id(document_id, name, "shape")
            tag = "rect" if kind == "rect" else "circle"
            attrs = {"x": 0, "y": 0, "width": 100, "height": 100} if kind == "rect" else {"cx": 50, "cy": 50, "r": 50}
            node = {"id": root_id, "tag": "svg", "style": {"position": "absolute", "left": f"{rect['x']}px", "top": f"{rect['y']}px", "width": f"{rect['width']}px", "height": f"{rect['height']}px", "zIndex": "100", "fill": item.get("fill", "#ffffff"), "stroke": item.get("stroke", "#222222"), "strokeWidth": str(_finite_number(item.get("strokeWidth", 2), "strokeWidth", 0.1))}, "attrs": {"viewBox": "0 0 100 100", "preserveAspectRatio": "none", "data-nai-shape": "rectangle" if kind == "rect" else "circle", "fill": item.get("fill", "#ffffff"), "stroke": item.get("stroke", "#222222"), "stroke-width": _finite_number(item.get("strokeWidth", 2), "strokeWidth", 0.1)}, "children": [{"id": child_id, "tag": tag, "style": {"fill": "inherit", "stroke": "inherit", "strokeWidth": "inherit"}, "attrs": attrs, "children": []}]}
        elif kind == "image":
            if set(item) - (common | {"src", "alt", "objectFit"}) or not isinstance(item.get("src"), str): raise APIError(f"Invalid image element {name}")
            if not item["src"].lower().startswith("data:"):
                try:
                    parsed_url = urlsplit(item["src"])
                    if parsed_url.scheme not in {"http", "https"} or not parsed_url.hostname or parsed_url.username is not None or parsed_url.password is not None: raise ValueError
                    _ = parsed_url.port
                except ValueError as error: raise APIError(f"Invalid image URL for {name}") from error
            rect = _spec_rect(item, spec, canvas)
            node = {"id": root_id, "tag": "img", "style": {"position": "absolute", "left": f"{rect['x']}px", "top": f"{rect['y']}px", "width": f"{rect['width']}px", "height": f"{rect['height']}px", "objectFit": item.get("objectFit", "cover"), "zIndex": "100"}, "attrs": {"src": item["src"], "alt": item.get("alt", "")}, "children": []}
        elif kind in {"line", "connector"}:
            allowed = {"name", "kind", "page", "x1", "y1", "x2", "y2", "stroke", "strokeWidth", "from", "to"}
            if set(item) - allowed: raise APIError(f"Unsupported line fields for {name}")
            if kind == "connector":
                if not isinstance(item.get("from"), dict) or not isinstance(item.get("to"), dict) or set(item["from"]) != {"shape", "anchor"} or set(item["to"]) != {"shape", "anchor"}:
                    raise APIError(f"Connector {name} needs named from/to shape anchors")
                endpoints = []
                for ref in (item["from"], item["to"]):
                    target = ref["shape"]
                    if not isinstance(target, str) or target not in shapes: raise APIError(f"Connector {name} references missing or unsupported shape {target}")
                    target_page, rect = shapes[target]
                    if target_page != page: raise APIError(f"Connector {name} endpoints must be on the same page")
                    anchor = ref["anchor"]
                    points = {"center": (rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2), "left": (rect["x"], rect["y"] + rect["height"] / 2), "right": (rect["x"] + rect["width"], rect["y"] + rect["height"] / 2), "top": (rect["x"] + rect["width"] / 2, rect["y"]), "bottom": (rect["x"] + rect["width"] / 2, rect["y"] + rect["height"])}
                    if not isinstance(anchor, str) or anchor not in points: raise APIError(f"Invalid anchor for connector {name}")
                    endpoints.append(points[anchor])
            else:
                if any(key not in item for key in ("x1", "y1", "x2", "y2")): raise APIError(f"Line {name} needs x1, y1, x2, y2")
                endpoints = [(_finite_number(item[x], x, 0), _finite_number(item[y], y, 0)) for x, y in (("x1", "y1"), ("x2", "y2"))]
                if any(x > canvas["width"] or y > canvas["height"] for x, y in endpoints): raise APIError(f"Line {name} geometry overflows the declared canvas")
            if endpoints[0] == endpoints[1]: raise APIError(f"Line {name} endpoints must differ")
            width = _finite_number(item.get("strokeWidth", 2), "strokeWidth", 0.1)
            stroke = item.get("stroke", "#222222")
            node = {"id": root_id, "tag": "svg", "style": {"position": "absolute", "left": "0px", "top": "0px", "width": f"{canvas['width']}px", "height": f"{canvas['height']}px", "overflow": "visible", "pointerEvents": "none", "zIndex": "100"}, "attrs": {"viewBox": f"0 0 {canvas['width']} {canvas['height']}", "width": canvas["width"], "height": canvas["height"]}, "children": [{"id": _stable_id(document_id, name, "line"), "tag": "line", "style": {}, "attrs": {"x1": endpoints[0][0], "y1": endpoints[0][1], "x2": endpoints[1][0], "y2": endpoints[1][1], "stroke": stroke, "stroke-width": width}, "children": []}]}
        else:
            raise APIError(f"Unsupported editable element kind for {name}: {kind}")
        made[root_id] = {"slideId": pages[page], "node": node}
    try:
        from workspace_store import DocumentStore
        DocumentStore.validate_elements(made, html)
    except (ImportError, ValueError) as error:
        raise APIError(f"Generated elements failed saved-document validation: {error}") from error
    return made


def _load_spec(path):
    value = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(value, dict): raise APIError("Generation spec must be a JSON object")
    return value


def _element_ids(elements):
    ids = set()
    def visit(node):
        ids.add(node["id"])
        for child in node["children"]:
            if isinstance(child, dict): visit(child)
    for record in elements.values(): visit(record["node"])
    return ids


def prepare_spec_elements(document_id, html, spec, existing, previous_spec=None):
    if not isinstance(existing, dict): raise APIError("Saved added elements must be a JSON object")
    generated = generate_elements(document_id, html, spec)
    previous = generate_elements(document_id, html, previous_spec) if previous_spec is not None else {}
    source_ids = set(re.findall(r'data-editor-id="([^\"]+)"', html))
    generated_ids = _element_ids(generated)
    if generated_ids & source_ids: raise APIError("Generated IDs collide with existing HTML IDs; rename the spec element")
    saved_ids = _element_ids(existing)
    replaceable_ids = set()
    for ident, proposed in generated.items():
        current = existing.get(ident)
        if current is None: continue
        unchanged = current == proposed
        matches_previous = ident in previous and current == previous[ident]
        if not unchanged and not matches_previous:
            raise APIError(f"Generated ID {ident} collides with saved content or a user edit; inspect it before applying")
        replaceable_ids.update(_element_ids({ident: current}))
    foreign_collisions = generated_ids & (saved_ids - replaceable_ids)
    if foreign_collisions:
        raise APIError("Generated nested IDs collide with unrelated saved content: " + ", ".join(sorted(foreign_collisions)))
    combined = {**existing, **generated}
    try:
        from workspace_store import DocumentStore
        combined = DocumentStore.validate_elements(combined, html)
    except (ImportError, ValueError) as error:
        raise APIError(f"Combined saved elements failed validation: {error}") from error
    return generated, combined


def _css_px(style, name, label, positive=False):
    value = style.get(name)
    match = re.fullmatch(r"(-?(?:\d+(?:\.\d*)?|\.\d+))px", value) if isinstance(value, str) else None
    if not match:
        raise APIError(f"Unsupported saved {label} {name}; expected a pixel value")
    number = float(match.group(1))
    if not math.isfinite(number) or (positive and number <= 0): raise APIError(f"Invalid saved {label} {name}")
    return number


def _reject_transform(style, label):
    for name in ("transform", "scale", "rotate", "translate"):
        value = style.get(name)
        if value not in (None, "", "none", "0px 0px"):
            raise APIError(f"Unsupported saved {label} {name}: {value}")


def _effective_shape_rect(ident, record, layout):
    node = record.get("node", {})
    style = node.get("style", {})
    _reject_transform(style, ident)
    overlay = layout.get(ident, {})
    if not isinstance(overlay, dict): raise APIError(f"Invalid saved layout override for {ident}")
    if any(name in overlay for name in ("transform", "scale", "rotate", "translate")):
        raise APIError(f"Unsupported saved layout transform for {ident}")
    if overlay.get("deleted") or overlay.get("shapeDeleted"):
        raise APIError(f"Referenced shape {ident} is deleted")
    left = _css_px(style, "left", ident)
    top = _css_px(style, "top", ident)
    width = _finite_number(overlay.get("vectorWidth", _css_px(style, "width", ident, True)), f"saved width for {ident}", 0.001)
    height = _finite_number(overlay.get("vectorHeight", _css_px(style, "height", ident, True)), f"saved height for {ident}", 0.001)
    x = _finite_number(overlay.get("x", 0), f"layout x for {ident}", -3000, 3000)
    y = _finite_number(overlay.get("y", 0), f"layout y for {ident}", -3000, 3000)
    return {"x": left + x, "y": top + y, "width": width, "height": height}


def _effective_movable_rect(ident, record, layout):
    node = record.get("node", {})
    style = node.get("style", {})
    _reject_transform(style, ident)
    overlay = layout.get(ident, {})
    if not isinstance(overlay, dict): raise APIError(f"Invalid saved layout override for {ident}")
    if any(name in overlay for name in ("transform", "scale", "rotate", "translate", "vectorWidth", "vectorHeight")):
        raise APIError(f"Unsupported saved transform or resize for {ident}")
    left, top = _css_px(style, "left", ident), _css_px(style, "top", ident)
    width, height = _css_px(style, "width", ident, True), _css_px(style, "height", ident, True)
    x = _finite_number(overlay.get("x", 0), f"layout x for {ident}", -3000, 3000)
    y = _finite_number(overlay.get("y", 0), f"layout y for {ident}", -3000, 3000)
    return {"x": left + x, "y": top + y, "width": width, "height": height}


def _saved_line_geometry(ident, record, layout, line_styles):
    node = record.get("node", {})
    _reject_transform(node.get("style", {}), ident)
    children = node.get("children", [])
    if len(children) != 1 or not isinstance(children[0], dict) or children[0].get("tag") != "line":
        raise APIError(f"Connector {ident} is not one native straight line")
    line = children[0]
    _reject_transform(line.get("style", {}), ident)
    attrs = line.get("attrs", {})
    base = {key: _finite_number(attrs.get(key), f"saved connector {ident} {key}", -10000, 10000) for key in ("x1", "y1", "x2", "y2")}
    root_move = layout.get(ident, {})
    if not isinstance(root_move, dict): raise APIError(f"Invalid saved line layout override for {ident}")
    if any(name in root_move for name in ("transform", "scale", "rotate", "translate", "vectorWidth", "vectorHeight")):
        raise APIError(f"Unsupported saved line transform or resize for {ident}")
    if root_move.get("deleted"): raise APIError(f"Connector {ident} is deleted")
    dx = _finite_number(root_move.get("x", 0), f"line layout x for {ident}", -3000, 3000)
    dy = _finite_number(root_move.get("y", 0), f"line layout y for {ident}", -3000, 3000)
    child_id = line.get("id")
    style_key = f"{child_id}|svg"
    delta = line_styles.get(style_key, {})
    if not isinstance(delta, dict): raise APIError(f"Invalid saved line style for {ident}")
    allowed = {"color", "width", "dx1", "dy1", "dx2", "dy2", "deleted"}
    if set(delta) - allowed: raise APIError(f"Unsupported saved line style fields for {ident}: {', '.join(sorted(set(delta) - allowed))}")
    if delta.get("deleted"): raise APIError(f"Connector {ident} is deleted")
    result = {}
    for endpoint, (xkey, ykey) in enumerate((("x1", "y1"), ("x2", "y2")), 1):
        suffix = endpoint
        result[xkey] = base[xkey] + dx + _finite_number(delta.get(f"dx{suffix}", 0), f"line dx{suffix} for {ident}", -3000, 3000)
        result[ykey] = base[ykey] + dy + _finite_number(delta.get(f"dy{suffix}", 0), f"line dy{suffix} for {ident}", -3000, 3000)
    return base, result


def _unsupported_geometry_css(html):
    class Stylesheets(HTMLParser):
        def __init__(self):
            super().__init__()
            self.styles = []
            self.current = None
            self.external = False

        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            if tag == "style": self.current = []
            if tag == "link" and "stylesheet" in (attrs.get("rel") or "").casefold().split():
                href = attrs.get("href", "")
                if href and not href.startswith("data:"): self.external = True

        def handle_data(self, data):
            if self.current is not None: self.current.append(data)

        def handle_endtag(self, tag):
            if tag == "style" and self.current is not None:
                self.styles.append("".join(self.current))
                self.current = None

    parser = Stylesheets()
    parser.feed(html)
    if parser.external:
        return "External CSS may change saved shape or line transforms; remove it or verify in the browser"
    targets = re.compile(r"(?:^|[\s>+~,])(?:\*|div|img|svg|line|rect|circle|path)(?:[\s.#:[>+~,]|$)|\[(?:data-added-element-id|data-editor-id|data-nai-shape)\]", re.I)
    geom = re.compile(r"(?:^|[;{\s])(?:transform|translate|rotate|scale|animation|transition)\s*:", re.I)
    hidden = re.compile(r"(?:^|[;{\s])(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?(?:\s*!important)?\s*(?:[;}]|$))", re.I)
    for css in parser.styles:
        for selector, declarations in re.findall(r"([^{}]+)\{([^{}]*)\}", css):
            if not selector.lstrip().startswith("@") and targets.search(selector):
                if geom.search(declarations): return f"CSS rule for generated element may apply a geometric transform or animation: {selector.strip()[:120]}"
                if hidden.search(declarations): return f"CSS rule for generated element may hide an expected item: {selector.strip()[:120]}"
    return None


def verify_saved_spec(document_id, html, edits, spec, tolerance=1.0):
    generated = generate_elements(document_id, html, spec)
    elements = edits.get(ELEMENTS, {})
    layout = edits.get("nai-layout-styles-2027-v1", {})
    line_styles = edits.get("nai-line-styles-2027-v1", {})
    if not all(isinstance(value, dict) for value in (elements, layout, line_styles)):
        raise APIError("Saved element, layout, or line style map is malformed")
    names = {item["name"]: item for item in spec["elements"]}
    elements_out = []
    connectors = []
    failures = []
    css_issue = _unsupported_geometry_css(html)
    canvas = dict(DEFAULT_CANVAS)
    if isinstance(spec.get("canvas"), dict): canvas.update(spec["canvas"])
    for item in spec["elements"]:
        name, kind = item["name"], item["kind"]
        root_id = _stable_id(document_id, name)
        proposed = generated[root_id]
        saved = elements.get(root_id)
        report = {"name": name, "kind": kind, "expectedPageId": proposed["slideId"]}
        try:
            if css_issue: raise APIError(css_issue)
            if not isinstance(saved, dict): raise APIError(f"Saved element {name} is missing; apply the current spec")
            if saved.get("slideId") != proposed["slideId"]: raise APIError(f"Saved element {name} is on page {saved.get('slideId')}, expected {proposed['slideId']}")
            if saved.get("deleted") is True: raise APIError(f"Saved element {name} is marked deleted")
            node, expected = saved.get("node", {}), proposed.get("node", {})
            style = node.get("style", {})
            opacity = style.get("opacity")
            try: invisible_opacity = opacity is not None and float(opacity) == 0
            except (TypeError, ValueError): invisible_opacity = False
            if style.get("display") == "none" or style.get("visibility") == "hidden" or invisible_opacity:
                raise APIError(f"Saved element {name} is hidden")
            expected_tags = {"text": ("div",), "image": ("img",), "rect": ("svg",), "circle": ("svg",), "line": ("svg",), "connector": ("svg",)}
            if node.get("tag") not in expected_tags[kind]: raise APIError(f"Saved element {name} has kind {node.get('tag')}; expected {expected['tag']}")
            if kind in {"rect", "circle"}:
                shape = "rectangle" if kind == "rect" else "circle"
                children = node.get("children", [])
                primitive = "rect" if kind == "rect" else "circle"
                if node.get("attrs", {}).get("data-nai-shape") != shape or len(children) != 1 or not isinstance(children[0], dict) or children[0].get("tag") != primitive:
                    raise APIError(f"Saved element {name} has the wrong SVG shape metadata or primitive; expected {shape}/{primitive}")
            if kind in {"line", "connector"}:
                base_line, effective_line = _saved_line_geometry(root_id, saved, layout, line_styles)
                points = [(effective_line["x1"], effective_line["y1"]), (effective_line["x2"], effective_line["y2"])]
                report["savedEffectiveGeometry"] = effective_line
                if any(x < -tolerance or y < -tolerance or x > canvas["width"] + tolerance or y > canvas["height"] + tolerance for x, y in points):
                    raise APIError(f"Saved element {name} line endpoints overflow the {canvas['width']}x{canvas['height']} canvas")
            else:
                overlay = layout.get(root_id, {})
                if not isinstance(overlay, dict): raise APIError(f"Invalid saved layout override for {name}")
                if overlay.get("deleted") or (kind in {"rect", "circle"} and overlay.get("shapeDeleted")):
                    raise APIError(f"Saved element {name} is marked hidden or deleted")
                rect = _effective_shape_rect(root_id, saved, layout) if kind in {"rect", "circle"} else _effective_movable_rect(root_id, saved, layout)
                report["savedEffectiveBounds"] = rect
                if rect["x"] < -tolerance or rect["y"] < -tolerance or rect["x"] + rect["width"] > canvas["width"] + tolerance or rect["y"] + rect["height"] > canvas["height"] + tolerance:
                    raise APIError(f"Saved element {name} bounds overflow the {canvas['width']}x{canvas['height']} canvas")
            report["status"] = "ok"
        except APIError as error:
            report.update({"status": "failed", "error": str(error)})
            failures.append(f"{name} (saved element: {error})")
        elements_out.append(report)
    for name, item in names.items():
        if item.get("kind") != "connector": continue
        root_id = _stable_id(document_id, name)
        proposed = generated[root_id]["node"]["children"][0]["attrs"]
        report = {"name": name, "references": {"from": item["from"], "to": item["to"]}, "proposedGeometry": {key: proposed[key] for key in ("x1", "y1", "x2", "y2")}}
        try:
            if css_issue: raise APIError(css_issue)
            saved_record = elements.get(root_id)
            if not isinstance(saved_record, dict): raise APIError(f"Saved connector {name} is missing; apply the current spec")
            saved_base, actual = _saved_line_geometry(root_id, saved_record, layout, line_styles)
            expected = []
            proposed_anchors = []
            for ref in (item["from"], item["to"]):
                shape_name = ref["shape"]
                shape_id = _stable_id(document_id, shape_name)
                shape_record = elements.get(shape_id)
                if not isinstance(shape_record, dict): raise APIError(f"Saved referenced shape {shape_name} is missing; apply the current spec")
                generated_shape = generated[shape_id]
                effective = _effective_shape_rect(shape_id, shape_record, layout)
                shape_base = _effective_shape_rect(shape_id, generated_shape, {})
                saved_base_rect = _effective_shape_rect(shape_id, shape_record, {})
                for field in ("x", "y", "width", "height"):
                    if abs(saved_base_rect[field] - shape_base[field]) > 0.01:
                        raise APIError(f"Saved shape {shape_name} base {field} differs from proposed spec; review or apply the updated spec")
                anchor = ref["anchor"]
                points = {"center": (effective["x"] + effective["width"] / 2, effective["y"] + effective["height"] / 2), "left": (effective["x"], effective["y"] + effective["height"] / 2), "right": (effective["x"] + effective["width"], effective["y"] + effective["height"] / 2), "top": (effective["x"] + effective["width"] / 2, effective["y"]), "bottom": (effective["x"] + effective["width"] / 2, effective["y"] + effective["height"])}
                proposed_points = {"center": (shape_base["x"] + shape_base["width"] / 2, shape_base["y"] + shape_base["height"] / 2), "left": (shape_base["x"], shape_base["y"] + shape_base["height"] / 2), "right": (shape_base["x"] + shape_base["width"], shape_base["y"] + shape_base["height"] / 2), "top": (shape_base["x"] + shape_base["width"] / 2, shape_base["y"]), "bottom": (shape_base["x"] + shape_base["width"] / 2, shape_base["y"] + shape_base["height"])}
                expected.append(points[anchor])
                proposed_anchors.append(proposed_points[anchor])
            anchor_geometry = {"x1": expected[0][0], "y1": expected[0][1], "x2": expected[1][0], "y2": expected[1][1]}
            proposed_anchor_geometry = {"x1": proposed_anchors[0][0], "y1": proposed_anchors[0][1], "x2": proposed_anchors[1][0], "y2": proposed_anchors[1][1]}
            stale = [key for key in ("x1", "y1", "x2", "y2") if abs(actual[key] - anchor_geometry[key]) > tolerance]
            if any(abs(saved_base[key] - proposed[key]) > 0.01 for key in ("x1", "y1", "x2", "y2")):
                raise APIError(f"Saved connector {name} base geometry differs from proposed spec; apply the current spec before checking")
            if stale:
                raise APIError(f"Saved connector {name} endpoints do not meet moved shape anchors ({', '.join(stale)} differ by over {tolerance:g}px); reapply the updated spec or correct its line geometry")
            report.update({"status": "ok", "proposedAnchors": proposed_anchor_geometry, "effectiveAnchors": anchor_geometry, "savedBaseGeometry": saved_base, "savedEffectiveGeometry": actual, "tolerancePx": tolerance})
        except APIError as error:
            report.update({"status": "failed", "error": str(error)})
            failures.append(f"{name} (connector geometry: {error})")
        connectors.append(report)
    return elements_out, connectors, failures


def read_context(origin, ident):
    _, headers, record = request(origin, f"/api/documents/{ident}")
    return record, headers.get("ETag")


def numbered_comments(notes):
    ordered = sorted(notes.items(), key=lambda item: (str(item[1].get("createdAt") or ""), item[0]))
    return [(ident, note, number) for number, (ident, note) in enumerate(ordered, 1)]


def context_command(args):
    record, etag = read_context(args.origin, args.id)
    notes = record.get("edits", {}).get(COMMENTS, {})
    numbered = numbered_comments(notes)
    opened = [(ident, note, number) for ident, note, number in numbered if not note.get("resolved")]
    source_path = None
    snapshot_paths = {}
    if args.out:
        output = Path(args.out).expanduser().resolve()
        output.mkdir(parents=True, exist_ok=True)
        source_path = output / "source.html"
        source_path.write_text(record["html"], encoding="utf-8")
        for ident, note, number in opened:
            snapshot_url = note.get("snapshot", "")
            if isinstance(snapshot_url, str) and snapshot_url == f"/api/documents/{args.id}/comments/{ident}/snapshot":
                _, _, image = request(args.origin, snapshot_url)
                if not isinstance(image, bytes) or not image.startswith(b"\x89PNG\r\n\x1a\n"): raise APIError(f"Invalid snapshot for comment {ident}")
                path = output / f"comment-{ident}.png"
                path.write_bytes(image)
                snapshot_paths[ident] = str(path)
        context_file = output / "context.json"
        context_edits = dict(record["edits"])
        context_edits[COMMENTS] = {ident:{**note,"snapshot":snapshot_paths.get(ident)} for ident,note in notes.items()}
        context_file.write_text(json.dumps({"id":args.id,"revision":etag,"title":record["title"],"source":"source.html","edits":context_edits,"comments":[{"id":ident,**note,"number":number,"snapshot":snapshot_paths.get(ident)} for ident,note,number in opened],"requiredComments":[{"id":ident,"request":note} for ident,note,_ in opened]},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    human_edits = {key:len(value) for key,value in record.get("edits",{}).items() if key != COMMENTS and isinstance(value,dict) and value}
    print(json.dumps({"id":args.id,"title":record["title"],"revision":etag,"source":str(source_path) if source_path else None,"url":args.origin.rstrip("/")+f"/editor/{args.id}","humanEdits":human_edits,"openComments":[{"id":ident,"number":number,"pageIndex":note.get("pageIndex"),"targetIds":note.get("targetIds",[]),"snippet":note.get("snippet",""),"body":note.get("body",""),"snapshot":snapshot_paths.get(ident) or note.get("snapshot")} for ident,note,number in opened],"completion":{"final":False,"remainingOpenIds":[ident for ident,note,_ in opened],"instruction":shlex.join([sys.executable,str(Path(__file__).resolve()),"--origin",args.origin,"check",args.id,"--context",str(output / "context.json") if args.out else "<context.json>"])}},ensure_ascii=False,indent=2))


def apply_command(args):
    record, etag = read_context(args.origin, args.id)
    if etag != args.revision: raise APIError(f"Stale revision: provided {args.revision}, current {etag}. Re-read context before applying.")
    edits = record.get("edits", {})
    if args.edits:
        patch = json.loads(Path(args.edits).read_text(encoding="utf-8"))
        if not isinstance(patch, dict): raise APIError("Edits merge patch must be a JSON object")
        edits = merge_patch(edits, patch)
    if not isinstance(edits, dict): raise APIError("Saved edits must be a JSON object")
    if getattr(args, "spec", None):
        spec = _load_spec(args.spec)
        _, edits[ELEMENTS] = prepare_spec_elements(args.id, record["html"], spec, edits.get(ELEMENTS, {}), _load_spec(args.previous_spec) if getattr(args, "previous_spec", None) else None)
    if COMMENTS in edits and not isinstance(edits[COMMENTS], dict): raise APIError("Saved comments must be a JSON object")
    comments = dict(edits.get(COMMENTS, {}))
    for ident in args.resolve:
        if ident not in comments: raise APIError(f"Unknown comment id: {ident}")
        if not isinstance(comments[ident], dict): raise APIError(f"Invalid comment id: {ident}")
        comments[ident] = {**comments[ident], "resolved":True}
    if args.resolve: edits[COMMENTS] = comments
    payload = {"edits":edits}
    if args.html:
        payload["html"] = Path(args.html).read_text(encoding="utf-8")
    status, headers, updated = request(args.origin, f"/api/documents/{args.id}", "PUT", payload, args.revision)
    notes = updated.get("edits", {}).get(COMMENTS, {}) if isinstance(updated, dict) else None
    remaining = [ident for ident,note in notes.items() if not note.get("resolved")] if isinstance(notes, dict) else None
    check_args = ["--origin",args.origin,"check",args.id,"--context","<context.json>"]
    command = shlex.join([sys.executable,str(Path(__file__).resolve()),*check_args])
    print(json.dumps({"id":args.id,"revision":headers.get("ETag"),"url":args.origin.rstrip("/")+f"/editor/{args.id}","status":"applied","completion":{"final":False,"remainingOpenIds":remaining,"checkArgs":check_args,"instruction":f"Run completion check: {command}"}},ensure_ascii=False))


def check_command(args):
    manifest = json.loads(Path(args.context).read_text(encoding="utf-8"))
    if not isinstance(manifest, dict): raise APIError("Invalid context: expected a JSON object.")
    if manifest.get("id") != args.id: raise APIError("Context document id mismatch; use the original task context.")
    if "requiredComments" in manifest:
        entries = manifest["requiredComments"]
        mode = "required"
    elif "comments" in manifest:  # Older context files used comments as the frozen open-request list.
        entries = manifest["comments"]
        mode = "legacy"
    else: raise APIError("Invalid context: missing requiredComments/comments list.")
    if not isinstance(entries, list): raise APIError("Invalid context: requiredComments/comments must be a list.")
    required = {}
    for item in entries:
        if not isinstance(item, dict): raise APIError("Invalid context: each comment entry must be an object.")
        ident = item.get("id")
        frozen = item.get("request") if mode == "required" else {key:value for key,value in item.items() if key not in ("number", "snapshot")}
        if not isinstance(ident, str) or not ident or not isinstance(frozen, dict): raise APIError("Invalid context: each comment needs a nonempty string id and object request.")
        if ident in required: raise APIError(f"Invalid context: duplicate comment id {ident}.")
        required[ident] = frozen
    record, etag = read_context(args.origin, args.id)
    notes = record.get("edits", {}).get(COMMENTS, {})
    failures = []
    for ident, frozen in required.items():
        current = notes.get(ident)
        if current is None:
            failures.append(f"{ident} (missing; review deletion/cancellation, then check the latest task context)")
        elif {key:value for key,value in current.items() if key not in ("resolved", "number", "snapshot")} != {key:value for key,value in frozen.items() if key not in ("resolved", "number", "snapshot")}:
            failures.append(f"{ident} (changed; review the new request, then check the latest task context)")
        elif not current.get("resolved"):
            failures.append(f"{ident} (open)")
    for ident, note in notes.items():
        if not note.get("resolved") and ident not in required:
            failures.append(f"{ident} (new open request; review and handle before checking again)")
    result = {"id":args.id,"revision":etag,"status":"incomplete" if failures else "complete","openOrStale":failures}
    if getattr(args, "spec", None):
        element_checks, connectors, geometry_failures = verify_saved_spec(args.id, record["html"], record.get("edits", {}), _load_spec(args.spec))
        failures.extend(geometry_failures)
        result["status"] = "incomplete" if failures else "complete"
        result["openOrStale"] = failures
        result["geometry"] = {"mode": "saved-geometry", "rendered": False, "status": "failed" if geometry_failures else "valid", "elements": element_checks, "connectors": connectors, "note": "Saved element presence, kind, page, visibility, and canvas bounds plus supported edit-map offsets are checked; this is not browser rendering or live-follow verification."}
    print(json.dumps(result, ensure_ascii=False, indent=2))
    if failures: raise APIError("Completion gate failed: " + ", ".join(failures))


def validate_command(args):
    record, etag = read_context(args.origin, args.id)
    spec = _load_spec(args.spec)
    existing = record.get("edits", {}).get(ELEMENTS, {})
    generated, _ = prepare_spec_elements(args.id, record["html"], spec, existing, _load_spec(args.previous_spec) if getattr(args, "previous_spec", None) else None)
    connectors = []
    for item in spec.get("elements", []):
        if item.get("kind") == "connector":
            ident = _stable_id(args.id, item["name"])
            line = generated[ident]["node"]["children"][0]["attrs"]
            connectors.append({"name": item["name"], "from": item["from"], "to": item["to"], "proposedGeometry": {key: line[key] for key in ("x1", "y1", "x2", "y2")}})
    print(json.dumps({"id": args.id, "revision": etag, "status": "valid", "mode": "static-structure", "rendered": False, "elementCount": len(generated), "connectors": connectors, "remainingOpenIds": [ident for ident, note in record.get("edits", {}).get(COMMENTS, {}).items() if not note.get("resolved")], "note": "Structural validation only; no browser rendering or interactive acceptance performed."}, ensure_ascii=False, indent=2))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Read, validate and update saved editor documents while preserving existing edits and comments.", epilog="HTML을 만들 때는 별도 요청이 없으면 이 HTML Editor를 기본 도구로 사용한다.")
    parser.add_argument("--origin", default="http://127.0.0.1:8766", help="editor origin (default: http://127.0.0.1:8766)")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list", help="list documents as JSON")
    create = commands.add_parser("create", help="create a document from an HTML file")
    create.add_argument("html"); create.add_argument("--title", required=True)
    context = commands.add_parser("context", help="read source, edits, and open comments")
    context.add_argument("id"); context.add_argument("--out", help="explicit output directory for source and comment snapshots")
    apply = commands.add_parser("apply", help="apply HTML, edits, or a native element spec")
    apply.add_argument("id"); apply.add_argument("--revision", required=True); apply.add_argument("--html"); apply.add_argument("--edits"); apply.add_argument("--spec", help="generate editable native elements from a JSON spec"); apply.add_argument("--previous-spec", help="prior spec proving generated nodes are unchanged before replacement"); apply.add_argument("--resolve", action="append", default=[])
    check = commands.add_parser("check", help="verify requests; optionally compare saved connector geometry")
    check.add_argument("id"); check.add_argument("--context", required=True, help="context.json from the task context")
    check.add_argument("--spec", help="also verify saved spec elements, bounds, and connector geometry")
    validate = commands.add_parser("validate", help="statically validate a generation spec against a saved document")
    validate.add_argument("id"); validate.add_argument("--spec", required=True)
    validate.add_argument("--previous-spec", help="prior spec proving generated nodes are unchanged before replacement")
    preview = commands.add_parser("preview-url", help="print a document editor preview URL as JSON")
    preview.add_argument("id")
    args = parser.parse_args(argv)
    try:
        if args.command == "list":
            _, _, result = request(args.origin, "/api/documents"); print(json.dumps(result, ensure_ascii=False, indent=2))
        elif args.command == "create":
            html = Path(args.html).read_text(encoding="utf-8")
            _, _, result = request(args.origin, "/api/documents", "POST", {"title":args.title,"html":html})
            print(json.dumps({"id":result["id"],"title":result["title"],"url":args.origin.rstrip("/")+f"/editor/{result['id']}"},ensure_ascii=False))
        elif args.command == "context": context_command(args)
        elif args.command == "apply": apply_command(args)
        elif args.command == "validate": validate_command(args)
        elif args.command == "check": check_command(args)
        else: print(json.dumps({"url":args.origin.rstrip("/")+f"/editor/{args.id}"},ensure_ascii=False))
    except (APIError, OSError, UnicodeError, json.JSONDecodeError, TypeError, ValueError) as error:
        print(f"editor_cli: {error}", file=sys.stderr); return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

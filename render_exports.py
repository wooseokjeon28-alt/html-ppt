"""Render the local editor view as a document export."""

from __future__ import annotations

import math
import os
import re
import atexit
from concurrent.futures import Future, TimeoutError as FutureTimeoutError
from queue import Empty, Full, Queue
from threading import Lock, Thread, current_thread
from urllib.parse import urljoin, urlsplit

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import sync_playwright


_FORMATS = {"pdf", "png", "jpeg", "html"}
_DOCUMENT_PATH = re.compile(r"^/documents/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/view$")
_CHROME_PATHS = (
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
)
_IMAGE_WAIT_MS = 7000
_UI_SELECTORS = ",".join((
    ".editor-toolbar", ".history-controls", ".selection-options", ".editor-navigation", ".navigation", ".page-sidebar", ".canvas-page-navigation", ".canvas-zoom", ".background-style-open", ".text-style-quickbar",
    "#background-style-open", ".text-style-panel", ".image-style-panel",
    ".background-style-panel", ".line-style-panel", ".layout-style-bar",
    ".layout-style-box", ".layout-style-marquee", ".layout-selection-union",
    ".layout-snap-guide", ".layout-spacing-guide", ".line-style-hit", ".line-style-added-ui", "[data-nai-line-order-ui]", ".element-tool-preview", "[data-duplicate-preview]",
    ".line-style-point", "[data-line-style-ui]", "[data-comment-ui]",
    ".image-crop-scene", ".image-rotation-overlay", "[data-image-crop-ui]",
    ".comment-overlay", ".comment-pin", ".comment-marker", ".comment-panel",
))


def _validate_url(url: str) -> None:
    if not isinstance(url, str):
        raise ValueError("url must be an absolute local document view URL")
    try:
        parsed = urlsplit(url)
        parsed.port
    except ValueError as error:
        raise ValueError("url must be an absolute local document view URL") from error
    if (parsed.scheme != "http" or parsed.hostname not in {"127.0.0.1", "localhost", "::1"}
            or parsed.username is not None or parsed.password is not None
            or not _DOCUMENT_PATH.fullmatch(parsed.path) or parsed.fragment):
        raise ValueError("url must target http://localhost, 127.0.0.1, or [::1] /documents/<uuid>/view")


def _browser_executable(playwright):
    candidates = [os.environ.get("CHROME_EXECUTABLE"),
                  playwright.chromium.executable_path, *_CHROME_PATHS]
    return next((path for path in candidates if path and os.path.isfile(path)), None)


def _clean_page(page, *, all_pages: bool, page_index: int = 0, static_html: bool = False):
    return page.evaluate(
        r"""async ({allPages, pageIndex, uiSelectors, staticHtml}) => {
          const pages = [...document.querySelectorAll('.page')];
          const target = pages[pageIndex];
          if (!target) throw new Error(`Page ${pageIndex + 1} does not exist`);
          target.style.display = 'block';
          const slide = target.querySelector('.slide') || target;
          const size = { width: slide.offsetWidth, height: slide.offsetHeight };
          if (!size.width || !size.height) throw new Error('Document page has no measurable slide');
          const exportUiStyle = document.createElement('style');
          exportUiStyle.dataset.exportUiHidden = '';
          exportUiStyle.textContent = `${uiSelectors}{display:none!important;visibility:hidden!important}`;
          document.head.append(exportUiStyle);
          document.documentElement.style.setProperty('--scale', '1');
          document.body.classList.remove('all-pages');
          const canvas = document.querySelector('.document-canvas');
          if (canvas) for (const [property, value] of Object.entries({padding:'0',height:'auto',minHeight:'0',overflow:'visible'})) canvas.style.setProperty(property, value, 'important');
          for (const [index, item] of pages.entries()) {
            item.classList.remove('active');
            item.removeAttribute('aria-hidden');
            item.style.display = allPages || index === pageIndex ? 'block' : 'none';
            item.style.width = `${(item.querySelector('.slide') || item).offsetWidth}px`;
            item.style.height = `${(item.querySelector('.slide') || item).offsetHeight}px`;
            if (!allPages) item.style.setProperty('margin', '0', 'important');
            const itemSlide = item.querySelector('.slide') || item;
            itemSlide.style.transform = 'none';
            if (getComputedStyle(itemSlide).display === 'block') itemSlide.classList.add('export-flow-root');
          }
          for (const deck of document.querySelectorAll('.deck'))
            deck.setAttribute('style', 'display:block!important;width:auto!important;height:auto!important;padding:0!important;margin:0!important');
          const animationProperties = [
            'animation-name','animation-duration','animation-timing-function','animation-delay',
            'animation-iteration-count','animation-direction','animation-fill-mode','animation-play-state',
            'animation-composition'
          ];
          const transitionProperties = [
            'transition-property','transition-duration','transition-timing-function','transition-delay','transition-behavior'
          ];
          const exportMotionProperties = new Set([...animationProperties, ...transitionProperties]);
          const frames = [...document.querySelectorAll('.image-style-frame')];
          for (const frame of frames) frame.removeAttribute('data-nai-export-motion');
          const sourceImages = new Map([...document.querySelectorAll('img[data-image-style-id]')]
            .map(image => [image.dataset.imageStyleId, image]));
          for (const frame of frames) {
            if (!frame.dataset.imageStyleId) continue;
            const id = frame.dataset.imageStyleId;
            const source = sourceImages.get(id);
            const clone = frame.querySelector('.image-style-viewport img');
            if (!source || frame.contains(source) || !clone) continue;
            const computed = getComputedStyle(source);
            const motion = {};
            for (const property of [...animationProperties, ...transitionProperties]) {
              const value = computed.getPropertyValue(property);
              if (value) motion[property] = value;
            }
            frame.dataset.naiExportMotion = JSON.stringify(motion);
          }
          for (const node of document.querySelectorAll(uiSelectors)) node.remove();
          for (const node of document.querySelectorAll('.text-style-active,.image-style-active,.layout-style-active'))
            node.classList.remove('text-style-active', 'image-style-active', 'layout-style-active');
          for (const node of document.querySelectorAll('.image-style-frame')) {
            node.removeAttribute('data-selected'); node.removeAttribute('data-mode');
            const id = node.dataset.imageStyleId;
            const image = id && sourceImages.get(id);
            if (image && !node.contains(image)) image.dataset.naiExportImagePlaceholder = '';
            node.querySelectorAll('.image-style-handle,.image-style-edge').forEach(handle => handle.remove());
          }
          for (const node of document.querySelectorAll('[contenteditable]')) node.removeAttribute('contenteditable');
          for (const node of document.querySelectorAll('[aria-hidden], [title]')) {
            node.removeAttribute('aria-hidden'); node.removeAttribute('title');
          }
          document.documentElement.removeAttribute('data-layout-editor');
          document.querySelectorAll('script').forEach(script => script.remove());
          for (const node of document.querySelectorAll('[data-text-style-id],[data-layout-style-id],[data-image-style-id]')) {
            node.removeAttribute('data-text-style-id'); node.removeAttribute('data-layout-style-id');
            node.removeAttribute('data-image-style-id');
          }
          const restoreImageMotion = () => {
            for (const frame of document.querySelectorAll('.image-style-frame[data-nai-export-motion]')) {
              const clone = frame.querySelector('.image-style-viewport img');
              if (!clone) continue;
              const motion = JSON.parse(frame.dataset.naiExportMotion);
              for (const [property, value] of Object.entries(motion)) if (exportMotionProperties.has(property)) clone.style.setProperty(property, value, 'important');
            }
          };
          await Promise.resolve();
          restoreImageMotion();
          if (!staticHtml) {
            const projection = '.image-style-frame,.image-crop-scene,.image-rotation-overlay,.line-style-overlay,.line-style-hit,.line-style-selection,.line-style-point,.layout-style-box,.layout-selection-union,.layout-style-marquee,.layout-snap-guide,.layout-spacing-guide,.comment-pin,.comment-marker,.element-tool-preview,[data-comment-ui],[data-tool-mode-ui],[data-image-crop-ui],[data-line-style-ui],[data-layout-ui]';
            for (const page of pages) {
              if (!allPages && page !== target) continue;
              for (const effect of page.getAnimations({subtree:true})) {
                const element = effect.effect?.target;
                const imageMirror = element?.matches?.('.image-style-viewport img') && element.closest('.image-style-frame[data-nai-export-motion]');
                if (!element || (element !== page && !page.contains(element)) || (element.closest?.(projection) && !imageMirror)) continue;
                if (effect.constructor?.name === 'CSSAnimation') {
                  const states = getComputedStyle(element).animationPlayState.split(',').map(value => value.trim());
                  const own = (element.getAnimations?.() || []).filter(item => item.constructor?.name === 'CSSAnimation');
                  const index = own.indexOf(effect);
                  const authorPaused = states[index % states.length] === 'paused';
                  if (authorPaused) continue;
                  const timing = effect.effect?.getComputedTiming?.();
                  if (Number.isFinite(timing?.endTime) && timing.endTime > 0) {
                    try { effect.finish(); } catch (error) { if (error.name !== 'InvalidStateError') throw error; }
                  } else {
                    try { effect.currentTime = 0; effect.pause(); } catch (error) { if (error.name !== 'InvalidStateError') throw error; }
                  }
                } else if (effect.constructor?.name === 'CSSTransition') {
                  try { effect.finish(); } catch (error) { if (error.name !== 'InvalidStateError') throw error; }
                }
              }
            }
          }
          return allPages ? pages.map(item => {
            const slide = item.querySelector('.slide') || item;
            return {width: slide.offsetWidth, height: slide.offsetHeight};
          }) : size;
        }""",
        {"allPages": all_pages, "pageIndex": page_index, "uiSelectors": _UI_SELECTORS, "staticHtml": static_html},
    )


def _wait_for_images(page, target_page=None):
    images = target_page.locator("img") if target_page else page.locator("img")
    page.evaluate("() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 5000))])")
    images.evaluate_all("(imgs, timeoutMs) => Promise.race([Promise.all(imgs.filter(img => !img.closest('.page-sidebar')).map(img => img.decode().catch(() => {}))), new Promise(resolve => setTimeout(resolve, timeoutMs))])", _IMAGE_WAIT_MS)
    broken = images.evaluate_all("imgs => imgs.filter(img => !img.closest('.page-sidebar') && img.src && (!img.complete || img.naturalWidth === 0)).map(img => ({src: img.currentSrc || img.src, complete: img.complete}))")
    if broken:
        if not broken[0]["complete"]:
            raise RuntimeError(f"Document image did not finish loading before export: {broken[0]['src']}")
        raise RuntimeError(f"Document contains a broken image: {broken[0]['src']}")


def _validate_region(region, dimensions):
    if region is None:
        return None
    if not isinstance(region, dict) or set(region) != {"x", "y", "width", "height"}:
        raise ValueError("region must contain x, y, width, and height")
    try:
        x, y, width, height = (float(region[key]) for key in ("x", "y", "width", "height"))
    except (TypeError, ValueError) as error:
        raise ValueError("region coordinates must be finite numbers") from error
    if (not all(map(math.isfinite, (x, y, width, height))) or x < 0 or y < 0
            or width <= 0 or height <= 0 or x + width > dimensions["width"]
            or y + height > dimensions["height"]):
        raise ValueError("region must fit within the slide bounds")
    return {"x": x, "y": y, "width": width, "height": height}


def _pdf_page_rule(dimensions):
    """Use exact A4 paper for slides measured at A4 size, pixels for others."""
    width_px = dimensions["width"]
    height_px = dimensions["height"]
    a4_width_px = 210 * 96 / 25.4
    a4_height_px = 297 * 96 / 25.4
    if abs(width_px - a4_width_px) <= 0.5 and abs(height_px - a4_height_px) <= 0.5:
        size = "210mm 297mm"
    elif abs(width_px - a4_height_px) <= 0.5 and abs(height_px - a4_width_px) <= 0.5:
        size = "297mm 210mm"
    else:
        size = f"{width_px}px {height_px}px"
    return f"@page{{size:{size};margin:0}}"


def _pdf_page_rules(page_dimensions):
    """Assign a page size to each document page in a mixed-size PDF."""
    rules = ["@page{margin:0}"]
    for index, dimensions in enumerate(page_dimensions):
        page_name = f"nai-export-page-{index}"
        rules.append(f'.page[data-nai-export-page="{index}"]{{page:{page_name}}}')
        size_rule = _pdf_page_rule(dimensions).removeprefix("@page")
        rules.append(f"@page {page_name}{size_rule}")
    return "".join(rules)


def _validate_export_dimensions(dimensions):
    if (dimensions["width"] > 5000 or dimensions["height"] > 5000
            or dimensions["width"] * dimensions["height"] > 25_000_000):
        raise RuntimeError("Document slide exceeds the 5,000 px / 25 megapixel export limit")


def _static_html(page, context):
    stylesheets = page.locator('link[rel~="stylesheet"]').evaluate_all(
        "links => links.map(link => ({href: link.href, media: link.media, disabled: link.disabled}))"
    )
    baked = []
    for index, link in enumerate(stylesheets):
        if link["disabled"]:
            continue
        try:
            response = context.request.get(link["href"], timeout=8000)
            if response.ok:
                css = response.text()
                css = re.sub(r"url\((['\"]?)(?!data:|https?:|blob:|#)([^)\"']+)\1\)",
                             lambda match: f"url('{urljoin(link['href'], match.group(2).strip())}')", css, flags=re.I)
                baked.append((index, css, link["media"] or "all"))
        except PlaywrightError:
            continue
    return page.evaluate(r"""({baked, baseUrl, uiSelectors}) => {
      for (const node of document.querySelectorAll(uiSelectors)) node.remove();
      document.querySelector('style[data-export-ui-hidden]')?.remove();
      document.documentElement.dataset.naiStaticExport = '';
      document.documentElement.style.removeProperty('--scale');
      document.body.classList.remove('all-pages');
      for (const node of document.querySelectorAll('.line-style-overlay')) {
        const zIndex = node.hasAttribute('data-nai-added-line-layer') || node.hasAttribute('data-nai-ranked-line-layer') ? node.style.zIndex : '30';
        node.classList.remove('line-style-overlay','line-style-added-overlay','line-style-ranked-line-layer');
        node.removeAttribute('data-nai-added-line-layer');
        node.removeAttribute('data-nai-ranked-line-layer');
        node.style.cssText = `position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:${zIndex || '30'}`;
      }
      for (const frame of document.querySelectorAll('.image-style-frame')) {
        const frameStyle = getComputedStyle(frame);
        const viewport = frame.querySelector('.image-style-viewport');
        const viewportStyle = viewport ? getComputedStyle(viewport) : null;
        const width = parseFloat(viewportStyle?.width) || viewport?.offsetWidth || parseFloat(viewport?.style.width) || 0;
        const height = parseFloat(viewportStyle?.height) || viewport?.offsetHeight || parseFloat(viewport?.style.height) || 0;
        frame.style.position = 'absolute';
        frame.style.overflow = 'hidden';
        frame.style.borderRadius = frameStyle.borderRadius;
        frame.classList.remove('image-style-frame');
        frame.dataset.naiBakedImageFrame = '';
        const motion = frame.dataset.naiExportMotion;
        if (motion && viewport) {
          const image = viewport.querySelector('img');
          const allowed = new Set(['animation-name','animation-duration','animation-timing-function','animation-delay','animation-iteration-count','animation-direction','animation-fill-mode','animation-play-state','animation-composition','transition-property','transition-duration','transition-timing-function','transition-delay','transition-behavior']);
          if (image) for (const [property, value] of Object.entries(JSON.parse(motion)))
            if (allowed.has(property) && typeof value === 'string') image.style.setProperty(property, value, 'important');
        }
        delete frame.dataset.naiExportMotion;
        frame.removeAttribute('data-selected');
        frame.removeAttribute('data-mode');
        if (viewport) {
          const image = viewport.querySelector('img');
          viewport.classList.remove('image-style-viewport');
          viewport.style.cssText = `display:block;position:relative;width:${width}px;height:${height}px;overflow:hidden;border-radius:inherit`;
          if (image) Object.assign(image.style, { position:'absolute', maxWidth:'none', maxHeight:'none', objectFit:'fill', objectPosition:'0% 0%', pointerEvents:'auto' });
        }
        frame.querySelectorAll('.image-style-handle,.image-style-edge').forEach(handle => handle.remove());
      }
      for (const page of document.querySelectorAll('.page')) {
        const slide = page.querySelector('.slide') || page;
        page.style.setProperty('--nai-export-page-width', page.style.width || `${slide.offsetWidth}px`);
        page.style.setProperty('--nai-export-page-height', page.style.height || `${slide.offsetHeight}px`);
        page.style.removeProperty('display');
        page.style.removeProperty('width');
        page.style.removeProperty('height');
      }
      for (const slide of document.querySelectorAll('.slide')) slide.style.removeProperty('transform');
      for (const deck of document.querySelectorAll('.deck')) deck.removeAttribute('style');
      for (const meta of document.querySelectorAll('meta')) {
        const name = (meta.getAttribute('name') || '').trim().toLowerCase();
        const httpEquiv = (meta.getAttribute('http-equiv') || '').trim().toLowerCase();
        if (name === 'nai-document-id' || name === 'nai-source-revision' || httpEquiv === 'content-security-policy') meta.remove();
      }
      document.querySelectorAll('[nonce]').forEach(node => node.removeAttribute('nonce'));
      for (const node of document.querySelectorAll('[src],[href],[poster]')) {
        for (const name of ['src', 'href', 'poster']) {
          const value = node.getAttribute(name);
          if (value && !/^(?:data:|blob:|javascript:|#)/i.test(value)) node.setAttribute(name, new URL(value, document.baseURI).href);
        }
        const srcset = node.getAttribute('srcset');
        if (srcset) node.setAttribute('srcset', srcset.replace(/(^|,\s*)(?!data:)([^,\s]+)(?=\s|,|$)/gi,
          (_, prefix, value) => prefix + new URL(value, document.baseURI).href));
      }
      const absolutizeCss = css => css.replace(/url\((['\"]?)(?!data:|https?:|blob:|#)([^)\"']+)\1\)/gi,
        (_, quote, value) => `url('${new URL(value.trim(), baseUrl).href}')`);
      for (const node of document.querySelectorAll('style')) node.textContent = absolutizeCss(node.textContent);
      for (const node of document.querySelectorAll('[style]')) node.setAttribute('style', absolutizeCss(node.getAttribute('style')));
      const stylesheetLinks = [...document.querySelectorAll('link[rel~="stylesheet"]')];
      for (const [index, css, media] of baked) {
        const link = stylesheetLinks[index];
        if (!link) continue;
        const style = document.createElement('style'); style.media = media || 'all'; style.textContent = css;
        link.replaceWith(style);
      }
      const style = document.createElement('style');
      style.textContent = 'html[data-nai-static-export] body.editor-view .deck{display:block!important;width:auto!important;height:auto!important;padding:0!important;margin:0!important}html[data-nai-static-export] body.editor-view .page{display:block!important;width:var(--nai-export-page-width)!important;height:var(--nai-export-page-height)!important;break-inside:avoid;break-after:page}html[data-nai-static-export] body.editor-view .page:last-child{break-after:auto}html[data-nai-static-export] body.editor-view .slide{transform:none!important}';
      document.head.append(style);
      return '<!doctype html>\n' + document.documentElement.outerHTML;
    }""", {"baked": baked, "baseUrl": page.url, "uiSelectors": _UI_SELECTORS})



def render_document(url, output_format, page_index=0, region=None) -> bytes:
    """Render with a fresh Playwright/Chromium lifecycle."""
    _validate_render_request(url, output_format, page_index, region)
    with sync_playwright() as playwright:
        browser = _launch_browser(playwright)
        try:
            return _render_with_browser(browser, url, output_format, page_index, region)
        finally:
            browser.close()


def _validate_render_request(url, output_format, page_index, region):
    _validate_url(url)
    if output_format not in _FORMATS:
        raise ValueError("output_format must be one of: pdf, png, jpeg, html")
    if isinstance(page_index, bool) or not isinstance(page_index, int) or page_index < 0:
        raise ValueError("page_index must be a non-negative integer")
    if region is not None and output_format != "png":
        raise ValueError("region is supported for PNG output only")


def _launch_browser(playwright):
    executable = _browser_executable(playwright)
    if not executable:
        raise RuntimeError("Chromium is required for exports. Run the project Python with -m playwright install chromium, or set CHROME_EXECUTABLE to a browser executable.")
    try:
        return playwright.chromium.launch(headless=True, executable_path=executable, timeout=10_000)
    except PlaywrightError as error:
        raise RuntimeError(f"Could not start Chromium at {executable}: {error}") from error


def _render_with_browser(browser, url, output_format, page_index=0, region=None) -> bytes:
    """Render one isolated document using a caller-owned browser."""
    context = browser.new_context(viewport={"width": 1440, "height": 1100}, device_scale_factor=1)
    try:
        page = context.new_page()
        page.set_default_timeout(10_000)
        original = urlsplit(url)
        original_origin = (original.scheme, original.hostname, original.port or 80, original.path)
        blocked_navigation = []
        def guard_navigation(route):
            request = route.request
            if request.is_navigation_request() and request.frame == page.main_frame:
                try:
                    _validate_url(request.url)
                    destination = urlsplit(request.url)
                except ValueError:
                    blocked_navigation.append(request.url)
                    route.abort("blockedbyclient")
                    return
                if (destination.scheme, destination.hostname, destination.port or 80, destination.path) != original_origin:
                    blocked_navigation.append(request.url)
                    route.abort("blockedbyclient")
                    return
            route.continue_()
        context.route("**/*", guard_navigation)
        if output_format in {"png", "jpeg"}:
            page.add_init_script("window.__naiExportRender = true")
        try:
            page.goto(url, wait_until="domcontentloaded", timeout=12_000)
        except PlaywrightTimeoutError as error:
            raise RuntimeError("Timed out loading the document view") from error
        except PlaywrightError as error:
            if blocked_navigation:
                raise RuntimeError(f"Document view redirected to an unexpected location: {blocked_navigation[0]}") from error
            raise
        if blocked_navigation:
            raise RuntimeError(f"Document view redirected to an unexpected location: {blocked_navigation[0]}")
        final_url = urlsplit(page.url)
        final_location = (final_url.scheme, final_url.hostname, final_url.port or 80, final_url.path)
        if final_location != original_origin:
            raise RuntimeError(f"Document view redirected to an unexpected location: {page.url}")
        all_pages = output_format in {"pdf", "html"}
        if all_pages:
            _wait_for_images(page)
        page_count = page.locator(".page").count()
        if not page_count:
            raise RuntimeError("Document view has no .page elements")
        if page_index >= page_count:
            raise ValueError(f"page_index must be less than {page_count}")
        if page_count > 250:
            raise RuntimeError("Document has too many pages to export (limit: 250)")
        dimensions = _clean_page(page, all_pages=all_pages, page_index=page_index, static_html=output_format == "html")
        page_dimensions = dimensions if all_pages else [dimensions]
        for page_size in page_dimensions:
            _validate_export_dimensions(page_size)
        dimensions = page_dimensions[page_index] if all_pages else dimensions
        if not all_pages:
            target_page = page.locator(".page").nth(page_index)
            _wait_for_images(page, target_page)
        crop = _validate_region(region, dimensions)
        page.set_viewport_size({"width": max(1440, dimensions["width"] + 128), "height": max(1100, dimensions["height"] + 128)})
        if output_format == "pdf":
            page.locator(".page").evaluate_all("pages => pages.forEach((item, index) => item.dataset.naiExportPage = String(index))")
            page.add_style_tag(content=f"{_pdf_page_rules(page_dimensions)} html,body{{margin:0!important;padding:0!important}} .slide.export-flow-root{{display:flow-root!important}} .page{{break-after:page!important}} .page:last-child{{break-after:auto!important}}")
            return page.pdf(print_background=True, prefer_css_page_size=True)
        if output_format == "png":
            target = page.locator(".page").nth(page_index)
            if target.locator(".slide").count(): target = target.locator(".slide")
            if crop:
                target.scroll_into_view_if_needed(); rect = target.bounding_box()
                return page.screenshot(type="png", scale="css", timeout=15_000, clip={"x": rect["x"] + crop["x"], "y": rect["y"] + crop["y"], "width": crop["width"], "height": crop["height"]})
            return target.screenshot(type="png", scale="css", timeout=15_000)
        if output_format == "jpeg":
            target = page.locator(".page").nth(page_index)
            if target.locator(".slide").count(): target = target.locator(".slide")
            return target.screenshot(type="jpeg", quality=90, scale="css", timeout=15_000)
        return _static_html(page, context).encode("utf-8")
    finally:
        context.close()


# Comment snapshots share one browser runtime owned by a dedicated thread.
_SNAPSHOT_QUEUE_LIMIT = 16
_SNAPSHOT_JOB_TIMEOUT = 45
_snapshot_jobs = Queue(maxsize=_SNAPSHOT_QUEUE_LIMIT)
_snapshot_thread = None
_snapshot_lock = Lock()
_snapshot_stopping = False


def _finish_queued_jobs(error):
    while True:
        try:
            future, _ = _snapshot_jobs.get_nowait()
        except Empty:
            return
        try:
            if future.set_running_or_notify_cancel():
                future.set_exception(error)
        finally:
            _snapshot_jobs.task_done()


def _snapshot_worker():
    global _snapshot_thread, _snapshot_stopping
    browser = None
    failure = None
    try:
        with sync_playwright() as playwright:
            try:
                while True:
                    with _snapshot_lock:
                        stopping = _snapshot_stopping
                    if stopping and _snapshot_jobs.empty():
                        break
                    try:
                        future, args = _snapshot_jobs.get(timeout=0.1)
                    except Empty:
                        continue
                    try:
                        if not future.set_running_or_notify_cancel():
                            continue
                        if browser is None or not browser.is_connected():
                            if browser is not None:
                                try:
                                    browser.close()
                                except PlaywrightError:
                                    pass
                            browser = _launch_browser(playwright)
                        future.set_result(_render_with_browser(browser, *args))
                    except BaseException as error:
                        if not future.done():
                            future.set_exception(error)
                        if browser is not None and not browser.is_connected():
                            browser = None
                    finally:
                        _snapshot_jobs.task_done()
            finally:
                if browser is not None and browser.is_connected():
                    try:
                        browser.close()
                    except PlaywrightError:
                        pass
    except BaseException as error:
        failure = error
    finally:
        with _snapshot_lock:
            if failure is not None:
                _finish_queued_jobs(failure)
            if _snapshot_thread is current_thread():
                _snapshot_thread = None
                _snapshot_stopping = False


def render_comment_snapshot(url, page_index=0, region=None) -> bytes:
    _validate_render_request(url, "png", page_index, region)
    global _snapshot_thread
    future = Future()
    with _snapshot_lock:
        if _snapshot_stopping:
            raise RuntimeError("Comment snapshot renderer is stopping")
        if _snapshot_thread is None or not _snapshot_thread.is_alive():
            _snapshot_thread = Thread(target=_snapshot_worker, name="comment-snapshot-renderer", daemon=True)
            _snapshot_thread.start()
        try:
            _snapshot_jobs.put_nowait((future, (url, "png", page_index, region)))
        except Full as error:
            raise RuntimeError("Comment snapshot renderer is busy") from error
    try:
        return future.result(timeout=_SNAPSHOT_JOB_TIMEOUT)
    except FutureTimeoutError as error:
        future.cancel()
        raise RuntimeError("Comment snapshot rendering timed out") from error


def shutdown_comment_snapshot_renderer():
    global _snapshot_stopping
    with _snapshot_lock:
        thread = _snapshot_thread
        if thread is None or not thread.is_alive():
            return
        _snapshot_stopping = True
    thread.join(timeout=15)


atexit.register(shutdown_comment_snapshot_renderer)

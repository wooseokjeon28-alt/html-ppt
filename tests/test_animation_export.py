"""Focused source contracts for deterministic, script-free animation export."""

import inspect
import unittest

import render_exports


class AnimationExportContracts(unittest.TestCase):
    def test_clean_page_copies_authored_motion_to_visible_crop_clone(self):
        source = inspect.getsource(render_exports._clean_page)
        self.assertIn("document.querySelectorAll('.image-style-frame')", source)
        self.assertIn("sourceImages.get(id)", source)
        self.assertIn("animation-name", source)
        self.assertIn("clone.style.setProperty(property, value, 'important')", source)

    def test_raster_and_pdf_settle_only_authored_page_motion(self):
        source = inspect.getsource(render_exports._clean_page)
        self.assertIn("page.getAnimations({subtree:true})", source)
        self.assertIn("element.closest?.(projection)", source)
        self.assertIn("frame.removeAttribute('data-nai-export-motion')", source)
        self.assertNotIn("effect.effect.updateTiming", source)
        self.assertIn("effect.finish()", source)
        self.assertIn("effect.currentTime = 0; effect.pause()", source)
        self.assertIn("if (!staticHtml)", source)

    def test_static_html_keeps_css_keyframes_and_adds_no_script(self):
        source = inspect.getsource(render_exports._static_html)
        self.assertIn("link.replaceWith(style)", source)
        self.assertIn("if (allowed.has(property) && typeof value === 'string')", source)
        self.assertIn("delete frame.dataset.naiExportMotion", source)
        self.assertIn("document.documentElement.outerHTML", source)
        self.assertNotIn("createElement('script')", source)


if __name__ == "__main__":
    unittest.main()

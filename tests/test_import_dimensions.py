import re
import unittest

from workspace_store import sanitize_html


class PlainHtmlDimensionImportTests(unittest.TestCase):
    def generated_slide(self, source):
        html = sanitize_html(source)
        return html, re.search(r'<section class="slide editor-generated-slide"[^>]*>', html).group(0)

    def test_body_pixel_dimensions_move_to_generated_slide_only(self):
        html, slide = self.generated_slide(
            '<body id="source" class="paper" data-note="keep?" '
            'onclick="run()" style="width:1080px;height:3000px;color:red">'
            '<h1>Imported</h1></body>'
        )
        self.assertIn('style="width:1080px;height:3000px"', slide)
        self.assertNotIn('id="source"', html)
        self.assertNotIn('class="paper"', html)
        self.assertNotIn('data-note', html)
        self.assertNotIn('onclick', html)
        self.assertNotIn('color:red', html)

    def test_width_only_dimension_is_preserved(self):
        _, slide = self.generated_slide('<body style="width:1080px"><p>Slide</p></body>')
        self.assertIn('style="width:1080px"', slide)

    def test_numeric_mm_dimensions_are_preserved(self):
        _, slide = self.generated_slide('<body style="height:297mm;width:210.5mm"><p>Slide</p></body>')
        self.assertIn('style="width:210.5mm;height:297mm"', slide)

    def test_only_safe_dimension_declarations_survive_malicious_values(self):
        _, slide = self.generated_slide(
            '<body style="width:calc(100%);height:3000px;'
            'background:expression(alert(1));color:red;max-width:500px">'
            '<p>Slide</p></body>'
        )
        self.assertIn('style="height:3000px"', slide)
        self.assertNotIn('calc(', slide)
        self.assertNotIn('expression(', slide)
        self.assertNotIn('background', slide)
        self.assertNotIn('max-width', slide)

    def test_invalid_dimensions_do_not_create_a_slide_style(self):
        _, slide = self.generated_slide(
            '<body style="width:expression(alert(1));height:100vh"><p>Slide</p></body>'
        )
        self.assertNotIn('style=', slide)

    def test_authored_slide_does_not_receive_body_dimensions(self):
        html = sanitize_html('<body style="width:1080px;height:3000px"><section class="slide">Authored</section></body>')
        slide = re.search(r'<section class="slide"[^>]*>', html).group(0)
        self.assertNotIn('width:1080px', slide)
        self.assertNotIn('height:3000px', slide)


if __name__ == "__main__":
    unittest.main()

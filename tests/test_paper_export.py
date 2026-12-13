import struct
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlsplit
import unittest

from render_exports import _pdf_page_rule, render_document


class PdfPaperSizeTests(unittest.TestCase):
    def test_measured_portrait_a4_uses_exact_physical_dimensions(self):
        self.assertEqual(
            _pdf_page_rule({"width": 794, "height": 1123}),
            "@page{size:210mm 297mm;margin:0}",
        )

    def test_measured_landscape_a4_keeps_its_orientation(self):
        self.assertEqual(
            _pdf_page_rule({"width": 1123, "height": 794}),
            "@page{size:297mm 210mm;margin:0}",
        )

    def test_arbitrary_tall_sheet_keeps_its_measured_pixel_size(self):
        self.assertEqual(
            _pdf_page_rule({"width": 960, "height": 3840}),
            "@page{size:960px 3840px;margin:0}",
        )

    def test_near_a4_custom_size_is_not_snapped_to_a4(self):
        self.assertEqual(
            _pdf_page_rule({"width": 793, "height": 1122}),
            "@page{size:793px 1122px;margin:0}",
        )

    def test_mixed_pdf_rules_assign_a_named_size_to_each_page(self):
        from render_exports import _pdf_page_rules

        rules = _pdf_page_rules([
            {"width": 794, "height": 1123},
            {"width": 960, "height": 3840},
            {"width": 1123, "height": 794},
        ])
        self.assertIn('.page[data-nai-export-page="0"]{page:nai-export-page-0}', rules)
        self.assertIn("@page nai-export-page-0{size:210mm 297mm;margin:0}", rules)
        self.assertIn("@page nai-export-page-1{size:960px 3840px;margin:0}", rules)
        self.assertIn("@page nai-export-page-2{size:297mm 210mm;margin:0}", rules)


def _jpeg_dimensions(data):
    index = 2
    frame_markers = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}
    while index < len(data):
        if data[index] != 0xFF:
            raise ValueError("Invalid JPEG marker")
        while data[index] == 0xFF:
            index += 1
        marker = data[index]
        index += 1
        if marker in {0xD8, 0xD9} or 0xD0 <= marker <= 0xD7:
            continue
        length = int.from_bytes(data[index:index + 2], "big")
        if marker in frame_markers:
            height, width = struct.unpack(">HH", data[index + 3:index + 7])
            return width, height
        index += length
    raise ValueError("JPEG has no frame dimensions")


class RasterExportDimensionsTests(unittest.TestCase):
    sizes = {
        "00000000-0000-0000-0000-000000000001": (971, 1800),
        "00000000-0000-0000-0000-000000000002": (1123, 794),
    }
    mixed_id = "00000000-0000-0000-0000-000000000003"
    too_large_id = "00000000-0000-0000-0000-000000000004"
    mixed_sizes = ((794, 1123), (960, 3840), (1123, 794))

    @classmethod
    def setUpClass(cls):
        sizes = cls.sizes

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                ident = urlsplit(self.path).path.split("/")[2]
                page_sizes = cls.mixed_sizes if ident in {cls.mixed_id, cls.too_large_id} else (sizes[ident],)
                slides = "".join(
                    f'<div class="page"><section class="slide" style="width:{width}px;height:{height}px;background:#fff"></section></div>'
                    for width, height in page_sizes
                )
                document = (
                    '<!doctype html><html><head><style>'
                    'html,body{margin:0}.deck{display:block}.page{margin:auto}'
                    '</style></head><body><main class="deck">'
                    f'{slides}'
                    '</main></body></html>'
                ).encode()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(document)))
                self.end_headers()
                self.wfile.write(document)

            def log_message(self, *_args):
                pass

        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def export_url(self, ident):
        return f"{self.base_url}/documents/{ident}/view"

    def test_pdf_uses_each_page_size_in_a_mixed_three_page_document(self):
        data = render_document(self.export_url(self.mixed_id), "pdf")
        boxes = [tuple(map(float, match)) for match in re.findall(
            rb"/MediaBox\s*\[\s*([-+\d.]+)\s+([-+\d.]+)\s+([-+\d.]+)\s+([-+\d.]+)\s*\]",
            data,
        )]
        self.assertEqual(len(boxes), 3)
        expected = ((595.28, 841.89), (720, 2880), (841.89, 595.28))
        for box, (width, height) in zip(boxes, expected):
            self.assertAlmostEqual(box[2] - box[0], width, delta=0.5)
            self.assertAlmostEqual(box[3] - box[1], height, delta=0.5)

    def test_raster_exports_use_the_requested_page_size(self):
        for output_format in ("png", "jpeg"):
            with self.subTest(output_format=output_format):
                data = render_document(self.export_url(self.mixed_id), output_format, page_index=2)
                dimensions = struct.unpack(">II", data[16:24]) if output_format == "png" else _jpeg_dimensions(data)
                self.assertEqual(dimensions, self.mixed_sizes[2])

    def test_static_html_preserves_each_page_dimensions(self):
        html = render_document(self.export_url(self.mixed_id), "html").decode("utf-8")
        for width, height in self.mixed_sizes:
            self.assertIn(f"--nai-export-page-width: {width}px", html)
            self.assertIn(f"--nai-export-page-height: {height}px", html)

    def test_pdf_checks_export_limit_on_every_page(self):
        self.__class__.mixed_sizes = ((794, 1123), (5001, 100), (1123, 794))
        try:
            with self.assertRaisesRegex(RuntimeError, "5,000 px / 25 megapixel"):
                render_document(self.export_url(self.too_large_id), "pdf")
        finally:
            self.__class__.mixed_sizes = ((794, 1123), (960, 3840), (1123, 794))

    def test_png_and_jpeg_keep_fractionally_centered_slide_dimensions(self):
        for ident, expected in self.sizes.items():
            for output_format in ("png", "jpeg"):
                with self.subTest(ident=ident, output_format=output_format):
                    data = render_document(self.export_url(ident), output_format)
                    dimensions = struct.unpack(">II", data[16:24]) if output_format == "png" else _jpeg_dimensions(data)
                    self.assertEqual(dimensions, expected)

    def test_png_region_still_uses_slide_relative_dimensions(self):
        ident = "00000000-0000-0000-0000-000000000001"
        data = render_document(
            self.export_url(ident), "png", region={"x": 10, "y": 20, "width": 100, "height": 150}
        )
        self.assertEqual(struct.unpack(">II", data[16:24]), (100, 150))


if __name__ == "__main__":
    unittest.main()

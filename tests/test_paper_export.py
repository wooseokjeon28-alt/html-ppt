import struct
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

    @classmethod
    def setUpClass(cls):
        sizes = cls.sizes

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                ident = urlsplit(self.path).path.split("/")[2]
                width, height = sizes[ident]
                document = (
                    '<!doctype html><html><head><style>'
                    'html,body{margin:0}.deck{display:block}.page{margin:auto}'
                    '</style></head><body><main class="deck">'
                    f'<div class="page"><section class="slide" style="width:{width}px;height:{height}px;background:#fff"></section></div>'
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

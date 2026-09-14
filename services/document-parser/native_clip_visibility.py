"""Conservative native-text repair in a disposable PDFium page representation.

Only fill-only text objects wholly outside a clipping path's enclosing box
qualify. Curves use the enclosing control-point box (a superset of the curve),
and a one-point margin protects boundary glyphs. No string deduplication occurs.
The input bytes remain authoritative; a changed page is usable only after its
geometry and rendered pixels have been verified unchanged. Never serialize the
mutated PDF: content regeneration can change unrelated visible drawing.
"""
import ctypes
import hashlib
import math

import pypdfium2 as pdfium

POLICY = "native-clip-visibility-v2"


def enclosing_clip_boxes(obj):
    clip = pdfium.raw.FPDFPageObj_GetClipPath(obj)
    if not clip:
        return []
    boxes = []
    for index in range(pdfium.raw.FPDFClipPath_CountPaths(clip)):
        count = pdfium.raw.FPDFClipPath_CountPathSegments(clip, index)
        if not 0 < count <= 10000:
            continue
        points = []
        for number in range(count):
            segment = pdfium.raw.FPDFClipPath_GetPathSegment(clip, index, number)
            x, y = ctypes.c_float(), ctypes.c_float()
            if not segment or not pdfium.raw.FPDFPathSegment_GetPoint(segment, x, y):
                points = []
                break
            if not all(math.isfinite(v) for v in (x.value, y.value)):
                points = []
                break
            points.append((x.value, y.value))
        if points:
            boxes.append((min(x for x, y in points), min(y for x, y in points),
                          max(x for x, y in points), max(y for x, y in points)))
    return boxes


def invisible_text_bounds(obj):
    if obj.type != pdfium.raw.FPDF_PAGEOBJ_TEXT or obj.level == 0:
        return None
    # Clipping text modes change later drawing, and strokes can expand bounds.
    if pdfium.raw.FPDFTextObj_GetTextRenderMode(obj) != 0:
        return None
    bounds = obj.get_bounds()
    if not all(math.isfinite(v) for v in bounds) or bounds[0] > bounds[2] or bounds[1] > bounds[3]:
        return None
    current = obj
    while current is not None:
        for box in enclosing_clip_boxes(current):
            if (bounds[2] < box[0] - 1 or bounds[0] > box[2] + 1 or
                    bounds[3] < box[1] - 1 or bounds[1] > box[3] + 1):
                return {"bounds": bounds, "clipEnclosure": box, "level": obj.level,
                        "clipLevel": current.level}
        current = current.container
        if current is not None:
            a, b, c, d, e, f = current.get_matrix().get()
            points = [(a*x+c*y+e, b*x+d*y+f) for x in (bounds[0], bounds[2]) for y in (bounds[1], bounds[3])]
            bounds = (min(x for x,y in points), min(y for x,y in points), max(x for x,y in points), max(y for x,y in points))
    return None


def page_fingerprint(page, scale=2):
    bitmap = page.render(scale=scale)
    try:
        image = bitmap.to_pil()
        return {"size": page.get_size(), "rotation": page.get_rotation(),
                "cropBox": page.get_cropbox(), "pixels": image.size,
                "sha256": hashlib.sha256(image.tobytes()).hexdigest()}
    finally:
        bitmap.close()


def repair_page(page):
    """Caller owns the page and must discard it if validation raises."""
    candidates, removed = [], []
    for ordinal, obj in enumerate(page.get_objects(max_depth=16)):
        if ordinal > 200000:
            raise ValueError("Visibility repair object limit exceeded")
        evidence = invisible_text_bounds(obj)
        if evidence:
            candidates.append(obj)
            removed.append({"objectOrdinal": ordinal, **evidence})
    if not candidates:
        return {"policy": POLICY, "state": "unchanged", "removed": []}
    before = page_fingerprint(page)
    for obj in candidates:
        page.remove_obj(obj)
        obj.close()
    if page_fingerprint(page) != before:
        raise ValueError("Native clipping repair changed visible page pixels")
    return {"policy": POLICY, "state": "verified", "removed": removed,
            "renderScale": 2, "pageRendering": before}


def visible_word_runs(page):
    """Keep inter-column spaces; PDFium rectangle extraction can merge a row."""
    textpage = page.get_textpage()
    runs, characters, boxes = [], [], []
    def flush():
        if characters:
            runs.append((''.join(characters), (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))))
            characters.clear(); boxes.clear()
    try:
        if textpage.count_chars() > 200000:
            raise ValueError('Native word count exceeds limit')
        for index in range(textpage.count_chars()):
            codepoint = pdfium.raw.FPDFText_GetUnicode(textpage, index)
            char = chr(codepoint) if 0 < codepoint <= 0x10ffff else '\ufffd'
            if char.isspace():
                flush(); continue
            box = textpage.get_charbox(index)
            if not all(math.isfinite(v) for v in box):
                raise ValueError('Invalid native character geometry')
            if boxes:
                previous = boxes[-1]
                height = max(previous[3]-previous[1], box[3]-box[1], 1)
                if box[0]-previous[2] > height*.5 or previous[0]-box[2] > height*.5 or abs(box[1]-previous[1]) > height*.6:
                    flush()
            characters.append(char); boxes.append(box)
        flush()
        return runs
    finally:
        textpage.close()


def make_backend():
    """Use the existing Docling backend except on verified affected pages."""
    from docling.backend.docling_parse_backend import ThreadedDoclingParseDocumentBackend
    from docling.backend.pypdfium2_backend import PyPdfiumPageBackend
    from docling.backend.pypdfium2_backend import _rect_to_display_frame
    from docling_core.types.doc import BoundingBox, CoordOrigin
    from docling_core.types.doc.page import BoundingRectangle, TextCell
    from docling.utils.locks import pypdfium2_lock

    class VisibleWordPage(PyPdfiumPageBackend):
        def _compute_text_cells(self):
            size = self.get_size()
            with pypdfium2_lock:
                page = self._require_page()
                return [TextCell(index=i,text=text,orig=text,from_ocr=False,
                    rect=BoundingRectangle.from_bounding_box(BoundingBox.from_tuple(
                        _rect_to_display_frame(bounds,page.get_rotation(),size),CoordOrigin.BOTTOMLEFT)).to_top_left_origin(size.height))
                    for i,(text,bounds) in enumerate(visible_word_runs(page))]

    class ClipAwareDoclingBackend(ThreadedDoclingParseDocumentBackend):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.visibility_repairs = {}
            password = self.options.password.get_secret_value() if self.options.password else None
            with pypdfium2_lock:
                self._visibility_pdf = pdfium.PdfDocument(self.path_or_stream, password=password)

        def _visible_page(self, original):
            page_no = original.page_no - 1
            candidate = None
            try:
                with pypdfium2_lock:
                    candidate = VisibleWordPage(self._visibility_pdf, self.document_hash, page_no)
                    receipt = repair_page(candidate._require_page())
            except Exception:
                if candidate is not None:
                    candidate.unload()
                raise
            if receipt["state"] == "verified":
                self.visibility_repairs[page_no + 1] = {"pageNumber": page_no + 1, **receipt}
                # Preserve the existing renderer and line/bitmap geometry; only
                # native text cells come from the verified disposable page.
                for name in ['get_page_image','get_bitmap_rects','get_shape_lines','get_connected_shape_bounding_boxes','has_content_in']:
                    setattr(candidate,name,getattr(original,name))
                return candidate
            candidate.unload()
            return original

        def iter_pages(self):
            for original in super().iter_pages():
                try:
                    yield self._visible_page(original)
                except Exception:
                    original.unload()
                    raise

        def unload(self):
            try:
                super().unload()
            finally:
                with pypdfium2_lock:
                    if getattr(self, '_visibility_pdf', None) is not None:
                        self._visibility_pdf.close()
                        self._visibility_pdf = None

    return ClipAwareDoclingBackend


if __name__ == '__main__':
    import argparse
    import importlib.metadata
    import json
    from contextlib import closing
    from pathlib import Path
    parser = argparse.ArgumentParser(description='Audit native clipping on local PDF bytes without changing files or publishing parsing results.')
    parser.add_argument('sources', nargs='+', type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    results = []
    for source in args.sources:
        data = source.read_bytes()
        item = {'source': str(source.resolve()), 'sourceSha256': hashlib.sha256(data).hexdigest(), 'pages': []}
        with pdfium.PdfDocument(data) as pdf:
            if len(pdf) > 200:
                raise ValueError('Visibility audit page limit exceeded')
            for index in range(len(pdf)):
                with closing(pdf[index]) as page:
                    receipt = repair_page(page)
                    item['pages'].append({'pageNumber': index+1, **receipt})
        if hashlib.sha256(source.read_bytes()).hexdigest() != item['sourceSha256']:
            raise ValueError('Source changed during audit')
        results.append(item)
    report = {'policy': POLICY, 'pdfium': str(pdfium.PDFIUM_INFO), 'pypdfium2': importlib.metadata.version('pypdfium2'), 'documents': results}
    with args.output.open('x') as output:
        json.dump(report, output)
    print(json.dumps({'report': str(args.output), 'documents': len(results), 'pages': sum(len(r['pages']) for r in results), 'repairedPages': sum(p['state']=='verified' for r in results for p in r['pages']), 'removedObjects': sum(len(p['removed']) for r in results for p in r['pages'])}))

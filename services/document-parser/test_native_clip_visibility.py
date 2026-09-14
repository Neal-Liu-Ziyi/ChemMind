import unittest
from contextlib import closing
from io import BytesIO
from unittest.mock import patch

import pypdfium2 as pdfium
from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject, ArrayObject, NumberObject

from native_clip_visibility import repair_page, visible_word_runs


def fixture(nested=False, mode=0, columns=False):
    writer = PdfWriter(); page = writer.add_blank_page(width=300, height=300)
    font = DictionaryObject({NameObject('/Type'): NameObject('/Font'), NameObject('/Subtype'): NameObject('/Type1'), NameObject('/BaseFont'): NameObject('/Helvetica')})
    resources = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): font})})
    form = DecodedStreamObject()
    label = '[(Left) -1500 (Right)] TJ' if columns else '(Visible) Tj'
    form.set_data(('BT /F1 8 Tf 1 0 0 1 5 10 Tm '+label+' ET\nBT /F1 12 Tf %d Tr 1 0 0 1 100 150 Tm (Hidden) Tj ET' % mode).encode())
    form.update({NameObject('/Type'): NameObject('/XObject'), NameObject('/Subtype'): NameObject('/Form'), NameObject('/BBox'): ArrayObject([NumberObject(v) for v in [0, 0, 250 if nested else 50, 250 if nested else 50]]), NameObject('/Resources'): resources})
    if nested:
        outer = DecodedStreamObject(); outer.set_data(b'/Child Do')
        outer.update({NameObject('/Type'): NameObject('/XObject'), NameObject('/Subtype'): NameObject('/Form'), NameObject('/BBox'): ArrayObject([NumberObject(v) for v in [0, 0, 50, 50]]), NameObject('/Resources'): DictionaryObject({NameObject('/XObject'): DictionaryObject({NameObject('/Child'): writer._add_object(form)})})})
        form = outer
    page[NameObject('/Resources')] = DictionaryObject({NameObject('/XObject'): DictionaryObject({NameObject('/Fm'): writer._add_object(form)})})
    content = DecodedStreamObject(); content.set_data(b'/Fm Do q 0 1 -1 0 200 0 cm /Fm Do Q')
    page[NameObject('/Contents')] = writer._add_object(content)
    stream = BytesIO(); writer.write(stream)
    return stream.getvalue()


class NativeClipVisibilityTest(unittest.TestCase):
    def test_glyph_geometry_keeps_adjacent_columns_separate(self):
        with pdfium.PdfDocument(fixture(columns=True)) as doc, closing(doc[0]) as page:
            repair_page(page)
            runs = visible_word_runs(page)
            self.assertTrue(any(text == 'Left' for text, box in runs))
            self.assertTrue(any(text == 'Right' for text, box in runs))
            self.assertFalse(any('LeftRight' in text for text, box in runs))

    def test_clip_removes_hidden_text_and_preserves_two_visible_rotated_instances(self):
        for nested in [False, True]:
            with self.subTest(nested=nested), pdfium.PdfDocument(fixture(nested)) as doc, closing(doc[0]) as page:
                result = repair_page(page)
                self.assertEqual(result['state'], 'verified')
                self.assertEqual(len(result['removed']), 2)
                with closing(page.get_textpage()) as text:
                    content = text.get_text_bounded()
                self.assertNotIn('Hidden', content)
                self.assertEqual(content.count('Visible'), 2)

    def test_stroked_text_is_retained(self):
        with pdfium.PdfDocument(fixture(mode=1)) as doc, closing(doc[0]) as page:
            self.assertEqual(repair_page(page)['state'], 'unchanged')

    def test_wrong_visibility_decision_cannot_pass_pixel_check(self):
        with pdfium.PdfDocument(fixture()) as doc, closing(doc[0]) as page:
            with patch('native_clip_visibility.invisible_text_bounds', side_effect=lambda o: {'test': True} if o.type == pdfium.raw.FPDF_PAGEOBJ_TEXT else None):
                with self.assertRaisesRegex(ValueError, 'visible page pixels'):
                    repair_page(page)


if __name__ == '__main__':
    unittest.main()

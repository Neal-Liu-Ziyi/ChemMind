import unittest
from io import BytesIO

from pypdf import PdfReader, PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject, ArrayObject, NumberObject

from native_text_audit import inspect_page


class NativeTextAuditTest(unittest.TestCase):
    def test_blank_page_has_no_forms(self):
        writer = PdfWriter(); writer.add_blank_page(width=100, height=100)
        stream = BytesIO(); writer.write(stream)
        self.assertEqual(inspect_page(PdfReader(stream), 1)['forms'], [])

    def test_cropped_forms_retain_hidden_text_without_authorizing_deduplication(self):
        writer = PdfWriter()
        page = writer.add_blank_page(width=300, height=300)
        font = DictionaryObject({NameObject('/Type'): NameObject('/Font'),
                                 NameObject('/Subtype'): NameObject('/Type1'),
                                 NameObject('/BaseFont'): NameObject('/Helvetica')})
        resources = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): font})})
        form = DecodedStreamObject()
        form.set_data(b'BT /F1 12 Tf 1 0 0 1 10 10 Tm (Visible label) Tj ET\nBT /F1 12 Tf 1 0 0 1 10 150 Tm (Recovery paragraph) Tj ET')
        form.update({NameObject('/Type'): NameObject('/XObject'), NameObject('/Subtype'): NameObject('/Form'),
                     NameObject('/BBox'): ArrayObject([NumberObject(v) for v in [0, 0, 80, 30]]),
                     NameObject('/Resources'): resources})
        resources = DictionaryObject({**resources, NameObject('/XObject'): DictionaryObject({NameObject('/Fm'): writer._add_object(form)})})
        page[NameObject('/Resources')] = resources
        content = DecodedStreamObject()
        content.set_data(b'/Fm Do q 1 0 0 1 100 0 cm /Fm Do Q\nBT /F1 12 Tf 1 0 0 1 10 220 Tm (Recovery paragraph) Tj ET')
        page[NameObject('/Contents')] = writer._add_object(content)
        stream = BytesIO(); writer.write(stream)
        before = stream.getvalue(); reader = PdfReader(BytesIO(before))
        result = inspect_page(reader, 1, 'Recovery paragraph')
        self.assertEqual(result['phraseOccurrences'], 3)
        self.assertEqual(len(result['forms']), 1)  # Resources are not invocations.
        self.assertEqual(result['forms'][0]['phraseOccurrences'], 1)
        self.assertEqual(result['forms'][0]['originsOutsideFormBox'], 1)
        self.assertEqual(inspect_page(reader, 1, 'Visible label')['phraseOccurrences'], 2)
        self.assertEqual(stream.getvalue(), before)
        with self.assertRaises(ValueError):
            inspect_page(reader, 0)


if __name__ == '__main__':
    unittest.main()

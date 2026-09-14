"""Read-only diagnostics for text embedded in cropped PDF Form XObjects.

Counts describe the native content stream, not visible or scientifically verified
text. In particular, text origins are not glyph bounds: they cannot authorize
deletion, OCR replacement, or a claim that a whole string is clipped.
"""
import argparse
import hashlib
import json
from pathlib import Path

from pypdf import PdfReader
from pypdf._page import PageObject
from pypdf.generic import NameObject, RectangleObject, ContentStream


def normalized(text):
    return " ".join(text.split())


def inspect_page(reader, page_number, phrase=""):
    if not 1 <= page_number <= len(reader.pages):
        raise ValueError("Page number is outside the document")
    page = reader.pages[page_number - 1]
    needle = normalized(phrase)
    forms = []

    def visit(resources, content, ancestry=()):
        if len(ancestry) > 16:
            raise ValueError("Form nesting exceeds diagnostic limit")
        used = {str(args[0]) for args, operator in (content.operations if content is not None else []) if operator == b"Do"}
        for name, reference in resources.get("/XObject", {}).items():
            if str(name) not in used:
                continue  # Shared resource dictionaries can contain unused forms.
            form = reference.get_object()
            if form.get("/Subtype") != "/Form":
                continue
            identity = (getattr(reference, "idnum", None), id(form))
            if identity in ancestry:
                raise ValueError("Cyclic Form resources")
            box = [float(v) for v in form["/BBox"]]
            # Extract each resource in its own coordinate system; do not mutate
            # the original page, stream, or resource dictionary.
            isolated = PageObject()
            isolated[NameObject("/MediaBox")] = RectangleObject(box)
            isolated[NameObject("/Resources")] = form.get("/Resources", resources)
            isolated[NameObject("/Contents")] = form
            fragments = []

            def observe(text, cm, tm, font, size):
                if not text.strip():
                    return
                x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]
                y = tm[4] * cm[1] + tm[5] * cm[3] + cm[5]
                fragments.append(not (box[0] <= x <= box[2] and box[1] <= y <= box[3]))

            text = normalized(isolated.extract_text(visitor_text=observe))
            forms.append({
                "resource": str(name), "depth": len(ancestry), "bbox": box,
                "streamSha256": hashlib.sha256(form.get_data()).hexdigest(),
                "nativeCharacters": len(text),
                "phraseOccurrences": text.count(needle) if needle else None,
                "textFragments": len(fragments),
                "originsOutsideFormBox": sum(fragments),
            })
            if len(forms) > 2000:
                raise ValueError("Form resource count exceeds diagnostic limit")
            visit(form.get("/Resources", resources), ContentStream(form, reader), (*ancestry, identity))

    visit(page.get("/Resources", {}), page.get_contents())
    text = normalized(page.extract_text())
    return {
        "pageNumber": page_number, "nativeCharacters": len(text),
        "phraseOccurrences": text.count(needle) if needle else None,
        "forms": forms,
        "scope": "Resource inventory, not invocation count or glyph visibility. Outside origins are diagnostic only; no text is removed.",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--page", type=int, required=True)
    parser.add_argument("--phrase", default="")
    args = parser.parse_args()
    source = args.source.read_bytes()
    from io import BytesIO
    report = inspect_page(PdfReader(BytesIO(source)), args.page, args.phrase)
    print(json.dumps({"version": "native-form-text-audit-v1",
                      "sourceSha256": hashlib.sha256(source).hexdigest(),
                      **report}, ensure_ascii=False))

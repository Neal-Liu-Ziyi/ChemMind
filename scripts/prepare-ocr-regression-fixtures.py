"""Freeze image-only pages of two local papers for OCR workflow regression.

Uses the shared project Python, reportlab, pypdf and installed Poppler. These
are rasterized development fixtures, not independently held-out physical scans.
Usage: python scripts/prepare-ocr-regression-fixtures.py SOURCES_JSON OUTPUT_DIR
"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

from pypdf import PdfReader
from reportlab.pdfgen import canvas


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    config_path, output_path = map(Path, sys.argv[1:])
    definitions = json.loads(config_path.read_text())
    if len(definitions) != 2:
        raise ValueError('Exactly two distinct paper pages are required')
    # Refuse overwrite: each receipt belongs to one frozen preparation.
    output_path.mkdir(parents=True, exist_ok=False)
    fixtures = []
    for i, definition in enumerate(definitions):
        source = Path(definition['source']).resolve()
        reader = PdfReader(source)
        page_number = definition['page']
        page = reader.pages[page_number - 1]
        text = ' '.join(page.extract_text().split()).lower()
        for term in definition['expectedTerms']:
            if term.lower() not in text:
                raise ValueError(f'Expected term absent from source page: {term}')
        width, height = float(page.mediabox.width), float(page.mediabox.height)
        pdf_path = output_path / f'paper-{i + 1}-image-only.pdf'
        with tempfile.TemporaryDirectory(prefix='auto-r-ocr-raster-') as scratch:
            image_base = Path(scratch) / 'page'
            subprocess.run(['pdftoppm', '-f', str(page_number), '-l', str(page_number),
                            '-r', '180', '-singlefile', '-png', str(source), str(image_base)],
                           check=True, timeout=120, capture_output=True)
            image_path = image_base.with_suffix('.png')
            document = canvas.Canvas(str(pdf_path), pagesize=(width, height), invariant=1)
            document.setTitle(definition['title'] + ' (rasterized regression page)')
            document.drawImage(str(image_path), 0, 0, width=width, height=height)
            document.showPage()
            document.save()
        frozen = PdfReader(pdf_path)
        if len(frozen.pages) != 1 or frozen.pages[0].extract_text().strip():
            raise ValueError('Fixture must be a single image-only page')
        fixtures.append({**definition, 'source': str(source), 'sourceSha256': digest(source),
                         'path': str(pdf_path.resolve()), 'sha256': digest(pdf_path)})
    if len({f['sourceSha256'] for f in fixtures}) != 2:
        raise ValueError('Use two distinct source documents')
    receipt = {'version': 1, 'kind': 'rasterized-paper-regression', 'dpi': 180,
               'independentScanQualityValidated': False, 'fixtures': fixtures}
    manifest = output_path / 'manifest.json'
    manifest.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
    print(manifest.resolve())


if __name__ == '__main__':
    main()

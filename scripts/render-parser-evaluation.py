"""Render the manifest's selected original pages for visual parser evaluation."""
import argparse
import json
from pathlib import Path
import pypdfium2 as pdfium

parser = argparse.ArgumentParser()
parser.add_argument("manifest", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
for case in json.loads(args.manifest.read_text())["cases"]:
    out = args.output / "original-pages" / case["id"]
    out.mkdir(parents=True, exist_ok=True)
    doc = pdfium.PdfDocument(case["path"])
    for number in range(case["pages"][0], case["pages"][1] + 1):
        page = doc[number - 1]
        page.render(scale=1.8).to_pil().save(out / f"page-{number}.png")
        page.close()
    doc.close()

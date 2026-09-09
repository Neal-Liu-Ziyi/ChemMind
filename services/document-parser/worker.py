"""Local Docling conversion. No document network service or scientific inference."""
import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import sys

def progress(phase, completed_pages=None, total_pages=None):
    print(json.dumps({"type": "progress", "phase": phase, "completedPages": completed_pages, "totalPages": total_pages}), flush=True)

parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
if Path(sys.prefix).name != "autoresearch" or sys.version_info[:2] != (3, 11):
    raise SystemExit("Use the shared autoresearch Python 3.11 runtime")
for package, expected in [("docling", "2.126.0"), ("docling-ibm-models", "4.0.2")]:
    if importlib.metadata.version(package) != expected:
        raise SystemExit("Parser profile version mismatch: " + package)
from docling.datamodel.base_models import InputFormat
from docling.datamodel.pipeline_options import PdfPipelineOptions, AcceleratorOptions, AcceleratorDevice
from docling.document_converter import DocumentConverter, PdfFormatOption
import pypdfium2 as pdfium

args.output.mkdir(parents=True, exist_ok=True)
progress("parsing")
options = PdfPipelineOptions()
options.do_ocr = False
options.do_table_structure = True
options.do_formula_enrichment = True
options.generate_picture_images = False
options.enable_remote_services = False
options.accelerator_options = AcceleratorOptions(num_threads=4, device=AcceleratorDevice.CPU)
source = args.source.resolve()
result = DocumentConverter(format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)}).convert(source, max_num_pages=200)
if str(result.status) != "ConversionStatus.SUCCESS":
    raise RuntimeError("Incomplete document conversion: " + str(result.status))
document = result.document.export_to_dict()
# Native geometry is retained; images are separate hashed assets, never base64 JSON.
for collection in ["pictures", "tables"]:
    for item in document.get(collection, []):
        item.pop("image", None)
for page in document.get("pages", {}).values():
    page.pop("image", None)
assets, geometry = [], []
pdf = pdfium.PdfDocument(source)
progress("extracting-regions", 0, len(pdf))
try:
    for index in range(len(pdf)):
        page = pdf[index]
        width, height = page.get_size()
        geometry.append({"pageNumber": index+1, "width": width, "height": height,
                         "cropBox": list(page.get_cropbox()), "rotation": page.get_rotation()})
        targets = [item for collection in ["pictures", "tables", "texts"] for item in document.get(collection, [])
                   if item.get("label") in ["picture", "table", "formula"]]
        image = None
        for item in targets:
            for prov in item.get("prov", []):
                if prov["page_no"] != index+1:
                    continue
                if page.get_rotation():
                    continue  # no precise crop claim before rotation adapter validation
                dims = document["pages"][str(index+1)]["size"]
                box = prov["bbox"]
                bottom = box["coord_origin"] == "BOTTOMLEFT"
                bbox = [box["l"]/dims["width"], (dims["height"]-box["t"] if bottom else box["t"])/dims["height"],
                        box["r"]/dims["width"], (dims["height"]-box["b"] if bottom else box["b"])/dims["height"]]
                if not (0 <= bbox[0] < bbox[2] <= 1 and 0 <= bbox[1] < bbox[3] <= 1):
                    continue
                if image is None:
                    image = page.render(scale=2).to_pil()
                filename = "asset-%d.png" % len(assets)
                crop = image.crop(tuple(round(value * (image.width if i%2==0 else image.height)) for i,value in enumerate(bbox)))
                crop.save(args.output / filename)
                assets.append({"sourceRef": item["self_ref"], "filename": filename, "pageNumber": index+1, "bbox": bbox,
                               "width": crop.width, "height": crop.height, "sha256": hashlib.sha256((args.output / filename).read_bytes()).hexdigest()})
        page.close()
        progress("extracting-regions", index+1, len(pdf))
finally:
    pdf.close()
payload = {"document": document, "assets": assets, "pageGeometry": geometry,
           "sourceHash": hashlib.sha256(source.read_bytes()).hexdigest(),
           "producer": {"docling": importlib.metadata.version("docling"), "models": importlib.metadata.version("docling-ibm-models")}}
progress("saving")
(args.output / "output.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf8")
print(json.dumps({"pages": len(geometry), "assets": len(assets)}))

"""Local Docling conversion. No document network service or scientific inference."""
import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import sys
import os
import subprocess
import importlib.util

spec = importlib.util.spec_from_file_location("device_policy", Path(__file__).with_name("device_policy.py"))
device_policy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(device_policy)
visibility_spec = importlib.util.spec_from_file_location("native_clip_visibility", Path(__file__).with_name("native_clip_visibility.py"))
visibility = importlib.util.module_from_spec(visibility_spec)
visibility_spec.loader.exec_module(visibility)
runtime = {}

def progress(phase, completed_pages=None, total_pages=None):
    print(json.dumps({"type": "progress", "phase": phase, "completedPages": completed_pages, "totalPages": total_pages, "runtime": runtime}), flush=True)

parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--device", choices=["auto", "cpu", "cuda", "mps"], default="cpu")
parser.add_argument("--defer-formulas", action="store_true")
parser.add_argument("--native-visibility", action="store_true")
args = parser.parse_args()
if Path(sys.prefix).name != "autoresearch" or sys.version_info[:2] != (3, 11):
    raise SystemExit("Use the shared autoresearch Python 3.11 runtime")
for package, expected in [("docling", "2.126.0"), ("docling-ibm-models", "4.0.2")]:
    if importlib.metadata.version(package) != expected:
        raise SystemExit("Parser profile version mismatch: " + package)
if args.device == "auto":
    import torch
    chosen, probes = device_policy.choose_device(torch)
    args.output.mkdir(parents=True, exist_ok=True)
    attempts = []
    for device in ([chosen, "cpu"] if chosen != "cpu" else ["cpu"]):
        runtime = {"policy": "cuda-mps-cpu-v1", "selectedDevice": device, "probeFailures": probes,
                   "fallbackReason": attempts[-1]["reason"] if attempts else None}
        progress("cpu-fallback" if attempts else "device-selection")
        result = subprocess.run([sys.executable, "-I", "-B", str(Path(__file__).resolve()), str(args.source.resolve()), str(args.output.resolve()), "--device", device, *(["--defer-formulas"] if args.defer_formulas else []), *(["--native-visibility"] if args.native_visibility else [])], env={**os.environ, "AUTO_R_PARSER_RUNTIME": json.dumps(runtime)})
        if result.returncode == 0:
            raise SystemExit(0)
        reason_file = args.output / ("failure-" + device + ".json")
        failure = json.loads(reason_file.read_text()) if reason_file.exists() else {}
        if device == "cpu" or not failure.get("retryOnCpu"):
            raise SystemExit(result.returncode)
        attempts.append({"device": device, "reason": failure["reason"]})
    raise SystemExit(1)
runtime = json.loads(os.environ.get("AUTO_R_PARSER_RUNTIME", "{}")) or {"policy": "explicit", "selectedDevice": args.device, "fallbackReason": None}
from docling.datamodel.base_models import InputFormat
from docling.datamodel.pipeline_options import PdfPipelineOptions, AcceleratorOptions, AcceleratorDevice
from docling.document_converter import DocumentConverter, PdfFormatOption
import pypdfium2 as pdfium

args.output.mkdir(parents=True, exist_ok=True)
progress("parsing")
options = PdfPipelineOptions()
options.do_ocr = False
options.do_table_structure = True
options.do_formula_enrichment = not args.defer_formulas
options.generate_picture_images = False
options.enable_remote_services = False
options.accelerator_options = AcceleratorOptions(num_threads=4, device=AcceleratorDevice(args.device))
source = args.source.resolve()
try:
    converter = DocumentConverter(format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options, **({"backend": visibility.make_backend()} if args.native_visibility else {}))})
    result = converter.convert(source, max_num_pages=200)
    if str(result.status) != "ConversionStatus.SUCCESS":
        messages = "; ".join(str(getattr(item, "error_message", item)) for item in result.errors)
        raise RuntimeError("Incomplete document conversion: " + str(result.status) + " " + messages)
except Exception as error:
    reason = device_policy.gpu_failure_reason(error)
    (args.output / ("failure-" + args.device + ".json")).write_text(json.dumps({"reason": reason or "document-parser-failed", "retryOnCpu": args.device != "cpu" and reason is not None}))
    raise
document = result.document.export_to_dict()
visibility_repairs = sorted(result.input._backend.visibility_repairs.values(), key=lambda r: r['pageNumber']) if args.native_visibility else []
# Report observed model devices, not merely the requested accelerator setting.
stages = {}
for pipeline in converter.initialized_pipelines.values():
    for name, model in [("layout", getattr(pipeline, "layout_model", None)), ("table", getattr(pipeline, "table_model", None))]:
        engine = getattr(model, "engine", None)
        candidates = [model, getattr(model, "tf_predictor", None), engine, getattr(engine, "actual_engine", None)]
        for candidate in candidates:
            device = getattr(candidate, "device", None) or getattr(candidate, "_device", None)
            if device is not None:
                stages[name] = str(device)
                break
    for model in getattr(pipeline, "enrichment_pipe", []):
        if "CodeFormula" in type(model).__name__:
            engine = getattr(model, "engine", None)
            actual = getattr(engine, "actual_engine", engine)
            stages["formula"] = str(getattr(actual, "device", "unknown"))
if args.defer_formulas:
    stages.pop("formula", None)
runtime["stageDevices"] = stages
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
           "producer": {"docling": importlib.metadata.version("docling"), "models": importlib.metadata.version("docling-ibm-models"), "formulaEnrichment": not args.defer_formulas, "nativeVisibility": visibility.POLICY if args.native_visibility else None}, "nativeVisibilityRepairs": visibility_repairs, "runtime": runtime}
progress("saving")
(args.output / "output.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf8")
print(json.dumps({"pages": len(geometry), "assets": len(assets)}))

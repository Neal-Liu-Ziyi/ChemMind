"""Read-only PDF parser evaluation; writes artifacts only to the supplied output.

Run both parsers in the same existing project Python environment. Source PDFs are not
copied into the repository or written back to the Project library.
"""
import argparse
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import subprocess
import time


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf8")


def docling_case(case, source, out):
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions, AcceleratorOptions, AcceleratorDevice, RapidOcrOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption

    options = PdfPipelineOptions()
    options.do_ocr = bool(case.get("force_ocr"))
    if options.do_ocr:
        options.ocr_options = RapidOcrOptions(force_full_page_ocr=True, lang=["english"])
    options.do_table_structure = True
    options.do_formula_enrichment = True
    options.generate_picture_images = True
    options.images_scale = 2.0
    options.enable_remote_services = False
    options.accelerator_options = AcceleratorOptions(num_threads=4, device=AcceleratorDevice.CPU)
    converter = DocumentConverter(format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)})
    result = converter.convert(source, page_range=tuple(case["pages"]))
    doc = result.document
    doc.save_as_json(out / "document.json")
    doc.save_as_markdown(out / "document.md")
    items = []
    for item, _ in doc.iterate_items():
        items.append({"ref": item.self_ref, "label": str(item.label), "text": getattr(item, "text", None),
                      "provenance": [p.model_dump(mode="json") for p in getattr(item, "prov", [])],
                      "captions": [c.cref for c in getattr(item, "captions", [])]})
    write_json(out / "items.json", items)
    for index, table in enumerate(doc.tables):
        (out / f"table-{index + 1}.html").write_text(table.export_to_html(doc=doc), encoding="utf8")
    for index, picture in enumerate(doc.pictures):
        image = picture.get_image(doc)
        if image is not None:
            image.save(out / f"picture-{index + 1}.png")
    return {"status": str(result.status), "items": len(items), "tables": len(doc.tables), "pictures": len(doc.pictures),
            "configuration": {"backend": "standard-cpu", "ocr": options.do_ocr, "force_full_page_ocr": options.do_ocr, "formula_enrichment": True,
                              "table_structure": True, "remote_services": False, "threads": 4}}


def mineru_case(case, source, out):
    command = [str(Path(os.sys.executable).with_name("mineru")), "-p", str(source), "-o", str(out),
               "-b", "pipeline", "-m", "txt", "-s", str(case["pages"][0] - 1), "-e", str(case["pages"][1] - 1),
               "-f", "true", "-t", "true"]
    with (out / "process.log").open("w", encoding="utf8") as log:
        result = subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, timeout=900)
    return {"status": "completed" if result.returncode == 0 else "failed", "exit_code": result.returncode,
            "configuration": {"backend": "pipeline-cpu", "method": "txt", "formula": True, "table": True,
                              "source_pages_one_based": case["pages"], "remote_document_service": False}}


def main():
    if Path(os.sys.prefix).name != "autoresearch":
        raise SystemExit("Use the existing shared autoresearch Python environment; do not create another environment.")
    if os.sys.version_info < (3, 10):
        raise SystemExit("This parser profile requires Python >=3.10. The shared autoresearch runtime must be upgraded and OCR revalidated first.")
    parser = argparse.ArgumentParser()
    parser.add_argument("parser", choices=["docling", "mineru"])
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--case")
    parser.add_argument("--force-ocr", action="store_true")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    manifest = json.loads(args.manifest.read_text(encoding="utf8"))
    evaluation_root = args.output.resolve()
    for case in manifest["cases"]:
        if args.case and case["id"] != args.case:
            continue
        case = {**case, "force_ocr": args.force_ocr}
        source = root / case["path"]
        out = evaluation_root / args.parser / case["id"]
        out.mkdir(parents=True, exist_ok=True)
        started = time.monotonic()
        receipt = {"case": case["id"], "parser": args.parser, "version": importlib.metadata.version(args.parser),
                   "source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(), "pages": case["pages"],
                   "python_executable": os.sys.executable,
                   "dependencies": {name: importlib.metadata.version(name) for name in ["torch", "transformers"]}}
        previous_directory = Path.cwd()
        try:
            os.chdir(out)
            receipt.update((docling_case if args.parser == "docling" else mineru_case)(case, source, out))
        except Exception as error:
            receipt.update(status="failed", error_type=type(error).__name__, error=str(error))
        finally:
            os.chdir(previous_directory)
        receipt["elapsed_seconds_including_model_setup"] = round(time.monotonic() - started, 3)
        write_json(out / "receipt.json", receipt)
        print(json.dumps(receipt, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()

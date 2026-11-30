#!/usr/bin/env python3
"""Portable, local source extraction and tabular intake for ChemMind research."""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def dump(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def file_info(path):
    return {"path": str(path.resolve()), "sha256": digest(path.read_bytes())}


def new_output(path):
    path.mkdir(parents=True, exist_ok=False)
    return path


def extract(path):
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        try:
            import fitz
        except ImportError as exc:
            raise ValueError("PDF extraction requires PyMuPDF in the selected Python environment.") from exc
        with fitz.open(path) as document:
            if document.needs_pass:
                raise ValueError("The PDF is encrypted; provide an accessible copy.")
            return "pdf-text", [(f"PDF page {i + 1}", page.get_text("text")) for i, page in enumerate(document)]
    if suffix == ".docx":
        with zipfile.ZipFile(path) as archive:
            info = archive.getinfo("word/document.xml")
            if info.file_size > 50_000_000:
                raise ValueError("DOCX document XML exceeds the 50 MB limit.")
            root = ET.fromstring(archive.read(info))
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        namespace = "{" + ns["w"] + "}"
        def paragraph_text(paragraph):
            def content(node):
                # Nested textbox paragraphs are emitted separately, never twice.
                if node is not paragraph and node.tag == namespace + "p":
                    return ""
                if node.tag == namespace + "t":
                    return node.text or ""
                controls = {"tab": "\t", "br": "\n", "cr": "\n", "noBreakHyphen": "\u2011", "softHyphen": "\u00ad"}
                if node.tag.startswith(namespace) and node.tag[len(namespace):] in controls:
                    return controls[node.tag[len(namespace):]]
                return "".join(content(child) for child in node)
            return content(paragraph)
        paragraphs = [paragraph_text(p) for p in root.findall(".//w:p", ns)]
        blocks = [(f"DOCX paragraphs {i + 1}–{min(i + 30, len(paragraphs))}", "\n".join(paragraphs[i:i + 30]))
                  for i in range(0, len(paragraphs), 30)]
        return "docx-paragraphs", blocks
    if suffix not in {".txt", ".md", ".text"}:
        raise ValueError("Supported source types: PDF, DOCX, UTF-8 TXT and Markdown.")
    text = path.read_text(encoding="utf-8-sig")
    lines = text.splitlines(keepends=True)
    blocks = [(f"Lines {i + 1}–{min(i + 100, len(lines))}", "".join(lines[i:i + 100]))
              for i in range(0, len(lines), 100)]
    return "text-lines", blocks


def ingest(args):
    original = file_info(args.input)
    method, blocks = extract(args.input)
    if not blocks:
        raise ValueError("Source has no extractable content.")
    output = new_output(args.output)
    pages = []
    for i, (locator, text) in enumerate(blocks, 1):
        filename = f"page-{i:04d}.txt"
        raw = text.encode("utf-8")
        (output / filename).write_bytes(raw)
        pages.append({"number": i, "path": filename, "locator": locator,
                      "sha256": digest(raw), "characters": len(text),
                      "needsReview": not text.strip()})
    result = {"schemaVersion": "chemmind-source-v1", "title": args.title or args.input.stem,
              "url": args.url, "original": original, "extraction": method,
              "extractedAt": dt.datetime.now(dt.timezone.utc).isoformat(), "pages": pages,
              "warnings": ["Text extraction does not recognize molecule images, interpret tables, or verify chemical claims."]}
    if any(page["needsReview"] for page in pages):
        result["warnings"].append("Some pages are empty. Inspect the original and use available OCR; no OCR was performed.")
    if method == "docx-paragraphs":
        result["warnings"].append("Locations are paragraph ranges, not rendered Word page numbers; figures and textboxes need visual review.")
    dump(output / "source.json", result)
    return {"sourceManifest": str((output / "source.json").resolve()), **result}


def checked_source(directory):
    manifest_path = directory / "source.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    original = Path(manifest["original"]["path"])
    if not original.is_file() or digest(original.read_bytes()) != manifest["original"]["sha256"]:
        raise ValueError(f"Original source is missing or changed: {original}. Re-ingest into a new directory.")
    pages = []
    for page in manifest["pages"]:
        path = (directory / page["path"]).resolve()
        if not path.is_relative_to(directory.resolve()):
            raise ValueError("Source manifest contains an out-of-directory page path.")
        raw = path.read_bytes()
        if digest(raw) != page["sha256"]:
            raise ValueError(f"Extracted text changed: {path}. Re-ingest the original.")
        pages.append((page, path, raw.decode("utf-8")))
    return manifest_path, manifest, pages


def search(args):
    query = args.query.strip().casefold()
    if not query:
        raise ValueError("A non-empty query is required.")
    terms = list(dict.fromkeys(re.findall(r"[\w-]+", query))) or [query]
    # Chinese queries without whitespace remain exact terms, not guessed segmentation.
    hits = []
    for directory in args.source:
        manifest_path, manifest, pages = checked_source(directory)
        for page, path, text in pages:
            lower = text.casefold()
            positions = [lower.find(term) for term in terms]
            present = [p for p in positions if p >= 0]
            if not present:
                continue
            phrase = lower.find(query)
            position = phrase if phrase >= 0 else min(present)
            if len(lower) != len(text):
                # Unicode case folding can expand a character (e.g. ß → ss).
                offsets = [index for index, character in enumerate(text) for _ in character.casefold()]
                position = offsets[position]
            start, end = max(0, position - 180), min(len(text), position + max(len(query), 80) + 220)
            hits.append({"title": manifest["title"], "sourceManifest": str(manifest_path.resolve()),
                         "sourcePath": str(path), "locator": page["locator"], "pageNumber": page["number"] if manifest["extraction"] == "pdf-text" else None,
                         "matchedTerms": [term for term, pos in zip(terms, positions) if pos >= 0],
                         "score": len(present) + (2 if phrase >= 0 else 0),
                         "quote": text[start:end], "sha256": page["sha256"]})
    hits.sort(key=lambda hit: (-hit["score"], hit["sourcePath"]))
    return {"method": "local lexical term/phrase search", "query": args.query,
            "totalMatches": len(hits), "hits": hits[:args.limit],
            "note": "Matches locate passages; they do not establish scientific support. Read the full page before recording evidence."}


def table_rows(args):
    suffix = args.input.suffix.lower()
    if suffix in {".csv", ".tsv"}:
        if args.sheet:
            raise ValueError("--sheet applies to XLSX only.")
        with args.input.open(encoding="utf-8-sig", newline="") as stream:
            rows = list(csv.reader(stream, delimiter="\t" if suffix == ".tsv" else ",", strict=True))
        return None, rows, []
    if suffix != ".xlsx":
        raise ValueError("Supported tables: CSV, TSV, XLSX. Export legacy XLS first.")
    try:
        import openpyxl
    except ImportError as exc:
        raise ValueError("XLSX intake requires openpyxl in the selected Python environment.") from exc
    workbook = openpyxl.load_workbook(args.input, read_only=True, data_only=False)
    cached = openpyxl.load_workbook(args.input, read_only=True, data_only=True)
    try:
        if not args.sheet and len(workbook.sheetnames) != 1:
            raise ValueError("Select --sheet explicitly; available sheets: " + ", ".join(workbook.sheetnames))
        name = args.sheet or workbook.sheetnames[0]
        if name not in workbook.sheetnames:
            raise ValueError("Unknown sheet: " + name)
        sheet, values = workbook[name], cached[name]
        if sheet.max_row > 100_000 or sheet.max_column > 1_000:
            raise ValueError("Sheet exceeds 100,000 rows or 1,000 columns; select a smaller source table.")
        rows, formulas = [], []
        for row, value_row in zip(sheet.iter_rows(), values.iter_rows()):
            entries = []
            for cell, value_cell in zip(row, value_row):
                value = cell.value
                if cell.data_type == "f":
                    formulas.append({"cell": cell.coordinate, "row": cell.row, "column": cell.column, "formula": value,
                                     "cachedValue": serializable(value_cell.value),
                                     "status": "not-recalculated; requires source review"})
                    # A cached formula may be stale. Keep the result unknown in analysis rows.
                    value = None
                entries.append(serializable(value))
            rows.append(entries)
        return name, rows, formulas
    finally:
        workbook.close()
        cached.close()


def serializable(value):
    if isinstance(value, (dt.datetime, dt.date, dt.time)):
        return value.isoformat()
    return value


def table(args):
    original = file_info(args.input)
    sheet, raw_rows, formulas = table_rows(args)
    if not 1 <= args.header_row <= len(raw_rows):
        raise ValueError("--header-row must identify an existing row (one based).")
    headers = [str(value).strip() if value is not None else "" for value in raw_rows[args.header_row - 1]]
    while headers and not headers[-1]:
        headers.pop()
    if not headers or any(not value for value in headers) or len(set(headers)) != len(headers):
        raise ValueError("Headers must be non-empty and unique; choose the correct header row or supply a reviewed table.")
    rows, locations, seen, duplicates = [], [], {}, []
    formulas_by_row = {}
    for formula in formulas:
        formulas_by_row.setdefault(formula["row"], []).append(formula)
    for row_number, cells in enumerate(raw_rows[args.header_row:], args.header_row + 1):
        row_formulas = formulas_by_row.get(row_number, [])
        if not row_formulas and not any(value is not None and value != "" for value in cells):
            continue
        if (any(value is not None and value != "" for value in cells[len(headers):])
                or any(formula["column"] > len(headers) for formula in row_formulas)):
            raise ValueError(f"Row {row_number} has data beyond the header columns; no columns were discarded.")
        padded = cells[:len(headers)] + [None] * max(0, len(headers) - len(cells))
        row = dict(zip(headers, [None if value == "" else value for value in padded]))
        formula_identity = [{key: formula[key] for key in ("column", "formula", "cachedValue")} for formula in row_formulas]
        key = json.dumps({"values": row, "formulas": formula_identity}, sort_keys=True, ensure_ascii=False, allow_nan=False)
        if key in seen:
            duplicates.append({"row": row_number, "matchesRow": seen[key]})
        else:
            seen[key] = row_number
        rows.append(row)
        locations.append({"index": len(rows) - 1, "sheet": sheet, "row": row_number})
    output = new_output(args.output)
    dump(output / "rows.json", rows)
    manifest = {"schemaVersion": "chemmind-table-v1", "original": original,
                "sheet": sheet, "headerRow": args.header_row, "columns": headers,
                "rowCount": len(rows), "rowLocations": locations, "exactDuplicates": duplicates,
                "formulaCells": formulas,
                "notes": ["Duplicate rows are retained, not automatically treated as independent replicates.",
                          "Empty cells are null; actual zero values are preserved. Units and measurement types require explicit mapping.",
                          "Formula cells are null in rows.json. Cached values and formulas are recorded separately for review; no formulas are executed."]}
    dump(output / "table.json", manifest)
    return {"rowsPath": str((output / "rows.json").resolve()), "manifest": str((output / "table.json").resolve()),
            "rowCount": len(rows), "duplicateCount": len(duplicates), "formulaCount": len(formulas)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    intake = commands.add_parser("ingest", help="Extract a local source with immutable page/paragraph provenance")
    intake.add_argument("--input", type=Path, required=True)
    intake.add_argument("--output", type=Path, required=True, help="New directory, never overwritten")
    intake.add_argument("--title")
    intake.add_argument("--url", help="User-supplied source URL metadata; no automatic download")
    intake.set_defaults(run=ingest)
    lookup = commands.add_parser("search", help="Search extracted, unchanged local sources")
    lookup.add_argument("--source", type=Path, action="append", required=True)
    lookup.add_argument("--query", required=True)
    lookup.add_argument("--limit", type=int, default=10)
    lookup.set_defaults(run=search)
    tabular = commands.add_parser("table", help="Import a table without deleting duplicates or coercing missing values")
    tabular.add_argument("--input", type=Path, required=True)
    tabular.add_argument("--output", type=Path, required=True)
    tabular.add_argument("--sheet")
    tabular.add_argument("--header-row", type=int, default=1)
    tabular.set_defaults(run=table)
    args = parser.parse_args()
    try:
        if hasattr(args, "limit") and args.limit < 1:
            raise ValueError("--limit must be positive.")
        result = args.run(args)
        print(json.dumps(result, ensure_ascii=False, allow_nan=False))
    except (OSError, ValueError, KeyError, csv.Error, zipfile.BadZipFile, ET.ParseError) as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

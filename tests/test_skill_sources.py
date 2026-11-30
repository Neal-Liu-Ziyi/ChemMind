"""Portable source intake tests; run with the project's shared Python."""
import importlib.util
import csv
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
import zipfile

SCRIPT = Path(__file__).resolve().parents[1] / "skills/chemmind-research/scripts/chemmind_sources.py"
SPEC = importlib.util.spec_from_file_location("chemmind_sources", SCRIPT)
sources = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(sources)


class SourcesTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def ingest(self, path, name="source"):
        return sources.ingest(SimpleNamespace(input=path, output=self.root / name, title="Test source", url=None))

    def search(self, query, name="source"):
        return sources.search(SimpleNamespace(source=[self.root / name], query=query, limit=10))

    def table(self, path, **kwargs):
        return sources.table(SimpleNamespace(input=path, output=self.root / "table", header_row=1, sheet=kwargs.get("sheet")))

    def test_text_search_quote_and_stale_original(self):
        path = self.root / "paper.txt"
        path.write_text("Substrate A afforded 0% isolated yield.\nEvidence is contextual.\n", encoding="utf-8")
        manifest = self.ingest(path)
        result = self.search("isolated yield")
        self.assertEqual(result["totalMatches"], 1)
        hit = result["hits"][0]
        self.assertIn(hit["quote"], path.read_text())
        self.assertIsNone(hit["pageNumber"])
        self.assertEqual(manifest["pages"][0]["locator"], "Lines 1–2")
        path.write_text("Revised source", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "changed"):
            self.search("isolated")

    def test_page_tampering_and_overwrite_rejected(self):
        path = self.root / "paper.md"
        path.write_text("Original data", encoding="utf-8")
        self.ingest(path)
        with self.assertRaises(FileExistsError):
            self.ingest(path)
        (self.root / "source/page-0001.txt").write_text("Invented data")
        with self.assertRaisesRegex(ValueError, "Extracted text changed"):
            self.search("data")

    def test_pdf_pages_blank_warning(self):
        import fitz
        path = self.root / "paper.pdf"
        with fitz.open() as doc:
            doc.new_page().insert_text((60, 60), "Yield was 34 percent.")
            doc.new_page()
            doc.save(path)
        manifest = self.ingest(path)
        self.assertEqual(len(manifest["pages"]), 2)
        self.assertTrue(manifest["pages"][1]["needsReview"])
        self.assertEqual(self.search("Yield")["hits"][0]["pageNumber"], 1)
        self.assertTrue(any("no OCR" in warning for warning in manifest["warnings"]))

    def test_docx_uses_paragraphs_not_fake_pages(self):
        path = self.root / "paper.docx"
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>A specific observation.</w:t></w:r></w:p></w:body></w:document>')
        manifest = self.ingest(path)
        self.assertEqual(manifest["extraction"], "docx-paragraphs")
        self.assertEqual(self.search("observation")["hits"][0]["locator"], "DOCX paragraphs 1–1")

    def test_docx_preserves_tabs_breaks_without_duplicate_textboxes(self):
        path = self.root / "paper.docx"
        xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t><w:br/><w:t>C</w:t></w:r><w:txbxContent><w:p><w:r><w:t>Textbox observation</w:t></w:r></w:p></w:txbxContent></w:p></w:body></w:document>'
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("word/document.xml", xml)
        self.ingest(path)
        text = (self.root / "source/page-0001.txt").read_text()
        self.assertIn("A\tB\nC", text)
        self.assertEqual(text.count("Textbox observation"), 1)

    def test_unicode_casefold_does_not_move_snippet_away_from_match(self):
        path = self.root / "paper.txt"
        path.write_text("ß" * 300 + " NEEDLE " + "tail " * 150, encoding="utf-8")
        self.ingest(path)
        self.assertIn("NEEDLE", self.search("needle")["hits"][0]["quote"])

    def test_table_preserves_zero_missing_and_duplicates(self):
        path = self.root / "data.csv"
        path.write_text('name,yield,note\nA,0,"line one\nline two"\nB,,missing\nA,0,"line one\nline two"\n', encoding="utf-8")
        result = self.table(path)
        rows = json.loads(Path(result["rowsPath"]).read_text())
        self.assertEqual(rows[0]["yield"], "0")
        self.assertIsNone(rows[1]["yield"])
        self.assertEqual(rows[0], rows[2])
        self.assertEqual(result["duplicateCount"], 1)
        manifest = json.loads(Path(result["manifest"]).read_text())
        self.assertEqual(manifest["rowLocations"][2]["row"], 4)

    def test_ambiguous_headers_and_lost_columns_fail(self):
        for data in ("id,id\nA,B\n", "id,\nA,B\n", "id\nA,B\n"):
            path = self.root / "bad.csv"
            path.write_text(data)
            with self.assertRaises(ValueError):
                self.table(path)
            self.assertFalse((self.root / "table").exists())

    def test_csv_malformed_quoting_fails_without_output(self):
        path = self.root / "bad.csv"
        path.write_text('id,yield\nA,"unterminated', encoding="utf-8")
        with self.assertRaises(csv.Error):
            self.table(path)
        self.assertFalse((self.root / "table").exists())

    def test_xlsx_explicit_sheet_formula_not_result(self):
        import openpyxl
        path = self.root / "data.xlsx"
        workbook = openpyxl.Workbook()
        sheet = workbook.active
        sheet.title = "Results"
        sheet.append(["id", "yield"])
        sheet.append(["A", 0])
        sheet.append(["B", "=1+1"])
        workbook.create_sheet("Notes")
        workbook.save(path)
        with self.assertRaisesRegex(ValueError, "Select --sheet"):
            self.table(path)
        result = self.table(path, sheet="Results")
        rows = json.loads(Path(result["rowsPath"]).read_text())
        self.assertEqual(rows[0]["yield"], 0)
        self.assertIsNone(rows[1]["yield"])
        self.assertEqual(result["formulaCount"], 1)

    def test_xlsx_formula_only_rows_and_duplicate_identity_are_preserved(self):
        import openpyxl
        path = self.root / "formulas.xlsx"
        workbook = openpyxl.Workbook()
        sheet = workbook.active
        sheet.append(["yield"])
        sheet.append(["=1+1"])
        sheet.append(["=1+2"])
        sheet.append(["=1+1"])
        workbook.save(path)
        workbook.close()
        result = self.table(path)
        rows = json.loads(Path(result["rowsPath"]).read_text())
        manifest = json.loads(Path(result["manifest"]).read_text())
        self.assertEqual(rows, [{"yield": None}] * 3)
        self.assertEqual(result["duplicateCount"], 1)
        self.assertEqual(manifest["exactDuplicates"], [{"row": 4, "matchesRow": 2}])
        self.assertEqual([row["row"] for row in manifest["rowLocations"]], [2, 3, 4])

    def test_xlsx_formula_beyond_headers_is_not_silently_discarded(self):
        import openpyxl
        path = self.root / "formulas.xlsx"
        workbook = openpyxl.Workbook()
        sheet = workbook.active
        sheet.append(["id"])
        sheet.append(["sample", "=1+2"])
        workbook.save(path)
        workbook.close()
        with self.assertRaisesRegex(ValueError, "beyond the header"):
            self.table(path)
        self.assertFalse((self.root / "table").exists())

    def test_copied_skill_runs_research_workflow_with_only_standard_library(self):
        copied = self.root / "installed-skill"
        shutil.copytree(SCRIPT.parent.parent, copied, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
        project = self.root / "independent-project"
        def run(script, *arguments):
            process = subprocess.run([sys.executable, "-I", "-S", str(copied / "scripts" / script), *map(str, arguments)],
                                     cwd=self.root, capture_output=True, text=True, check=False)
            self.assertEqual(process.returncode, 0, process.stderr)
            return json.loads(process.stdout)
        run("chemmind_workspace.py", "init", "--workspace", project, "--name", "Standalone chemistry study", "--language", "en")
        original = self.root / "original.txt"
        original.write_text("The isolated yield was 0%.\nOriginal observations remain unchanged.\n", encoding="utf-8")
        source_dir = project / "sources" / "literature"
        run("chemmind_sources.py", "ingest", "--input", original, "--output", source_dir, "--title", "Source observation")
        hit = run("chemmind_sources.py", "search", "--source", source_dir, "--query", "isolated yield")["hits"][0]
        payload = self.root / "evidence.json"
        evidence = {"id": "e1", "data": {"sourcePath": hit["sourcePath"], "sourceManifest": hit["sourceManifest"],
                    "sourceTitle": hit["title"], "locator": hit["locator"], "quote": hit["quote"],
                    "claim": "A zero yield is reported", "relation": "direct", "kind": "full-text"}}
        payload.write_text(json.dumps(evidence), encoding="utf-8")
        run("chemmind_workspace.py", "record", "--workspace", project, "--kind", "evidence", "--input", payload)
        verification = run("chemmind_workspace.py", "verify", "--workspace", project)
        self.assertEqual(verification["status"], "current")
        export = run("chemmind_workspace.py", "export", "--workspace", project, "--output", self.root / "portable-export")
        self.assertIn("research-report.html", export["files"])
        self.assertNotIn("research-records.xlsx", export["files"])
        report = (self.root / "portable-export/research-report.html").read_text()
        self.assertIn("The isolated yield was 0%.", report)
        self.assertIn("Literature evidence", report)


if __name__ == "__main__":
    unittest.main()

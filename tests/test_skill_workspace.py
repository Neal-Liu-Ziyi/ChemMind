"""Standalone record/revision, evidence integrity and scientific export regressions."""

import csv
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "skills/chemmind-research/scripts/chemmind_workspace.py"
SPEC = importlib.util.spec_from_file_location("chemmind_workspace", SCRIPT)
workspace = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(workspace)


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.project = self.root / "research"
        workspace.init_workspace(self.project, "ChemMind — catalyst study", "en")

    def record(self, kind, data, record_id=None, expected=None):
        payload = {"data": data}
        if record_id is not None:
            payload["id"] = record_id
        if expected is not None:
            payload["expectedRevision"] = expected
        return workspace.record_data(self.project, kind, payload)

    def evidence(self, **overrides):
        source = self.project / "sources/paper.txt"
        source.write_text("Page 3\nThe isolated yield was 42%. 原始引文。\n", encoding="utf-8")
        data = {"sourcePath": "sources/paper.txt", "sourceTitle": "A measured reaction",
                "locator": "p. 3", "quote": "The isolated yield was 42%.", "claim": "A reported observation",
                "relation": "direct", "kind": "full-text"}
        return {**data, **overrides}

    def experiment(self, value=None, **overrides):
        return {"label": "sample-1", "status": "executed", "conditions": {"solvent": "MeCN", "temperature": "25 °C"},
                "measurements": [{"metric": "isolated yield", "value": value, "unit": "%", "method": "isolated",
                                  "source": "notebook p. 10"}], **overrides}

    def test_init_never_overwrites_existing_contents(self):
        project = (self.project / "project.json").read_bytes()
        with self.assertRaisesRegex(workspace.WorkspaceError, "already exists"):
            workspace.init_workspace(self.project, "different", "zh")
        self.assertEqual((self.project / "project.json").read_bytes(), project)
        existing = self.root / "existing"
        existing.mkdir()
        (existing / "important.txt").write_text("retain", encoding="utf-8")
        with self.assertRaises(workspace.WorkspaceError):
            workspace.init_workspace(existing, "new", "en")
        self.assertEqual((existing / "important.txt").read_text(), "retain")

    def test_revisions_keep_history_and_reject_conflicts(self):
        data = {"question": "Does light affect selectivity?", "objective": "Discriminate pathways"}
        self.record("brief", data, "brief-1")
        with self.assertRaisesRegex(workspace.WorkspaceError, "already exists"):
            self.record("brief", data, "brief-1")
        updated = {**data, "objective": "Compare light and dark controls", "unknown": {"supplied": "retained"}}
        row = self.record("brief", updated, "brief-1", 1)
        self.assertEqual(row["revision"], 2)
        with self.assertRaisesRegex(workspace.WorkspaceError, "Revision conflict"):
            self.record("brief", data, "brief-1", 1)
        history = workspace.load_history(self.project, "brief")
        self.assertEqual([row["data"]["objective"] for row in history], [data["objective"], updated["objective"]])
        self.assertEqual(history[-1]["data"]["unknown"], updated["unknown"])

    def test_invalid_schema_and_path_traversal_leave_no_records(self):
        cases = [({"data": {"question": " ", "objective": "x"}}, "non-empty"),
                 ({"id": "../../escape", "data": {"question": "q", "objective": "o"}}, "Record ID"),
                 ({"data": {"question": "q", "objective": "o"}, "expectedRevision": True}, "expectedRevision")]
        for payload, error in cases:
            with self.assertRaisesRegex(workspace.WorkspaceError, error):
                workspace.record_data(self.project, "brief", payload)
        self.assertEqual(list((self.project / "records").iterdir()), [])
        with self.assertRaisesRegex(workspace.WorkspaceError, "within the workspace"):
            self.record("evidence", self.evidence(sourcePath="../outside.txt"))

    def test_symlinked_internal_files_do_not_escape_workspace(self):
        external = self.root / "external.jsonl"
        external.write_text("preserve", encoding="utf-8")
        (self.project / "records/brief.jsonl").symlink_to(external)
        with self.assertRaisesRegex(workspace.WorkspaceError, "symbolic links"):
            self.record("brief", {"question": "q", "objective": "o"})
        self.assertEqual(external.read_text(), "preserve")

    def test_evidence_requires_literal_quote_and_keeps_source_kind(self):
        with self.assertRaisesRegex(workspace.WorkspaceError, "does not match"):
            self.record("evidence", self.evidence(quote="The isolated yield was 99%."))
        record = self.record("evidence", self.evidence(kind="abstract"), "e1")
        self.assertEqual(record["data"]["kind"], "abstract")
        checks = workspace.verify_workspace(self.project)
        self.assertEqual(checks["status"], "current")
        self.assertEqual(checks["evidence"][0]["semanticValidation"], "not-performed")
        self.assertEqual(checks["evidence"][0]["sourceKind"], "abstract")

    def test_optional_null_manifest_is_omitted_but_empty_strings_reject(self):
        record = self.record("evidence", self.evidence(sourceManifest=None), "e1")
        self.assertNotIn("manifest", record["sourceBinding"])
        self.assertIsNone(record["data"]["sourceManifest"])
        self.assertEqual(workspace.verify_workspace(self.project)["status"], "current")
        for invalid in ("", "  ", 4):
            with self.assertRaisesRegex(workspace.WorkspaceError, "sourceManifest must be a non-empty string"):
                self.record("evidence", self.evidence(sourceManifest=invalid))

    def test_changed_missing_and_tampered_evidence(self):
        record = self.record("evidence", self.evidence(), "e1")
        source = self.project / "sources/paper.txt"
        source.write_text(source.read_text() + "A correction.\n", encoding="utf-8")
        check = workspace.verify_workspace(self.project)["evidence"][0]
        self.assertEqual(check["status"], "stale")
        self.assertTrue(check["quoteMatched"])
        output = self.root / "stale-export"
        workspace.export_workspace(self.project, output)
        self.assertIn("stale", (output / "research-report.md").read_text())
        record["data"]["kind"] = "abstract"
        self.assertEqual(workspace.check_evidence(self.project, record)["status"], "invalid-binding")
        source.unlink()
        self.assertEqual(workspace.verify_workspace(self.project)["evidence"][0]["status"], "unavailable")

    def test_manifest_binds_original_pdf_and_cached_page(self):
        data = self.evidence()
        original = self.root / "original.pdf"
        original.write_bytes(b"original document bytes")
        manifest_path = self.project / "sources/source.json"
        page_path = self.project / "sources/paper.txt"
        manifest = {"schemaVersion": 1,
                    "original": {"path": str(original), "sha256": hashlib.sha256(original.read_bytes()).hexdigest()},
                    "pages": [{"number": 1, "path": "paper.txt", "sha256": hashlib.sha256(page_path.read_bytes()).hexdigest()}]}
        manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
        data["sourceManifest"] = "sources/source.json"
        self.record("evidence", data, "e1")
        self.assertEqual(workspace.verify_workspace(self.project)["status"], "current")
        original.write_bytes(b"corrected original document")
        check = workspace.verify_workspace(self.project)["evidence"][0]
        self.assertEqual(check["status"], "stale")
        self.assertIn("original-source", check["changedComponents"])
        self.assertTrue(check["quoteMatched"])
        with self.assertRaisesRegex(workspace.WorkspaceError, "changed since ingestion"):
            self.record("evidence", data, "e2")

    def test_numeric_observations_require_execution_and_provenance(self):
        with self.assertRaisesRegex(workspace.WorkspaceError, "Only executed"):
            self.record("experiment", self.experiment(0, status="planned"))
        data = self.experiment(0)
        data["measurements"][0].pop("source")
        with self.assertRaisesRegex(workspace.WorkspaceError, "require a non-empty source"):
            self.record("experiment", data)
        self.record("experiment", self.experiment(None, status="planned"))
        data = self.experiment(0)
        data["measurements"][0]["value"] = True
        with self.assertRaisesRegex(workspace.WorkspaceError, "finite number or null"):
            self.record("experiment", data)

    def test_export_preserves_zero_missing_duplicates_and_unknown_fields(self):
        self.record("experiment", self.experiment(0, customData={"retain": "yes"}), "zero")
        self.record("experiment", self.experiment(None), "missing")
        self.record("experiment", self.experiment(0), "same-label-second-observation")
        output = self.root / "export"
        workspace.export_workspace(self.project, output)
        with (output / "measurements.csv").open(encoding="utf-8-sig", newline="") as handle:
            rows = list(csv.DictReader(handle))
        self.assertEqual(len(rows), 3)
        self.assertEqual([row["value"] for row in rows], ["0", "", "0"])
        self.assertEqual([row["value_status"] for row in rows], ["recorded", "missing", "recorded"])
        with (output / "experiment.csv").open(encoding="utf-8-sig", newline="") as handle:
            records = list(csv.DictReader(handle))
        self.assertEqual(json.loads(records[0]["data_json"])["customData"], {"retain": "yes"})
        self.assertIn("customData", (output / "research-report.md").read_text())
        self.assertIn("customData", (output / "research-report.html").read_text())
        with self.assertRaisesRegex(workspace.WorkspaceError, "already exists"):
            workspace.export_workspace(self.project, output)

    def test_measurement_flat_columns_distinguish_execution_qualifiers_and_provenance(self):
        examples = [
            ("planned", "planned", None, {"measurementStatus": "not performed"}, "not-performed"),
            ("missing", "executed", None, {}, "missing"),
            ("not-detected", "executed", None, {"measurementStatus": "not detected"}, "not-detected"),
            ("below-limit", "executed", None, {"qualifier": "below detection limit"}, "below-detection-limit"),
            ("uninterpreted", "executed", None, {"qualifier": "ND"}, "qualified"),
            ("zero", "executed", 0, {}, "recorded"),
        ]
        for record_id, status, value, extra, _ in examples:
            data = self.experiment(value, status=status)
            data["measurements"][0].update(extra)
            self.record("experiment", data, record_id)
        duplicate = self.experiment(40, duplicateReview="Same imported row; identity requires review")
        duplicate["measurements"][0].update({"measurementStatus": "recorded", "duplicateImport": True,
            "duplicateStatus": "import-copy", "duplicateOfSourceRow": "CSV-3", "sourceRowId": "CSV-4",
            "source": {"path": "measurements.csv", "csvRow": 4, "upstreamLocator": "notebook p. 10", "upstreamInspected": False}})
        self.record("experiment", duplicate, "duplicate")
        output = self.root / "export"
        workspace.export_workspace(self.project, output)
        with (output / "measurements.csv").open(encoding="utf-8-sig", newline="") as handle:
            rows = {row["experiment_id"]: row for row in csv.DictReader(handle)}
        for record_id, status, value, _, expected in examples:
            self.assertEqual(rows[record_id]["experiment_status"], status)
            self.assertEqual(rows[record_id]["value_status"], expected)
            self.assertEqual(rows[record_id]["value"], "" if value is None else str(value))
            self.assertEqual(rows[record_id]["duplicate_import"], "")
            self.assertEqual(rows[record_id]["duplicate_status"], "")
        self.assertEqual(rows["planned"]["measurement_status"], "not performed")
        self.assertEqual(rows["not-detected"]["measurement_status"], "not detected")
        self.assertEqual(rows["uninterpreted"]["qualifier"], "ND")
        self.assertEqual(rows["duplicate"]["duplicate_import"], "True")
        self.assertEqual(rows["duplicate"]["duplicate_reference"], "CSV-3")
        self.assertEqual(rows["duplicate"]["source.path"], "measurements.csv")
        self.assertEqual(rows["duplicate"]["source.csvRow"], "4")
        self.assertEqual(rows["duplicate"]["source.upstreamInspected"], "False")
        self.assertEqual(rows["duplicate"]["measurement.sourceRowId"], "CSV-4")

    def test_condition_details_remain_separate_from_supplied_values_and_duplicates(self):
        data = self.experiment(None, status="planned", conditions={"temperature": {
            "value": None, "unit": "°C", "basis": "unknown", "source": {"document": "note.txt", "line": 4}}},
            duplicateImport=False, duplicateReview="Reviewed as a separate planned run")
        self.record("experiment", data, "p1")
        output = self.root / "export"
        workspace.export_workspace(self.project, output)
        with (output / "condition-matrix.csv").open(encoding="utf-8-sig", newline="") as handle:
            row = next(csv.DictReader(handle))
        self.assertEqual(row["status"], "planned")
        self.assertEqual(row["condition_detail.temperature.value"], "")
        self.assertEqual(row["condition_detail.temperature.unit"], "°C")
        self.assertEqual(row["condition_detail.temperature.basis"], "unknown")
        self.assertEqual(row["condition_detail.temperature.source.line"], "4")
        self.assertEqual(row["duplicateImport"], "False")
        self.assertEqual(json.loads(row["data_json"]), data)

    def test_markdown_renders_nested_research_content_as_sections_and_lists(self):
        data = {"question": "Compare two routes", "objective": "Discriminate explanations", "hypotheses": [
            {"id": "H1", "claim": "First explanation", "evidenceIds": ["E1", "E2"], "bounds": {"medium": "water"}},
            {"id": "H2", "claim": "Alternative explanation", "predictedObservation": None}],
            "design": {"factors": [{"name": "catalyst", "levels": ["A", "B"]}], "replicates": 2},
            "reportSections": [{"heading": "Research conclusion", "text": "The next experiment remains proposed."}],
            "emptyList": [], "emptyObject": {}}
        self.record("brief", data)
        output = self.root / "export"
        workspace.export_workspace(self.project, output)
        report = (output / "research-report.md").read_text()
        self.assertIn("#### hypotheses", report)
        self.assertIn("- **claim**: First explanation", report)
        self.assertIn("- **medium**: water", report)
        self.assertIn("1. E1", report)
        self.assertIn("- **replicates**: 2", report)
        self.assertIn("- **predictedObservation**: Not recorded", report)
        self.assertIn("No items supplied.", report)
        self.assertIn("No fields supplied.", report)
        self.assertNotIn('"claim":', report)
        self.assertNotIn("\\{", report)
        self.assertEqual(json.loads((output / "records.json").read_text())["histories"]["brief"][0]["data"], data)

    def test_spreadsheet_formula_safety_and_html_escaping(self):
        data = {"name": " \t=HYPERLINK(\"https://example.org\")", "rationale": "<script>alert(1)</script>", "status": "proposed"}
        self.record("candidate", data, "c1")
        self.record("experiment", self.experiment(None, conditions={"=1+1": "value"}), "x1")
        output = self.root / "export"
        workspace.export_workspace(self.project, output)
        with (output / "candidate.csv").open(encoding="utf-8-sig", newline="") as handle:
            row = next(csv.DictReader(handle))
        self.assertTrue(row["name"].startswith("'"))
        self.assertEqual(json.loads(row["data_json"]), data)
        html = (output / "research-report.html").read_text()
        self.assertNotIn("<script>", html)
        self.assertIn("&lt;script&gt;", html)
        with (output / "condition-matrix.csv").open(encoding="utf-8-sig", newline="") as handle:
            self.assertIn("condition.=1+1", next(csv.reader(handle)))

    @unittest.skipUnless(importlib.util.find_spec("openpyxl"), "optional openpyxl unavailable")
    def test_xlsx_contains_real_tables_zero_and_literal_formula_text(self):
        from openpyxl import load_workbook
        self.record("experiment", self.experiment(0, label="=4+5"), "x1")
        output = self.root / "export"
        workspace.export_workspace(self.project, output, xlsx=True)
        book = load_workbook(output / "research-records.xlsx")
        self.addCleanup(book.close)
        rows = list(book["measurements"].values)
        self.assertEqual(rows[1][5], 0)
        self.assertEqual(rows[1][2], "'=4+5")
        self.assertIn("condition-matrix", book.sheetnames)
        self.assertEqual(book["measurements"]["C2"].data_type, "s")

    def test_missing_reference_is_reported_without_deleting_record(self):
        self.record("candidate", {"name": "A", "rationale": "Analogy", "status": "proposed", "evidenceIds": ["not-recorded"]})
        result = workspace.verify_workspace(self.project)
        self.assertEqual(result["status"], "attention-required")
        self.assertEqual(result["referenceIssues"][0]["missingId"], "not-recorded")
        self.assertEqual(result["recordCounts"]["candidate"], 1)

    def test_lock_prevents_concurrent_revision_overwrite(self):
        (self.project / ".write.lock").mkdir()
        with self.assertRaisesRegex(workspace.WorkspaceError, "locked"):
            self.record("brief", {"question": "q", "objective": "o"})
        self.assertEqual(list((self.project / "records").iterdir()), [])

    def test_portable_script_cli_runs_outside_repo_and_returns_diagnostics(self):
        copied = self.root / "standalone.py"
        shutil.copy2(SCRIPT, copied)
        project = self.root / "separate"
        def run(*args):
            return subprocess.run([sys.executable, "-I", str(copied), *args], cwd=self.root,
                                  capture_output=True, text=True, check=False)
        result = run("init", "--workspace", str(project), "--name", "中文项目", "--language", "zh")
        self.assertEqual(result.returncode, 0, result.stderr)
        payload = self.root / "input.json"
        payload.write_text(json.dumps({"question": "研究问题", "objective": "研究目标"}), encoding="utf-8")
        result = run("record", "--workspace", str(project), "--kind", "brief", "--input", str(payload))
        self.assertEqual(result.returncode, 0, result.stderr)
        result = run("export", "--workspace", str(project), "--output", str(self.root / "portable-export"))
        self.assertEqual(result.returncode, 0, result.stderr)
        report = (self.root / "portable-export/research-report.md").read_text()
        self.assertIn("研究背景与目标", report)
        result = run("init", "--workspace", str(project), "--name", "new")
        self.assertEqual(result.returncode, 2)
        self.assertIn("already exists", json.loads(result.stderr)["error"])

    def test_strict_json_rejects_duplicate_keys_and_nonfinite_numbers(self):
        for text in ('{"question":"a","question":"b"}', '{"x":NaN}', '{"x":1e999}'):
            with self.assertRaises(workspace.WorkspaceError):
                workspace.parse_json(text)


if __name__ == "__main__":
    unittest.main()

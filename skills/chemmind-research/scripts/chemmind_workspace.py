#!/usr/bin/env python3
"""Portable, local ChemMind research records; no platform service or model required."""

from __future__ import annotations

import argparse
import csv
import hashlib
import html
import json
import math
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
from contextlib import contextmanager
from datetime import datetime, timezone
from uuid import uuid4


KINDS = ("brief", "evidence", "candidate", "experiment", "decision", "activity")
ID_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}\Z")
REQUIRED = {
    "brief": ("question", "objective"),
    "evidence": ("sourcePath", "sourceTitle", "locator", "quote", "claim", "relation", "kind"),
    "candidate": ("name", "rationale", "status"),
    "experiment": ("label", "status"),
    "decision": ("statement", "rationale", "action", "actor", "status"),
    "activity": ("action", "summary", "status"),
}
CHOICES = {
    "evidence": {"relation": ("direct", "analogous", "contrary", "context"),
                 "kind": ("full-text", "abstract", "metadata")},
    "candidate": {"status": ("proposed", "selected", "excluded")},
    "experiment": {"status": ("planned", "executed", "cancelled")},
    "decision": {"action": ("continue", "seek-evidence", "pause", "reassess", "adopt", "reject"),
                 "status": ("proposed", "confirmed")},
    "activity": {"status": ("planned", "completed", "failed", "partial")},
}
COLUMNS = {
    "brief": ("question", "objective", "constraints", "successCriteria", "hypotheses", "gaps"),
    "evidence": ("sourceTitle", "sourcePath", "locator", "kind", "relation", "quote", "claim", "uncertainties"),
    "candidate": ("name", "status", "smiles", "category", "rationale", "evidenceIds", "uncertainties", "gaps"),
    "experiment": ("label", "status", "candidateId", "conditions", "measurements", "source", "interpretation", "boundary"),
    "decision": ("statement", "action", "status", "actor", "rationale", "evidenceIds", "experimentIds", "boundary"),
    "activity": ("action", "status", "summary", "inputs", "outputs", "limitations"),
}
TITLES = {
    "brief": ("Research brief", "研究背景与目标"),
    "evidence": ("Literature evidence", "文献证据"),
    "candidate": ("Candidate structures and reasoning", "候选结构与依据"),
    "experiment": ("Experimental plans and observations", "实验计划与观察"),
    "decision": ("Researcher decisions and proposed next steps", "研究人员决策与后续建议"),
    "activity": ("Research activity", "研究过程"),
}


class WorkspaceError(ValueError):
    """Invalid or inconsistent user data; show a concise CLI diagnostic."""


def now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


def serialized(value, *, pretty=False):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2 if pretty else None)


def _unique_object(pairs):
    value = {}
    for key, item in pairs:
        if key in value:
            raise WorkspaceError(f"Duplicate JSON key: {key}")
        value[key] = item
    return value


def parse_json(text):
    def invalid_constant(value):
        raise WorkspaceError(f"Non-finite JSON number: {value}")
    try:
        value = json.loads(text, object_pairs_hook=_unique_object, parse_constant=invalid_constant)
        serialized(value)  # Reject overflow such as 1e999 in any nested field.
        return value
    except (json.JSONDecodeError, ValueError) as exc:
        raise WorkspaceError(f"Invalid JSON: {exc}") from exc


def require_text(data, key):
    if not isinstance(data.get(key), str) or not data[key].strip():
        raise WorkspaceError(f"{key} must be a non-empty string")


def validate_data(kind, data):
    if kind not in KINDS or not isinstance(data, dict):
        raise WorkspaceError("A supported kind and a JSON data object are required")
    for key in REQUIRED[kind]:
        require_text(data, key)
    for key, choices in CHOICES.get(kind, {}).items():
        if data[key] not in choices:
            raise WorkspaceError(f"{key} must be one of: {', '.join(choices)}")
    for key in ("evidenceIds", "experimentIds"):
        if key in data and (not isinstance(data[key], list) or any(
                not isinstance(item, str) or not ID_PATTERN.fullmatch(item) for item in data[key])):
            raise WorkspaceError(f"{key} must be a list of record IDs")
    if kind == "experiment":
        if not isinstance(data.get("conditions"), dict) or not isinstance(data.get("measurements"), list):
            raise WorkspaceError("Experiments require conditions (object) and measurements (array)")
        for measurement in data["measurements"]:
            if not isinstance(measurement, dict):
                raise WorkspaceError("Each measurement must be an object")
            for key in ("metric", "unit", "method"):
                require_text(measurement, key)
            if "value" not in measurement:
                raise WorkspaceError("Measurement value is required; use null for missing values")
            value = measurement["value"]
            if value is not None:
                if type(value) not in (int, float) or not math.isfinite(value):
                    raise WorkspaceError("Measurement value must be a finite number or null")
                if data["status"] != "executed":
                    raise WorkspaceError("Only executed experiments may contain measured numeric values")
                source = measurement.get("source")
                if not ((isinstance(source, str) and source.strip()) or (isinstance(source, dict) and source)):
                    raise WorkspaceError("Measured values require a non-empty source string or object")


def artifact(root, *parts):
    """Reject symlinked internal files so explicit workspace writes stay inside it."""
    path = root
    for part in parts:
        path = path / part
        if path.is_symlink():
            raise WorkspaceError(f"Workspace artifacts must not be symbolic links: {path}")
    return path


def project_at(workspace):
    root = Path(workspace).expanduser().resolve()
    path = artifact(root, "project.json")
    if not path.is_file():
        raise WorkspaceError(f"Not an initialized workspace: {root}")
    project = parse_json(path.read_text(encoding="utf-8"))
    if not isinstance(project, dict) or type(project.get("schemaVersion")) is not int or project["schemaVersion"] != 1:
        raise WorkspaceError("Unsupported project schemaVersion")
    require_text(project, "name")
    if project.get("language") not in ("en", "zh"):
        raise WorkspaceError("Project language must be en or zh")
    if not artifact(root, "records").is_dir():
        raise WorkspaceError("Workspace records directory is missing")
    return root, project


@contextmanager
def workspace_lock(root):
    lock = root / ".write.lock"
    try:
        lock.mkdir()
    except FileExistsError as exc:
        raise WorkspaceError("Workspace is locked. Retry after the other operation finishes; after a crash, remove .write.lock only after confirming no writer is running.") from exc
    try:
        yield
    finally:
        lock.rmdir()


def atomic_text(path, text):
    fd, temporary = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def init_workspace(workspace, name, language):
    require_text({"name": name}, "name")
    if language not in ("en", "zh"):
        raise WorkspaceError("Language must be en or zh")
    root = Path(workspace).expanduser().absolute()
    try:
        root.mkdir(parents=True, exist_ok=False)
    except FileExistsError as exc:
        raise WorkspaceError(f"Workspace already exists; no files changed: {root}") from exc
    try:
        (root / "records").mkdir()
        (root / "sources").mkdir()
        project = {"schemaVersion": 1, "name": name, "language": language, "createdAt": now()}
        atomic_text(root / "project.json", serialized(project, pretty=True) + "\n")
    except Exception:
        shutil.rmtree(root)
        raise
    return {"workspace": str(root.resolve()), "project": project}


def load_history(root, kind):
    path = artifact(root, "records", f"{kind}.jsonl")
    history, revisions = [], {}
    if not path.exists():
        return history
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            raise WorkspaceError(f"Empty record in {path.name}:{line_number}")
        record = parse_json(line)
        if not isinstance(record, dict) or not isinstance(record.get("id"), str) or not ID_PATTERN.fullmatch(record["id"]):
            raise WorkspaceError(f"Invalid record ID in {path.name}:{line_number}")
        expected = revisions.get(record["id"], 0) + 1
        if type(record.get("revision")) is not int or record["revision"] != expected:
            raise WorkspaceError(f"Broken revision history in {path.name}:{line_number}")
        require_text(record, "recordedAt")
        validate_data(kind, record.get("data"))
        if kind == "evidence":
            binding = record.get("sourceBinding")
            if (not isinstance(binding, dict) or not isinstance(binding.get("sha256"), str)
                    or not re.fullmatch(r"[a-f0-9]{64}", binding["sha256"])
                    or binding.get("quoteMatched") is not True
                    or not isinstance(binding.get("sourcePath"), str)
                    or not isinstance(binding.get("quoteSha256"), str)
                    or not re.fullmatch(r"[a-f0-9]{64}", binding["quoteSha256"])
                    or binding.get("kind") not in CHOICES["evidence"]["kind"]):
                raise WorkspaceError(f"Missing evidence binding in {path.name}:{line_number}")
            if "manifest" in binding:
                manifest = binding["manifest"]
                if not isinstance(manifest, dict) or any(
                        not isinstance(manifest.get(key), str) or not manifest[key].strip()
                        for key in ("path", "sha256", "originalPath", "originalSha256", "pageSha256")):
                    raise WorkspaceError(f"Invalid manifest binding in {path.name}:{line_number}")
        revisions[record["id"]] = record["revision"]
        history.append(record)
    return history


def latest_records(history):
    return list({record["id"]: record for record in history}.values())


def evidence_source(root, source_path):
    path = Path(source_path).expanduser()
    if not path.is_absolute():
        path = (root / path).resolve()
        if not path.is_relative_to(root):
            raise WorkspaceError("Relative sourcePath must stay within the workspace; use an explicit absolute path for external sources")
    return path


def bind_evidence(root, data):
    path = evidence_source(root, data["sourcePath"])
    try:
        source = path.read_bytes()
        text = source.decode("utf-8")
    except (OSError, UnicodeError) as exc:
        raise WorkspaceError(f"Evidence needs an available UTF-8 text source: {path}; {exc}") from exc
    if data["quote"] not in text:
        raise WorkspaceError("Evidence quote does not match the source text literally; preserve exact source wording")
    binding = {"sha256": hashlib.sha256(source).hexdigest(), "sourcePath": data["sourcePath"],
               "quoteMatched": True, "quoteSha256": hashlib.sha256(data["quote"].encode("utf-8")).hexdigest(),
               "kind": data["kind"]}
    if data.get("sourceManifest") is not None:
        require_text(data, "sourceManifest")
        binding["manifest"] = bind_manifest(root, data, binding["sha256"])
    return binding


def bind_manifest(root, data, page_hash):
    manifest_path = evidence_source(root, data["sourceManifest"])
    raw = manifest_path.read_bytes()
    manifest = parse_json(raw.decode("utf-8"))
    if not isinstance(manifest, dict) or not isinstance(manifest.get("original"), dict) or not isinstance(manifest.get("pages"), list):
        raise WorkspaceError("sourceManifest must contain original {path, sha256} and pages")
    original = manifest["original"]
    require_text(original, "path")
    require_text(original, "sha256")
    def local_path(value):
        path = Path(value).expanduser()
        return path.resolve() if path.is_absolute() else (manifest_path.parent / path).resolve()
    original_path = local_path(original["path"])
    original_hash = hashlib.sha256(original_path.read_bytes()).hexdigest()
    if original_hash != original["sha256"]:
        raise WorkspaceError("Original source has changed since ingestion; refresh extracted pages before recording evidence")
    source_path = evidence_source(root, data["sourcePath"]).resolve()
    page = next((page for page in manifest["pages"] if isinstance(page, dict)
                 and isinstance(page.get("path"), str) and local_path(page["path"]) == source_path), None)
    if page is None or page.get("sha256") != page_hash:
        raise WorkspaceError("Evidence source is not a matching page in sourceManifest")
    return {"path": data["sourceManifest"], "sha256": hashlib.sha256(raw).hexdigest(),
            "originalPath": str(original_path), "originalSha256": original_hash, "pageSha256": page_hash}


def record_data(workspace, kind, payload):
    root, _ = project_at(workspace)
    if kind not in KINDS or not isinstance(payload, dict):
        raise WorkspaceError("A supported kind and a JSON input object are required")
    if "data" in payload:
        if set(payload) - {"id", "expectedRevision", "data"}:
            raise WorkspaceError("Record envelope supports only id, expectedRevision, data; keep scientific fields inside data")
        data, record_id, expected = payload["data"], payload.get("id"), payload.get("expectedRevision")
    else:
        data, record_id, expected = payload, None, None
    validate_data(kind, data)
    if record_id is None:
        record_id = f"{kind}-{uuid4().hex}"
    if not isinstance(record_id, str) or not ID_PATTERN.fullmatch(record_id):
        raise WorkspaceError("Record ID must use 1–128 letters, digits, dots, underscores or hyphens and start with a letter or digit")
    if expected is not None and (type(expected) is not int or expected < 0):
        raise WorkspaceError("expectedRevision must be a non-negative integer")
    with workspace_lock(root):
        history = load_history(root, kind)
        current = next((row for row in reversed(history) if row["id"] == record_id), None)
        revision = current["revision"] if current else 0
        if current and expected is None:
            raise WorkspaceError(f"Record {record_id} already exists; supply expectedRevision={revision} to revise it")
        if expected is not None and expected != revision:
            raise WorkspaceError(f"Revision conflict: expected {expected}, current {revision}; no files changed")
        record = {"id": record_id, "revision": revision + 1, "recordedAt": now(), "data": data}
        if kind == "evidence":
            record["sourceBinding"] = bind_evidence(root, data)
        path = artifact(root, "records", f"{kind}.jsonl")
        old = path.read_text(encoding="utf-8") if path.exists() else ""
        if old and not old.endswith("\n"):
            old += "\n"
        atomic_text(path, old + serialized(record) + "\n")
    return record


def check_evidence(root, record):
    data, binding = record["data"], record["sourceBinding"]
    result = {"id": record["id"], "revision": record["revision"], "sourceKind": data["kind"],
              "status": "current", "quoteMatched": False, "semanticValidation": "not-performed"}
    if binding.get("sourcePath") != data["sourcePath"]:
        return {**result, "status": "invalid-binding", "reason": "Source path differs from recorded binding"}
    if (binding.get("quoteSha256") != hashlib.sha256(data["quote"].encode("utf-8")).hexdigest()
            or binding.get("kind") != data["kind"]):
        return {**result, "status": "invalid-binding", "reason": "Quote or source kind differs from recorded binding"}
    try:
        source = evidence_source(root, data["sourcePath"]).read_bytes()
    except (OSError, WorkspaceError) as exc:
        return {**result, "status": "unavailable", "reason": str(exc)}
    result["sha256"] = hashlib.sha256(source).hexdigest()
    try:
        result["quoteMatched"] = data["quote"] in source.decode("utf-8")
    except UnicodeError:
        return {**result, "status": "unreadable", "reason": "Source is not UTF-8 text"}
    if result["sha256"] != binding["sha256"]:
        result["status"] = "stale"
    elif not result["quoteMatched"]:
        result["status"] = "quote-mismatch"
    manifest = binding.get("manifest")
    if (data.get("sourceManifest") is not None or manifest is not None) and (
            not isinstance(manifest, dict) or manifest.get("path") != data.get("sourceManifest")):
        return {**result, "status": "invalid-binding", "reason": "Manifest differs from recorded binding"}
    if manifest:
        try:
            manifest_hash = hashlib.sha256(evidence_source(root, manifest["path"]).read_bytes()).hexdigest()
            original_hash = hashlib.sha256(Path(manifest["originalPath"]).read_bytes()).hexdigest()
        except (OSError, WorkspaceError) as exc:
            return {**result, "status": "unavailable", "reason": str(exc)}
        changed = []
        if manifest_hash != manifest["sha256"]:
            changed.append("manifest")
        if original_hash != manifest["originalSha256"]:
            changed.append("original-source")
        if changed:
            result.update(status="stale", changedComponents=changed)
    return result


def verify_snapshot(root, histories):
    latest = {kind: latest_records(rows) for kind, rows in histories.items()}
    checks = [check_evidence(root, row) for row in histories["evidence"]]
    current_checks = [check for check in checks if any(
        row["id"] == check["id"] and row["revision"] == check["revision"] for row in latest["evidence"])]
    issues = []
    for kind, rows in latest.items():
        for row in rows:
            for field, target in (("evidenceIds", "evidence"), ("experimentIds", "experiment")):
                known = {item["id"] for item in latest[target]}
                for ref in row["data"].get(field, []):
                    if ref not in known:
                        issues.append({"kind": kind, "id": row["id"], "field": field, "missingId": ref})
    return {"checkedAt": now(), "status": "attention-required" if issues or any(
        check["status"] != "current" for check in current_checks) else "current",
        "meaning": "Source integrity and literal quote checks only; scientific entailment and experimental validity are not verified.",
        "recordCounts": {kind: len(rows) for kind, rows in latest.items()},
        "historyCounts": {kind: len(rows) for kind, rows in histories.items()},
        "evidence": checks, "referenceIssues": issues}


def snapshot(workspace):
    root, project = project_at(workspace)
    with workspace_lock(root):
        histories = {kind: load_history(root, kind) for kind in KINDS}
    return root, project, histories


def verify_workspace(workspace):
    root, _, histories = snapshot(workspace)
    return verify_snapshot(root, histories)


def cell_value(value):
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        return serialized(value)
    if isinstance(value, str) and value.lstrip(" \t\r\n\ufeff").startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def table_rows(kind, records, verification):
    checks = {(row["id"], row["revision"]): row for row in verification["evidence"]}
    headers = ["id", "revision", "recordedAt", *COLUMNS[kind]]
    if kind == "evidence":
        headers += ["source_sha256", "source_status", "quote_matched", "semantic_validation"]
    headers += ["data_json"]
    rows = []
    for record in records:
        data = record["data"]
        row = [record["id"], record["revision"], record["recordedAt"], *(data.get(key) for key in COLUMNS[kind])]
        if kind == "evidence":
            check = checks[(record["id"], record["revision"])]
            row += [record["sourceBinding"]["sha256"], check["status"], check["quoteMatched"], "not-performed"]
        rows.append([cell_value(value) for value in [*row, serialized(data)]])
    return headers, rows


def flattened_fields(value, prefix):
    """Expose supplied provenance fields without guessing their meaning or values."""
    if not isinstance(value, dict):
        return {}
    result = {}
    for key, item in value.items():
        segment = key.replace("\\", "\\\\").replace(".", "\\.")
        name = f"{prefix}.{segment}"
        if isinstance(item, dict) and item:
            result.update(flattened_fields(item, name))
        else:
            result[name] = item
    return result


def supplied_field(measurement, experiment, *keys):
    for data in (measurement, experiment):
        for key in keys:
            if key in data:
                return data[key]
    return None


def measurement_value_status(experiment, measurement):
    if measurement["value"] is not None:
        return "recorded"
    if experiment["status"] in ("planned", "cancelled"):
        return "not-performed"
    states = [re.sub(r"[\s_]+", "-", value.strip().casefold()) for value in (
        measurement.get("measurementStatus"), measurement.get("status"), measurement.get("qualifier")) if isinstance(value, str)]
    for state in states:
        if state in ("not-performed", "not-measured", "not-executed"):
            return "not-performed"
        if state == "not-detected":
            return "not-detected"
        if state in ("below-detection-limit", "below-limit-of-detection"):
            return "below-detection-limit"
        if state in ("below-quantification-limit", "below-limit-of-quantification"):
            return "below-quantification-limit"
    # An unrecognized supplied qualifier remains visible; do not interpret ND,
    # inequalities or domain-specific labels as a numeric value or absence.
    if measurement.get("qualifier") not in (None, ""):
        return "qualified"
    return "missing"


def experiment_tables(records):
    conditions = sorted({key for row in records for key in row["data"]["conditions"]})
    condition_details = [flattened_fields({key: value for key, value in row["data"]["conditions"].items()
                                          if isinstance(value, dict)}, "condition_detail") for row in records]
    detail_headers = sorted({key for details in condition_details for key in details})
    condition_headers = ["experiment_id", "revision", "label", "status", "candidateId", *(f"condition.{key}" for key in conditions),
                         *detail_headers, "evidenceIds", "duplicateStatus", "duplicateImport", "duplicateReference", "duplicateReview", "source", "data_json"]
    condition_rows, measurement_rows = [], []
    base_fields = {"metric", "value", "unit", "method", "source", "uncertainty", "qualifier", "calibration", "limitOfDetection"}
    measurements = [(record, index, measurement) for record in records
                    for index, measurement in enumerate(record["data"]["measurements"], 1)]
    measurement_details = []
    for record, _, measurement in measurements:
        details = flattened_fields(measurement.get("source"), "source")
        details.update(flattened_fields(record["data"].get("source"), "experiment.source"))
        details.update(flattened_fields({key: value for key, value in measurement.items() if key not in base_fields}, "measurement"))
        measurement_details.append(details)
    provenance_headers = sorted({key for details in measurement_details for key in details})
    measurement_headers = ["experiment_id", "revision", "label", "measurement_index", "metric", "value", "value_status", "unit",
                           "method", "source", "uncertainty", "qualifier", "calibration", "limitOfDetection",
                           "experiment_status", "measurement_status", "duplicate_status", "duplicate_import", "duplicate_reference",
                           "duplicate_review", "experiment_source", *provenance_headers, "measurement_json"]
    duplicate_keys = ("duplicateOfSourceRow", "duplicateOf", "duplicateReference", "duplicateOfRecordId")
    for record, details in zip(records, condition_details):
        data = record["data"]
        condition_rows.append([cell_value(value) for value in [record["id"], record["revision"], data["label"],
            data["status"], data.get("candidateId"), *(data["conditions"].get(key) for key in conditions),
            *(details.get(key) for key in detail_headers), data.get("evidenceIds"), data.get("duplicateStatus"), data.get("duplicateImport"),
            supplied_field({}, data, *duplicate_keys), data.get("duplicateReview"), data.get("source"), serialized(data)]])
    for (record, index, measurement), details in zip(measurements, measurement_details):
        data = record["data"]
        measurement_rows.append([cell_value(value) for value in [record["id"], record["revision"], data["label"], index,
            measurement["metric"], measurement["value"], measurement_value_status(data, measurement),
            measurement["unit"], measurement["method"], measurement.get("source"), measurement.get("uncertainty"),
            measurement.get("qualifier"), measurement.get("calibration"), measurement.get("limitOfDetection"),
            data["status"], supplied_field(measurement, {}, "measurementStatus", "status"),
            supplied_field(measurement, data, "duplicateStatus"), supplied_field(measurement, data, "duplicateImport"),
            supplied_field(measurement, data, *duplicate_keys), supplied_field(measurement, data, "duplicateReview"), data.get("source"),
            *(details.get(key) for key in provenance_headers), serialized(measurement)]])
    return {"condition-matrix": (condition_headers, condition_rows), "measurements": (measurement_headers, measurement_rows)}


def html_report(project, latest, verification):
    en = project["language"] == "en"
    def t(english, chinese):
        return english if en else chinese
    def esc(value):
        return html.escape(str(value), quote=True)
    def render(value):
        if value is None:
            return '<span class="muted">' + t("Not recorded", "未记录") + "</span>"
        if isinstance(value, dict):
            return "<dl>" + "".join(f"<dt>{esc(key)}</dt><dd>{render(item)}</dd>" for key, item in value.items()) + "</dl>"
        if isinstance(value, list):
            return "<ul>" + "".join(f"<li>{render(item)}</li>" for item in value) + "</ul>" if value else "[]"
        return '<span class="text">' + esc(value) + "</span>"
    checks = {(row["id"], row["revision"]): row for row in verification["evidence"]}
    content = [f"<h1>{esc(project['name'])}</h1>", f"<p>{t('Research summary', '研究汇总')}</p>",
        "<p>" + t("Compiled from saved records. Export performs no new research. Source checks establish byte integrity and literal quote matches only, not scientific validity.",
                   "根据已保存记录汇总；导出不开展新的研究。来源核对仅检查文件完整性及原文匹配，不验证科学结论。") + "</p>",
        f"<p>{t('Integrity status', '完整性状态')}: <strong>{esc(verification['status'])}</strong></p>"]
    for kind in KINDS:
        content.append(f"<section><h2>{TITLES[kind][0 if en else 1]}</h2>")
        if not latest[kind]:
            content.append("<p>" + t("No saved records.", "暂无已保存记录。") + "</p>")
        for record in latest[kind]:
            content.append(f"<article><h3>{esc(record['id'])} · v{record['revision']}</h3><p class=muted>{esc(record['recordedAt'])}</p>")
            if kind == "evidence":
                check = checks[(record["id"], record["revision"])]
                content.append(f"<p><strong>{t('Source status', '来源状态')}: {esc(check['status'])}</strong> · {esc(record['data']['kind'])}</p>")
            content.append(render(record["data"]) + "</article>")
        content.append("</section>")
    if verification["referenceIssues"]:
        content.append("<h2>" + t("Unresolved references", "待核对的记录引用") + "</h2>" + render(verification["referenceIssues"]))
    style = "body{font:15px/1.55 Arial,sans-serif;color:#1b303d;max-width:1100px;margin:40px auto;padding:0 24px}h1{font-size:30px}h2{border-bottom:2px solid #dbe9ee;padding-top:24px}article{border:1px solid #dbe9ee;padding:16px 20px;margin:16px 0;border-radius:6px}h3{margin:0 0 8px}dl{display:grid;grid-template-columns:minmax(130px,1fr) minmax(0,5fr);gap:8px 16px}dt{font-weight:bold}dd{margin:0;overflow-wrap:anywhere}dd dl{display:block}dd dt{margin-top:8px}ul{padding-left:20px;margin:0}.text{white-space:pre-wrap}.muted{color:#637783}@media print{body{margin:0;font-size:10pt}article{break-inside:avoid}h2,h3{break-after:avoid}}"
    return f'<!doctype html><html lang="{project["language"]}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{esc(project["name"])}</title><style>{style}</style><body>' + "\n".join(content) + "</body></html>\n"


def markdown_report(project, latest, verification):
    en = project["language"] == "en"
    def t(english, chinese):
        return english if en else chinese
    def safe(value):
        # All scientific wording is retained; escape Markdown and HTML controls.
        return re.sub(r"([\\`*_{}\[\]()#+.!|<>])", r"\\\1", str(value))
    def scalar(value):
        return t("Not recorded", "未记录") if value is None else safe(value)
    def render(value, indent=0):
        prefix = " " * indent
        if isinstance(value, dict):
            if not value:
                return [prefix + t("No fields supplied.", "未提供字段。")]
            rendered = []
            for key, item in value.items():
                if isinstance(item, (dict, list)):
                    rendered += [prefix + f"- **{safe(key)}**:", "", *render(item, indent + 2), ""]
                else:
                    parts = scalar(item).splitlines() or [""]
                    rendered += [prefix + f"- **{safe(key)}**: {parts[0]}",
                                 *(prefix + "  " + line for line in parts[1:])]
            return rendered
        if isinstance(value, list):
            if not value:
                return [prefix + t("No items supplied.", "未提供条目。")]
            rendered = []
            for index, item in enumerate(value, 1):
                marker = f"{index}. "
                if isinstance(item, (dict, list)):
                    rendered += [prefix + marker, "", *render(item, indent + len(marker)), ""]
                else:
                    parts = scalar(item).splitlines() or [""]
                    rendered += [prefix + marker + parts[0],
                                 *(prefix + " " * len(marker) + line for line in parts[1:])]
            return rendered
        return [prefix + line for line in scalar(value).splitlines()]
    lines = [f"# {safe(project['name'])}", "", t("Research summary", "研究汇总"), "",
             t("Compiled from saved records. No new research or scientific validation was performed during export.",
               "本汇总根据已保存记录生成；导出未开展新的研究或科学验证。"), "",
             t("Source checks confirm byte integrity and literal quotations only, not scientific support. Candidate structures and predicted products remain proposals unless supported by separately recorded observations.",
               "来源核对仅检查文件完整性和原文匹配，不验证科学解释。候选结构与预测产物仍属于建议，除非有单独保存的实际观察支持。"), "",
             f"{t('Integrity status', '完整性状态')}: {verification['status']}", ""]
    checks = {(row["id"], row["revision"]): row for row in verification["evidence"]}
    for kind in KINDS:
        lines += [f"## {TITLES[kind][0 if en else 1]}", ""]
        if not latest[kind]:
            lines += [t("No saved records.", "暂无已保存记录。"), ""]
        for record in latest[kind]:
            data = record["data"]
            lines += [f"### {safe(record['id'])} · v{record['revision']}", "",
                      f"{t('Recorded', '保存时间')}: {record['recordedAt']}", ""]
            if kind == "evidence":
                check = checks[(record["id"], record["revision"])]
                lines += [f"**{t('Source status', '来源状态')}: {check['status']}**; {safe(data['kind'])}", "",
                          t("Literal quote; applicability of the claim requires review:", "原文引述；论断适用性仍需审阅："), "",
                          *["> " + safe(line) for line in data["quote"].splitlines()], ""]
            for key, value in data.items():
                if kind == "evidence" and key == "quote":
                    continue
                lines += [f"#### {safe(key)}", "", *render(value), ""]
    if verification["referenceIssues"]:
        lines += ["## " + t("Unresolved record references", "待核对的记录引用"), ""]
        for issue in verification["referenceIssues"]:
            lines += [f"- {safe(issue['kind'])}/{safe(issue['id'])}: {safe(issue['field'])} → {safe(issue['missingId'])}"]
    return "\n".join(lines) + "\n"


def export_workspace(workspace, output, xlsx=False):
    root, project, histories = snapshot(workspace)
    verification = verify_snapshot(root, histories)
    latest = {kind: latest_records(rows) for kind, rows in histories.items()}
    tables = {kind: table_rows(kind, rows, verification) for kind, rows in latest.items()}
    tables.update(experiment_tables(latest["experiment"]))
    if xlsx:
        try:
            from openpyxl import Workbook
            from openpyxl.styles import Font
        except ImportError as exc:
            raise WorkspaceError("XLSX export requires optional openpyxl. Markdown and CSV need only Python; retry without --xlsx or install openpyxl in your existing environment.") from exc
        for headers, rows in tables.values():
            if any(isinstance(value, str) and (len(value) > 32767 or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", value))
                   for row in [headers, *rows] for value in row):
                raise WorkspaceError("Data exceeds Excel text limits or contains unsupported control characters; export without --xlsx to preserve it losslessly")
    destination = Path(output).expanduser().absolute()
    try:
        destination.mkdir(parents=True, exist_ok=False)
    except FileExistsError as exc:
        raise WorkspaceError(f"Export destination already exists; no files changed: {destination}") from exc
    try:
        (destination / "research-report.md").write_text(markdown_report(project, latest, verification), encoding="utf-8")
        (destination / "research-report.html").write_text(html_report(project, latest, verification), encoding="utf-8")
        for kind, (headers, rows) in tables.items():
            with (destination / f"{kind}.csv").open("w", encoding="utf-8-sig", newline="") as handle:
                writer = csv.writer(handle)
                writer.writerow(headers)
                writer.writerows(rows)
        # Complete immutable history and supplied fields remain available in the export.
        (destination / "records.json").write_text(serialized({"project": project, "histories": histories}, pretty=True) + "\n", encoding="utf-8")
        (destination / "verification.json").write_text(serialized(verification, pretty=True) + "\n", encoding="utf-8")
        if xlsx:
            workbook = Workbook()
            workbook.remove(workbook.active)
            for kind, (headers, rows) in tables.items():
                sheet = workbook.create_sheet(kind)
                sheet.append(headers)
                for row in rows:
                    sheet.append(row)
                sheet.freeze_panes = "A2"
                sheet.auto_filter.ref = sheet.dimensions
                for cell in sheet[1]:
                    cell.font = Font(bold=True)
                for column in sheet.columns:
                    sheet.column_dimensions[column[0].column_letter].width = 24
            workbook.save(destination / "research-records.xlsx")
    except Exception:
        shutil.rmtree(destination)
        raise
    return {"output": str(destination.resolve()), "files": sorted(path.name for path in destination.iterdir()),
            "verificationStatus": verification["status"], "recordCounts": verification["recordCounts"]}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    init = commands.add_parser("init", help="Create a new workspace; existing paths are never overwritten")
    init.add_argument("--workspace", required=True)
    init.add_argument("--name", required=True)
    init.add_argument("--language", choices=("en", "zh"), default="en")
    record = commands.add_parser("record", help="Append a validated research record or explicit revision")
    record.add_argument("--workspace", required=True)
    record.add_argument("--kind", choices=KINDS, required=True)
    record.add_argument("--input", required=True, help="UTF-8 JSON file containing data or {id, expectedRevision, data}")
    verify = commands.add_parser("verify", help="Check source integrity, literal quotations and record references")
    verify.add_argument("--workspace", required=True)
    export = commands.add_parser("export", help="Export Markdown, CSV and history to a new directory")
    export.add_argument("--workspace", required=True)
    export.add_argument("--output", required=True)
    export.add_argument("--xlsx", action="store_true")
    args = parser.parse_args(argv)
    try:
        if args.command == "init":
            result = init_workspace(args.workspace, args.name, args.language)
        elif args.command == "record":
            result = record_data(args.workspace, args.kind, parse_json(Path(args.input).expanduser().read_text(encoding="utf-8")))
        elif args.command == "verify":
            result = verify_workspace(args.workspace)
        else:
            result = export_workspace(args.workspace, args.output, args.xlsx)
        print(serialized(result, pretty=True))
        return 1 if args.command == "verify" and result["status"] != "current" else 0
    except (WorkspaceError, OSError, UnicodeError, ValueError) as exc:
        print(serialized({"error": str(exc)}), file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())

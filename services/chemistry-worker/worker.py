#!/usr/bin/env python3
"""Minimal ChemMind chemistry Worker protocol implementation.

This process reads exactly one JSON Task Envelope from stdin and writes exactly
one JSON result to stdout. It has no database, credential, network, or formal
record authority.
"""

from __future__ import annotations

import json
import sys
from typing import Any


PROTOCOL_VERSION = "worker-protocol-v1"
WORKER_TYPE = "chemistry-worker"
WORKER_VERSION = "chemistry-worker-v1"
OPERATIONS = ("health", "reaction-input-audit")


class WorkerInputError(ValueError):
    pass


def _required_text(value: Any, field: str) -> str:
    normalized = str(value or "").strip()
    if not normalized:
        raise WorkerInputError(f"{field} is required")
    return normalized


def _base_result(task: dict[str, Any], status: str) -> dict[str, Any]:
    return {
        "protocolVersion": PROTOCOL_VERSION,
        "requestId": _required_text(task.get("requestId"), "requestId"),
        "workerType": WORKER_TYPE,
        "workerVersion": WORKER_VERSION,
        "outputSchema": _required_text(task.get("outputSchema"), "outputSchema"),
        "status": status,
        "artifacts": [],
        "observations": [],
        "uncertainties": [],
        "metrics": {},
        "error": None,
    }


def _health(task: dict[str, Any]) -> dict[str, Any]:
    result = _base_result(task, "completed")
    result["observations"] = [{
        "kind": "worker-health",
        "protocolVersion": PROTOCOL_VERSION,
        "capabilities": list(OPERATIONS),
        "chemistryToolkit": None,
        "rdkitAvailable": False,
        "note": "Python RDKit is intentionally not enabled in this foundation slice.",
    }]
    result["metrics"] = {"artifactCount": 0, "observationCount": 1}
    return result


def _reaction_input_audit(task: dict[str, Any]) -> dict[str, Any]:
    payload = task.get("payload")
    if not isinstance(payload, dict):
        raise WorkerInputError("payload must be an object")
    components = payload.get("components")
    if not isinstance(components, list):
        raise WorkerInputError("payload.components must be an array")
    if len(components) > 200:
        raise WorkerInputError("payload.components contains too many records")

    normalized: list[dict[str, Any]] = []
    missing_structures: list[str] = []
    role_counts: dict[str, int] = {}
    for index, component in enumerate(components):
        if not isinstance(component, dict):
            raise WorkerInputError(f"payload.components.{index} must be an object")
        role = _required_text(component.get("role"), f"payload.components.{index}.role")
        name = str(component.get("name") or "").strip()
        smiles = str(component.get("smiles") or "").strip()
        role_counts[role] = role_counts.get(role, 0) + 1
        if role in ("reactant", "product") and not smiles:
            missing_structures.append(f"components.{index}.smiles")
        normalized.append({"position": index, "role": role, "name": name, "rawSmiles": smiles})

    uncertainties: list[str] = []
    if role_counts.get("reactant", 0) == 0:
        uncertainties.append("No reactant component was supplied.")
    if role_counts.get("product", 0) == 0:
        uncertainties.append("No product component was supplied.")
    if missing_structures:
        uncertainties.append("One or more structural reactant/product SMILES values are missing.")

    status = "completed" if not uncertainties else "limited"
    result = _base_result(task, status)
    result["artifacts"] = [{
        "artifactType": "reaction-input-audit",
        "schemaVersion": "reaction-input-audit-v1",
        "components": normalized,
        "roleCounts": role_counts,
        "missingStructureFields": missing_structures,
        "formalRecordReady": False,
        "chemistryEncodingPerformed": False,
    }]
    result["observations"] = [{
        "kind": "input-contract-audit",
        "componentCount": len(normalized),
        "requiredRolesPresent": role_counts.get("reactant", 0) > 0 and role_counts.get("product", 0) > 0,
    }]
    result["uncertainties"] = uncertainties
    result["metrics"] = {"componentCount": len(normalized), "missingStructureCount": len(missing_structures)}
    return result


def execute(task: dict[str, Any]) -> dict[str, Any]:
    if task.get("protocolVersion") != PROTOCOL_VERSION:
        raise WorkerInputError("protocolVersion is not supported")
    if task.get("workerType") != WORKER_TYPE:
        raise WorkerInputError("workerType is not supported")
    operation = _required_text(task.get("operation"), "operation")
    allowed_capabilities = task.get("allowedCapabilities")
    if not isinstance(allowed_capabilities, list) or operation not in allowed_capabilities:
        raise WorkerInputError("operation is not allowed by the Task Envelope")
    if operation == "health":
        return _health(task)
    if operation == "reaction-input-audit":
        return _reaction_input_audit(task)
    raise WorkerInputError("operation is not supported")


def main() -> int:
    task: dict[str, Any] = {}
    try:
        line = sys.stdin.readline()
        if not line or sys.stdin.readline():
            raise WorkerInputError("exactly one JSON Task Envelope is required")
        task = json.loads(line)
        if not isinstance(task, dict):
            raise WorkerInputError("Task Envelope must be an object")
        result = execute(task)
    except (json.JSONDecodeError, WorkerInputError) as error:
        request_id = "unknown"
        try:
            request_id = str(task.get("requestId") or "unknown")  # type: ignore[name-defined]
        except Exception:
            pass
        result = {
            "protocolVersion": PROTOCOL_VERSION,
            "requestId": request_id,
            "workerType": WORKER_TYPE,
            "workerVersion": WORKER_VERSION,
            "outputSchema": str(task.get("outputSchema") or "worker-error-v1"),
            "status": "failed",
            "artifacts": [],
            "observations": [],
            "uncertainties": [],
            "metrics": {},
            "error": {"code": "WORKER_INPUT_INVALID", "message": str(error)},
        }
    sys.stdout.write(json.dumps(result, separators=(",", ":"), ensure_ascii=True))
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

# ChemMind Worker Protocol

`worker-protocol-v1` connects the Node Harness control plane to isolated Python
computation Workers. It is not a direct browser-to-Python API.

```text
React
  -> Node REST API
  -> Node Harness: policy, Run, Context, Capability, audit
  -> isolated Worker Transport
  -> Python Chemistry/RAG Worker
  -> structured Worker Result
  -> Node Verifier and PostgreSQL Ledger
```

## Task Envelope

Every request fixes protocol, Run, Step, Project, Agent, Role, operation,
information cutoff, input references, allowed capabilities, budgets, output
contract and side-effect level. The payload is bounded and secret-scanned.

```json
{
  "protocolVersion": "worker-protocol-v1",
  "requestId": "WRK-REQ-001",
  "runId": "RUN-001",
  "runStateVersion": 4,
  "stepId": "STEP-001",
  "projectId": "PRJ-001",
  "agentId": "chemistry-extractor-001",
  "roleId": "chemistry-extractor",
  "workerType": "chemistry-worker",
  "operation": "reaction-input-audit",
  "inputRefs": ["ART-001"],
  "allowedCapabilities": ["reaction-input-audit"],
  "informationCutoff": "2026-08-28T00:00:00.000Z",
  "payload": { "components": [] },
  "budget": { "maxDurationMs": 5000, "maxOutputBytes": 100000 },
  "outputSchema": "reaction-input-audit-v1",
  "sideEffectLevel": "read-only"
}
```

## Worker Result

The Worker returns only structured Artifacts, Observations, uncertainties,
metrics and a bounded error. Request identity must match exactly. The Node
adapter validates and secret-scans the result, then adds request/response hashes.

The Worker never receives or returns:

- database credentials or direct database authority;
- Capability Token values or Tool credentials;
- arbitrary filesystem paths;
- external network authority;
- Workflow transition or approval authority;
- permission to write Evidence, Hypothesis, Reaction or Experiment records.

## Current Slice

`services/chemistry-worker` implements `health` and
`reaction-input-audit` using the Python standard library. The audit checks input
roles and missing structural fields; it explicitly reports that chemistry
encoding was not performed and that the result is not ready for a formal record.

The Node adapter, isolated ProcessSandbox transport and append-only Worker
Invocation ledger now exist. The Harness copies only the approved `.py`
entrypoint into a per-Run Sandbox, passes the Task over bounded stdin, propagates
timeout/cancellation, and records non-secret request/response hashes, status,
version, isolation, counts and duration. Step authorization uses a separate
`allowedWorkerCapabilities` list; existing Steps default to no Worker access.

`./setup.sh` defaults `AUTO_R_ENABLE_PYTHON_WORKERS` to `true` and runs
`npm run verify:worker` on macOS and Linux. Run the same command in a terminal
on the target host to renew verification. The command reads the local `.env`;
an exported `AUTO_R_PYTHON_EXECUTABLE` takes precedence. `ready` requires both
the enable flag and a valid `runtime/state/python-worker-isolation-attestation.json`.
Failed verification invalidates the previous attestation. The
attestation is bound to platform, architecture, Node version, Python runtime
identity, ProcessSandbox source hash, Worker source hash, all required security
checks and a 30-day lifetime. Editing the runtime or source invalidates it.
On macOS the default is the shared Python 3.11 interpreter at
`$HOME/miniforge3/envs/autoresearch/bin/python`. See [Python runtime](python-runtime.md).
Python RDKit, MolTransformer, dense RAG and Graph RAG are later Worker
capabilities, not claims of this slice.

The first production-shaped consumer is the Reaction Input Audit endpoint. It
uses a Harness-owned `waiting-for-worker` Step, a default-empty independent
Worker capability allowlist, ProcessSandbox execution, append-only Invocation
lineage, Context Manifest, Node `worker-audit-verifier-v1`, a `review` Artifact
and a distinct researcher `worker-audit` approval. Acceptance means the audit
was reviewed; it does not mean the chemistry is valid and does not create a
Reaction record.

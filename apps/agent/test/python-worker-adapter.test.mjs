import assert from "node:assert/strict";
import test from "node:test";
import {
  DisabledPythonWorkerAdapter,
  ProcessSandboxPythonWorkerTransport,
  PythonWorkerAdapter,
  StdioPythonWorkerTransport
} from "../src/index.mjs";

const task = {
  protocolVersion: "worker-protocol-v1",
  requestId: "WRK-REQ-001",
  runId: "RUN-001",
  runStateVersion: 4,
  stepId: "STEP-001",
  projectId: "PRJ-001",
  agentId: "chemistry-extractor-001",
  roleId: "chemistry-extractor",
  workerType: "chemistry-worker",
  operation: "reaction-input-audit",
  inputRefs: ["ART-001"],
  allowedCapabilities: ["reaction-input-audit"],
  informationCutoff: "2026-08-28T00:00:00.000Z",
  payload: {
    components: [
      { role: "reactant", name: "aryl halide", smiles: "CCBr" },
      { role: "product", name: "coupled product", smiles: "" }
    ]
  },
  budget: { maxDurationMs: 5000, maxOutputBytes: 100000 },
  outputSchema: "reaction-input-audit-v1",
  sideEffectLevel: "read-only"
};

test("Python Worker is disabled and host execution is denied by default", async () => {
  await assert.rejects(new DisabledPythonWorkerAdapter().execute(task), (error) => error.code === "PYTHON_WORKER_DISABLED");
  const adapter = new PythonWorkerAdapter({ enabled: true, transport: new StdioPythonWorkerTransport() });
  await assert.rejects(adapter.execute(task), (error) => error.code === "PYTHON_WORKER_ISOLATION_REQUIRED");
});

test("Python Worker protocol smoke test returns a bounded draft-only audit", async () => {
  const adapter = new PythonWorkerAdapter({
    enabled: true,
    transport: new StdioPythonWorkerTransport({ allowHostExecution: true })
  });
  const result = await adapter.execute(task);
  assert.equal(result.status, "limited");
  assert.equal(result.artifacts[0].artifactType, "reaction-input-audit");
  assert.equal(result.artifacts[0].chemistryEncodingPerformed, false);
  assert.equal(result.artifacts[0].formalRecordReady, false);
  assert.equal(result.executionAuthority, "none");
  assert.equal(result.databaseWriteAuthority, false);
  assert.equal(result.networkAuthority, false);
  assert.match(result.requestHash, /^sha256:/);
  assert.match(result.responseHash, /^sha256:/);
});

test("Python Worker adapter blocks secret-like Task content before process execution", async () => {
  let called = false;
  const adapter = new PythonWorkerAdapter({
    enabled: true,
    transport: { execute: async () => { called = true; return "{}"; } }
  });
  await assert.rejects(adapter.execute({ ...task, payload: { apiKey: "secret-value" } }), (error) => error.code === "PYTHON_WORKER_SECRET_BLOCKED");
  assert.equal(called, false);
});

test("Python ProcessSandbox transport passes only bounded runtime inputs", async () => {
  let captured;
  const transport = new ProcessSandboxPythonWorkerTransport({
    processSandboxProvider: { execute: async (input) => {
      captured = input;
      return { stdout: JSON.stringify({ ok: true }) };
    } },
    sandbox: { sandboxId: "SBX-001", quota: { maxFileBytes: 100000, maxTotalBytes: 100000 } },
    workerModule: "/tmp/sandbox/scratch/worker.py",
    pythonExecutable: "/usr/bin/python3"
  });
  assert.deepEqual(JSON.parse(await transport.execute(task)), { ok: true });
  assert.equal(captured.runtime.type, "python");
  assert.equal(captured.stdin, `${JSON.stringify(task)}\n`);
  assert.equal(captured.outputByteLimit, task.budget.maxOutputBytes);
  assert.deepEqual(captured.env, { AUTO_R_WORKER_PROTOCOL: "worker-protocol-v1" });
});

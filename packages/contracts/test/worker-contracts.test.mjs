import assert from "node:assert/strict";
import test from "node:test";
import {
  WORKER_PROTOCOL_VERSION,
  WorkerContractValidationError,
  validateReactionInputAuditInput,
  validateWorkerResult,
  validateWorkerTaskEnvelope
} from "../src/worker-contracts.mjs";

const task = {
  protocolVersion: WORKER_PROTOCOL_VERSION,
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
  payload: { components: [] },
  budget: { maxDurationMs: 5000, maxOutputBytes: 100000 },
  outputSchema: "reaction-input-audit-v1",
  sideEffectLevel: "read-only"
};

test("Worker Task Envelope fixes execution bindings and budgets", () => {
  const validated = validateWorkerTaskEnvelope(task);
  assert.equal(validated.protocolVersion, WORKER_PROTOCOL_VERSION);
  assert.equal(validated.workerType, "chemistry-worker");
  assert.throws(() => validateWorkerTaskEnvelope({ ...task, sideEffectLevel: "high-risk" }), WorkerContractValidationError);
  assert.throws(() => validateWorkerTaskEnvelope({ ...task, budget: { ...task.budget, maxOutputBytes: 100 } }), WorkerContractValidationError);
});

test("Reaction Input Audit request is bounded and does not require inferred structures", () => {
  const request = validateReactionInputAuditInput({
    expectedRunStateVersion: 4,
    components: [
      { role: "reactant", name: "aryl bromide", smiles: "CCBr" },
      { role: "product", name: "unknown product", smiles: "" }
    ],
    reason: "Check whether the proposed input is structurally complete.",
    idempotencyKey: "reaction-audit-001"
  });
  assert.equal(request.components[1].smiles, "");
  assert.throws(() => validateReactionInputAuditInput({ ...request, components: [{ role: "unknown" }] }), WorkerContractValidationError);
});

test("Worker result must return the exact request binding", () => {
  const result = validateWorkerResult({
    protocolVersion: WORKER_PROTOCOL_VERSION,
    requestId: task.requestId,
    workerType: "chemistry-worker",
    workerVersion: "chemistry-worker-v1",
    outputSchema: task.outputSchema,
    status: "completed",
    artifacts: [],
    observations: [],
    uncertainties: [],
    metrics: {},
    error: null
  }, { requestId: task.requestId, workerType: task.workerType, outputSchema: task.outputSchema });
  assert.equal(result.status, "completed");
  assert.throws(() => validateWorkerResult({ ...result, requestId: "WRONG" }, { requestId: task.requestId }), WorkerContractValidationError);
});

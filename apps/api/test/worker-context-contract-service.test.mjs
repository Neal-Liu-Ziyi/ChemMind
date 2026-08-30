import assert from "node:assert/strict";
import test from "node:test";
import { buildTypedHandoffContext, compileContextManifest, evaluateContextManifestContract } from "@auto-r/agent";
import { executeIsolatedPythonWorkerTask } from "../src/services/python-worker-execution-service.mjs";

const manifest = { id: "CTX-WORKER", ...compileContextManifest({ run: { id: "RUN-1", status: "waiting-for-worker", stateVersion: 3, budget: { maxTokens: 1000 }, proposedState: {}, verifiedState: {} }, brief: { id: "BRF-1", version: 1, researchMode: "reaction-optimization", objective: "Audit", scope: [], successCriteria: [], safetyBoundaries: [], informationCutoff: "2026-08-30T00:00:00Z" }, step: { id: "STEP-1", objective: "Audit", outputSchema: "reaction-input-audit-v1", sideEffectLevel: "draft-only", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: ["reaction-input-audit"], allowedSources: ["researcher-input"] }, roleId: "chemistry-extractor", agentId: "extractor-1", handoffContext: buildTypedHandoffContext({ fromAgentId: "supervisor-1", toRole: "chemistry-extractor", objective: "Audit", requiredOutputSchema: "reaction-input-audit-v1" }), executionKind: "worker" }) };
const evaluation = { id: "CCE-WORKER", ...evaluateContextManifestContract({ manifest, expected: { executionKind: "worker", requireHandoff: true } }), contextContractHash: manifest.contextContractHash, contextHash: manifest.contextHash };
const task = { protocolVersion: "worker-protocol-v1", requestId: "WRK-1", runId: "RUN-1", runStateVersion: 3, stepId: "STEP-1", contextManifestId: manifest.id, projectId: "PRJ-1", agentId: "extractor-1", roleId: "chemistry-extractor", workerType: "chemistry-worker", operation: "reaction-input-audit", inputRefs: [], allowedCapabilities: ["reaction-input-audit"], informationCutoff: "2026-08-30T00:00:00Z", payload: { components: [] }, budget: { maxDurationMs: 1000, maxOutputBytes: 10000 }, outputSchema: "reaction-input-audit-v1", sideEffectLevel: "read-only" };

test("Python Worker rejects missing or tampered Context before Run/Sandbox execution", async () => {
  const previous = process.env.AUTO_R_ENABLE_PYTHON_WORKERS;
  process.env.AUTO_R_ENABLE_PYTHON_WORKERS = "true";
  try {
    await assert.rejects(executeIsolatedPythonWorkerTask({ ...task, contextManifestId: null }, { idempotencyKey: "worker-context-missing", attestationVerifier: async () => ({ ready: true }) }), (error) => error.code === "WORKER_CONTEXT_REQUIRED");
    await assert.rejects(executeIsolatedPythonWorkerTask(task, { idempotencyKey: "worker-context-tampered", attestationVerifier: async () => ({ ready: true }), contextLoader: async () => ({ ...manifest, context: { ...manifest.context, extra: "tampered" } }), contextEvaluationLoader: async () => evaluation }), (error) => error.code === "WORKER_CONTEXT_CONTRACT_INVALID");
  } finally {
    if (previous == null) delete process.env.AUTO_R_ENABLE_PYTHON_WORKERS; else process.env.AUTO_R_ENABLE_PYTHON_WORKERS = previous;
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { recordObservedRunFailure } from "../src/services/observed-failure-service.mjs";

const run = { id: "RUN-1", stateVersion: 4, status: "waiting-for-worker", workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2 };
const detail = { run, steps: [{ id: "STEP-1", status: "waiting-for-worker" }], failureAttributions: [], recoveryAttempts: [] };

test("Observed Worker failure routes through the unified evidence contract", async () => {
  let stored;
  const result = await recordObservedRunFailure(run.id, { expectedRunStateVersion: 4, stepId: "STEP-1", executionSource: "worker", errorCode: "WORKER_RESULT_SCHEMA_INVALID", observed: "Worker returned the wrong schema.", expected: "A schema-valid Worker result.", errorDetails: { harnessAdequate: false, alternativeExplanations: ["Worker version drift"] }, evidence: { workerInvocationIds: ["WINV-1"], contextManifestIds: ["CTX-1"] }, strategy: { operation: "reaction-input-audit" }, maxRecoveryAttempts: 1, researcherConfirmed: true }, {
    getRun: async () => detail,
    sessionStore: { failDeterministicExecution: async (...args) => { stored = args; return { ok: true }; } }
  });
  assert.equal(result.ok, true);
  assert.equal(stored[4].failureRouting.failureType, "F_ENVIRONMENT");
  assert.equal(stored[4].failureRouting.evidence.workerInvocationIds[0], "WINV-1");
  assert.equal(stored[4].failureRouting.diagnosticSideEffectLevel, "read-only");
});

test("Observed Failure rejects a stale or non-active Step", async () => {
  await assert.rejects(recordObservedRunFailure(run.id, { expectedRunStateVersion: 4, stepId: "STEP-1", executionSource: "worker", errorCode: "WORKER_FAILED", observed: "failed", expected: "success", errorDetails: {}, evidence: {}, strategy: {}, maxRecoveryAttempts: 1, researcherConfirmed: true }, { getRun: async () => ({ ...detail, run: { ...run, stateVersion: 5 } }) }), /state changed/);
});

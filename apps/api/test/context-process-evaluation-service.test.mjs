import assert from "node:assert/strict";
import test from "node:test";
import {
  createRunContextProcessEvaluationCase,
  executeRunContextProcessEvaluationCase
} from "../src/services/context-process-evaluation-service.mjs";

const baseline = {
  id: "CTX-BASE",
  runId: "RUN-1",
  contextHash: "sha256:base",
  contextTokensBeforeCompression: 1000,
  context: { observationMasking: { items: [{ maskingVersion: "observation-masking-v1", maskedHash: "sha256:masked", maskedPathHashes: ["sha256:path"], externalized: [] }] } }
};
const evaluated = {
  id: "CTX-EVALUATED",
  runId: "RUN-1",
  contextHash: "sha256:evaluated",
  memoryIds: ["MEM-1"],
  artifactIds: [],
  sourceSpanIds: [],
  foldedContextIds: ["CFD-1"],
  contextCheckpointId: "CCP-1",
  contextTokensAfterCompression: 200,
  context: {
    foldedContext: { items: [{ id: "CFD-1", foldHash: "sha256:fold", rawObservationIncluded: false, sourceSpanIds: ["LIT:p1"] }] },
    contextResume: { resumeHash: "sha256:resume", checkpointHash: "sha256:checkpoint", validationStatus: "passed", oldCapabilityLoadsReusable: false, oldSkillLoadsReusable: false, oldTokensReusable: false, oldSandboxReusable: false }
  }
};
const checkpoint = { id: "CCP-1", checkpointHash: "sha256:checkpoint", snapshot: { rawContextIncluded: false } };
const fold = { id: "CFD-1", foldHash: "sha256:fold", snapshot: { rawObservationIncluded: false, sourceSpanIds: ["LIT:p1"] } };
const resume = { id: "CRE-1", checkpointId: "CCP-1", resumeHash: "sha256:resume" };
const detail = { run: { id: "RUN-1", projectId: "PRJ-1" }, artifacts: [], memoryItems: [{ id: "MEM-1" }], contextManifests: [baseline, evaluated], contextCheckpoints: [checkpoint], contextFolds: [fold], contextResumeEvents: [resume] };

const casePayload = {
  name: "Held-out Context process",
  split: "held-out",
  baselineContextManifestId: baseline.id,
  evaluatedContextManifestId: evaluated.id,
  checkpointId: checkpoint.id,
  expectedRequiredIds: ["MEM-1", "CFD-1"],
  expectedSourceRefs: ["LIT:p1"],
  allowedContextIds: ["MEM-1", "CFD-1"],
  allowedSourceRefs: ["LIT:p1"],
  expectedFoldIds: ["CFD-1"],
  thresholds: { minRequiredIdRecall: 1, minSourceRecall: 1, minTokenReductionRatio: 0.5 },
  requireMaskingEvidence: true,
  reason: "Freeze the expected process-quality labels.",
  idempotencyKey: "case-1",
  researcherConfirmed: true
};

test("Context process Case freezes Manifest and Checkpoint hashes", async () => {
  let recorded;
  const result = await createRunContextProcessEvaluationCase("RUN-1", casePayload, {
    getRun: async () => detail,
    createCase: async (input) => { recorded = input; return { case: input, created: true }; }
  });
  assert.equal(result.created, true);
  assert.equal(recorded.baselineContextHash, baseline.contextHash);
  assert.equal(recorded.evaluatedContextHash, evaluated.contextHash);
  assert.equal(recorded.checkpointHash, checkpoint.checkpointHash);
  assert.match(recorded.definitionHash, /^sha256:/);
  await assert.rejects(
    createRunContextProcessEvaluationCase("RUN-1", { ...casePayload, allowedContextIds: ["MEM-1", "CFD-1", "MEM-FOREIGN"], idempotencyKey: "case-foreign" }, { getRun: async () => detail }),
    (error) => error.code === "CONTEXT_PROCESS_EVALUATION_GROUND_TRUTH_SCOPE_MISMATCH"
  );
});

test("Context process Run is replay-only and idempotent before evaluation work", async () => {
  const evaluationCase = {
    id: "CPEC-1",
    runId: "RUN-1",
    projectId: "PRJ-1",
    status: "active",
    baselineContextManifestId: baseline.id,
    evaluatedContextManifestId: evaluated.id,
    checkpointId: checkpoint.id,
    baselineContextHash: baseline.contextHash,
    evaluatedContextHash: evaluated.contextHash,
    checkpointHash: checkpoint.checkpointHash,
    expectedRequiredIds: casePayload.expectedRequiredIds,
    expectedSourceRefs: casePayload.expectedSourceRefs,
    allowedContextIds: casePayload.allowedContextIds,
    allowedSourceRefs: casePayload.allowedSourceRefs,
    expectedFoldIds: casePayload.expectedFoldIds,
    thresholds: casePayload.thresholds,
    requireMaskingEvidence: true
  };
  let recorded;
  const created = await executeRunContextProcessEvaluationCase("RUN-1", evaluationCase.id, { reason: "Replay frozen records.", idempotencyKey: "run-1", researcherConfirmed: true }, {
    getCase: async () => evaluationCase,
    getExisting: async () => null,
    getRun: async () => detail,
    createRun: async (input) => { recorded = input; return { run: input, created: true }; }
  });
  assert.equal(created.created, true);
  assert.equal(recorded.executionMode, "replay-only");
  assert.deepEqual(recorded.externalCalls, { model: 0, tool: 0, worker: 0 });
  assert.equal(recorded.status, "passed");

  let loaded = false;
  const replayed = await executeRunContextProcessEvaluationCase("RUN-1", evaluationCase.id, { reason: "Replay frozen records.", idempotencyKey: "run-1", researcherConfirmed: true }, {
    getCase: async () => evaluationCase,
    getExisting: async () => ({ id: "CPER-1", caseId: evaluationCase.id, runId: "RUN-1" }),
    getRun: async () => { loaded = true; return detail; }
  });
  assert.equal(replayed.created, false);
  assert.equal(loaded, false);
});

test("Context process evaluation rejects frozen input drift", async () => {
  const evaluationCase = {
    id: "CPEC-DRIFT",
    runId: "RUN-1",
    status: "active",
    baselineContextManifestId: baseline.id,
    evaluatedContextManifestId: evaluated.id,
    checkpointId: checkpoint.id,
    baselineContextHash: "sha256:changed",
    evaluatedContextHash: evaluated.contextHash,
    checkpointHash: checkpoint.checkpointHash
  };
  await assert.rejects(
    executeRunContextProcessEvaluationCase("RUN-1", evaluationCase.id, { reason: "Must fail.", idempotencyKey: "drift-1", researcherConfirmed: true }, { getCase: async () => evaluationCase, getExisting: async () => null, getRun: async () => detail }),
    (error) => error.code === "CONTEXT_PROCESS_EVALUATION_INPUT_DRIFT"
  );
});

import assert from "node:assert/strict";
import test from "node:test";
import { evaluateContextProcess } from "../src/index.mjs";

const baselineManifest = {
  id: "CTX-BASE",
  runId: "RUN-1",
  contextTokensBeforeCompression: 1000,
  contextTokensAfterCompression: 700,
  context: {
    observationMasking: {
      items: [{ maskingVersion: "observation-masking-v1", maskedHash: "sha256:masked", maskedPathHashes: ["sha256:path"], externalized: [{ pathHash: "sha256:raw", valueHash: "sha256:value", characters: 1000 }] }]
    }
  }
};

const fold = {
  id: "CFD-1",
  foldHash: "sha256:fold",
  snapshot: { rawObservationIncluded: false }
};

const evaluatedManifest = {
  id: "CTX-EVALUATED",
  runId: "RUN-1",
  memoryIds: ["MEM-1"],
  artifactIds: ["ART-1"],
  sourceSpanIds: [],
  foldedContextIds: ["CFD-1"],
  contextCheckpointId: "CCP-1",
  contextTokensAfterCompression: 250,
  context: {
    foldedContext: { items: [{ id: "CFD-1", foldHash: "sha256:fold", rawObservationIncluded: false, memoryIds: [], artifactIds: [], sourceSpanIds: ["LIT:p1"] }] },
    contextResume: { resumeHash: "sha256:resume", checkpointHash: "sha256:checkpoint", validationStatus: "passed", oldCapabilityLoadsReusable: false, oldSkillLoadsReusable: false, oldTokensReusable: false, oldSandboxReusable: false }
  }
};

const checkpoint = { id: "CCP-1", checkpointHash: "sha256:checkpoint", snapshot: { rawContextIncluded: false } };
const resumeEvent = { checkpointId: "CCP-1", resumeHash: "sha256:resume" };

test("Context process evaluator measures replay quality without external execution", () => {
  const evaluation = evaluateContextProcess({
    caseId: "CPEC-1",
    baselineManifest,
    evaluatedManifest,
    folds: [fold],
    checkpoint,
    resumeEvent,
    expectedRequiredIds: ["MEM-1", "ART-1", "CFD-1"],
    expectedSourceRefs: ["LIT:p1"],
    allowedContextIds: ["MEM-1", "ART-1", "CFD-1"],
    allowedSourceRefs: ["LIT:p1"],
    expectedFoldIds: ["CFD-1"],
    thresholds: { minRequiredIdRecall: 1, minSourceRecall: 1, minTokenReductionRatio: 0.5 }
  });
  assert.equal(evaluation.status, "passed");
  assert.equal(evaluation.executionMode, "replay-only");
  assert.deepEqual(evaluation.externalCalls, { model: 0, tool: 0, worker: 0 });
  assert.equal(evaluation.metrics.requiredIdRecall, 1);
  assert.equal(evaluation.metrics.sourceRecall, 1);
  assert.equal(evaluation.metrics.tokenReductionRatio, 0.75);
  assert.match(evaluation.evaluationHash, /^sha256:/);
});

test("Context process evaluator fails closed on leakage, unsafe masking, fold drift, and authority reuse", () => {
  const evaluation = evaluateContextProcess({
    caseId: "CPEC-2",
    baselineManifest: { ...baselineManifest, context: { observationMasking: { items: [{ maskingVersion: "observation-masking-v1", maskedHash: "sha256:masked", maskedPathHashes: [], externalized: [], apiKey: "secret-value" }] } } },
    evaluatedManifest: {
      ...evaluatedManifest,
      memoryIds: ["MEM-FOREIGN"],
      context: {
        ...evaluatedManifest.context,
        foldedContext: { items: [{ id: "CFD-1", foldHash: "sha256:changed", rawObservationIncluded: true, sourceSpanIds: ["LIT:foreign"] }] },
        contextResume: { ...evaluatedManifest.context.contextResume, oldTokensReusable: true }
      }
    },
    folds: [fold],
    checkpoint,
    resumeEvent,
    expectedRequiredIds: ["MEM-1"],
    expectedSourceRefs: ["LIT:p1"],
    allowedContextIds: ["MEM-1", "CFD-1"],
    allowedSourceRefs: ["LIT:p1"],
    expectedFoldIds: ["CFD-1"]
  });
  assert.equal(evaluation.status, "failed");
  assert.equal(evaluation.gates.noCrossScopeLeakage, false);
  assert.equal(evaluation.gates.foldCompleteness, false);
  assert.equal(evaluation.gates.maskingSafety, false);
  assert.equal(evaluation.gates.checkpointReplay, false);
});

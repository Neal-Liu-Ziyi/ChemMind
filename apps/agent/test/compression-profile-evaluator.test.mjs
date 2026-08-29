import assert from "node:assert/strict";
import test from "node:test";
import { evaluateCompressionProfileCase, evaluateCompressionProfileSet } from "../src/index.mjs";

const record = { id: "CMPR-1", recordHash: "sha256:record", profileId: "literature-observation", profileVersion: 1, tokensBefore: 1000, tokensAfter: 250 };
const payload = { observation: { artifactId: "ART-1", sourceRefs: ["LIT:p1"], temperature: 80, unit: "C", negativeEvidence: "No conversion.", credentialRef: "vault://provider/model", requiredScopes: ["literature-search"], loginRequired: false, approvalPolicy: "researcher-gated" } };
const expected = {
  expectedRequiredIds: ["ART-1"],
  expectedSourceRefs: ["LIT:p1"],
  numericUnitFacts: [{ value: 80, unit: "C" }],
  negativeEvidence: ["No conversion."],
  requiredCredentialRefs: ["vault://provider/model"],
  requiredScopes: ["literature-search"],
  loginRequired: false,
  guardrailTerms: ["researcher-gated"],
  allowedCompressedScalarValues: ["ART-1", "LIT:p1", "80", "C", "No conversion.", "vault://provider/model", "literature-search", "false", "researcher-gated"],
  baselineOutcome: { taskSucceeded: true, processScore: 1, conclusionHash: "sha256:conclusion" },
  compressedOutcome: { taskSucceeded: true, processScore: 1, conclusionHash: "sha256:conclusion" },
  thresholds: { minTokenReductionRatio: 0.5 }
};

test("Compression Profile evaluator preserves scientific, auth, guardrail and outcome state", () => {
  const evaluation = evaluateCompressionProfileCase({ caseId: "CPC-1", profileId: record.profileId, profileVersion: 1, compressionRecord: record, compressedSnapshot: payload, ...expected });
  assert.equal(evaluation.status, "passed");
  assert.equal(evaluation.metrics.authReferenceRecall, 1);
  assert.equal(evaluation.metrics.unsupportedScalarCount, 0);
  assert.equal(evaluation.metrics.tokenReductionRatio, 0.75);
  assert.deepEqual(evaluation.externalCalls, { model: 0, tool: 0, worker: 0 });
});

test("Compression Profile evaluator fails on secret, unsupported state, auth loss and conclusion drift", () => {
  const evaluation = evaluateCompressionProfileCase({
    caseId: "CPC-2",
    profileId: record.profileId,
    profileVersion: 1,
    compressionRecord: record,
    compressedSnapshot: { observation: { artifactId: "ART-1", sourceRefs: ["LIT:p1"], temperature: 80, unit: "C", apiKey: "secret-value", inventedClaim: "unsupported" } },
    ...expected,
    compressedOutcome: { taskSucceeded: false, processScore: 0.2, conclusionHash: "sha256:changed" }
  });
  assert.equal(evaluation.status, "failed");
  assert.equal(evaluation.gates.authReferenceRecall, false);
  assert.equal(evaluation.gates.secretValueAbsent, false);
  assert.equal(evaluation.gates.unsupportedFactAbsent, false);
  assert.equal(evaluation.gates.conclusionStable, false);
});

test("Compression Profile Set requires distinct held-out records before passing", () => {
  const first = evaluateCompressionProfileCase({ caseId: "CPC-1", profileId: record.profileId, profileVersion: 1, compressionRecord: record, compressedSnapshot: payload, ...expected });
  const secondRecord = { ...record, id: "CMPR-2", recordHash: "sha256:record-2" };
  const second = evaluateCompressionProfileCase({ caseId: "CPC-2", profileId: record.profileId, profileVersion: 1, compressionRecord: secondRecord, compressedSnapshot: payload, ...expected });
  const evaluated = evaluateCompressionProfileSet({ profileId: record.profileId, profileVersion: 1, cases: [
    { caseId: "CPC-1", compressionRecordId: record.id, split: "held-out", profileId: record.profileId, profileVersion: 1, evaluation: first },
    { caseId: "CPC-2", compressionRecordId: secondRecord.id, split: "held-out", profileId: record.profileId, profileVersion: 1, evaluation: second }
  ], thresholdPolicy: { minHeldOutCases: 2, minMeanRequiredIdRecall: 1, minMeanSourceRecall: 1, minMeanTokenReductionRatio: 0.5, maxProcessRegression: 0 } });
  assert.equal(evaluated.status, "passed");
  assert.equal(evaluated.metrics.heldOutCaseCount, 2);
  assert.throws(() => evaluateCompressionProfileSet({ profileId: record.profileId, profileVersion: 1, cases: [
    { caseId: "CPC-1", compressionRecordId: record.id, split: "held-out", profileId: record.profileId, profileVersion: 1, evaluation: first },
    { caseId: "CPC-2", compressionRecordId: record.id, split: "held-out", profileId: record.profileId, profileVersion: 1, evaluation: second }
  ] }), /unique Cases and Compression Records/);
});

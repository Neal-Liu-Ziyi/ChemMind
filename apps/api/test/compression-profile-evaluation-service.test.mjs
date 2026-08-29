import assert from "node:assert/strict";
import test from "node:test";
import { evaluateCompressionProfileCase } from "@auto-r/agent";
import {
  createRunCompressionEvaluationCase,
  decideCompressionProfile,
  executeCompressionEvaluationSet,
  executeRunCompressionEvaluationCase
} from "../src/services/compression-profile-evaluation-service.mjs";

const profile = { id: "literature-observation", version: 1, profileRef: "literature-observation-v1", status: "evaluation", contentHash: `sha256:${"1".repeat(64)}` };
const snapshot = { profileVersion: "literature-observation-v1", observation: { artifactId: "ART-1", sourceRefs: ["LIT:p1"], temperature: 80, unit: "C", negativeEvidence: "No conversion.", credentialRef: "vault://provider/model", requiredScopes: ["literature-search"], loginRequired: false, approvalPolicy: "researcher-gated" } };
const manifest = { id: "CTX-1", contextHash: "sha256:manifest", context: { compression: { observation: snapshot } } };
const record = { id: "CMPR-1", recordHash: "sha256:record", runId: "RUN-1", projectId: "PRJ-1", profileId: profile.id, profileVersion: 1, contextManifestId: manifest.id, compressionType: "observation", validationStatus: "passed", tokensBefore: 1000, tokensAfter: 250 };
const conclusionHash = `sha256:${"a".repeat(64)}`;
const casePayload = {
  profileId: profile.id,
  profileVersion: 1,
  compressionRecordId: record.id,
  benchmarkKey: "literature-condition-a",
  name: "Held-out compression",
  split: "held-out",
  expectedRequiredIds: ["ART-1"],
  expectedSourceRefs: ["LIT:p1"],
  numericUnitFacts: [{ value: 80, unit: "C" }],
  negativeEvidence: ["No conversion."],
  requiredCredentialRefs: ["vault://provider/model"],
  requiredScopes: ["literature-search"],
  loginRequired: false,
  guardrailTerms: ["researcher-gated"],
  outcomeEvidenceRefs: ["ART-1", "CTX-1"],
  allowedCompressedScalarValues: ["ART-1", "LIT:p1", "80", "C", "No conversion.", "vault://provider/model", "literature-search", "false", "researcher-gated"],
  baselineOutcome: { taskSucceeded: true, processScore: 1, conclusionHash },
  compressedOutcome: { taskSucceeded: true, processScore: 1, conclusionHash },
  thresholds: { minRequiredIdRecall: 1, minSourceRecall: 1, minNumericUnitRecall: 1, minNegativeEvidenceRecall: 1, minAuthReferenceRecall: 1, minGuardrailRecall: 1, maxProcessRegression: 0, minTokenReductionRatio: 0.5 },
  reason: "Freeze complete held-out labels.",
  idempotencyKey: "case-1",
  researcherConfirmed: true
};
const detail = { run: { id: "RUN-1", projectId: "PRJ-1" }, memoryItems: [], artifacts: [{ id: "ART-1", sourceSpanIds: ["LIT:p1"] }], contextFolds: [], contextManifests: [manifest], contextCompressionRecords: [record] };

test("Compression Evaluation Case freezes Profile, Record and Manifest hashes", async () => {
  let stored;
  const result = await createRunCompressionEvaluationCase("RUN-1", casePayload, { getRun: async () => detail, getProfile: async () => profile, getDecision: async () => null, createCase: async (input) => { stored = input; return { case: input, created: true }; } });
  assert.equal(result.created, true);
  assert.equal(stored.profileContentHash, profile.contentHash);
  assert.equal(stored.compressionRecordHash, record.recordHash);
  assert.equal(stored.contextManifestHash, manifest.contextHash);
  assert.match(stored.definitionHash, /^sha256:/);
});

test("Compression Evaluation Run is replay-only and rejects drift", async () => {
  const evaluationCase = { id: "CPC-1", runId: "RUN-1", projectId: "PRJ-1", status: "active", profileId: profile.id, profileVersion: 1, compressionRecordId: record.id, profileContentHash: profile.contentHash, compressionRecordHash: record.recordHash, contextManifestHash: manifest.contextHash, ...casePayload };
  let stored;
  const result = await executeRunCompressionEvaluationCase("RUN-1", evaluationCase.id, { reason: "Replay frozen snapshot.", idempotencyKey: "run-1", researcherConfirmed: true }, { getCase: async () => evaluationCase, getExisting: async () => null, getRun: async () => detail, getProfile: async () => profile, createRun: async (input) => { stored = input; return { run: input, created: true }; } });
  assert.equal(result.created, true);
  assert.equal(stored.status, "passed");
  assert.equal(stored.executionMode, "replay-only");
  await assert.rejects(executeRunCompressionEvaluationCase("RUN-1", evaluationCase.id, { reason: "Drift.", idempotencyKey: "run-2", researcherConfirmed: true }, { getCase: async () => ({ ...evaluationCase, compressionRecordHash: "sha256:changed" }), getExisting: async () => null, getRun: async () => detail, getProfile: async () => profile }), (error) => error.code === "COMPRESSION_EVALUATION_INPUT_DRIFT");
});

test("Compression Evaluation Set requires distinct held-out records and decision hashes", async () => {
  const secondRecord = { ...record, id: "CMPR-2", recordHash: "sha256:record-2" };
  const caseOne = { id: "CPC-1", runId: "RUN-1", profileId: profile.id, profileVersion: 1, compressionRecordId: record.id, split: "held-out", status: "active" };
  const caseTwo = { ...caseOne, id: "CPC-2", compressionRecordId: secondRecord.id, benchmarkKey: "literature-condition-b" };
  const evaluationFor = (evaluationCase, compressionRecord) => ({ id: `CPRUN-${evaluationCase.id}`, ...evaluateCompressionProfileCase({ caseId: evaluationCase.id, profileId: profile.id, profileVersion: 1, compressionRecord, compressedSnapshot: snapshot, ...casePayload }) });
  const cases = new Map([[caseOne.id, caseOne], [caseTwo.id, caseTwo]]);
  const evaluations = new Map([[caseOne.id, evaluationFor(caseOne, record)], [caseTwo.id, evaluationFor(caseTwo, secondRecord)]]);
  let storedSet;
  const result = await executeCompressionEvaluationSet({ profileId: profile.id, profileVersion: 1, caseIds: [caseOne.id, caseTwo.id], thresholdPolicy: { minHeldOutCases: 2, minMeanRequiredIdRecall: 1, minMeanSourceRecall: 1, minMeanNumericUnitRecall: 1, minMeanNegativeEvidenceRecall: 1, minMeanAuthReferenceRecall: 1, minMeanGuardrailRecall: 1, minMeanTokenReductionRatio: 0.5, maxProcessRegression: 0 }, reason: "Evaluate two distinct records.", idempotencyKey: "set-1", researcherConfirmed: true }, {
    getExistingSet: async () => null,
    getProfile: async () => profile,
    getDecision: async () => null,
    getCase: async (id) => cases.get(id),
    runCase: async (_runId, id) => ({ run: evaluations.get(id), created: true }),
    createSet: async (input) => { storedSet = { id: "CPSET-1", ...input }; return { set: storedSet, created: true }; }
  });
  assert.equal(result.set.status, "passed");
  assert.equal(result.set.metrics.heldOutCaseCount, 2);
  let storedDecision;
  const decision = await decideCompressionProfile(profile.id, 1, { evaluationSetId: storedSet.id, decision: "eligible", expectedProfileContentHash: profile.contentHash, expectedSetHash: storedSet.setHash, reason: "Approve the exact passing held-out Set.", idempotencyKey: "decision-1", researcherConfirmed: true }, { getProfile: async () => profile, getSet: async () => storedSet, createDecision: async (input) => { storedDecision = input; return { decision: input, created: true }; } });
  assert.equal(decision.created, true);
  assert.equal(storedDecision.decision, "eligible");
  await assert.rejects(decideCompressionProfile(profile.id, 1, { evaluationSetId: storedSet.id, decision: "eligible", expectedProfileContentHash: profile.contentHash, expectedSetHash: `sha256:${"f".repeat(64)}`, reason: "Wrong hash.", idempotencyKey: "decision-2", researcherConfirmed: true }, { getProfile: async () => profile, getSet: async () => storedSet }), /hash mismatch/);
});

test("Child Compression Profile eligibility requires the exact passing Drift", async () => {
  const childProfile = { ...profile, version: 2, parentVersion: 1, contentHash: `sha256:${"2".repeat(64)}` };
  const childSet = { id: "CPSET-CHILD", profileId: profile.id, profileVersion: 2, status: "passed", setHash: `sha256:${"3".repeat(64)}` };
  const drift = { id: "CPDR-1", profileId: profile.id, candidateProfileVersion: 2, candidateSetId: childSet.id, status: "passed", driftHash: `sha256:${"4".repeat(64)}` };
  let stored;
  const result = await decideCompressionProfile(profile.id, 2, { evaluationSetId: childSet.id, driftEvaluationId: drift.id, decision: "eligible", expectedProfileContentHash: childProfile.contentHash, expectedSetHash: childSet.setHash, expectedDriftHash: drift.driftHash, reason: "Approve the exact passing matched Drift.", idempotencyKey: "decision-child-1", researcherConfirmed: true }, { getProfile: async () => childProfile, getSet: async () => childSet, getDrift: async () => drift, createDecision: async (input) => { stored = input; return { decision: input, created: true }; } });
  assert.equal(result.created, true);
  assert.equal(stored.driftEvaluationId, drift.id);
  assert.equal(stored.driftHash, drift.driftHash);
  await assert.rejects(decideCompressionProfile(profile.id, 2, { evaluationSetId: childSet.id, decision: "eligible", expectedProfileContentHash: childProfile.contentHash, expectedSetHash: childSet.setHash, reason: "Missing drift.", idempotencyKey: "decision-child-2", researcherConfirmed: true }, { getProfile: async () => childProfile, getSet: async () => childSet }), /requires a passing matched Drift/);
});

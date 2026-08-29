import assert from "node:assert/strict";
import test from "node:test";
import { buildCompressionProfileRollback, classifyCompressionDivergence, evaluateCompressionProfileDrift, generateCompressionGuidelineCandidates } from "../src/index.mjs";

const profile = { id: "literature-observation", version: 1, contentHash: "sha256:profile", profileType: "observation", agentRole: "retrieval-worker", observationType: "literature" };
const evaluationCase = { id: "CPC-1", outcomeEvidenceRefs: ["ART-1", "CTX-1"] };

test("Compression divergence selects the first safety or invariant failure", () => {
  const divergence = classifyCompressionDivergence({
    profile,
    evaluationCase,
    evaluationRun: { id: "CPRUN-1", caseId: "CPC-1", status: "failed", evaluationHash: "sha256:evaluation", metrics: { unsupportedScalarCount: 1, tokenReductionRatio: 0.8 }, gates: { unsupportedFactAbsent: false, sourceRecall: false }, findings: { unsupportedScalarValues: ["invented"] } }
  });
  assert.equal(divergence.failureType, "UNSUPPORTED_FACT_INTRODUCED");
  assert.equal(divergence.firstDivergencePoint, "compressed-payload.scalar-validation");
  assert.deepEqual(divergence.outcomeEvidenceRefs, ["ART-1", "CTX-1"]);
  assert.match(divergence.divergenceHash, /^sha256:/);
});

test("Compression guideline candidates are bounded and never auto-apply", () => {
  const divergence = classifyCompressionDivergence({ profile, evaluationCase, evaluationRun: { id: "CPRUN-2", caseId: "CPC-1", status: "limited", evaluationHash: "sha256:evaluation-2", metrics: {}, gates: { sourceRecall: false }, findings: { missingSourceRefs: ["LIT:p1"] } } });
  const candidates = generateCompressionGuidelineCandidates({ divergence, profile, maxCandidates: 3 });
  assert.equal(candidates.length, 3);
  assert.deepEqual(candidates.map((candidate) => candidate.rank), [1, 2, 3]);
  assert.ok(candidates.every((candidate) => candidate.automaticApplicationAllowed === false));
  assert.ok(candidates.every((candidate) => /^sha256:/.test(candidate.candidateHash)));
  assert.throws(() => generateCompressionGuidelineCandidates({ divergence, profile, maxCandidates: 4 }), /budget/);
});

test("Passing Compression evaluations cannot fabricate a divergence", () => {
  assert.throws(() => classifyCompressionDivergence({ profile, evaluationCase, evaluationRun: { id: "CPRUN-3", caseId: "CPC-1", status: "passed", evaluationHash: "sha256:passed", metrics: {}, gates: {}, findings: {} } }), /no failure divergence/);
});

test("Compression Profile drift requires matched benchmarks and no regression", () => {
  const parentProfile = { id: "literature-observation", version: 1, profileRef: "literature-observation-v1", contentHash: "sha256:parent" };
  const candidateProfile = { id: parentProfile.id, version: 2, parentVersion: 1, profileRef: "literature-observation-v2", contentHash: "sha256:candidate" };
  const metrics = { meanRequiredIdRecall: 1, meanSourceRecall: 1, meanNumericUnitRecall: 1, meanNegativeEvidenceRecall: 1, meanAuthReferenceRecall: 1, meanGuardrailRecall: 1, meanTokenReductionRatio: 0.7, maxProcessRegression: 0, taskRegressionCount: 0, conclusionDriftCount: 0, secretFindingCount: 0, unsupportedScalarCount: 0 };
  const parentSet = { id: "CPSET-1", setHash: "sha256:set-parent", status: "passed", metrics };
  const candidateSet = { id: "CPSET-2", setHash: "sha256:set-candidate", status: "passed", metrics: { ...metrics, meanTokenReductionRatio: 0.72 } };
  const parentCases = [{ split: "held-out", benchmarkKey: "case-a" }, { split: "held-out", benchmarkKey: "case-b" }];
  const candidateCases = [{ split: "held-out", benchmarkKey: "case-b" }, { split: "held-out", benchmarkKey: "case-a" }];
  const drift = evaluateCompressionProfileDrift({ parentProfile, candidateProfile, parentSet, candidateSet, parentCases, candidateCases, thresholds: { minMatchedBenchmarks: 2 } });
  assert.equal(drift.status, "passed");
  assert.deepEqual(drift.matchedBenchmarkKeys, ["case-a", "case-b"]);
  const harmful = evaluateCompressionProfileDrift({ parentProfile, candidateProfile, parentSet, candidateSet: { ...candidateSet, status: "failed", metrics: { ...metrics, conclusionDriftCount: 1 } }, parentCases, candidateCases, thresholds: { minMatchedBenchmarks: 2 } });
  assert.equal(harmful.status, "failed");
  assert.equal(harmful.harmfulGuideline, true);
});

test("Compression Profile rollback binds failed drift to raw-free fresh-authority recovery", () => {
  const targetProfile = { id: "literature-observation", version: 1, profileRef: "literature-observation-v1", contentHash: "sha256:target", effectiveStatus: "eligible" };
  const currentProfile = { id: targetProfile.id, version: 2, profileRef: "literature-observation-v2", contentHash: "sha256:current" };
  const driftEvaluation = { id: "CPDR-1", profileId: currentProfile.id, parentProfileVersion: 1, candidateProfileVersion: 2, status: "failed", driftHash: "sha256:drift" };
  const checkpoint = { id: "CCP-1", runId: "RUN-1", checkpointHash: "sha256:checkpoint", snapshot: { rawContextIncluded: false, compressionProfileVersions: [currentProfile.profileRef] } };
  const resumeEvent = { id: "CRE-1", checkpointId: checkpoint.id, resumeHash: "sha256:resume", receipt: { validationStatus: "passed", oldCapabilityLoadsReusable: false, oldSkillLoadsReusable: false, oldTokensReusable: false, oldSandboxReusable: false } };
  const rollback = buildCompressionProfileRollback({ currentProfile, targetProfile, driftEvaluation, checkpoint, resumeEvent, run: { id: "RUN-1" } });
  assert.equal(rollback.requiresFreshCompression, true);
  assert.equal(rollback.oldTokensReusable, false);
  assert.equal(rollback.productionActivationChanged, false);
  assert.match(rollback.rollbackHash, /^sha256:/);
});

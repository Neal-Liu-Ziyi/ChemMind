import assert from "node:assert/strict";
import test from "node:test";
import { executeCompressionProfileDrift, rollbackCompressionProfile } from "../src/services/compression-profile-drift-service.mjs";

const parentProfile = { id: "literature-observation", version: 1, profileRef: "literature-observation-v1", contentHash: `sha256:${"1".repeat(64)}` };
const candidateProfile = { id: parentProfile.id, version: 2, parentVersion: 1, profileRef: "literature-observation-v2", contentHash: `sha256:${"2".repeat(64)}` };
const metrics = { meanRequiredIdRecall: 1, meanSourceRecall: 1, meanNumericUnitRecall: 1, meanNegativeEvidenceRecall: 1, meanAuthReferenceRecall: 1, meanGuardrailRecall: 1, meanTokenReductionRatio: 0.7, maxProcessRegression: 0, taskRegressionCount: 0, conclusionDriftCount: 0, secretFindingCount: 0, unsupportedScalarCount: 0 };
const parentSet = { id: "CPSET-1", profileId: parentProfile.id, profileVersion: 1, setHash: "sha256:set-1", status: "passed", caseIds: ["P-A", "P-B"], metrics };
const candidateSet = { id: "CPSET-2", profileId: candidateProfile.id, profileVersion: 2, setHash: "sha256:set-2", status: "failed", caseIds: ["C-A", "C-B"], metrics: { ...metrics, conclusionDriftCount: 1 } };
const cases = new Map([["P-A", { id: "P-A", split: "held-out", benchmarkKey: "a" }], ["P-B", { id: "P-B", split: "held-out", benchmarkKey: "b" }], ["C-A", { id: "C-A", split: "held-out", benchmarkKey: "a" }], ["C-B", { id: "C-B", split: "held-out", benchmarkKey: "b" }]]);

test("Compression Profile Drift compares exact matched benchmark keys", async () => {
  let stored;
  const result = await executeCompressionProfileDrift(candidateProfile.id, 2, { parentSetId: parentSet.id, candidateSetId: candidateSet.id, thresholds: { minMatchedBenchmarks: 2, maxRecallRegression: 0, maxTokenReductionLoss: 0, maxProcessRegressionIncrease: 0 }, reason: "Compare parent and candidate on matched held-out Cases.", idempotencyKey: "drift-1", researcherConfirmed: true }, {
    getProfile: async (_id, version) => version === 1 ? parentProfile : candidateProfile,
    getSet: async (id) => id === parentSet.id ? parentSet : candidateSet,
    getCase: async (id) => cases.get(id),
    create: async (input) => { stored = { id: "CPDR-1", ...input }; return { drift: stored, created: true }; }
  });
  assert.equal(result.drift.status, "failed");
  assert.deepEqual(stored.matchedBenchmarkKeys, ["a", "b"]);
  assert.equal(stored.harmfulGuideline, true);
});

test("Compression Profile Rollback resumes a raw-free Checkpoint with fresh authority", async () => {
  const drift = { id: "CPDR-1", profileId: candidateProfile.id, parentProfileVersion: 1, candidateProfileVersion: 2, status: "failed", driftHash: `sha256:${"3".repeat(64)}` };
  const checkpoint = { id: "CCP-1", runId: "RUN-1", contextManifestId: "CTX-1", checkpointHash: `sha256:${"4".repeat(64)}`, snapshot: { contextHash: "sha256:context", rawContextIncluded: false, compressionProfileVersions: [candidateProfile.profileRef] } };
  const resume = { id: "CRE-1", checkpointId: checkpoint.id, resumeHash: "sha256:resume", receipt: { validationStatus: "passed", oldCapabilityLoadsReusable: false, oldSkillLoadsReusable: false, oldTokensReusable: false, oldSandboxReusable: false } };
  let stored;
  const result = await rollbackCompressionProfile(candidateProfile.id, 2, { targetProfileVersion: 1, driftEvaluationId: drift.id, runId: "RUN-1", checkpointId: checkpoint.id, expectedCurrentProfileHash: candidateProfile.contentHash, expectedTargetProfileHash: parentProfile.contentHash, expectedDriftHash: drift.driftHash, expectedCheckpointHash: checkpoint.checkpointHash, reason: "Rollback harmful candidate under fresh Context authority.", idempotencyKey: "rollback-1", researcherConfirmed: true }, {
    getExisting: async () => null,
    getProfile: async (_id, version) => version === 1 ? parentProfile : candidateProfile,
    getDecision: async () => ({ id: "CPDEC-1", decision: "eligible" }),
    getDrift: async () => drift,
    getCheckpoint: async () => checkpoint,
    getRun: async () => ({ run: { id: "RUN-1", projectId: "PRJ-1" }, contextManifests: [{ id: "CTX-1", contextHash: "sha256:context" }] }),
    resume: async () => ({ resume, created: true }),
    create: async (input) => { stored = input; return { rollback: input, created: true }; }
  });
  assert.equal(result.created, true);
  assert.equal(stored.receipt.requiresFreshCompression, true);
  assert.equal(stored.receipt.productionActivationChanged, false);
  assert.match(stored.rollbackHash, /^sha256:/);
});

test("Compression rollback rejects stale hashes before resume", async () => {
  let resumed = false;
  await assert.rejects(rollbackCompressionProfile(candidateProfile.id, 2, { targetProfileVersion: 1, driftEvaluationId: "CPDR-1", runId: "RUN-1", checkpointId: "CCP-1", expectedCurrentProfileHash: `sha256:${"9".repeat(64)}`, expectedTargetProfileHash: parentProfile.contentHash, expectedDriftHash: `sha256:${"3".repeat(64)}`, expectedCheckpointHash: `sha256:${"4".repeat(64)}`, reason: "Stale hash.", idempotencyKey: "rollback-2", researcherConfirmed: true }, { getExisting: async () => null, getProfile: async (_id, version) => version === 1 ? parentProfile : candidateProfile, getDecision: async () => ({ id: "CPDEC-1", decision: "eligible" }), getDrift: async () => ({ id: "CPDR-1", driftHash: `sha256:${"3".repeat(64)}` }), getCheckpoint: async () => ({ id: "CCP-1", checkpointHash: `sha256:${"4".repeat(64)}` }), getRun: async () => ({ run: { id: "RUN-1" }, contextManifests: [] }), resume: async () => { resumed = true; } }), /hash mismatch/);
  assert.equal(resumed, false);
});

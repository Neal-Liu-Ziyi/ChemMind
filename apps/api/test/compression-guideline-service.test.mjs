import assert from "node:assert/strict";
import test from "node:test";
import { createCompressionDivergence, decideCompressionGuidelineCandidate } from "../src/services/compression-guideline-service.mjs";

const profile = { id: "literature-observation", version: 1, contentHash: `sha256:${"a".repeat(64)}`, profileType: "observation", agentRole: "retrieval-worker", observationType: "literature", guidelines: ["Keep Source IDs."], preservedInvariantTypes: ["source-ref"], removedCategories: ["raw-body"], preservationContractVersion: "context-preservation-v1" };
const evaluationCase = { id: "CPC-1", outcomeEvidenceRefs: ["ART-1", "CTX-1"] };
const evaluationRun = { id: "CPRUN-1", caseId: evaluationCase.id, runId: "RUN-1", projectId: "PRJ-1", profileId: profile.id, profileVersion: 1, status: "failed", evaluationHash: "sha256:evaluation", metrics: { unsupportedScalarCount: 1 }, gates: { unsupportedFactAbsent: false }, findings: { unsupportedScalarValues: ["invented"] } };

test("Compression failure analysis persists bounded deterministic candidates", async () => {
  let stored;
  const result = await createCompressionDivergence(evaluationRun.id, { maxCandidates: 3, reason: "Classify the first failed invariant.", idempotencyKey: "divergence-1", researcherConfirmed: true }, {
    getEvaluationRun: async () => evaluationRun,
    getEvaluationCase: async () => evaluationCase,
    getProfile: async () => profile,
    create: async (input) => { stored = input; return { ...input, created: true }; }
  });
  assert.equal(result.created, true);
  assert.equal(stored.divergence.failureType, "UNSUPPORTED_FACT_INTRODUCED");
  assert.equal(stored.candidates.length, 3);
  assert.ok(stored.candidates.every((candidate) => candidate.automaticApplicationAllowed === false));
});

test("Selecting one Guideline creates only a new evaluation Profile descriptor", async () => {
  const candidate = { id: "CGC-1", divergenceId: "CDIV-1", parentProfileId: profile.id, parentProfileVersion: 1, parentProfileContentHash: profile.contentHash, candidateHash: `sha256:${"b".repeat(64)}`, guideline: "Restrict compressed scalar values to the frozen baseline allowlist." };
  let stored;
  const result = await decideCompressionGuidelineCandidate(candidate.id, { decision: "selected", expectedCandidateHash: candidate.candidateHash, expectedParentProfileHash: profile.contentHash, reason: "Select this bounded rule for a new evaluation version.", idempotencyKey: "guideline-decision-1", researcherConfirmed: true }, {
    getCandidate: async () => candidate,
    getProfile: async () => profile,
    decide: async (input) => { stored = input; return { decision: input, profile: { version: 2, status: "evaluation" }, created: true }; }
  });
  assert.equal(result.profile.status, "evaluation");
  assert.equal(stored.profileDescriptor.parentVersion, 1);
  assert.equal(stored.profileDescriptor.guidelines.length, 2);
  assert.match(stored.createdProfileContentHash, /^sha256:/);
  assert.equal(stored.profileDescriptor.status, undefined);
});

test("Guideline selection rejects stale hashes", async () => {
  const candidate = { id: "CGC-2", divergenceId: "CDIV-1", parentProfileId: profile.id, parentProfileVersion: 1, parentProfileContentHash: profile.contentHash, candidateHash: `sha256:${"c".repeat(64)}`, guideline: "Keep every Source Span." };
  await assert.rejects(decideCompressionGuidelineCandidate(candidate.id, { decision: "selected", expectedCandidateHash: `sha256:${"d".repeat(64)}`, expectedParentProfileHash: profile.contentHash, reason: "Wrong hash.", idempotencyKey: "guideline-decision-2", researcherConfirmed: true }, { getCandidate: async () => candidate, getProfile: async () => profile }), /hash mismatch/);
});

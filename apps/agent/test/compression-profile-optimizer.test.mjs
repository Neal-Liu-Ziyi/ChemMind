import assert from "node:assert/strict";
import test from "node:test";
import { classifyCompressionDivergence, generateCompressionGuidelineCandidates } from "../src/index.mjs";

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

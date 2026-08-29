import assert from "node:assert/strict";
import test from "node:test";
import { buildCandidateVersion, detectCandidateNoProgress, routeCandidateVerification, validateCandidateRevision } from "../src/index.mjs";

const initial = buildCandidateVersion({ candidateId: "EXP-001", version: 1, artifactType: "experiment-proposal", content: { variable: "solvent" }, runId: "RUN-001", stepId: "STEP-001", sourceSpanIds: ["LIT:p1"], createdByAgentId: "experiment-agent" });

test("Candidate Version is immutable, source-bound and version-pinned", () => {
  assert.equal(initial.candidateVersionId, "EXP-001-V1");
  assert.match(initial.contentHash, /^sha256:/);
  assert.throws(() => buildCandidateVersion({ candidateId: "EXP-001", version: 2, artifactType: "experiment-proposal", content: {}, runId: "RUN-001", stepId: "STEP-001", createdByAgentId: "experiment-agent" }), /exact parent/);
});

test("Verifier severity routes to bounded revision, replan, retrieval or block", () => {
  const minor = routeCandidateVerification({ classification: "minor-fix", candidateVersion: initial, findings: [{ id: "F-1" }], revisionBudget: { maxMinorFixes: 1 }, usedBudget: { minorFixes: 0 } });
  assert.equal(minor.route, "revise");
  const exhausted = routeCandidateVerification({ classification: "minor-fix", candidateVersion: initial, revisionBudget: { maxMinorFixes: 1 }, usedBudget: { minorFixes: 1 } });
  assert.equal(exhausted.route, "block");
  assert.equal(routeCandidateVerification({ classification: "unsafe-invalid", candidateVersion: initial }).status, "blocked");
});

test("No-progress detection stops repeated Findings and empty diffs", () => {
  assert.equal(detectCandidateNoProgress({ previousFindingIds: ["F-1"], currentFindingIds: ["F-1"], changedFields: ["solvent"], attemptNumber: 1, maxAttempts: 2 }).noProgress, true);
  assert.equal(detectCandidateNoProgress({ previousFindingIds: ["F-1"], currentFindingIds: [], changedFields: [], attemptNumber: 2, maxAttempts: 2 }).reasonCode, "CANDIDATE_NO_PROGRESS_BUDGET_EXHAUSTED");
});

test("Candidate revision must use exact parent and allowed fields", () => {
  const revised = { ...initial, candidateVersionId: "EXP-001-V2", version: 2, parentVersionId: initial.candidateVersionId, changedFields: ["solvent"], verifierFindingIds: ["F-1"] };
  assert.doesNotThrow(() => validateCandidateRevision({ previousVersion: initial, nextVersion: revised, allowedFields: ["solvent"], verifierFindingIds: ["F-1"] }));
  assert.throws(() => validateCandidateRevision({ previousVersion: initial, nextVersion: { ...revised, changedFields: ["approvalPolicy"] }, allowedFields: ["solvent"], verifierFindingIds: ["F-1"] }), (error) => error.code === "CANDIDATE_REVISION_FIELD_FORBIDDEN");
});

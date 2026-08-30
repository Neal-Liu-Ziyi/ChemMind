import assert from "node:assert/strict";
import test from "node:test";
import { memoryCandidateHash, verifyMemoryCandidate } from "../src/index.mjs";

const candidate = {
  id: "MEM-1",
  scopeType: "project",
  scopeId: "PRJ-1",
  memoryType: "semantic",
  status: "candidate",
  effectiveStatus: "candidate",
  content: { kind: "open-question", statement: "Ligand effect remains unresolved.", authoritative: false },
  sourceRefs: ["EVD-1"],
  confidence: 0.7,
  importance: 0.8,
  trustLevel: "agent-derived",
  informationCutoff: "2026-08-31T00:00:00.000Z",
  createdByAgentId: "retrieval-1",
  createdInRunId: "RUN-1",
  createdInStepId: "STEP-1",
  projectId: "PRJ-1",
  programId: "PRG-1",
  ownerAgentId: null
};

test("Memory Candidate Verifier binds provenance and preserves non-authority", () => {
  const result = verifyMemoryCandidate(candidate);
  assert.equal(result.status, "passed");
  assert.equal(result.classification, "verified");
  assert.equal(result.authorityPreserved, true);
  assert.equal(result.permissionExpansion, false);
  assert.match(result.candidateHash, /^sha256:/);
  assert.equal(result.candidateHash, memoryCandidateHash(candidate));
});

test("Memory Candidate Verifier rejects missing provenance, authority and permission expansion", () => {
  const result = verifyMemoryCandidate({
    ...candidate,
    sourceRefs: [],
    content: { authoritative: true, evidenceEligible: true, allowedTools: ["delete-project"] }
  });
  assert.equal(result.status, "failed");
  assert.ok(result.findings.includes("MEMORY_PROVENANCE_REQUIRED"));
  assert.ok(result.findings.includes("MEMORY_SCIENTIFIC_AUTHORITY_CLAIM"));
  assert.ok(result.findings.includes("MEMORY_PERMISSION_OR_AUTHORITY_EXPANSION"));
});

import assert from "node:assert/strict";
import test from "node:test";
import { buildSourceGroundedCandidateRegeneration, verifySourceGroundedCandidateRegeneration } from "../src/index.mjs";

const action = { id: "CANA-1", route: "retrieve", candidateId: "CAND-1", candidateVersionId: "CAND-1-V1" };
const candidate = { id: "CAND-1", artifactType: "finding", currentVersion: { id: "CAND-1-V1", content: { summary: "Unsupported", claims: [], unknowns: ["Catalyst evidence missing"] } } };
const retrievalReturn = { id: "CARR-1", actionId: "CANA-1", artifactId: "ART-1", returnHash: "sha256:return", sourceSpanIds: ["LIT-1:p3"] };
const retrievalArtifact = { id: "ART-1", content: { candidateAction: { actionId: "CANA-1" }, results: [{ documentId: "LIT-1", pageNumber: 3, quote: "Pd catalyst was reported." }], sourceSpans: [{ documentId: "LIT-1", documentTitle: "Paper", pageNumber: 3, textContent: "Pd catalyst was reported." }] } };

test("source-grounded Candidate regeneration preserves exact reported quotes", () => {
  const generation = buildSourceGroundedCandidateRegeneration({ action, candidate, retrievalReturn, retrievalArtifact });
  assert.equal(generation.content.claims[0].quote, "Pd catalyst was reported.");
  assert.equal(generation.content.claims[0].assertionStatus, "reported");
  assert.deepEqual(generation.content.unknowns, ["Catalyst evidence missing"]);
  assert.deepEqual(generation.changedFields.sort(), ["claims", "summary"]);
  const verification = verifySourceGroundedCandidateRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation });
  assert.equal(verification.status, "passed");
  assert.equal(verification.sourceCoverage, 1);
});

test("fresh Candidate verification rejects altered quotes", () => {
  const generation = buildSourceGroundedCandidateRegeneration({ action, candidate, retrievalReturn, retrievalArtifact });
  generation.content.claims[0].quote = "Invented conclusion";
  const verification = verifySourceGroundedCandidateRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((finding) => finding.code === "CONTENT_HASH_MISMATCH"));
  assert.ok(verification.findings.some((finding) => finding.code === "CLAIM_QUOTE_NOT_EXACT"));
});

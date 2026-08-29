import assert from "node:assert/strict";
import test from "node:test";
import { buildSourceGroundedEvidenceRegeneration, verifySourceGroundedEvidenceRegeneration } from "../src/index.mjs";

const action = { id: "CANA-1", route: "retrieve", candidateVersionId: "CAND-E-V1", findingId: "CANF-1" };
const candidate = { id: "CAND-E", artifactType: "evidence-draft", currentVersion: { id: "CAND-E-V1", contentHash: "sha256:old", content: { title: "Old", summary: "Unsupported", limitations: [], sourceCitations: [] } } };
const retrievalReturn = { id: "CARR-1", actionId: action.id, artifactId: "ART-1", returnHash: "sha256:return", sourceSpanIds: ["LIT-1:p3"] };
const retrievalArtifact = { id: "ART-1", content: { candidateAction: { actionId: action.id }, results: [{ documentId: "LIT-1", pageNumber: 3, quote: "Pd catalyst was reported." }], sourceSpans: [{ documentId: "LIT-1", documentTitle: "Paper", pageNumber: 3, textContent: "Pd catalyst was reported." }] } };

test("approved Retrieval Return regenerates a source-grounded Evidence Draft", () => {
  const generation = buildSourceGroundedEvidenceRegeneration({ action, candidate, retrievalReturn, retrievalArtifact });
  assert.equal(generation.content.sourceCitations[0].assertionStatus, "reported");
  assert.equal(generation.content.sourceCitations[0].quote, "Pd catalyst was reported.");
  assert.equal(generation.content.summary.includes("Unsupported"), false);
  assert.equal(verifySourceGroundedEvidenceRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation }).status, "passed");
});

test("Evidence Retrieval regeneration rejects quote drift", () => {
  const generation = buildSourceGroundedEvidenceRegeneration({ action, candidate, retrievalReturn, retrievalArtifact });
  generation.content.sourceCitations[0].quote = "Invented conclusion";
  const verification = verifySourceGroundedEvidenceRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((finding) => finding.code === "EVIDENCE_REGENERATION_CITATION_INVALID"));
});

test("Evidence Retrieval regeneration rejects Source-set drift", () => {
  const generation = buildSourceGroundedEvidenceRegeneration({ action, candidate, retrievalReturn, retrievalArtifact });
  generation.sourceSpanIds = ["LIT-OTHER:p1"];
  const verification = verifySourceGroundedEvidenceRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((finding) => finding.code === "EVIDENCE_REGENERATION_SOURCE_INVALID"));
});

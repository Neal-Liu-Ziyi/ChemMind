import assert from "node:assert/strict";
import test from "node:test";
import { buildSourceSupportedHypothesisRegeneration, verifySourceSupportedHypothesisRegeneration } from "../src/index.mjs";

const action = { id: "CANA-1", route: "retrieve", candidateVersionId: "CAND-H-V1", findingId: "CANF-1", runId: "RUN-1" };
const candidate = { id: "CAND-H", artifactType: "hypothesis-draft", currentVersion: { id: "CAND-H-V1", contentHash: "sha256:old", sourceSpanIds: ["LIT-1:p2"], content: { evidenceDraftArtifactId: "ART-E", statement: "Tentative signal." } } };
const run = { id: "RUN-1" };
const evidenceArtifact = { id: "ART-E", artifactType: "evidence-draft", version: 1, status: "approved", sourceSpanIds: ["LIT-1:p2"], content: { title: "Evidence", sourceSpanIds: ["LIT-1:p2"], sourceCitations: [{ sourceSpanId: "LIT-1:p2" }], structuredChemistry: [{ conditions: { catalysts: ["Pd"] } }], limitations: [] } };
const retrievalReturn = { id: "CARR-1", actionId: action.id, artifactId: "ART-R", returnHash: "sha256:return", sourceSpanIds: ["LIT-2:p3"] };
const retrievalArtifact = { id: "ART-R", content: { candidateAction: { actionId: action.id }, results: [{ documentId: "LIT-2", pageNumber: 3, quote: "A ligand comparison was reported." }], sourceSpans: [{ documentId: "LIT-2", documentTitle: "Paper 2", pageNumber: 3, textContent: "A ligand comparison was reported." }] } };

test("approved Retrieval support expands Hypothesis sources without causal claims", () => {
  const generation = buildSourceSupportedHypothesisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, evidenceArtifact });
  assert.deepEqual(generation.content.sourceSpanIds, ["LIT-1:p2", "LIT-2:p3"]);
  assert.equal(generation.content.retrievalSupport.causalVariableIntroduced, false);
  assert.equal(generation.content.causalStatus, "not-established");
  assert.equal(verifySourceSupportedHypothesisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, evidenceArtifact, generation }).status, "passed");
});

test("Hypothesis Retrieval Verifier rejects causal promotion", () => {
  const generation = buildSourceSupportedHypothesisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, evidenceArtifact });
  generation.content.retrievalSupport.causalVariableIntroduced = true;
  const verification = verifySourceSupportedHypothesisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, evidenceArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "HYPOTHESIS_REGENERATION_CAUSAL_BOUNDARY_INVALID"));
});

test("Hypothesis Retrieval Verifier rejects Source drift", () => {
  const generation = buildSourceSupportedHypothesisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, evidenceArtifact });
  generation.sourceSpanIds = ["LIT-OTHER:p1"];
  const verification = verifySourceSupportedHypothesisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, evidenceArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "HYPOTHESIS_REGENERATION_SOURCE_INVALID"));
});

import assert from "node:assert/strict";
import test from "node:test";
import { buildSourceSupportedExperimentProposalRegeneration, verifySourceSupportedExperimentProposalRegeneration } from "../src/index.mjs";

const action = { id: "CANA-1", route: "retrieve", candidateVersionId: "CAND-P-V1", findingId: "CANF-1", runId: "RUN-1" };
const candidate = { id: "CAND-P", artifactType: "experiment-proposal", currentVersion: { id: "CAND-P-V1", contentHash: "sha256:old", sourceSpanIds: ["LIT-1:p2"], content: { hypothesisArtifactId: "HYP-1" } } };
const run = { id: "RUN-1" };
const formalHypothesis = { id: "HYP-1", title: "Ligand effect", statement: "Ligand may affect yield.", status: "active", confidence: 0.5 };
const retrievalReturn = { id: "CARR-1", actionId: action.id, artifactId: "ART-R", returnHash: "sha256:return", sourceSpanIds: ["LIT-2:p3"] };
const retrievalArtifact = { id: "ART-R", content: { candidateAction: { actionId: action.id }, sourceSpans: [{ documentId: "LIT-2", pageNumber: 3 }] } };
const design = { hypothesisId: "HYP-1", objective: "Test ligand effect.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: { temperatureC: 80 }, controls: ["matched baseline"], measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase", rationale: "single-variable test", sourceSpanIds: ["LIT-1:p2", "LIT-2:p3"], safetyBoundaries: ["researcher-only"], stopConditions: ["stop"], researcherConfirmed: true };

test("Proposal Retrieval regeneration requires the exact Source union and confirmed design", () => {
  const generation = buildSourceSupportedExperimentProposalRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, formalHypothesis, design });
  assert.deepEqual(generation.content.sourceSpanIds, ["LIT-1:p2", "LIT-2:p3"]);
  assert.equal(generation.content.retrievalSupport.automaticDesignChange, false);
  assert.equal(generation.content.executionAuthority, "researcher-only");
  assert.equal(verifySourceSupportedExperimentProposalRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, formalHypothesis, design, generation }).status, "passed");
});

test("Proposal Retrieval Verifier rejects automatic design change", () => {
  const generation = buildSourceSupportedExperimentProposalRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, formalHypothesis, design });
  generation.content.retrievalSupport.automaticDesignChange = true;
  const verification = verifySourceSupportedExperimentProposalRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, formalHypothesis, design, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "PROPOSAL_REGENERATION_AUTHORITY_INVALID"));
});

test("Proposal Retrieval regeneration rejects an incomplete Source union", () => {
  const incomplete = { ...design, sourceSpanIds: ["LIT-2:p3"] };
  assert.throws(() => buildSourceSupportedExperimentProposalRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, formalHypothesis, design: incomplete }), /union/);
});

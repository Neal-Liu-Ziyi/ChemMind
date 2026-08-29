import assert from "node:assert/strict";
import test from "node:test";
import { buildCriticalHypothesisDraftReplacement, verifyCriticalHypothesisDraftReplacement } from "../src/index.mjs";

const action = { id: "CANA-1", route: "regenerate", candidateVersionId: "CAND-H-V1", findingId: "CANF-1", runId: "RUN-1" };
const candidate = { id: "CAND-H", artifactType: "hypothesis-draft", currentVersion: { id: "CAND-H-V1", contentHash: "sha256:flawed", sourceSpanIds: ["LIT-1:p2"], content: { evidenceDraftArtifactId: "ART-E", statement: "Causality is proven." } } };
const finding = { id: "CANF-1", classification: "critically-flawed", findingHash: "sha256:finding" };
const run = { id: "RUN-1", stateVersion: 4, researchBriefId: "BRF-1", researchBriefVersion: 1 };
const brief = { id: "BRF-1", version: 1 };
const evidenceArtifact = { id: "ART-E", artifactType: "evidence-draft", version: 1, status: "approved", sourceSpanIds: ["LIT-1:p2"], content: { title: "Evidence", sourceSpanIds: ["LIT-1:p2"], sourceCitations: [{ sourceSpanId: "LIT-1:p2" }], structuredChemistry: [{ conditions: { catalysts: ["Pd"], reportedYieldPercent: 82 } }], limitations: ["substrate-smiles"] } };

test("critical Hypothesis replacement restores Evidence-bound causal uncertainty", () => {
  const generation = buildCriticalHypothesisDraftReplacement({ action, candidate, finding, run, brief, evidenceArtifact });
  assert.equal(generation.content.assertionStatus, "inferred");
  assert.equal(generation.content.causalStatus, "not-established");
  assert.equal(generation.content.formalRecordWritten, false);
  assert.equal(generation.content.falsifiers.length, 2);
  assert.equal(verifyCriticalHypothesisDraftReplacement({ action, candidate, finding, run, brief, evidenceArtifact, generation }).status, "passed");
});

test("Hypothesis replacement rejects causal overstatement", () => {
  const generation = buildCriticalHypothesisDraftReplacement({ action, candidate, finding, run, brief, evidenceArtifact });
  generation.content.causalStatus = "established";
  const verification = verifyCriticalHypothesisDraftReplacement({ action, candidate, finding, run, brief, evidenceArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "HYPOTHESIS_CAUSAL_BOUNDARY_INVALID"));
});

test("Hypothesis replacement rejects Evidence lineage drift", () => {
  const generation = buildCriticalHypothesisDraftReplacement({ action, candidate, finding, run, brief, evidenceArtifact });
  generation.sourceSpanIds = ["LIT-OTHER:p1"];
  const verification = verifyCriticalHypothesisDraftReplacement({ action, candidate, finding, run, brief, evidenceArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "HYPOTHESIS_EVIDENCE_BINDING_INVALID"));
});

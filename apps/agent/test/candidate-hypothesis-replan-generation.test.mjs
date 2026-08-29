import assert from "node:assert/strict";
import test from "node:test";
import { buildHypothesisDraftReplanReplacement, verifyHypothesisDraftReplanReplacement } from "../src/index.mjs";

const action = { id: "CANA-1", route: "replan", status: "waiting-for-adapter", candidateVersionId: "CAND-H-V1", findingId: "CANF-1" };
const candidate = { id: "CAND-H", artifactType: "hypothesis-draft", currentVersion: { id: "CAND-H-V1", contentHash: "sha256:old", sourceSpanIds: ["LIT-1:p2"], content: { evidenceDraftArtifactId: "ART-E", statement: "Causality is proven." } } };
const run = { id: "RUN-1" };
const brief = { id: "BRF-1", version: 1 };
const replanReturn = { id: "CARP-1", actionId: action.id, findingId: action.findingId, runId: run.id, researchBriefId: brief.id, researchBriefVersion: 1, returnHash: "sha256:return", planHash: "sha256:plan", decision: { id: "CARD-1", decision: "approved", decisionHash: "sha256:decision" }, plan: { artifactType: "hypothesis-draft" } };
const evidenceArtifact = { id: "ART-E", artifactType: "evidence-draft", version: 1, status: "approved", sourceSpanIds: ["LIT-1:p2"], content: { title: "Evidence", sourceSpanIds: ["LIT-1:p2"], sourceCitations: [{ sourceSpanId: "LIT-1:p2" }], structuredChemistry: [{ conditions: { catalysts: ["Pd"], reportedYieldPercent: 82 } }], limitations: ["substrate-smiles"] } };

test("approved Hypothesis Replan restores Evidence-bound uncertainty", () => {
  const generation = buildHypothesisDraftReplanReplacement({ action, candidate, replanReturn, run, brief, evidenceArtifact });
  assert.equal(generation.content.assertionStatus, "inferred");
  assert.equal(generation.content.causalStatus, "not-established");
  assert.equal(generation.content.falsifiers.length, 2);
  assert.equal(verifyHypothesisDraftReplanReplacement({ action, candidate, replanReturn, run, brief, evidenceArtifact, generation }).status, "passed");
});

test("Hypothesis Replan Verifier rejects causal drift", () => {
  const generation = buildHypothesisDraftReplanReplacement({ action, candidate, replanReturn, run, brief, evidenceArtifact });
  generation.content.causalStatus = "established";
  const verification = verifyHypothesisDraftReplanReplacement({ action, candidate, replanReturn, run, brief, evidenceArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "HYPOTHESIS_REPLAN_CAUSAL_BOUNDARY_INVALID"));
});

test("Hypothesis Replan Verifier rejects Evidence drift", () => {
  const generation = buildHypothesisDraftReplanReplacement({ action, candidate, replanReturn, run, brief, evidenceArtifact });
  generation.sourceSpanIds = ["LIT-OTHER:p1"];
  const verification = verifyHypothesisDraftReplanReplacement({ action, candidate, replanReturn, run, brief, evidenceArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "HYPOTHESIS_REPLAN_EVIDENCE_INVALID"));
});

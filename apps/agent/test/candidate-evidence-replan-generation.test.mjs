import assert from "node:assert/strict";
import test from "node:test";
import { buildEvidenceDraftReplanReplacement, verifyEvidenceDraftReplanReplacement } from "../src/index.mjs";

const action = { id: "CANA-1", route: "replan", status: "waiting-for-adapter", candidateVersionId: "CAND-1-V1", findingId: "CANF-1" };
const candidate = { id: "CAND-1", artifactType: "evidence-draft", currentVersion: { id: "CAND-1-V1", contentHash: "sha256:parent", sourceSpanIds: ["LIT-1:p2"], content: { title: "Old", summary: "Overstated inference", limitations: [], sourceCitations: [] } } };
const brief = { id: "BRF-1", version: 1, title: "Catalyst review" };
const sourceRecords = [{ sourceSpanId: "LIT-1:p2", documentId: "LIT-1", documentTitle: "Paper", pageNumber: 2, quote: "Pd catalyst was reported.", textContent: "The study states: Pd catalyst was reported." }];
const replanReturn = { id: "CARP-1", actionId: action.id, findingId: action.findingId, researchBriefId: brief.id, researchBriefVersion: brief.version, returnHash: "sha256:return", planHash: "sha256:plan", decision: { id: "CARD-1", decision: "approved", decisionHash: "sha256:decision" }, plan: { artifactType: "evidence-draft" } };

test("approved Evidence Replan creates only exact reported citations", () => {
  const generation = buildEvidenceDraftReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords });
  assert.equal(generation.content.sourceCitations[0].assertionStatus, "reported");
  assert.equal(generation.content.summary.includes("Overstated inference"), false);
  assert.equal(generation.sourceCandidateNarrativeUsed, false);
  assert.equal(verifyEvidenceDraftReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords, generation }).status, "passed");
});

test("Evidence Replan Verifier rejects inferred-as-reported drift", () => {
  const generation = buildEvidenceDraftReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords });
  generation.content.sourceCitations[0].quote = "Inferred mechanism";
  const verification = verifyEvidenceDraftReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((finding) => finding.code === "EVIDENCE_REPLAN_CITATION_INVALID"));
});

test("Evidence Replan Verifier rejects Source-set drift", () => {
  const generation = buildEvidenceDraftReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords });
  generation.sourceSpanIds = ["LIT-OTHER:p2"];
  const verification = verifyEvidenceDraftReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((finding) => finding.code === "EVIDENCE_REPLAN_SOURCE_INVALID"));
});

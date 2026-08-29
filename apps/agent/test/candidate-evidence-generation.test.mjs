import assert from "node:assert/strict";
import test from "node:test";
import { buildCriticalEvidenceDraftReplacement, verifyCriticalEvidenceDraftReplacement } from "../src/index.mjs";

const action = { id: "CANA-1", route: "regenerate", candidateVersionId: "CAND-1-V1", findingId: "CANF-1", runId: "RUN-1" };
const candidate = { id: "CAND-1", artifactType: "evidence-draft", currentVersion: { id: "CAND-1-V1", contentHash: "sha256:flawed", sourceSpanIds: ["LIT-1:p2"], content: { summary: "Unsupported conclusion" } } };
const finding = { id: "CANF-1", classification: "critically-flawed", findingHash: "sha256:finding" };
const run = { id: "RUN-1", stateVersion: 4, researchBriefId: "BRF-1", researchBriefVersion: 1 };
const brief = { id: "BRF-1", version: 1, title: "Catalyst review" };
const sourceRecords = [{ sourceSpanId: "LIT-1:p2", documentId: "LIT-1", documentTitle: "Paper", pageNumber: 2, quote: "Pd catalyst was reported.", textContent: "The study states: Pd catalyst was reported." }];

test("critical Evidence Draft replacement keeps only exact reported citations", () => {
  const generation = buildCriticalEvidenceDraftReplacement({ action, candidate, finding, run, brief, sourceRecords });
  assert.equal(generation.content.sourceCitations[0].assertionStatus, "reported");
  assert.equal(generation.content.sourceCandidateContentUsed, false);
  assert.equal("Unsupported conclusion" === generation.content.summary, false);
  assert.equal(verifyCriticalEvidenceDraftReplacement({ action, candidate, finding, run, brief, sourceRecords, generation }).status, "passed");
});

test("Evidence Draft replacement rejects a non-exact quote", () => {
  const generation = buildCriticalEvidenceDraftReplacement({ action, candidate, finding, run, brief, sourceRecords });
  generation.content.sourceCitations[0].quote = "Invented quote";
  const verification = verifyCriticalEvidenceDraftReplacement({ action, candidate, finding, run, brief, sourceRecords, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "EVIDENCE_CITATION_NOT_EXACT"));
});

test("Evidence Draft replacement rejects Source lineage drift", () => {
  const generation = buildCriticalEvidenceDraftReplacement({ action, candidate, finding, run, brief, sourceRecords });
  generation.sourceSpanIds = ["LIT-OTHER:p2"];
  const verification = verifyCriticalEvidenceDraftReplacement({ action, candidate, finding, run, brief, sourceRecords, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "EVIDENCE_SOURCE_BINDING_INVALID"));
});

test("Evidence Draft replacement canonicalizes Source ordering", () => {
  const multiCandidate = { ...candidate, currentVersion: { ...candidate.currentVersion, sourceSpanIds: ["LIT-2:p3", "LIT-1:p2"] } };
  const additionalRecord = { sourceSpanId: "LIT-2:p3", documentId: "LIT-2", documentTitle: "Second paper", pageNumber: 3, quote: "A base was reported.", textContent: "A base was reported." };
  const generation = buildCriticalEvidenceDraftReplacement({ action, candidate: multiCandidate, finding, run, brief, sourceRecords: [additionalRecord, ...sourceRecords] });
  assert.deepEqual(generation.sourceSpanIds, ["LIT-1:p2", "LIT-2:p3"]);
  assert.deepEqual(generation.content.sourceCitations.map((citation) => citation.sourceSpanId), generation.sourceSpanIds);
  assert.equal(verifyCriticalEvidenceDraftReplacement({ action, candidate: multiCandidate, finding, run, brief, sourceRecords: [...sourceRecords, additionalRecord], generation }).status, "passed");
});

import assert from "node:assert/strict";
import test from "node:test";
import { buildStructuredExtractionReplanReplacement, verifyStructuredExtractionReplanReplacement } from "../src/index.mjs";

const action = { id: "CANA-1", route: "replan", status: "waiting-for-adapter", candidateVersionId: "CAND-S-V1", findingId: "CANF-1" };
const candidate = { id: "CAND-S", artifactType: "structured-extraction", currentVersion: { id: "CAND-S-V1", contentHash: "sha256:old", sourceSpanIds: ["LIT-1:p2"], content: { components: [{ role: "substrate", rawSmiles: "invented" }], conditions: [], unknowns: [] } } };
const brief = { id: "BRF-1", version: 1, title: "Structured brief" };
const replanReturn = { id: "CARP-1", actionId: action.id, findingId: action.findingId, researchBriefId: brief.id, researchBriefVersion: 1, returnHash: "sha256:return", planHash: "sha256:plan", decision: { id: "CARD-1", decision: "approved", decisionHash: "sha256:decision" }, plan: { artifactType: "structured-extraction" } };
const sourceRecords = [{ sourceSpanId: "LIT-1:p2", documentId: "LIT-1", documentTitle: "Paper", pageNumber: 2, quote: "palladium catalyst was used", textContent: "The palladium catalyst was used in THF with K2CO3 at 80 C for 2 h." }];

test("approved Structured Replan reruns deterministic extraction", async () => {
  const generation = await buildStructuredExtractionReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords });
  assert.deepEqual(generation.content.components, []);
  assert.ok(generation.content.unknowns.includes("substrate-smiles"));
  assert.equal(generation.content.citationReports[0].status, "passed");
  assert.equal((await verifyStructuredExtractionReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords, generation })).status, "passed");
});

test("Structured Replan Verifier rejects field drift", async () => {
  const generation = await buildStructuredExtractionReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords });
  generation.content.conditions[0].temperatureC = 120;
  const verification = await verifyStructuredExtractionReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "STRUCTURED_REPLAN_CONTENT_INVALID"));
});

test("Structured Replan Verifier rejects Source drift", async () => {
  const generation = await buildStructuredExtractionReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords });
  generation.sourceSpanIds = ["LIT-OTHER:p1"];
  const verification = await verifyStructuredExtractionReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "STRUCTURED_REPLAN_SOURCE_INVALID"));
});

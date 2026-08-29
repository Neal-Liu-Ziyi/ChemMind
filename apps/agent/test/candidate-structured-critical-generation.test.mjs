import assert from "node:assert/strict";
import test from "node:test";
import { buildCriticalStructuredExtractionReplacement, verifyCriticalStructuredExtractionReplacement } from "../src/index.mjs";

const action = { id: "CANA-1", route: "regenerate", candidateVersionId: "CAND-S-V1", findingId: "CANF-1", runId: "RUN-1" };
const candidate = { id: "CAND-S", artifactType: "structured-extraction", currentVersion: { id: "CAND-S-V1", contentHash: "sha256:flawed", sourceSpanIds: ["LIT-1:p2"], content: { components: [{ role: "substrate", rawSmiles: "invented" }], conditions: [], unknowns: [] } } };
const finding = { id: "CANF-1", classification: "critically-flawed", findingHash: "sha256:finding" };
const run = { id: "RUN-1", stateVersion: 4, researchBriefId: "BRF-1", researchBriefVersion: 1 };
const brief = { id: "BRF-1", version: 1, title: "Catalyst review" };
const sourceRecords = [{ sourceSpanId: "LIT-1:p2", documentId: "LIT-1", documentTitle: "Paper", pageNumber: 2, quote: "palladium catalyst was used", textContent: "The palladium catalyst was used in THF with K2CO3 at 80 C for 2 h." }];

test("critical Structured Extraction rebuilds fields without guessed structures", async () => {
  const generation = await buildCriticalStructuredExtractionReplacement({ action, candidate, finding, run, brief, sourceRecords });
  assert.deepEqual(generation.content.components, []);
  assert.ok(generation.content.unknowns.includes("substrate-smiles"));
  assert.equal(generation.content.conditions[0].temperatureC, 80);
  assert.equal(generation.content.citationReports[0].status, "passed");
  assert.equal((await verifyCriticalStructuredExtractionReplacement({ action, candidate, finding, run, brief, sourceRecords, generation })).status, "passed");
});

test("Structured Extraction Verifier rejects guessed SMILES", async () => {
  const generation = await buildCriticalStructuredExtractionReplacement({ action, candidate, finding, run, brief, sourceRecords });
  generation.content.components.push({ sourceSpanId: "LIT-1:p2", role: "substrate", rawSmiles: "CC" });
  const verification = await verifyCriticalStructuredExtractionReplacement({ action, candidate, finding, run, brief, sourceRecords, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "STRUCTURED_CONTENT_INVALID"));
});

test("Structured Extraction Verifier rejects Source drift", async () => {
  const generation = await buildCriticalStructuredExtractionReplacement({ action, candidate, finding, run, brief, sourceRecords });
  generation.sourceSpanIds = ["LIT-OTHER:p1"];
  const verification = await verifyCriticalStructuredExtractionReplacement({ action, candidate, finding, run, brief, sourceRecords, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "STRUCTURED_SOURCE_BINDING_INVALID"));
});

import assert from "node:assert/strict";
import test from "node:test";
import { buildSourceGroundedStructuredRegeneration, verifySourceGroundedStructuredRegeneration } from "../src/index.mjs";

const action = { id: "CANA-1", route: "retrieve", candidateVersionId: "CAND-S-V1", findingId: "CANF-1" };
const candidate = { id: "CAND-S", artifactType: "structured-extraction", currentVersion: { id: "CAND-S-V1", contentHash: "sha256:old", content: { components: [], conditions: [], unknowns: ["source-required"] } } };
const retrievalReturn = { id: "CARR-1", actionId: action.id, artifactId: "ART-1", returnHash: "sha256:return", sourceSpanIds: ["LIT-1:p3"] };
const retrievalArtifact = { id: "ART-1", content: { candidateAction: { actionId: action.id }, results: [{ documentId: "LIT-1", pageNumber: 3, quote: "palladium catalyst was used" }], sourceSpans: [{ documentId: "LIT-1", documentTitle: "Paper", pageNumber: 3, textContent: "The palladium catalyst was used in THF with K2CO3 at 80 C for 2 h." }] } };

test("approved Retrieval Return regenerates canonical Structured Extraction", async () => {
  const generation = await buildSourceGroundedStructuredRegeneration({ action, candidate, retrievalReturn, retrievalArtifact });
  assert.deepEqual(generation.content.components, []);
  assert.ok(generation.content.unknowns.includes("substrate-smiles"));
  assert.equal(generation.content.conditions[0].temperatureC, 80);
  assert.equal((await verifySourceGroundedStructuredRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation })).status, "passed");
});

test("Structured Retrieval Verifier rejects extracted-field drift", async () => {
  const generation = await buildSourceGroundedStructuredRegeneration({ action, candidate, retrievalReturn, retrievalArtifact });
  generation.content.conditions[0].temperatureC = 120;
  const verification = await verifySourceGroundedStructuredRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "STRUCTURED_REGENERATION_CONTENT_INVALID"));
});

test("Structured Retrieval Verifier rejects Return Source drift", async () => {
  const generation = await buildSourceGroundedStructuredRegeneration({ action, candidate, retrievalReturn, retrievalArtifact });
  generation.sourceSpanIds = ["LIT-OTHER:p1"];
  const verification = await verifySourceGroundedStructuredRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "STRUCTURED_REGENERATION_SOURCE_INVALID"));
});

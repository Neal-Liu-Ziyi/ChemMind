import assert from "node:assert/strict";
import test from "node:test";
import { buildConversationResearchBriefDraft, classifyResearchRequest } from "../src/index.mjs";

test("Conversation Intake classifies the three research modes deterministically", () => {
  assert.equal(classifyResearchRequest("Optimize Suzuki coupling yield and ligand loading"), "reaction-optimization");
  assert.equal(classifyResearchRequest("Run a new reaction-optimization study with a ligand-only comparison"), "reaction-optimization");
  assert.equal(classifyResearchRequest("Develop a new reaction between these substrate classes"), "reaction-discovery");
  assert.equal(classifyResearchRequest("研究这个催化反应机理和可能的中间体"), "mechanism");
});

test("Conversation Intake creates a bounded review-only Brief without model, network or authority", () => {
  const result = buildConversationResearchBriefDraft({
    projectName: "Suzuki QA",
    request: "Improve the Suzuki coupling yield by comparing ligand and base effects.",
    informationCutoff: "2026-08-31T00:00:00.000Z"
  });
  assert.equal(result.draft.researchMode, "reaction-optimization");
  assert.equal(result.draft.status, "ready-for-review");
  assert.equal(result.draft.researcherConfirmed, false);
  assert.equal(result.hiddenReasoningIncluded, false);
  assert.equal(result.modelExecutionUsed, false);
  assert.equal(result.externalNetworkUsed, false);
  assert.equal(result.scientificAuthority, false);
  assert.ok(result.draft.approvedSources.includes("open-access-web"));
  assert.match(result.draftHash, /^sha256:[a-f0-9]{64}$/);
});

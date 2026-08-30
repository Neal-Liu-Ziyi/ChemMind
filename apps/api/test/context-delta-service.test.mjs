import assert from "node:assert/strict";
import test from "node:test";
import { applyContextDelta, proposeContextDelta } from "../src/services/context-delta-service.mjs";

const lesson = { category: "extraction-guardrail", content: "Record unknown concentration instead of inferring it.", evidence: { runIds: ["RUN-DELTA-001"], sourceSpanIds: ["LIT:p1"] }, applicability: { researchModes: ["reaction-optimization"] }, nonApplicability: ["Do not apply without a Source Span."] };

test("Context Delta proposal is scoped, hashed and candidate-only", async () => {
  let input;
  const result = await proposeContextDelta({ targetScopeType: "run", targetScopeId: "RUN-DELTA-001", lesson, expectedBenefit: "Reduce unsupported inference", risk: "More unknown fields", createdByReflectorId: "reflector-001", idempotencyKey: "delta-test-001" }, {
    assertScope: async () => ({ runId: "RUN-DELTA-001", projectId: "PRJ-1", programId: "PRG-1" }),
    createDelta: async (value) => { input = value; return { delta: { id: "CTXD-1", status: "candidate" }, created: true }; }
  });
  assert.equal(result.delta.status, "candidate");
  assert.equal(input.runId, "RUN-DELTA-001");
  assert.match(input.deltaHash, /^sha256:/);
});

test("Applying an add Delta creates an active Playbook Item only after confirmation", async () => {
  let createdItem;
  const result = await applyContextDelta("CTXD-2", { reason: "Apply the reviewed lesson.", researcherConfirmed: true, idempotencyKey: "delta-apply-test-001" }, {
    getDelta: async () => ({ id: "CTXD-2", deltaHash: "sha256:delta-2", status: "candidate", targetScopeType: "run", targetScopeId: "RUN-DELTA-001", runId: "RUN-DELTA-001", operation: "add", category: "tool-and-harness", candidateContent: "Keep Source Span identity.", evidence: { runIds: ["RUN-DELTA-001"], sourceSpanIds: ["LIT:p1"] }, applicability: {}, nonApplicability: [], confidence: 0.8 }),
    listItems: async () => [],
    getConflict: async () => ({ id: "CDCE-1", status: "clear", contextCollapseRisk: false }),
    getEvaluationSet: async () => ({ id: "CDES-1", status: "passed", setHash: "sha256:set" }),
    assertScope: async () => ({ runId: "RUN-DELTA-001", projectId: "PRJ-1", programId: "PRG-1" }),
    createItem: async (item) => { createdItem = item; return { item: { id: "PB-DELTA-1" }, created: true }; },
    appendEvent: async (event) => ({ delta: { id: "CTXD-2", status: "applied" }, event })
  });
  assert.equal(result.delta.status, "applied");
  assert.equal(createdItem.status, "active");
  assert.equal(createdItem.trustLevel, "researcher-confirmed");
});

test("Context Delta rejects apply without confirmation and versions clarify operations", async () => {
  await assert.rejects(() => applyContextDelta("CTXD-3", { reason: "No confirmation", researcherConfirmed: false }, { getDelta: async () => ({ id: "CTXD-3", status: "candidate" }) }), (error) => error.code === "CONTEXT_DELTA_RESEARCHER_CONFIRMATION_REQUIRED");
  let itemInput;
  const result = await applyContextDelta("CTXD-4", { reason: "Do not silently mutate an item.", researcherConfirmed: true, idempotencyKey: "delta-reject-test-001" }, {
    getDelta: async () => ({ id: "CTXD-4", deltaHash: "sha256:delta-4", status: "candidate", targetScopeType: "program", targetScopeId: "PRG-1", operation: "clarify", targetPlaybookItemId: "PB-1", category: "tool", candidateContent: "Clarify.", evidence: {}, applicability: {}, nonApplicability: [], confidence: 0.5 }),
    listItems: async () => [],
    getConflict: async () => ({ id: "CDCE-1", status: "clear", contextCollapseRisk: false }),
    getEvaluationSet: async () => ({ id: "CDES-1", status: "passed", setHash: "sha256:set" }),
    getItem: async () => ({ id: "PB-1", scopeType: "program", scopeId: "PRG-1", version: 1 }),
    createItem: async (input) => { itemInput=input; return {item:{id:"PB-2"}}; },
    appendItemEvent: async () => ({item:{id:"PB-1"}}),
    appendEvent: async () => ({ delta: { id: "CTXD-4", status: "applied" } })
  });
  assert.equal(result.delta.status, "applied");
  assert.equal(itemInput.version,2);
  assert.equal(itemInput.supersedesItemId,"PB-1");
});

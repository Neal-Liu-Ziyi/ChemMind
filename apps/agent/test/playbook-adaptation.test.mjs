import assert from "node:assert/strict";
import test from "node:test";
import { curateContextDelta, mergeContextDelta, reflectRunTrajectory } from "../src/index.mjs";

test("Reflector extracts bounded operational lessons from failures and avoidable interventions", () => {
  const result = reflectRunTrajectory({ runId: "RUN-PB-001", failures: [{ failureType: "source-missing", nextDiagnosticAction: "revise-query", confidence: 0.8, evidenceEventIds: ["EV-1"], reason: "No Source Span" }], interventions: [{ avoidable: true, harnessGap: "retrieval-routing", interventionType: "corrected-source-selection" }] });
  assert.equal(result.lessons.length, 2);
  assert.equal(result.lessons[0].evidence.runIds[0], "RUN-PB-001");
  assert.match(result.reflectionHash, /^sha256:/);
});

test("Curator emits itemized Delta and blocks secret-like content", () => {
  const delta = curateContextDelta({ targetScopeType: "run", targetScopeId: "RUN-PB-002", lesson: { category: "extraction-guardrail", content: "Record unknown concentration instead of inferring it.", evidence: { runIds: ["RUN-PB-002"] } }, expectedBenefit: "Reduce unsupported inference", risk: "More unknown fields", createdByReflectorId: "reflector-001" });
  assert.equal(delta.operation, "add");
  assert.equal(delta.status, "candidate");
  assert.match(delta.deltaHash, /^sha256:/);
  assert.throws(() => curateContextDelta({ targetScopeType: "run", targetScopeId: "RUN-PB-003", lesson: { category: "tool", content: "Do not retain credentials.", apiKey: "not-safe" }, createdByReflectorId: "reflector-001" }), (error) => error.code === "CONTEXT_DELTA_SECRET_BLOCKED");
});

test("Deterministic merger deduplicates exact items and requires targets for versioned operations", () => {
  const delta = curateContextDelta({ targetScopeType: "program", targetScopeId: "PRG-001", lesson: { category: "tool-and-harness", content: "Keep source page identity." }, createdByReflectorId: "reflector-001" });
  assert.equal(mergeContextDelta({ delta, existingItems: [{ id: "PB-1", scopeType: "program", scopeId: "PRG-001", category: delta.category, content: delta.candidateContent, status: "active" }] }).action, "duplicate");
  const clarify = { ...delta, operation: "clarify" };
  assert.throws(() => mergeContextDelta({ delta: clarify, existingItems: [] }), /requires a target/);
});

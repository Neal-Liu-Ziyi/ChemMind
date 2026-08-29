import assert from "node:assert/strict";
import test from "node:test";
import { assessAgenticRetrievalProgress, buildAgenticHandoff, classifyRetrievalIntent, planAgenticRetrieval } from "../src/index.mjs";

test("Agentic planner chooses bounded channels by chemistry intent", () => {
  assert.deepEqual(classifyRetrievalIntent("Which ligand and solvent improve palladium yield?").channels, ["lexical", "dense", "graph"]);
  assert.deepEqual(classifyRetrievalIntent("Find a similar substrate by SMILES").channels, ["structure", "graph", "lexical"]);
  const plan = planAgenticRetrieval({ queryText: "Why does the mechanism use an intermediate?", researchMode: "mechanism" });
  assert.equal(plan.intent, "mechanistic-relation");
  assert.ok(plan.branches.length <= 3);
  assert.ok(plan.branches.every((branch) => branch.maxToolCalls > 0 && branch.maxTokens > 0));
  assert.match(plan.planHash, /^sha256:/);
});

test("Agentic progress stops on coverage, no progress, safety, or budget", () => {
  const plan = planAgenticRetrieval({ queryText: "palladium ligand", maxToolCalls: 2, maxTokens: 1000, evidenceCoverageTarget: 0.8 });
  const covered = assessAgenticRetrievalProgress({ plan, observations: [{ sourceRefs: ["LIT:p1"], coverage: 0.8 }], toolCalls: 1, tokens: 200 });
  assert.equal(covered.shouldStop, true);
  assert.equal(covered.stopReason, "evidence-coverage-reached");
  const noProgress = assessAgenticRetrievalProgress({ plan, previousSourceRefs: ["LIT:p1"], observations: [{ sourceRefs: ["LIT:p1"], coverage: 0.2 }] });
  assert.equal(noProgress.stopReason, "no-new-source-refs");
  const unsafe = assessAgenticRetrievalProgress({ plan, observations: [{ permissionPassed: false }] });
  assert.equal(unsafe.stopReason, "safety-or-permission-failure");
  const budget = assessAgenticRetrievalProgress({ plan, observations: [], toolCalls: 3 });
  assert.equal(budget.stopReason, "budget-exceeded");
});

test("Agentic handoff is typed, read-only, and plan-bound", () => {
  const plan = planAgenticRetrieval({ queryText: "palladium ligand" });
  const handoff = buildAgenticHandoff({ plan, branch: plan.branches[0], observations: [{ sourceRefs: ["LIT:p1"] }], returnArtifact: { type: "retrieval-findings-v1" } });
  assert.equal(handoff.sideEffectLevel, "read-only");
  assert.equal(handoff.planHash, plan.planHash);
  assert.deepEqual(handoff.sourceRefs, ["LIT:p1"]);
  assert.match(handoff.handoffHash, /^sha256:/);
});

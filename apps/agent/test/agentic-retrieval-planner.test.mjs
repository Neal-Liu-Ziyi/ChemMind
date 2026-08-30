import assert from "node:assert/strict";
import test from "node:test";
import { assessAgenticRetrievalProgress, assessAgenticRetrievalRound, buildAgenticHandoff, buildAgenticQueryRevision, classifyRetrievalIntent, planAgenticRetrieval } from "../src/index.mjs";

test("Agentic planner chooses bounded channels by chemistry intent", () => {
  assert.deepEqual(classifyRetrievalIntent("Which ligand and solvent improve palladium yield?").channels, ["lexical", "dense", "graph"]);
  assert.deepEqual(classifyRetrievalIntent("Find a similar substrate by SMILES").channels, ["structure", "graph", "lexical"]);
  const plan = planAgenticRetrieval({ queryText: "Why does the mechanism use an intermediate?", researchMode: "mechanism" });
  assert.equal(plan.intent, "mechanistic-relation");
  assert.ok(plan.branches.length <= 3);
  assert.ok(plan.branches.every((branch) => branch.maxToolCalls > 0 && branch.maxTokens > 0));
  assert.match(plan.planHash, /^sha256:/);
});

test("Agentic quality assessment continues only with new sources and unchanged criteria", () => {
  const plan = planAgenticRetrieval({ queryText: "palladium ligand yield", maxToolCalls: 12, maxTokens: 6000, maxDurationSeconds: 120, maxRounds: 3, evidenceCoverageTarget: 1 });
  const insufficient = { status: "failed", classification: "insufficient-evidence", sourceCoverage: 1, expectedChannels: plan.channels, observedChannels: ["lexical"], missingChannels: ["dense", "graph"], findings: [{ code: "FUSION_CHANNEL_COVERAGE_INCOMPLETE" }] };
  const round = assessAgenticRetrievalRound({ plan, roundNumber: 1, queryHash: "sha256:q1", observations: [{ sourceRefs: ["SRC-1"], coverage: 0.4, safetyPassed: true, permissionPassed: true }], fusionVerification: insufficient, toolCalls: 2, tokens: 500, elapsedSeconds: 5 });
  assert.equal(round.action, "continue");
  const revision = buildAgenticQueryRevision({ plan, roundNumber: 2, parentQueryHash: "sha256:q1" });
  assert.equal(revision.planHash, plan.planHash);
  assert.deepEqual(revision.preservedChannels, plan.channels);
  assert.notEqual(revision.queryHash, "sha256:q1");
});

test("Agentic quality assessment stops on no progress, unsafe verification and adequate quality", () => {
  const plan = planAgenticRetrieval({ queryText: "palladium ligand yield", maxRounds: 3 });
  const correct = { status: "passed", classification: "correct", sourceCoverage: 1, expectedChannels: plan.channels, observedChannels: plan.channels, missingChannels: [], findings: [] };
  assert.equal(assessAgenticRetrievalRound({ plan, roundNumber: 1, queryHash: "sha256:q1", observations: [{ sourceRefs: ["SRC-1"], coverage: 1 }], fusionVerification: correct, toolCalls: 1, tokens: 100, elapsedSeconds: 1 }).action, "complete");
  const insufficient = { ...correct, status: "failed", classification: "insufficient-evidence", missingChannels: ["dense"] };
  assert.equal(assessAgenticRetrievalRound({ plan, roundNumber: 2, queryHash: "sha256:q2", previousSourceRefs: ["SRC-1"], observations: [{ sourceRefs: ["SRC-1"], coverage: 0.5 }], fusionVerification: insufficient, toolCalls: 2, tokens: 200, elapsedSeconds: 2 }).stopReason, "no-progress");
  assert.equal(assessAgenticRetrievalRound({ plan, roundNumber: 1, queryHash: "sha256:q1", observations: [{ sourceRefs: ["SRC-1"], coverage: 0.5 }], fusionVerification: { ...correct, status: "failed", classification: "unsafe-invalid" }, toolCalls: 1, tokens: 100, elapsedSeconds: 1 }).stopReason, "fusion-verification-unsafe");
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

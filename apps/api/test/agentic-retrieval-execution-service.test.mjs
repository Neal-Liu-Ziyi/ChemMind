import assert from "node:assert/strict";
import test from "node:test";
import { planAgenticRetrieval } from "@auto-r/agent";
import { executeAgenticRetrievalPlan } from "../src/services/agentic-retrieval-execution-service.mjs";

const plan = planAgenticRetrieval({ queryText: "Which palladium ligand and solvent improve yield?", evidenceCoverageTarget: 0.8 });
const storedPlan = {
  id: "ARP-EXEC-001",
  runId: "RUN-EXEC-001",
  runStateVersion: 3,
  projectId: "PRJ-EXEC-001",
  programId: "PRG-EXEC-001",
  agentId: "research-supervisor-001",
  roleId: "research-supervisor",
  queryHash: "sha256:query",
  plan
};

test("Agentic execution runs bounded branches and writes typed handoffs/outcome", async () => {
  const events = [];
  const outcomeInput = {};
  let active = 0;
  let peak = 0;
  let fusionAuditInput = null;
  const result = await executeAgenticRetrievalPlan(storedPlan.id, { idempotencyKey: "agentic-exec-test-001" }, {
    getPlan: async () => storedPlan,
    getRun: async () => ({ run: { id: storedPlan.runId, status: "planned", stateVersion: storedPlan.runStateVersion, informationCutoff: "2026-08-29T00:00:00Z" } }),
    getOutcome: async () => null,
    appendEvent: async (event) => { events.push(event); return event; },
    beginWorkflowStage: async () => ({ status: "in-progress" }),
    appendWorkflowStageEvidence: async () => ({ status: "in-progress" }),
    branchExecutor: async ({ branch }) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
      return { observations: [{ sourceRefs: [`${branch.channel}:source-1`], coverage: 0.4, safetyPassed: true, permissionPassed: true, toolCalls: 1, tokens: 100, returnArtifact: { type: "retrieval-findings-v1" } }], candidates: [{ id: "SHARED-1", rank: 1, sourceRefs: [`${branch.channel}:source-1`], authorized: true, lifecycleEligible: true, cutoffEligible: true }], toolCalls: 1, tokens: 100, returnArtifact: { type: "retrieval-findings-v1" } };
    },
    persistFusion: async (input) => { fusionAuditInput = input; return { audit: { id: "RFA-EXEC-001", fusionHash: input.fusionHash }, created: true }; },
    persistFusionVerification: async (input) => ({ verification: { id: "RFV-EXEC-001", ...input }, created: true }),
    recordRound: async (input) => ({ round: { id: "ARR-001", assessmentHash: input.assessment.assessmentHash, ...input.assessment }, created: true }),
    createOutcome: async (input) => { Object.assign(outcomeInput, input); return { outcome: { id: "ARO-001", ...input }, created: true }; }
  });
  assert.equal(result.outcome.status, "completed");
  assert.equal(result.outcome.stopReason, "quality-target-reached");
  assert.equal(result.outcome.roundCount, 1);
  assert.equal(result.rounds.length, 1);
  assert.equal(result.branches.length, 3);
  assert.ok(peak <= plan.stopConditions.maxWorkers);
  assert.ok(events.some((event) => event.eventType === "handoff"));
  assert.equal(outcomeInput.sourceRefs.length, 3);
  assert.equal(outcomeInput.observations[0].returnArtifactType, "retrieval-findings-v1");
  assert.equal(result.fusion.candidates[0].channels.length, 3);
  assert.equal(fusionAuditInput.candidateIds[0], "SHARED-1");
  assert.equal(result.fusionVerification.status, "passed");
});

test("Agentic execution revises an insufficient query and completes on a later verified round", async () => {
  const multiPlan = planAgenticRetrieval({ queryText: "Which palladium ligand and solvent improve yield?", evidenceCoverageTarget: 1, maxToolCalls: 12, maxTokens: 6000, maxRounds: 3 });
  const record = { ...storedPlan, id: "ARP-EXEC-MULTI", plan: multiPlan, planHash: multiPlan.planHash };
  const observedQueries = [];
  let roundId = 0;
  const result = await executeAgenticRetrievalPlan(record.id, { idempotencyKey: "agentic-exec-multi" }, {
    getPlan: async () => record,
    getRun: async () => ({ run: { id: record.runId, status: "planned", stateVersion: record.runStateVersion, informationCutoff: "2026-08-29T00:00:00Z" } }),
    getOutcome: async () => null,
    appendEvent: async (event) => event,
    beginWorkflowStage: async () => ({ status: "in-progress" }),
    appendWorkflowStageEvidence: async () => ({ status: "in-progress" }),
    branchExecutor: async ({ branch, roundNumber }) => {
      observedQueries.push({ roundNumber, channel: branch.channel, queryText: branch.queryText });
      if (roundNumber === 1 && branch.channel !== "lexical") return { observations: [{ sourceRefs: [], coverage: 0, safetyPassed: true, permissionPassed: true }], candidates: [], toolCalls: 1, tokens: 100 };
      const sourceRef = `${branch.channel}:round-${roundNumber}`;
      return { observations: [{ sourceRefs: [sourceRef], coverage: roundNumber === 1 ? 0.4 : 0.5, safetyPassed: true, permissionPassed: true }], candidates: [{ id: "SHARED-1", rank: 1, sourceRefs: [sourceRef], authorized: true, lifecycleEligible: true, cutoffEligible: true }], toolCalls: 1, tokens: 100, returnArtifact: { type: "retrieval-findings-v1" } };
    },
    persistFusion: async (input) => ({ audit: { id: `RFA-MULTI-${input.queryHash.slice(-4)}-${roundId}`, fusionHash: input.fusionHash }, created: true }),
    persistFusionVerification: async (input) => ({ verification: { id: `RFV-MULTI-${roundId}`, ...input }, created: true }),
    recordRound: async (input) => { roundId += 1; return { round: { id: `ARR-MULTI-${roundId}`, assessmentHash: input.assessment.assessmentHash, ...input.assessment }, created: true }; },
    createOutcome: async (input) => ({ outcome: { id: "ARO-MULTI", ...input }, created: true })
  });
  assert.equal(result.outcome.status, "completed");
  assert.equal(result.outcome.roundCount, 2);
  assert.equal(result.rounds[0].action, "continue");
  assert.equal(result.rounds[1].action, "complete");
  assert.ok(observedQueries.filter((item) => item.roundNumber === 2).every((item) => item.queryText !== multiPlan.queryText));
  assert.deepEqual(result.rounds[1].quality.missingChannels, []);
});

test("Agentic execution fails closed when the Run plan is stale or adapters are missing", async () => {
  await assert.rejects(executeAgenticRetrievalPlan(storedPlan.id, {}, {
    getPlan: async () => storedPlan,
    getRun: async () => ({ run: { id: storedPlan.runId, status: "planned", stateVersion: 4 } })
  }), (error) => error.code === "AGENTIC_RETRIEVAL_PLAN_STALE");
  await assert.rejects(executeAgenticRetrievalPlan(storedPlan.id, {}, {
    getPlan: async () => storedPlan,
    getRun: async () => ({ run: { id: storedPlan.runId, status: "planned", stateVersion: storedPlan.runStateVersion } }),
    getOutcome: async () => null
  }), (error) => error.code === "AGENTIC_RETRIEVAL_EXECUTION_ADAPTER_NOT_CONNECTED");
});

test("Agentic execution rejects Adapter counters above the allocated branch budget", async () => {
  await assert.rejects(executeAgenticRetrievalPlan(storedPlan.id, { idempotencyKey: "agentic-budget-overrun" }, {
    getPlan: async () => storedPlan,
    getRun: async () => ({ run: { id: storedPlan.runId, status: "planned", stateVersion: storedPlan.runStateVersion, informationCutoff: "2026-08-29T00:00:00Z" } }),
    getOutcome: async () => null,
    appendEvent: async (event) => event,
    beginWorkflowStage: async () => ({ status: "in-progress" }),
    branchExecutor: async ({ branch }) => ({ observations: [], candidates: [], toolCalls: branch.maxToolCalls + 1, tokens: 0 })
  }), (error) => error.code === "AGENTIC_BRANCH_BUDGET_EXCEEDED");
});

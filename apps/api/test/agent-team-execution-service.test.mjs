import assert from "node:assert/strict";
import test from "node:test";
import { executeAgentTeamPlan } from "../src/services/agent-team-execution-service.mjs";

const teamPlan = {
  id: "TSP-EXEC-001",
  runId: "RUN-EXEC-001",
  supervisorAgentId: "research-supervisor",
  planHash: "sha256:team-plan",
  status: "planned",
  plan: { planHash: "sha256:team-plan", maxWorkers: 2, tasks: [] },
  tasks: [
    { id: "TST-1", taskId: "TASK-1", taskKey: "TASK-1", workerRole: "retrieval-worker", objective: "Retrieve source.", inputRefs: [], allowedTools: [], allowedSkills: [], sharedMemoryIds: [], outputSchema: "retrieval-return-v1", maxTokens: 300, maxToolCalls: 1, maxDurationSeconds: 10, sideEffectLevel: "read-only", status: "planned" },
    { id: "TST-2", taskId: "TASK-2", taskKey: "TASK-2", workerRole: "chemistry-extractor", objective: "Extract conditions.", inputRefs: [], allowedTools: [], allowedSkills: [], sharedMemoryIds: [], outputSchema: "reaction-extraction-v1", maxTokens: 300, maxToolCalls: 1, maxDurationSeconds: 10, sideEffectLevel: "draft-only", status: "planned" }
  ]
};
teamPlan.plan.tasks = teamPlan.tasks;

test("Team dispatcher runs bounded Workers and preserves typed returns", async () => {
  const handoffs = [];
  const returns = [];
  let planReads = 0;
  const result = await executeAgentTeamPlan(teamPlan.id, { idempotencyKey: "team-exec-test-001" }, {
    getPlan: async () => planReads++ ? { ...teamPlan, status: "completed" } : teamPlan,
    getRun: async () => ({ run: { id: teamPlan.runId, status: "planned", verifiedState: { planApproved: true } } }),
    appendEvent: async () => {},
    createHandoff: async (input) => { handoffs.push(input); return { handoff: input.handoff, created: true }; },
    createReturn: async (input) => { returns.push(input); return { returnRecord: { ...input, status: input.status }, created: true }; },
    workerExecutor: async ({ task }) => ({ status: "completed", returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema }, claims: [{ taskId: task.taskKey }], unknowns: [], conflicts: [] })
  });
  assert.equal(handoffs.length, 2);
  assert.equal(returns.length, 2);
  assert.equal(result.merge.complete, true);
  assert.equal(result.plan.status, "completed");
});

test("Team dispatcher fails closed when no Worker adapter is connected", async () => {
  await assert.rejects(() => executeAgentTeamPlan(teamPlan.id, {}, { getPlan: async () => teamPlan, getRun: async () => ({ run: { id: teamPlan.runId, status: "planned", verifiedState: { planApproved: true } } }) }), (error) => error.code === "TEAM_WORKER_ADAPTER_NOT_CONNECTED");
});

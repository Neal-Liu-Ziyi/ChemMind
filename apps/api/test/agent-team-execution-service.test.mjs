import assert from "node:assert/strict";
import test from "node:test";
import { cancelAgentTeamPlan, executeAgentTeamPlan, retryAgentTeamTask } from "../src/services/agent-team-execution-service.mjs";

function teamPlan() {
  const plan = {
    id: "TSP-EXEC-001",
    runId: "RUN-EXEC-001",
    supervisorAgentId: "research-supervisor",
    planHash: "sha256:team-plan",
    status: "planned",
    plan: { planHash: "sha256:team-plan", maxWorkers: 2, tasks: [] },
    tasks: [
      { id: "TST-1", taskId: "TASK-1", taskKey: "TASK-1", workerRole: "retrieval-worker", objective: "Retrieve source.", inputRefs: [], allowedTools: ["search-literature-v1", "get-source-span-v1"], allowedSkills: [], sharedMemoryIds: [], outputSchema: "team-literature-retrieval-v1", maxTokens: 300, maxToolCalls: 2, maxDurationSeconds: 10, sideEffectLevel: "read-only", status: "planned" },
      { id: "TST-2", taskId: "TASK-2", taskKey: "TASK-2", workerRole: "chemistry-extractor", objective: "Extract conditions.", inputRefs: ["LIT-1:p1"], allowedTools: [], allowedSkills: [], sharedMemoryIds: [], outputSchema: "team-chemistry-extraction-v1", maxTokens: 300, maxToolCalls: 0, maxDurationSeconds: 10, sideEffectLevel: "draft-only", status: "planned" }
    ],
    handoffs: [], returns: [], events: [], attempts: [], mergeVerifications: [], cancellationRequests: [], retryDecisions: []
  };
  plan.plan.tasks = plan.tasks;
  return plan;
}

function harness(plan) {
  let returnSequence = 0;
  return {
    getPlan: async () => plan,
    getRun: async () => ({ run: { id: plan.runId, status: "planned", stateVersion: 4, verifiedState: { planApproved: true } } }),
    appendEvent: async (input) => { plan.events.push(input); if (["completed", "partial", "failed", "blocked", "cancelled", "unsafe-invalid"].includes(input.eventType)) plan.status = input.eventType; },
    createHandoff: async (input) => { plan.handoffs.push(input); return { handoff: input.handoff, created: true }; },
    createReturn: async (input) => { const task = plan.tasks.find((item) => item.id === input.taskId); const returnRecord = { id: `RET-${++returnSequence}`, taskId: input.taskId, taskKey: task.taskKey, ...input }; plan.returns.push(returnRecord); return { returnRecord, created: true }; },
    createAttempt: async (input) => { const attempt = { id: `ATT-${plan.attempts.length + 1}`, ...input }; plan.attempts.push(attempt); return { attempt, created: true }; },
    createMergeVerification: async (input) => { plan.mergeVerifications.push(input); return { verification: input, created: true }; }
  };
}

test("Team dispatcher runs bounded production contracts and independently verifies the merge", async () => {
  const plan = teamPlan();
  const dependencies = harness(plan);
  const result = await executeAgentTeamPlan(plan.id, { idempotencyKey: "team-exec-test-001" }, {
    ...dependencies,
    workerExecutor: async ({ task }) => ({ status: "completed", returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema }, sourceArtifactIds: [], sourceSpanIds: ["LIT-1:p1"], claims: [{ statement: `Bounded ${task.taskKey}`, sourceRefs: ["LIT-1:p1"] }], unknowns: [], conflicts: [], returnHash: `sha256:${task.taskKey}`, contextManifestId: `CTX-${task.taskKey}`, sandboxIds: [`SBX-${task.taskKey}`] })
  });
  assert.equal(plan.handoffs.length, 2);
  assert.equal(plan.returns.length, 2);
  assert.equal(plan.attempts.length, 2);
  assert.equal(plan.mergeVerifications.length, 1);
  assert.equal(result.verification.status, "passed");
  assert.equal(result.plan.status, "completed");
});

test("Team dispatcher persists a partial verified merge for one failed Worker", async () => {
  const plan = teamPlan();
  const dependencies = harness(plan);
  const result = await executeAgentTeamPlan(plan.id, { idempotencyKey: "team-exec-partial-001" }, {
    ...dependencies,
    workerExecutor: async ({ task }) => {
      if (task.taskKey === "TASK-2") { const error = new Error("Extraction failed"); error.code = "TEAM_EXTRACTION_FAILED"; throw error; }
      return { status: "completed", returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema }, sourceSpanIds: ["LIT-1:p1"], claims: [{ statement: "Retrieved", sourceRefs: ["LIT-1:p1"] }], unknowns: [], conflicts: [], returnHash: "sha256:return-1" };
    }
  });
  assert.equal(result.verification.status, "limited");
  assert.equal(result.plan.status, "partial");
  assert.equal(plan.returns.find((returned) => returned.taskKey === "TASK-2").status, "failed");
});

test("Team cancellation is researcher-confirmed, append-only and aborts an active controller", async () => {
  const plan = teamPlan();
  const events = [];
  const result = await cancelAgentTeamPlan(plan.id, { reason: "Stop the Team Plan.", idempotencyKey: "team-cancel-1", researcherConfirmed: true }, {
    getPlan: async () => plan,
    createCancellation: async (input) => ({ cancellation: { id: "TCR-1", ...input }, created: true }),
    appendEvent: async (event) => { events.push(event); if (event.eventType === "cancelled") plan.status = "cancelled"; }
  });
  assert.deepEqual(events.map((event) => event.eventType), ["cancel-requested", "cancelled"]);
  assert.equal(result.plan.status, "cancelled");
});

test("Team cancellation aborts a currently running Worker and records a cancelled Return", async () => {
  const plan = teamPlan();
  plan.tasks = [plan.tasks[0]];
  plan.plan.tasks = plan.tasks;
  plan.plan.maxWorkers = 1;
  const dependencies = harness(plan);
  let workerStarted;
  const started = new Promise((resolve) => { workerStarted = resolve; });
  dependencies.workerExecutor = async ({ signal }) => new Promise((_resolve, reject) => {
    workerStarted();
    signal.addEventListener("abort", () => reject(Object.assign(new Error("cancelled"), { code: "TEAM_WORKER_CANCELLED" })), { once: true });
  });
  dependencies.createCancellation = async (input) => ({ cancellation: { id: "TCR-ACTIVE", ...input }, created: true });
  const executing = executeAgentTeamPlan(plan.id, { idempotencyKey: "team-active-execution" }, dependencies);
  await started;
  const cancellation = await cancelAgentTeamPlan(plan.id, { reason: "Stop the active Worker.", idempotencyKey: "team-active-cancel", researcherConfirmed: true }, dependencies);
  const result = await executing;
  assert.equal(cancellation.plan.status, "cancelled");
  assert.equal(result.results[0].status, "cancelled");
  assert.equal(plan.returns[0].status, "cancelled");
});

test("Team retry executes only the failed Task under a changed researcher strategy", async () => {
  const plan = teamPlan();
  plan.status = "partial";
  plan.returns.push({ id: "RET-FAILED", taskId: "TST-2", taskKey: "TASK-2", status: "failed", returnArtifact: { type: "team-chemistry-extraction-v1", schemaVersion: "team-chemistry-extraction-v1" }, sourceArtifactIds: [], sourceSpanIds: [], findings: [], unknowns: ["TEAM_EXTRACTION_FAILED"], conflicts: [], returnHash: "sha256:failed" });
  plan.attempts.push({ id: "ATT-1", taskId: "TST-2", attemptNumber: 1, status: "failed" });
  const dependencies = harness(plan);
  dependencies.createRetry = async (input) => { const decision = { id: "TRD-1", decisionHash: "sha256:retry", ...input }; plan.retryDecisions.push(decision); return { decision, created: true }; };
  const result = await retryAgentTeamTask(plan.id, { taskKey: "TASK-2", changedStrategy: "Use the exact reviewed Source Span.", revisedObjective: "Extract only LIT-1:p1", reason: "The first extraction lacked a usable source.", idempotencyKey: "team-retry-1", researcherConfirmed: true }, {
    ...dependencies,
    workerExecutor: async ({ task, revisedObjective }) => {
      assert.equal(task.taskKey, "TASK-2");
      assert.equal(revisedObjective, "Extract only LIT-1:p1");
      return { status: "completed", returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema }, sourceSpanIds: ["LIT-1:p1"], claims: [{ statement: "Extracted", sourceRefs: ["LIT-1:p1"] }], unknowns: [], conflicts: [], returnHash: "sha256:retry-return" };
    }
  });
  assert.equal(result.results.length, 1);
  assert.equal(plan.retryDecisions.length, 1);
  assert.equal(plan.attempts.at(-1).attemptNumber, 2);
});

import { mergeMultiAgentFindings } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  appendAgentTeamEvent,
  createAgentTeamHandoff,
  createAgentTeamReturn,
  getAgentTeamPlan
} from "../repositories/agent-team-repository.mjs";

function boundedConcurrency(value, max) {
  const count = Number(value || max);
  if (!Number.isInteger(count) || count < 1 || count > max) throw new Error("Team execution concurrency is invalid");
  return count;
}

export async function executeAgentTeamPlan(planId, payload = {}, dependencies = {}) {
  const plan = await (dependencies.getPlan || getAgentTeamPlan)(planId);
  const detail = await (dependencies.getRun || getAgentRun)(plan.runId);
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error("Team execution requires a researcher-approved planned Run");
    error.code = "TEAM_RUN_NOT_READY";
    throw error;
  }
  if (["completed", "failed", "blocked"].includes(plan.status)) return { plan, replayed: true };
  const workerExecutor = dependencies.workerExecutor;
  if (typeof workerExecutor !== "function") {
    const error = new Error("Multi-Agent Worker adapters are not connected");
    error.code = "TEAM_WORKER_ADAPTER_NOT_CONNECTED";
    throw error;
  }
  const tasks = plan.tasks.slice(0, Number(plan.plan.maxWorkers || plan.tasks.length));
  const maxWorkers = boundedConcurrency(Math.min(Number(plan.plan.maxWorkers || tasks.length), tasks.length || 1), tasks.length || 1);
  const idempotencyKey = String(payload.idempotencyKey || `team-execution:${plan.id}`).trim();
  await (dependencies.appendEvent || appendAgentTeamEvent)({ planId, runId: plan.runId, eventType: "running", payload: { taskCount: tasks.length, maxWorkers, planHash: plan.planHash }, createdBy: plan.supervisorAgentId, idempotencyKey: `${idempotencyKey}:running` });
  const results = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      const handoff = {
        handoffVersion: "multi-agent-handoff-v1",
        planHash: plan.planHash,
        taskId: task.taskId,
        fromAgentId: plan.supervisorAgentId,
        toRole: task.workerRole,
        objective: task.objective,
        inputArtifactIds: [],
        sourceSpanIds: task.inputRefs.filter((ref) => String(ref).includes(":p")),
        memoryIds: task.sharedMemoryIds,
        requiredOutputSchema: task.outputSchema,
        returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema }
      };
      handoff.handoffHash = `sha256:${Buffer.from(JSON.stringify(handoff)).toString("hex").slice(0, 64)}`;
      await (dependencies.createHandoff || createAgentTeamHandoff)({ planId, taskId: task.id, runId: plan.runId, handoff, handoffHash: handoff.handoffHash, createdBy: plan.supervisorAgentId, idempotencyKey: `${idempotencyKey}:handoff:${task.taskKey}` });
      try {
        const returned = await workerExecutor({ plan, task, run: detail.run });
        if (!returned?.returnArtifact?.type || returned.returnArtifact.schemaVersion !== task.outputSchema) throw new Error("Worker Return Artifact does not match the Task Schema");
        const result = await (dependencies.createReturn || createAgentTeamReturn)({ planId, taskId: task.id, runId: plan.runId, status: returned.status || "completed", returnArtifact: returned.returnArtifact, sourceArtifactIds: returned.sourceArtifactIds || [], sourceSpanIds: returned.sourceSpanIds || [], findings: returned.claims || [], unknowns: returned.unknowns || [], conflicts: returned.conflicts || [], returnHash: returned.returnHash || handoff.handoffHash, createdBy: task.workerRole, idempotencyKey: `${idempotencyKey}:return:${task.taskKey}` });
        results.push({ taskId: task.taskKey, status: result.returnRecord?.status || returned.status || "completed", claims: returned.claims || [], unknowns: returned.unknowns || [], conflicts: returned.conflicts || [] });
      } catch (error) {
        const result = await (dependencies.createReturn || createAgentTeamReturn)({ planId, taskId: task.id, runId: plan.runId, status: "failed", returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema }, sourceArtifactIds: [], sourceSpanIds: [], findings: [], unknowns: [error.code || "TEAM_WORKER_FAILED"], conflicts: [], returnHash: handoff.handoffHash, createdBy: task.workerRole, idempotencyKey: `${idempotencyKey}:failed-return:${task.taskKey}` });
        results.push({ taskId: task.taskKey, status: "failed", claims: [], unknowns: result.returnRecord?.unknowns || [], conflicts: [] });
      }
    }
  };
  await Promise.all(Array.from({ length: maxWorkers }, () => worker()));
  const merged = mergeMultiAgentFindings({ plan: plan.plan, findings: results.map((result) => ({ taskId: result.taskId, claims: result.claims, unknowns: result.unknowns, conflicts: result.conflicts, status: result.status })) });
  const failed = results.some((result) => result.status === "failed");
  const terminal = failed ? "partial" : merged.complete ? "completed" : "partial";
  await (dependencies.appendEvent || appendAgentTeamEvent)({ planId, runId: plan.runId, eventType: terminal, payload: { taskCount: tasks.length, returnedCount: results.length, mergeHash: merged.mergeHash }, payloadHash: merged.mergeHash, createdBy: plan.supervisorAgentId, idempotencyKey: `${idempotencyKey}:terminal` });
  return { plan: await (dependencies.getPlan || getAgentTeamPlan)(planId), merge: merged, results };
}

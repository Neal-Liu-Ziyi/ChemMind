import crypto from "node:crypto";
import { buildMultiAgentHandoff, mergeMultiAgentFindings, planMultiAgentTasks } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createAgentTeamHandoff,
  createAgentTeamPlan,
  createAgentTeamReturn,
  getAgentTeamPlan
} from "../repositories/agent-team-repository.mjs";

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

function assertRunReady(detail) {
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error("Multi-Agent Team operations require a researcher-approved planned Run");
    error.code = "TEAM_RUN_NOT_READY";
    throw error;
  }
}

function assertProductionTeamTask(task) {
  if (task.workerRole === "retrieval-worker" && task.outputSchema === "team-literature-retrieval-v1"
    && ["search-literature-v1", "get-source-span-v1"].every((toolId) => task.allowedTools.includes(toolId)) && task.maxToolCalls >= 2) return;
  if (task.workerRole === "chemistry-extractor" && task.outputSchema === "team-chemistry-extraction-v1"
    && task.allowedTools.length === 0 && task.maxToolCalls === 0 && task.inputRefs.length > 0
    && task.inputRefs.every((ref) => /^([^:]+):p([1-9]\d*)$/.test(ref))) return;
  const error = new Error("Team Task has no registered production Role/Schema/Tool contract");
  error.code = "TEAM_TASK_CONTRACT_NOT_REGISTERED";
  throw error;
}

export async function createRunTeamPlan(runId, payload, dependencies = {}) {
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  assertRunReady(detail);
  const plan = planMultiAgentTasks({
    ...payload,
    runId,
    informationCutoff: detail.run.informationCutoff
  });
  plan.tasks.forEach(assertProductionTeamTask);
  return (dependencies.createPlan || createAgentTeamPlan)({
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    supervisorAgentId: plan.supervisorAgentId,
    objective: plan.objective,
    plan,
    planHash: plan.planHash,
    createdBy: plan.supervisorAgentId,
    idempotencyKey: payload.idempotencyKey
  });
}

export async function createTeamHandoff(planId, payload, dependencies = {}) {
  const planRecord = await (dependencies.getPlan || getAgentTeamPlan)(planId);
  const task = planRecord.tasks.find((item) => item.taskKey === payload.taskKey);
  if (!task) throw new Error("Team Task not found");
  const handoff = buildMultiAgentHandoff({
    plan: planRecord.plan,
    task,
    sourceArtifactIds: payload.sourceArtifactIds,
    sourceSpanIds: payload.sourceSpanIds,
    memoryIds: payload.memoryIds,
    knownUnknowns: payload.knownUnknowns,
    conflicts: payload.conflicts,
    returnArtifact: payload.returnArtifact
  });
  if (payload.returnArtifact.type !== task.outputSchema || payload.returnArtifact.schemaVersion !== task.outputSchema) throw new Error("Team Handoff Return Artifact must match the exact Task Schema");
  return (dependencies.createHandoff || createAgentTeamHandoff)({
    planId,
    taskId: task.id,
    runId: planRecord.runId,
    handoff,
    handoffHash: handoff.handoffHash,
    createdBy: planRecord.supervisorAgentId,
    idempotencyKey: payload.idempotencyKey
  });
}

export async function createTeamReturn(planId, payload, dependencies = {}) {
  const planRecord = await (dependencies.getPlan || getAgentTeamPlan)(planId);
  const task = planRecord.tasks.find((item) => item.taskKey === payload.taskKey);
  if (!task) throw new Error("Team Task not found");
  const merged = mergeMultiAgentFindings({ plan: planRecord.plan, findings: [{ taskId: task.taskKey, sourceArtifactIds: payload.sourceArtifactIds, sourceSpanIds: payload.sourceSpanIds, claims: payload.claims, unknowns: payload.unknowns, conflicts: payload.conflicts, status: payload.status }] });
  const returnArtifact = payload.returnArtifact;
  if (!returnArtifact?.type || !returnArtifact.schemaVersion || returnArtifact.type !== task.outputSchema || returnArtifact.schemaVersion !== task.outputSchema) throw new Error("Typed Return Artifact must match the exact Task Schema");
  return (dependencies.createReturn || createAgentTeamReturn)({
    planId,
    taskId: task.id,
    runId: planRecord.runId,
    status: payload.status || "completed",
    returnArtifact,
    sourceArtifactIds: merged.findings[0].sourceArtifactIds,
    sourceSpanIds: merged.findings[0].sourceSpanIds,
    findings: merged.findings[0].claims,
    unknowns: merged.findings[0].unknowns,
    conflicts: merged.conflicts,
    returnHash: hash(merged),
    createdBy: task.workerRole,
    idempotencyKey: payload.idempotencyKey
  });
}

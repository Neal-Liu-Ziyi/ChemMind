import { buildContextBranchReturn, buildContextBranchTask, foldContextBranchReturn } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createContextBranchRecord,
  foldContextBranchRecord,
  getContextBranch,
  recordContextBranchReturn
} from "../repositories/context-branch-repository.mjs";

function requireConfirmation(payload) {
  if (payload?.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Context Branch lifecycle actions");
}

function assertSubset(requested, allowed, label) {
  const outside = requested.filter((id) => !allowed.includes(id));
  if (outside.length) throw new Error(`Context Branch ${label} references are outside the parent Manifest`);
}

export async function createRunContextBranch(runId, payload) {
  requireConfirmation(payload);
  const detail = await getAgentRun(runId);
  if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)) throw new Error("Terminal Run cannot create a Context Branch");
  const manifest = detail.contextManifests.find((item) => item.id === payload.parentContextManifestId);
  if (!manifest) throw new Error("Parent Context Manifest not found in this Run");
  const management = detail.contextManagementEvents.find((event) => event.contextManifestId === manifest.id);
  const decision = management?.itemIds.find((item) => item.id === payload.branchItemId && item.action === "branch");
  if (!decision) throw new Error("Context Controller did not authorize this item for branching");
  const inputRefs = [...new Set(payload.inputRefs || [])];
  const allowedSourceSpanIds = [...new Set(payload.allowedSourceSpanIds || [])];
  const allowedArtifactIds = [...new Set(payload.allowedArtifactIds || [])];
  const allowedMemoryIds = [...new Set(payload.allowedMemoryIds || [])];
  assertSubset(allowedSourceSpanIds, manifest.sourceSpanIds, "Source Span");
  assertSubset(allowedArtifactIds, manifest.artifactIds, "Artifact");
  assertSubset(allowedMemoryIds, manifest.memoryIds, "Memory");
  assertSubset(inputRefs, [...manifest.sourceSpanIds, ...manifest.artifactIds, ...manifest.memoryIds], "input");
  const task = buildContextBranchTask({
    runId,
    parentStepId: manifest.stepId,
    parentContextManifestId: manifest.id,
    branchItemId: payload.branchItemId,
    objective: payload.objective,
    inputRefs,
    allowedSourceSpanIds,
    allowedArtifactIds,
    allowedMemoryIds,
    maxTokens: Number(payload.maxTokens || 1200),
    maxToolCalls: Number(payload.maxToolCalls || 0),
    maxDurationSeconds: Number(payload.maxDurationSeconds || 60),
    outputSchema: "context-branch-return-v1",
    depth: 1
  });
  return createContextBranchRecord({
    runId,
    parentStepId: manifest.stepId,
    parentContextManifestId: manifest.id,
    branchItemId: payload.branchItemId,
    agentId: `${manifest.agentId}:branch:${payload.branchItemId}`.slice(0, 240),
    roleId: manifest.agentRole,
    objective: task.objective,
    task,
    taskHash: task.taskHash,
    idempotencyKey: String(payload.idempotencyKey || `${manifest.id}:${payload.branchItemId}`).trim(),
    createdBy: "harness"
  });
}

export async function returnRunContextBranch(branchId, payload) {
  requireConfirmation(payload);
  const branch = await getContextBranch(branchId);
  const returned = buildContextBranchReturn({
    task: branch.task,
    status: payload.status || "completed",
    summary: payload.summary,
    sourceSpanIds: payload.sourceSpanIds || [],
    artifactIds: payload.artifactIds || [],
    memoryIds: payload.memoryIds || [],
    findings: payload.findings || [],
    unknowns: payload.unknowns || [],
    conflicts: payload.conflicts || [],
    tokensUsed: Number(payload.tokensUsed || 0)
  });
  const record = await recordContextBranchReturn({
    branchId,
    returnArtifact: returned,
    returnHash: returned.returnHash,
    status: returned.status,
    verified: true,
    createdBy: "researcher"
  });
  return { branch: await getContextBranch(branchId), returnRecord: record };
}

export async function foldRunContextBranch(branchId, payload) {
  requireConfirmation(payload);
  const branch = await getContextBranch(branchId);
  if (!branch.returnRecord?.verified) throw new Error("Context Branch requires a verified Return before folding");
  const detail = await getAgentRun(branch.runId);
  const management = detail.contextManagementEvents.find((event) => event.contextManifestId === branch.parentContextManifestId);
  const snapshot = foldContextBranchReturn({
    branchId,
    branchReturn: branch.returnRecord.returnArtifact,
    preservationContractHash: management?.preservationContractHash || null
  });
  const fold = await foldContextBranchRecord({
    branchId,
    branchReturnId: branch.returnRecord.id,
    runId: branch.runId,
    parentContextManifestId: branch.parentContextManifestId,
    foldVersion: snapshot.foldVersion,
    snapshot,
    foldHash: snapshot.foldHash,
    preservationContractHash: snapshot.preservationContractHash,
    createdBy: "harness"
  });
  return { branch: await getContextBranch(branchId), fold };
}

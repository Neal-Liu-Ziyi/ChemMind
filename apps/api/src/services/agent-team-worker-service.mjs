import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import {
  LocalSandboxProvider,
  ProcessSandboxProvider,
  ResourceSecurityError,
  buildTypedHandoffContext,
  compileContextManifest,
  extractStructuredChemistry
} from "@auto-r/agent";
import { executeAgenticLexicalBranch } from "./agentic-retrieval-channel-service.mjs";
import { getApprovedBriefForRun } from "../repositories/agent-tool-repository.mjs";
import { persistContextManifest } from "../repositories/agent-context-repository.mjs";
import { createTeamWorkerStep, completeTeamWorkerStep } from "../repositories/agent-runtime-repository.mjs";
import { prepareWorkerMemoryContext } from "./memory-manifest-retrieval-service.mjs";
import { readLiteratureSourceSpan } from "./literature-service.mjs";
import { destroySandboxRecord, registerSandbox } from "../repositories/agent-security-repository.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

function sourceRefParts(sourceRef) {
  const match = String(sourceRef || "").match(/^([^:]+):p([1-9]\d*)$/);
  if (!match) throw new Error("Team chemistry extraction requires exact Document:pN Source Span references");
  return { documentId: match[1], pageNumber: Number(match[2]) };
}

function assertTask(task) {
  if (!["read-only", "draft-only"].includes(task.sideEffectLevel)) throw new Error("Team Worker side-effect level is unsupported");
  if (task.workerRole === "retrieval-worker") {
    if (task.outputSchema !== "team-literature-retrieval-v1" || !["search-literature-v1", "get-source-span-v1"].every((toolId) => task.allowedTools.includes(toolId)) || task.maxToolCalls < 2) throw new Error("Team Retrieval Worker contract is unavailable");
    return "retrieval";
  }
  if (task.workerRole === "chemistry-extractor") {
    if (task.outputSchema !== "team-chemistry-extraction-v1" || task.allowedTools.length || !task.inputRefs.length) throw new Error("Team Chemistry Worker contract is unavailable");
    task.inputRefs.forEach(sourceRefParts);
    return "chemistry";
  }
  throw new Error("No production Team Worker is registered for this Role and Schema");
}

async function executeRetrieval({ plan, task, run, signal, attemptNumber, objective, dependencies }) {
  const branchId = `team-${task.taskKey.toLowerCase()}-a${attemptNumber}`;
  const result = await (dependencies.executeLexical || executeAgenticLexicalBranch)({
    plan: { planHash: plan.planHash },
    planRecord: { id: plan.id, agentId: `${task.workerRole}-${plan.id}`, runStateVersion: run.stateVersion },
    branch: { branchId, channel: "lexical", workerRole: task.workerRole, objective, queryText: objective, maxToolCalls: task.maxToolCalls, maxTokens: task.maxTokens, maxDurationSeconds: task.maxDurationSeconds },
    run,
    signal,
    dependencies: {
      createBranchStep: dependencies.createStep || ((input) => createTeamWorkerStep({ ...input, teamPlanId: plan.id, teamTaskId: task.id, attemptNumber })),
      completeBranchStep: dependencies.completeStep || completeTeamWorkerStep
    }
  });
  const sourceSpanIds = [...new Set(result.candidates.flatMap((candidate) => candidate.sourceRefs || []))].sort();
  return {
    status: sourceSpanIds.length ? "completed" : "partial",
    returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema },
    sourceArtifactIds: [],
    sourceSpanIds,
    claims: result.candidates.map((candidate) => ({ type: "literature-source-candidate", candidateId: candidate.id, score: candidate.score, sourceRefs: candidate.sourceRefs || [] })),
    unknowns: sourceSpanIds.length ? [] : ["No source-grounded local literature result was returned."],
    conflicts: [],
    contextManifestId: result.contextManifestId || null,
    sandboxIds: result.sandboxIds || [],
    toolInvocationIds: result.toolInvocationIds || [],
    workerInvocationIds: [],
    returnHash: hash({ taskId: task.taskKey, sourceSpanIds, candidateIds: result.candidates.map((candidate) => candidate.id) })
  };
}

async function executeChemistry({ plan, task, run, signal, attemptNumber, objective, dependencies }) {
  const stepId = `STEP-${plan.id}-${task.taskKey}-a${attemptNumber}`;
  const agentId = `${task.workerRole}-${plan.id}-${task.taskKey}-a${attemptNumber}`;
  await (dependencies.createStep || createTeamWorkerStep)({ runId: run.id, stepId, workerRole: task.workerRole, objective, inputRefs: task.inputRefs, allowedTools: [], allowedSkills: task.allowedSkills, allowedSources: ["source-span"], informationCutoff: run.informationCutoff, budget: { maxToolCalls: 0, maxTokens: task.maxTokens, maxDurationSeconds: task.maxDurationSeconds }, outputSchema: task.outputSchema, sideEffectLevel: "draft-only", teamPlanId: plan.id, teamTaskId: task.id, attemptNumber });
  let status = "completed";
  let sandbox = null;
  const sandboxProvider = dependencies.sandboxProvider || new LocalSandboxProvider({ rootDir: process.env.AUTO_R_SANDBOX_ROOT || path.join(os.tmpdir(), "auto-r-sandboxes"), defaultQuota: { maxFileBytes: 200_000, maxTotalBytes: 1_000_000, maxFiles: 20 } });
  try {
    const brief = await (dependencies.getBrief || getApprovedBriefForRun)(run.id);
    const memoryContext = await (dependencies.prepareMemory || prepareWorkerMemoryContext)({ runId: run.id, stepId, agentId, roleId: task.workerRole, purpose: "team-chemistry-extraction", queryText: objective, idempotencyKey: `team-memory:${plan.id}:${task.taskKey}:a${attemptNumber}` });
    const handoff = buildTypedHandoffContext({ fromAgentId: plan.supervisorAgentId, toRole: task.workerRole, objective, sourceSpanIds: task.inputRefs, memoryIds: task.sharedMemoryIds, constraints: ["Use exact Source Spans only", "Unknown fields remain explicit", "No formal record write"], requiredOutputSchema: task.outputSchema });
    const context = await (dependencies.persistContext || persistContextManifest)(compileContextManifest({ run, brief: { id: brief.briefId, version: brief.briefVersion, researchMode: brief.researchMode, objective: brief.objective, scope: brief.scope, successCriteria: brief.successCriteria, safetyBoundaries: brief.safetyBoundaries, informationCutoff: brief.informationCutoff }, step: { id: stepId, objective, allowedTools: [], allowedSkills: task.allowedSkills, allowedWorkerCapabilities: [], allowedSources: ["source-span"], outputSchema: task.outputSchema, sideEffectLevel: "draft-only" }, roleId: task.workerRole, agentId, memoryItems: memoryContext.memoryItems, memoryManifestId: memoryContext.manifest.id, systemProceduralMemory: memoryContext.systemProceduralMemory || [], sourceSpanIds: task.inputRefs, handoffContext: handoff, executionKind: "worker", additionalContext: { teamTask: { planId: plan.id, taskId: task.id, attemptNumber } } }));
    sandbox = await sandboxProvider.provision({ runId: run.id, agentId, projectId: run.projectId, roleId: task.workerRole, inputRefs: task.inputRefs, quota: { maxFileBytes: 200_000, maxTotalBytes: 1_000_000, maxFiles: 20 } });
    await (dependencies.registerSandbox || registerSandbox)({ sandboxId: sandbox.sandboxId, runId: run.id, projectId: run.projectId, agentId, roleId: task.workerRole, providerType: "process", rootRef: `${run.id}/${agentId}`, resourcePolicy: { filesystem: "inputs-read-scratch-write-outputs-write", network: "deny", hostAccess: false, quota: sandbox.quota, isolation: "team-chemistry" } });
    await sandboxProvider.writeTaskModule(sandbox, "team-chemistry-request.mjs", "const request = JSON.parse(process.env.AUTO_R_TEAM_TASK || 'null'); if (!request) process.exit(2); process.stdout.write(JSON.stringify(request));\n");
    const processProvider = dependencies.processSandboxProvider || new ProcessSandboxProvider({ sandboxProvider });
    const processResult = await processProvider.execute({ sandbox, taskModule: path.join(sandbox.root, "scratch", "team-chemistry-request.mjs"), timeoutMs: Math.min(120_000, task.maxDurationSeconds * 1000), env: { AUTO_R_TEAM_TASK: JSON.stringify({ runId: run.id, taskId: task.id, sourceSpanIds: task.inputRefs }) }, signal });
    const request = JSON.parse(processResult.stdout.trim());
    if (request.runId !== run.id || request.taskId !== task.id || JSON.stringify(request.sourceSpanIds) !== JSON.stringify(task.inputRefs)) throw new ResourceSecurityError("Team Chemistry Sandbox binding mismatch", "TEAM_CHEMISTRY_SANDBOX_BINDING_MISMATCH");
    const claims = [];
    const unknowns = [];
    for (const sourceRef of task.inputRefs) {
      if (signal?.aborted) throw new ResourceSecurityError("Team Chemistry Worker cancelled", "TEAM_WORKER_CANCELLED");
      const parts = sourceRefParts(sourceRef);
      const loaded = await (dependencies.readSource || readLiteratureSourceSpan)(run.projectId, parts.documentId, parts.pageNumber);
      const extraction = await extractStructuredChemistry({ sourceSpan: loaded.sourceSpan });
      claims.push({ type: "structured-chemistry-extraction", sourceRefs: [sourceRef], documentTitle: extraction.documentTitle, pageNumber: extraction.pageNumber, completeness: extraction.completeness, conditions: extraction.conditions, unknowns: extraction.unknowns });
      unknowns.push(...extraction.unknowns.map((unknown) => `${sourceRef}: ${unknown}`));
    }
    return { status: "completed", returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema }, sourceArtifactIds: [], sourceSpanIds: [...task.inputRefs], claims, unknowns: [...new Set(unknowns)], conflicts: [], contextManifestId: context.id, sandboxIds: [sandbox.sandboxId], toolInvocationIds: [], workerInvocationIds: [], returnHash: hash({ taskId: task.taskKey, sourceSpanIds: task.inputRefs, claims }) };
  } catch (error) {
    status = signal?.aborted || error.code === "TEAM_WORKER_CANCELLED" ? "cancelled" : "failed";
    throw error;
  } finally {
    if (sandbox) {
      await sandboxProvider.destroy(sandbox).catch(() => {});
      await (dependencies.destroySandbox || destroySandboxRecord)(sandbox.sandboxId, "team-worker-complete").catch(() => {});
    }
    await (dependencies.completeStep || completeTeamWorkerStep)({ runId: run.id, stepId, status, verifiedState: { teamPlanId: plan.id, teamTaskId: task.id, attemptNumber } }).catch(() => {});
  }
}

export async function executeProductionTeamWorker({ plan, task, run, signal = null, attemptNumber = 1, revisedObjective = null }, dependencies = {}) {
  if (signal?.aborted) throw new ResourceSecurityError("Team Worker cancelled before execution", "TEAM_WORKER_CANCELLED");
  const adapter = assertTask(task);
  const objective = String(revisedObjective || task.objective).trim();
  if (!objective) throw new Error("Team Worker objective is required");
  if (adapter === "retrieval") return executeRetrieval({ plan, task, run, signal, attemptNumber, objective, dependencies });
  return executeChemistry({ plan, task, run, signal, attemptNumber, objective, dependencies });
}

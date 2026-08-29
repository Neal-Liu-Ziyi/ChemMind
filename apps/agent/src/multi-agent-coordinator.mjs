import crypto from "node:crypto";

export const MULTI_AGENT_PROTOCOL_VERSION = "multi-agent-protocol-v1";

const ROLES = new Set(["research-supervisor", "retrieval-worker", "chemistry-extractor", "verifier-auditor"]);

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export function planMultiAgentTasks({ runId, supervisorAgentId, objective, workers = [], maxWorkers = 4, sharedMemoryIds = [], informationCutoff }) {
  if (!runId || !supervisorAgentId || !objective || !Array.isArray(workers) || workers.length < 1 || workers.length > maxWorkers || !Number.isInteger(maxWorkers) || maxWorkers < 1 || maxWorkers > 8) throw new Error("Multi-Agent task plan is invalid");
  const seen = new Set();
  const tasks = workers.map((worker, index) => {
    if (!ROLES.has(worker.workerRole) || worker.workerRole === "research-supervisor" || !worker.objective || !worker.outputSchema || !Array.isArray(worker.inputRefs) || !Number.isInteger(worker.maxTokens) || worker.maxTokens < 128 || !Number.isInteger(worker.maxToolCalls) || worker.maxToolCalls < 0 || !Number.isInteger(worker.maxDurationSeconds) || worker.maxDurationSeconds < 1) throw new Error("Multi-Agent Worker Task is invalid");
    const taskId = worker.taskId || `TASK-${String(index + 1).padStart(2, "0")}`;
    if (seen.has(taskId)) throw new Error("Multi-Agent task IDs must be unique");
    seen.add(taskId);
    return { taskId, workerRole: worker.workerRole, objective: String(worker.objective).trim(), inputRefs: [...new Set(worker.inputRefs)].slice(0, 100), allowedTools: [...new Set(worker.allowedTools || [])].slice(0, 20), allowedSkills: [...new Set(worker.allowedSkills || [])].slice(0, 20), sharedMemoryIds: [...new Set(worker.sharedMemoryIds || [])].filter((id) => sharedMemoryIds.includes(id)).slice(0, 50), outputSchema: worker.outputSchema, maxTokens: worker.maxTokens, maxToolCalls: worker.maxToolCalls, maxDurationSeconds: worker.maxDurationSeconds, sideEffectLevel: worker.sideEffectLevel || "read-only", informationCutoff, status: "planned" };
  });
  const plan = { protocolVersion: MULTI_AGENT_PROTOCOL_VERSION, runId, supervisorAgentId, objective: String(objective).trim(), tasks, maxWorkers, sharedMemoryIds: [...new Set(sharedMemoryIds)].slice(0, 100), informationCutoff };
  return { ...plan, planHash: hash(plan) };
}

export function buildMultiAgentHandoff({ plan, task, sourceArtifactIds = [], sourceSpanIds = [], memoryIds = [], knownUnknowns = [], conflicts = [], returnArtifact }) {
  if (!plan?.planHash || !task?.taskId || task.status !== "planned" || !returnArtifact?.type || !returnArtifact?.schemaVersion) throw new Error("Multi-Agent Handoff binding is incomplete");
  const allowedMemory = new Set(task.sharedMemoryIds || []);
  const handoff = { handoffVersion: "multi-agent-handoff-v1", planHash: plan.planHash, taskId: task.taskId, fromAgentId: plan.supervisorAgentId, toRole: task.workerRole, objective: task.objective, inputArtifactIds: [...new Set(sourceArtifactIds)].slice(0, 100), sourceSpanIds: [...new Set(sourceSpanIds)].slice(0, 100), memoryIds: [...new Set(memoryIds)].filter((id) => allowedMemory.has(id)).slice(0, 50), knownUnknowns: [...new Set(knownUnknowns)].slice(0, 50), conflicts: [...new Set(conflicts)].slice(0, 50), requiredOutputSchema: task.outputSchema, returnArtifact: { type: returnArtifact.type, schemaVersion: returnArtifact.schemaVersion } };
  return { ...handoff, handoffHash: hash(handoff) };
}

export function mergeMultiAgentFindings({ plan, findings = [] }) {
  if (!plan?.planHash || !Array.isArray(findings) || findings.length > plan.tasks.length) throw new Error("Multi-Agent findings input is invalid");
  const seen = new Set();
  const merged = [];
  const conflicts = [];
  for (const finding of findings) {
    if (!finding?.taskId || seen.has(finding.taskId) || !plan.tasks.some((task) => task.taskId === finding.taskId)) throw new Error("Multi-Agent Finding task binding is invalid");
    seen.add(finding.taskId);
    merged.push({ taskId: finding.taskId, sourceArtifactIds: [...new Set(finding.sourceArtifactIds || [])], sourceSpanIds: [...new Set(finding.sourceSpanIds || [])], claims: Array.isArray(finding.claims) ? finding.claims.slice(0, 50) : [], unknowns: Array.isArray(finding.unknowns) ? finding.unknowns.slice(0, 50) : [], status: finding.status || "partial" });
    conflicts.push(...(finding.conflicts || []).slice(0, 50).map((conflict) => ({ taskId: finding.taskId, conflict })));
  }
  const result = { mergeVersion: "multi-agent-merge-v1", planHash: plan.planHash, findings: merged, conflicts, complete: merged.length === plan.tasks.length };
  return { ...result, mergeHash: hash(result) };
}

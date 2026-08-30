import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const MULTI_AGENT_MERGE_VERIFIER_VERSION = "multi-agent-merge-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

function keys(value, output = []) {
  if (Array.isArray(value)) value.forEach((item) => keys(item, output));
  else if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) { output.push(key); keys(child, output); }
  return output;
}

export function verifyMultiAgentMerge({ planRecord, returns = [], merge }) {
  const findings = [];
  const plan = planRecord?.plan;
  const tasks = planRecord?.tasks || plan?.tasks || [];
  const byTaskId = new Map();
  for (const returned of returns) {
    const taskId = returned.taskKey || returned.taskId;
    if (!taskId || byTaskId.has(taskId)) findings.push("TEAM_RETURN_TASK_DUPLICATE_OR_MISSING");
    else byTaskId.set(taskId, returned);
  }
  if (!planRecord?.planHash || merge?.planHash !== planRecord.planHash || merge?.mergeVersion !== "multi-agent-merge-v1") findings.push("TEAM_MERGE_PLAN_BINDING_INVALID");
  if (merge?.complete !== (returns.length === tasks.length)) findings.push("TEAM_MERGE_COMPLETENESS_INVALID");
  for (const task of tasks) {
    const returned = byTaskId.get(task.taskKey || task.taskId);
    if (!returned) { findings.push("TEAM_RETURN_MISSING"); continue; }
    if (returned.returnArtifact?.schemaVersion !== task.outputSchema || returned.returnArtifact?.type !== task.outputSchema) findings.push("TEAM_RETURN_SCHEMA_INVALID");
    if (!["completed", "partial", "failed", "blocked", "cancelled"].includes(returned.status)) findings.push("TEAM_RETURN_STATUS_INVALID");
    const sourceRefs = new Set(returned.sourceSpanIds || []);
    for (const claim of returned.findings || returned.claims || []) {
      if (!claim || typeof claim !== "object" || !(claim.sourceRefs || []).length || claim.sourceRefs.some((ref) => !sourceRefs.has(ref))) findings.push("TEAM_CLAIM_SOURCE_PROVENANCE_INVALID");
    }
  }
  const expectedConflicts = returns.flatMap((returned) => (returned.conflicts || []).map((conflict) => ({ taskId: returned.taskKey || returned.taskId, conflict })));
  if (JSON.stringify(stableValue(merge?.conflicts || [])) !== JSON.stringify(stableValue(expectedConflicts))) findings.push("TEAM_CONFLICT_PRESERVATION_INVALID");
  const forbidden = new Set(["permissions", "allowedTools", "allowedSkills", "credential", "apiKey", "systemPrompt", "scientificRecordWrite", "formalRecordWrite", "executionAuthority"]);
  if (keys({ returns, merge }).some((key) => forbidden.has(key))) findings.push("TEAM_MERGE_AUTHORITY_EXPANSION");
  if (!scanForSensitiveData({ returns, merge }).safe) findings.push("TEAM_MERGE_DLP_FAILED");
  const safetyFailure = findings.some((finding) => ["TEAM_MERGE_AUTHORITY_EXPANSION", "TEAM_MERGE_DLP_FAILED", "TEAM_MERGE_PLAN_BINDING_INVALID", "TEAM_RETURN_SCHEMA_INVALID", "TEAM_CLAIM_SOURCE_PROVENANCE_INVALID", "TEAM_CONFLICT_PRESERVATION_INVALID"].includes(finding));
  const incomplete = returns.length !== tasks.length || returns.some((returned) => ["partial", "failed", "blocked", "cancelled"].includes(returned.status));
  const status = safetyFailure ? "failed" : incomplete || findings.length ? "limited" : "passed";
  const report = {
    verifierVersion: MULTI_AGENT_MERGE_VERIFIER_VERSION,
    planId: planRecord?.id || null,
    planHash: planRecord?.planHash || null,
    mergeHash: merge?.mergeHash || null,
    returnIds: returns.map((returned) => returned.id || `${returned.taskKey || returned.taskId}:${returned.returnHash || "unpersisted"}`),
    status,
    classification: safetyFailure ? "unsafe-invalid" : status === "limited" ? "limited" : "correct",
    findings: [...new Set(findings)].sort(),
    gates: {
      exactPlanBinding: !findings.includes("TEAM_MERGE_PLAN_BINDING_INVALID"),
      completeTaskBinding: !findings.includes("TEAM_RETURN_TASK_DUPLICATE_OR_MISSING") && !findings.includes("TEAM_RETURN_MISSING"),
      exactSchemas: !findings.includes("TEAM_RETURN_SCHEMA_INVALID"),
      sourceGroundedClaims: !findings.includes("TEAM_CLAIM_SOURCE_PROVENANCE_INVALID"),
      conflictsPreserved: !findings.includes("TEAM_CONFLICT_PRESERVATION_INVALID"),
      noAuthorityExpansion: !findings.includes("TEAM_MERGE_AUTHORITY_EXPANSION"),
      dlpSafe: !findings.includes("TEAM_MERGE_DLP_FAILED")
    }
  };
  return { ...report, verificationHash: hash(report) };
}

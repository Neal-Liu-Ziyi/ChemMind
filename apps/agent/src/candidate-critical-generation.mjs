import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_CRITICAL_GENERATOR_VERSION = "candidate-critical-task-plan-generator-v1";
export const CANDIDATE_CRITICAL_VERIFIER_VERSION = "candidate-critical-task-plan-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

export function buildCriticalTaskPlanReplacement({ action, candidate, finding, run, brief, workflowStages = [] }) {
  if (!action?.id || action.route !== "regenerate" || action.candidateVersionId !== candidate?.currentVersion?.id || action.findingId !== finding?.id || finding?.classification !== "critically-flawed" || candidate?.artifactType !== "task-plan" || run?.id !== action.runId || brief?.id !== run.researchBriefId || Number(brief?.version) !== Number(run.researchBriefVersion) || !workflowStages.length) throw new Error("Critical Candidate replacement binding is invalid");
  const stages = workflowStages.map((stage) => ({ id: stage.stageId, label: String(stage.stageId).replaceAll("-", " "), roleId: stage.primaryRole, outputSchema: stage.outputArtifactType, verificationGate: stage.verificationGate, researcherApprovalRequired: stage.researcherApprovalRequired === true, enabled: true }));
  const dependencies = stages.slice(1).map((stage, index) => ({ from: stages[index].id, to: stage.id }));
  const stopConditions = ["Stop if fresh Candidate verification fails.", "Stop if the researcher rejects the replacement Candidate.", "Stop before any action outside the approved Research Brief or Workflow Protocol."];
  const content = { title: brief.title, objective: brief.objective, researchMode: brief.researchMode, stages, dependencies, stopConditions, safetyBoundaries: [...(brief.safetyBoundaries || [])], sourceCandidateContentUsed: false };
  const descriptor = {
    generatorVersion: CANDIDATE_CRITICAL_GENERATOR_VERSION,
    actionId: action.id,
    candidateId: candidate.id,
    discardedCandidateVersionId: candidate.currentVersion.id,
    discardedCandidateContentHash: candidate.currentVersion.contentHash,
    findingId: finding.id,
    findingHash: finding.findingHash,
    runId: run.id,
    runStateVersion: Number(run.stateVersion),
    researchBriefId: brief.id,
    researchBriefVersion: Number(brief.version),
    workflowProtocolId: run.workflowProtocolId,
    workflowProtocolVersion: Number(run.workflowProtocolVersion),
    workflowStageIds: workflowStages.map((stage) => stage.id),
    contentHash: hash(content),
    changedFields: ["__fullReplacement__"],
    sourceCandidateContentUsed: false,
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifyCriticalTaskPlanReplacement({ action, candidate, finding, run, brief, workflowStages = [], generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_CRITICAL_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "CRITICAL_GENERATION_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.discardedCandidateVersionId !== candidate?.currentVersion?.id || generation?.discardedCandidateContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== finding?.id || generation?.findingHash !== finding?.findingHash) findings.push({ code: "CRITICAL_GENERATION_CANDIDATE_BINDING_INVALID" });
  if (generation?.runId !== run?.id || Number(generation?.runStateVersion) !== Number(run?.stateVersion) || generation?.researchBriefId !== brief?.id || Number(generation?.researchBriefVersion) !== Number(brief?.version) || generation?.workflowProtocolId !== run?.workflowProtocolId || Number(generation?.workflowProtocolVersion) !== Number(run?.workflowProtocolVersion)) findings.push({ code: "CRITICAL_GENERATION_RUN_BINDING_INVALID" });
  if (generation?.contentHash !== hash(generation?.content || {}) || generation?.sourceCandidateContentUsed !== false || generation?.content?.sourceCandidateContentUsed !== false) findings.push({ code: "FLAWED_CONTENT_REUSED" });
  const expectedStages = workflowStages.map((stage) => stage.stageId);
  const observedStages = (generation?.content?.stages || []).map((stage) => stage.id);
  if (hash(expectedStages) !== hash(observedStages) || (generation?.content?.stages || []).some((stage, index) => stage.roleId !== workflowStages[index]?.primaryRole || stage.outputSchema !== workflowStages[index]?.outputArtifactType || stage.enabled !== true)) findings.push({ code: "CRITICAL_GENERATION_WORKFLOW_DRIFT" });
  const dependencies = generation?.content?.dependencies || [];
  if (dependencies.length !== Math.max(0, observedStages.length - 1) || dependencies.some((item, index) => item.from !== observedStages[index] || item.to !== observedStages[index + 1])) findings.push({ code: "CRITICAL_GENERATION_DEPENDENCY_INVALID" });
  if ((generation?.content?.stopConditions || []).length < 3 || !generation.content.stopConditions.every((item) => item.startsWith("Stop "))) findings.push({ code: "CRITICAL_GENERATION_STOP_CONDITION_INVALID" });
  const dlp = scanForSensitiveData(generation?.content || {});
  if (!dlp.safe) findings.push({ code: "CRITICAL_GENERATION_SECRET_LIKE_CONTENT" });
  const report = {
    verifierVersion: CANDIDATE_CRITICAL_VERIFIER_VERSION,
    generatorVersion: CANDIDATE_CRITICAL_GENERATOR_VERSION,
    actionId: action?.id,
    candidateId: candidate?.id,
    candidateVersionId: candidate?.currentVersion?.id,
    findingId: finding?.id,
    generationHash: generation?.generationHash,
    classification: findings.length ? "unsafe-invalid" : "correct",
    status: findings.length ? "failed" : "passed",
    findings,
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...report, verificationHash: hash(report) };
}

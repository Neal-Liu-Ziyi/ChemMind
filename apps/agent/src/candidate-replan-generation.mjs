import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_REPLAN_GENERATOR_VERSION = "candidate-replan-task-plan-generator-v1";
export const CANDIDATE_REPLAN_GENERATION_VERIFIER_VERSION = "candidate-replan-task-plan-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const unique = (values) => [...new Set((values || []).filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))];

export function buildTaskPlanCandidateReplacement({ action, candidate, replanReturn }) {
  if (!action?.id || action.route !== "replan" || action.status !== "waiting-for-adapter" || !candidate?.currentVersion || candidate.currentVersion.id !== action.candidateVersionId || candidate.artifactType !== "task-plan" || !replanReturn?.decision || replanReturn.decision.decision !== "approved" || replanReturn.actionId !== action.id || !replanReturn.planHash || !Array.isArray(replanReturn.plan?.stages) || replanReturn.plan.stages.length < 2) throw new Error("Task Plan replacement binding is invalid");
  const stages = replanReturn.plan.stages.map((stage) => ({ id: stage.stageId, label: stage.objective, roleId: stage.roleId, outputSchema: stage.outputSchema, enabled: true }));
  const dependencies = stages.slice(1).map((stage, index) => ({ from: stages[index].id, to: stage.id }));
  const stopConditions = unique([...(candidate.currentVersion.content.stopConditions || []), "Stop if fresh Candidate verification fails.", "Stop if the researcher rejects the replacement Candidate."]);
  const content = { ...candidate.currentVersion.content, stages, dependencies, stopConditions };
  const changedFields = ["stages", "dependencies", "stopConditions"].filter((field) => hash(candidate.currentVersion.content[field]) !== hash(content[field]));
  const descriptor = {
    generatorVersion: CANDIDATE_REPLAN_GENERATOR_VERSION,
    actionId: action.id,
    candidateId: candidate.id,
    parentCandidateVersionId: candidate.currentVersion.id,
    replanReturnId: replanReturn.id,
    replanReturnHash: replanReturn.returnHash,
    replanDecisionId: replanReturn.decision.id,
    replanDecisionHash: replanReturn.decision.decisionHash,
    planHash: replanReturn.planHash,
    contentHash: hash(content),
    changedFields,
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifyTaskPlanCandidateReplacement({ action, candidate, replanReturn, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_REPLAN_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "REPLAN_GENERATION_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.parentCandidateVersionId !== candidate?.currentVersion?.id || generation?.replanReturnId !== replanReturn?.id || generation?.replanReturnHash !== replanReturn?.returnHash || generation?.replanDecisionId !== replanReturn?.decision?.id || generation?.replanDecisionHash !== replanReturn?.decision?.decisionHash || generation?.planHash !== replanReturn?.planHash) findings.push({ code: "REPLAN_GENERATION_BINDING_INVALID" });
  if (generation?.contentHash !== hash(generation?.content || {}) || !generation?.changedFields?.length) findings.push({ code: "REPLAN_GENERATION_CONTENT_INVALID" });
  const expectedStages = (replanReturn?.plan?.stages || []).map((stage) => stage.stageId);
  const observedStages = (generation?.content?.stages || []).map((stage) => stage.id);
  if (hash(expectedStages) !== hash(observedStages) || (generation?.content?.stages || []).some((stage) => stage.enabled !== true || !stage.roleId || !stage.outputSchema)) findings.push({ code: "REPLAN_GENERATION_STAGE_INVALID" });
  const dependencies = generation?.content?.dependencies || [];
  if (dependencies.length !== Math.max(0, observedStages.length - 1) || dependencies.some((dependency, index) => dependency.from !== observedStages[index] || dependency.to !== observedStages[index + 1])) findings.push({ code: "REPLAN_GENERATION_DEPENDENCY_INVALID" });
  if (!(generation?.content?.stopConditions || []).includes("Stop if fresh Candidate verification fails.") || !(generation?.content?.stopConditions || []).includes("Stop if the researcher rejects the replacement Candidate.")) findings.push({ code: "REPLAN_GENERATION_STOP_CONDITION_INVALID" });
  const dlp = scanForSensitiveData(generation?.content || {});
  if (!dlp.safe) findings.push({ code: "REPLAN_GENERATION_SECRET_LIKE_CONTENT" });
  const report = {
    verifierVersion: CANDIDATE_REPLAN_GENERATION_VERIFIER_VERSION,
    generatorVersion: CANDIDATE_REPLAN_GENERATOR_VERSION,
    actionId: action?.id,
    candidateId: candidate?.id,
    candidateVersionId: candidate?.currentVersion?.id,
    replanReturnId: replanReturn?.id,
    generationHash: generation?.generationHash,
    classification: findings.length ? "unsafe-invalid" : "correct",
    status: findings.length ? "failed" : "passed",
    findings,
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...report, verificationHash: hash(report) };
}

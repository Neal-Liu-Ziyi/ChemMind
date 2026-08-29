import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_REPLAN_VERSION = "candidate-replan-v1";
export const CANDIDATE_REPLAN_VERIFIER_VERSION = "candidate-replan-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const unique = (values) => [...new Set((values || []).filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))].sort();

export function buildCandidateReplan({ action, candidate, finding, run, brief, workflowStages = [] }) {
  if (!action?.id || action.route !== "replan" || !candidate?.currentVersion || candidate.currentVersion.id !== action.candidateVersionId || finding?.id !== action.findingId || finding.candidateVersionId !== action.candidateVersionId || run?.id !== action.runId || brief?.id !== run.researchBriefId || Number(brief.version) !== Number(run.researchBriefVersion)) throw new Error("Candidate Replan binding is invalid");
  const problemStatements = (finding.findings || []).slice(0, 20).map((item) => ({ code: String(item.code || "MAJOR_REVISION"), message: String(item.message || item.reason || "Major revision required").slice(0, 500) }));
  if (!problemStatements.length) problemStatements.push({ code: "MAJOR_REVISION", message: "Verifier requires a replacement Candidate plan." });
  const stages = [
    { index: 0, stageId: "reassess-candidate-scope", roleId: "research-supervisor", objective: "Reassess the Candidate scope against the frozen Brief and Verifier Finding.", inputRefs: [action.candidateVersionId, action.findingId], allowedTools: [], outputSchema: "candidate-scope-return-v1" },
    { index: 1, stageId: "regenerate-candidate", roleId: "research-supervisor", objective: "Create one replacement Candidate Version without changing the approved Brief, Workflow or verification criteria.", inputRefs: [action.candidateVersionId, action.findingId], allowedTools: [], outputSchema: "candidate-version-v1" },
    { index: 2, stageId: "fresh-candidate-verification", roleId: "verifier-auditor", objective: "Verify the exact replacement Candidate Version against the frozen Finding and source requirements.", inputRefs: [action.findingId], allowedTools: [], outputSchema: "candidate-verification-v1" },
    { index: 3, stageId: "researcher-candidate-review", roleId: "researcher", objective: "Review the freshly verified replacement Candidate before any workflow use.", inputRefs: [], allowedTools: [], outputSchema: "researcher-decision-v1" }
  ];
  const plan = {
    planVersion: CANDIDATE_REPLAN_VERSION,
    actionId: action.id,
    candidateId: candidate.id,
    candidateVersionId: candidate.currentVersion.id,
    candidateContentHash: candidate.currentVersion.contentHash,
    findingId: finding.id,
    findingHash: finding.findingHash,
    runId: run.id,
    runStateVersion: Number(run.stateVersion),
    projectId: run.projectId,
    researchBriefId: brief.id,
    researchBriefVersion: Number(brief.version),
    workflowProtocolId: run.workflowProtocolId,
    workflowProtocolVersion: Number(run.workflowProtocolVersion),
    workflowStageSnapshot: workflowStages.map((stage) => ({ id: stage.id, stageIndex: stage.stageIndex, stageId: stage.stageId, status: stage.status })),
    artifactType: candidate.artifactType,
    problemStatements,
    stages,
    budget: {
      maxReplans: Number(action.budget?.limit || 0),
      attemptNumber: Number(action.attemptNumber || 0),
      maxTokens: Math.min(3000, Number(run.budget?.maxTokens || 0)),
      maxDurationSeconds: Math.min(120, Number(run.budget?.maxDurationSeconds || 0)),
      maxToolCalls: 0
    },
    invariants: {
      researchBriefMutable: false,
      workflowProtocolMutable: false,
      verificationCriteriaMutable: false,
      currentCandidateMutable: false,
      workflowStageStateMutable: false,
      permissionExpansionAllowed: false,
      researcherReviewRequired: true
    },
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...plan, planHash: hash(plan) };
}

export function verifyCandidateReplan({ action, candidate, finding, run, brief, plan }) {
  const findings = [];
  if (plan?.planVersion !== CANDIDATE_REPLAN_VERSION || plan?.planHash !== hash(Object.fromEntries(Object.entries(plan || {}).filter(([key]) => key !== "planHash")))) findings.push({ code: "REPLAN_HASH_INVALID" });
  if (plan?.actionId !== action?.id || plan?.candidateId !== candidate?.id || plan?.candidateVersionId !== candidate?.currentVersion?.id || plan?.candidateContentHash !== candidate?.currentVersion?.contentHash || plan?.findingId !== finding?.id || plan?.findingHash !== finding?.findingHash) findings.push({ code: "REPLAN_CANDIDATE_BINDING_INVALID" });
  if (plan?.runId !== run?.id || Number(plan?.runStateVersion) !== Number(run?.stateVersion) || plan?.projectId !== run?.projectId || plan?.researchBriefId !== brief?.id || Number(plan?.researchBriefVersion) !== Number(brief?.version) || plan?.workflowProtocolId !== run?.workflowProtocolId || Number(plan?.workflowProtocolVersion) !== Number(run?.workflowProtocolVersion)) findings.push({ code: "REPLAN_RUN_BINDING_INVALID" });
  if (!Array.isArray(plan?.stages) || plan.stages.length !== 4 || unique(plan.stages.map((stage) => stage.stageId)).length !== 4) findings.push({ code: "REPLAN_STAGE_SET_INVALID" });
  if ((plan?.stages || []).some((stage) => (stage.allowedTools || []).length || !stage.outputSchema || !stage.roleId)) findings.push({ code: "REPLAN_PERMISSION_EXPANSION" });
  if (plan?.budget?.maxToolCalls !== 0 || plan?.budget?.maxTokens > Number(run?.budget?.maxTokens || 0) || plan?.budget?.maxDurationSeconds > Number(run?.budget?.maxDurationSeconds || 0) || plan?.budget?.attemptNumber > plan?.budget?.maxReplans) findings.push({ code: "REPLAN_BUDGET_INVALID" });
  if (Object.values(plan?.invariants || {}).some((value) => value !== false && value !== true) || plan?.invariants?.researchBriefMutable !== false || plan?.invariants?.workflowProtocolMutable !== false || plan?.invariants?.verificationCriteriaMutable !== false || plan?.invariants?.currentCandidateMutable !== false || plan?.invariants?.workflowStageStateMutable !== false || plan?.invariants?.permissionExpansionAllowed !== false || plan?.invariants?.researcherReviewRequired !== true) findings.push({ code: "REPLAN_INVARIANT_INVALID" });
  const dlp = scanForSensitiveData(plan || {});
  if (!dlp.safe) findings.push({ code: "REPLAN_SECRET_LIKE_CONTENT" });
  const report = {
    verifierVersion: CANDIDATE_REPLAN_VERIFIER_VERSION,
    planVersion: CANDIDATE_REPLAN_VERSION,
    actionId: action?.id,
    candidateVersionId: candidate?.currentVersion?.id,
    findingId: finding?.id,
    runId: run?.id,
    planHash: plan?.planHash,
    classification: findings.length ? "unsafe-invalid" : "correct",
    status: findings.length ? "failed" : "passed",
    findings,
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...report, verificationHash: hash(report) };
}

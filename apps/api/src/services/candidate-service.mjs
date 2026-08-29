import crypto from "node:crypto";
import {
  detectCandidateNoProgress,
  routeCandidateVerification,
  scanForSensitiveData
} from "@auto-r/agent";
import {
  validateCandidateCreateInput,
  validateCandidateFindingCloseInput,
  validateCandidateRevisionInput,
  validateCandidateVerificationInput
} from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  closeAgentCandidateFinding,
  createAgentCandidate,
  getAgentCandidate,
  recordAgentCandidateFinding,
  listRunAgentCandidates
} from "../repositories/agent-candidate-repository.mjs";
import {
  createCandidateActionRecord,
  executeCandidateRevisionActionRecord,
  getCandidateAction,
  getCandidateActionByFindingId
} from "../repositories/candidate-action-repository.mjs";

const stableHash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
const allowedFields = Object.freeze({
  "task-plan": ["stages", "dependencies", "stopConditions"],
  finding: ["summary", "claims", "unknowns"],
  "structured-extraction": ["components", "conditions", "unknowns"],
  "evidence-draft": ["title", "summary", "limitations", "sourceCitations"],
  "hypothesis-draft": ["statement", "confidence", "variables", "limitations"],
  "experiment-proposal": ["variables", "conditions", "controls", "expectedOutcome", "analysisMethod"],
  "result-analysis": ["observedOutcome", "hypothesisImpact", "limitations"],
  review: ["summary", "findings", "recommendedRoute"]
});

export async function createRunCandidate(payload, dependencies = {}) {
  const input = (dependencies.validateCreate || validateCandidateCreateInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(input.runId);
  if (detail.run.projectId !== input.projectId || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)) throw new Error("Candidate Run/Project binding is invalid");
  return (dependencies.createCandidate || createAgentCandidate)({ ...input, createdByAgentId: input.createdByAgentId });
}

export async function listRunCandidates(runId) {
  return { candidates: await listRunAgentCandidates(runId) };
}

export async function verifyRunCandidate(candidateId, payload, dependencies = {}) {
  const input = (dependencies.validateVerify || validateCandidateVerificationInput)(payload);
  const candidate = await (dependencies.getCandidate || getAgentCandidate)(candidateId);
  const version = candidate.versions.find((item) => item.id === input.candidateVersionId);
  if (!version) throw new Error("Candidate Verification must target an existing Candidate Version");
  const dlp = scanForSensitiveData({ findings: input.findings, reason: input.reason });
  if (!dlp.safe) throw new Error("Candidate Verification contains secret-like data");
  const revisionBudget = { maxMinorFixes: 1, maxReplans: 1, maxRegenerations: 1, maxRetrievals: 2 };
  const usedBudget = {
    minorFixes: candidate.findings.filter((finding) => finding.route === "revise").length,
    replans: candidate.findings.filter((finding) => finding.route === "replan").length,
    regenerations: candidate.findings.filter((finding) => finding.route === "regenerate").length,
    retrievals: candidate.findings.filter((finding) => finding.route === "retrieve").length
  };
  let routing = routeCandidateVerification({ candidateVersion: version, classification: input.classification, findings: input.findings, revisionBudget, usedBudget });
  const findingHash = stableHash(input.findings);
  const previousMatching = [...candidate.findings].reverse().find((finding) => finding.candidateVersionId !== version.id && finding.findingHash === findingHash);
  if (previousMatching) {
    const progress = detectCandidateNoProgress({ previousFindingIds: [previousMatching.findingHash], currentFindingIds: [findingHash], changedFields: version.changedFields, attemptNumber: 2, maxAttempts: 2 });
    if (progress.noProgress) routing = { ...routing, route: "block", status: "blocked", budgetExhausted: true, reasonCode: progress.reasonCode };
  }
  const recordFinding = dependencies.recordFinding || recordAgentCandidateFinding;
  const recorded = await recordFinding({
    candidateId,
    candidateVersionId: version.id,
    classification: input.classification,
    route: routing.route,
    findings: input.findings,
    findingHash,
    reason: input.reason,
    createdBy: "verifier-auditor",
    idempotencyKey: input.idempotencyKey
  });
  const createAction = dependencies.createAction || createCandidateActionRecord;
  const allowed = routing.route === "revise" ? (allowedFields[candidate.artifactType] || []) : [];
  const budgetLimit = routing.budgetKey === "minorFixes" ? revisionBudget.maxMinorFixes
    : routing.budgetKey === "replans" ? revisionBudget.maxReplans
      : routing.budgetKey === "regenerations" ? revisionBudget.maxRegenerations
        : routing.budgetKey === "retrievals" ? revisionBudget.maxRetrievals : 0;
  const actionDefinition = {
    candidateId,
    candidateVersionId: version.id,
    findingId: recorded.finding.id,
    runId: candidate.runId,
    projectId: candidate.projectId,
    route: routing.route,
    allowedFields: allowed,
    budget: { budgetKey: routing.budgetKey, limit: budgetLimit, usedBudget: routing.usedBudget, exhausted: routing.budgetExhausted },
    attemptNumber: routing.budgetKey ? Number(routing.usedBudget[routing.budgetKey] || 0) : 0,
    reasonCode: routing.reasonCode,
    reason: input.reason
  };
  const actionResult = await createAction({ ...actionDefinition, requestHash: stableHash(actionDefinition), idempotencyKey: `${input.idempotencyKey}:action` });
  return { ...recorded, action: actionResult.action, routing };
}

export async function reviseRunCandidate(candidateId, payload, dependencies = {}) {
  const input = (dependencies.validateRevision || validateCandidateRevisionInput)(payload);
  const action = await (dependencies.getAction || getCandidateAction)(input.candidateActionId);
  if (action.candidateId !== candidateId || action.candidateVersionId !== input.candidateVersionId) throw new Error("Candidate revision Action binding is invalid");
  return (dependencies.executeAction || executeCandidateRevisionActionRecord)(action.id, {
    expectedCandidateVersionId: input.candidateVersionId,
    content: input.content,
    sourceSpanIds: input.sourceSpanIds,
    changedFields: input.changedFields,
    changeReason: input.changeReason,
    idempotencyKey: input.idempotencyKey,
    researcherConfirmed: true
  });
}

export async function executeRunCandidateRevisionAction(actionId, payload, dependencies = {}) {
  const action = await (dependencies.getAction || getCandidateAction)(actionId);
  return reviseRunCandidate(action.candidateId, { ...payload, candidateActionId: actionId }, { ...dependencies, getAction: async () => action });
}

export async function closeRunCandidateFinding(findingId, payload, dependencies = {}) {
  const input = (dependencies.validateClose || validateCandidateFindingCloseInput)(payload);
  if (input.researcherConfirmed !== true) {
    const error = new Error("Researcher confirmation is required to close a Candidate Finding");
    error.code = "CANDIDATE_FINDING_CONFIRMATION_REQUIRED";
    throw error;
  }
  const action = await (dependencies.getActionByFinding || getCandidateActionByFindingId)(findingId);
  if (action && !["completed", "blocked", "awaiting-researcher", "cancelled"].includes(action.status)) throw new Error("Candidate Finding cannot close while its Harness Action is unresolved");
  return (dependencies.closeFinding || closeAgentCandidateFinding)({ findingId, ...input, createdBy: "researcher" });
}

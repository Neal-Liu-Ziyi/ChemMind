import crypto from "node:crypto";
import {
  routeCandidateVerification,
  validateCandidateRevision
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
  createAgentCandidateRevision,
  getAgentCandidate,
  recordAgentCandidateFinding,
  listRunAgentCandidates
} from "../repositories/agent-candidate-repository.mjs";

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
  const usedBudget = {
    minorFixes: candidate.findings.filter((finding) => finding.route === "revise").length,
    replans: candidate.findings.filter((finding) => finding.route === "replan").length,
    regenerations: candidate.findings.filter((finding) => finding.route === "regenerate").length,
    retrievals: candidate.findings.filter((finding) => finding.route === "retrieve").length
  };
  const routing = routeCandidateVerification({ candidateVersion: version, classification: input.classification, findings: input.findings, usedBudget });
  const recordFinding = dependencies.recordFinding || recordAgentCandidateFinding;
  return recordFinding({
    candidateId,
    candidateVersionId: version.id,
    classification: input.classification,
    route: routing.route,
    findings: input.findings,
    findingHash: stableHash(input.findings),
    reason: input.reason,
    createdBy: "verifier-auditor",
    idempotencyKey: input.idempotencyKey
  });
}

export async function reviseRunCandidate(candidateId, payload, dependencies = {}) {
  const input = (dependencies.validateRevision || validateCandidateRevisionInput)(payload);
  const candidate = await (dependencies.getCandidate || getAgentCandidate)(candidateId);
  const previous = candidate.currentVersion;
  if (!previous || previous.id !== input.candidateVersionId) throw new Error("Candidate revision must target the current Candidate Version");
  const permitted = allowedFields[candidate.artifactType] || [];
  const forbidden = input.changedFields.filter((field) => !permitted.includes(field));
  if (forbidden.length) {
    const error = new Error("Candidate revision changes a field not permitted for this artifact type");
    error.code = "CANDIDATE_REVISION_FIELD_FORBIDDEN";
    error.details = { forbidden, artifactType: candidate.artifactType };
    throw error;
  }
  const openFindingIds = candidate.openFindings.map((finding) => finding.id);
  if (openFindingIds.length && !input.verifierFindingIds.length) throw new Error("Candidate revision must bind its open Verifier Findings");
  const result = await (dependencies.createRevision || createAgentCandidateRevision)({
    candidateId,
    stepId: input.stepId || previous.stepId,
    content: input.content,
    sourceSpanIds: input.sourceSpanIds,
    changedFields: input.changedFields,
    allowedFields: permitted,
    verifierFindingIds: input.verifierFindingIds,
    revisionType: input.revisionType,
    changeReason: input.changeReason,
    createdByAgentId: input.createdByAgentId,
    idempotencyKey: input.idempotencyKey
  });
  return result;
}

export async function closeRunCandidateFinding(findingId, payload, dependencies = {}) {
  const input = (dependencies.validateClose || validateCandidateFindingCloseInput)(payload);
  if (input.researcherConfirmed !== true) {
    const error = new Error("Researcher confirmation is required to close a Candidate Finding");
    error.code = "CANDIDATE_FINDING_CONFIRMATION_REQUIRED";
    throw error;
  }
  return (dependencies.closeFinding || closeAgentCandidateFinding)({ findingId, ...input, createdBy: "researcher" });
}

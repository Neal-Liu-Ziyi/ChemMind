import crypto from "node:crypto";
import { classifyCompressionDivergence, generateCompressionGuidelineCandidates, scanForSensitiveData } from "@auto-r/agent";
import { validateCompressionDivergenceInput, validateCompressionGuidelineDecisionInput } from "@auto-r/contracts/agent";
import { getContextCompressionProfile } from "../repositories/context-compression-repository.mjs";
import { getCompressionEvaluationCase, getCompressionEvaluationRun } from "../repositories/compression-profile-evaluation-repository.mjs";
import {
  createCompressionDivergenceWithCandidates,
  decideCompressionGuidelineCandidateRecord,
  getCompressionGuidelineCandidate
} from "../repositories/compression-guideline-repository.mjs";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export async function createCompressionDivergence(evaluationRunId, payload, dependencies = {}) {
  const input = (dependencies.validateInput || validateCompressionDivergenceInput)(payload);
  const evaluationRun = await (dependencies.getEvaluationRun || getCompressionEvaluationRun)(evaluationRunId);
  const evaluationCase = await (dependencies.getEvaluationCase || getCompressionEvaluationCase)(evaluationRun.caseId);
  const profile = await (dependencies.getProfile || getContextCompressionProfile)(evaluationRun.profileId, evaluationRun.profileVersion);
  const divergence = (dependencies.classify || classifyCompressionDivergence)({ evaluationCase, evaluationRun, profile });
  const candidates = (dependencies.generate || generateCompressionGuidelineCandidates)({ divergence, profile, maxCandidates: input.maxCandidates });
  const safety = scanForSensitiveData({ divergence, candidates });
  if (!safety.safe) throw new Error("Compression Divergence or Guideline Candidate contains secret-like content");
  return (dependencies.create || createCompressionDivergenceWithCandidates)({ runId: evaluationRun.runId, projectId: evaluationRun.projectId, divergence, candidates, reason: input.reason, createdBy: "researcher", idempotencyKey: input.idempotencyKey });
}

export async function decideCompressionGuidelineCandidate(candidateId, payload, dependencies = {}) {
  const input = (dependencies.validateInput || validateCompressionGuidelineDecisionInput)(payload);
  const candidate = await (dependencies.getCandidate || getCompressionGuidelineCandidate)(candidateId);
  const profile = await (dependencies.getProfile || getContextCompressionProfile)(candidate.parentProfileId, candidate.parentProfileVersion);
  if (candidate.candidateHash !== input.expectedCandidateHash || profile.contentHash !== input.expectedParentProfileHash || candidate.parentProfileContentHash !== profile.contentHash) throw new Error("Compression Guideline decision hash mismatch");
  let profileDescriptor = null;
  let createdProfileContentHash = null;
  if (input.decision === "selected") {
    if (profile.guidelines.includes(candidate.guideline)) throw new Error("Compression Guideline Candidate duplicates the parent Profile");
    if (profile.guidelines.length >= 40) throw new Error("Compression Profile guideline budget is exhausted");
    profileDescriptor = {
      profileId: profile.id,
      profileType: profile.profileType,
      agentRole: profile.agentRole,
      observationType: profile.observationType,
      guidelines: [...profile.guidelines, candidate.guideline],
      preservedInvariantTypes: [...profile.preservedInvariantTypes],
      removedCategories: [...profile.removedCategories],
      preservationContractVersion: profile.preservationContractVersion,
      parentVersion: profile.version
    };
    const safety = scanForSensitiveData(profileDescriptor);
    if (!safety.safe) throw new Error("Selected Compression Guideline would create a secret-like Profile");
    createdProfileContentHash = hash(profileDescriptor);
  }
  return (dependencies.decide || decideCompressionGuidelineCandidateRecord)({
    candidateId,
    divergenceId: candidate.divergenceId,
    parentProfileId: profile.id,
    parentProfileVersion: profile.version,
    decision: input.decision,
    candidateHash: candidate.candidateHash,
    parentProfileContentHash: profile.contentHash,
    profileDescriptor,
    createdProfileContentHash,
    reason: input.reason,
    idempotencyKey: input.idempotencyKey
  });
}

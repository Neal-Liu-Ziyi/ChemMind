import { buildCompressionProfileRollback, evaluateCompressionProfileDrift } from "@auto-r/agent";
import { validateCompressionProfileDriftInput, validateCompressionProfileRollbackInput } from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { getContextCompressionProfile } from "../repositories/context-compression-repository.mjs";
import { getCompressionEvaluationCase, getCompressionEvaluationSet, getCompressionProfileDecision } from "../repositories/compression-profile-evaluation-repository.mjs";
import {
  createCompressionProfileDriftEvaluationRecord,
  createCompressionProfileRollbackRecord,
  getCompressionProfileDriftEvaluation,
  getCompressionProfileRollbackByIdempotencyKey
} from "../repositories/compression-profile-drift-repository.mjs";
import { getContextCheckpoint } from "../repositories/context-checkpoint-repository.mjs";
import { resumeRunContextCheckpoint } from "./context-checkpoint-service.mjs";

export async function executeCompressionProfileDrift(profileId, profileVersion, payload, dependencies = {}) {
  const input = (dependencies.validateInput || validateCompressionProfileDriftInput)(payload);
  const candidateProfile = await (dependencies.getProfile || getContextCompressionProfile)(profileId, profileVersion);
  if (candidateProfile.parentVersion == null) throw new Error("Compression Profile drift requires a child Profile version");
  const parentProfile = await (dependencies.getProfile || getContextCompressionProfile)(profileId, candidateProfile.parentVersion);
  const parentSet = await (dependencies.getSet || getCompressionEvaluationSet)(input.parentSetId);
  const candidateSet = await (dependencies.getSet || getCompressionEvaluationSet)(input.candidateSetId);
  if (parentSet.profileId !== profileId || parentSet.profileVersion !== parentProfile.version || candidateSet.profileId !== profileId || candidateSet.profileVersion !== candidateProfile.version) throw new Error("Compression Profile Drift Set binding mismatch");
  const getCase = dependencies.getCase || getCompressionEvaluationCase;
  const parentCases = await Promise.all(parentSet.caseIds.map((caseId) => getCase(caseId)));
  const candidateCases = await Promise.all(candidateSet.caseIds.map((caseId) => getCase(caseId)));
  const drift = (dependencies.evaluate || evaluateCompressionProfileDrift)({ parentProfile, candidateProfile, parentSet, candidateSet, parentCases, candidateCases, thresholds: input.thresholds });
  return (dependencies.create || createCompressionProfileDriftEvaluationRecord)({ ...drift, thresholdPolicy: input.thresholds, reason: input.reason, idempotencyKey: input.idempotencyKey });
}

export async function rollbackCompressionProfile(profileId, profileVersion, payload, dependencies = {}) {
  const input = (dependencies.validateInput || validateCompressionProfileRollbackInput)(payload);
  const getExisting = dependencies.getExisting || getCompressionProfileRollbackByIdempotencyKey;
  const existing = await getExisting(input.idempotencyKey);
  if (existing) {
    if (existing.profileId !== profileId || existing.currentProfileVersion !== profileVersion || existing.runId !== input.runId) throw new Error("Compression Profile Rollback idempotency conflict");
    return { rollback: existing, created: false };
  }
  const getProfile = dependencies.getProfile || getContextCompressionProfile;
  const currentProfile = await getProfile(profileId, profileVersion);
  const targetProfileBase = await getProfile(profileId, input.targetProfileVersion);
  const targetDecision = await (dependencies.getDecision || getCompressionProfileDecision)(profileId, targetProfileBase.version);
  if (!targetDecision || targetDecision.decision !== "eligible") throw new Error("Compression Profile Rollback target must be eligible");
  const driftEvaluation = await (dependencies.getDrift || getCompressionProfileDriftEvaluation)(input.driftEvaluationId);
  const checkpoint = await (dependencies.getCheckpoint || getContextCheckpoint)(input.checkpointId);
  const detail = await (dependencies.getRun || getAgentRun)(input.runId);
  if (currentProfile.contentHash !== input.expectedCurrentProfileHash || targetProfileBase.contentHash !== input.expectedTargetProfileHash || driftEvaluation.driftHash !== input.expectedDriftHash || checkpoint.checkpointHash !== input.expectedCheckpointHash) throw new Error("Compression Profile Rollback hash mismatch");
  const manifest = detail.contextManifests.find((item) => item.id === checkpoint.contextManifestId);
  if (!manifest || manifest.contextHash !== checkpoint.snapshot.contextHash) throw new Error("Compression Profile Rollback Checkpoint Manifest is unavailable");
  const resumeResult = await (dependencies.resume || resumeRunContextCheckpoint)(checkpoint.id, { reason: input.reason, idempotencyKey: `${input.idempotencyKey}:resume`, researcherConfirmed: true });
  const targetProfile = { ...targetProfileBase, effectiveStatus: targetDecision.decision };
  const receipt = (dependencies.build || buildCompressionProfileRollback)({ currentProfile, targetProfile, driftEvaluation, checkpoint, resumeEvent: resumeResult.resume, run: detail.run });
  return (dependencies.create || createCompressionProfileRollbackRecord)({
    runId: detail.run.id,
    projectId: detail.run.projectId,
    profileId,
    currentProfileVersion: currentProfile.version,
    targetProfileVersion: targetProfile.version,
    currentProfileContentHash: currentProfile.contentHash,
    targetProfileContentHash: targetProfile.contentHash,
    targetProfileDecisionId: targetDecision.id,
    driftEvaluationId: driftEvaluation.id,
    driftHash: driftEvaluation.driftHash,
    checkpointId: checkpoint.id,
    checkpointHash: checkpoint.checkpointHash,
    resumeEventId: resumeResult.resume.id,
    resumeHash: resumeResult.resume.resumeHash,
    rollbackVersion: receipt.rollbackVersion,
    receipt,
    rollbackHash: receipt.rollbackHash,
    reason: input.reason,
    idempotencyKey: input.idempotencyKey
  });
}

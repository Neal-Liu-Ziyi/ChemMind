import crypto from "node:crypto";
import { COMPRESSION_PROFILE_EVALUATOR_VERSION, evaluateCompressionProfileCase, evaluateCompressionProfileSet } from "@auto-r/agent";
import {
  validateCompressionEvaluationCaseInput,
  validateCompressionEvaluationRunInput,
  validateCompressionEvaluationSetInput,
  validateCompressionProfileDecisionInput
} from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { getContextCompressionProfile, getContextCompressionRecord } from "../repositories/context-compression-repository.mjs";
import {
  createCompressionEvaluationCaseRecord,
  createCompressionEvaluationRunRecord,
  createCompressionEvaluationSetRecord,
  createCompressionProfileDecisionRecord,
  getCompressionEvaluationCase,
  getCompressionEvaluationRunByIdempotencyKey,
  getCompressionEvaluationSet,
  getCompressionEvaluationSetByIdempotencyKey,
  getCompressionProfileDecision
} from "../repositories/compression-profile-evaluation-repository.mjs";
import { getCompressionProfileDriftEvaluation } from "../repositories/compression-profile-drift-repository.mjs";

export const COMPRESSION_EVALUATION_CASE_VERSION = "compression-evaluation-case-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function assertGroundTruthScope(detail, input) {
  const ownedIds = new Set([
    ...(detail.memoryItems || []).map((item) => item.id),
    ...(detail.artifacts || []).map((item) => item.id),
    ...(detail.contextFolds || []).map((item) => item.id)
  ]);
  const ownedSources = new Set([
    ...(detail.artifacts || []).flatMap((item) => item.sourceSpanIds || []),
    ...(detail.contextManifests || []).flatMap((item) => item.sourceSpanIds || []),
    ...(detail.contextFolds || []).flatMap((item) => item.snapshot?.sourceSpanIds || [])
  ]);
  const outsideIds = input.expectedRequiredIds.filter((id) => !ownedIds.has(id));
  const outsideSources = input.expectedSourceRefs.filter((ref) => !ownedSources.has(ref));
  const ownedOutcomeRefs = new Set([
    ...(detail.artifacts || []).map((item) => item.id),
    ...(detail.verificationReports || []).map((item) => item.id),
    ...(detail.completions || []).map((item) => item.id),
    ...(detail.episodePackages || []).map((item) => item.id),
    ...(detail.contextManifests || []).map((item) => item.id)
  ]);
  const outsideOutcomeRefs = input.outcomeEvidenceRefs.filter((ref) => !ownedOutcomeRefs.has(ref));
  if (outsideIds.length || outsideSources.length || outsideOutcomeRefs.length) {
    const error = new Error("Compression Evaluation ground truth is outside this Run");
    error.code = "COMPRESSION_EVALUATION_GROUND_TRUTH_SCOPE_MISMATCH";
    error.details = { outsideIds, outsideSources, outsideOutcomeRefs };
    throw error;
  }
}

export async function createRunCompressionEvaluationCase(runId, payload, dependencies = {}) {
  const input = (dependencies.validateCase || validateCompressionEvaluationCaseInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  const record = (detail.contextCompressionRecords || []).find((item) => item.id === input.compressionRecordId);
  if (!record) throw new Error("Compression Record is outside this Run");
  const profile = await (dependencies.getProfile || getContextCompressionProfile)(input.profileId, input.profileVersion);
  if (await (dependencies.getDecision || getCompressionProfileDecision)(profile.id, profile.version)) throw new Error("Compression Profile already has a terminal eligibility decision");
  if (record.profileId !== profile.id || record.profileVersion !== profile.version || record.validationStatus !== "passed") throw new Error("Compression Evaluation Case requires a passing Record for the exact Profile");
  const manifest = detail.contextManifests.find((item) => item.id === record.contextManifestId);
  if (!manifest) throw new Error("Compression Record Context Manifest is unavailable");
  const snapshot = manifest.context?.compression?.[record.compressionType];
  if (!snapshot || snapshot.profileVersion !== profile.profileRef) throw new Error("Compression Record snapshot binding is invalid");
  assertGroundTruthScope(detail, input);
  const definition = {
    caseVersion: COMPRESSION_EVALUATION_CASE_VERSION,
    evaluatorVersion: COMPRESSION_PROFILE_EVALUATOR_VERSION,
    runId,
    projectId: detail.run.projectId,
    profileId: profile.id,
    profileVersion: profile.version,
    compressionRecordId: record.id,
    benchmarkKey: input.benchmarkKey,
    name: input.name,
    split: input.split,
    profileContentHash: profile.contentHash,
    compressionRecordHash: record.recordHash,
    contextManifestHash: manifest.contextHash,
    expectedRequiredIds: input.expectedRequiredIds,
    expectedSourceRefs: input.expectedSourceRefs,
    numericUnitFacts: input.numericUnitFacts,
    negativeEvidence: input.negativeEvidence,
    requiredCredentialRefs: input.requiredCredentialRefs,
    requiredScopes: input.requiredScopes,
    loginRequired: input.loginRequired,
    guardrailTerms: input.guardrailTerms,
    outcomeEvidenceRefs: input.outcomeEvidenceRefs,
    allowedCompressedScalarValues: input.allowedCompressedScalarValues,
    baselineOutcome: input.baselineOutcome,
    compressedOutcome: input.compressedOutcome,
    thresholds: input.thresholds
  };
  return (dependencies.createCase || createCompressionEvaluationCaseRecord)({ ...definition, definitionHash: hash(definition), reason: input.reason, createdBy: "researcher", idempotencyKey: input.idempotencyKey });
}

export async function executeRunCompressionEvaluationCase(runId, caseId, payload, dependencies = {}) {
  const input = (dependencies.validateRun || validateCompressionEvaluationRunInput)(payload);
  const evaluationCase = await (dependencies.getCase || getCompressionEvaluationCase)(caseId);
  if (evaluationCase.runId !== runId || evaluationCase.status !== "active") throw new Error("Compression Evaluation Case is not active in this Run");
  const existing = await (dependencies.getExisting || getCompressionEvaluationRunByIdempotencyKey)(input.idempotencyKey);
  if (existing) {
    if (existing.caseId !== caseId || existing.runId !== runId) throw new Error("Compression Evaluation Run idempotency conflict");
    return { run: existing, created: false };
  }
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  const record = (detail.contextCompressionRecords || []).find((item) => item.id === evaluationCase.compressionRecordId);
  const manifest = record && detail.contextManifests.find((item) => item.id === record.contextManifestId);
  const profile = await (dependencies.getProfile || getContextCompressionProfile)(evaluationCase.profileId, evaluationCase.profileVersion);
  if (!record || !manifest || record.recordHash !== evaluationCase.compressionRecordHash || manifest.contextHash !== evaluationCase.contextManifestHash || profile.contentHash !== evaluationCase.profileContentHash) {
    const error = new Error("Compression Evaluation frozen inputs have drifted");
    error.code = "COMPRESSION_EVALUATION_INPUT_DRIFT";
    throw error;
  }
  const snapshot = manifest.context?.compression?.[record.compressionType];
  const evaluation = (dependencies.evaluate || evaluateCompressionProfileCase)({
    caseId,
    profileId: profile.id,
    profileVersion: profile.version,
    compressionRecord: record,
    compressedSnapshot: snapshot,
    expectedRequiredIds: evaluationCase.expectedRequiredIds,
    expectedSourceRefs: evaluationCase.expectedSourceRefs,
    numericUnitFacts: evaluationCase.numericUnitFacts,
    negativeEvidence: evaluationCase.negativeEvidence,
    requiredCredentialRefs: evaluationCase.requiredCredentialRefs,
    requiredScopes: evaluationCase.requiredScopes,
    loginRequired: evaluationCase.loginRequired,
    guardrailTerms: evaluationCase.guardrailTerms,
    allowedCompressedScalarValues: evaluationCase.allowedCompressedScalarValues,
    baselineOutcome: evaluationCase.baselineOutcome,
    compressedOutcome: evaluationCase.compressedOutcome,
    thresholds: evaluationCase.thresholds
  });
  return (dependencies.createRun || createCompressionEvaluationRunRecord)({ caseId, runId, projectId: detail.run.projectId, profileId: profile.id, profileVersion: profile.version, compressionRecordId: record.id, ...evaluation, reason: input.reason, createdBy: "researcher", idempotencyKey: input.idempotencyKey });
}

export async function executeCompressionEvaluationSet(payload, dependencies = {}) {
  const input = (dependencies.validateSet || validateCompressionEvaluationSetInput)(payload);
  const existing = await (dependencies.getExistingSet || getCompressionEvaluationSetByIdempotencyKey)(input.idempotencyKey);
  if (existing) {
    if (existing.profileId !== input.profileId || existing.profileVersion !== input.profileVersion) throw new Error("Compression Evaluation Set idempotency conflict");
    return { set: existing, created: false };
  }
  const profile = await (dependencies.getProfile || getContextCompressionProfile)(input.profileId, input.profileVersion);
  if (await (dependencies.getDecision || getCompressionProfileDecision)(profile.id, profile.version)) throw new Error("Compression Profile already has a terminal eligibility decision");
  const cases = [];
  for (const caseId of input.caseIds) {
    const evaluationCase = await (dependencies.getCase || getCompressionEvaluationCase)(caseId);
    if (evaluationCase.profileId !== profile.id || evaluationCase.profileVersion !== profile.version || evaluationCase.status !== "active") throw new Error("Compression Evaluation Case does not match the Profile Set");
    cases.push(evaluationCase);
  }
  if (new Set(cases.map((item) => item.compressionRecordId)).size !== cases.length) throw new Error("Compression Evaluation Set requires distinct Compression Records");
  if (new Set(cases.map((item) => item.benchmarkKey)).size !== cases.length) throw new Error("Compression Evaluation Set requires distinct benchmark keys");
  const evaluations = [];
  const runCase = dependencies.runCase || executeRunCompressionEvaluationCase;
  for (const evaluationCase of cases) {
    const result = await runCase(evaluationCase.runId, evaluationCase.id, { reason: input.reason, idempotencyKey: `${input.idempotencyKey}:case:${evaluationCase.id}`, researcherConfirmed: true }, dependencies);
    evaluations.push(result.run);
  }
  const evaluated = (dependencies.evaluateSet || evaluateCompressionProfileSet)({
    profileId: profile.id,
    profileVersion: profile.version,
    cases: cases.map((evaluationCase, index) => ({ caseId: evaluationCase.id, compressionRecordId: evaluationCase.compressionRecordId, split: evaluationCase.split, profileId: profile.id, profileVersion: profile.version, evaluation: evaluations[index] })),
    thresholdPolicy: input.thresholdPolicy
  });
  return (dependencies.createSet || createCompressionEvaluationSetRecord)({
    profileId: profile.id,
    profileVersion: profile.version,
    sourceRunIds: [...new Set(cases.map((item) => item.runId))],
    caseIds: cases.map((item) => item.id),
    evaluationIds: evaluations.map((item) => item.id),
    compressionRecordIds: cases.map((item) => item.compressionRecordId),
    ...evaluated,
    reason: input.reason,
    createdBy: "researcher",
    idempotencyKey: input.idempotencyKey
  });
}

export async function decideCompressionProfile(profileId, profileVersion, payload, dependencies = {}) {
  const input = (dependencies.validateDecision || validateCompressionProfileDecisionInput)(payload);
  const profile = await (dependencies.getProfile || getContextCompressionProfile)(profileId, profileVersion);
  const evaluationSet = await (dependencies.getSet || getCompressionEvaluationSet)(input.evaluationSetId);
  if (evaluationSet.profileId !== profile.id || evaluationSet.profileVersion !== profile.version) throw new Error("Compression Profile decision Set binding mismatch");
  if (profile.contentHash !== input.expectedProfileContentHash || evaluationSet.setHash !== input.expectedSetHash) throw new Error("Compression Profile decision hash mismatch");
  if (input.decision === "eligible" && evaluationSet.status !== "passed") throw new Error("Only a passing held-out Compression Evaluation Set can make a Profile eligible");
  let driftEvaluation = null;
  if (profile.parentVersion != null) {
    if (!input.driftEvaluationId || !input.expectedDriftHash) throw new Error("Child Compression Profile eligibility requires a passing matched Drift Evaluation");
    driftEvaluation = await (dependencies.getDrift || getCompressionProfileDriftEvaluation)(input.driftEvaluationId);
    if (driftEvaluation.profileId !== profile.id || driftEvaluation.candidateProfileVersion !== profile.version || driftEvaluation.candidateSetId !== evaluationSet.id || driftEvaluation.status !== "passed" || driftEvaluation.driftHash !== input.expectedDriftHash) throw new Error("Compression Profile eligibility Drift binding mismatch");
  }
  return (dependencies.createDecision || createCompressionProfileDecisionRecord)({ profileId: profile.id, profileVersion: profile.version, evaluationSetId: evaluationSet.id, driftEvaluationId: driftEvaluation?.id || null, driftHash: driftEvaluation?.driftHash || null, decision: input.decision, profileContentHash: profile.contentHash, setHash: evaluationSet.setHash, reason: input.reason, createdBy: "researcher", idempotencyKey: input.idempotencyKey });
}

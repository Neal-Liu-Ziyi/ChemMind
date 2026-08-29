import crypto from "node:crypto";
import { scanForSensitiveData } from "@auto-r/agent";
import {
  validateCompressionProfileInput,
  validateContextCompressionRecordInput
} from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createContextCompressionProfileRecord,
  createContextCompressionRecord,
  getContextCompressionProfile,
  getContextCompressionRuntimeCounts,
  listContextCompressionProfiles
} from "../repositories/context-compression-repository.mjs";
import { getCompressionProfileDecision, listCompressionEvaluationSets, listCompressionProfileDecisions } from "../repositories/compression-profile-evaluation-repository.mjs";
import { listCompressionDivergences, listCompressionGuidelineCandidates, listCompressionGuidelineDecisions } from "../repositories/compression-guideline-repository.mjs";
import { listCompressionProfileDriftEvaluations, listCompressionProfileRollbacks } from "../repositories/compression-profile-drift-repository.mjs";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export async function registerContextCompressionProfile(payload, dependencies = {}) {
  const input = (dependencies.validateProfile || validateCompressionProfileInput)(payload);
  const descriptor = {
    profileId: input.profileId,
    profileType: input.profileType,
    agentRole: input.agentRole,
    observationType: input.observationType,
    guidelines: input.guidelines,
    preservedInvariantTypes: input.preservedInvariantTypes,
    removedCategories: input.removedCategories,
    preservationContractVersion: input.preservationContractVersion,
    parentVersion: input.parentVersion
  };
  const safety = scanForSensitiveData(descriptor);
  if (!safety.safe) {
    const error = new Error("Compression Profile contains secret-like content");
    error.code = "CONTEXT_COMPRESSION_PROFILE_SECRET_BLOCKED";
    throw error;
  }
  return (dependencies.createProfile || createContextCompressionProfileRecord)({
    ...descriptor,
    contentHash: hash(descriptor),
    reason: input.reason,
    createdBy: "researcher",
    idempotencyKey: input.idempotencyKey
  });
}

export async function recordRunContextCompression(runId, payload, dependencies = {}) {
  const input = (dependencies.validateRecord || validateContextCompressionRecordInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  const manifest = detail.contextManifests.find((item) => item.id === input.contextManifestId);
  if (!manifest) throw new Error("Context Compression Manifest is outside this Run");
  const profile = await (dependencies.getProfile || getContextCompressionProfile)(input.profileId, input.profileVersion);
  if (profile.status !== "evaluation") throw new Error("Context Compression Record requires an evaluation Profile");
  const terminalDecision = await (dependencies.getDecision || getCompressionProfileDecision)(profile.id, profile.version);
  if (terminalDecision?.decision === "rejected") throw new Error("Rejected Compression Profile cannot create new Records");
  if (profile.profileType !== input.compressionType || profile.agentRole !== manifest.agentRole) throw new Error("Compression Profile does not match the Manifest Role/type");
  const snapshot = manifest.context?.compression?.[input.compressionType];
  if (!snapshot) throw new Error("Context Manifest has no Harness compression snapshot of this type");
  if (snapshot.profileVersion !== profile.profileRef || !manifest.compressionProfileVersions.includes(profile.profileRef)) throw new Error("Context Manifest is not bound to the exact Compression Profile version");
  if (snapshot.preservationContractVersion !== profile.preservationContractVersion) throw new Error("Compression Profile Preservation Contract version mismatch");
  if (snapshot.preservationContractHash !== manifest.context?.contextManagement?.preservationContractHash) throw new Error("Compression snapshot does not match the Manifest Preservation Contract hash");
  if (!Number.isInteger(snapshot.originalTokens) || !Number.isInteger(snapshot.compressedTokens) || snapshot.originalTokens <= 0 || snapshot.compressedTokens < 0 || snapshot.compressedTokens > snapshot.originalTokens) throw new Error("Compression snapshot token ledger is invalid");
  const safety = scanForSensitiveData(snapshot);
  if (!safety.safe) throw new Error("Compression snapshot contains secret-like content");
  const outputHash = input.compressionType === "history" ? snapshot.summaryHash : snapshot.observationHash;
  if (!snapshot.originalHash || !outputHash) throw new Error("Compression snapshot hashes are incomplete");
  const descriptor = {
    recordVersion: "context-compression-record-v1",
    runId,
    projectId: detail.run.projectId,
    profileId: profile.id,
    profileVersion: profile.version,
    compressionType: input.compressionType,
    contextManifestId: manifest.id,
    compressorKind: "deterministic",
    compressorProvider: null,
    compressorModelVersion: null,
    sourceEventIds: manifest.sessionEventIds,
    preservationContractVersion: snapshot.preservationContractVersion,
    preservationContractHash: snapshot.preservationContractHash,
    preservedInvariantTypes: profile.preservedInvariantTypes,
    removedCategories: profile.removedCategories,
    inputHash: snapshot.originalHash,
    outputHash,
    tokensBefore: snapshot.originalTokens,
    tokensAfter: snapshot.compressedTokens,
    validationStatus: "passed",
    checkpointId: manifest.contextCheckpointId || null,
    externalCalls: { model: 0, tool: 0, worker: 0 }
  };
  return (dependencies.createRecord || createContextCompressionRecord)({
    ...descriptor,
    recordHash: hash(descriptor),
    reason: input.reason,
    createdBy: "researcher",
    idempotencyKey: input.idempotencyKey
  });
}

export async function getContextCompressionRuntimeStatus() {
  const [profileRows, counts, evaluationSets, decisions, divergences, guidelineCandidates, guidelineDecisions, driftEvaluations, rollbacks] = await Promise.all([
    listContextCompressionProfiles(),
    getContextCompressionRuntimeCounts(),
    listCompressionEvaluationSets(),
    listCompressionProfileDecisions(),
    listCompressionDivergences(),
    listCompressionGuidelineCandidates(),
    listCompressionGuidelineDecisions(),
    listCompressionProfileDriftEvaluations(),
    listCompressionProfileRollbacks()
  ]);
  const decisionByProfile = new Map(decisions.map((decision) => [`${decision.profileId}:${decision.profileVersion}`, decision]));
  const profiles = profileRows.map((profile) => ({ ...profile, effectiveStatus: decisionByProfile.get(`${profile.id}:${profile.version}`)?.decision || profile.status }));
  const eligibleProfileCount = profiles.filter((profile) => profile.effectiveStatus === "eligible").length;
  return {
    runtimeVersion: "context-compression-runtime-v1",
    productionProfileEnabled: false,
    reason: eligibleProfileCount ? "eligible-profiles-await-production-activation" : "held-out-profile-evaluation-required",
    profiles,
    evaluationSets,
    decisions,
    divergences,
    guidelineCandidates,
    guidelineDecisions,
    driftEvaluations,
    rollbacks,
    eligibleProfileCount,
    evaluationSetCount: evaluationSets.length,
    decisionCount: decisions.length,
    divergenceCount: divergences.length,
    guidelineCandidateCount: guidelineCandidates.length,
    guidelineDecisionCount: guidelineDecisions.length,
    driftEvaluationCount: driftEvaluations.length,
    rollbackCount: rollbacks.length,
    ...counts
  };
}

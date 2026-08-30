import crypto from "node:crypto";
import { OllamaEmbeddingAdapter, buildMemoryRetrievalSelection, scanForSensitiveData } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { ensureWorkerScopedMemory, grantApplicableUserPreferencesToWorker, listAuthorizedAgentMemoryContextCandidates, recordAgentMemoryAccess } from "../repositories/agent-memory-repository.mjs";
import { createAgentMemoryManifest, listRunMemoryManifests, loadReadyMemoryManifestItems } from "../repositories/agent-memory-manifest-repository.mjs";
import { getDeploymentReadyAgentEmbeddingProfile } from "../repositories/agent-embedding-repository.mjs";
import { rankAuthorizedAgentMemoryEmbeddingsWithVectorIndex } from "./vector-index-service.mjs";

function enabled(value) {
  return String(value || "").toLowerCase() === "true";
}

export function memoryRetrievalQueryHash(queryText) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(String(queryText || "").trim())).digest("hex")}`;
}

export function matchesMemoryManifestRetrievalRequest(manifest, { runStateVersion, agentId, roleId, purpose, queryText }) {
  return manifest?.runStateVersion === runStateVersion
    && manifest.agentId === agentId
    && manifest.roleId === roleId
    && manifest.purpose === purpose
    && manifest.retrievalSelection?.queryHash === memoryRetrievalQueryHash(queryText);
}

function localSettings() {
  const baseUrl = String(process.env.OLLAMA_EMBEDDING_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.username || parsed.password || !["", "/"].includes(parsed.pathname)) throw new Error("Dense Manifest selection requires a credential-free literal 127.0.0.1 Ollama origin");
  return { baseUrl, origin: parsed.origin, model: String(process.env.OLLAMA_EMBEDDING_MODEL || "").trim(), dimensions: Number(process.env.OLLAMA_EMBEDDING_DIMENSIONS || 0) };
}

function localAuthorizer(origin) {
  return async ({ url, method }) => {
    const allowed = new Set([`${origin}/api/tags`, `${origin}/api/embed`]);
    if (!allowed.has(url) || !["GET", "POST"].includes(method)) throw new Error("Dense Manifest selection egress is outside approved loopback endpoints");
  };
}

export async function createRetrievedAgentMemoryManifest(input, dependencies = {}) {
  const queryText = String(input.queryText || "").trim();
  if (queryText && !scanForSensitiveData({ queryText }).safe) {
    const error = new Error("Memory retrieval query contains secret-like data");
    error.code = "MEMORY_RETRIEVAL_QUERY_SECRET_BLOCKED";
    throw error;
  }
  const detail = await (dependencies.getRun || getAgentRun)(input.runId);
  const context = { runId: detail.run.id, projectId: detail.run.projectId, programId: detail.run.programId, agentId: input.agentId, roleId: input.roleId, informationCutoff: detail.run.informationCutoff };
  const contextCandidates = await (dependencies.listCandidates || listAuthorizedAgentMemoryContextCandidates)({ ...context, limit: 100 });
  const flags = dependencies.flags || { denseSelection: enabled(process.env.AUTO_R_ENABLE_DENSE_MANIFEST_SELECTION), embeddings: enabled(process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS) };
  let denseCandidates = null;
  let denseProfile = null;
  let fallbackReason = !queryText ? "query-not-provided" : !flags.denseSelection ? "dense-selection-disabled" : !flags.embeddings ? "embedding-adapter-disabled" : null;
  if (queryText && flags.denseSelection && flags.embeddings) {
    let approved;
    try {
      approved = await (dependencies.getApprovedProfile || getDeploymentReadyAgentEmbeddingProfile)();
    } catch (error) {
      if (!new Set(["EMBEDDING_PROFILE_NOT_APPROVED", "EMBEDDING_DEPLOYMENT_EVALUATION_SET_REQUIRED"]).has(error.code)) throw error;
      fallbackReason = error.code === "EMBEDDING_DEPLOYMENT_EVALUATION_SET_REQUIRED" ? "held-out-set-not-passed" : "profile-not-approved";
    }
    if (approved) {
      const settings = dependencies.settings || localSettings();
      const profile = approved.profile;
      if (settings.model !== profile.modelRef || settings.dimensions !== profile.dimensions) {
        const error = new Error("Dense Manifest configuration does not match the approved Embedding Profile");
        error.code = "EMBEDDING_PROFILE_STALE";
        throw error;
      }
      const adapter = dependencies.adapter || new OllamaEmbeddingAdapter({ baseUrl: settings.baseUrl, model: settings.model, dimensions: settings.dimensions, enabled: true, egressAuthorizer: localAuthorizer(settings.origin) });
      const inspected = dependencies.inspectedModel || await adapter.inspectModel();
      if (inspected.digest !== approved.approval.modelDigest || inspected.digest !== String(profile.configuration?.modelDigest || "")) {
        const error = new Error("Installed Ollama digest does not match the approved Embedding Profile");
        error.code = "EMBEDDING_PROFILE_STALE";
        throw error;
      }
      const embedded = await (dependencies.embed || ((values) => adapter.embed({ inputs: values })))([queryText]);
      if (!embedded?.vectors?.[0]) throw new Error("Dense Manifest query embedding is unavailable");
      denseCandidates = await (dependencies.rank || rankAuthorizedAgentMemoryEmbeddingsWithVectorIndex)({ profileId: profile.id, profileVersion: profile.version, queryVector: embedded.vectors[0], context, maxResults: Math.min(100, Math.max(1, contextCandidates.candidates.length)), minScore: -1 });
      denseProfile = { profileId: profile.id, profileVersion: profile.version, approvalId: approved.approval.id, evaluationId: approved.approval.evaluationId, evaluationHash: approved.approval.evaluationHash, evaluationSetId: approved.evaluationSet.id, modelRef: profile.modelRef, dimensions: profile.dimensions, modelDigest: approved.approval.modelDigest, vectorIndex: { backend: denseCandidates[0]?.vectorIndexBackend || "postgresql-array-exact", profileId: denseCandidates[0]?.vectorIndexProfileId || null, buildId: denseCandidates[0]?.vectorIndexBuildId || null, parityRunId: denseCandidates[0]?.vectorIndexParityId || null, fallbackReason: denseCandidates[0]?.vectorIndexFallbackReason || null } };
      fallbackReason = null;
    }
  }
  const retrievalSelection = buildMemoryRetrievalSelection({ queryText, candidates: contextCandidates.candidates, denseCandidates, denseProfile, denseFallbackReason: fallbackReason, maxResults: 100 });
  const persist = dependencies.createManifest || createAgentMemoryManifest;
  const { queryText: _queryText, ...manifestInput } = input;
  return persist({ ...manifestInput, retrievalSelection });
}

export function denseManifestSelectionConfigured() {
  return enabled(process.env.AUTO_R_ENABLE_DENSE_MANIFEST_SELECTION);
}

export async function prepareWorkerMemoryContext({
  runId,
  agentId,
  roleId,
  purpose,
  queryText = "",
  stepId = null,
  softTokenBudget = 1200,
  hardTokenLimit = 3000,
  maxItems = 20,
  relationshipTokenBudget = 600,
  idempotencyKey
}, dependencies = {}) {
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (stepId) {
    const step = detail.steps?.find((item) => item.id === stepId);
    if (!step) throw new Error("Worker Memory Step is not part of the Run");
    await (dependencies.ensureScoped || ensureWorkerScopedMemory)({
      runId,
      stepId,
      projectId: detail.run.projectId,
      programId: detail.run.programId,
      agentId,
      roleId,
      informationCutoff: detail.run.informationCutoff,
      currentGoal: purpose,
      completedStepIds: (detail.steps || []).filter((item) => item.status === "completed").map((item) => item.id),
      activeTaskIds: (detail.steps || []).filter((item) => !["completed", "failed", "cancelled", "unsafe-invalid"].includes(item.status)).map((item) => item.id),
      findingArtifactIds: (detail.artifacts || []).filter((item) => item.artifactType === "finding").map((item) => item.id),
      pendingApprovalIds: (detail.approvals || []).filter((item) => item.status === "pending").map((item) => item.id),
      latestCheckpointId: detail.contextCheckpoints?.at(-1)?.id || null,
      nextGoal: detail.contextCheckpoints?.at(-1)?.nextGoal || detail.run.proposedState?.nextGoal || null
    });
  }
  await (dependencies.grantPreferences || grantApplicableUserPreferencesToWorker)({
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    agentId,
    roleId,
    purpose
  });
  const manifests = await (dependencies.listManifests || listRunMemoryManifests)(runId);
  let manifest = [...manifests].reverse().find((item) => matchesMemoryManifestRetrievalRequest(item, {
    runStateVersion: detail.run.stateVersion,
    agentId,
    roleId,
    purpose,
    queryText
  }));
  if (!manifest) {
    manifest = await (dependencies.createRetrieved || createRetrievedAgentMemoryManifest)({
      runId,
      stepId,
      agentId,
      roleId,
      purpose,
      queryText,
      softTokenBudget,
      hardTokenLimit,
      maxItems,
      relationshipTokenBudget,
      idempotencyKey
    });
  }
  if (manifest.effectiveStatus === "awaiting-researcher") {
    const error = new Error("Memory Context requires a researcher decision before Worker execution");
    error.code = "MEMORY_MANIFEST_DECISION_REQUIRED";
    error.details = { manifestId: manifest.id, selectedTokens: manifest.selectedTokens, softTokenBudget: manifest.softTokenBudget, hardTokenLimit: manifest.hardTokenLimit, overflowIds: manifest.overflowIds, requiredRelatedIds: manifest.requiredRelatedIds, relationshipBlocked: manifest.relationshipBlocked };
    throw error;
  }
  if (manifest.effectiveStatus === "cancelled") {
    const error = new Error("Memory Context was cancelled by the researcher");
    error.code = "MEMORY_MANIFEST_CANCELLED";
    throw error;
  }
  const loaded = await (dependencies.load || loadReadyMemoryManifestItems)(manifest.id);
  const contextCandidates = await (dependencies.listCandidates || listAuthorizedAgentMemoryContextCandidates)({
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    agentId,
    roleId,
    informationCutoff: detail.run.informationCutoff,
    limit: 100
  });
  const systemProceduralMemory = contextCandidates.systemProceduralMemory || [];
  if (systemProceduralMemory.length) {
    await (dependencies.recordAccess || recordAgentMemoryAccess)({ memoryIds: systemProceduralMemory.map((item) => item.id), runId, agentId, roleId, informationCutoff: detail.run.informationCutoff });
  }
  return { ...loaded, systemProceduralMemory };
}

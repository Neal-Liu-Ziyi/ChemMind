import crypto from "node:crypto";
import { OllamaEmbeddingAdapter, buildMemoryRetrievalSelection, scanForSensitiveData } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { listAuthorizedAgentMemoryContextCandidates } from "../repositories/agent-memory-repository.mjs";
import { createAgentMemoryManifest } from "../repositories/agent-memory-manifest-repository.mjs";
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

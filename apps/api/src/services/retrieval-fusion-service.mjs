import crypto from "node:crypto";
import { fuseRetrievalCandidates } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { createRetrievalFusionAudit } from "../repositories/retrieval-fusion-repository.mjs";

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

function assertRunReady(detail) {
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error("Retrieval Fusion requires a researcher-approved planned Run");
    error.code = "RETRIEVAL_FUSION_RUN_NOT_READY";
    throw error;
  }
}

function normalizeChannelResult(channel, result) {
  if (!result || result.scopeVerified !== true || !Array.isArray(result.candidates) || result.candidates.length > 200) {
    const error = new Error(`Retrieval ${channel} adapter did not return a scope-verified bounded result`);
    error.code = "RETRIEVAL_FUSION_CHANNEL_NOT_VERIFIED";
    error.details = { channel };
    throw error;
  }
  return result.candidates;
}

export async function fuseRunRetrieval(runId, payload = {}, dependencies = {}) {
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  assertRunReady(detail);
  const agentId = String(payload.agentId || "").trim();
  const roleId = String(payload.roleId || "").trim();
  const reason = String(payload.reason || "").trim();
  const idempotencyKey = String(payload.idempotencyKey || "").trim();
  if (!agentId || !roleId || !reason || !idempotencyKey) throw new Error("Retrieval Fusion requires Agent, Role, reason and idempotencyKey bindings");
  const queryText = String(payload.queryText || "").trim();
  if (!queryText || queryText.length > 2000) throw new Error("Retrieval Fusion queryText is invalid");
  if (payload.channels != null && !Array.isArray(payload.channels)) throw new Error("Retrieval Fusion channels must be an array");
  const channels = [...new Set((payload.channels || ["lexical", "graph"]).map((channel) => String(channel)))];
  if (!channels.length || channels.some((channel) => !["lexical", "dense", "graph"].includes(channel))) {
    throw new Error("Retrieval Fusion channels are invalid");
  }
  const maxResults = Number(payload.maxResults ?? 20);
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 200) throw new Error("Retrieval Fusion maxResults is invalid");
  const readChannel = async (channel) => {
    const reader = dependencies[`${channel}Retriever`];
    if (typeof reader !== "function") {
      const error = new Error(`Retrieval ${channel} adapter is not connected`);
      error.code = "RETRIEVAL_FUSION_ADAPTER_NOT_CONNECTED";
      error.details = { channel };
      throw error;
    }
    return normalizeChannelResult(channel, await reader({
      run: detail.run,
      queryText,
      maxResults,
      signal: dependencies.signal || null
    }));
  };
  const channelResults = await Promise.all(channels.map(async (channel) => [channel, await readChannel(channel)]));
  const byChannel = Object.fromEntries(channelResults);
  const fusion = fuseRetrievalCandidates({
    lexical: byChannel.lexical || [],
    dense: byChannel.dense || [],
    graph: byChannel.graph || [],
    weights: payload.weights || { lexical: 1, dense: 1, graph: 1 },
    rankConstant: Number(payload.rankConstant ?? 60),
    maxResults
  });
  const result = {
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    agentId,
    roleId,
    queryHash: hash(queryText),
    informationCutoff: detail.run.informationCutoff,
    channels,
    channelCandidateCounts: Object.fromEntries(channels.map((channel) => [channel, byChannel[channel].length])),
    ...fusion
  };
  const persistAudit = dependencies.persistAudit === false
    ? null
    : dependencies.persistAudit || createRetrievalFusionAudit;
  if (!persistAudit) return result;
  const audit = await persistAudit({
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    agentId,
    roleId,
    informationCutoff: detail.run.informationCutoff,
    queryHash: result.queryHash,
    channels,
    channelCandidateCounts: result.channelCandidateCounts,
    weights: payload.weights || { lexical: 1, dense: 1, graph: 1 },
    rankConstant: Number(payload.rankConstant ?? 60),
    maxResults,
    candidateIds: result.candidates.map((candidate) => candidate.memoryId),
    fusedCandidates: result.candidates,
    sourceRefs: [...new Set(result.candidates.flatMap((candidate) => candidate.sourceRefs || []))].sort(),
    fusionHash: result.fusionHash,
    reason,
    createdBy: agentId,
    idempotencyKey
  });
  return { ...result, audit: audit.audit || audit, created: audit.created ?? true };
}

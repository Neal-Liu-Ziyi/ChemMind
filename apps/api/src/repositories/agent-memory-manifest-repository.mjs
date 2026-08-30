import crypto from "node:crypto";
import { buildMemoryRetrievalSelection, decideMemorySelection, getRolePermissionPolicy, memoryEmbeddingInputHash, planMemorySelection, verifyMemoryRetrievalSelection } from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";
import {
  listAuthorizedAgentMemoryContextCandidates,
  recordAgentMemoryAccess
} from "./agent-memory-repository.mjs";
import { getDeploymentReadyAgentEmbeddingProfile } from "./agent-embedding-repository.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function stableHash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

function mapDecision(row) {
  if (!row?.decision_id) return null;
  return {
    id: row.decision_id,
    sequence: Number(row.decision_sequence),
    manifestId: row.id,
    runId: row.run_id,
    action: row.decision_action,
    status: row.decision_status,
    requestedMemoryIds: row.requested_memory_ids,
    requestedSoftTokenBudget: row.requested_soft_token_budget == null ? null : Number(row.requested_soft_token_budget),
    finalSelectedIds: row.final_selected_ids,
    finalSelectedTokens: Number(row.final_selected_tokens),
    finalSoftTokenBudget: Number(row.final_soft_token_budget),
    reason: row.decision_reason,
    researcherConfirmed: row.researcher_confirmed,
    idempotencyKey: row.decision_idempotency_key,
    decisionHash: row.decision_hash,
    createdAt: iso(row.decision_created_at)
  };
}

function mapManifest(row) {
  const decision = mapDecision(row);
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    runStateVersion: Number(row.run_state_version),
    stepId: row.step_id,
    projectId: row.project_id,
    programId: row.program_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    informationCutoff: iso(row.information_cutoff),
    purpose: row.purpose,
    manifestVersion: row.manifest_version,
    status: row.status,
    effectiveStatus: decision?.status || row.status,
    candidateIds: row.candidate_ids,
    candidateSummaries: row.candidate_summaries,
    selectedIds: row.selected_ids,
    overflowIds: row.overflow_ids,
    excluded: row.excluded,
    tokenEstimates: row.token_estimates,
    selectedTokens: Number(row.selected_tokens),
    softTokenBudget: Number(row.soft_token_budget),
    hardTokenLimit: Number(row.hard_token_limit),
    maxItems: Number(row.max_items),
    baseCandidateIds: row.base_candidate_ids,
    relationshipEdges: row.relationship_edges,
    requiredRelatedIds: row.required_related_ids,
    relationshipOverflowIds: row.relationship_overflow_ids,
    relationshipExcluded: row.relationship_excluded,
    relationshipReviewReasons: row.relationship_review_reasons,
    relationshipTokenBudget: Number(row.relationship_token_budget),
    relationshipExpansionTokens: Number(row.relationship_expansion_tokens),
    relationshipBlocked: row.relationship_blocked,
    relationshipHash: row.relationship_hash,
    retrievalSelection: row.retrieval_selection || null,
    retrievalSelectionHash: row.retrieval_selection_hash || null,
    requestHash: row.request_hash,
    selectionHash: row.selection_hash,
    decision,
    createdAt: iso(row.created_at)
  };
}

const manifestSelect = `SELECT manifest.*,
  decision.id AS decision_id, decision.sequence AS decision_sequence,
  decision.action AS decision_action, decision.status AS decision_status,
  decision.requested_memory_ids, decision.requested_soft_token_budget,
  decision.final_selected_ids, decision.final_selected_tokens,
  decision.final_soft_token_budget, decision.reason AS decision_reason,
  decision.researcher_confirmed, decision.idempotency_key AS decision_idempotency_key,
  decision.decision_hash, decision.created_at AS decision_created_at
 FROM agent_memory_manifests manifest
 LEFT JOIN agent_memory_manifest_decisions decision ON decision.manifest_id = manifest.id`;

export async function getAgentMemoryManifest(manifestId) {
  const result = await query(`${manifestSelect} WHERE manifest.id = $1`, [manifestId]);
  if (!result.rowCount) throw new Error("Memory Manifest not found");
  return mapManifest(result.rows[0]);
}

export async function listRunMemoryManifests(runId) {
  const result = await query(`${manifestSelect} WHERE manifest.run_id = $1 ORDER BY manifest.sequence`, [runId]);
  return result.rows.map(mapManifest);
}

async function assertDenseSelectionCurrent(retrievalSelection, memoryById, requiredMemoryIds = null, errorCode = "MEMORY_RETRIEVAL_SELECTION_INVALID") {
  if (retrievalSelection?.mode !== "dense-hybrid") return;
  const fail = (message) => {
    const error = new Error(message);
    error.code = errorCode;
    throw error;
  };
  const profileBinding = retrievalSelection.profile;
  let approved;
  try {
    approved = await getDeploymentReadyAgentEmbeddingProfile(profileBinding.profileId, profileBinding.profileVersion);
  } catch {
    fail("Memory retrieval selection dense Profile is not approved");
  }
  if (approved.approval.id !== profileBinding.approvalId || approved.approval.modelDigest !== profileBinding.modelDigest || approved.evaluationSet.id !== profileBinding.evaluationSetId) fail("Memory retrieval selection dense Profile binding changed");
  const required = requiredMemoryIds ? new Set(requiredMemoryIds) : null;
  const denseRankings = retrievalSelection.ranking.filter((item) => item.channels.includes("dense") && (!required || required.has(item.memoryId)));
  if (!denseRankings.length) return;
  const embeddingResult = await query(
    `SELECT embedding.*, invalidation.id AS invalidation_event_id
     FROM agent_memory_embeddings embedding
     LEFT JOIN LATERAL (
       SELECT id FROM agent_memory_embedding_events event
       WHERE event.embedding_id = embedding.id AND event.event_type = 'invalidated'
       ORDER BY sequence DESC LIMIT 1
     ) invalidation ON TRUE
     WHERE embedding.id = ANY($1::text[])`,
    [denseRankings.map((item) => item.details.dense.embeddingId)]
  );
  const embeddingById = new Map(embeddingResult.rows.map((row) => [row.id, row]));
  if (denseRankings.some((item) => {
    const row = embeddingById.get(item.details.dense.embeddingId);
    const memory = memoryById.get(item.memoryId);
    return !row || !memory || row.invalidation_event_id || row.memory_id !== item.memoryId || row.profile_id !== profileBinding.profileId || Number(row.profile_version) !== Number(profileBinding.profileVersion) || row.memory_input_hash !== memoryEmbeddingInputHash(memory);
  })) fail("Memory retrieval selection contains an invalidated or changed Embedding");
}

export async function createAgentMemoryManifest({ runId, stepId = null, agentId, roleId, purpose, softTokenBudget, hardTokenLimit, maxItems, relationshipTokenBudget, retrievalSelection = null, idempotencyKey }) {
  getRolePermissionPolicy(roleId);
  let requestHash;
  const existing = await query("SELECT id, request_hash FROM agent_memory_manifests WHERE run_id = $1 AND idempotency_key = $2", [runId, idempotencyKey]);
  const runResult = await query("SELECT id, project_id, program_id, information_cutoff, status, state_version FROM agent_runs WHERE id = $1", [runId]);
  if (!runResult.rowCount) throw new Error("Agent Run not found");
  const run = runResult.rows[0];
  const requestInput = { runId, runStateVersion: Number(run.state_version), stepId, agentId, roleId, purpose, softTokenBudget, hardTokenLimit, maxItems, relationshipTokenBudget, retrievalSelectionHash: retrievalSelection?.retrievalSelectionHash || null };
  requestHash = stableHash(requestInput);
  if (existing.rowCount) {
    if (existing.rows[0].request_hash !== requestHash) throw new Error("Memory Manifest idempotency key was used with different input");
    return getAgentMemoryManifest(existing.rows[0].id);
  }
  if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(run.status)) throw new Error("Terminal Agent Run cannot create a Memory Manifest");
  const contextCandidates = await listAuthorizedAgentMemoryContextCandidates({
    runId,
    projectId: run.project_id,
    programId: run.program_id,
    agentId,
    roleId,
    informationCutoff: iso(run.information_cutoff),
    limit: 100
  });
  const { candidates, relationships } = contextCandidates;
  const effectiveRetrievalSelection = retrievalSelection || buildMemoryRetrievalSelection({ candidates });
  const retrievalVerification = verifyMemoryRetrievalSelection(effectiveRetrievalSelection, candidates);
  if (retrievalVerification.status !== "passed") {
    const error = new Error("Memory retrieval selection failed verification");
    error.code = "MEMORY_RETRIEVAL_SELECTION_INVALID";
    error.details = { findings: retrievalVerification.findings };
    throw error;
  }
  await assertDenseSelectionCurrent(effectiveRetrievalSelection, new Map(candidates.map((memory) => [memory.id, memory])));
  const retrievalRankById = new Map(effectiveRetrievalSelection.orderedCandidateIds.map((memoryId, index) => [memoryId, index + 1]));
  const rankedCandidates = candidates.map((memory) => ({ ...memory, retrievalRank: retrievalRankById.get(memory.id) }));
  const selection = planMemorySelection({ candidates: rankedCandidates, relationships, softTokenBudget, hardTokenLimit, maxItems, relationshipTokenBudget });
  const retrievalById = new Map(effectiveRetrievalSelection.ranking.map((item) => [item.memoryId, item]));
  const candidateSummaries = candidates.map((memory) => ({
    memoryId: memory.id,
    scopeType: memory.scopeType,
    memoryType: memory.memoryType,
    trustLevel: memory.trustLevel,
    effectiveStatus: memory.effectiveStatus,
    confidence: memory.confidence,
    importance: memory.importance,
    estimatedModelInputTokens: selection.tokenEstimates[memory.id],
    contentPreview: JSON.stringify(memory.content).slice(0, 240),
    sourceRefs: memory.sourceRefs.slice(0, 10),
    relationOnly: memory.relationOnly === true,
    retrieval: retrievalById.get(memory.id) || null
  }));
  const manifestId = makeId("MMF");
  await query(
    `INSERT INTO agent_memory_manifests (
      id, run_id, run_state_version, step_id, project_id, program_id, agent_id, role_id,
      information_cutoff, purpose, manifest_version, status, candidate_ids,
      candidate_summaries, selected_ids, overflow_ids, excluded, token_estimates,
      selected_tokens, soft_token_budget, hard_token_limit, max_items,
      base_candidate_ids, relationship_edges, required_related_ids,
      relationship_overflow_ids, relationship_excluded, relationship_review_reasons,
      relationship_token_budget, relationship_expansion_tokens, relationship_blocked,
      relationship_hash, idempotency_key, request_hash, selection_hash,
      retrieval_selection, retrieval_selection_hash
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'memory-manifest-v3', $11,
      $12::jsonb, $13::jsonb, $14::jsonb, $15::jsonb, $16::jsonb, $17::jsonb,
      $18, $19, $20, $21, $22::jsonb, $23::jsonb, $24::jsonb,
      $25::jsonb, $26::jsonb, $27::jsonb, $28, $29, $30, $31, $32, $33, $34,
      $35::jsonb, $36)`,
    [manifestId, runId, Number(run.state_version), stepId, run.project_id, run.program_id, agentId, roleId,
      run.information_cutoff, purpose, selection.status, JSON.stringify(selection.candidateIds),
      JSON.stringify(candidateSummaries), JSON.stringify(selection.selectedIds),
      JSON.stringify(selection.overflowIds), JSON.stringify(selection.excluded),
      JSON.stringify(selection.tokenEstimates), selection.selectedTokens, softTokenBudget,
      hardTokenLimit, maxItems, JSON.stringify(selection.baseCandidateIds),
      JSON.stringify(selection.relationshipEdges), JSON.stringify(selection.requiredRelatedIds),
      JSON.stringify(selection.relationshipOverflowIds), JSON.stringify(selection.relationshipExcluded),
      JSON.stringify(selection.relationshipReviewReasons), selection.relationshipTokenBudget,
      selection.relationshipExpansionTokens, selection.relationshipBlocked, selection.relationshipHash,
      idempotencyKey, requestHash, selection.selectionHash,
      JSON.stringify(effectiveRetrievalSelection), effectiveRetrievalSelection.retrievalSelectionHash]
  );
  return getAgentMemoryManifest(manifestId);
}

export async function decideAgentMemoryManifest({ manifestId, action, requestedMemoryIds, requestedSoftTokenBudget, reason, researcherConfirmed, idempotencyKey }) {
  if (researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Memory Manifest decisions");
  await withTransaction(async (client) => {
    const manifestResult = await client.query("SELECT * FROM agent_memory_manifests WHERE id = $1 FOR SHARE", [manifestId]);
    if (!manifestResult.rowCount) throw new Error("Memory Manifest not found");
    const existing = await client.query("SELECT * FROM agent_memory_manifest_decisions WHERE manifest_id = $1", [manifestId]);
    if (existing.rowCount) {
      if (existing.rows[0].idempotency_key !== idempotencyKey || existing.rows[0].action !== action) {
        const error = new Error("Memory Manifest already has a terminal researcher decision");
        error.code = "MEMORY_MANIFEST_DECIDED";
        throw error;
      }
      return;
    }
    const row = manifestResult.rows[0];
    const decision = decideMemorySelection({
      manifest: {
        status: row.status,
        candidateIds: row.candidate_ids,
        selectedIds: row.selected_ids,
        tokenEstimates: row.token_estimates,
        softTokenBudget: Number(row.soft_token_budget),
        hardTokenLimit: Number(row.hard_token_limit),
        maxItems: Number(row.max_items),
        baseCandidateIds: row.base_candidate_ids,
        requiredRelatedIds: row.required_related_ids,
        relationshipBlocked: row.relationship_blocked,
        relationshipEdges: row.relationship_edges
      },
      action,
      requestedMemoryIds,
      requestedSoftTokenBudget
    });
    await client.query(
      `INSERT INTO agent_memory_manifest_decisions (
        id, manifest_id, run_id, action, status, requested_memory_ids,
        requested_soft_token_budget, final_selected_ids, final_selected_tokens,
        final_soft_token_budget, reason, researcher_confirmed, idempotency_key,
        decision_hash
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb, $9, $10,
        $11, TRUE, $12, $13)`,
      [makeId("MMD"), manifestId, row.run_id, action, decision.status,
        JSON.stringify(requestedMemoryIds || []), requestedSoftTokenBudget,
        JSON.stringify(decision.finalSelectedIds), decision.finalSelectedTokens,
        decision.finalSoftTokenBudget, reason, idempotencyKey, decision.decisionHash]
    );
  });
  return getAgentMemoryManifest(manifestId);
}

export async function loadReadyMemoryManifestItems(manifestId) {
  const manifest = await getAgentMemoryManifest(manifestId);
  if (manifest.effectiveStatus === "cancelled") throw new Error("Memory Manifest was cancelled by the researcher");
  if (!(["ready", "approved"].includes(manifest.effectiveStatus))) {
    const error = new Error("Memory Manifest requires a researcher decision before Context assembly");
    error.code = "MEMORY_MANIFEST_DECISION_REQUIRED";
    throw error;
  }
  const selectedIds = manifest.decision?.finalSelectedIds || manifest.selectedIds;
  const runState = await query("SELECT state_version FROM agent_runs WHERE id = $1", [manifest.runId]);
  if (!runState.rowCount || Number(runState.rows[0].state_version) !== manifest.runStateVersion) {
    const error = new Error("Memory Manifest is stale because the Run state changed");
    error.code = "MEMORY_MANIFEST_STALE";
    error.details = { manifestRunStateVersion: manifest.runStateVersion, currentRunStateVersion: runState.rowCount ? Number(runState.rows[0].state_version) : null };
    throw error;
  }
  const currentContext = await listAuthorizedAgentMemoryContextCandidates({
    runId: manifest.runId,
    projectId: manifest.projectId,
    programId: manifest.programId,
    agentId: manifest.agentId,
    roleId: manifest.roleId,
    informationCutoff: manifest.informationCutoff,
    limit: 100
  });
  const currentCandidates = currentContext.candidates;
  if (manifest.retrievalSelection) {
    const retrievalVerification = verifyMemoryRetrievalSelection(manifest.retrievalSelection, currentCandidates);
    if (retrievalVerification.status !== "passed" || manifest.retrievalSelection.retrievalSelectionHash !== manifest.retrievalSelectionHash) {
      const error = new Error("Memory Manifest is stale because its retrieval selection changed");
      error.code = "MEMORY_MANIFEST_STALE";
      throw error;
    }
  }
  const currentRelationshipPlan = planMemorySelection({
    candidates: currentCandidates,
    relationships: currentContext.relationships,
    softTokenBudget: manifest.softTokenBudget,
    hardTokenLimit: manifest.hardTokenLimit,
    maxItems: manifest.maxItems,
    relationshipTokenBudget: manifest.relationshipTokenBudget
  });
  if (currentRelationshipPlan.relationshipHash !== manifest.relationshipHash) {
    const error = new Error("Memory Manifest is stale because its Memory relationship graph changed");
    error.code = "MEMORY_MANIFEST_STALE";
    throw error;
  }
  const byId = new Map(currentCandidates.map((memory) => [memory.id, memory]));
  if (selectedIds.some((memoryId) => !byId.has(memoryId))) {
    const error = new Error("Memory Manifest is stale because a selected Memory is no longer authorized");
    error.code = "MEMORY_MANIFEST_STALE";
    throw error;
  }
  if (manifest.retrievalSelection?.mode === "dense-hybrid") {
    await assertDenseSelectionCurrent(manifest.retrievalSelection, byId, selectedIds, "MEMORY_MANIFEST_STALE");
  }
  await recordAgentMemoryAccess({
    memoryIds: selectedIds,
    runId: manifest.runId,
    agentId: manifest.agentId,
    roleId: manifest.roleId,
    informationCutoff: manifest.informationCutoff
  });
  return { manifest, memoryItems: selectedIds.map((memoryId) => byId.get(memoryId)) };
}

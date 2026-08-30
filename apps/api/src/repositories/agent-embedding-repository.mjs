import crypto from "node:crypto";
import {
  EMBEDDING_INPUT_SCHEMA_VERSION,
  canonicalMemoryEmbeddingInput,
  defineVectorIndexProfile,
  evaluateDenseRetrievalProfile,
  memoryEmbeddingInputHash,
  normalizeEmbeddingVector,
  rankDenseMemoryCandidates
} from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";
import {
  getAgentMemoryItem,
  listAuthorizedAgentMemoryCandidates
} from "./agent-memory-repository.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

function stableHash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function mapProfile(row) {
  return {
    id: row.id,
    version: Number(row.version),
    status: row.status,
    providerType: row.provider_type,
    modelRef: row.model_ref,
    dimensions: Number(row.dimensions),
    distanceMetric: row.distance_metric,
    normalization: row.normalization,
    inputSchemaVersion: row.input_schema_version,
    maxInputCharacters: Number(row.max_input_characters),
    configuration: row.configuration,
    contentHash: row.content_hash,
    createdBy: row.created_by,
    researcherConfirmed: row.researcher_confirmed,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapEmbedding(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    memoryId: row.memory_id,
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    recordStatus: row.record_status,
    effectiveStatus: row.invalidation_event_id ? "invalidated" : row.record_status,
    invalidationReasonCode: row.invalidation_reason_code || null,
    memoryInputHash: row.memory_input_hash,
    sourceRefsHash: row.source_refs_hash,
    informationCutoff: iso(row.information_cutoff),
    dimensions: Number(row.dimensions),
    vector: row.embedding.map(Number),
    vectorNorm: Number(row.vector_norm),
    vectorHash: row.vector_hash,
    createdInRunId: row.created_in_run_id,
    createdBy: row.created_by,
    requestHash: row.request_hash,
    createdAt: iso(row.created_at)
  };
}

function mapEvaluation(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    evaluatorVersion: row.evaluator_version,
    status: row.status,
    caseDefinitions: row.case_definitions,
    metrics: row.metrics,
    gates: row.gates,
    caseResults: row.case_results,
    evaluationHash: row.evaluation_hash,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    runId: row.run_id,
    projectId: row.project_id,
    programId: row.program_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    informationCutoff: iso(row.information_cutoff),
    evaluationKind: row.evaluation_kind,
    queryHash: row.query_hash,
    candidateIds: row.candidate_ids,
    expectedMemoryIds: row.expected_memory_ids,
    inputHashes: row.input_hashes,
    modelDigest: row.model_digest,
    createdAt: iso(row.created_at)
  };
}

function mapApproval(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    evaluationId: row.evaluation_id,
    decision: row.decision,
    profileContentHash: row.profile_content_hash,
    evaluationHash: row.evaluation_hash,
    modelDigest: row.model_digest,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapEvaluationCase(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    projectId: row.project_id,
    sourceRunId: row.source_run_id,
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    agentId: row.agent_id,
    roleId: row.role_id,
    informationCutoff: iso(row.information_cutoff),
    name: row.name,
    split: row.split,
    queryText: row.query_text,
    queryHash: row.query_hash,
    candidateIds: row.candidate_ids,
    expectedMemoryIds: row.expected_memory_ids,
    inputHashes: row.input_hashes,
    sourceRefs: row.source_refs,
    reason: row.reason,
    status: row.status,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapEvaluationSet(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    projectId: row.project_id,
    sourceRunId: row.source_run_id,
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    caseIds: row.case_ids,
    evaluationIds: row.evaluation_ids,
    thresholdPolicy: row.threshold_policy,
    metrics: row.metrics,
    gates: row.gates,
    status: row.status,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function createAgentEmbeddingProfile({
  profileId,
  status = "evaluation",
  providerType,
  modelRef,
  dimensions,
  distanceMetric = "cosine",
  normalization = "l2",
  inputSchemaVersion = EMBEDDING_INPUT_SCHEMA_VERSION,
  maxInputCharacters = 12000,
  configuration = {},
  createdBy = "harness",
  researcherConfirmed = false,
  idempotencyKey
}) {
  if (!profileId || !["evaluation", "approved", "disabled"].includes(status)) throw new Error("Embedding Profile input is invalid");
  if (!["openai-compatible", "local", "test"].includes(providerType)) throw new Error("Embedding Profile provider is unsupported");
  if (!modelRef || !Number.isInteger(dimensions) || dimensions < 2 || dimensions > 4096) throw new Error("Embedding Profile model or dimensions are invalid");
  if (distanceMetric !== "cosine" || normalization !== "l2") throw new Error("Only L2-normalized cosine Embedding Profiles are supported");
  if (!Number.isInteger(maxInputCharacters) || maxInputCharacters < 128 || maxInputCharacters > 100000) throw new Error("Embedding Profile input limit is invalid");
  if (!idempotencyKey) throw new Error("Embedding Profile idempotency key is required");
  if (status === "approved") {
    const error = new Error("Approved Embedding Profiles require the not-yet-connected version-bound researcher approval ledger");
    error.code = "EMBEDDING_PROFILE_APPROVAL_NOT_CONNECTED";
    throw error;
  }
  const descriptor = { profileId, status, providerType, modelRef, dimensions, distanceMetric, normalization, inputSchemaVersion, maxInputCharacters, configuration };
  const contentHash = stableHash(descriptor);
  let stored;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_embedding_profiles WHERE idempotency_key = $1", [idempotencyKey]);
    if (existing.rowCount) {
      if (existing.rows[0].content_hash !== contentHash) throw new Error("Embedding Profile idempotency key was used with different input");
      stored = existing.rows[0];
      return;
    }
    const latest = await client.query("SELECT version FROM agent_embedding_profiles WHERE id = $1 ORDER BY version DESC LIMIT 1 FOR UPDATE", [profileId]);
    const version = Number(latest.rows[0]?.version || 0) + 1;
    const inserted = await client.query(
      `INSERT INTO agent_embedding_profiles (
        id, version, status, provider_type, model_ref, dimensions,
        distance_metric, normalization, input_schema_version,
        max_input_characters, configuration, content_hash, created_by,
        researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, $15)
      RETURNING *`,
      [profileId, version, status, providerType, modelRef, dimensions,
        distanceMetric, normalization, inputSchemaVersion, maxInputCharacters,
        JSON.stringify(configuration), contentHash, createdBy, researcherConfirmed === true, idempotencyKey]
    );
    stored = inserted.rows[0];
  });
  return mapProfile(stored);
}

export async function getAgentEmbeddingProfile(profileId, version = null) {
  const result = version == null
    ? await query("SELECT * FROM agent_embedding_profiles WHERE id = $1 ORDER BY version DESC LIMIT 1", [profileId])
    : await query("SELECT * FROM agent_embedding_profiles WHERE id = $1 AND version = $2", [profileId, version]);
  if (!result.rowCount) throw new Error("Embedding Profile not found");
  return mapProfile(result.rows[0]);
}

export async function getAgentEmbeddingEvaluationCase(caseId) {
  const result = await query("SELECT * FROM agent_embedding_evaluation_cases WHERE id = $1", [caseId]);
  if (!result.rowCount) throw new Error("Embedding Evaluation Case not found");
  return mapEvaluationCase(result.rows[0]);
}

export async function listRunAgentEmbeddingEvaluationCases(runId) {
  const result = await query("SELECT * FROM agent_embedding_evaluation_cases WHERE source_run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapEvaluationCase);
}

export async function createAgentEmbeddingEvaluationCase({
  projectId,
  sourceRunId,
  profileId,
  profileVersion,
  agentId,
  roleId,
  informationCutoff,
  name,
  split,
  queryText,
  queryHash,
  candidateIds,
  expectedMemoryIds,
  inputHashes,
  sourceRefs,
  reason,
  createdBy = "researcher",
  idempotencyKey
}) {
  const existing = await query("SELECT * FROM agent_embedding_evaluation_cases WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].query_hash !== queryHash || existing.rows[0].source_run_id !== sourceRunId) throw new Error("Embedding Evaluation Case idempotency key was used with different input");
    return { case: mapEvaluationCase(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_embedding_evaluation_cases (
      id, project_id, source_run_id, profile_id, profile_version, agent_id,
      role_id, information_cutoff, name, split, query_text, query_hash,
      candidate_ids, expected_memory_ids, input_hashes, source_refs, reason,
      status, researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
      $13::jsonb, $14::jsonb, $15::jsonb, $16::jsonb, $17, 'active', TRUE, $18, $19)
    RETURNING *`,
    [makeId("EMC"), projectId, sourceRunId, profileId, profileVersion, agentId,
      roleId, informationCutoff, name, split, queryText, queryHash,
      JSON.stringify(candidateIds), JSON.stringify(expectedMemoryIds), JSON.stringify(inputHashes), JSON.stringify(sourceRefs), reason, createdBy, idempotencyKey]
  );
  return { case: mapEvaluationCase(result.rows[0]), created: true };
}

export async function listEmbeddingEvaluationSets(profileId = null) {
  const result = profileId
    ? await query("SELECT * FROM agent_embedding_evaluation_sets WHERE profile_id = $1 ORDER BY sequence DESC", [profileId])
    : await query("SELECT * FROM agent_embedding_evaluation_sets ORDER BY sequence DESC");
  return result.rows.map(mapEvaluationSet);
}

export async function listRunAgentEmbeddingEvaluationSets(runId) {
  const result = await query("SELECT * FROM agent_embedding_evaluation_sets WHERE source_run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapEvaluationSet);
}

export async function getAgentEmbeddingEvaluationSetByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_embedding_evaluation_sets WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapEvaluationSet(result.rows[0]) : null;
}

export async function createAgentEmbeddingEvaluationSet({
  projectId,
  sourceRunId,
  profileId,
  profileVersion,
  caseIds,
  evaluationIds,
  thresholdPolicy,
  metrics,
  gates,
  status,
  reason,
  createdBy = "researcher",
  idempotencyKey
}) {
  const existing = await query("SELECT * FROM agent_embedding_evaluation_sets WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].source_run_id !== sourceRunId || existing.rows[0].profile_id !== profileId || existing.rows[0].status !== status) throw new Error("Embedding Evaluation Set idempotency key was used with different input");
    return { set: mapEvaluationSet(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_embedding_evaluation_sets (
      id, project_id, source_run_id, profile_id, profile_version,
      case_ids, evaluation_ids, threshold_policy, metrics, gates, status,
      reason, researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb,
      $9::jsonb, $10::jsonb, $11, $12, TRUE, $13, $14)
    RETURNING *`,
    [makeId("EMSET"), projectId, sourceRunId, profileId, profileVersion,
      JSON.stringify(caseIds), JSON.stringify(evaluationIds), JSON.stringify(thresholdPolicy),
      JSON.stringify(metrics), JSON.stringify(gates), status, reason, createdBy, idempotencyKey]
  );
  return { set: mapEvaluationSet(result.rows[0]), created: true };
}

export async function createAgentMemoryEmbeddingRecord({ memoryId, profileId, profileVersion, vector, createdInRunId = null, createdBy = "embedding-adapter", idempotencyKey }) {
  const [memory, profile] = await Promise.all([
    getAgentMemoryItem(memoryId),
    getAgentEmbeddingProfile(profileId, profileVersion)
  ]);
  if (!["active", "verified"].includes(memory.effectiveStatus)) throw new Error("Only active or verified Memory can be embedded");
  if (!["evaluation", "approved"].includes(profile.status)) throw new Error("Disabled Embedding Profile cannot create records");
  const embeddingInput = canonicalMemoryEmbeddingInput(memory);
  if (JSON.stringify(embeddingInput).length > profile.maxInputCharacters) throw new Error("Memory exceeds the Embedding Profile input limit");
  const normalized = normalizeEmbeddingVector(vector, profile.dimensions);
  const memoryInputHash = memoryEmbeddingInputHash(memory);
  const sourceRefsHash = stableHash(memory.sourceRefs || []);
  const requestHash = stableHash({ memoryInputHash, profileId, profileVersion, vectorHash: normalized.vectorHash });
  const approval = await query(
    `SELECT approval.id FROM agent_embedding_profile_approvals approval
     JOIN agent_embedding_profile_evaluations evaluation
       ON evaluation.id = approval.evaluation_id
      AND evaluation.profile_id = approval.profile_id
      AND evaluation.profile_version = approval.profile_version
     WHERE approval.profile_id = $1 AND approval.profile_version = $2
       AND approval.decision = 'approved' AND evaluation.status = 'passed'`,
    [profileId, profileVersion]
  );
  let embeddingId;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT id, request_hash FROM agent_memory_embeddings WHERE idempotency_key = $1", [idempotencyKey]);
    if (existing.rowCount) {
      if (existing.rows[0].request_hash !== requestHash) throw new Error("Memory Embedding idempotency key was used with different input");
      embeddingId = existing.rows[0].id;
      return;
    }
    embeddingId = makeId("MEMB");
    const inserted = await client.query(
      `INSERT INTO agent_memory_embeddings (
        id, memory_id, profile_id, profile_version, record_status,
        memory_input_hash, source_refs_hash, information_cutoff, dimensions,
        embedding, vector_norm, vector_hash, created_in_run_id, created_by,
        request_hash, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::double precision[], $11, $12, $13, $14, $15, $16)
      ON CONFLICT (memory_id, profile_id, profile_version, memory_input_hash) DO NOTHING
      RETURNING id`,
      [embeddingId, memoryId, profileId, profileVersion, approval.rowCount ? "active" : "evaluation",
        memoryInputHash, sourceRefsHash, memory.informationCutoff, normalized.dimensions,
        normalized.vector, normalized.norm, normalized.vectorHash, createdInRunId,
        createdBy, requestHash, idempotencyKey]
    );
    if (!inserted.rowCount) {
      const stored = await client.query(
        "SELECT id FROM agent_memory_embeddings WHERE memory_id = $1 AND profile_id = $2 AND profile_version = $3 AND memory_input_hash = $4",
        [memoryId, profileId, profileVersion, memoryInputHash]
      );
      embeddingId = stored.rows[0].id;
      return;
    }
    await client.query(
      `INSERT INTO agent_memory_embedding_events (
        id, embedding_id, memory_id, event_type, reason_code, payload, idempotency_key
      ) VALUES ($1, $2, $3, 'created', 'EMBEDDING_RECORDED', $4::jsonb, $5)`,
      [makeId("EMBE"), embeddingId, memoryId,
        JSON.stringify({ profileId, profileVersion, memoryInputHash, vectorHash: normalized.vectorHash }),
        `embedding-created:${embeddingId}`]
    );
  });
  return getAgentMemoryEmbedding(embeddingId);
}

export async function getAgentMemoryEmbedding(embeddingId) {
  const result = await query(
    `SELECT embedding.*, invalidation.id AS invalidation_event_id,
      invalidation.reason_code AS invalidation_reason_code
     FROM agent_memory_embeddings embedding
     LEFT JOIN LATERAL (
       SELECT id, reason_code FROM agent_memory_embedding_events event
       WHERE event.embedding_id = embedding.id AND event.event_type = 'invalidated'
       ORDER BY sequence DESC LIMIT 1
     ) invalidation ON TRUE
     WHERE embedding.id = $1`,
    [embeddingId]
  );
  if (!result.rowCount) throw new Error("Memory Embedding not found");
  return mapEmbedding(result.rows[0]);
}

export async function recordAgentEmbeddingProfileEvaluation({
  profileId,
  profileVersion,
  cases,
  caseDefinitions = cases,
  runId = null,
  projectId = null,
  programId = null,
  agentId = null,
  roleId = null,
  informationCutoff = null,
  evaluationKind = "profile-fixture",
  queryHash = null,
  candidateIds = [],
  expectedMemoryIds = [],
  inputHashes = {},
  modelDigest = null,
  createdBy = "harness-evaluator",
  idempotencyKey
}) {
  const profile = await getAgentEmbeddingProfile(profileId, profileVersion);
  const evaluation = evaluateDenseRetrievalProfile({ profile, cases });
  const existing = await query("SELECT * FROM agent_embedding_profile_evaluations WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].evaluation_hash !== evaluation.evaluationHash) throw new Error("Embedding evaluation idempotency key was used with different input");
    return mapEvaluation(existing.rows[0]);
  }
  const result = await query(
    `INSERT INTO agent_embedding_profile_evaluations (
      id, profile_id, profile_version, evaluator_version, status,
      case_definitions, metrics, gates, case_results, evaluation_hash,
      created_by, idempotency_key, run_id, project_id, program_id, agent_id,
      role_id, information_cutoff, evaluation_kind, query_hash, candidate_ids,
      expected_memory_ids, input_hashes, model_digest
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11, $12,
      $13, $14, $15, $16, $17, $18, $19, $20, $21::jsonb, $22::jsonb, $23::jsonb, $24)
    RETURNING *`,
    [makeId("EMEV"), profileId, profileVersion, evaluation.evaluatorVersion, evaluation.status,
      JSON.stringify(caseDefinitions), JSON.stringify(evaluation.metrics), JSON.stringify(evaluation.gates),
      JSON.stringify(evaluation.cases), evaluation.evaluationHash, createdBy, idempotencyKey,
      runId, projectId, programId, agentId, roleId, informationCutoff, evaluationKind,
      queryHash, JSON.stringify(candidateIds), JSON.stringify(expectedMemoryIds),
      JSON.stringify(inputHashes), modelDigest]
  );
  return mapEvaluation(result.rows[0]);
}

export async function getAgentEmbeddingProfileEvaluationByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_embedding_profile_evaluations WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapEvaluation(result.rows[0]) : null;
}

export async function listRunAgentEmbeddingEvaluations(runId) {
  const result = await query("SELECT * FROM agent_embedding_profile_evaluations WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapEvaluation);
}

export async function recordAgentEmbeddingProfileApproval({
  profileId,
  profileVersion,
  evaluationId,
  decision,
  expectedProfileContentHash,
  expectedEvaluationHash,
  modelDigest,
  reason,
  researcherConfirmed,
  createdBy = "researcher",
  idempotencyKey
}) {
  if (researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Embedding Profile decisions");
  if (!["approved", "rejected"].includes(decision)) throw new Error("Unsupported Embedding Profile decision");
  if (!/^[a-f0-9]{64}$/i.test(modelDigest || "")) throw new Error("Embedding model digest must be a full 64-character hex digest");
  let approvalId;
  await withTransaction(async (client) => {
    const existingKey = await client.query("SELECT * FROM agent_embedding_profile_approvals WHERE idempotency_key = $1", [idempotencyKey]);
    if (existingKey.rowCount) {
      const existing = existingKey.rows[0];
      if (existing.profile_id !== profileId || Number(existing.profile_version) !== Number(profileVersion)
          || existing.evaluation_id !== evaluationId || existing.decision !== decision
          || existing.profile_content_hash !== expectedProfileContentHash
          || existing.evaluation_hash !== expectedEvaluationHash
          || existing.model_digest !== modelDigest || existing.reason !== reason) {
        const error = new Error("Embedding Profile approval idempotency key was used with different input");
        error.code = "EMBEDDING_PROFILE_IDEMPOTENCY_CONFLICT";
        throw error;
      }
      approvalId = existing.id;
      return;
    }
    const existingDecision = await client.query(
      "SELECT id FROM agent_embedding_profile_approvals WHERE profile_id = $1 AND profile_version = $2",
      [profileId, profileVersion]
    );
    if (existingDecision.rowCount) {
      const error = new Error("Embedding Profile version already has a terminal researcher decision");
      error.code = "EMBEDDING_PROFILE_DECIDED";
      throw error;
    }
    const profileResult = await client.query(
      "SELECT * FROM agent_embedding_profiles WHERE id = $1 AND version = $2 FOR SHARE",
      [profileId, profileVersion]
    );
    if (!profileResult.rowCount) throw new Error("Embedding Profile not found");
    const profile = profileResult.rows[0];
    const evaluationResult = await client.query(
      "SELECT * FROM agent_embedding_profile_evaluations WHERE id = $1 AND profile_id = $2 AND profile_version = $3 FOR SHARE",
      [evaluationId, profileId, profileVersion]
    );
    if (!evaluationResult.rowCount) {
      const error = new Error("Embedding Profile Evaluation does not match the exact Profile version");
      error.code = "EMBEDDING_PROFILE_STALE";
      throw error;
    }
    const evaluation = evaluationResult.rows[0];
    if (profile.content_hash !== expectedProfileContentHash || evaluation.evaluation_hash !== expectedEvaluationHash
        || String(profile.configuration?.modelDigest || "") !== modelDigest) {
      const error = new Error("Embedding Profile, Evaluation, or model digest changed before approval");
      error.code = "EMBEDDING_PROFILE_STALE";
      throw error;
    }
    if (decision === "approved" && evaluation.status !== "passed") {
      const error = new Error("Only a passing Embedding Evaluation can be approved");
      error.code = "EMBEDDING_PROFILE_EVALUATION_REQUIRED";
      throw error;
    }
    approvalId = makeId("EMAP");
    await client.query(
      `INSERT INTO agent_embedding_profile_approvals (
        id, profile_id, profile_version, evaluation_id, decision,
        profile_content_hash, evaluation_hash, model_digest, reason,
        researcher_confirmed, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, $10, $11)`,
      [approvalId, profileId, profileVersion, evaluationId, decision,
        expectedProfileContentHash, expectedEvaluationHash, modelDigest,
        reason, createdBy, idempotencyKey]
    );
  });
  return getAgentEmbeddingProfileApproval(approvalId);
}

export async function getAgentEmbeddingProfileApproval(approvalId) {
  const result = await query("SELECT * FROM agent_embedding_profile_approvals WHERE id = $1", [approvalId]);
  if (!result.rowCount) throw new Error("Embedding Profile Approval not found");
  return mapApproval(result.rows[0]);
}

export async function getApprovedAgentEmbeddingProfile(profileId = null, profileVersion = null) {
  const values = [];
  const clauses = ["approval.decision = 'approved'", "evaluation.status = 'passed'", "approval.profile_content_hash = profile.content_hash"];
  if (profileId) { values.push(profileId); clauses.push(`profile.id = $${values.length}`); }
  if (profileVersion != null) { values.push(Number(profileVersion)); clauses.push(`profile.version = $${values.length}`); }
  const result = await query(
    `SELECT profile.*, approval.id AS approval_id, approval.model_digest AS approval_model_digest,
      approval.evaluation_id AS approval_evaluation_id, approval.evaluation_hash AS approval_evaluation_hash
     FROM agent_embedding_profile_approvals approval
     JOIN agent_embedding_profiles profile
       ON profile.id = approval.profile_id AND profile.version = approval.profile_version
     JOIN agent_embedding_profile_evaluations evaluation
       ON evaluation.id = approval.evaluation_id
      AND evaluation.profile_id = approval.profile_id
      AND evaluation.profile_version = approval.profile_version
     WHERE ${clauses.join(" AND ")}
     ORDER BY approval.sequence DESC LIMIT 1`,
    values
  );
  if (!result.rowCount) {
    const error = new Error("Dense retrieval requires an approved passing Embedding Profile");
    error.code = "EMBEDDING_PROFILE_NOT_APPROVED";
    throw error;
  }
  return {
    profile: mapProfile(result.rows[0]),
    approval: {
      id: result.rows[0].approval_id,
      modelDigest: result.rows[0].approval_model_digest,
      evaluationId: result.rows[0].approval_evaluation_id,
      evaluationHash: result.rows[0].approval_evaluation_hash
    }
  };
}

export async function getDeploymentReadyAgentEmbeddingProfile(profileId = null, profileVersion = null) {
  const approved = await getApprovedAgentEmbeddingProfile(profileId, profileVersion);
  const sets = await query(
    `SELECT * FROM agent_embedding_evaluation_sets
     WHERE profile_id = $1 AND profile_version = $2 AND status = 'passed'
     ORDER BY sequence DESC`,
    [approved.profile.id, approved.profile.version]
  );
  for (const row of sets.rows) {
    const caseIds = row.case_ids || [];
    if (caseIds.length < 2 || Number(row.metrics?.heldOutCaseCount || 0) < 2 || row.gates?.heldOutCases !== true || row.gates?.noUnauthorizedOrStaleLeaks !== true) continue;
    const cases = await query("SELECT * FROM agent_embedding_evaluation_cases WHERE id = ANY($1::text[]) AND status = 'active'", [caseIds]);
    if (cases.rowCount !== caseIds.length || cases.rows.some((item) => item.profile_id !== approved.profile.id || Number(item.profile_version) !== Number(approved.profile.version) || item.split !== "held-out") || new Set(cases.rows.map((item) => item.query_hash)).size < 2) continue;
    return { ...approved, evaluationSet: mapEvaluationSet(row) };
  }
  const error = new Error("Dense Manifest selection requires a passing diverse held-out Evaluation Set");
  error.code = "EMBEDDING_DEPLOYMENT_EVALUATION_SET_REQUIRED";
  throw error;
}

export async function getAgentVectorIndexCapability(dimensions = null) {
  const result = await query(
    `SELECT available.default_version, available.installed_version,
      installed.extversion
     FROM pg_available_extensions available
     LEFT JOIN pg_extension installed ON installed.extname = available.name
     WHERE available.name = 'vector'`
  );
  const row = result.rows[0] || null;
  const targetDimensions = Number(dimensions);
  const dimensionReady = Number.isInteger(targetDimensions) && targetDimensions >= 2 && targetDimensions <= 4096;
  return {
    currentBackend: "postgresql-array-exact",
    arrayProfile: dimensionReady ? defineVectorIndexProfile({ backend: "postgresql-array", dimensions: targetDimensions }) : null,
    pgvector: {
      available: Boolean(row),
      installed: Boolean(row?.extversion || row?.installed_version),
      defaultVersion: row?.default_version || null,
      installedVersion: row?.extversion || row?.installed_version || null,
      profile: dimensionReady ? defineVectorIndexProfile({ backend: "pgvector", dimensions: targetDimensions, exact: true }) : null
    },
    targetDimensions: dimensionReady ? targetDimensions : null,
    activationAllowed: false,
    reason: !dimensionReady ? "approved-stable-dimension-required" : !row ? "pgvector-extension-unavailable" : !(row.extversion || row.installed_version) ? "pgvector-extension-not-installed" : "parity-evaluation-required"
  };
}

export async function rankAuthorizedAgentMemoryEmbeddings({ profileId, profileVersion, queryVector, context, maxResults = 10, minScore = -1 }) {
  const profile = await getAgentEmbeddingProfile(profileId, profileVersion);
  const approval = await query(
    `SELECT approval.id FROM agent_embedding_profile_approvals approval
     JOIN agent_embedding_profile_evaluations evaluation
       ON evaluation.id = approval.evaluation_id
      AND evaluation.profile_id = approval.profile_id
      AND evaluation.profile_version = approval.profile_version
     WHERE approval.profile_id = $1 AND approval.profile_version = $2
       AND approval.decision = 'approved' AND evaluation.status = 'passed'
       AND approval.profile_content_hash = $3`,
    [profileId, profileVersion, profile.contentHash]
  );
  if (!approval.rowCount) {
    const error = new Error("Dense retrieval requires an approved Embedding Profile");
    error.code = "EMBEDDING_PROFILE_NOT_APPROVED";
    throw error;
  }
  const memories = await listAuthorizedAgentMemoryCandidates({ ...context, limit: 100 });
  if (!memories.length) return [];
  const embeddingResult = await query(
    `SELECT embedding.*, invalidation.id AS invalidation_event_id
     FROM agent_memory_embeddings embedding
     LEFT JOIN LATERAL (
       SELECT id FROM agent_memory_embedding_events event
       WHERE event.embedding_id = embedding.id AND event.event_type = 'invalidated'
       ORDER BY sequence DESC LIMIT 1
     ) invalidation ON TRUE
     WHERE embedding.memory_id = ANY($1::text[])
       AND embedding.profile_id = $2 AND embedding.profile_version = $3
       AND invalidation.id IS NULL`,
    [memories.map((memory) => memory.id), profileId, profileVersion]
  );
  const memoryById = new Map(memories.map((memory) => [memory.id, memory]));
  const candidates = embeddingResult.rows.flatMap((row) => {
    const memory = memoryById.get(row.memory_id);
    if (!memory || row.memory_input_hash !== memoryEmbeddingInputHash(memory)) return [];
    return [{
      memoryId: memory.id,
      embeddingId: row.id,
      vector: row.embedding.map(Number),
      importance: memory.importance,
      sourceRefs: memory.sourceRefs,
      authorized: true,
      lifecycleEligible: ["active", "verified"].includes(memory.effectiveStatus),
      cutoffEligible: !memory.informationCutoff || memory.informationCutoff <= context.informationCutoff
    }];
  });
  return rankDenseMemoryCandidates({ profile: { ...profile, status: "approved" }, queryVector, candidates, maxResults, minScore });
}

export async function getAgentEmbeddingRuntimeStatus() {
  const [profiles, evaluations, approvals, evaluationSets, counts] = await Promise.all([
    query("SELECT * FROM agent_embedding_profiles ORDER BY id, version DESC"),
    query("SELECT * FROM agent_embedding_profile_evaluations ORDER BY sequence DESC"),
    query("SELECT * FROM agent_embedding_profile_approvals ORDER BY sequence DESC"),
    query("SELECT * FROM agent_embedding_evaluation_sets ORDER BY sequence DESC"),
    query(`SELECT
      (SELECT COUNT(*)::integer FROM agent_memory_embeddings) AS embedding_count,
      (SELECT COUNT(*)::integer FROM agent_memory_embedding_events WHERE event_type = 'invalidated') AS invalidation_count`)
  ]);
  const mappedProfiles = profiles.rows.map(mapProfile);
  const mappedEvaluations = evaluations.rows.map(mapEvaluation);
  const mappedApprovals = approvals.rows.map(mapApproval);
  const mappedEvaluationSets = evaluationSets.rows.map(mapEvaluationSet);
  const approved = mappedApprovals.find((approval) => approval.decision === "approved"
    && mappedEvaluations.some((evaluation) => evaluation.id === approval.evaluationId && evaluation.status === "passed")
    && mappedProfiles.some((profile) => profile.id === approval.profileId && profile.version === approval.profileVersion && profile.contentHash === approval.profileContentHash));
  const adapterConnected = String(process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS || "").toLowerCase() === "true";
  const denseManifestSelectionEnabled = String(process.env.AUTO_R_ENABLE_DENSE_MANIFEST_SELECTION || "").toLowerCase() === "true";
  const passingSet = approved ? mappedEvaluationSets.find((set) => set.profileId === approved.profileId && set.profileVersion === approved.profileVersion && set.status === "passed" && Number(set.metrics?.heldOutCaseCount || 0) >= 2 && set.gates?.heldOutCases === true && set.gates?.noUnauthorizedOrStaleLeaks === true) : null;
  const ready = Boolean(approved && passingSet && adapterConnected && denseManifestSelectionEnabled);
  const missingPrerequisites = [
    ...(!denseManifestSelectionEnabled ? ["dense-manifest-selection-disabled"] : []),
    ...(!adapterConnected ? ["embedding-adapter-disabled"] : []),
    ...(!approved ? ["approved-profile-required"] : []),
    ...(!passingSet ? ["passing-held-out-evaluation-set-required"] : [])
  ];
  const configuredDimensions = Number(process.env.OLLAMA_EMBEDDING_DIMENSIONS || 0);
  const vectorIndexCapability = await getAgentVectorIndexCapability(approved ? mappedProfiles.find((profile) => profile.id === approved.profileId && profile.version === approved.profileVersion)?.dimensions : configuredDimensions);
  return {
    ready,
    reason: ready ? "ready" : missingPrerequisites[0] || (mappedProfiles.length ? "no-approved-evaluated-profile" : "no-embedding-profile"),
    storage: "postgresql-double-precision-array",
    vectorIndex: false,
    vectorIndexCapability,
    adapterConnected,
    denseManifestSelectionEnabled,
    inputSchemaVersion: EMBEDDING_INPUT_SCHEMA_VERSION,
    profiles: mappedProfiles.map(({ configuration, idempotencyKey, ...profile }) => profile),
    evaluations: mappedEvaluations.map(({ caseDefinitions, caseResults, idempotencyKey, ...evaluation }) => evaluation),
    approvals: mappedApprovals.map(({ idempotencyKey, ...approval }) => approval),
    evaluationSets: mappedEvaluationSets.map(({ idempotencyKey, ...set }) => set),
    manifestReadiness: { ready, approvedProfileId: approved?.profileId || null, passingEvaluationSetId: passingSet?.id || null, missingPrerequisites },
    embeddingCount: Number(counts.rows[0].embedding_count),
    invalidationCount: Number(counts.rows[0].invalidation_count)
  };
}

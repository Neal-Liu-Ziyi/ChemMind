import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapDivergence(row) {
  return { id: row.id, sequence: Number(row.sequence), runId: row.run_id, projectId: row.project_id, profileId: row.profile_id, profileVersion: Number(row.profile_version), evaluationCaseId: row.evaluation_case_id, evaluationRunId: row.evaluation_run_id, divergenceVersion: row.divergence_version, profileContentHash: row.profile_content_hash, evaluationHash: row.evaluation_hash, failureType: row.failure_type, severity: row.severity, firstDivergencePoint: row.first_divergence_point, evidence: row.evidence, outcomeEvidenceRefs: row.outcome_evidence_refs, recoverable: row.recoverable, divergenceHash: row.divergence_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapCandidate(row) {
  return { id: row.id, sequence: Number(row.sequence), divergenceId: row.divergence_id, runId: row.run_id, projectId: row.project_id, parentProfileId: row.parent_profile_id, parentProfileVersion: Number(row.parent_profile_version), parentProfileContentHash: row.parent_profile_content_hash, generatorVersion: row.generator_version, rank: Number(row.rank), operation: row.operation, guideline: row.guideline, targetFailureType: row.target_failure_type, expectedBenefit: row.expected_benefit, risk: row.risk, applicability: row.applicability, automaticApplicationAllowed: row.automatic_application_allowed, candidateHash: row.candidate_hash, createdBy: row.created_by, createdAt: iso(row.created_at) };
}

function mapDecision(row) {
  return { id: row.id, sequence: Number(row.sequence), candidateId: row.candidate_id, divergenceId: row.divergence_id, parentProfileId: row.parent_profile_id, parentProfileVersion: Number(row.parent_profile_version), decision: row.decision, candidateHash: row.candidate_hash, parentProfileContentHash: row.parent_profile_content_hash, createdProfileVersion: row.created_profile_version == null ? null : Number(row.created_profile_version), createdProfileContentHash: row.created_profile_content_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapProfile(row) {
  return { id: row.id, version: Number(row.version), profileRef: `${row.id}-v${Number(row.version)}`, status: row.status, effectiveStatus: row.status, profileType: row.profile_type, agentRole: row.agent_role, observationType: row.observation_type, guidelines: row.guidelines, preservedInvariantTypes: row.preserved_invariant_types, removedCategories: row.removed_categories, preservationContractVersion: row.preservation_contract_version, parentVersion: row.parent_version == null ? null : Number(row.parent_version), contentHash: row.content_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

export async function getCompressionDivergence(divergenceId) {
  const result = await query("SELECT * FROM agent_compression_divergences WHERE id = $1", [divergenceId]);
  if (!result.rowCount) throw new Error("Compression Divergence not found");
  return mapDivergence(result.rows[0]);
}

export async function getCompressionGuidelineCandidate(candidateId) {
  const result = await query("SELECT * FROM agent_compression_guideline_candidates WHERE id = $1", [candidateId]);
  if (!result.rowCount) throw new Error("Compression Guideline Candidate not found");
  return mapCandidate(result.rows[0]);
}

export async function listRunCompressionDivergences(runId) {
  const result = await query("SELECT * FROM agent_compression_divergences WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapDivergence);
}

export async function listRunCompressionGuidelineCandidates(runId) {
  const result = await query("SELECT * FROM agent_compression_guideline_candidates WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapCandidate);
}

export async function listRunCompressionGuidelineDecisions(runId) {
  const result = await query("SELECT decision.* FROM agent_compression_guideline_decisions decision JOIN agent_compression_divergences divergence ON divergence.id = decision.divergence_id WHERE divergence.run_id = $1 ORDER BY decision.sequence", [runId]);
  return result.rows.map(mapDecision);
}

export async function listCompressionDivergences() {
  const result = await query("SELECT * FROM agent_compression_divergences ORDER BY sequence DESC");
  return result.rows.map(mapDivergence);
}

export async function listCompressionGuidelineCandidates() {
  const result = await query("SELECT * FROM agent_compression_guideline_candidates ORDER BY sequence DESC");
  return result.rows.map(mapCandidate);
}

export async function listCompressionGuidelineDecisions() {
  const result = await query("SELECT * FROM agent_compression_guideline_decisions ORDER BY sequence DESC");
  return result.rows.map(mapDecision);
}

export async function createCompressionDivergenceWithCandidates(input) {
  let stored;
  await withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [input.idempotencyKey]);
    const existing = await client.query("SELECT * FROM agent_compression_divergences WHERE idempotency_key = $1", [input.idempotencyKey]);
    if (existing.rowCount) {
      if (existing.rows[0].divergence_hash !== input.divergence.divergenceHash) throw new Error("Compression Divergence idempotency conflict");
      const candidates = await client.query("SELECT * FROM agent_compression_guideline_candidates WHERE divergence_id = $1 ORDER BY rank", [existing.rows[0].id]);
      stored = { divergence: mapDivergence(existing.rows[0]), candidates: candidates.rows.map(mapCandidate), created: false };
      return;
    }
    const divergenceId = makeId("CDIV");
    const divergenceResult = await client.query(
      `INSERT INTO agent_compression_divergences (
        id, run_id, project_id, profile_id, profile_version,
        evaluation_case_id, evaluation_run_id, divergence_version,
        profile_content_hash, evaluation_hash, failure_type, severity,
        first_divergence_point, evidence, outcome_evidence_refs, recoverable,
        divergence_hash, reason, researcher_confirmed, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
        $13, $14::jsonb, $15::jsonb, $16, $17, $18, TRUE, $19, $20)
      RETURNING *`,
      [divergenceId, input.runId, input.projectId, input.divergence.profileId,
        input.divergence.profileVersion, input.divergence.evaluationCaseId,
        input.divergence.evaluationRunId, input.divergence.divergenceVersion,
        input.divergence.profileContentHash, input.divergence.evaluationHash,
        input.divergence.failureType, input.divergence.severity,
        input.divergence.firstDivergencePoint, JSON.stringify(input.divergence.evidence),
        JSON.stringify(input.divergence.outcomeEvidenceRefs), input.divergence.recoverable,
        input.divergence.divergenceHash, input.reason, input.createdBy || "researcher",
        input.idempotencyKey]
    );
    const candidateRows = [];
    for (const candidate of input.candidates) {
      const result = await client.query(
        `INSERT INTO agent_compression_guideline_candidates (
          id, divergence_id, run_id, project_id, parent_profile_id,
          parent_profile_version, parent_profile_content_hash, generator_version,
          rank, operation, guideline, target_failure_type, expected_benefit,
          risk, applicability, automatic_application_allowed, candidate_hash,
          created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
          $13, $14, $15::jsonb, FALSE, $16, 'harness') RETURNING *`,
        [makeId("CGC"), divergenceId, input.runId, input.projectId,
          candidate.parentProfileId, candidate.parentProfileVersion,
          candidate.parentProfileContentHash, candidate.generatorVersion,
          candidate.rank, candidate.operation, candidate.guideline,
          candidate.targetFailureType, candidate.expectedBenefit, candidate.risk,
          JSON.stringify(candidate.applicability), candidate.candidateHash]
      );
      candidateRows.push(result.rows[0]);
    }
    stored = { divergence: mapDivergence(divergenceResult.rows[0]), candidates: candidateRows.map(mapCandidate), created: true };
  });
  return stored;
}

export async function decideCompressionGuidelineCandidateRecord(input) {
  let stored;
  await withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${input.parentProfileId}:${input.parentProfileVersion}`]);
    const candidateResult = await client.query("SELECT * FROM agent_compression_guideline_candidates WHERE id = $1", [input.candidateId]);
    if (!candidateResult.rowCount) throw new Error("Compression Guideline Candidate not found");
    const candidate = mapCandidate(candidateResult.rows[0]);
    const existing = await client.query("SELECT * FROM agent_compression_guideline_decisions WHERE candidate_id = $1", [candidate.id]);
    if (existing.rowCount) {
      const decision = mapDecision(existing.rows[0]);
      if (decision.idempotencyKey === input.idempotencyKey && decision.decision === input.decision) {
        const createdProfile = decision.createdProfileVersion == null ? null : mapProfile((await client.query("SELECT * FROM agent_context_compression_profiles WHERE id = $1 AND version = $2", [decision.parentProfileId, decision.createdProfileVersion])).rows[0]);
        stored = { decision, profile: createdProfile, created: false };
        return;
      }
      throw new Error("Compression Guideline Candidate already has a terminal decision");
    }
    let createdProfile = null;
    if (input.decision === "selected") {
      const selected = await client.query("SELECT 1 FROM agent_compression_guideline_decisions WHERE divergence_id = $1 AND decision = 'selected'", [candidate.divergenceId]);
      if (selected.rowCount) throw new Error("Compression Divergence already has a selected Guideline Candidate");
      const latest = await client.query("SELECT * FROM agent_context_compression_profiles WHERE id = $1 ORDER BY version DESC LIMIT 1 FOR UPDATE", [input.parentProfileId]);
      if (!latest.rowCount || Number(latest.rows[0].version) !== input.parentProfileVersion || latest.rows[0].content_hash !== input.parentProfileContentHash) throw new Error("Compression Guideline parent Profile is no longer the latest immutable version");
      const nextVersion = input.parentProfileVersion + 1;
      const profileResult = await client.query(
        `INSERT INTO agent_context_compression_profiles (
          id, version, status, profile_type, agent_role, observation_type,
          guidelines, preserved_invariant_types, removed_categories,
          preservation_contract_version, parent_version, content_hash, reason,
          researcher_confirmed, created_by, idempotency_key
        ) VALUES ($1, $2, 'evaluation', $3, $4, $5, $6::jsonb, $7::jsonb,
          $8::jsonb, $9, $10, $11, $12, TRUE, 'researcher', $13)
        RETURNING *`,
        [input.parentProfileId, nextVersion, input.profileDescriptor.profileType,
          input.profileDescriptor.agentRole, input.profileDescriptor.observationType,
          JSON.stringify(input.profileDescriptor.guidelines),
          JSON.stringify(input.profileDescriptor.preservedInvariantTypes),
          JSON.stringify(input.profileDescriptor.removedCategories),
          input.profileDescriptor.preservationContractVersion, input.parentProfileVersion,
          input.createdProfileContentHash, input.reason, `${input.idempotencyKey}:profile`]
      );
      createdProfile = mapProfile(profileResult.rows[0]);
    }
    const decisionResult = await client.query(
      `INSERT INTO agent_compression_guideline_decisions (
        id, candidate_id, divergence_id, parent_profile_id,
        parent_profile_version, decision, candidate_hash,
        parent_profile_content_hash, created_profile_version,
        created_profile_content_hash, reason, researcher_confirmed,
        created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
        TRUE, 'researcher', $12) RETURNING *`,
      [makeId("CGD"), candidate.id, candidate.divergenceId, input.parentProfileId,
        input.parentProfileVersion, input.decision, input.candidateHash,
        input.parentProfileContentHash, createdProfile?.version || null,
        createdProfile?.contentHash || null, input.reason, input.idempotencyKey]
    );
    stored = { decision: mapDecision(decisionResult.rows[0]), profile: createdProfile, created: true };
  });
  return stored;
}

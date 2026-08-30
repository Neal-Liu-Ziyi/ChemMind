import crypto from "node:crypto";
import { capabilityResourceHash } from "@auto-r/agent";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapCase(row) {
  return { id: row.id, sequence: Number(row.sequence), resourceType: row.resource_type, resourceId: row.resource_id, resourceVersion: row.resource_version, name: row.name, split: row.split, definition: row.definition, definitionHash: row.definition_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapRun(row) {
  return { id: row.id, sequence: Number(row.sequence), caseId: row.case_id, resourceType: row.resource_type, resourceId: row.resource_id, resourceVersion: row.resource_version, resourceHash: row.resource_hash, evaluatorVersion: row.evaluator_version, status: row.status, metrics: row.metrics, externalCallCounts: row.external_call_counts, resultHash: row.result_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapSet(row) {
  return { id: row.id, sequence: Number(row.sequence), resourceType: row.resource_type, resourceId: row.resource_id, resourceVersion: row.resource_version, resourceHash: row.resource_hash, evaluationRunIds: row.evaluation_run_ids, status: row.status, thresholds: row.thresholds, setHash: row.set_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapDecision(row) {
  return { id: row.id, sequence: Number(row.sequence), resourceType: row.resource_type, resourceId: row.resource_id, resourceVersion: row.resource_version, resourceHash: row.resource_hash, evaluationSetId: row.evaluation_set_id, expectedSetHash: row.expected_set_hash, action: row.action, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, decisionHash: row.decision_hash, createdAt: iso(row.created_at) };
}

function mapFallback(row) {
  return { id: row.id, sequence: Number(row.sequence), runId: row.run_id, requestId: row.request_id, resourceType: row.resource_type, primaryResourceId: row.primary_resource_id, fallbackResourceId: row.fallback_resource_id, primaryEvaluationSetId: row.primary_evaluation_set_id, fallbackEvaluationSetId: row.fallback_evaluation_set_id, decision: row.decision, requestHash: row.request_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, decisionHash: row.decision_hash, createdAt: iso(row.created_at) };
}

function mapToolResource(row) {
  return {
    resourceType: "tool",
    resourceId: row.id,
    resourceVersion: row.version,
    definition: {
      toolId: row.id,
      serverId: row.server_id,
      version: row.version,
      name: row.name,
      capabilitySummary: row.capability_summary,
      inputSchema: row.input_schema,
      outputSchema: row.output_schema,
      requiredScopes: row.required_scopes,
      privacyClasses: row.privacy_classes,
      sideEffectLevel: row.side_effect_level,
      trustTier: row.trust_tier,
      activationPolicy: row.activation_policy,
      compatibility: row.compatibility,
      latencyClass: row.latency_class,
      status: row.status
    },
    server: { id: row.server_id, provider: row.server_provider, health: row.server_health, status: row.server_status, trustTier: row.server_trust_tier }
  };
}

function mapSkillResource(row) {
  return {
    resourceType: "skill",
    resourceId: row.id,
    resourceVersion: row.version,
    definition: {
      skillId: row.id,
      serverId: row.server_id,
      version: row.version,
      name: row.name,
      capabilitySummary: row.capability_summary,
      instructions: row.instructions,
      instructionHash: row.instruction_hash,
      instructionTokenCount: Number(row.instruction_token_count),
      requiredTools: row.required_tools,
      requiredScopes: row.required_scopes,
      privacyClasses: row.privacy_classes,
      sideEffectLevel: row.side_effect_level,
      trustTier: row.trust_tier,
      activationPolicy: row.activation_policy,
      compatibility: row.compatibility,
      latencyClass: row.latency_class,
      status: row.status
    },
    server: { id: row.server_id, provider: row.server_provider, health: row.server_health, status: row.server_status, trustTier: row.server_trust_tier }
  };
}

export async function getCapabilityResource(resourceType, resourceId, resourceVersion) {
  const result = resourceType === "tool"
    ? await query(
        `SELECT tool.*, server.provider AS server_provider, server.health AS server_health,
          server.status AS server_status, server.trust_tier AS server_trust_tier
         FROM capability_tools tool JOIN capability_servers server ON server.id = tool.server_id
         WHERE tool.id = $1 AND tool.version = $2`,
        [resourceId, String(resourceVersion)]
      )
    : await query(
        `SELECT skill.*, server.provider AS server_provider, server.health AS server_health,
          server.status AS server_status, server.trust_tier AS server_trust_tier
         FROM capability_skills skill JOIN capability_servers server ON server.id = skill.server_id
         WHERE skill.id = $1 AND skill.version = $2`,
        [resourceId, String(resourceVersion)]
      );
  if (!result.rowCount) throw new Error("Capability resource not found");
  const resource = resourceType === "tool" ? mapToolResource(result.rows[0]) : mapSkillResource(result.rows[0]);
  return { ...resource, resourceHash: capabilityResourceHash(resourceType, resource.definition) };
}

export async function recordCapabilityEvaluationCase(input) {
  const result = await query(
    `INSERT INTO capability_evaluation_cases (
      id, resource_type, resource_id, resource_version, name, split, definition,
      definition_hash, reason, researcher_confirmed, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [makeId("CEC"), input.resourceType, input.resourceId, input.resourceVersion, input.name,
      input.split, JSON.stringify(input.definition), input.definitionHash, input.reason,
      input.researcherConfirmed, input.idempotencyKey]
  );
  if (result.rowCount) return { evaluationCase: mapCase(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM capability_evaluation_cases WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].definition_hash !== input.definitionHash) throw new Error("Capability Evaluation Case idempotency conflict");
  return { evaluationCase: mapCase(existing.rows[0]), created: false };
}

export async function getCapabilityEvaluationCase(caseId) {
  const result = await query("SELECT * FROM capability_evaluation_cases WHERE id = $1", [caseId]);
  if (!result.rowCount) throw new Error("Capability Evaluation Case not found");
  return mapCase(result.rows[0]);
}

export async function recordCapabilityEvaluationRun(input) {
  const result = await query(
    `INSERT INTO capability_evaluation_runs (
      id, case_id, resource_type, resource_id, resource_version, resource_hash,
      evaluator_version, status, metrics, external_call_counts, result_hash,
      reason, researcher_confirmed, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
      $11, $12, $13, $14)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [makeId("CER"), input.caseId, input.resourceType, input.resourceId, input.resourceVersion,
      input.resourceHash, input.evaluatorVersion, input.status, JSON.stringify(input.metrics),
      JSON.stringify(input.externalCallCounts), input.resultHash, input.reason,
      input.researcherConfirmed, input.idempotencyKey]
  );
  if (result.rowCount) return { evaluationRun: mapRun(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM capability_evaluation_runs WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].result_hash !== input.resultHash) throw new Error("Capability Evaluation Run idempotency conflict");
  return { evaluationRun: mapRun(existing.rows[0]), created: false };
}

export async function getCapabilityEvaluationRun(runId) {
  const result = await query("SELECT * FROM capability_evaluation_runs WHERE id = $1", [runId]);
  if (!result.rowCount) throw new Error("Capability Evaluation Run not found");
  return mapRun(result.rows[0]);
}

export async function recordCapabilityEvaluationSet(input) {
  const result = await query(
    `INSERT INTO capability_evaluation_sets (
      id, resource_type, resource_id, resource_version, resource_hash,
      evaluation_run_ids, status, thresholds, set_hash, reason,
      researcher_confirmed, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb, $9, $10, $11, $12)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [makeId("CES"), input.resourceType, input.resourceId, input.resourceVersion,
      input.resourceHash, JSON.stringify(input.evaluationRunIds), input.status,
      JSON.stringify(input.thresholds), input.setHash, input.reason,
      input.researcherConfirmed, input.idempotencyKey]
  );
  if (result.rowCount) return { evaluationSet: mapSet(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM capability_evaluation_sets WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].set_hash !== input.setHash) throw new Error("Capability Evaluation Set idempotency conflict");
  return { evaluationSet: mapSet(existing.rows[0]), created: false };
}

export async function getCapabilityEvaluationSet(setId) {
  const result = await query("SELECT * FROM capability_evaluation_sets WHERE id = $1", [setId]);
  if (!result.rowCount) throw new Error("Capability Evaluation Set not found");
  return mapSet(result.rows[0]);
}

export async function getCapabilityRequestForFallback(resourceType, requestId) {
  const result = await query(
    resourceType === "tool"
      ? "SELECT id, run_id, request_hash FROM agent_capability_requests WHERE id = $1"
      : "SELECT id, run_id, request_hash FROM agent_capability_skill_requests WHERE id = $1",
    [requestId]
  );
  if (!result.rowCount) throw new Error("Capability fallback Request not found");
  return { id: result.rows[0].id, runId: result.rows[0].run_id, requestHash: result.rows[0].request_hash };
}

export async function recordCapabilityDeploymentDecision(input) {
  const result = await query(
    `INSERT INTO capability_deployment_decisions (
      id, resource_type, resource_id, resource_version, resource_hash,
      evaluation_set_id, expected_set_hash, action, reason, researcher_confirmed,
      idempotency_key, decision_hash
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [makeId("CDD"), input.resourceType, input.resourceId, input.resourceVersion,
      input.resourceHash, input.evaluationSetId, input.expectedSetHash, input.action,
      input.reason, input.researcherConfirmed, input.idempotencyKey, input.decisionHash]
  );
  if (result.rowCount) return { decision: mapDecision(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM capability_deployment_decisions WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].decision_hash !== input.decisionHash) throw new Error("Capability deployment decision idempotency conflict");
  return { decision: mapDecision(existing.rows[0]), created: false };
}

export async function recordCapabilityFallbackDecision(input) {
  const result = await query(
    `INSERT INTO capability_fallback_decisions (
      id, run_id, request_id, resource_type, primary_resource_id,
      fallback_resource_id, primary_evaluation_set_id, fallback_evaluation_set_id,
      decision, request_hash, reason, researcher_confirmed, idempotency_key, decision_hash
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [makeId("CFD"), input.runId, input.requestId, input.resourceType,
      input.primaryResourceId, input.fallbackResourceId, input.primaryEvaluationSetId,
      input.fallbackEvaluationSetId, input.decision, input.requestHash, input.reason,
      input.researcherConfirmed, input.idempotencyKey, input.decisionHash]
  );
  if (result.rowCount) return { decision: mapFallback(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM capability_fallback_decisions WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].decision_hash !== input.decisionHash) throw new Error("Capability fallback decision idempotency conflict");
  return { decision: mapFallback(existing.rows[0]), created: false };
}

export async function getCapabilityEvaluationRuntime() {
  const [cases, runs, sets, decisions, fallbacks] = await Promise.all([
    query("SELECT * FROM capability_evaluation_cases ORDER BY sequence"),
    query("SELECT * FROM capability_evaluation_runs ORDER BY sequence"),
    query("SELECT * FROM capability_evaluation_sets ORDER BY sequence"),
    query("SELECT * FROM capability_deployment_decisions ORDER BY sequence"),
    query("SELECT * FROM capability_fallback_decisions ORDER BY sequence")
  ]);
  return {
    cases: cases.rows.map(mapCase),
    runs: runs.rows.map(mapRun),
    sets: sets.rows.map(mapSet),
    decisions: decisions.rows.map(mapDecision),
    fallbackDecisions: fallbacks.rows.map(mapFallback)
  };
}

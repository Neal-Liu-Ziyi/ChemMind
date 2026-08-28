import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapManifest(row) {
  return {
    id: row.id,
    runId: row.run_id,
    stepId: row.step_id,
    agentId: row.agent_id,
    agentRole: row.agent_role,
    manifestVersion: row.manifest_version,
    contextContractVersion: row.context_contract_version,
    briefVersion: Number(row.brief_version),
    informationCutoff: iso(row.information_cutoff),
    memoryIds: row.memory_ids,
    memoryManifestId: row.memory_manifest_id,
    playbookItemIds: row.playbook_item_ids,
    contextDeltaIds: row.context_delta_ids,
    artifactIds: row.artifact_ids,
    sourceSpanIds: row.source_span_ids,
    sessionEventIds: row.session_event_ids,
    capabilityRequestIds: row.capability_request_ids,
    capabilityAuthorizationIds: row.capability_authorization_ids,
    capabilityLoadIds: row.capability_load_ids,
    skillAuthorizationIds: row.skill_authorization_ids,
    skillLoadIds: row.skill_load_ids,
    loadedCapabilityIds: row.loaded_capability_ids,
    toolSchemaVersions: row.tool_schema_versions,
    skillVersions: row.skill_versions,
    compressionProfileVersions: row.compression_profile_versions,
    trustLabels: row.trust_labels,
    contextTokensBeforeCompression: row.context_tokens_before_compression,
    contextTokensAfterCompression: row.context_tokens_after_compression,
    promptCacheKey: row.prompt_cache_key,
    checkpointId: row.checkpoint_id,
    context: row.context,
    contextHash: row.context_hash,
    createdAt: iso(row.created_at)
  };
}

function mapVerification(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    artifactId: row.artifact_id,
    verifierRole: row.verifier_role,
    reportVersion: row.report_version,
    classification: row.classification,
    status: row.status,
    findings: row.findings,
    requirementCoverage: row.requirement_coverage,
    sourceCoverage: row.source_coverage,
    safetyFindings: row.safety_findings,
    recommendedRoute: row.recommended_route,
    confidence: Number(row.confidence),
    createdAt: iso(row.created_at)
  };
}

export async function persistContextManifest(manifest) {
  const id = makeId("CTX");
  const result = await query(
    `INSERT INTO agent_context_manifests (
      id, run_id, step_id, agent_id, agent_role, manifest_version,
      context_contract_version, brief_version, information_cutoff, memory_ids,
      memory_manifest_id, playbook_item_ids, context_delta_ids, artifact_ids, source_span_ids,
      session_event_ids, capability_request_ids, capability_authorization_ids,
      capability_load_ids, skill_authorization_ids, skill_load_ids,
      loaded_capability_ids, tool_schema_versions,
      skill_versions, compression_profile_versions,
      trust_labels, context_tokens_before_compression,
      context_tokens_after_compression, prompt_cache_key, checkpoint_id,
      context, context_hash
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12::jsonb,
      $13::jsonb, $14::jsonb, $15::jsonb, $16::jsonb, $17::jsonb, $18::jsonb,
      $19::jsonb, $20::jsonb, $21::jsonb, $22::jsonb, $23::jsonb, $24::jsonb,
      $25::jsonb, $26::jsonb, $27, $28, $29, $30, $31::jsonb, $32)
    RETURNING *`,
    [
      id, manifest.runId, manifest.stepId, manifest.agentId, manifest.agentRole,
      manifest.manifestVersion, manifest.contextContractVersion, manifest.briefVersion,
      manifest.informationCutoff, JSON.stringify(manifest.memoryIds),
      manifest.memoryManifestId, JSON.stringify(manifest.playbookItemIds), JSON.stringify(manifest.contextDeltaIds),
      JSON.stringify(manifest.artifactIds), JSON.stringify(manifest.sourceSpanIds),
      JSON.stringify(manifest.sessionEventIds), JSON.stringify(manifest.capabilityRequestIds),
      JSON.stringify(manifest.capabilityAuthorizationIds), JSON.stringify(manifest.capabilityLoadIds),
      JSON.stringify(manifest.skillAuthorizationIds), JSON.stringify(manifest.skillLoadIds),
      JSON.stringify(manifest.loadedCapabilityIds), JSON.stringify(manifest.toolSchemaVersions),
      JSON.stringify(manifest.skillVersions), JSON.stringify(manifest.compressionProfileVersions),
      JSON.stringify(manifest.trustLabels), manifest.contextTokensBeforeCompression,
      manifest.contextTokensAfterCompression, manifest.promptCacheKey, manifest.checkpointId,
      JSON.stringify(manifest.context), manifest.contextHash
    ]
  );
  return mapManifest(result.rows[0]);
}

export async function persistVerificationReport(runId, stepId, artifactId, report) {
  const result = await query(
    `INSERT INTO agent_verification_reports (
      id, run_id, step_id, artifact_id, verifier_role, report_version,
      classification, status, findings, requirement_coverage, source_coverage,
      safety_findings, recommended_route, confidence
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
      $11::jsonb, $12::jsonb, $13, $14)
    RETURNING *`,
    [
      makeId("VRF"), runId, stepId, artifactId, report.verifierRole,
      report.reportVersion, report.classification, report.status,
      JSON.stringify(report.findings), JSON.stringify(report.requirementCoverage),
      JSON.stringify(report.sourceCoverage), JSON.stringify(report.safetyFindings),
      report.recommendedRoute, report.confidence
    ]
  );
  return mapVerification(result.rows[0]);
}

export async function listRunContextManifests(runId) {
  const result = await query(
    "SELECT * FROM agent_context_manifests WHERE run_id = $1 ORDER BY created_at, id",
    [runId]
  );
  return result.rows.map(mapManifest);
}

export async function listRunVerificationReports(runId) {
  const result = await query(
    "SELECT * FROM agent_verification_reports WHERE run_id = $1 ORDER BY sequence",
    [runId]
  );
  return result.rows.map(mapVerification);
}

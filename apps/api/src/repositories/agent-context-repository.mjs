import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";
import { evaluateContextManifestContract } from "@auto-r/agent";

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
    promptVersion: row.context?.agentRole?.promptVersion || null,
    contextContractVersion: row.context_contract_version,
    contextContractHash: row.context_contract_hash,
    contextCacheIdentityVersion: row.context_cache_identity_version,
    layerOrder: row.layer_order || [],
    executionKind: row.execution_kind || "legacy",
    briefVersion: Number(row.brief_version),
    informationCutoff: iso(row.information_cutoff),
    memoryIds: row.memory_ids,
    systemProceduralMemoryIds: row.system_procedural_memory_ids || [],
    memoryManifestId: row.memory_manifest_id,
    playbookItemIds: row.playbook_item_ids,
    contextDeltaIds: row.context_delta_ids,
    foldedContextIds: row.folded_context_ids || [],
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
    contextCheckpointId: row.context_checkpoint_id,
    researchStateSnapshotId: row.research_state_snapshot_id,
    conversationCompactionReceiptId: row.conversation_compaction_receipt_id,
    context: row.context,
    contextHash: row.context_hash,
    createdAt: iso(row.created_at)
  };
}

function mapContextContractEvaluation(row) {
  return { id: row.id, sequence: Number(row.sequence), contextManifestId: row.context_manifest_id, runId: row.run_id, stepId: row.step_id, agentId: row.agent_id, agentRole: row.agent_role, executionKind: row.execution_kind, evaluatorVersion: row.evaluator_version, contextContractVersion: row.context_contract_version, contextContractHash: row.context_contract_hash, contextHash: row.context_hash, promptCacheKey: row.prompt_cache_key, status: row.status, classification: row.classification, findings: row.findings, evaluationHash: row.evaluation_hash, createdBy: row.created_by, createdAt: iso(row.created_at) };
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

function mapContextManagementEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    contextManifestId: row.context_manifest_id,
    controllerVersion: row.controller_version,
    actionSummary: row.action_summary,
    itemIds: row.item_ids,
    beforeTokens: Number(row.before_tokens),
    afterTokens: Number(row.after_tokens),
    softTokenLimit: Number(row.soft_token_limit),
    hardTokenLimit: Number(row.hard_token_limit),
    preservationContractHash: row.preservation_contract_hash,
    controllerHash: row.controller_hash,
    compressionProfileVersions: row.compression_profile_versions,
    reason: row.reason,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function actionSummary(contextManagement) {
  return Object.fromEntries(
    ["keep", "filter", "externalize", "branch", "compress", "split"].map((action) => [
      action,
      (contextManagement.decisions || []).filter((decision) => decision.action === action).length
    ])
  );
}

async function persistContextManagementEventWithClient(client, manifest, contextManagement) {
  if (!contextManagement) return null;
  const result = await client.query(
    `INSERT INTO agent_context_management_events (
      id, run_id, step_id, context_manifest_id, controller_version,
      action_summary, item_ids, before_tokens, after_tokens,
      soft_token_limit, hard_token_limit, preservation_contract_hash,
      controller_hash, compression_profile_versions, reason, created_by,
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11,
      $12, $13, $14::jsonb, $15, $16, $17)
    RETURNING *`,
    [
      makeId("CME"), manifest.runId, manifest.stepId, manifest.id,
      contextManagement.controllerVersion,
      JSON.stringify(actionSummary(contextManagement)),
      JSON.stringify((contextManagement.decisions || []).map((decision) => ({
        id: decision.id,
        kind: decision.kind,
        action: decision.action,
        reasonCode: decision.reasonCode,
        estimatedTokens: decision.estimatedTokens,
        required: decision.required
      }))),
      manifest.contextTokensBeforeCompression,
      manifest.contextTokensAfterCompression,
      contextManagement.softTokenLimit,
      contextManagement.hardTokenLimit,
      contextManagement.preservationContractHash,
      contextManagement.controllerHash,
      JSON.stringify(manifest.compressionProfileVersions),
      "Harness Context Controller decision; payload remains outside the audit ledger.",
      "harness",
      `${manifest.id}:context-management-v1`
    ]
  );
  return mapContextManagementEvent(result.rows[0]);
}

export async function persistContextManifest(manifest) {
  const preflight = evaluateContextManifestContract({ manifest, expected: { runId: manifest.runId, stepId: manifest.stepId, agentId: manifest.agentId, agentRole: manifest.agentRole, executionKind: manifest.executionKind, requireHandoff: manifest.executionKind === "worker" } });
  if (preflight.status !== "passed") {
    const error = new Error("Context Manifest failed its Role Context Contract");
    error.code = "CONTEXT_CONTRACT_EVALUATION_FAILED";
    error.details = { findings: preflight.findings };
    throw error;
  }
  const id = makeId("CTX");
  const persisted = await withTransaction(async (client) => {
    const result = await client.query(
      `INSERT INTO agent_context_manifests (
      id, run_id, step_id, agent_id, agent_role, manifest_version,
      context_contract_version, context_contract_hash, context_cache_identity_version,
      layer_order, execution_kind, brief_version, information_cutoff, memory_ids,
      system_procedural_memory_ids, memory_manifest_id, playbook_item_ids, context_delta_ids, folded_context_ids, artifact_ids, source_span_ids,
      session_event_ids, capability_request_ids, capability_authorization_ids,
      capability_load_ids, skill_authorization_ids, skill_load_ids,
      loaded_capability_ids, tool_schema_versions,
      skill_versions, compression_profile_versions,
      trust_labels, context_tokens_before_compression,
      context_tokens_after_compression, prompt_cache_key, checkpoint_id,
      context_checkpoint_id, research_state_snapshot_id,
      conversation_compaction_receipt_id, context, context_hash
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14::jsonb,
      $15::jsonb, $16, $17::jsonb, $18::jsonb, $19::jsonb, $20::jsonb, $21::jsonb, $22::jsonb,
      $23::jsonb, $24::jsonb, $25::jsonb, $26::jsonb, $27::jsonb, $28::jsonb,
      $29::jsonb, $30::jsonb, $31::jsonb, $32::jsonb, $33, $34, $35, $36, $37, $38, $39, $40::jsonb, $41)
      RETURNING *`,
      [
      id, manifest.runId, manifest.stepId, manifest.agentId, manifest.agentRole,
      manifest.manifestVersion, manifest.contextContractVersion, manifest.contextContractHash,
      manifest.contextCacheIdentityVersion, JSON.stringify(manifest.layerOrder), manifest.executionKind,
      manifest.briefVersion, manifest.informationCutoff, JSON.stringify(manifest.memoryIds),
      JSON.stringify(manifest.systemProceduralMemoryIds || []), manifest.memoryManifestId, JSON.stringify(manifest.playbookItemIds), JSON.stringify(manifest.contextDeltaIds),
      JSON.stringify(manifest.foldedContextIds || []), JSON.stringify(manifest.artifactIds), JSON.stringify(manifest.sourceSpanIds),
      JSON.stringify(manifest.sessionEventIds), JSON.stringify(manifest.capabilityRequestIds),
      JSON.stringify(manifest.capabilityAuthorizationIds), JSON.stringify(manifest.capabilityLoadIds),
      JSON.stringify(manifest.skillAuthorizationIds), JSON.stringify(manifest.skillLoadIds),
      JSON.stringify(manifest.loadedCapabilityIds), JSON.stringify(manifest.toolSchemaVersions),
      JSON.stringify(manifest.skillVersions), JSON.stringify(manifest.compressionProfileVersions),
      JSON.stringify(manifest.trustLabels), manifest.contextTokensBeforeCompression,
      manifest.contextTokensAfterCompression, manifest.promptCacheKey, manifest.checkpointId,
        manifest.contextCheckpointId, manifest.researchStateSnapshotId,
        manifest.conversationCompactionReceiptId, JSON.stringify(manifest.context), manifest.contextHash
      ]
    );
    const persistedManifest = mapManifest(result.rows[0]);
    const evaluation = evaluateContextManifestContract({ manifest: persistedManifest, expected: { runId: persistedManifest.runId, stepId: persistedManifest.stepId, agentId: persistedManifest.agentId, agentRole: persistedManifest.agentRole, executionKind: persistedManifest.executionKind, requireHandoff: persistedManifest.executionKind === "worker" } });
    if (evaluation.status !== "passed") throw new Error("Persisted Context Manifest failed independent Contract evaluation");
    await client.query(
      `INSERT INTO agent_context_contract_evaluations (
        id, context_manifest_id, run_id, step_id, agent_id, agent_role,
        execution_kind, evaluator_version, context_contract_version,
        context_contract_hash, context_hash, prompt_cache_key, status,
        classification, findings, evaluation_hash, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
        $14, $15::jsonb, $16, 'context-compiler')`,
      [makeId("CCE"), persistedManifest.id, persistedManifest.runId, persistedManifest.stepId,
        persistedManifest.agentId, persistedManifest.agentRole, persistedManifest.executionKind,
        evaluation.evaluatorVersion, persistedManifest.contextContractVersion,
        persistedManifest.contextContractHash, persistedManifest.contextHash,
        persistedManifest.promptCacheKey, evaluation.status, evaluation.classification,
        JSON.stringify(evaluation.findings), evaluation.evaluationHash]
    );
    const contextManagementEvent = await persistContextManagementEventWithClient(
      client,
      persistedManifest,
      manifest.context?.contextManagement || null
    );
    return { manifest: persistedManifest, contextManagementEvent };
  });
  return persisted.manifest;
}

export async function getContextManifest(manifestId) {
  const result = await query("SELECT * FROM agent_context_manifests WHERE id = $1", [manifestId]);
  if (!result.rowCount) throw new Error("Context Manifest not found");
  return mapManifest(result.rows[0]);
}

export async function getContextContractEvaluation(manifestId) {
  const result = await query("SELECT * FROM agent_context_contract_evaluations WHERE context_manifest_id = $1", [manifestId]);
  if (!result.rowCount) throw new Error("Context Contract Evaluation not found");
  return mapContextContractEvaluation(result.rows[0]);
}

export async function listRunContextContractEvaluations(runId) {
  const result = await query("SELECT * FROM agent_context_contract_evaluations WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapContextContractEvaluation);
}

export async function getContextContractEvaluationStatus() {
  const result = await query(`SELECT
    (SELECT COUNT(*)::integer FROM agent_context_manifests WHERE manifest_version = 'context-manifest-v2') AS manifest_count,
    (SELECT COUNT(*)::integer FROM agent_context_contract_evaluations) AS evaluation_count,
    (SELECT COUNT(*)::integer FROM agent_context_contract_evaluations WHERE status = 'passed') AS passed_count,
    (SELECT COUNT(*)::integer FROM agent_context_contract_evaluations WHERE status = 'failed') AS failed_count,
    (SELECT COALESCE(jsonb_object_agg(execution_kind, count), '{}'::jsonb) FROM (SELECT execution_kind, COUNT(*)::integer AS count FROM agent_context_contract_evaluations GROUP BY execution_kind) grouped) AS execution_counts`);
  const row = result.rows[0];
  return { manifestCount: Number(row.manifest_count), evaluationCount: Number(row.evaluation_count), passedCount: Number(row.passed_count), failedCount: Number(row.failed_count), executionCounts: row.execution_counts || {} };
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

export async function listRunContextManagementEvents(runId) {
  const result = await query(
    "SELECT * FROM agent_context_management_events WHERE run_id = $1 ORDER BY sequence",
    [runId]
  );
  return result.rows.map(mapContextManagementEvent);
}

export async function listRunVerificationReports(runId) {
  const result = await query(
    "SELECT * FROM agent_verification_reports WHERE run_id = $1 ORDER BY sequence",
    [runId]
  );
  return result.rows.map(mapVerification);
}

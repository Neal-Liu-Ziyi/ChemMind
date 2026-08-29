import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapProfile(row) {
  return {
    profileId: row.profile_id,
    version: Number(row.version),
    status: row.status,
    providerKind: row.provider_kind,
    protocol: row.protocol,
    modelRef: row.model_ref,
    deploymentStatus: row.deployment_status,
    evaluationStatus: row.evaluation_status,
    capabilities: row.capabilities,
    researchModes: row.research_modes,
    dataClasses: row.data_classes,
    sideEffectLevels: row.side_effect_levels,
    dataBoundary: row.data_boundary,
    credentialRefType: row.credential_ref_type,
    endpointHash: row.endpoint_hash,
    fallbackGroup: row.fallback_group,
    priority: Number(row.priority),
    profileHash: row.profile_hash,
    createdAt: iso(row.created_at)
  };
}

function mapDecision(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    contextManifestId: row.context_manifest_id,
    routerVersion: row.router_version,
    operation: row.operation,
    researchMode: row.research_mode,
    sideEffectLevel: row.side_effect_level,
    requiredCapabilities: row.required_capabilities,
    dataClasses: row.data_classes,
    allowedProviderKinds: row.allowed_provider_kinds,
    allowedEvaluationStatuses: row.allowed_evaluation_statuses,
    remoteProviderAllowed: row.remote_provider_allowed,
    fallbackAllowed: row.fallback_allowed,
    status: row.status,
    selectedProfileId: row.selected_profile_id,
    selectedProfileVersion: row.selected_profile_version == null ? null : Number(row.selected_profile_version),
    fallbackProfileIds: row.fallback_profile_ids,
    candidateEvaluations: row.candidate_evaluations,
    reasonCodes: row.reason_codes,
    requestHash: row.request_hash,
    decisionHash: row.decision_hash,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

export async function registerModelProviderProfile(profile) {
  await query(
    `INSERT INTO agent_model_provider_profiles (
      profile_id, version, status, provider_kind, protocol, model_ref,
      deployment_status, evaluation_status, capabilities, research_modes,
      data_classes, side_effect_levels, data_boundary, credential_ref_type,
      endpoint_hash, fallback_group, priority, profile_hash
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
      $11::jsonb, $12::jsonb, $13, $14, $15, $16, $17, $18
    ) ON CONFLICT (profile_id, version) DO NOTHING`,
    [
      profile.profileId, profile.version, profile.status, profile.providerKind,
      profile.protocol, profile.modelRef, profile.deploymentStatus,
      profile.evaluationStatus, JSON.stringify(profile.capabilities),
      JSON.stringify(profile.researchModes), JSON.stringify(profile.dataClasses),
      JSON.stringify(profile.sideEffectLevels), profile.dataBoundary,
      profile.credentialRefType, profile.endpointHash, profile.fallbackGroup,
      profile.priority, profile.profileHash
    ]
  );
  const result = await query(
    "SELECT * FROM agent_model_provider_profiles WHERE profile_id = $1 AND version = $2",
    [profile.profileId, profile.version]
  );
  if (!result.rowCount || result.rows[0].profile_hash !== profile.profileHash) {
    throw new Error("Immutable Model Provider Profile conflicts with the registered definition");
  }
  return mapProfile(result.rows[0]);
}

export async function listModelProviderProfiles() {
  const result = await query("SELECT * FROM agent_model_provider_profiles ORDER BY created_at DESC, profile_id, version DESC");
  return result.rows.map(mapProfile);
}

export async function modelProviderHasPassingRetrievalEvaluation({ baseUrl, model }) {
  const result = await query(
    `SELECT EXISTS (
       SELECT 1 FROM retrieval_evaluation_runs evaluation
       JOIN agent_runs run ON run.id = evaluation.source_run_id
       WHERE evaluation.status = 'passed'
         AND run.model_provider_ref = $1
         AND run.model_ref = $2
     ) AS passed`,
    [baseUrl, model]
  );
  return result.rows[0]?.passed === true;
}

export async function recordModelProviderRoutingDecision({ request, decision, runId = null, stepId = null, contextManifestId = null }) {
  const id = makeId("MPR");
  const result = await query(
    `INSERT INTO agent_model_provider_routing_decisions (
      id, run_id, step_id, context_manifest_id, router_version, operation,
      research_mode, side_effect_level, required_capabilities, data_classes,
      allowed_provider_kinds, allowed_evaluation_statuses, remote_provider_allowed,
      fallback_allowed, status, selected_profile_id, selected_profile_version,
      fallback_profile_ids, candidate_evaluations, reason_codes, request_hash,
      decision_hash
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
      $11::jsonb, $12::jsonb, $13, $14, $15, $16, $17, $18::jsonb,
      $19::jsonb, $20::jsonb, $21, $22
    ) RETURNING *`,
    [
      id, runId, stepId, contextManifestId, decision.routerVersion,
      decision.operation, decision.researchMode, request.sideEffectLevel,
      JSON.stringify(request.requiredCapabilities), JSON.stringify(request.dataClasses),
      JSON.stringify(request.allowedProviderKinds || []),
      JSON.stringify(request.allowedEvaluationStatuses || ["passed"]),
      request.allowRemoteProvider === true, decision.fallbackAllowed,
      decision.status, decision.selectedProfileId, decision.selectedProfileVersion,
      JSON.stringify(decision.fallbackProfileIds), JSON.stringify(decision.candidateEvaluations),
      JSON.stringify(decision.reasonCodes), decision.requestHash, decision.decisionHash
    ]
  );
  return mapDecision(result.rows[0]);
}

export async function listRunModelProviderRoutingDecisions(runId) {
  const result = await query(
    "SELECT * FROM agent_model_provider_routing_decisions WHERE run_id = $1 ORDER BY sequence",
    [runId]
  );
  return result.rows.map(mapDecision);
}

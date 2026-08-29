import crypto from "node:crypto";
import { listCandidateGeneratorDefinitions, routeCandidateGenerator } from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";
import { getCandidateAction } from "./candidate-action-repository.mjs";
import { getAgentCandidate } from "./agent-candidate-repository.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapProfile(row) {
  return {
    profileId: row.profile_id,
    version: Number(row.version),
    profileVersion: row.profile_version,
    adapterType: row.adapter_type,
    artifactType: row.artifact_type,
    routes: row.routes,
    requiredInputTypes: row.required_input_types,
    allowedOutputFields: row.allowed_output_fields,
    generatorVersion: row.generator_version,
    verifierVersion: row.verifier_version,
    trustLevel: row.trust_level,
    evaluationStatus: row.evaluation_status,
    status: row.status,
    priority: Number(row.priority),
    modelExecution: row.model_execution,
    toolExecution: row.tool_execution,
    profileHash: row.profile_hash,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function mapDecision(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    actionId: row.action_id,
    candidateId: row.candidate_id,
    candidateVersionId: row.candidate_version_id,
    findingId: row.finding_id,
    runId: row.run_id,
    projectId: row.project_id,
    routerVersion: row.router_version,
    route: row.route,
    artifactType: row.artifact_type,
    requiredInputTypes: row.required_input_types,
    status: row.status,
    candidateDecisions: row.candidate_decisions,
    selectedProfileId: row.selected_profile_id,
    selectedProfileVersion: row.selected_profile_version == null ? null : Number(row.selected_profile_version),
    selectedProfileHash: row.selected_profile_hash,
    fallbackAllowed: row.fallback_allowed,
    reasonCodes: row.reason_codes,
    routingHash: row.routing_hash,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function initializeCandidateGeneratorRegistry() {
  const definitions = listCandidateGeneratorDefinitions();
  await withTransaction(async (client) => {
    for (const profile of definitions) {
      const existing = await client.query("SELECT * FROM agent_candidate_generator_profiles WHERE profile_id = $1 AND version = $2", [profile.profileId, profile.version]);
      if (existing.rowCount) {
        if (existing.rows[0].profile_hash !== profile.profileHash) throw new Error(`Candidate Generator Profile drifted: ${profile.profileId}@${profile.version}`);
        continue;
      }
      await client.query(
        `INSERT INTO agent_candidate_generator_profiles (
          profile_id, version, profile_version, adapter_type, artifact_type,
          routes, required_input_types, allowed_output_fields, generator_version,
          verifier_version, trust_level, evaluation_status, status, priority,
          model_execution, tool_execution, profile_hash, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb,
          $9, $10, $11, $12, $13, $14, $15, $16, $17, 'harness-registry')`,
        [profile.profileId, profile.version, profile.profileVersion,
          profile.adapterType, profile.artifactType, JSON.stringify(profile.routes),
          JSON.stringify(profile.requiredInputTypes), JSON.stringify(profile.allowedOutputFields),
          profile.generatorVersion, profile.verifierVersion, profile.trustLevel,
          profile.evaluationStatus, profile.status, profile.priority,
          profile.modelExecution, profile.toolExecution, profile.profileHash]
      );
    }
  });
  return listCandidateGeneratorProfiles();
}

export async function listCandidateGeneratorProfiles() {
  const result = await query("SELECT * FROM agent_candidate_generator_profiles ORDER BY priority DESC, profile_id, version DESC");
  return result.rows.map(mapProfile);
}

export async function listRunCandidateGeneratorRoutingDecisions(runId) {
  const result = await query("SELECT * FROM agent_candidate_generator_routing_decisions WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapDecision);
}

export async function getCandidateGeneratorRegistryStatus() {
  const profiles = await initializeCandidateGeneratorRegistry();
  return { profileVersion: "candidate-generator-profile-v1", routerVersion: "candidate-generator-router-v1", fallbackDefault: "deny", profiles };
}

export async function routeCandidateGeneratorForAction(actionId, input) {
  await initializeCandidateGeneratorRegistry();
  const [action, candidate, profiles] = await Promise.all([getCandidateAction(actionId), input.candidate || null, listCandidateGeneratorProfiles()]);
  const resolvedCandidate = candidate || await getAgentCandidate(action.candidateId);
  if (resolvedCandidate.currentVersion?.id !== action.candidateVersionId || resolvedCandidate.artifactType !== input.artifactType) throw new Error("Candidate Generator route current Candidate binding is invalid");
  const routed = routeCandidateGenerator({ profiles, action, artifactType: input.artifactType, requiredInputTypes: input.requiredInputTypes });
  const existing = await query("SELECT * FROM agent_candidate_generator_routing_decisions WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].routing_hash !== routed.routingHash || existing.rows[0].action_id !== actionId) throw new Error("Candidate Generator routing idempotency conflict");
    const decision = mapDecision(existing.rows[0]);
    return { ...decision, selectedProfile: profiles.find((profile) => profile.profileId === decision.selectedProfileId && profile.version === decision.selectedProfileVersion) || null };
  }
  const result = await query(
    `INSERT INTO agent_candidate_generator_routing_decisions (
      id, action_id, candidate_id, candidate_version_id, finding_id, run_id,
      project_id, router_version, route, artifact_type, required_input_types,
      status, candidate_decisions, selected_profile_id, selected_profile_version,
      selected_profile_hash, fallback_allowed, reason_codes, routing_hash,
      created_by, idempotency_key
    ) SELECT $1, $2, candidate.id, version.id, finding.id, run.id,
      candidate.project_id, $3, $4, $5, $6::jsonb, $7, $8::jsonb,
      $9, $10, $11, FALSE, $12::jsonb, $13, 'candidate-generator-router', $14
    FROM agent_candidate_records candidate
    JOIN agent_candidate_versions version ON version.id = $15 AND version.candidate_id = candidate.id
    JOIN agent_candidate_findings finding ON finding.id = $16 AND finding.candidate_id = candidate.id
    JOIN agent_runs run ON run.id = candidate.run_id
    WHERE candidate.id = $17 AND run.id = $18
      AND run.status NOT IN ('completed', 'failed', 'cancelled', 'unsafe-invalid')
      AND NOT EXISTS (
        SELECT 1 FROM agent_candidate_events event
        WHERE event.finding_id = finding.id AND event.event_type = 'finding-closed'
      )
    RETURNING *`,
    [makeId("CGRD"), actionId, routed.routerVersion, action.route,
      input.artifactType, JSON.stringify(routed.requiredInputTypes), routed.status,
      JSON.stringify(routed.decisions), routed.selectedProfileId,
      routed.selectedProfileVersion, routed.selectedProfileHash,
      JSON.stringify(routed.reasonCodes), routed.routingHash, input.idempotencyKey,
      action.candidateVersionId, action.findingId, action.candidateId, action.runId]
  );
  if (!result.rowCount) throw new Error("Candidate Generator routing state binding is invalid");
  const decision = mapDecision(result.rows[0]);
  return { ...decision, selectedProfile: profiles.find((profile) => profile.profileId === decision.selectedProfileId && profile.version === decision.selectedProfileVersion) || null };
}

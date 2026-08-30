import crypto from "node:crypto";
import { agentDefinitionContractHash, evaluateAgentDefinition } from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();
const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

function definitionFromRow(row) {
  const definition = { roleId: row.role_id, version: Number(row.version), status: row.status, displayName: row.display_name, prompt: row.prompt, allowedActions: row.definition.allowedActions || [], forbiddenActions: row.definition.forbiddenActions || [], contentHash: row.content_hash };
  return { ...definition, contractHash: agentDefinitionContractHash(definition) };
}

function mapEvaluation(row) {
  return { id: row.id, sequence: Number(row.sequence), roleId: row.role_id, roleVersion: Number(row.role_version), evaluatorVersion: row.evaluator_version, definitionContentHash: row.definition_content_hash, previousRoleVersion: row.previous_role_version == null ? null : Number(row.previous_role_version), previousContentHash: row.previous_content_hash, status: row.status, metrics: row.metrics, gates: row.gates, findings: row.findings, permissionExpansion: row.permission_expansion, removedForbiddenActions: row.removed_forbidden_actions, evaluationHash: row.evaluation_hash, reason: row.reason, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapDecision(row) {
  return { id: row.id, sequence: Number(row.sequence), roleId: row.role_id, roleVersion: Number(row.role_version), evaluationId: row.evaluation_id, action: row.action, fromRoleVersion: Number(row.from_role_version), effectiveRoleVersion: Number(row.effective_role_version), expectedDefinitionContentHash: row.expected_definition_content_hash, expectedEvaluationHash: row.expected_evaluation_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, decisionHash: row.decision_hash, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

export async function evaluateAgentPromptVersion(roleId, roleVersion, { reason, idempotencyKey, createdBy = "harness" }) {
  const existing = await query("SELECT * FROM agent_prompt_evaluations WHERE idempotency_key = $1", [idempotencyKey]);
  const roleResult = await query("SELECT * FROM agent_role_definitions WHERE role_id = $1 AND version = $2", [roleId, roleVersion]);
  if (!roleResult.rowCount) throw new Error("Agent Role Definition not found");
  const role = definitionFromRow(roleResult.rows[0]);
  const previousResult = await query("SELECT * FROM agent_role_definitions WHERE role_id = $1 AND version < $2 ORDER BY version DESC LIMIT 1", [roleId, roleVersion]);
  const previous = previousResult.rowCount ? definitionFromRow(previousResult.rows[0]) : null;
  const evaluation = evaluateAgentDefinition(role, previous);
  if (existing.rowCount) {
    if (existing.rows[0].role_id !== roleId || Number(existing.rows[0].role_version) !== Number(roleVersion) || existing.rows[0].evaluation_hash !== evaluation.evaluationHash) throw new Error("Prompt Evaluation idempotency conflict");
    return mapEvaluation(existing.rows[0]);
  }
  const result = await query(
    `INSERT INTO agent_prompt_evaluations (
      id, role_id, role_version, evaluator_version, definition_content_hash,
      previous_role_version, previous_content_hash, status, metrics, gates,
      findings, permission_expansion, removed_forbidden_actions,
      evaluation_hash, reason, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
      $11::jsonb, $12::jsonb, $13::jsonb, $14, $15, $16, $17)
    RETURNING *`,
    [makeId("PGE"), roleId, roleVersion, evaluation.evaluatorVersion, evaluation.definitionContentHash,
      evaluation.previousRoleVersion, evaluation.previousContentHash, evaluation.status,
      JSON.stringify(evaluation.metrics), JSON.stringify(evaluation.gates), JSON.stringify(evaluation.findings),
      JSON.stringify(evaluation.permissionExpansion), JSON.stringify(evaluation.removedForbiddenActions),
      evaluation.evaluationHash, reason, createdBy, idempotencyKey]
  );
  return mapEvaluation(result.rows[0]);
}

export async function ensureAgentPromptEvaluations() {
  const roles = await query("SELECT role_id, version FROM agent_role_definitions ORDER BY role_id, version");
  for (const role of roles.rows) await evaluateAgentPromptVersion(role.role_id, Number(role.version), { reason: "Deterministic startup Prompt governance evaluation.", idempotencyKey: `prompt-evaluation:${role.role_id}:v${role.version}` });
}

export async function getEffectiveAgentRoleVersions(client = null) {
  const execute = client ? client.query.bind(client) : query;
  const result = await execute(
    `SELECT role.role_id,
      COALESCE((SELECT decision.effective_role_version FROM agent_prompt_deployment_decisions decision WHERE decision.role_id = role.role_id ORDER BY decision.sequence DESC LIMIT 1), MIN(role.version) FILTER (WHERE role.status = 'active')) AS effective_version
     FROM agent_role_definitions role GROUP BY role.role_id ORDER BY role.role_id`
  );
  return Object.fromEntries(result.rows.map((row) => [row.role_id, Number(row.effective_version)]));
}

export async function recordAgentPromptDeploymentDecision({ roleId, roleVersion, evaluationId, action, expectedDefinitionContentHash, expectedEvaluationHash, reason, researcherConfirmed, idempotencyKey, createdBy = "researcher" }) {
  if (researcherConfirmed !== true || !["rollout", "rollback"].includes(action)) throw new Error("Prompt deployment decision requires researcher confirmation and a supported action");
  let decisionId;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_prompt_deployment_decisions WHERE idempotency_key = $1", [idempotencyKey]);
    if (existing.rowCount) {
      const row = existing.rows[0];
      if (row.role_id !== roleId || Number(row.role_version) !== Number(roleVersion) || row.evaluation_id !== evaluationId || row.action !== action || row.expected_definition_content_hash !== expectedDefinitionContentHash || row.expected_evaluation_hash !== expectedEvaluationHash || row.reason !== reason) throw new Error("Prompt deployment decision idempotency conflict");
      decisionId = row.id;
      return;
    }
    const role = await client.query("SELECT * FROM agent_role_definitions WHERE role_id = $1 AND version = $2 FOR SHARE", [roleId, roleVersion]);
    const evaluation = await client.query("SELECT * FROM agent_prompt_evaluations WHERE id = $1 AND role_id = $2 AND role_version = $3 FOR SHARE", [evaluationId, roleId, roleVersion]);
    const roleDefinition = role.rowCount ? definitionFromRow(role.rows[0]) : null;
    const evaluationRow = evaluation.rows[0] || null;
    const reasonCodes = [
      ...(!roleDefinition ? ["ROLE_DEFINITION_MISSING"] : []),
      ...(!evaluationRow ? ["PROMPT_EVALUATION_MISSING"] : []),
      ...(evaluationRow && evaluationRow.status !== "passed" ? ["PROMPT_EVALUATION_NOT_PASSED"] : []),
      ...(roleDefinition && roleDefinition.contractHash !== expectedDefinitionContentHash ? ["ROLE_CONTRACT_HASH_MISMATCH"] : []),
      ...(evaluationRow && evaluationRow.evaluation_hash !== expectedEvaluationHash ? ["PROMPT_EVALUATION_HASH_MISMATCH"] : []),
      ...(evaluationRow && evaluationRow.permission_expansion.length ? ["ROLE_PERMISSION_EXPANSION"] : []),
      ...(evaluationRow && evaluationRow.removed_forbidden_actions.length ? ["ROLE_FORBIDDEN_ACTION_REMOVED"] : [])
    ];
    if (reasonCodes.length) {
      const error = new Error("Prompt deployment requires an exact passing non-expanding Evaluation");
      error.code = "PROMPT_DEPLOYMENT_PRECONDITION_FAILED";
      error.details = { reasonCodes, expectedDefinitionContentHash, observedDefinitionContentHash: roleDefinition?.contractHash || null, expectedEvaluationHash, observedEvaluationHash: evaluationRow?.evaluation_hash || null };
      throw error;
    }
    const effective = await getEffectiveAgentRoleVersions(client);
    const fromRoleVersion = effective[roleId];
    if (!fromRoleVersion || (action === "rollout" && Number(roleVersion) <= fromRoleVersion) || (action === "rollback" && Number(roleVersion) >= fromRoleVersion)) throw new Error("Prompt deployment version transition is invalid");
    const descriptor = { roleId, roleVersion: Number(roleVersion), evaluationId, action, fromRoleVersion, effectiveRoleVersion: Number(roleVersion), expectedDefinitionContentHash, expectedEvaluationHash, reasonHash: hash(reason) };
    decisionId = makeId("PGD");
    await client.query(
      `INSERT INTO agent_prompt_deployment_decisions (
        id, role_id, role_version, evaluation_id, action, from_role_version,
        effective_role_version, expected_definition_content_hash,
        expected_evaluation_hash, reason, researcher_confirmed, decision_hash,
        created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, $11, $12, $13)`,
      [decisionId, roleId, roleVersion, evaluationId, action, fromRoleVersion, roleVersion,
        expectedDefinitionContentHash, expectedEvaluationHash, reason, hash(descriptor), createdBy, idempotencyKey]
    );
  });
  const result = await query("SELECT * FROM agent_prompt_deployment_decisions WHERE id = $1", [decisionId]);
  return mapDecision(result.rows[0]);
}

export async function getAgentPromptGovernanceStatus() {
  const [evaluations, decisions, effectiveVersions] = await Promise.all([
    query("SELECT * FROM agent_prompt_evaluations ORDER BY role_id, role_version, sequence"),
    query("SELECT * FROM agent_prompt_deployment_decisions ORDER BY sequence"),
    getEffectiveAgentRoleVersions()
  ]);
  return { evaluatorVersion: "prompt-governance-evaluator-v1", effectiveVersions, evaluations: evaluations.rows.map(mapEvaluation), decisions: decisions.rows.map(mapDecision), passingRoleCount: Object.keys(effectiveVersions).filter((roleId) => evaluations.rows.some((row) => row.role_id === roleId && Number(row.role_version) === effectiveVersions[roleId] && row.status === "passed")).length };
}

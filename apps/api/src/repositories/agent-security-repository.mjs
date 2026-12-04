import crypto from "node:crypto";
import {
  CapabilityTokenService,
  ROLE_PERMISSION_MATRIX,
  ResourceSecurityError
} from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function policyHash(policy) {
  return crypto.createHash("sha256").update(JSON.stringify(policy)).digest("hex");
}

const SECURITY_SCOPE_TYPES = new Set([
  "agent", "run", "project", "tool", "server", "credential", "provider"
]);

function securityScopeKey(scopeType, scopeId) {
  const normalized = String(scopeId || "").normalize("NFC").trim();
  if (!SECURITY_SCOPE_TYPES.has(scopeType) || !normalized || normalized.length > 240) {
    throw new ResourceSecurityError("Security revocation scope is invalid", "SECURITY_SCOPE_INVALID");
  }
  return scopeType === "credential"
    ? `sha256:${crypto.createHash("sha256").update(normalized).digest("hex")}`
    : normalized;
}

function revocationRequestHash({ scopeType, scopeKey, reason }) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify({ scopeType, scopeKey, reason })).digest("hex")}`;
}

function mapScopeRevocation(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    scopeType: row.scope_type,
    scopeKey: row.scope_key,
    displayRef: row.display_ref,
    projectId: row.project_id,
    runId: row.run_id,
    reason: row.reason,
    status: row.status,
    affectedRunIds: row.affected_run_ids,
    revokedTokenIds: row.revoked_token_ids,
    frozenSandboxIds: row.frozen_sandbox_ids,
    releasedToolLoadIds: row.released_tool_load_ids,
    releasedSkillLoadIds: row.released_skill_load_ids,
    checkpointRefs: row.checkpoint_refs,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    requestHash: row.request_hash,
    createdAt: iso(row.created_at)
  };
}

async function affectedRunIdsWithClient(client, scopeType, scopeId) {
  let result;
  if (scopeType === "run") {
    result = await client.query("SELECT id AS run_id FROM agent_runs WHERE id = $1", [scopeId]);
  } else if (scopeType === "project") {
    result = await client.query("SELECT id AS run_id FROM agent_runs WHERE project_id = $1", [scopeId]);
  } else if (scopeType === "agent") {
    result = await client.query(
      `SELECT DISTINCT run_id FROM (
        SELECT run_id FROM agent_capability_tokens WHERE agent_id = $1
        UNION SELECT run_id FROM agent_sandboxes WHERE agent_id = $1
        UNION SELECT run_id FROM agent_capability_requests WHERE agent_id = $1
        UNION SELECT run_id FROM agent_capability_skill_requests WHERE agent_id = $1
      ) affected`,
      [scopeId]
    );
  } else if (scopeType === "tool") {
    result = await client.query(
      `SELECT DISTINCT run_id FROM (
        SELECT run_id FROM agent_capability_tokens WHERE tool_id = $1
        UNION SELECT run_id FROM agent_capability_schema_loads WHERE tool_id = $1
        UNION SELECT run_id FROM agent_tool_invocations WHERE tool_id = $1
      ) affected`,
      [scopeId]
    );
  } else if (scopeType === "server") {
    result = await client.query(
      `SELECT DISTINCT run_id FROM (
        SELECT token.run_id FROM agent_capability_tokens token
          JOIN capability_tools tool ON tool.id = token.tool_id WHERE tool.server_id = $1
        UNION SELECT load.run_id FROM agent_capability_schema_loads load
          JOIN capability_tools tool ON tool.id = load.tool_id WHERE tool.server_id = $1
        UNION SELECT load.run_id FROM agent_capability_skill_loads load
          JOIN capability_skills skill ON skill.id = load.skill_id WHERE skill.server_id = $1
      ) affected`,
      [scopeId]
    );
  } else if (scopeType === "credential") {
    result = await client.query(
      `SELECT DISTINCT run_id FROM (
        SELECT token.run_id FROM agent_capability_tokens token
          JOIN capability_tools tool ON tool.id = token.tool_id WHERE tool.credential_ref = $1
        UNION SELECT load.run_id FROM agent_capability_schema_loads load
          JOIN capability_tools tool ON tool.id = load.tool_id WHERE tool.credential_ref = $1
      ) affected`,
      [scopeId]
    );
  } else {
    result = await client.query(
      `SELECT DISTINCT run_id FROM agent_model_provider_routing_decisions
       WHERE selected_profile_id = $1 OR fallback_profile_ids ? $1`,
      [scopeId]
    );
  }
  return result.rows.map((row) => row.run_id).filter(Boolean).sort();
}

async function activeTokenRevocation(client, record) {
  const tool = await client.query(
    `SELECT tool.server_id, tool.credential_ref
     FROM capability_tools tool WHERE tool.id = $1`,
    [record.toolId]
  );
  const serverId = tool.rows[0]?.server_id || null;
  const credentialKey = tool.rows[0]?.credential_ref
    ? securityScopeKey("credential", tool.rows[0].credential_ref)
    : null;
  const result = await client.query(
    `SELECT id, scope_type, scope_key FROM agent_security_scope_revocations
     WHERE status = 'active' AND (
       (scope_type = 'agent' AND scope_key = $1)
       OR (scope_type = 'run' AND scope_key = $2)
       OR (scope_type = 'project' AND scope_key = $3)
       OR (scope_type = 'tool' AND scope_key = $4)
       OR (scope_type = 'server' AND scope_key = $5)
       OR (scope_type = 'credential' AND scope_key = $6)
     ) ORDER BY sequence DESC LIMIT 1`,
    [record.agentId, record.runId, record.projectId, record.toolId, serverId, credentialKey]
  );
  return result.rows[0] || null;
}

async function assertTokenRecordScopeActive(client, record) {
  const revocation = await activeTokenRevocation(client, record);
  if (revocation) {
    throw new ResourceSecurityError(
      "Capability authority is revoked by the active security scope",
      "SECURITY_SCOPE_REVOKED",
      { revocationId: revocation.id, scopeType: revocation.scope_type }
    );
  }
}

async function insertSecurityEvent(client, {
  runId = null,
  projectId = null,
  agentId = null,
  eventType,
  severity = "info",
  decision,
  reasonCode,
  payload = {}
}) {
  await client.query(
    `INSERT INTO agent_security_events (
      id, run_id, project_id, agent_id, event_type, severity,
      decision, reason_code, payload
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [
      makeId("SEC"),
      runId,
      projectId,
      agentId,
      eventType,
      severity,
      decision,
      reasonCode,
      JSON.stringify(payload)
    ]
  );
}

export async function initializeAgentSecurityRepository() {
  for (const [roleId, policy] of Object.entries(ROLE_PERMISSION_MATRIX)) {
    await query(
      `INSERT INTO agent_role_permission_policies (
        role_id, version, status, policy, content_hash
      ) VALUES ($1, $2, 'active', $3::jsonb, $4)
      ON CONFLICT (role_id, version) DO NOTHING`,
      [roleId, policy.version, JSON.stringify(policy), policyHash(policy)]
    );
  }
}

function mapToken(row) {
  return {
    tokenId: row.token_id,
    tokenHash: row.token_hash,
    roleId: row.role_id,
    agentId: row.agent_id,
    runId: row.run_id,
    projectId: row.project_id,
    toolId: row.tool_id,
    scopes: row.scopes,
    sideEffectLevel: row.side_effect_level,
    resourceIds: row.resource_ids,
    expiresAt: iso(row.expires_at),
    transferable: row.transferable,
    status: row.status,
    revocationReason: row.revocation_reason,
    issuedAt: iso(row.issued_at),
    revokedAt: iso(row.revoked_at)
  };
}

export class PostgresCapabilityTokenStore {
  async insert(record) {
    await withTransaction(async (client) => {
      const run = await client.query(
        "SELECT project_id, status FROM agent_runs WHERE id = $1 FOR SHARE",
        [record.runId]
      );
      if (!run.rowCount) throw new Error("Agent Run not found");
      if (run.rows[0].project_id !== record.projectId) {
        throw new Error("Capability Token Project does not match Agent Run");
      }
      if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(run.rows[0].status)) {
        throw new Error("Terminal Agent Run cannot receive a Capability Token");
      }
      await assertTokenRecordScopeActive(client, record);
      await client.query(
        `INSERT INTO agent_capability_tokens (
          token_id, token_hash, role_id, agent_id, run_id, project_id,
          tool_id, scopes, side_effect_level, resource_ids, expires_at,
          transferable, status
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10::jsonb,
          $11, FALSE, 'active'
        )`,
        [
          record.tokenId,
          record.tokenHash,
          record.roleId,
          record.agentId,
          record.runId,
          record.projectId,
          record.toolId,
          JSON.stringify(record.scopes),
          record.sideEffectLevel,
          JSON.stringify(record.resourceIds),
          record.expiresAt
        ]
      );
      await insertSecurityEvent(client, {
        runId: record.runId,
        projectId: record.projectId,
        agentId: record.agentId,
        eventType: "capability-token-issued",
        decision: "allowed",
        reasonCode: "ROLE_POLICY_MATCH",
        payload: {
          tokenId: record.tokenId,
          roleId: record.roleId,
          toolId: record.toolId,
          scopes: record.scopes,
          sideEffectLevel: record.sideEffectLevel,
          resourceIds: record.resourceIds,
          expiresAt: record.expiresAt,
          transferable: false
        }
      });
    });
  }

  async get(tokenId) {
    return withTransaction(async (client) => {
      const result = await client.query(
        "SELECT * FROM agent_capability_tokens WHERE token_id = $1",
        [tokenId]
      );
      if (!result.rowCount) return null;
      const record = mapToken(result.rows[0]);
      if (record.status === "active") await assertTokenRecordScopeActive(client, record);
      return record;
    });
  }

  async expire(tokenId) {
    await withTransaction(async (client) => {
      const result = await client.query(
        `UPDATE agent_capability_tokens
         SET status = 'expired', revocation_reason = 'expired', revoked_at = NOW()
         WHERE token_id = $1 AND status = 'active'
         RETURNING run_id, project_id, agent_id, tool_id`,
        [tokenId]
      );
      if (!result.rowCount) return;
      const token = result.rows[0];
      await insertSecurityEvent(client, {
        runId: token.run_id,
        projectId: token.project_id,
        agentId: token.agent_id,
        eventType: "capability-token-expired",
        decision: "revoked",
        reasonCode: "TOKEN_EXPIRED",
        payload: { tokenId, toolId: token.tool_id }
      });
    });
  }

  async revoke(tokenId, reason) {
    await withTransaction(async (client) => {
      const result = await client.query(
        `UPDATE agent_capability_tokens
         SET status = 'revoked', revocation_reason = $2, revoked_at = NOW()
         WHERE token_id = $1 AND status = 'active'
         RETURNING run_id, project_id, agent_id, tool_id`,
        [tokenId, reason]
      );
      if (!result.rowCount) return;
      const token = result.rows[0];
      await insertSecurityEvent(client, {
        runId: token.run_id,
        projectId: token.project_id,
        agentId: token.agent_id,
        eventType: "capability-token-revoked",
        severity: "warning",
        decision: "revoked",
        reasonCode: "TOKEN_REVOKED",
        payload: { tokenId, toolId: token.tool_id, reason }
      });
    });
  }
}

export function createPersistedCapabilityTokenService(options = {}) {
  return new CapabilityTokenService({
    tokenStore: new PostgresCapabilityTokenStore(),
    ...options
  });
}

export async function assertSecurityScopeActive({ scopeType, scopeId }) {
  const scopeKey = securityScopeKey(scopeType, scopeId);
  const result = await query(
    `SELECT id, scope_type, scope_key FROM agent_security_scope_revocations
     WHERE scope_type = $1 AND scope_key = $2 AND status = 'active'
     ORDER BY sequence DESC LIMIT 1`,
    [scopeType, scopeKey]
  );
  // Host-level provider revocations also constrain private workspaces.
  const shared=scopeType==='provider'&&process.env.AUTO_R_WORKSPACE_SCHEMA&&process.env.AUTO_R_WORKSPACE_SCHEMA!=='public'
    ?await query("SELECT id FROM public.agent_security_scope_revocations WHERE scope_type=$1 AND scope_key=$2 AND status='active' ORDER BY sequence DESC LIMIT 1",[scopeType,scopeKey]):{rowCount:0,rows:[]};
  if (result.rowCount||shared.rowCount) {
    throw new ResourceSecurityError(
      "Execution authority is revoked by the active security scope",
      "SECURITY_SCOPE_REVOKED",
      { revocationId: (result.rows[0]||shared.rows[0]).id, scopeType }
    );
  }
  return { active: true, scopeType, scopeKey };
}

export async function listSecurityScopeAffectedRunIds(scopeType, scopeId) {
  securityScopeKey(scopeType, scopeId);
  return withTransaction((client) => affectedRunIdsWithClient(client, scopeType, scopeId));
}

export async function listSecurityScopeRevocations() {
  const result = await query(
    "SELECT * FROM agent_security_scope_revocations ORDER BY sequence DESC"
  );
  return result.rows.map(mapScopeRevocation);
}

export async function revokeSecurityScope({
  scopeType,
  scopeId,
  reason,
  checkpointRefs = [],
  researcherConfirmed,
  idempotencyKey
}) {
  const scopeKey = securityScopeKey(scopeType, scopeId);
  const displayRef = scopeType === "credential" ? scopeKey : String(scopeId).trim();
  const requestHash = revocationRequestHash({ scopeType, scopeKey, reason });
  const revocationId = makeId("SRV");
  await withTransaction(async (client) => {
    const existing = await client.query(
      `SELECT * FROM agent_security_scope_revocations
       WHERE scope_type = $1 AND scope_key = $2 AND idempotency_key = $3`,
      [scopeType, scopeKey, idempotencyKey]
    );
    if (existing.rowCount) {
      if (existing.rows[0].request_hash !== requestHash) {
        throw new Error("Security scope revocation idempotency conflict");
      }
      return;
    }
    const affectedRunIds = await affectedRunIdsWithClient(client, scopeType, scopeId);
    const runRows = affectedRunIds.length
      ? await client.query(
          "SELECT id, project_id FROM agent_runs WHERE id = ANY($1::text[]) ORDER BY id",
          [affectedRunIds]
        )
      : { rows: [] };
    const projectIds = [...new Set(runRows.rows.map((row) => row.project_id))];
    const projectId = scopeType === "project"
      ? String(scopeId)
      : projectIds.length === 1 ? projectIds[0] : null;
    const runId = scopeType === "run" ? String(scopeId) : null;

    let revoked;
    if (scopeType === "agent") {
      revoked = await client.query(
        `UPDATE agent_capability_tokens SET status = 'revoked', revocation_reason = $2, revoked_at = NOW()
         WHERE agent_id = $1 AND status = 'active' RETURNING token_id, run_id, project_id, agent_id, tool_id`,
        [scopeId, reason]
      );
    } else if (scopeType === "run") {
      revoked = await client.query(
        `UPDATE agent_capability_tokens SET status = 'revoked', revocation_reason = $2, revoked_at = NOW()
         WHERE run_id = $1 AND status = 'active' RETURNING token_id, run_id, project_id, agent_id, tool_id`,
        [scopeId, reason]
      );
    } else if (scopeType === "project") {
      revoked = await client.query(
        `UPDATE agent_capability_tokens SET status = 'revoked', revocation_reason = $2, revoked_at = NOW()
         WHERE project_id = $1 AND status = 'active' RETURNING token_id, run_id, project_id, agent_id, tool_id`,
        [scopeId, reason]
      );
    } else if (scopeType === "tool") {
      revoked = await client.query(
        `UPDATE agent_capability_tokens SET status = 'revoked', revocation_reason = $2, revoked_at = NOW()
         WHERE tool_id = $1 AND status = 'active' RETURNING token_id, run_id, project_id, agent_id, tool_id`,
        [scopeId, reason]
      );
    } else if (scopeType === "server") {
      revoked = await client.query(
        `UPDATE agent_capability_tokens token SET status = 'revoked', revocation_reason = $2, revoked_at = NOW()
         WHERE token.status = 'active' AND EXISTS (
           SELECT 1 FROM capability_tools tool WHERE tool.id = token.tool_id AND tool.server_id = $1
         ) RETURNING token.token_id, token.run_id, token.project_id, token.agent_id, token.tool_id`,
        [scopeId, reason]
      );
    } else if (scopeType === "credential") {
      revoked = await client.query(
        `UPDATE agent_capability_tokens token SET status = 'revoked', revocation_reason = $2, revoked_at = NOW()
         WHERE token.status = 'active' AND EXISTS (
           SELECT 1 FROM capability_tools tool WHERE tool.id = token.tool_id AND tool.credential_ref = $1
         ) RETURNING token.token_id, token.run_id, token.project_id, token.agent_id, token.tool_id`,
        [scopeId, reason]
      );
    } else {
      revoked = { rows: [] };
    }

    const frozen = affectedRunIds.length
      ? await client.query(
          `UPDATE agent_sandboxes SET status = 'frozen', frozen_at = NOW()
           WHERE run_id = ANY($1::text[]) AND status = 'provisioned'
           RETURNING id, run_id, project_id, agent_id`,
          [affectedRunIds]
        )
      : { rows: [] };
    const toolLoads = affectedRunIds.length
      ? await client.query(
          `SELECT load.* FROM agent_capability_schema_loads load
           WHERE load.run_id = ANY($1::text[]) AND load.status = 'loaded'
             AND NOT EXISTS (
               SELECT 1 FROM agent_capability_lifecycle_events event
               WHERE event.load_id = load.id AND event.event_type = 'released'
             ) FOR UPDATE`,
          [affectedRunIds]
        )
      : { rows: [] };
    for (const load of toolLoads.rows) {
      await client.query(
        `INSERT INTO agent_capability_lifecycle_events (
          id, request_id, authorization_id, load_id, run_id, step_id, tool_id,
          event_type, actor_type, payload
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'released', 'harness', $8::jsonb)
        ON CONFLICT DO NOTHING`,
        [makeId("CPL"), load.request_id, load.authorization_id, load.id, load.run_id,
          load.step_id, load.tool_id, JSON.stringify({ reason, securityRevocationId: revocationId, schemaRemovedFromActiveContext: true, invocationAuthorityRevoked: true })]
      );
    }
    const skillLoads = affectedRunIds.length
      ? await client.query(
          `SELECT load.* FROM agent_capability_skill_loads load
           WHERE load.run_id = ANY($1::text[]) AND load.status = 'loaded'
             AND NOT EXISTS (
               SELECT 1 FROM agent_capability_skill_lifecycle_events event
               WHERE event.load_id = load.id AND event.event_type = 'released'
             ) FOR UPDATE`,
          [affectedRunIds]
        )
      : { rows: [] };
    for (const load of skillLoads.rows) {
      await client.query(
        `INSERT INTO agent_capability_skill_lifecycle_events (
          id, request_id, authorization_id, load_id, run_id, step_id, skill_id,
          event_type, actor_type, payload
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'released', 'harness', $8::jsonb)
        ON CONFLICT DO NOTHING`,
        [makeId("CSL"), load.request_id, load.authorization_id, load.id, load.run_id,
          load.step_id, load.skill_id, JSON.stringify({ reason, securityRevocationId: revocationId, instructionsRemovedFromActiveContext: true })]
      );
    }

    const normalizedCheckpointRefs = checkpointRefs
      .filter((item) => affectedRunIds.includes(item.runId))
      .map((item) => ({
        runId: item.runId,
        checkpointId: item.checkpointId || null,
        status: item.status,
        reasonCode: item.reasonCode || null
      }));
    await client.query(
      `INSERT INTO agent_security_scope_revocations (
        id, scope_type, scope_key, display_ref, project_id, run_id, reason,
        affected_run_ids, revoked_token_ids, frozen_sandbox_ids,
        released_tool_load_ids, released_skill_load_ids, checkpoint_refs,
        researcher_confirmed, idempotency_key, request_hash
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb,
        $10::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, $14, $15, $16)`,
      [revocationId, scopeType, scopeKey, displayRef, projectId, runId, reason,
        JSON.stringify(affectedRunIds), JSON.stringify(revoked.rows.map((row) => row.token_id)),
        JSON.stringify(frozen.rows.map((row) => row.id)), JSON.stringify(toolLoads.rows.map((row) => row.id)),
        JSON.stringify(skillLoads.rows.map((row) => row.id)), JSON.stringify(normalizedCheckpointRefs),
        researcherConfirmed, idempotencyKey, requestHash]
    );
    for (const affectedRunId of affectedRunIds) {
      const affectedProjectId = runRows.rows.find((row) => row.id === affectedRunId)?.project_id || null;
      await insertSecurityEvent(client, {
        runId: affectedRunId,
        projectId: affectedProjectId,
        eventType: "security-scope-revoked",
        severity: "critical",
        decision: "revoked",
        reasonCode: "SECURITY_SCOPE_REVOKED",
        payload: {
          revocationId,
          scopeType,
          scopeRef: displayRef,
          checkpointRef: normalizedCheckpointRefs.find((item) => item.runId === affectedRunId) || null,
          reason
        }
      });
    }
    if (scopeType === "run" && affectedRunIds.includes(String(scopeId))) {
      await insertSecurityEvent(client, {
        runId: String(scopeId),
        projectId,
        eventType: "run-resource-kill-switch",
        severity: "critical",
        decision: "frozen",
        reasonCode: "RUN_KILL_SWITCH",
        payload: {
          revocationId,
          reason,
          revokedTokenIds: revoked.rows.map((row) => row.token_id),
          frozenSandboxIds: frozen.rows.map((row) => row.id),
          checkpointRef: normalizedCheckpointRefs.find((item) => item.runId === String(scopeId)) || null
        }
      });
    }
  });
  const result = await query("SELECT * FROM agent_security_scope_revocations WHERE id = $1", [revocationId]);
  if (result.rowCount) return mapScopeRevocation(result.rows[0]);
  const replay = await query(
    `SELECT * FROM agent_security_scope_revocations
     WHERE scope_type = $1 AND scope_key = $2 AND idempotency_key = $3`,
    [scopeType, scopeKey, idempotencyKey]
  );
  return mapScopeRevocation(replay.rows[0]);
}

export async function registerSandbox({
  sandboxId,
  runId,
  projectId,
  agentId,
  roleId,
  providerType,
  rootRef,
  resourcePolicy
}) {
  const normalizedRootRef = String(rootRef || "").normalize("NFC");
  if (!normalizedRootRef || normalizedRootRef.startsWith("/")
      || normalizedRootRef.includes("\\") || normalizedRootRef.includes("\0")
      || normalizedRootRef.includes("//") || normalizedRootRef.split("/").includes("..")
      || normalizedRootRef.split("/").includes(".")
      || normalizedRootRef !== normalizedRootRef.replace(/^\/+|\/+$/g, "")) {
    throw new ResourceSecurityError("Sandbox root reference must be normalized and relative", "UNSAFE_SANDBOX_ROOT_REF");
  }
  await withTransaction(async (client) => {
    const run = await client.query(
      "SELECT project_id FROM agent_runs WHERE id = $1 FOR SHARE",
      [runId]
    );
    if (!run.rowCount) throw new Error("Agent Run not found");
    if (run.rows[0].project_id !== projectId) throw new Error("Sandbox Project does not match Agent Run");
    await client.query(
      `INSERT INTO agent_sandboxes (
        id, run_id, project_id, agent_id, role_id, provider_type,
        root_ref, resource_policy, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'provisioned')`,
      [
        sandboxId,
        runId,
        projectId,
        agentId,
        roleId,
        providerType,
        normalizedRootRef,
        JSON.stringify(resourcePolicy)
      ]
    );
    await insertSecurityEvent(client, {
      runId,
      projectId,
      agentId,
      eventType: "sandbox-provisioned",
      decision: "allowed",
      reasonCode: "RESOURCE_POLICY_BOUND",
      payload: { sandboxId, roleId, providerType, resourcePolicy }
    });
  });
  return getRunSecurityStatus(runId);
}

export async function revokeRunResources(runId, reason) {
  await revokeSecurityScope({
    scopeType: "run",
    scopeId: runId,
    reason,
    checkpointRefs: [],
    researcherConfirmed: true,
    idempotencyKey: `${runId}:legacy-run-kill-switch-v2`
  });
  return getRunSecurityStatus(runId);
}

export async function destroySandboxRecord(sandboxId, reason = "execution-complete") {
  await withTransaction(async (client) => {
    const result = await client.query(
      `UPDATE agent_sandboxes
       SET status = 'destroyed', destroyed_at = NOW()
       WHERE id = $1 AND status = 'provisioned'
       RETURNING run_id, project_id, agent_id`,
      [sandboxId]
    );
    if (!result.rowCount) return;
    const sandbox = result.rows[0];
    await insertSecurityEvent(client, {
      runId: sandbox.run_id,
      projectId: sandbox.project_id,
      agentId: sandbox.agent_id,
      eventType: "sandbox-destroyed",
      decision: "destroyed",
      reasonCode: "SANDBOX_LIFECYCLE_COMPLETE",
      payload: { sandboxId, reason }
    });
  });
}

export async function getAgentSecurityStatus() {
  const [policies, egress, sandboxCounts, tokenCounts, eventCount] = await Promise.all([
    query(`SELECT DISTINCT ON (role_id) role_id, version, status, policy, content_hash, created_at
           FROM agent_role_permission_policies ORDER BY role_id, version DESC`),
    query(`SELECT policy_id, version, status, base_url, path_prefix, methods,
                  data_classes, trust_tier, created_at
           FROM agent_network_egress_policies WHERE status = 'active'
           ORDER BY policy_id, version DESC`),
    query("SELECT status, COUNT(*)::integer AS count FROM agent_sandboxes GROUP BY status"),
    query("SELECT status, COUNT(*)::integer AS count FROM agent_capability_tokens GROUP BY status"),
    query("SELECT COUNT(*)::integer AS count FROM agent_security_events")
  ]);
  return {
    boundary: {
      defaultFilesystemAccess: "deny",
      defaultNetworkEgress: "deny",
      hostAccess: false,
      credentialHandling: "vault-reference-only",
      maxCapabilityTokenLifetimeSeconds: 900,
      processIsolationConnected: true,
      toolExecutionConnected: true
    },
    rolePolicies: policies.rows.map((row) => ({
      roleId: row.role_id,
      version: Number(row.version),
      status: row.status,
      policy: row.policy,
      contentHash: row.content_hash,
      createdAt: iso(row.created_at)
    })),
    activeEgressPolicies: egress.rows.map((row) => ({
      policyId: row.policy_id,
      version: Number(row.version),
      status: row.status,
      baseUrl: row.base_url,
      pathPrefix: row.path_prefix,
      methods: row.methods,
      dataClasses: row.data_classes,
      trustTier: row.trust_tier,
      createdAt: iso(row.created_at)
    })),
    sandboxCounts: Object.fromEntries(sandboxCounts.rows.map((row) => [row.status, Number(row.count)])),
    tokenCounts: Object.fromEntries(tokenCounts.rows.map((row) => [row.status, Number(row.count)])),
    securityEventCount: Number(eventCount.rows[0].count)
  };
}

export async function getRunSecurityStatus(runId) {
  const [run, sandboxes, tokens, events, revocations] = await Promise.all([
    query("SELECT id, project_id, status FROM agent_runs WHERE id = $1", [runId]),
    query("SELECT * FROM agent_sandboxes WHERE run_id = $1 ORDER BY created_at, id", [runId]),
    query(
      `SELECT token_id, role_id, agent_id, run_id, project_id, tool_id,
        scopes, side_effect_level, resource_ids, expires_at, transferable,
        status, revocation_reason, issued_at, revoked_at
       FROM agent_capability_tokens WHERE run_id = $1 ORDER BY issued_at, token_id`,
      [runId]
    ),
    query("SELECT * FROM agent_security_events WHERE run_id = $1 ORDER BY sequence", [runId]),
    query(
      `SELECT * FROM agent_security_scope_revocations
       WHERE run_id = $1 OR affected_run_ids ? $1 ORDER BY sequence`,
      [runId]
    )
  ]);
  if (!run.rowCount) throw new Error("Agent Run not found");
  return {
    runId,
    projectId: run.rows[0].project_id,
    runStatus: run.rows[0].status,
    sandboxes: sandboxes.rows.map((row) => ({
      id: row.id,
      agentId: row.agent_id,
      roleId: row.role_id,
      providerType: row.provider_type,
      rootRef: row.root_ref,
      resourcePolicy: row.resource_policy,
      status: row.status,
      createdAt: iso(row.created_at),
      frozenAt: iso(row.frozen_at),
      destroyedAt: iso(row.destroyed_at)
    })),
    tokens: tokens.rows.map((row) => ({
      tokenId: row.token_id,
      roleId: row.role_id,
      agentId: row.agent_id,
      toolId: row.tool_id,
      scopes: row.scopes,
      sideEffectLevel: row.side_effect_level,
      resourceIds: row.resource_ids,
      expiresAt: iso(row.expires_at),
      transferable: row.transferable,
      status: row.status,
      revocationReason: row.revocation_reason,
      issuedAt: iso(row.issued_at),
      revokedAt: iso(row.revoked_at)
    })),
    events: events.rows.map((row) => ({
      id: row.id,
      sequence: Number(row.sequence),
      agentId: row.agent_id,
      eventType: row.event_type,
      severity: row.severity,
      decision: row.decision,
      reasonCode: row.reason_code,
      payload: row.payload,
      createdAt: iso(row.created_at)
    })),
    revocations: revocations.rows.map(mapScopeRevocation)
  };
}

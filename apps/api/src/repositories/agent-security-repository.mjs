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
    const result = await query(
      "SELECT * FROM agent_capability_tokens WHERE token_id = $1",
      [tokenId]
    );
    return result.rowCount ? mapToken(result.rows[0]) : null;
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
  await withTransaction(async (client) => {
    const run = await client.query(
      "SELECT project_id FROM agent_runs WHERE id = $1 FOR SHARE",
      [runId]
    );
    if (!run.rowCount) throw new Error("Agent Run not found");
    const projectId = run.rows[0].project_id;
    const revoked = await client.query(
      `UPDATE agent_capability_tokens
       SET status = 'revoked', revocation_reason = $2, revoked_at = NOW()
       WHERE run_id = $1 AND status = 'active'
       RETURNING token_id, agent_id, tool_id`,
      [runId, reason]
    );
    const frozen = await client.query(
      `UPDATE agent_sandboxes
       SET status = 'frozen', frozen_at = NOW()
       WHERE run_id = $1 AND status = 'provisioned'
       RETURNING id, agent_id`,
      [runId]
    );
    await insertSecurityEvent(client, {
      runId,
      projectId,
      eventType: "run-resource-kill-switch",
      severity: "high",
      decision: "frozen",
      reasonCode: "RUN_KILL_SWITCH",
      payload: {
        reason,
        revokedTokenIds: revoked.rows.map((row) => row.token_id),
        frozenSandboxIds: frozen.rows.map((row) => row.id)
      }
    });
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
  const [run, sandboxes, tokens, events] = await Promise.all([
    query("SELECT id, project_id, status FROM agent_runs WHERE id = $1", [runId]),
    query("SELECT * FROM agent_sandboxes WHERE run_id = $1 ORDER BY created_at, id", [runId]),
    query(
      `SELECT token_id, role_id, agent_id, run_id, project_id, tool_id,
        scopes, side_effect_level, resource_ids, expires_at, transferable,
        status, revocation_reason, issued_at, revoked_at
       FROM agent_capability_tokens WHERE run_id = $1 ORDER BY issued_at, token_id`,
      [runId]
    ),
    query("SELECT * FROM agent_security_events WHERE run_id = $1 ORDER BY sequence", [runId])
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
    }))
  };
}

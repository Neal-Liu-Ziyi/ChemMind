import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const INTERNAL_SERVER_ID = "capability-server-internal-research";
const APPROVED_BRIEF_TOOL_ID = "get-approved-brief-v1";
const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

const approvedBriefInputSchema = {
  type: "object",
  required: ["runId"],
  additionalProperties: false,
  properties: { runId: { type: "string", maxLength: 200 } }
};

const approvedBriefOutputSchema = {
  type: "object",
  required: [
    "runId", "projectId", "briefId", "briefVersion", "researchMode", "title",
    "objective", "scope", "successCriteria", "safetyBoundaries", "approvedSources",
    "informationCutoff"
  ],
  additionalProperties: false,
  properties: {
    runId: { type: "string", maxLength: 200 },
    projectId: { type: "string", maxLength: 200 },
    briefId: { type: "string", maxLength: 200 },
    briefVersion: { type: "integer" },
    researchMode: { type: "string", maxLength: 120 },
    title: { type: "string", maxLength: 4000 },
    objective: { type: "string", maxLength: 8000 },
    scope: { type: "array" },
    successCriteria: { type: "array" },
    safetyBoundaries: { type: "array" },
    approvedSources: { type: "array" },
    informationCutoff: { type: "string", maxLength: 120 }
  }
};

const definition = Object.freeze({
  toolId: APPROVED_BRIEF_TOOL_ID,
  serverId: INTERNAL_SERVER_ID,
  name: APPROVED_BRIEF_TOOL_ID,
  capabilitySummary: "Read the researcher-approved Brief bound to the current Run.",
  inputSchema: approvedBriefInputSchema,
  outputSchema: approvedBriefOutputSchema,
  sideEffectLevel: "read-only",
  requiredScopes: ["brief:read"],
  privacyClasses: ["project"],
  idempotencyStrategy: "run-tool-key",
  retryPolicy: { maxAttempts: 1, retryable: false },
  costClass: "internal",
  latencyClass: "low",
  compatibility: { agentRoles: ["research-supervisor"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"] },
  trustTier: "internal",
  version: "1",
  status: "active",
  credentialRef: null
});

function stableHash(value) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export async function initializeAgentToolRepository() {
  await query(
    `INSERT INTO capability_servers (
      id, provider, trust_tier, permission_domain, description,
      data_residency, auth_profile_type, health, version, source, status
    ) VALUES ($1, 'auto-r', 'internal', 'research-runtime',
      'Built-in read-only tools executed by the Harness.', 'local', 'none',
      'healthy', '1', 'application', 'active')
    ON CONFLICT (id) DO NOTHING`,
    [INTERNAL_SERVER_ID]
  );
  await query(
    `INSERT INTO capability_tools (
      id, server_id, name, capability_summary, input_schema, output_schema,
      side_effect_level, required_scopes, privacy_classes, idempotency_strategy,
      retry_policy, cost_class, latency_class, compatibility, trust_tier,
      version, status, credential_ref
    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8::jsonb, $9::jsonb,
      $10, $11::jsonb, $12, $13, $14::jsonb, $15, $16, $17, $18)
    ON CONFLICT (id) DO NOTHING`,
    [
      definition.toolId,
      definition.serverId,
      definition.name,
      definition.capabilitySummary,
      JSON.stringify(definition.inputSchema),
      JSON.stringify(definition.outputSchema),
      definition.sideEffectLevel,
      JSON.stringify(definition.requiredScopes),
      JSON.stringify(definition.privacyClasses),
      definition.idempotencyStrategy,
      JSON.stringify(definition.retryPolicy),
      definition.costClass,
      definition.latencyClass,
      JSON.stringify(definition.compatibility),
      definition.trustTier,
      definition.version,
      definition.status,
      definition.credentialRef
    ]
  );
}

export class PostgresToolRegistry {
  get(toolId) {
    if (toolId === definition.toolId) return definition;
    return null;
  }

  async list() {
    const result = await query(
      `SELECT id, server_id, name, capability_summary, input_schema, output_schema,
        side_effect_level, required_scopes, privacy_classes, idempotency_strategy,
        retry_policy, cost_class, latency_class, compatibility, trust_tier, version,
        status, credential_ref, created_at
       FROM capability_tools WHERE status = 'active' ORDER BY id`
    );
    return result.rows.map((row) => ({
      toolId: row.id,
      serverId: row.server_id,
      name: row.name,
      capabilitySummary: row.capability_summary,
      inputSchema: row.input_schema,
      outputSchema: row.output_schema,
      sideEffectLevel: row.side_effect_level,
      requiredScopes: row.required_scopes,
      privacyClasses: row.privacy_classes,
      idempotencyStrategy: row.idempotency_strategy,
      retryPolicy: row.retry_policy,
      costClass: row.cost_class,
      latencyClass: row.latency_class,
      compatibility: row.compatibility,
      trustTier: row.trust_tier,
      version: row.version,
      status: row.status,
      credentialRef: row.credential_ref,
      createdAt: iso(row.created_at)
    }));
  }
}

export async function getApprovedBriefForRun(runId) {
  const result = await query(
    `SELECT run.id AS run_id, run.project_id, run.research_brief_id AS brief_id,
      run.research_brief_version AS brief_version, version.research_mode,
      version.title, version.objective, version.scope, version.success_criteria,
      version.safety_boundaries, version.approved_sources, version.information_cutoff,
      version.status, version.researcher_confirmed
     FROM agent_runs run
     JOIN research_brief_versions version
       ON version.brief_id = run.research_brief_id
      AND version.version = run.research_brief_version
     WHERE run.id = $1`,
    [runId]
  );
  if (!result.rowCount) throw new Error("Agent Run not found");
  const row = result.rows[0];
  if (row.status !== "approved" || !row.researcher_confirmed) {
    throw new Error("Tool requires an approved researcher-confirmed Research Brief");
  }
  return {
    runId: row.run_id,
    projectId: row.project_id,
    briefId: row.brief_id,
    briefVersion: Number(row.brief_version),
    researchMode: row.research_mode,
    title: row.title,
    objective: row.objective,
    scope: row.scope,
    successCriteria: row.success_criteria,
    safetyBoundaries: row.safety_boundaries,
    approvedSources: row.approved_sources,
    informationCutoff: iso(row.information_cutoff)
  };
}

function invocationKeyParts(key) {
  const first = String(key).indexOf(":");
  const second = String(key).indexOf(":", first + 1);
  if (first < 1 || second < first + 2) return null;
  return {
    runId: key.slice(0, first),
    toolId: key.slice(first + 1, second),
    idempotencyKey: key.slice(second + 1)
  };
}

function mapInvocation(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    projectId: row.project_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    toolId: row.tool_id,
    tokenId: row.token_id,
    idempotencyKey: row.idempotency_key,
    status: row.status,
    inputHash: row.input_hash,
    outputHash: row.output_hash,
    output: row.output,
    policyDecision: row.policy_decision,
    reasonCode: row.reason_code,
    durationMs: row.duration_ms,
    createdAt: iso(row.created_at)
  };
}

export class PostgresToolInvocationStore {
  async get(key) {
    const parts = invocationKeyParts(key);
    if (!parts) return null;
    const result = await query(
      `SELECT * FROM agent_tool_invocations
       WHERE run_id = $1 AND tool_id = $2 AND idempotency_key = $3
         AND status = 'completed'
       ORDER BY sequence DESC LIMIT 1`,
      [parts.runId, parts.toolId, parts.idempotencyKey]
    );
    if (!result.rowCount) return null;
    const invocation = mapInvocation(result.rows[0]);
    return {
      toolId: invocation.toolId,
      idempotencyKey: invocation.idempotencyKey,
      output: invocation.output,
      verified: false,
      invocationId: invocation.id,
      replaySource: "persistent-invocation"
    };
  }

  async set(key, result, metadata = {}) {
    const parts = invocationKeyParts(key);
    if (!parts) throw new Error("Tool invocation key is malformed");
    const inputHash = stableHash(metadata.input || {});
    const outputHash = stableHash(result.output || {});
    const existing = await this.get(key);
    if (existing) return existing;
    const record = {
      id: makeId("TIN"),
      runId: metadata.runId || parts.runId,
      stepId: metadata.stepId || null,
      projectId: metadata.projectId,
      agentId: metadata.agentId,
      roleId: metadata.roleId,
      toolId: metadata.toolId || parts.toolId,
      tokenId: metadata.tokenId,
      idempotencyKey: metadata.idempotencyKey || parts.idempotencyKey,
      inputHash,
      outputHash,
      output: result.output,
      durationMs: metadata.durationMs ?? null
    };
    await withTransaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
      const concurrent = await client.query(
        `SELECT id FROM agent_tool_invocations
         WHERE run_id = $1 AND tool_id = $2 AND idempotency_key = $3
           AND status = 'completed' LIMIT 1`,
        [record.runId, record.toolId, record.idempotencyKey]
      );
      if (concurrent.rowCount) return;
      await client.query(
        `INSERT INTO agent_tool_invocations (
          id, run_id, step_id, project_id, agent_id, role_id, tool_id,
          token_id, idempotency_key, status, input_hash, output_hash, output,
          policy_decision, reason_code, duration_ms
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'completed', $10, $11,
          $12::jsonb, 'allowed', 'TOOL_EXECUTED', $13)`,
        [
          record.id, record.runId, record.stepId, record.projectId, record.agentId,
          record.roleId, record.toolId, record.tokenId, record.idempotencyKey,
          record.inputHash, record.outputHash, JSON.stringify(record.output), record.durationMs
        ]
      );
    });
    return {
      ...result,
      invocationId: record.id
    };
  }

  async recordReplay({ key, runId, toolId, idempotencyKey }) {
    const existing = await this.get(key);
    if (!existing) return;
    const source = await query(
      `SELECT * FROM agent_tool_invocations
       WHERE run_id = $1 AND tool_id = $2 AND idempotency_key = $3
         AND status = 'completed' ORDER BY sequence DESC LIMIT 1`,
      [runId, toolId, idempotencyKey]
    );
    if (!source.rowCount) return;
    const row = source.rows[0];
    await query(
      `INSERT INTO agent_tool_invocations (
        id, run_id, step_id, project_id, agent_id, role_id, tool_id, token_id,
        idempotency_key, status, input_hash, output_hash, output,
        policy_decision, reason_code, duration_ms
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'replayed', $10, $11,
        $12::jsonb, 'allowed', 'IDEMPOTENCY_REPLAY', $13)`,
      [
        makeId("TIN"), row.run_id, row.step_id, row.project_id, row.agent_id,
        row.role_id, row.tool_id, row.token_id, row.idempotency_key,
        row.input_hash, row.output_hash, JSON.stringify(row.output), row.duration_ms
      ]
    );
  }
}

export { APPROVED_BRIEF_TOOL_ID, definition as approvedBriefToolDefinition };

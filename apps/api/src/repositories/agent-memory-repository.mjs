import crypto from "node:crypto";
import { memoryCandidateHash, scanForSensitiveData, verifyMemoryCandidate } from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();
const MEMORY_STATUSES = new Set(["candidate", "verified", "active", "superseded", "rejected", "expired", "archived"]);
const MEMORY_TYPES = new Set(["working", "episodic", "semantic", "procedural", "preference"]);
const SCOPES = new Set(["agent-private", "run-shared", "project", "program", "user-preference", "system-procedural"]);
const TERMINAL_MEMORY_EVENTS = new Set(["rejected", "superseded", "expired", "archived", "revoked"]);
const MEMORY_RELATIONSHIP_TYPES = new Set(["supersedes", "supports", "contradicts", "derived-from"]);

const SYSTEM_PROCEDURAL_MEMORIES = Object.freeze([
  {
    id: "MEM-SYSTEM-ROLE-CONTRACTS-V1",
    key: "role-contract-authority",
    registry: "agent-role-definitions",
    sourceRefs: ["prompt-governance-evaluator-v1", "agent_role_definitions"],
    allowedRoles: ["research-supervisor", "retrieval-worker", "chemistry-extractor", "verifier-auditor"]
  },
  {
    id: "MEM-SYSTEM-WORKFLOW-PROTOCOLS-V1",
    key: "workflow-protocol-authority",
    registry: "workflow-protocols",
    sourceRefs: ["workflow_protocols", "workflow-stage-runtime-v1"],
    allowedRoles: ["research-supervisor", "retrieval-worker", "chemistry-extractor", "verifier-auditor"]
  },
  {
    id: "MEM-SYSTEM-CAPABILITY-REGISTRY-V1",
    key: "capability-permission-authority",
    registry: "capability-registry",
    sourceRefs: ["capability_tools", "capability_skills", "agent_role_permission_policies"],
    allowedRoles: ["research-supervisor", "retrieval-worker", "chemistry-extractor", "verifier-auditor"]
  },
  {
    id: "MEM-SYSTEM-CONTEXT-APPROVAL-V1",
    key: "context-approval-authority",
    registry: "context-contracts-and-approval-policy",
    sourceRefs: ["context-contract-registry-v1", "researcher-gated"],
    allowedRoles: ["research-supervisor", "retrieval-worker", "chemistry-extractor", "verifier-auditor"]
  }
]);

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function mapMemory(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    scopeType: row.scope_type,
    scopeId: row.scope_id,
    memoryType: row.memory_type,
    status: row.status,
    effectiveStatus: row.lifecycle_event_type || (row.expires_at && new Date(row.expires_at) <= new Date() ? "expired" : row.status),
    lifecycleEventType: row.lifecycle_event_type || null,
    lifecycleReason: row.lifecycle_payload?.reason || null,
    lifecycleAt: iso(row.lifecycle_created_at),
    content: row.content,
    sourceRefs: row.source_refs,
    confidence: Number(row.confidence),
    importance: Number(row.importance),
    trustLevel: row.trust_level,
    informationCutoff: iso(row.information_cutoff),
    createdByAgentId: row.created_by_agent_id,
    createdInRunId: row.created_in_run_id,
    createdInStepId: row.created_in_step_id,
    projectId: row.project_id,
    programId: row.program_id,
    ownerAgentId: row.owner_agent_id,
    validFrom: iso(row.valid_from),
    validTo: iso(row.valid_to),
    supersedesMemoryId: row.supersedes_memory_id,
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at)
  };
}

function mapMemoryRelation(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    sourceMemoryId: row.source_memory_id,
    targetMemoryId: row.target_memory_id,
    relationshipType: row.relationship_type,
    rationale: row.rationale,
    sourceRefs: row.source_refs,
    runId: row.run_id,
    projectId: row.project_id,
    programId: row.program_id,
    createdBy: row.created_by,
    researcherConfirmed: row.researcher_confirmed,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapMemoryVerification(row) {
  return { id: row.id, sequence: Number(row.sequence), memoryId: row.memory_id, runId: row.run_id, projectId: row.project_id, programId: row.program_id, verifierRole: row.verifier_role, verifierVersion: row.verifier_version, classification: row.classification, findings: row.findings, candidateHash: row.candidate_hash, sourceRefsHash: row.source_refs_hash, authorityPreserved: row.authority_preserved, permissionExpansion: row.permission_expansion, status: row.status, verificationHash: row.verification_hash, reason: row.reason, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapMemoryPromotionDecision(row) {
  return { id: row.id, sequence: Number(row.sequence), candidateMemoryId: row.candidate_memory_id, promotedMemoryId: row.promoted_memory_id, verificationId: row.verification_id, candidateHash: row.candidate_hash, expectedVerificationHash: row.expected_verification_hash, targetScopeType: row.target_scope_type, targetScopeId: row.target_scope_id, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, decisionHash: row.decision_hash, createdAt: iso(row.created_at) };
}

export async function initializeAgentMemoryRepository() {
  await withTransaction(async (client) => {
    for (const item of SYSTEM_PROCEDURAL_MEMORIES) {
      await client.query(
        `INSERT INTO agent_memory_items (
          id, scope_type, scope_id, memory_type, status, content, source_refs,
          confidence, importance, trust_level, information_cutoff,
          created_by_agent_id, created_in_run_id, created_in_step_id, project_id,
          program_id, owner_agent_id, valid_from, valid_to, supersedes_memory_id,
          expires_at
        ) VALUES ($1, 'system-procedural', 'auto-r-v2', 'procedural', 'active',
          $2::jsonb, $3::jsonb, 1, 1, 'system', NULL, 'harness', NULL, NULL,
          NULL, NULL, NULL, NOW(), NULL, NULL, NULL)
        ON CONFLICT (id) DO NOTHING`,
        [item.id, JSON.stringify({ key: item.key, registry: item.registry, allowedRoles: item.allowedRoles, protectedLayerAuthority: true, instructionBodyCopied: false, permissionAuthority: false }), JSON.stringify(item.sourceRefs)]
      );
      await client.query(
        `INSERT INTO agent_memory_events (
          id, memory_id, run_id, agent_id, role_id, event_type, payload,
          idempotency_key
        ) VALUES ($1, $2, NULL, 'harness', NULL, 'created', $3::jsonb, $4)
        ON CONFLICT DO NOTHING`,
        [`MEME-SYSTEM-${item.id}`, item.id, JSON.stringify({ scopeType: "system-procedural", memoryType: "procedural", status: "active", protectedLayerAuthority: true }), `system-procedural:${item.id}`]
      );
    }
  });
}

function assertMemoryInput(input) {
  if (!SCOPES.has(input.scopeType)) throw new Error("Unsupported Memory scope");
  if (!MEMORY_TYPES.has(input.memoryType)) throw new Error("Unsupported Memory type");
  if (!MEMORY_STATUSES.has(input.status)) throw new Error("Unsupported Memory status");
  if (!input.scopeId) throw new Error("Memory scopeId is required");
  if (!input.content || typeof input.content !== "object" || Array.isArray(input.content)) throw new Error("Memory content must be an object");
  const sensitive = scanForSensitiveData(input.content);
  if (!sensitive.safe) {
    const error = new Error("Memory content contains secret-like data");
    error.code = "MEMORY_SECRET_LIKE_CONTENT";
    error.details = { findings: sensitive.findings };
    throw error;
  }
  if (input.scopeType === "agent-private" && !input.ownerAgentId) throw new Error("Agent-private Memory requires ownerAgentId");
  if (input.scopeType === "project" && !input.projectId) throw new Error("Project Memory requires projectId");
  if (input.scopeType === "program" && !input.programId) throw new Error("Program Memory requires programId");
}

async function appendEvent(client, { memoryId, runId = null, agentId = null, roleId = null, eventType, payload, idempotencyKey = null }) {
  await client.query(
    `INSERT INTO agent_memory_events (id, memory_id, run_id, agent_id, role_id, event_type, payload, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
    [makeId("MEME"), memoryId, runId, agentId, roleId, eventType, JSON.stringify(payload || {}), idempotencyKey]
  );
}

async function latestTerminalEvent(client, memoryId) {
  const result = await client.query(
    `SELECT * FROM agent_memory_events
     WHERE memory_id = $1 AND event_type = ANY($2::text[])
     ORDER BY sequence DESC LIMIT 1`,
    [memoryId, [...TERMINAL_MEMORY_EVENTS]]
  );
  return result.rows[0] || null;
}

export async function expireDueAgentMemory(now = new Date()) {
  let expiredCount = 0;
  await withTransaction(async (client) => {
    const due = await client.query(
      `SELECT memory.* FROM agent_memory_items memory
       WHERE memory.expires_at IS NOT NULL AND memory.expires_at <= $1
         AND memory.status IN ('candidate', 'verified', 'active')
         AND NOT EXISTS (
           SELECT 1 FROM agent_memory_events event
           WHERE event.memory_id = memory.id
             AND event.event_type = ANY($2::text[])
         )
       ORDER BY memory.expires_at, memory.id
       FOR UPDATE`,
      [now, [...TERMINAL_MEMORY_EVENTS]]
    );
    for (const memory of due.rows) {
      await appendEvent(client, {
        memoryId: memory.id,
        runId: memory.created_in_run_id,
        agentId: "harness",
        eventType: "expired",
        idempotencyKey: `auto-expire:${memory.id}:${new Date(memory.expires_at).toISOString()}`,
        payload: { reason: "Configured Memory expiration time elapsed", expiresAt: iso(memory.expires_at), automatic: true }
      });
      expiredCount += 1;
    }
  });
  return { expiredCount };
}

export async function createAgentMemoryItem(input) {
  const normalized = {
    scopeType: input.scopeType,
    scopeId: input.scopeId,
    memoryType: input.memoryType,
    status: input.status || "candidate",
    content: input.content,
    sourceRefs: input.sourceRefs || [],
    confidence: Number(input.confidence ?? 0),
    importance: Number(input.importance ?? 0),
    trustLevel: input.trustLevel || "agent-derived",
    informationCutoff: input.informationCutoff || null,
    createdByAgentId: input.createdByAgentId || null,
    createdInRunId: input.createdInRunId || null,
    createdInStepId: input.createdInStepId || null,
    projectId: input.projectId || null,
    programId: input.programId || null,
    ownerAgentId: input.ownerAgentId || null,
    validFrom: input.validFrom || null,
    validTo: input.validTo || null,
    supersedesMemoryId: input.supersedesMemoryId || null,
    expiresAt: input.expiresAt || null
  };
  assertMemoryInput(normalized);
  if (normalized.confidence < 0 || normalized.confidence > 1 || normalized.importance < 0 || normalized.importance > 1) throw new Error("Memory confidence and importance must be between 0 and 1");
  let memoryId;
  await withTransaction(async (client) => {
    if (normalized.createdInStepId) {
      const step = await client.query("SELECT run_id FROM agent_steps WHERE id = $1", [normalized.createdInStepId]);
      if (!step.rowCount || step.rows[0].run_id !== normalized.createdInRunId) throw new Error("Memory Step does not belong to its creating Run");
    }
    memoryId = makeId("MEM");
    await client.query(
      `INSERT INTO agent_memory_items (
        id, scope_type, scope_id, memory_type, status, content, source_refs,
        confidence, importance, trust_level, information_cutoff,
        created_by_agent_id, created_in_run_id, created_in_step_id, project_id, program_id,
        owner_agent_id, valid_from, valid_to, supersedes_memory_id, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11,
        $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
      [memoryId, normalized.scopeType, normalized.scopeId, normalized.memoryType, normalized.status,
        JSON.stringify(normalized.content), JSON.stringify(normalized.sourceRefs), normalized.confidence,
        normalized.importance, normalized.trustLevel, normalized.informationCutoff, normalized.createdByAgentId,
        normalized.createdInRunId, normalized.createdInStepId, normalized.projectId, normalized.programId, normalized.ownerAgentId,
        normalized.validFrom, normalized.validTo, normalized.supersedesMemoryId, normalized.expiresAt]
    );
    await appendEvent(client, {
      memoryId,
      runId: normalized.createdInRunId,
      agentId: normalized.createdByAgentId,
      eventType: "created",
      payload: { scopeType: normalized.scopeType, memoryType: normalized.memoryType, status: normalized.status, sourceRefs: normalized.sourceRefs }
    });
  });
  return getAgentMemoryItem(memoryId);
}

export async function ensureWorkerScopedMemory({
  runId,
  stepId,
  projectId,
  programId,
  agentId,
  roleId,
  informationCutoff,
  currentGoal,
  completedStepIds = [],
  activeTaskIds = [],
  findingArtifactIds = [],
  pendingApprovalIds = [],
  latestCheckpointId = null,
  nextGoal = null
}) {
  if (!runId || !stepId || !projectId || !programId || !agentId || !roleId || !currentGoal) throw new Error("Worker scoped Memory input is incomplete");
  const existing = await query(
    `SELECT memory.*, lifecycle.event_type AS lifecycle_event_type,
      lifecycle.payload AS lifecycle_payload, lifecycle.created_at AS lifecycle_created_at
     FROM agent_memory_items memory
     LEFT JOIN LATERAL (
       SELECT event_type, payload, created_at FROM agent_memory_events event
       WHERE event.memory_id = memory.id AND event.event_type = ANY($4::text[])
       ORDER BY sequence DESC LIMIT 1
     ) lifecycle ON TRUE
     WHERE memory.created_in_run_id = $1
       AND ((memory.scope_type = 'agent-private' AND memory.scope_id = $3 AND memory.created_in_step_id = $2)
         OR (memory.scope_type = 'run-shared' AND memory.scope_id = $1))
     ORDER BY memory.sequence DESC`,
    [runId, stepId, agentId, [...TERMINAL_MEMORY_EVENTS]]
  );
  const active = existing.rows.map(mapMemory).filter((memory) => !TERMINAL_MEMORY_EVENTS.has(memory.effectiveStatus));
  let privateMemory = active.find((memory) => memory.scopeType === "agent-private") || null;
  let sharedMemory = active.find((memory) => memory.scopeType === "run-shared") || null;
  if (!privateMemory) {
    try {
      privateMemory = await createAgentMemoryItem({
        scopeType: "agent-private",
        scopeId: agentId,
        memoryType: "working",
        status: "verified",
        content: { memoryKind: "harness-agent-private-working", currentGoal, queriesTried: [], visitedSourceIds: [], openLeads: [], localAssumptions: [], hiddenReasoningStored: false },
        sourceRefs: [stepId],
        confidence: 1,
        importance: 0.5,
        trustLevel: "agent-derived",
        informationCutoff,
        createdByAgentId: agentId,
        createdInRunId: runId,
        createdInStepId: stepId,
        projectId,
        programId,
        ownerAgentId: agentId
      });
    } catch (error) {
      if (error.code !== "23505" || error.constraint !== "agent_memory_items_one_harness_private_working_idx") throw error;
      const concurrent = await query(
        `SELECT memory.*, lifecycle.event_type AS lifecycle_event_type,
          lifecycle.payload AS lifecycle_payload, lifecycle.created_at AS lifecycle_created_at
         FROM agent_memory_items memory
         LEFT JOIN LATERAL (
           SELECT event_type, payload, created_at FROM agent_memory_events event
           WHERE event.memory_id = memory.id AND event.event_type = ANY($4::text[])
           ORDER BY sequence DESC LIMIT 1
         ) lifecycle ON TRUE
         WHERE memory.created_in_run_id = $1 AND memory.created_in_step_id = $2
           AND memory.scope_type = 'agent-private' AND memory.scope_id = $3
         ORDER BY memory.sequence DESC LIMIT 1`,
        [runId, stepId, agentId, [...TERMINAL_MEMORY_EVENTS]]
      );
      privateMemory = concurrent.rowCount ? mapMemory(concurrent.rows[0]) : null;
      if (!privateMemory || TERMINAL_MEMORY_EVENTS.has(privateMemory.effectiveStatus)) throw error;
    }
  }
  if (!sharedMemory) {
    try {
      sharedMemory = await createAgentMemoryItem({
        scopeType: "run-shared",
        scopeId: runId,
        memoryType: "working",
        status: "verified",
        content: { memoryKind: "harness-run-shared-working", currentGoal, stepId, roleId, completedStepIds, activeTaskIds, findingArtifactIds, pendingApprovalIds, latestCheckpointId, nextGoal, hiddenReasoningStored: false, authoritativeRecordCopied: false },
        sourceRefs: [runId, stepId, ...completedStepIds, ...findingArtifactIds, ...pendingApprovalIds, latestCheckpointId].filter(Boolean),
        confidence: 1,
        importance: 0.8,
        trustLevel: "verified",
        informationCutoff,
        createdByAgentId: "harness",
        createdInRunId: runId,
        createdInStepId: stepId,
        projectId,
        programId
      });
    } catch (error) {
      if (error.code !== "23505" || error.constraint !== "agent_memory_items_one_harness_run_shared_working_idx") throw error;
      const concurrent = await query(
        `SELECT memory.*, lifecycle.event_type AS lifecycle_event_type,
          lifecycle.payload AS lifecycle_payload, lifecycle.created_at AS lifecycle_created_at
         FROM agent_memory_items memory
         LEFT JOIN LATERAL (
           SELECT event_type, payload, created_at FROM agent_memory_events event
           WHERE event.memory_id = memory.id AND event.event_type = ANY($2::text[])
           ORDER BY sequence DESC LIMIT 1
         ) lifecycle ON TRUE
         WHERE memory.created_in_run_id = $1 AND memory.scope_type = 'run-shared'
           AND memory.scope_id = $1
         ORDER BY memory.sequence DESC LIMIT 1`,
        [runId, [...TERMINAL_MEMORY_EVENTS]]
      );
      sharedMemory = concurrent.rowCount ? mapMemory(concurrent.rows[0]) : null;
      if (!sharedMemory || TERMINAL_MEMORY_EVENTS.has(sharedMemory.effectiveStatus)) throw error;
    }
  }
  return { privateMemory, sharedMemory };
}

export async function getAgentMemoryItem(memoryId) {
  await expireDueAgentMemory();
  const result = await query(
    `SELECT memory.*, lifecycle.event_type AS lifecycle_event_type,
      lifecycle.payload AS lifecycle_payload, lifecycle.created_at AS lifecycle_created_at
     FROM agent_memory_items memory
     LEFT JOIN LATERAL (
       SELECT event_type, payload, created_at FROM agent_memory_events event
       WHERE event.memory_id = memory.id AND event.event_type = ANY($2::text[])
       ORDER BY sequence DESC LIMIT 1
     ) lifecycle ON TRUE
     WHERE memory.id = $1`,
    [memoryId, [...TERMINAL_MEMORY_EVENTS]]
  );
  if (!result.rowCount) throw new Error("Memory item not found");
  return mapMemory(result.rows[0]);
}

export async function grantAgentMemoryAccess({ memoryId, runId, projectId, programId, granteeAgentId, granteeRoleId, accessLevel = "read", reason, expiresAt = null }) {
  if (!memoryId || !runId || !projectId || !programId || !granteeAgentId || !granteeRoleId || !reason) throw new Error("Memory access grant is incomplete");
  if (!["read", "append"].includes(accessLevel)) throw new Error("Unsupported Memory access level");
  let grantId;
  await withTransaction(async (client) => {
    const memoryResult = await client.query("SELECT * FROM agent_memory_items WHERE id = $1 FOR SHARE", [memoryId]);
    if (!memoryResult.rowCount) throw new Error("Memory item not found");
    const memory = memoryResult.rows[0];
    const terminal = await latestTerminalEvent(client, memoryId);
    if (terminal || TERMINAL_MEMORY_EVENTS.has(memory.status) || (memory.expires_at && new Date(memory.expires_at) <= new Date())) {
      const error = new Error("Terminal or expired Memory cannot receive a new access grant");
      error.code = "MEMORY_LIFECYCLE_TERMINAL";
      throw error;
    }
    if (memory.project_id && memory.project_id !== projectId) throw new Error("Memory Project scope does not match grant Project");
    if (memory.program_id && memory.program_id !== programId) throw new Error("Memory Program scope does not match grant Program");
    grantId = makeId("MEG");
    await client.query(
      `INSERT INTO agent_memory_access_grants (
        id, memory_id, run_id, project_id, program_id, grantee_agent_id,
        grantee_role_id, access_level, reason, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (memory_id, run_id, grantee_agent_id, grantee_role_id) DO NOTHING`,
      [grantId, memoryId, runId, projectId, programId, granteeAgentId, granteeRoleId, accessLevel, reason, expiresAt]
    );
    const stored = await client.query("SELECT id FROM agent_memory_access_grants WHERE memory_id = $1 AND run_id = $2 AND grantee_agent_id = $3 AND grantee_role_id = $4", [memoryId, runId, granteeAgentId, granteeRoleId]);
    grantId = stored.rows[0].id;
    await appendEvent(client, { memoryId, runId, agentId: granteeAgentId, roleId: granteeRoleId, eventType: "access-granted", payload: { grantId, accessLevel, reason, expiresAt } });
  });
  const result = await query("SELECT * FROM agent_memory_access_grants WHERE id = $1", [grantId]);
  return {
    id: result.rows[0].id,
    memoryId: result.rows[0].memory_id,
    runId: result.rows[0].run_id,
    projectId: result.rows[0].project_id,
    programId: result.rows[0].program_id,
    granteeAgentId: result.rows[0].grantee_agent_id,
    granteeRoleId: result.rows[0].grantee_role_id,
    accessLevel: result.rows[0].access_level,
    expiresAt: iso(result.rows[0].expires_at)
  };
}

export async function listAuthorizedAgentMemory({ runId, projectId, programId, agentId, roleId, informationCutoff, limit = 20 }) {
  if (!runId || !projectId || !programId || !agentId || !roleId || !informationCutoff) throw new Error("Scoped Memory query context is incomplete");
  const memories = await listAuthorizedAgentMemoryCandidates({ runId, projectId, programId, agentId, roleId, informationCutoff, limit });
  if (memories.length) {
    await withTransaction(async (client) => {
      for (const memory of memories) await appendEvent(client, { memoryId: memory.id, runId, agentId, roleId, eventType: "accessed", payload: { informationCutoff, scopeType: memory.scopeType } });
    });
  }
  return memories;
}

export async function listAuthorizedAgentMemoryCandidates({ runId, projectId, programId, agentId, roleId, informationCutoff, limit = 100 }) {
  if (!runId || !projectId || !programId || !agentId || !roleId || !informationCutoff) throw new Error("Scoped Memory query context is incomplete");
  await expireDueAgentMemory();
  const result = await query(
    `SELECT DISTINCT memory.*, lifecycle.event_type AS lifecycle_event_type,
      lifecycle.payload AS lifecycle_payload, lifecycle.created_at AS lifecycle_created_at
     FROM agent_memory_items memory
     LEFT JOIN agent_memory_access_grants access_grant
       ON access_grant.memory_id = memory.id
      AND access_grant.run_id = $1
      AND access_grant.project_id = $2
      AND access_grant.program_id = $3
      AND access_grant.grantee_agent_id = $4
      AND access_grant.grantee_role_id = $5
      AND (access_grant.expires_at IS NULL OR access_grant.expires_at > NOW())
     LEFT JOIN LATERAL (
       SELECT event_type, payload, created_at FROM agent_memory_events event
       WHERE event.memory_id = memory.id AND event.event_type = ANY($8::text[])
       ORDER BY sequence DESC LIMIT 1
     ) lifecycle ON TRUE
     WHERE memory.status IN ('verified', 'active')
       AND lifecycle.event_type IS NULL
       AND (memory.expires_at IS NULL OR memory.expires_at > NOW())
       AND (memory.information_cutoff IS NULL OR memory.information_cutoff <= $6)
       AND (
         (memory.scope_type = 'agent-private' AND memory.scope_id = $4 AND memory.owner_agent_id = $4 AND memory.created_in_run_id = $1)
         OR (memory.scope_type = 'run-shared' AND memory.scope_id = $1)
         OR (memory.scope_type = 'project' AND memory.scope_id = $2 AND access_grant.id IS NOT NULL)
         OR (memory.scope_type = 'program' AND memory.scope_id = $3 AND access_grant.id IS NOT NULL)
         OR (memory.scope_type = 'user-preference' AND access_grant.id IS NOT NULL)
         OR (memory.scope_type = 'system-procedural' AND memory.scope_id = 'auto-r-v2'
           AND memory.content->'allowedRoles' ? $5)
       )
     ORDER BY memory.importance DESC, memory.created_at DESC, memory.id
     LIMIT $7`,
    [runId, projectId, programId, agentId, roleId, informationCutoff, Math.min(100, Math.max(1, Number(limit))), [...TERMINAL_MEMORY_EVENTS]]
  );
  return result.rows.map(mapMemory);
}

export async function recordAgentMemoryAccess({ memoryIds, runId, agentId, roleId, informationCutoff }) {
  const uniqueIds = [...new Set(memoryIds || [])];
  if (!uniqueIds.length) return;
  await withTransaction(async (client) => {
    for (const memoryId of uniqueIds) {
      await appendEvent(client, {
        memoryId,
        runId,
        agentId,
        roleId,
        eventType: "accessed",
        payload: { informationCutoff, selectedByMemoryManifest: true }
      });
    }
  });
}

export async function createAgentMemoryRelation({
  sourceMemoryId,
  targetMemoryId,
  relationshipType,
  rationale,
  sourceRefs = [],
  runId,
  projectId,
  programId,
  createdBy = "researcher",
  researcherConfirmed,
  idempotencyKey
}) {
  if (researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Memory relationships");
  if (!MEMORY_RELATIONSHIP_TYPES.has(relationshipType)) throw new Error("Unsupported Memory relationship type");
  if (!sourceMemoryId || !targetMemoryId || sourceMemoryId === targetMemoryId) throw new Error("Memory relationship endpoints are invalid");
  if (!rationale || !runId || !projectId || !programId || !idempotencyKey) throw new Error("Memory relationship input is incomplete");
  let relationId;
  await withTransaction(async (client) => {
    const existing = await client.query(
      "SELECT * FROM agent_memory_relations WHERE run_id = $1 AND idempotency_key = $2",
      [runId, idempotencyKey]
    );
    if (existing.rowCount) {
      const row = existing.rows[0];
      if (row.source_memory_id !== sourceMemoryId || row.target_memory_id !== targetMemoryId || row.relationship_type !== relationshipType) {
        throw new Error("Memory relationship idempotency key was used with different endpoints");
      }
      relationId = row.id;
      return;
    }
    const memories = await client.query(
      "SELECT * FROM agent_memory_items WHERE id = ANY($1::text[]) FOR SHARE",
      [[sourceMemoryId, targetMemoryId]]
    );
    if (memories.rowCount !== 2) throw new Error("Memory relationship endpoint not found");
    const byId = new Map(memories.rows.map((row) => [row.id, row]));
    const source = byId.get(sourceMemoryId);
    const target = byId.get(targetMemoryId);
    for (const memory of [source, target]) {
      if (memory.project_id && memory.project_id !== projectId) throw new Error("Memory relationship cannot cross Project boundaries");
      if (memory.program_id && memory.program_id !== programId) throw new Error("Memory relationship cannot cross Program boundaries");
      if (memory.scope_type === "run-shared" && memory.scope_id !== runId) throw new Error("Run-shared Memory relationship must remain in the current Run");
    }
    if ([source, target].some((memory) => memory.scope_type === "agent-private")
        && !(source.scope_type === "agent-private" && target.scope_type === "agent-private" && source.scope_id === target.scope_id)) {
      throw new Error("Agent-private Memory relationships cannot cross owner boundaries");
    }
    const terminalEvents = await client.query(
      `SELECT DISTINCT ON (memory_id) memory_id, event_type
       FROM agent_memory_events
       WHERE memory_id = ANY($1::text[]) AND event_type = ANY($2::text[])
       ORDER BY memory_id, sequence DESC`,
      [[sourceMemoryId, targetMemoryId], [...TERMINAL_MEMORY_EVENTS]]
    );
    const terminalById = new Map(terminalEvents.rows.map((row) => [row.memory_id, row.event_type]));
    if (relationshipType === "supersedes" && source.supersedes_memory_id !== targetMemoryId) {
      throw new Error("Supersedes relationships must come from a versioned Memory promotion lineage");
    }
    const disallowedTerminal = [sourceMemoryId, targetMemoryId].find((memoryId) => {
      const terminal = terminalById.get(memoryId);
      const memory = byId.get(memoryId);
      const effectiveTerminal = terminal
        || (TERMINAL_MEMORY_EVENTS.has(memory.status) ? memory.status : null)
        || (memory.expires_at && new Date(memory.expires_at) <= new Date() ? "expired" : null);
      return effectiveTerminal && !(relationshipType === "supersedes" && effectiveTerminal === "superseded");
    });
    if (disallowedTerminal) throw new Error("Terminal Memory cannot receive this relationship");
    relationId = makeId("MER");
    await client.query(
      `INSERT INTO agent_memory_relations (
        id, source_memory_id, target_memory_id, relationship_type, rationale,
        source_refs, run_id, project_id, program_id, created_by,
        researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, TRUE, $11)
      ON CONFLICT (source_memory_id, target_memory_id, relationship_type) DO NOTHING`,
      [relationId, sourceMemoryId, targetMemoryId, relationshipType, rationale,
        JSON.stringify(sourceRefs), runId, projectId, programId, createdBy, idempotencyKey]
    );
    const stored = await client.query(
      "SELECT id FROM agent_memory_relations WHERE source_memory_id = $1 AND target_memory_id = $2 AND relationship_type = $3",
      [sourceMemoryId, targetMemoryId, relationshipType]
    );
    relationId = stored.rows[0].id;
  });
  const result = await query("SELECT * FROM agent_memory_relations WHERE id = $1", [relationId]);
  return mapMemoryRelation(result.rows[0]);
}

export async function listRunAgentMemoryRelations(runId) {
  const result = await query("SELECT * FROM agent_memory_relations WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapMemoryRelation);
}

async function listAuthorizedRelationshipMemoryByIds({ memoryIds, runId, projectId, programId, agentId, roleId, informationCutoff }) {
  if (!memoryIds.length) return [];
  const result = await query(
    `SELECT DISTINCT memory.*, lifecycle.event_type AS lifecycle_event_type,
      lifecycle.payload AS lifecycle_payload, lifecycle.created_at AS lifecycle_created_at
     FROM agent_memory_items memory
     LEFT JOIN agent_memory_access_grants access_grant
       ON access_grant.memory_id = memory.id
      AND access_grant.run_id = $1
      AND access_grant.project_id = $2
      AND access_grant.program_id = $3
      AND access_grant.grantee_agent_id = $4
      AND access_grant.grantee_role_id = $5
      AND (access_grant.expires_at IS NULL OR access_grant.expires_at > NOW())
     LEFT JOIN LATERAL (
       SELECT event_type, payload, created_at FROM agent_memory_events event
       WHERE event.memory_id = memory.id AND event.event_type = ANY($8::text[])
       ORDER BY sequence DESC LIMIT 1
     ) lifecycle ON TRUE
     WHERE memory.id = ANY($7::text[])
       AND (
         (memory.status IN ('verified', 'active') AND lifecycle.event_type IS NULL AND (memory.expires_at IS NULL OR memory.expires_at > NOW()))
         OR lifecycle.event_type = 'superseded'
         OR memory.status = 'superseded'
       )
       AND (memory.information_cutoff IS NULL OR memory.information_cutoff <= $6)
       AND (
         (memory.scope_type = 'agent-private' AND memory.scope_id = $4 AND memory.owner_agent_id = $4 AND memory.created_in_run_id = $1)
         OR (memory.scope_type = 'run-shared' AND memory.scope_id = $1)
         OR (memory.scope_type = 'project' AND memory.scope_id = $2 AND access_grant.id IS NOT NULL)
         OR (memory.scope_type = 'program' AND memory.scope_id = $3 AND access_grant.id IS NOT NULL)
         OR (memory.scope_type = 'user-preference' AND access_grant.id IS NOT NULL)
       )
     ORDER BY memory.importance DESC, memory.created_at DESC, memory.id`,
    [runId, projectId, programId, agentId, roleId, informationCutoff, memoryIds, [...TERMINAL_MEMORY_EVENTS]]
  );
  return result.rows.map(mapMemory);
}

export async function listAuthorizedAgentMemoryContextCandidates(context) {
  const authorizedCandidates = await listAuthorizedAgentMemoryCandidates({ ...context, limit: 100 });
  const systemProceduralMemory = authorizedCandidates.filter((memory) => memory.scopeType === "system-procedural");
  const baseCandidates = authorizedCandidates.filter((memory) => memory.scopeType !== "system-procedural");
  const byId = new Map(baseCandidates.map((memory) => [memory.id, { ...memory, relationOnly: false }]));
  let frontier = baseCandidates.map((memory) => memory.id);
  const relationsById = new Map();
  for (let depth = 0; depth < 3 && frontier.length; depth += 1) {
    const relationResult = await query(
      `SELECT * FROM agent_memory_relations
       WHERE source_memory_id = ANY($1::text[]) OR target_memory_id = ANY($1::text[])
       ORDER BY sequence LIMIT 200`,
      [frontier]
    );
    const rows = relationResult.rows;
    const requiredRows = rows.filter((row) => ["supersedes", "contradicts", "derived-from"].includes(row.relationship_type));
    const relatedIds = [...new Set(requiredRows.flatMap((row) => [row.source_memory_id, row.target_memory_id]))]
      .filter((memoryId) => !byId.has(memoryId));
    const relatedMemories = await listAuthorizedRelationshipMemoryByIds({ ...context, memoryIds: relatedIds });
    frontier = [];
    for (const memory of relatedMemories) {
      byId.set(memory.id, { ...memory, relationOnly: true });
      frontier.push(memory.id);
    }
    for (const row of rows) {
      if (byId.has(row.source_memory_id) && byId.has(row.target_memory_id)) {
        relationsById.set(row.id, mapMemoryRelation(row));
      }
    }
  }
  return {
    candidates: [...byId.values()],
    relationships: [...relationsById.values()].sort((left, right) => left.sequence - right.sequence),
    systemProceduralMemory
  };
}

export async function verifyAgentMemoryCandidate({ memoryId, reason, idempotencyKey }) {
  const candidate = await getAgentMemoryItem(memoryId);
  const verification = verifyMemoryCandidate(candidate);
  const existing = await query(
    "SELECT * FROM agent_memory_verifications WHERE memory_id = $1 AND candidate_hash = $2",
    [memoryId, verification.candidateHash]
  );
  if (existing.rowCount) return mapMemoryVerification(existing.rows[0]);
  const result = await query(
    `INSERT INTO agent_memory_verifications (
      id, memory_id, run_id, project_id, program_id, verifier_role,
      verifier_version, classification, findings, candidate_hash, source_refs_hash,
      authority_preserved, permission_expansion, status, verification_hash,
      reason, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, 'verifier-auditor', $6, $7, $8::jsonb,
      $9, $10, $11, $12, $13, $14, $15, $16) RETURNING *`,
    [makeId("MVF"), memoryId, candidate.createdInRunId, candidate.projectId,
      candidate.programId, verification.verifierVersion, verification.classification,
      JSON.stringify(verification.findings), verification.candidateHash,
      verification.sourceRefsHash, verification.authorityPreserved,
      verification.permissionExpansion, verification.status,
      verification.verificationHash, reason, idempotencyKey]
  );
  return mapMemoryVerification(result.rows[0]);
}

export async function getAgentMemoryVerification(verificationId) {
  const result = await query("SELECT * FROM agent_memory_verifications WHERE id = $1", [verificationId]);
  if (!result.rowCount) throw new Error("Memory Verification not found");
  return mapMemoryVerification(result.rows[0]);
}

export async function listRunAgentMemoryVerifications(runId) {
  const result = await query("SELECT * FROM agent_memory_verifications WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapMemoryVerification);
}

export async function listRunAgentMemoryPromotionDecisions(runId) {
  const result = await query(
    `SELECT decision.* FROM agent_memory_promotion_decisions decision
     JOIN agent_memory_items candidate ON candidate.id = decision.candidate_memory_id
     WHERE candidate.created_in_run_id = $1 ORDER BY decision.sequence`,
    [runId]
  );
  return result.rows.map(mapMemoryPromotionDecision);
}

export async function promoteAgentMemoryCandidate({ memoryId, verificationId, expectedCandidateHash, expectedVerificationHash, targetScopeType, targetScopeId, projectId, programId, researcherConfirmed, verifiedBy, reason, idempotencyKey }) {
  if (researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Memory promotion");
  const replay = await query("SELECT * FROM agent_memory_promotion_decisions WHERE idempotency_key = $1", [idempotencyKey]);
  if (replay.rowCount) {
    if (replay.rows[0].candidate_memory_id !== memoryId || replay.rows[0].verification_id !== verificationId) throw new Error("Memory Promotion idempotency conflict");
    return getAgentMemoryItem(replay.rows[0].promoted_memory_id);
  }
  let promotedId;
  await withTransaction(async (client) => {
    const candidateResult = await client.query(
      `SELECT memory.*, lifecycle.event_type AS lifecycle_event_type,
        lifecycle.payload AS lifecycle_payload, lifecycle.created_at AS lifecycle_created_at
       FROM agent_memory_items memory
       LEFT JOIN LATERAL (
         SELECT event_type, payload, created_at FROM agent_memory_events event
         WHERE event.memory_id = memory.id AND event.event_type = ANY($2::text[])
         ORDER BY sequence DESC LIMIT 1
       ) lifecycle ON TRUE
       WHERE memory.id = $1 FOR UPDATE OF memory`,
      [memoryId, [...TERMINAL_MEMORY_EVENTS]]
    );
    if (!candidateResult.rowCount) throw new Error("Memory Candidate not found");
    const candidate = mapMemory(candidateResult.rows[0]);
    if (candidate.status !== "candidate" || candidate.effectiveStatus !== "candidate") throw new Error("Only an active candidate Memory can be promoted");
    const verificationResult = await client.query("SELECT * FROM agent_memory_verifications WHERE id = $1 AND memory_id = $2 FOR SHARE", [verificationId, memoryId]);
    if (!verificationResult.rowCount) throw new Error("Memory Promotion requires its exact independent Verification");
    const verification = mapMemoryVerification(verificationResult.rows[0]);
    const candidateHash = memoryCandidateHash(candidate);
    if (verification.status !== "passed" || verification.classification !== "verified"
      || verification.permissionExpansion || !verification.authorityPreserved
      || verification.candidateHash !== candidateHash
      || expectedCandidateHash !== candidateHash
      || verification.verificationHash !== expectedVerificationHash) throw new Error("Memory Promotion Verification binding is stale or failed");
    if (!["project", "program"].includes(targetScopeType)) throw new Error("Memory Promotion target scope is unsupported");
    if (targetScopeType === "project" && (targetScopeId !== projectId || candidate.projectId !== projectId)) throw new Error("Memory Promotion cannot cross Project scope");
    if (targetScopeType === "program" && (targetScopeId !== programId || candidate.programId !== programId
      || candidate.content?.deidentified !== true || candidate.content?.shareable !== true)) throw new Error("Program Memory Promotion requires de-identified shareable content in the same Program");
    promotedId = makeId("MEM");
    await client.query(
      `INSERT INTO agent_memory_items (
        id, scope_type, scope_id, memory_type, status, content, source_refs,
        confidence, importance, trust_level, information_cutoff,
        created_by_agent_id, created_in_run_id, created_in_step_id, project_id,
        program_id, owner_agent_id, valid_from, valid_to, supersedes_memory_id,
        expires_at
      ) VALUES ($1, $2, $3, $4, 'active', $5::jsonb, $6::jsonb, $7, $8,
        'researcher-confirmed', $9, $10, $11, $12, $13, $14, $15, $16, $17,
        $18, NULL)`,
      [promotedId, targetScopeType, targetScopeId, candidate.memoryType,
        JSON.stringify(candidate.content), JSON.stringify(candidate.sourceRefs),
        candidate.confidence, candidate.importance, candidate.informationCutoff,
        verifiedBy || candidate.createdByAgentId, candidate.createdInRunId,
        candidate.createdInStepId, projectId || candidate.projectId,
        programId || candidate.programId, targetScopeType === "project" ? candidate.ownerAgentId : null,
        candidate.validFrom, candidate.validTo, candidate.id]
    );
    await appendEvent(client, { memoryId: candidate.id, runId: candidate.createdInRunId, agentId: verifiedBy, eventType: "verified", idempotencyKey: `promotion-verified:${promotedId}`, payload: { promotedMemoryId: promotedId, verificationId, reason } });
    await appendEvent(client, { memoryId: candidate.id, runId: candidate.createdInRunId, agentId: verifiedBy, eventType: "superseded", idempotencyKey: `promotion-superseded:${promotedId}`, payload: { promotedMemoryId: promotedId, verificationId, reason } });
    await appendEvent(client, { memoryId: promotedId, runId: candidate.createdInRunId, agentId: verifiedBy, eventType: "created", payload: { scopeType: targetScopeType, memoryType: candidate.memoryType, status: "active", sourceRefs: candidate.sourceRefs } });
    await appendEvent(client, { memoryId: promotedId, runId: candidate.createdInRunId, agentId: verifiedBy, eventType: "verified", payload: { sourceCandidateId: candidate.id, verificationId, reason } });
    await client.query(
      `INSERT INTO agent_memory_relations (
        id, source_memory_id, target_memory_id, relationship_type, rationale,
        source_refs, run_id, project_id, program_id, created_by,
        researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, 'supersedes', $4, $5::jsonb, $6, $7, $8, $9,
        TRUE, $10)`,
      [makeId("MER"), promotedId, candidate.id, reason, JSON.stringify(candidate.sourceRefs),
        candidate.createdInRunId, projectId || candidate.projectId,
        programId || candidate.programId, verifiedBy || "researcher",
        `promotion-relation:${promotedId}`]
    );
    const decisionBody = { candidateMemoryId: candidate.id, promotedMemoryId: promotedId, verificationId, candidateHash, expectedVerificationHash, targetScopeType, targetScopeId, reason, researcherConfirmed: true };
    await client.query(
      `INSERT INTO agent_memory_promotion_decisions (
        id, candidate_memory_id, promoted_memory_id, verification_id,
        candidate_hash, expected_verification_hash, target_scope_type,
        target_scope_id, reason, researcher_confirmed, idempotency_key,
        decision_hash
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, $10, $11)`,
      [makeId("MPD"), candidate.id, promotedId, verificationId, candidateHash,
        expectedVerificationHash, targetScopeType, targetScopeId, reason,
        idempotencyKey, hash(decisionBody)]
    );
  });
  return getAgentMemoryItem(promotedId);
}

function mapPreferenceCommand(row) {
  return { id: row.id, sequence: Number(row.sequence), userScopeId: row.user_scope_id, action: row.action, preferenceKey: row.preference_key, previousMemoryId: row.previous_memory_id, resultingMemoryId: row.resulting_memory_id, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, commandHash: row.command_hash, createdAt: iso(row.created_at) };
}

export async function listUserPreferences(userScopeId = "local-researcher") {
  const result = await query(
    `SELECT memory.*, lifecycle.event_type AS lifecycle_event_type,
      lifecycle.payload AS lifecycle_payload, lifecycle.created_at AS lifecycle_created_at
     FROM agent_memory_items memory
     LEFT JOIN LATERAL (
       SELECT event_type, payload, created_at FROM agent_memory_events event
       WHERE event.memory_id = memory.id AND event.event_type = ANY($2::text[])
       ORDER BY sequence DESC LIMIT 1
     ) lifecycle ON TRUE
     WHERE memory.scope_type = 'user-preference' AND memory.scope_id = $1
     ORDER BY memory.sequence`,
    [userScopeId, [...TERMINAL_MEMORY_EVENTS]]
  );
  const commands = await query("SELECT * FROM agent_user_preference_commands WHERE user_scope_id = $1 ORDER BY sequence", [userScopeId]);
  return { preferences: result.rows.map(mapMemory), commands: commands.rows.map(mapPreferenceCommand) };
}

export async function grantApplicableUserPreferencesToWorker({ userScopeId = "local-researcher", runId, projectId, programId, agentId, roleId, purpose }) {
  if (roleId !== "research-supervisor") return [];
  const ledger = await listUserPreferences(userScopeId);
  const active = ledger.preferences.filter((memory) => memory.effectiveStatus === "active" && (
    !(memory.content?.applicability || []).length
    || memory.content.applicability.includes("all")
    || memory.content.applicability.includes(roleId)
    || memory.content.applicability.includes(purpose)
  ));
  const grants = [];
  for (const memory of active) {
    const existing = await query(
      `SELECT id, memory_id, run_id, project_id, program_id, grantee_agent_id,
        grantee_role_id, access_level, expires_at
       FROM agent_memory_access_grants
       WHERE memory_id = $1 AND run_id = $2 AND grantee_agent_id = $3 AND grantee_role_id = $4`,
      [memory.id, runId, agentId, roleId]
    );
    if (existing.rowCount) {
      grants.push({ id: existing.rows[0].id, memoryId: memory.id, runId, projectId, programId, granteeAgentId: agentId, granteeRoleId: roleId, accessLevel: existing.rows[0].access_level, expiresAt: iso(existing.rows[0].expires_at) });
      continue;
    }
    grants.push(await grantAgentMemoryAccess({
      memoryId: memory.id,
      runId,
      projectId,
      programId,
      granteeAgentId: agentId,
      granteeRoleId: roleId,
      accessLevel: "read",
      reason: `Explicit local user preference applies to ${purpose}.`
    }));
  }
  return grants;
}

async function preferenceReplay(idempotencyKey, expectedAction) {
  const result = await query("SELECT * FROM agent_user_preference_commands WHERE idempotency_key = $1", [idempotencyKey]);
  if (!result.rowCount) return null;
  if (result.rows[0].action !== expectedAction) throw new Error("User Preference idempotency conflict");
  return mapPreferenceCommand(result.rows[0]);
}

export async function rememberUserPreference({ userScopeId = "local-researcher", key, value, applicability, reason, researcherConfirmed, idempotencyKey }) {
  if (researcherConfirmed !== true) throw new Error("Researcher confirmation is required to remember a preference");
  const replay = await preferenceReplay(idempotencyKey, "remember");
  if (replay) return { command: replay, memory: await getAgentMemoryItem(replay.resultingMemoryId), created: false };
  const content = { key, value, applicability };
  const dlp = scanForSensitiveData(content);
  if (!dlp.safe) throw new Error("User Preference contains secret-like data");
  let memoryId;
  let commandId;
  await withTransaction(async (client) => {
    const active = await client.query(
      `SELECT memory.id FROM agent_memory_items memory
       WHERE memory.scope_type = 'user-preference' AND memory.scope_id = $1
         AND memory.content->>'key' = $2
         AND NOT EXISTS (SELECT 1 FROM agent_memory_events event WHERE event.memory_id = memory.id AND event.event_type = ANY($3::text[]))`,
      [userScopeId, key, [...TERMINAL_MEMORY_EVENTS]]
    );
    if (active.rowCount) throw new Error("User Preference key already exists; revise the current version");
    memoryId = makeId("MEM");
    commandId = makeId("UPC");
    await client.query(
      `INSERT INTO agent_memory_items (
        id, scope_type, scope_id, memory_type, status, content, source_refs,
        confidence, importance, trust_level, information_cutoff,
        created_by_agent_id, created_in_run_id, created_in_step_id, project_id,
        program_id, owner_agent_id, valid_from, valid_to, supersedes_memory_id,
        expires_at
      ) VALUES ($1, 'user-preference', $2, 'preference', 'active', $3::jsonb,
        $4::jsonb, 1, 0.8, 'researcher-confirmed', NULL, 'researcher', NULL,
        NULL, NULL, NULL, NULL, NOW(), NULL, NULL, NULL)`,
      [memoryId, userScopeId, JSON.stringify(content), JSON.stringify([`user-preference-command:${commandId}`])]
    );
    await appendEvent(client, { memoryId, agentId: "researcher", eventType: "created", payload: { scopeType: "user-preference", memoryType: "preference", status: "active", explicitUserRequest: true } });
    const body = { userScopeId, action: "remember", key, memoryId, reason, researcherConfirmed: true };
    await client.query(
      `INSERT INTO agent_user_preference_commands (
        id, user_scope_id, action, preference_key, previous_memory_id,
        resulting_memory_id, reason, researcher_confirmed, idempotency_key,
        command_hash
      ) VALUES ($1, $2, 'remember', $3, NULL, $4, $5, TRUE, $6, $7)`,
      [commandId, userScopeId, key, memoryId, reason, idempotencyKey, hash(body)]
    );
  });
  const ledger = await listUserPreferences(userScopeId);
  return { command: ledger.commands.find((item) => item.id === commandId), memory: ledger.preferences.find((item) => item.id === memoryId), created: true };
}

export async function reviseUserPreference({ memoryId, userScopeId = "local-researcher", key, value, applicability, reason, researcherConfirmed, idempotencyKey }) {
  if (researcherConfirmed !== true) throw new Error("Researcher confirmation is required to revise a preference");
  const replay = await preferenceReplay(idempotencyKey, "revise");
  if (replay) return { command: replay, memory: await getAgentMemoryItem(replay.resultingMemoryId), created: false };
  const content = { key, value, applicability };
  if (!scanForSensitiveData(content).safe) throw new Error("User Preference contains secret-like data");
  let successorId;
  let commandId;
  await withTransaction(async (client) => {
    const currentResult = await client.query("SELECT * FROM agent_memory_items WHERE id = $1 FOR UPDATE", [memoryId]);
    if (!currentResult.rowCount) throw new Error("User Preference not found");
    const current = currentResult.rows[0];
    if (current.scope_type !== "user-preference" || current.scope_id !== userScopeId) throw new Error("User Preference scope mismatch");
    const terminal = await latestTerminalEvent(client, memoryId);
    if (terminal) throw new Error("Terminal User Preference cannot be revised");
    successorId = makeId("MEM");
    commandId = makeId("UPC");
    await client.query(
      `INSERT INTO agent_memory_items (
        id, scope_type, scope_id, memory_type, status, content, source_refs,
        confidence, importance, trust_level, information_cutoff,
        created_by_agent_id, created_in_run_id, created_in_step_id, project_id,
        program_id, owner_agent_id, valid_from, valid_to, supersedes_memory_id,
        expires_at
      ) VALUES ($1, 'user-preference', $2, 'preference', 'active', $3::jsonb,
        $4::jsonb, 1, 0.8, 'researcher-confirmed', NULL, 'researcher', NULL,
        NULL, NULL, NULL, NULL, NOW(), NULL, $5, NULL)`,
      [successorId, userScopeId, JSON.stringify(content), JSON.stringify([`user-preference-command:${commandId}`]), memoryId]
    );
    await appendEvent(client, { memoryId, agentId: "researcher", eventType: "superseded", idempotencyKey: `preference-revise:${commandId}`, payload: { successorMemoryId: successorId, reason, explicitUserRequest: true } });
    await appendEvent(client, { memoryId: successorId, agentId: "researcher", eventType: "created", payload: { scopeType: "user-preference", memoryType: "preference", status: "active", previousMemoryId: memoryId, explicitUserRequest: true } });
    await client.query(
      `INSERT INTO agent_memory_relations (
        id, source_memory_id, target_memory_id, relationship_type, rationale,
        source_refs, run_id, project_id, program_id, created_by,
        researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, 'supersedes', $4, $5::jsonb, NULL, NULL, NULL,
        'researcher', TRUE, $6)`,
      [makeId("MER"), successorId, memoryId, reason, JSON.stringify([`user-preference-command:${commandId}`]), `preference-relation:${commandId}`]
    );
    const body = { userScopeId, action: "revise", key, memoryId, successorId, reason, researcherConfirmed: true };
    await client.query(
      `INSERT INTO agent_user_preference_commands (
        id, user_scope_id, action, preference_key, previous_memory_id,
        resulting_memory_id, reason, researcher_confirmed, idempotency_key,
        command_hash
      ) VALUES ($1, $2, 'revise', $3, $4, $5, $6, TRUE, $7, $8)`,
      [commandId, userScopeId, key, memoryId, successorId, reason, idempotencyKey, hash(body)]
    );
  });
  const ledger = await listUserPreferences(userScopeId);
  return { command: ledger.commands.find((item) => item.id === commandId), memory: ledger.preferences.find((item) => item.id === successorId), created: true };
}

export async function forgetUserPreference({ memoryId, userScopeId = "local-researcher", reason, researcherConfirmed, idempotencyKey }) {
  if (researcherConfirmed !== true) throw new Error("Researcher confirmation is required to forget a preference");
  const replay = await preferenceReplay(idempotencyKey, "forget");
  if (replay) return { command: replay, memory: await getAgentMemoryItem(replay.previousMemoryId), created: false };
  let commandId;
  await withTransaction(async (client) => {
    const currentResult = await client.query("SELECT * FROM agent_memory_items WHERE id = $1 FOR UPDATE", [memoryId]);
    if (!currentResult.rowCount || currentResult.rows[0].scope_type !== "user-preference" || currentResult.rows[0].scope_id !== userScopeId) throw new Error("User Preference not found");
    const terminal = await latestTerminalEvent(client, memoryId);
    if (terminal) throw new Error("User Preference is already terminal");
    commandId = makeId("UPC");
    await appendEvent(client, { memoryId, agentId: "researcher", eventType: "revoked", idempotencyKey: `preference-forget:${commandId}`, payload: { reason, explicitUserRequest: true } });
    const key = currentResult.rows[0].content?.key || "preference";
    const body = { userScopeId, action: "forget", key, memoryId, reason, researcherConfirmed: true };
    await client.query(
      `INSERT INTO agent_user_preference_commands (
        id, user_scope_id, action, preference_key, previous_memory_id,
        resulting_memory_id, reason, researcher_confirmed, idempotency_key,
        command_hash
      ) VALUES ($1, $2, 'forget', $3, $4, NULL, $5, TRUE, $6, $7)`,
      [commandId, userScopeId, key, memoryId, reason, idempotencyKey, hash(body)]
    );
  });
  const ledger = await listUserPreferences(userScopeId);
  return { command: ledger.commands.find((item) => item.id === commandId), memory: ledger.preferences.find((item) => item.id === memoryId), created: true };
}

export async function transitionAgentMemoryLifecycle({ memoryId, action, reason, researcherConfirmed, idempotencyKey, actorId = "researcher" }) {
  if (researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Memory lifecycle changes");
  const eventType = { expire: "expired", archive: "archived", revoke: "revoked" }[action];
  if (!eventType) throw new Error("Unsupported Memory lifecycle action");
  await withTransaction(async (client) => {
    const memoryResult = await client.query("SELECT * FROM agent_memory_items WHERE id = $1 FOR UPDATE", [memoryId]);
    if (!memoryResult.rowCount) throw new Error("Memory item not found");
    const existingKey = await client.query(
      "SELECT id, event_type FROM agent_memory_events WHERE memory_id = $1 AND idempotency_key = $2",
      [memoryId, idempotencyKey]
    );
    if (existingKey.rowCount) {
      if (existingKey.rows[0].event_type !== eventType) throw new Error("Memory lifecycle idempotency key was used for another action");
      return;
    }
    const terminal = await latestTerminalEvent(client, memoryId);
    if (terminal || TERMINAL_MEMORY_EVENTS.has(memoryResult.rows[0].status)) {
      const error = new Error(`Memory lifecycle is already terminal: ${terminal?.event_type || memoryResult.rows[0].status}`);
      error.code = "MEMORY_LIFECYCLE_TERMINAL";
      throw error;
    }
    await appendEvent(client, {
      memoryId,
      runId: memoryResult.rows[0].created_in_run_id,
      agentId: actorId,
      eventType,
      idempotencyKey,
      payload: { action, reason, researcherConfirmed: true, previousStatus: memoryResult.rows[0].status }
    });
  });
  return getAgentMemoryItem(memoryId);
}

export async function listAgentMemoryEvents(memoryId) {
  const result = await query("SELECT * FROM agent_memory_events WHERE memory_id = $1 ORDER BY sequence", [memoryId]);
  return result.rows.map((row) => ({ id: row.id, sequence: Number(row.sequence), memoryId: row.memory_id, runId: row.run_id, agentId: row.agent_id, roleId: row.role_id, eventType: row.event_type, payload: row.payload, createdAt: iso(row.created_at) }));
}

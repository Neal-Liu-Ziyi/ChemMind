import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  databaseStatus,
  initializeDatabase,
  query,
  withTransaction
} from "./database.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const seedPath = path.join(projectRoot, "data", "fixtures", "seed.json");
const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";

const iso = (value) => value instanceof Date ? value.toISOString() : new Date(value).toISOString();
const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;

function mapProject(row) {
  return {
    id: row.id,
    name: row.name,
    subtitle: row.subtitle,
    mode: row.mode,
    privacy: row.privacy,
    cycle: row.cycle,
    objective: row.objective,
    constraints: row.constraints,
    successCriteria: row.success_criteria,
    budgetNotes: row.budget_notes,
    safetyConstraints: row.safety_constraints,
    stopConditions: row.stop_conditions,
    status: row.status,
    archivedAt: row.archived_at ? iso(row.archived_at) : null,
    archivedBy: row.archived_by,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function mapEvidence(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    cycle: row.cycle,
    type: row.type,
    title: row.title,
    summary: row.summary,
    source: row.source_title,
    sourceType: row.source_type,
    sourceTitle: row.source_title,
    sourceLocator: row.source_locator,
    evidenceBasis: row.evidence_basis,
    provenance: row.provenance,
    confidence: Number(row.confidence),
    immutable: row.immutable,
    observedAt: iso(row.observed_at),
    recordedAt: iso(row.recorded_at),
    availableToSystemAt: iso(row.available_to_system_at),
    linkedHypotheses: row.linked_hypotheses,
    createdBy: row.created_by
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    cycle: row.cycle,
    timestamp: iso(row.occurred_at),
    occurredAt: iso(row.occurred_at),
    type: row.type,
    title: row.title,
    detail: row.detail,
    entityType: row.entity_type,
    entityId: row.entity_id,
    actorType: row.actor_type,
    payload: row.payload,
    modelVersion: row.model_version
  };
}

async function loadSeed() {
  return JSON.parse(await readFile(seedPath, "utf8"));
}

async function insertProject(client, project, timestamps = {}) {
  await client.query(
    `INSERT INTO projects (
      id, name, subtitle, mode, privacy, cycle, objective, constraints,
      success_criteria, budget_notes, safety_constraints, stop_conditions,
      created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8::jsonb,
      $9::jsonb, $10, $11::jsonb, $12::jsonb, $13, $14
    )`,
    [
      project.id,
      project.name,
      project.subtitle || "",
      project.mode,
      project.privacy,
      project.cycle || 0,
      project.objective,
      JSON.stringify(project.constraints || []),
      JSON.stringify(project.successCriteria || []),
      project.budgetNotes || "",
      JSON.stringify(project.safetyConstraints || []),
      JSON.stringify(project.stopConditions || []),
      timestamps.createdAt || new Date(),
      timestamps.updatedAt || new Date()
    ]
  );
}

function legacyEvidenceDetails(item) {
  const sourceType = item.sourceType
    || (item.type === "literature" ? "literature" : /experiment/i.test(item.source || "") ? "experiment" : "system");
  const evidenceBasis = item.evidenceBasis
    || (item.type === "observation" || sourceType === "experiment" ? "observed" : item.type === "unknown" ? "inferred" : "reported");
  return { sourceType, evidenceBasis };
}

async function insertEvidence(client, projectId, item) {
  const { sourceType, evidenceBasis } = legacyEvidenceDetails(item);
  await client.query(
    `INSERT INTO evidence_records (
      id, project_id, cycle, type, title, summary, source_type, source_title,
      source_locator, evidence_basis, provenance, confidence, observed_at,
      recorded_at, available_to_system_at, linked_hypotheses, created_by, immutable
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8,
      $9, $10, $11::jsonb, $12, $13, $14, $15, $16::jsonb, $17, TRUE
    ) ON CONFLICT (id) DO NOTHING`,
    [
      item.id,
      projectId,
      item.cycle || 0,
      item.type,
      item.title,
      item.summary,
      sourceType,
      item.sourceTitle || item.source,
      item.sourceLocator || "",
      evidenceBasis,
      JSON.stringify(item.provenance || {}),
      item.confidence,
      item.observedAt,
      item.recordedAt || item.availableToSystemAt,
      item.availableToSystemAt,
      JSON.stringify(item.linkedHypotheses || []),
      item.createdBy || (sourceType === "system" ? "system" : "researcher")
    ]
  );
}

async function insertAuditEvent(client, projectId, item) {
  await client.query(
    `INSERT INTO audit_events (
      id, project_id, cycle, occurred_at, type, title, detail, entity_type,
      entity_id, actor_type, payload, model_version
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)
    ON CONFLICT (id) DO NOTHING`,
    [
      item.id,
      projectId,
      item.cycle || 0,
      item.timestamp || item.occurredAt || new Date(),
      item.type,
      item.title,
      item.detail,
      item.entityType || null,
      item.entityId || null,
      item.actorType || "system",
      JSON.stringify(item.payload || {}),
      item.modelVersion || null
    ]
  );
}

async function insertSeed(client, seed) {
  await insertProject(client, {
    ...seed.project,
    successCriteria: ["Demonstrate an auditable evidence-to-decision loop"],
    budgetNotes: "Simulated public sandbox",
    safetyConstraints: ["Human confirmation for hazardous operations"],
    stopConditions: ["Stop before executable wet-lab instructions"]
  }, {
    createdAt: seed.events[0]?.timestamp,
    updatedAt: seed.events.at(-1)?.timestamp
  });
  await client.query(
    `INSERT INTO research_workspaces (
      project_id, meta, hypotheses, candidates, experiments, revision
    ) VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb, 0)`,
    [
      seed.project.id,
      JSON.stringify(seed.meta),
      JSON.stringify(seed.hypotheses),
      JSON.stringify(seed.candidates),
      JSON.stringify(seed.experiments)
    ]
  );
  for (const item of seed.evidence) await insertEvidence(client, seed.project.id, item);
  for (const item of seed.events) await insertAuditEvent(client, seed.project.id, item);
}

async function ensurePublicSandbox() {
  const existing = await query("SELECT 1 FROM projects WHERE id = $1", [PUBLIC_PROJECT_ID]);
  if (existing.rowCount) return;
  await withTransaction(async (client) => insertSeed(client, await loadSeed()));
}

export async function initializeResearchRepository() {
  await initializeDatabase();
  await ensurePublicSandbox();
}

export const ensureRuntimeState = initializeResearchRepository;

export async function listProjects() {
  const result = await query(`
    SELECT
      p.*,
      (SELECT COUNT(*)::integer FROM evidence_records e WHERE e.project_id = p.id) AS evidence_count,
      (SELECT COUNT(*)::integer FROM audit_events a WHERE a.project_id = p.id) AS audit_event_count,
      COALESCE(jsonb_array_length(w.hypotheses), 0) AS hypothesis_count,
      COALESCE(jsonb_array_length(w.experiments), 0) AS experiment_count
    FROM projects p
    LEFT JOIN research_workspaces w ON w.project_id = p.id
    ORDER BY (p.id = $1) DESC, (p.status = 'active') DESC, p.updated_at DESC
  `, [PUBLIC_PROJECT_ID]);
  return result.rows.map((row) => ({
    ...mapProject(row),
    evidenceCount: row.evidence_count,
    auditEventCount: row.audit_event_count,
    hypothesisCount: row.hypothesis_count,
    experimentCount: row.experiment_count
  }));
}

export async function loadState(projectId = PUBLIC_PROJECT_ID) {
  const projectResult = await query("SELECT * FROM projects WHERE id = $1", [projectId]);
  if (!projectResult.rowCount) throw new Error("Research project not found");

  const [workspaceResult, evidenceResult, eventsResult] = await Promise.all([
    query("SELECT * FROM research_workspaces WHERE project_id = $1", [projectId]),
    query(
      "SELECT * FROM evidence_records WHERE project_id = $1 ORDER BY available_to_system_at, recorded_at",
      [projectId]
    ),
    query(
      "SELECT * FROM audit_events WHERE project_id = $1 ORDER BY occurred_at, id",
      [projectId]
    )
  ]);
  const workspace = workspaceResult.rows[0] || {
    meta: {}, hypotheses: [], candidates: [], experiments: [], revision: 0
  };

  return {
    meta: { ...workspace.meta, storageRevision: Number(workspace.revision) },
    project: mapProject(projectResult.rows[0]),
    evidence: evidenceResult.rows.map(mapEvidence),
    hypotheses: workspace.hypotheses,
    candidates: workspace.candidates,
    experiments: workspace.experiments,
    events: eventsResult.rows.map(mapEvent)
  };
}

export async function saveState(state) {
  const expectedRevision = Number(state.meta?.storageRevision || 0);
  await withTransaction(async (client) => {
    await client.query(
      "UPDATE projects SET cycle = $2, updated_at = NOW() WHERE id = $1",
      [state.project.id, state.project.cycle]
    );
    const nextMeta = { ...state.meta };
    delete nextMeta.storageRevision;
    const workspace = await client.query(
      `UPDATE research_workspaces
       SET meta = $2::jsonb, hypotheses = $3::jsonb, candidates = $4::jsonb,
           experiments = $5::jsonb, revision = revision + 1, updated_at = NOW()
       WHERE project_id = $1 AND revision = $6`,
      [
        state.project.id,
        JSON.stringify(nextMeta),
        JSON.stringify(state.hypotheses),
        JSON.stringify(state.candidates),
        JSON.stringify(state.experiments),
        expectedRevision
      ]
    );
    if (!workspace.rowCount) {
      throw new Error("The research state changed in another request. Reload and try again.");
    }
    for (const item of state.evidence) await insertEvidence(client, state.project.id, item);
    for (const item of state.events) await insertAuditEvent(client, state.project.id, item);
  });
  return loadState(state.project.id);
}

export async function createProject(projectInput) {
  const id = makeId("PRJ");
  const createdAt = new Date();
  const project = {
    id,
    ...projectInput,
    subtitle: "Private evidence-driven research project",
    mode: "private-research",
    privacy: "Private | Local PostgreSQL",
    cycle: 0
  };
  const event = {
    id: makeId("EVT"),
    cycle: 0,
    timestamp: createdAt,
    type: "project-created",
    title: "Private research project created",
    detail: "The objective, constraints, success criteria, safety boundaries, and stop conditions were recorded.",
    entityType: "project",
    entityId: id,
    actorType: "researcher",
    payload: { privacy: project.privacy }
  };

  await withTransaction(async (client) => {
    await insertProject(client, project, { createdAt, updatedAt: createdAt });
    await client.query(
      `INSERT INTO research_workspaces (
        project_id, meta, hypotheses, candidates, experiments, revision
      ) VALUES ($1, $2::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 0)`,
      [id, JSON.stringify({
        schemaVersion: "0.2.0",
        fixture: false,
        warning: "Private project data is stored in the local PostgreSQL database. No AI agent or external service is connected."
      })]
    );
    await insertAuditEvent(client, id, event);
  });
  return loadState(id);
}

export async function appendEvidence(projectId, evidenceInput) {
  const projectResult = await query("SELECT cycle, status FROM projects WHERE id = $1", [projectId]);
  if (!projectResult.rowCount) throw new Error("Research project not found");
  if (projectResult.rows[0].status !== "active") {
    throw new Error("Archived projects are read-only. Restore the project before adding evidence.");
  }
  const evidence = {
    id: makeId("EVD"),
    projectId,
    cycle: projectResult.rows[0].cycle,
    ...evidenceInput,
    recordedAt: new Date().toISOString(),
    immutable: true,
    linkedHypotheses: [],
    createdBy: "researcher"
  };
  const event = {
    id: makeId("EVT"),
    cycle: evidence.cycle,
    timestamp: evidence.recordedAt,
    type: "evidence-added",
    title: "Evidence appended to the ledger",
    detail: `${evidence.title} was recorded from ${evidence.sourceTitle}.`,
    entityType: "evidence",
    entityId: evidence.id,
    actorType: "researcher",
    payload: {
      evidenceType: evidence.type,
      evidenceBasis: evidence.evidenceBasis,
      observedAt: evidence.observedAt,
      availableToSystemAt: evidence.availableToSystemAt
    }
  };

  await withTransaction(async (client) => {
    await insertEvidence(client, projectId, evidence);
    await insertAuditEvent(client, projectId, event);
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return loadState(projectId);
}

export async function listAuditEvents(projectId) {
  const result = await query(
    "SELECT * FROM audit_events WHERE project_id = $1 ORDER BY occurred_at, id",
    [projectId]
  );
  return result.rows.map(mapEvent);
}

async function changeProjectStatus(projectId, nextStatus) {
  await withTransaction(async (client) => {
    const result = await client.query("SELECT * FROM projects WHERE id = $1 FOR UPDATE", [projectId]);
    if (!result.rowCount) throw new Error("Research project not found");
    const project = result.rows[0];
    if (project.id === PUBLIC_PROJECT_ID) {
      throw new Error("The public simulation sandbox cannot be archived");
    }
    if (project.status === nextStatus) {
      throw new Error(`Project is already ${nextStatus}`);
    }

    const archived = nextStatus === "archived";
    await client.query(
      `UPDATE projects
       SET status = $2, archived_at = $3, archived_by = $4, updated_at = NOW()
       WHERE id = $1`,
      [projectId, nextStatus, archived ? new Date() : null, archived ? "researcher" : null]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: new Date(),
      type: archived ? "project-archived" : "project-restored",
      title: archived ? "Research project archived" : "Research project restored",
      detail: archived
        ? "The project became read-only and was removed from the active project selector."
        : "The project returned to the active project selector and can accept new research records.",
      entityType: "project",
      entityId: projectId,
      actorType: "researcher",
      payload: { previousStatus: project.status, status: nextStatus }
    });
  });
  return loadState(projectId);
}

export async function archiveProject(projectId) {
  return changeProjectStatus(projectId, "archived");
}

export async function restoreProject(projectId) {
  return changeProjectStatus(projectId, "active");
}

export async function deleteProject(projectId, confirmationName) {
  return withTransaction(async (client) => {
    const result = await client.query(
      `SELECT
        p.*,
        (SELECT COUNT(*)::integer FROM evidence_records e WHERE e.project_id = p.id) AS evidence_count,
        (SELECT COUNT(*)::integer FROM audit_events a WHERE a.project_id = p.id) AS audit_event_count,
        COALESCE(jsonb_array_length(w.hypotheses), 0) AS hypothesis_count,
        COALESCE(jsonb_array_length(w.experiments), 0) AS experiment_count
       FROM projects p
       LEFT JOIN research_workspaces w ON w.project_id = p.id
       WHERE p.id = $1
       FOR UPDATE OF p`,
      [projectId]
    );
    if (!result.rowCount) throw new Error("Research project not found");
    const project = result.rows[0];
    if (project.id === PUBLIC_PROJECT_ID) {
      throw new Error("The public simulation sandbox cannot be deleted");
    }
    if (project.status !== "archived") {
      throw new Error("Archive the project before permanently deleting it");
    }
    if (confirmationName !== project.name) {
      throw new Error("Project name confirmation does not match");
    }

    await client.query("SELECT set_config('auto_r.allow_ledger_reset', 'on', TRUE)");
    await client.query("DELETE FROM projects WHERE id = $1", [projectId]);
    return {
      deleted: true,
      projectId,
      deletedCounts: {
        evidence: project.evidence_count,
        auditEvents: project.audit_event_count,
        hypotheses: project.hypothesis_count,
        experiments: project.experiment_count
      }
    };
  });
}

export async function resetState(projectId = PUBLIC_PROJECT_ID) {
  if (projectId !== PUBLIC_PROJECT_ID) {
    throw new Error("Only the public simulation sandbox can be reset");
  }
  await withTransaction(async (client) => {
    await client.query("SELECT set_config('auto_r.allow_ledger_reset', 'on', TRUE)");
    await client.query("DELETE FROM projects WHERE id = $1", [PUBLIC_PROJECT_ID]);
    await insertSeed(client, await loadSeed());
  });
  return loadState(PUBLIC_PROJECT_ID);
}

export async function getStorageStatus() {
  return databaseStatus();
}

export { PUBLIC_PROJECT_ID };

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
const DEFAULT_PROGRAM_ID = "PRG-CHEMISTRY-001";

const iso = (value) => value instanceof Date ? value.toISOString() : new Date(value).toISOString();
const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;

function mapProject(row) {
  return {
    id: row.id,
    programId: row.program_id,
    programName: row.program_name,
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

function mapProgram(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    domain: row.domain,
    status: row.status,
    projectCount: Number(row.project_count || 0),
    activeProjectCount: Number(row.active_project_count || 0),
    literatureCount: Number(row.literature_count || 0),
    evidenceCount: Number(row.evidence_count || 0),
    protected: row.id === DEFAULT_PROGRAM_ID,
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

const numericOrNull = (value) => value == null ? null : Number(value);

function mapReaction(row, allComponents = []) {
  const components = allComponents
    .filter((component) => component.reaction_id === row.id)
    .map((component) => ({
      id: component.id,
      role: component.role,
      name: component.name,
      smiles: component.smiles,
      amountValue: numericOrNull(component.amount_value),
      amountUnit: component.amount_unit,
      equivalents: numericOrNull(component.equivalents),
      position: component.position,
      structureStatus: component.structure_status
    }));
  const smilesFor = (roles) => components
    .filter((component) => roles.includes(component.role) && component.smiles)
    .map((component) => component.smiles)
    .join(".");
  const reactants = smilesFor(["reactant"]);
  const agents = smilesFor(["reagent", "catalyst", "ligand", "base", "additive", "solvent"]);
  const products = smilesFor(["product"]);

  return {
    id: row.id,
    projectId: row.project_id,
    cycle: row.cycle,
    title: row.title,
    outcome: row.outcome,
    yieldPercent: numericOrNull(row.yield_percent),
    selectivityPercent: numericOrNull(row.selectivity_percent),
    temperatureC: numericOrNull(row.temperature_c),
    durationHours: numericOrNull(row.duration_hours),
    notes: row.notes,
    sourceEvidenceId: row.source_evidence_id,
    sourceEvidenceTitle: row.source_evidence_title,
    reactionSmiles: `${reactants}>${agents}>${products}`,
    components,
    observedAt: iso(row.observed_at),
    recordedAt: iso(row.recorded_at),
    availableToSystemAt: iso(row.available_to_system_at),
    createdBy: row.created_by,
    immutable: row.immutable
  };
}

function mapHypothesis(row, links = []) {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    statement: row.statement,
    status: row.status,
    confidence: Number(row.confidence),
    currentVersion: Number(row.current_version),
    versionCount: Number(row.version_count ?? row.current_version),
    supportingEvidence: links
      .filter((link) => link.hypothesis_id === row.id && link.relationship === "supporting")
      .map((link) => link.evidence_id),
    opposingEvidence: links
      .filter((link) => link.hypothesis_id === row.id && link.relationship === "opposing")
      .map((link) => link.evidence_id),
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    lastUpdated: iso(row.updated_at)
  };
}

function mapHypothesisVersion(row) {
  return {
    id: row.id,
    version: Number(row.version),
    title: row.title,
    statement: row.statement,
    status: row.status,
    confidence: Number(row.confidence),
    changeReason: row.change_reason,
    changeSource: row.change_source,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function mapHypothesisEvidenceLink(row) {
  return {
    id: row.id,
    evidenceId: row.evidence_id,
    evidenceTitle: row.evidence_title,
    relationship: row.relationship,
    rationale: row.rationale,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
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
      id, program_id, name, subtitle, mode, privacy, cycle, objective, constraints,
      success_criteria, budget_notes, safety_constraints, stop_conditions,
      created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb,
      $10::jsonb, $11, $12::jsonb, $13::jsonb, $14, $15
    )`,
    [
      project.id,
      project.programId || DEFAULT_PROGRAM_ID,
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

async function insertHypothesis(client, projectId, item, options = {}) {
  const createdAt = options.createdAt || item.createdAt || item.lastUpdated || new Date();
  const createdBy = options.createdBy || item.createdBy || "researcher";
  await client.query(
    `INSERT INTO hypotheses (
      id, project_id, title, statement, status, confidence, current_version,
      created_by, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $8, $8)
    ON CONFLICT (id) DO NOTHING`,
    [
      item.id,
      projectId,
      item.title,
      item.statement,
      item.status || "active",
      item.confidence,
      createdBy,
      createdAt
    ]
  );
  await client.query(
    `INSERT INTO hypothesis_versions (
      id, project_id, hypothesis_id, version, title, statement, status,
      confidence, change_reason, change_source, created_by, created_at
    ) VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8, $9, $10, $11)
    ON CONFLICT (hypothesis_id, version) DO NOTHING`,
    [
      makeId("HVR"),
      projectId,
      item.id,
      item.title,
      item.statement,
      item.status || "active",
      item.confidence,
      options.changeReason || "Initial hypothesis recorded.",
      options.changeSource || "researcher",
      createdBy,
      createdAt
    ]
  );
}

async function insertHypothesisEvidenceLink(client, projectId, hypothesisId, input, options = {}) {
  await client.query(
    `INSERT INTO hypothesis_evidence_links (
      id, project_id, hypothesis_id, evidence_id, relationship, rationale,
      created_by, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (hypothesis_id, evidence_id) DO NOTHING`,
    [
      options.id || makeId("HLK"),
      projectId,
      hypothesisId,
      input.evidenceId,
      input.relationship,
      input.rationale,
      options.createdBy || "researcher",
      options.createdAt || new Date()
    ]
  );
}

async function synchronizeHypothesisWorkspace(client, projectId) {
  const hypothesisResult = await client.query(
    `SELECT h.*,
      (SELECT COUNT(*)::integer FROM hypothesis_versions v WHERE v.hypothesis_id = h.id) AS version_count
     FROM hypotheses h WHERE h.project_id = $1 ORDER BY h.created_at, h.id`,
    [projectId]
  );
  const linkResult = await client.query(
    `SELECT * FROM hypothesis_evidence_links
     WHERE project_id = $1 ORDER BY created_at, id`,
    [projectId]
  );
  const hypotheses = hypothesisResult.rows.map((row) => mapHypothesis(row, linkResult.rows));
  await client.query(
    "UPDATE research_workspaces SET hypotheses = $2::jsonb, updated_at = NOW() WHERE project_id = $1",
    [projectId, JSON.stringify(hypotheses)]
  );
}

async function insertSeed(client, seed) {
  await insertProject(client, {
    ...seed.project,
    programId: DEFAULT_PROGRAM_ID,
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
  for (const item of seed.hypotheses) {
    await insertHypothesis(client, seed.project.id, item, {
      createdAt: item.lastUpdated,
      createdBy: "seed",
      changeReason: "Initial public sandbox hypothesis.",
      changeSource: "seed"
    });
    for (const evidenceId of item.supportingEvidence || []) {
      await insertHypothesisEvidenceLink(client, seed.project.id, item.id, {
        evidenceId,
        relationship: "supporting",
        rationale: "Seeded supporting-evidence relationship."
      }, { createdBy: "seed", createdAt: item.lastUpdated });
    }
    for (const evidenceId of item.opposingEvidence || []) {
      await insertHypothesisEvidenceLink(client, seed.project.id, item.id, {
        evidenceId,
        relationship: "opposing",
        rationale: "Seeded opposing-evidence relationship."
      }, { createdBy: "seed", createdAt: item.lastUpdated });
    }
  }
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
      program.name AS program_name,
      (SELECT COUNT(*)::integer FROM evidence_records e WHERE e.project_id = p.id) AS evidence_count,
      (SELECT COUNT(*)::integer FROM audit_events a WHERE a.project_id = p.id) AS audit_event_count,
      (SELECT COUNT(*)::integer FROM hypotheses h WHERE h.project_id = p.id) AS hypothesis_count,
      (SELECT COUNT(*)::integer FROM reaction_records r WHERE r.project_id = p.id) AS reaction_count,
      (SELECT COUNT(*)::integer FROM project_literature_links link WHERE link.project_id = p.id) AS literature_count,
      COALESCE(jsonb_array_length(w.experiments), 0) AS experiment_count
    FROM projects p
    JOIN research_programs program ON program.id = p.program_id
    LEFT JOIN research_workspaces w ON w.project_id = p.id
    ORDER BY (p.id = $1) DESC, (p.status = 'active') DESC, p.updated_at DESC
  `, [PUBLIC_PROJECT_ID]);
  return result.rows.map((row) => ({
    ...mapProject(row),
    evidenceCount: row.evidence_count,
    auditEventCount: row.audit_event_count,
    hypothesisCount: row.hypothesis_count,
    reactionCount: row.reaction_count,
    literatureCount: row.literature_count,
    experimentCount: row.experiment_count
  }));
}

export async function listPrograms() {
  const result = await query(`
    SELECT
      program.*,
      COUNT(project.id)::integer AS project_count,
      COUNT(project.id) FILTER (WHERE project.status = 'active')::integer AS active_project_count,
      (SELECT COUNT(*)::integer FROM literature_documents document WHERE document.program_id = program.id) AS literature_count,
      (SELECT COUNT(*)::integer
       FROM evidence_records evidence
       JOIN projects evidence_project ON evidence_project.id = evidence.project_id
       WHERE evidence_project.program_id = program.id) AS evidence_count
    FROM research_programs program
    LEFT JOIN projects project ON project.program_id = program.id
    GROUP BY program.id
    ORDER BY (program.id = $1) DESC, (program.status = 'active') DESC, program.updated_at DESC
  `, [DEFAULT_PROGRAM_ID]);
  return result.rows.map(mapProgram);
}

export async function createProgram(programInput) {
  const id = makeId("PRG");
  const createdAt = new Date();
  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO research_programs (id, name, description, domain, created_at, updated_at)
       VALUES ($1, $2, $3, 'chemistry', $4, $4)`,
      [id, programInput.name, programInput.description || "", createdAt]
    );
    await client.query(
      `INSERT INTO research_program_events (id, program_id, occurred_at, type, title, detail, payload)
       VALUES ($1, $2, $3, 'program-created', 'Chemistry research program created', $4, $5::jsonb)`,
      [
        makeId("PGE"),
        id,
        createdAt,
        `${programInput.name} was created as a Chemistry research program.`,
        JSON.stringify({ domain: "chemistry" })
      ]
    );
  });
  const result = await query(
    `SELECT p.*, 0::integer AS project_count, 0::integer AS active_project_count,
      0::integer AS literature_count, 0::integer AS evidence_count
     FROM research_programs p WHERE p.id = $1`,
    [id]
  );
  return mapProgram(result.rows[0]);
}

async function getProgram(programId, client = null) {
  const execute = client ? client.query.bind(client) : query;
  const result = await execute(
    `SELECT
      program.*,
      COUNT(project.id)::integer AS project_count,
      COUNT(project.id) FILTER (WHERE project.status = 'active')::integer AS active_project_count,
      (SELECT COUNT(*)::integer FROM literature_documents document WHERE document.program_id = program.id) AS literature_count,
      (SELECT COUNT(*)::integer
       FROM evidence_records evidence
       JOIN projects evidence_project ON evidence_project.id = evidence.project_id
       WHERE evidence_project.program_id = program.id) AS evidence_count
     FROM research_programs program
     LEFT JOIN projects project ON project.program_id = program.id
     WHERE program.id = $1
     GROUP BY program.id`,
    [programId]
  );
  if (!result.rowCount) throw new Error("Research program not found");
  return result.rows[0];
}

async function insertProgramEvent(client, program, type, title, detail, payload = {}) {
  await client.query(
    `INSERT INTO research_program_events (
      id, program_id, occurred_at, type, title, detail, actor_type, payload
    ) VALUES ($1, $2, NOW(), $3, $4, $5, 'researcher', $6::jsonb)`,
    [makeId("PGE"), program.id, type, title, detail, JSON.stringify(payload)]
  );
}

async function changeProgramStatus(programId, nextStatus) {
  await withTransaction(async (client) => {
    const result = await client.query(
      "SELECT * FROM research_programs WHERE id = $1 FOR UPDATE",
      [programId]
    );
    if (!result.rowCount) throw new Error("Research program not found");
    const program = result.rows[0];
    if (program.id === DEFAULT_PROGRAM_ID) {
      throw new Error("The default Chemistry Research program is protected");
    }
    if (program.status === nextStatus) {
      throw new Error(`Research program is already ${nextStatus}`);
    }
    if (nextStatus === "archived") {
      const activeProjects = await client.query(
        "SELECT COUNT(*)::integer AS count FROM projects WHERE program_id = $1 AND status = 'active'",
        [programId]
      );
      if (Number(activeProjects.rows[0].count) > 0) {
        throw new Error("Archive every active project in this program before archiving the program");
      }
    }

    const archived = nextStatus === "archived";
    await client.query(
      `UPDATE research_programs
       SET status = $2, archived_at = $3, archived_by = $4, updated_at = NOW()
       WHERE id = $1`,
      [programId, nextStatus, archived ? new Date() : null, archived ? "researcher" : null]
    );
    await insertProgramEvent(
      client,
      program,
      archived ? "program-archived" : "program-restored",
      archived ? "Research program archived" : "Research program restored",
      archived
        ? "The program became read-only. Existing projects and research records were not changed."
        : "The program returned to active use and can receive new projects.",
      { previousStatus: program.status, status: nextStatus }
    );
  });
  return mapProgram(await getProgram(programId));
}

export async function archiveProgram(programId) {
  return changeProgramStatus(programId, "archived");
}

export async function restoreProgram(programId) {
  return changeProgramStatus(programId, "active");
}

export async function deleteProgram(programId, confirmationName) {
  return withTransaction(async (client) => {
    const locked = await client.query(
      "SELECT 1 FROM research_programs WHERE id = $1 FOR UPDATE",
      [programId]
    );
    if (!locked.rowCount) throw new Error("Research program not found");
    const program = await getProgram(programId, client);
    if (program.id === DEFAULT_PROGRAM_ID) {
      throw new Error("The default Chemistry Research program is protected");
    }
    if (program.status !== "archived") {
      throw new Error("Archive the research program before permanently deleting it");
    }
    if (Number(program.project_count) > 0) {
      throw new Error("A research program with projects cannot be permanently deleted");
    }
    if (Number(program.literature_count) > 0) {
      throw new Error("A research program with literature documents cannot be permanently deleted");
    }
    if (confirmationName !== program.name) {
      throw new Error("Research program name confirmation does not match");
    }

    await client.query("DELETE FROM research_programs WHERE id = $1", [programId]);
    return { deleted: true, programId, name: program.name };
  });
}

export async function loadState(projectId = PUBLIC_PROJECT_ID) {
  const projectResult = await query(
    `SELECT p.*, program.name AS program_name
     FROM projects p
     JOIN research_programs program ON program.id = p.program_id
     WHERE p.id = $1`,
    [projectId]
  );
  if (!projectResult.rowCount) throw new Error("Research project not found");

  const [
    workspaceResult,
    evidenceResult,
    hypothesisResult,
    linkResult,
    reactionResult,
    componentResult,
    eventsResult
  ] = await Promise.all([
    query("SELECT * FROM research_workspaces WHERE project_id = $1", [projectId]),
    query(
      "SELECT * FROM evidence_records WHERE project_id = $1 ORDER BY available_to_system_at, recorded_at",
      [projectId]
    ),
    query(
      `SELECT h.*,
        (SELECT COUNT(*)::integer FROM hypothesis_versions v WHERE v.hypothesis_id = h.id) AS version_count
       FROM hypotheses h
       WHERE h.project_id = $1
       ORDER BY h.created_at, h.id`,
      [projectId]
    ),
    query(
      `SELECT * FROM hypothesis_evidence_links
       WHERE project_id = $1
       ORDER BY created_at, id`,
      [projectId]
    ),
    query(
      `SELECT r.*, e.title AS source_evidence_title
       FROM reaction_records r
       JOIN evidence_records e
         ON e.project_id = r.project_id AND e.id = r.source_evidence_id
       WHERE r.project_id = $1
       ORDER BY r.available_to_system_at, r.recorded_at, r.id`,
      [projectId]
    ),
    query(
      `SELECT * FROM reaction_components
       WHERE project_id = $1
       ORDER BY reaction_id, position`,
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
  const linkedHypotheses = new Map();
  for (const link of linkResult.rows) {
    const linked = linkedHypotheses.get(link.evidence_id) || [];
    linked.push(link.hypothesis_id);
    linkedHypotheses.set(link.evidence_id, linked);
  }

  return {
    meta: { ...workspace.meta, storageRevision: Number(workspace.revision) },
    project: mapProject(projectResult.rows[0]),
    evidence: evidenceResult.rows.map((row) => ({
      ...mapEvidence(row),
      linkedHypotheses: linkedHypotheses.get(row.id) || []
    })),
    hypotheses: hypothesisResult.rows.map((row) => mapHypothesis(row, linkResult.rows)),
    reactions: reactionResult.rows.map((row) => mapReaction(row, componentResult.rows)),
    candidates: workspace.candidates,
    experiments: workspace.experiments,
    events: eventsResult.rows.map(mapEvent)
  };
}

async function synchronizeHypotheses(client, state) {
  const result = await client.query(
    "SELECT * FROM hypotheses WHERE project_id = $1 FOR UPDATE",
    [state.project.id]
  );
  const currentById = new Map(result.rows.map((row) => [row.id, row]));

  for (const hypothesis of state.hypotheses) {
    const current = currentById.get(hypothesis.id);
    if (!current) continue;
    const changed = current.title !== hypothesis.title
      || current.statement !== hypothesis.statement
      || current.status !== hypothesis.status
      || Number(current.confidence) !== Number(hypothesis.confidence);
    if (changed) {
      const version = Number(current.current_version) + 1;
      const changedAt = hypothesis.lastUpdated || new Date();
      await client.query(
        `UPDATE hypotheses
         SET title = $3, statement = $4, status = $5, confidence = $6,
             current_version = $7, updated_at = $8
         WHERE project_id = $1 AND id = $2`,
        [
          state.project.id,
          hypothesis.id,
          hypothesis.title,
          hypothesis.statement,
          hypothesis.status,
          hypothesis.confidence,
          version,
          changedAt
        ]
      );
      await client.query(
        `INSERT INTO hypothesis_versions (
          id, project_id, hypothesis_id, version, title, statement, status,
          confidence, change_reason, change_source, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'experiment-result', 'system', $10)`,
        [
          makeId("HVR"),
          state.project.id,
          hypothesis.id,
          version,
          hypothesis.title,
          hypothesis.statement,
          hypothesis.status,
          hypothesis.confidence,
          "Experiment result automatically updated confidence and status.",
          changedAt
        ]
      );
    }

    for (const evidenceId of hypothesis.supportingEvidence || []) {
      await insertHypothesisEvidenceLink(client, state.project.id, hypothesis.id, {
        evidenceId,
        relationship: "supporting",
        rationale: "Experiment result supports this hypothesis."
      }, { createdBy: "system", createdAt: hypothesis.lastUpdated });
    }
    for (const evidenceId of hypothesis.opposingEvidence || []) {
      await insertHypothesisEvidenceLink(client, state.project.id, hypothesis.id, {
        evidenceId,
        relationship: "opposing",
        rationale: "Experiment result opposes this hypothesis."
      }, { createdBy: "system", createdAt: hypothesis.lastUpdated });
    }
  }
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
    await synchronizeHypotheses(client, state);
    await synchronizeHypothesisWorkspace(client, state.project.id);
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
    programId: projectInput.programId || DEFAULT_PROGRAM_ID,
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
    const program = await client.query(
      "SELECT id, status FROM research_programs WHERE id = $1 FOR SHARE",
      [project.programId]
    );
    if (!program.rowCount) throw new Error("Research program not found");
    if (program.rows[0].status !== "active") {
      throw new Error("Archived research programs cannot receive new projects.");
    }
    await insertProject(client, project, { createdAt, updatedAt: createdAt });
    await client.query(
      `INSERT INTO research_workspaces (
        project_id, meta, hypotheses, candidates, experiments, revision
      ) VALUES ($1, $2::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 0)`,
      [id, JSON.stringify({
        schemaVersion: "0.5.0",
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

async function lockEditableProject(client, projectId) {
  const result = await client.query("SELECT * FROM projects WHERE id = $1 FOR UPDATE", [projectId]);
  if (!result.rowCount) throw new Error("Research project not found");
  const project = result.rows[0];
  if (project.id === PUBLIC_PROJECT_ID) {
    throw new Error("The public simulation sandbox is read-only. Create a private project to manage hypotheses.");
  }
  if (project.status !== "active") {
    throw new Error("Archived projects are read-only. Restore the project before managing hypotheses.");
  }
  return project;
}

export async function createHypothesis(projectId, hypothesisInput) {
  const id = makeId("HYP");
  const createdAt = new Date();
  await withTransaction(async (client) => {
    const project = await lockEditableProject(client, projectId);
    await insertHypothesis(client, projectId, { id, ...hypothesisInput }, {
      createdAt,
      changeReason: hypothesisInput.changeReason,
      changeSource: "researcher",
      createdBy: "researcher"
    });
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: createdAt,
      type: "hypothesis-created",
      title: "Research hypothesis created",
      detail: `${hypothesisInput.title} was recorded at ${Math.round(hypothesisInput.confidence * 100)}% confidence.`,
      entityType: "hypothesis",
      entityId: id,
      actorType: "researcher",
      payload: {
        status: hypothesisInput.status,
        confidence: hypothesisInput.confidence,
        changeReason: hypothesisInput.changeReason
      }
    });
    await synchronizeHypothesisWorkspace(client, projectId);
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return loadState(projectId);
}

export async function reviseHypothesis(projectId, hypothesisId, hypothesisInput) {
  const revisedAt = new Date();
  await withTransaction(async (client) => {
    const project = await lockEditableProject(client, projectId);
    const result = await client.query(
      "SELECT * FROM hypotheses WHERE project_id = $1 AND id = $2 FOR UPDATE",
      [projectId, hypothesisId]
    );
    if (!result.rowCount) throw new Error("Hypothesis not found");
    const current = result.rows[0];
    const version = Number(current.current_version) + 1;
    await client.query(
      `UPDATE hypotheses
       SET title = $3, statement = $4, status = $5, confidence = $6,
           current_version = $7, updated_at = $8
       WHERE project_id = $1 AND id = $2`,
      [
        projectId,
        hypothesisId,
        hypothesisInput.title,
        hypothesisInput.statement,
        hypothesisInput.status,
        hypothesisInput.confidence,
        version,
        revisedAt
      ]
    );
    await client.query(
      `INSERT INTO hypothesis_versions (
        id, project_id, hypothesis_id, version, title, statement, status,
        confidence, change_reason, change_source, created_by, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'researcher', 'researcher', $10)`,
      [
        makeId("HVR"),
        projectId,
        hypothesisId,
        version,
        hypothesisInput.title,
        hypothesisInput.statement,
        hypothesisInput.status,
        hypothesisInput.confidence,
        hypothesisInput.changeReason,
        revisedAt
      ]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: revisedAt,
      type: "hypothesis-revised",
      title: "Research hypothesis revised",
      detail: `${hypothesisInput.title} advanced to version ${version}.`,
      entityType: "hypothesis",
      entityId: hypothesisId,
      actorType: "researcher",
      payload: {
        version,
        previousStatus: current.status,
        status: hypothesisInput.status,
        previousConfidence: Number(current.confidence),
        confidence: hypothesisInput.confidence,
        changeReason: hypothesisInput.changeReason
      }
    });
    await synchronizeHypothesisWorkspace(client, projectId);
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return loadState(projectId);
}

export async function linkHypothesisEvidence(projectId, hypothesisId, linkInput) {
  const linkedAt = new Date();
  await withTransaction(async (client) => {
    const project = await lockEditableProject(client, projectId);
    const hypothesisResult = await client.query(
      "SELECT title FROM hypotheses WHERE project_id = $1 AND id = $2",
      [projectId, hypothesisId]
    );
    const evidenceResult = await client.query(
      "SELECT title FROM evidence_records WHERE project_id = $1 AND id = $2",
      [projectId, linkInput.evidenceId]
    );
    const existingResult = await client.query(
      `SELECT 1 FROM hypothesis_evidence_links
       WHERE hypothesis_id = $1 AND evidence_id = $2`,
      [hypothesisId, linkInput.evidenceId]
    );
    if (!hypothesisResult.rowCount) throw new Error("Hypothesis not found");
    if (!evidenceResult.rowCount) throw new Error("Evidence record not found");
    if (existingResult.rowCount) throw new Error("This evidence is already linked to the hypothesis");

    await insertHypothesisEvidenceLink(client, projectId, hypothesisId, linkInput, {
      createdAt: linkedAt,
      createdBy: "researcher"
    });
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: linkedAt,
      type: "hypothesis-evidence-linked",
      title: "Evidence linked to a hypothesis",
      detail: `${evidenceResult.rows[0].title} was recorded as ${linkInput.relationship} evidence for ${hypothesisResult.rows[0].title}.`,
      entityType: "hypothesis",
      entityId: hypothesisId,
      actorType: "researcher",
      payload: {
        evidenceId: linkInput.evidenceId,
        relationship: linkInput.relationship,
        rationale: linkInput.rationale
      }
    });
    await synchronizeHypothesisWorkspace(client, projectId);
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return loadState(projectId);
}

export async function getHypothesisHistory(projectId, hypothesisId) {
  const [hypothesisResult, versionResult, linkResult] = await Promise.all([
    query(
      `SELECT h.*,
        (SELECT COUNT(*)::integer FROM hypothesis_versions v WHERE v.hypothesis_id = h.id) AS version_count
       FROM hypotheses h WHERE h.project_id = $1 AND h.id = $2`,
      [projectId, hypothesisId]
    ),
    query(
      `SELECT * FROM hypothesis_versions
       WHERE project_id = $1 AND hypothesis_id = $2
       ORDER BY version DESC`,
      [projectId, hypothesisId]
    ),
    query(
      `SELECT l.*, e.title AS evidence_title
       FROM hypothesis_evidence_links l
       JOIN evidence_records e ON e.project_id = l.project_id AND e.id = l.evidence_id
       WHERE l.project_id = $1 AND l.hypothesis_id = $2
       ORDER BY l.created_at DESC, l.id DESC`,
      [projectId, hypothesisId]
    )
  ]);
  if (!hypothesisResult.rowCount) throw new Error("Hypothesis not found");
  return {
    hypothesis: mapHypothesis(hypothesisResult.rows[0], linkResult.rows),
    versions: versionResult.rows.map(mapHypothesisVersion),
    evidenceLinks: linkResult.rows.map(mapHypothesisEvidenceLink)
  };
}

export async function appendReaction(projectId, reactionInput) {
  const reactionId = makeId("RXN");
  const recordedAt = new Date();
  await withTransaction(async (client) => {
    const projectResult = await client.query(
      "SELECT * FROM projects WHERE id = $1 FOR UPDATE",
      [projectId]
    );
    if (!projectResult.rowCount) throw new Error("Research project not found");
    const project = projectResult.rows[0];
    if (project.id === PUBLIC_PROJECT_ID) {
      throw new Error("The public simulation sandbox is read-only. Create a private project to record reaction data.");
    }
    if (project.status !== "active") {
      throw new Error("Archived projects are read-only. Restore the project before recording reaction data.");
    }

    const evidenceResult = await client.query(
      "SELECT title FROM evidence_records WHERE project_id = $1 AND id = $2",
      [projectId, reactionInput.sourceEvidenceId]
    );
    if (!evidenceResult.rowCount) throw new Error("Evidence record not found");

    await client.query(
      `INSERT INTO reaction_records (
        id, project_id, cycle, title, outcome, yield_percent, selectivity_percent,
        temperature_c, duration_hours, notes, source_evidence_id, observed_at,
        recorded_at, available_to_system_at, created_by, immutable
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13, $14, 'researcher', TRUE
      )`,
      [
        reactionId,
        projectId,
        project.cycle,
        reactionInput.title,
        reactionInput.outcome,
        reactionInput.yieldPercent,
        reactionInput.selectivityPercent,
        reactionInput.temperatureC,
        reactionInput.durationHours,
        reactionInput.notes,
        reactionInput.sourceEvidenceId,
        reactionInput.observedAt,
        recordedAt,
        reactionInput.availableToSystemAt
      ]
    );

    for (const [position, component] of reactionInput.components.entries()) {
      await client.query(
        `INSERT INTO reaction_components (
          id, project_id, reaction_id, role, name, smiles, amount_value,
          amount_unit, equivalents, position, structure_status, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'unvalidated', $11)`,
        [
          makeId("RCP"),
          projectId,
          reactionId,
          component.role,
          component.name,
          component.smiles,
          component.amountValue,
          component.amountUnit,
          component.equivalents,
          position,
          recordedAt
        ]
      );
    }

    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: recordedAt,
      type: "reaction-recorded",
      title: "Structured reaction record appended",
      detail: `${reactionInput.title} was linked to ${evidenceResult.rows[0].title} with ${reactionInput.components.length} structured components.`,
      entityType: "reaction",
      entityId: reactionId,
      actorType: "researcher",
      payload: {
        outcome: reactionInput.outcome,
        sourceEvidenceId: reactionInput.sourceEvidenceId,
        componentCount: reactionInput.components.length,
        structureStatus: "unvalidated"
      }
    });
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
    const result = await client.query(
      `SELECT project.*, program.status AS program_status
       FROM projects project
       JOIN research_programs program ON program.id = project.program_id
       WHERE project.id = $1
       FOR UPDATE OF project`,
      [projectId]
    );
    if (!result.rowCount) throw new Error("Research project not found");
    const project = result.rows[0];
    if (project.id === PUBLIC_PROJECT_ID) {
      throw new Error("The public simulation sandbox cannot be archived");
    }
    if (project.status === nextStatus) {
      throw new Error(`Project is already ${nextStatus}`);
    }
    if (nextStatus === "active" && project.program_status !== "active") {
      throw new Error("Restore the research program before restoring this project");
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
        (SELECT COUNT(*)::integer FROM hypotheses h WHERE h.project_id = p.id) AS hypothesis_count,
        (SELECT COUNT(*)::integer FROM reaction_records r WHERE r.project_id = p.id) AS reaction_count,
        (SELECT COUNT(*)::integer FROM project_literature_links link WHERE link.project_id = p.id) AS literature_count,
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
        reactions: project.reaction_count,
        literatureDocuments: project.literature_count,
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

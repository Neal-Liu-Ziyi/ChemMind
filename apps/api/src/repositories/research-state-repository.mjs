import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertOpportunityTransition,
  buildOpportunityOriginSnapshot
} from "../../../../packages/research-core/src/program-insights.mjs";
import {
  describeProjectRelation,
  normalizeProjectRelation
} from "../../../../packages/research-core/src/project-connections.mjs";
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
    landscapeCount: Number(row.landscape_count || 0),
    opportunityCount: Number(row.opportunity_count || 0),
    protected: row.id === DEFAULT_PROGRAM_ID,
    archivedAt: row.archived_at ? iso(row.archived_at) : null,
    archivedBy: row.archived_by,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function mapLandscapeEvidenceLink(row) {
  return {
    id: row.id,
    evidenceId: row.evidence_id,
    evidenceTitle: row.evidence_title,
    evidenceType: row.evidence_type,
    evidenceSummary: row.evidence_summary,
    evidenceProjectId: row.evidence_project_id,
    evidenceProjectName: row.evidence_project_name,
    relationship: row.relationship,
    rationale: row.rationale,
    createdAt: iso(row.created_at)
  };
}

function mapLandscapeClaim(row, evidenceLinks = []) {
  return {
    id: row.id,
    programId: row.program_id,
    claimType: row.claim_type,
    title: row.title,
    statement: row.statement,
    status: row.status,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    retiredAt: row.retired_at ? iso(row.retired_at) : null,
    evidenceLinks: evidenceLinks
      .filter((link) => link.claim_id === row.id)
      .map(mapLandscapeEvidenceLink),
    opportunityCount: Number(row.opportunity_count || 0)
  };
}

function mapOpportunity(row, evidenceLinks = [], statusEvents = []) {
  return {
    id: row.id,
    programId: row.program_id,
    sourceClaimId: row.source_claim_id,
    sourceClaimTitle: row.source_claim_title,
    title: row.title,
    researchQuestion: row.research_question,
    rationale: row.rationale,
    status: row.status,
    promotedProjectId: row.promoted_project_id,
    promotedProjectName: row.promoted_project_name,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    evidenceLinks: evidenceLinks
      .filter((link) => link.opportunity_id === row.id)
      .map(mapLandscapeEvidenceLink),
    statusHistory: statusEvents
      .filter((event) => event.opportunity_id === row.id)
      .map((event) => ({
        id: event.id,
        previousStatus: event.previous_status,
        status: event.status,
        note: event.note,
        createdBy: event.created_by,
        createdAt: iso(event.created_at)
      }))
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

function mapProjectRelation(row, currentProjectId) {
  const descriptor = describeProjectRelation({
    relationKind: row.relation_kind,
    leftProjectId: row.left_project_id,
    rightProjectId: row.right_project_id
  }, currentProjectId);
  const currentIsLeft = row.left_project_id === currentProjectId;
  return {
    id: row.id,
    programId: row.program_id,
    relationshipType: descriptor.relationshipType,
    direction: descriptor.direction,
    relationKind: row.relation_kind,
    status: row.status,
    relatedProjectId: currentIsLeft ? row.right_project_id : row.left_project_id,
    relatedProjectName: currentIsLeft ? row.right_project_name : row.left_project_name,
    relatedProjectStatus: currentIsLeft ? row.right_project_status : row.left_project_status,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    endedBy: row.ended_by,
    endedAt: row.ended_at ? iso(row.ended_at) : null,
    endReason: row.end_reason
  };
}

function mapInheritedRecord(row) {
  return {
    id: row.id,
    relationId: row.relation_id,
    sourceProjectId: row.source_project_id,
    sourceProjectName: row.source_project_name,
    targetProjectId: row.target_project_id,
    recordType: row.record_type,
    recordId: row.record_id,
    sourceVersion: row.source_version == null ? null : Number(row.source_version),
    title: row.record_title,
    summary: row.record_summary,
    status: row.record_status,
    rationale: row.rationale,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function mapKnowledgeReturn(row) {
  return {
    id: row.id,
    programId: row.program_id,
    projectId: row.project_id,
    projectName: row.project_name,
    evidenceId: row.evidence_id,
    evidenceTitle: row.evidence_title,
    targetType: row.target_type,
    targetId: row.target_id,
    targetTitle: row.target_title,
    action: row.action,
    title: row.title,
    summary: row.summary,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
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
      (SELECT COUNT(*)::integer FROM project_relations relation
       WHERE relation.status = 'active'
         AND (relation.left_project_id = p.id OR relation.right_project_id = p.id)) AS relation_count,
      (SELECT COUNT(*)::integer FROM project_inherited_records inherited
       WHERE inherited.target_project_id = p.id) AS inherited_record_count,
      (SELECT COUNT(*)::integer FROM program_knowledge_returns returned
       WHERE returned.project_id = p.id) AS knowledge_return_count,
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
    relationCount: row.relation_count,
    inheritedRecordCount: row.inherited_record_count,
    knowledgeReturnCount: row.knowledge_return_count,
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
       WHERE evidence_project.program_id = program.id) AS evidence_count,
      (SELECT COUNT(*)::integer FROM landscape_claims claim WHERE claim.program_id = program.id) AS landscape_count,
      (SELECT COUNT(*)::integer FROM research_opportunities opportunity WHERE opportunity.program_id = program.id) AS opportunity_count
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
      0::integer AS literature_count, 0::integer AS evidence_count,
      0::integer AS landscape_count, 0::integer AS opportunity_count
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
       WHERE evidence_project.program_id = program.id) AS evidence_count,
      (SELECT COUNT(*)::integer FROM landscape_claims claim WHERE claim.program_id = program.id) AS landscape_count,
      (SELECT COUNT(*)::integer FROM research_opportunities opportunity WHERE opportunity.program_id = program.id) AS opportunity_count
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
    if (Number(program.landscape_count) > 0 || Number(program.opportunity_count) > 0) {
      throw new Error("A research program with Landscape or Opportunity records cannot be permanently deleted");
    }
    if (confirmationName !== program.name) {
      throw new Error("Research program name confirmation does not match");
    }

    await client.query("DELETE FROM research_programs WHERE id = $1", [programId]);
    return { deleted: true, programId, name: program.name };
  });
}

async function lockActiveProgram(client, programId) {
  const result = await client.query(
    "SELECT * FROM research_programs WHERE id = $1 FOR UPDATE",
    [programId]
  );
  if (!result.rowCount) throw new Error("Research program not found");
  if (result.rows[0].status !== "active") {
    throw new Error("Archived research programs are read-only");
  }
  return result.rows[0];
}

async function assertEvidenceBelongsToProgram(client, programId, evidenceIds) {
  const uniqueIds = [...new Set(evidenceIds)];
  const result = await client.query(
    `SELECT evidence.id, project.program_id, project.mode
     FROM evidence_records evidence
     JOIN projects project ON project.id = evidence.project_id
     WHERE evidence.id = ANY($1::text[])`,
    [uniqueIds]
  );
  if (result.rowCount !== uniqueIds.length) throw new Error("Evidence record not found");
  if (result.rows.some((row) => row.program_id !== programId)) {
    throw new Error("Landscape Evidence must belong to the same research program");
  }
  if (result.rows.some((row) => row.mode === "public-sandbox")) {
    throw new Error("Public simulation Evidence cannot ground a private Program Landscape");
  }
}

export async function getProgramLandscape(programId) {
  const program = await getProgram(programId);
  const [claimResult, claimLinkResult, opportunityResult, opportunityLinkResult, statusResult, evidenceResult] = await Promise.all([
    query(
      `SELECT claim.*,
        (SELECT COUNT(*)::integer FROM research_opportunities opportunity WHERE opportunity.source_claim_id = claim.id) AS opportunity_count
       FROM landscape_claims claim
       WHERE claim.program_id = $1
       ORDER BY claim.created_at DESC, claim.id`,
      [programId]
    ),
    query(
      `SELECT link.*, evidence.title AS evidence_title, evidence.type AS evidence_type,
        evidence.summary AS evidence_summary, project.id AS evidence_project_id,
        project.name AS evidence_project_name
       FROM landscape_claim_evidence_links link
       JOIN evidence_records evidence ON evidence.id = link.evidence_id
       JOIN projects project ON project.id = evidence.project_id
       WHERE link.program_id = $1
       ORDER BY link.created_at, link.id`,
      [programId]
    ),
    query(
      `SELECT opportunity.*, claim.title AS source_claim_title,
        project.name AS promoted_project_name
       FROM research_opportunities opportunity
       JOIN landscape_claims claim ON claim.id = opportunity.source_claim_id
       LEFT JOIN projects project ON project.id = opportunity.promoted_project_id
       WHERE opportunity.program_id = $1
       ORDER BY
         CASE opportunity.status
           WHEN 'prioritized' THEN 1
           WHEN 'under-review' THEN 2
           WHEN 'draft' THEN 3
           WHEN 'promoted-to-project' THEN 4
           ELSE 5
         END,
         opportunity.updated_at DESC`,
      [programId]
    ),
    query(
      `SELECT link.*, evidence.title AS evidence_title, evidence.type AS evidence_type,
        evidence.summary AS evidence_summary, project.id AS evidence_project_id,
        project.name AS evidence_project_name
       FROM opportunity_evidence_links link
       JOIN evidence_records evidence ON evidence.id = link.evidence_id
       JOIN projects project ON project.id = evidence.project_id
       WHERE link.program_id = $1
       ORDER BY link.created_at, link.id`,
      [programId]
    ),
    query(
      `SELECT * FROM opportunity_status_events
       WHERE program_id = $1 ORDER BY created_at, id`,
      [programId]
    ),
    query(
      `SELECT evidence.id, evidence.title, evidence.summary, evidence.type,
        evidence.confidence, evidence.evidence_basis, evidence.available_to_system_at,
        project.id AS project_id, project.name AS project_name
       FROM evidence_records evidence
       JOIN projects project ON project.id = evidence.project_id
       WHERE project.program_id = $1 AND project.mode <> 'public-sandbox'
       ORDER BY evidence.available_to_system_at DESC, evidence.id`,
      [programId]
    )
  ]);
  const claims = claimResult.rows.map((row) => mapLandscapeClaim(row, claimLinkResult.rows));
  const opportunities = opportunityResult.rows.map(
    (row) => mapOpportunity(row, opportunityLinkResult.rows, statusResult.rows)
  );
  return {
    program: mapProgram(program),
    claims,
    opportunities,
    availableEvidence: evidenceResult.rows.map((row) => ({
      id: row.id,
      title: row.title,
      summary: row.summary,
      type: row.type,
      confidence: Number(row.confidence),
      evidenceBasis: row.evidence_basis,
      availableToSystemAt: iso(row.available_to_system_at),
      projectId: row.project_id,
      projectName: row.project_name
    })),
    metrics: {
      claimCount: claims.length,
      gapCount: claims.filter((claim) => claim.claimType === "gap" && claim.status === "active").length,
      opportunityCount: opportunities.length,
      prioritizedCount: opportunities.filter((opportunity) => opportunity.status === "prioritized").length
    }
  };
}

export async function createLandscapeClaim(programId, claimInput) {
  const claimId = makeId("LCL");
  await withTransaction(async (client) => {
    const program = await lockActiveProgram(client, programId);
    await assertEvidenceBelongsToProgram(
      client,
      programId,
      claimInput.evidenceLinks.map((link) => link.evidenceId)
    );
    await client.query(
      `INSERT INTO landscape_claims (
        id, program_id, claim_type, title, statement, created_by, created_at
      ) VALUES ($1, $2, $3, $4, $5, 'researcher', NOW())`,
      [claimId, programId, claimInput.claimType, claimInput.title, claimInput.statement]
    );
    for (const link of claimInput.evidenceLinks) {
      await client.query(
        `INSERT INTO landscape_claim_evidence_links (
          id, program_id, claim_id, evidence_id, relationship, rationale,
          created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 'researcher', NOW())`,
        [makeId("LCE"), programId, claimId, link.evidenceId, link.relationship, link.rationale]
      );
    }
    await insertProgramEvent(
      client,
      program,
      "landscape-claim-created",
      "Evidence-grounded Landscape claim created",
      `${claimInput.title} was added to the Program Research Landscape.`,
      { claimId, claimType: claimInput.claimType, evidenceCount: claimInput.evidenceLinks.length }
    );
  });
  return getProgramLandscape(programId);
}

export async function createResearchOpportunity(programId, opportunityInput) {
  const opportunityId = makeId("OPP");
  await withTransaction(async (client) => {
    const program = await lockActiveProgram(client, programId);
    const claimResult = await client.query(
      `SELECT * FROM landscape_claims
       WHERE id = $1 AND program_id = $2 FOR SHARE`,
      [opportunityInput.sourceClaimId, programId]
    );
    if (!claimResult.rowCount) throw new Error("Landscape claim not found");
    const claim = claimResult.rows[0];
    if (claim.claim_type !== "gap") {
      throw new Error("Only a Landscape gap can become an Opportunity");
    }
    if (claim.status !== "active") {
      throw new Error("A retired Landscape gap cannot become an Opportunity");
    }
    const links = await client.query(
      `SELECT * FROM landscape_claim_evidence_links
       WHERE claim_id = $1 ORDER BY created_at, id`,
      [claim.id]
    );
    if (!links.rowCount) throw new Error("A Landscape gap requires Evidence before it can become an Opportunity");
    await client.query(
      `INSERT INTO research_opportunities (
        id, program_id, source_claim_id, title, research_question, rationale,
        status, created_by, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, 'draft', 'researcher', NOW(), NOW())`,
      [
        opportunityId,
        programId,
        claim.id,
        opportunityInput.title,
        opportunityInput.researchQuestion,
        opportunityInput.rationale
      ]
    );
    for (const link of links.rows) {
      await client.query(
        `INSERT INTO opportunity_evidence_links (
          id, program_id, opportunity_id, evidence_id, relationship, rationale, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
        [
          makeId("OEL"),
          programId,
          opportunityId,
          link.evidence_id,
          link.relationship,
          `Inherited by reference from Landscape gap: ${link.rationale}`
        ]
      );
    }
    await client.query(
      `INSERT INTO opportunity_status_events (
        id, program_id, opportunity_id, previous_status, status, note
      ) VALUES ($1, $2, $3, NULL, 'draft', $4)`,
      [makeId("OSE"), programId, opportunityId, "Created from an Evidence-grounded Landscape gap."]
    );
    await insertProgramEvent(
      client,
      program,
      "opportunity-created",
      "Opportunity added to backlog",
      `${opportunityInput.title} was created from ${claim.title}.`,
      { opportunityId, sourceClaimId: claim.id, status: "draft" }
    );
  });
  return getProgramLandscape(programId);
}

export async function changeResearchOpportunityStatus(programId, opportunityId, statusInput) {
  await withTransaction(async (client) => {
    const program = await lockActiveProgram(client, programId);
    const result = await client.query(
      `SELECT * FROM research_opportunities
       WHERE id = $1 AND program_id = $2 FOR UPDATE`,
      [opportunityId, programId]
    );
    if (!result.rowCount) throw new Error("Research opportunity not found");
    const opportunity = result.rows[0];
    assertOpportunityTransition(opportunity.status, statusInput.status);
    await client.query(
      `UPDATE research_opportunities SET status = $3, updated_at = NOW()
       WHERE id = $1 AND program_id = $2`,
      [opportunityId, programId, statusInput.status]
    );
    await client.query(
      `INSERT INTO opportunity_status_events (
        id, program_id, opportunity_id, previous_status, status, note
      ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        makeId("OSE"),
        programId,
        opportunityId,
        opportunity.status,
        statusInput.status,
        statusInput.note || "Researcher confirmed the backlog status transition."
      ]
    );
    await insertProgramEvent(
      client,
      program,
      "opportunity-status-changed",
      "Opportunity review status changed",
      `${opportunity.title} moved from ${opportunity.status} to ${statusInput.status}.`,
      { opportunityId, previousStatus: opportunity.status, status: statusInput.status }
    );
  });
  return getProgramLandscape(programId);
}

export async function promoteResearchOpportunity(programId, opportunityId, promotionInput) {
  let projectId;
  await withTransaction(async (client) => {
    const program = await lockActiveProgram(client, programId);
    const result = await client.query(
      `SELECT opportunity.*, claim.title AS source_claim_title,
        claim.statement AS source_claim_statement
       FROM research_opportunities opportunity
       JOIN landscape_claims claim ON claim.id = opportunity.source_claim_id
       WHERE opportunity.id = $1 AND opportunity.program_id = $2
       FOR UPDATE OF opportunity`,
      [opportunityId, programId]
    );
    if (!result.rowCount) throw new Error("Research opportunity not found");
    const opportunity = result.rows[0];
    if (opportunity.status !== "prioritized") {
      throw new Error("Prioritize the Opportunity before creating a Project");
    }
    if (promotionInput.confirmationTitle !== opportunity.title) {
      throw new Error("Opportunity title confirmation does not match");
    }
    projectId = makeId("PRJ");
    const createdAt = new Date();
    const project = {
      id: projectId,
      ...promotionInput,
      programId,
      subtitle: "Private project promoted from Opportunity Backlog",
      mode: "private-research",
      privacy: "Private | Local PostgreSQL",
      cycle: 0
    };
    delete project.confirmationTitle;
    await insertProject(client, project, { createdAt, updatedAt: createdAt });
    await client.query(
      `INSERT INTO research_workspaces (
        project_id, meta, hypotheses, candidates, experiments, revision
      ) VALUES ($1, $2::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 0)`,
      [projectId, JSON.stringify({
        schemaVersion: "0.6.0",
        fixture: false,
        origin: { type: "research-opportunity", opportunityId },
        warning: "Private project data is stored in local PostgreSQL. The origin snapshot is immutable; no AI agent or external service is connected."
      })]
    );
    const evidenceResult = await client.query(
      `SELECT link.evidence_id, link.relationship, link.rationale,
        evidence.title AS evidence_title, evidence.project_id AS evidence_project_id
       FROM opportunity_evidence_links link
       JOIN evidence_records evidence ON evidence.id = link.evidence_id
       WHERE link.opportunity_id = $1 ORDER BY link.created_at, link.id`,
      [opportunityId]
    );
    const originSnapshot = buildOpportunityOriginSnapshot({
      promotedAt: createdAt,
      opportunity: {
        id: opportunity.id,
        title: opportunity.title,
        researchQuestion: opportunity.research_question,
        rationale: opportunity.rationale,
        sourceClaimId: opportunity.source_claim_id,
        sourceClaimTitle: opportunity.source_claim_title,
        sourceClaimStatement: opportunity.source_claim_statement
      },
      evidenceLinks: evidenceResult.rows.map((link) => ({
        evidenceId: link.evidence_id,
        evidenceTitle: link.evidence_title,
        evidenceProjectId: link.evidence_project_id,
        relationship: link.relationship,
        rationale: link.rationale
      })),
      project
    });
    await client.query(
      `INSERT INTO opportunity_project_promotions (
        id, program_id, opportunity_id, project_id, origin_snapshot, created_at
      ) VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [makeId("OPR"), programId, opportunityId, projectId, JSON.stringify(originSnapshot), createdAt]
    );
    await client.query(
      `UPDATE research_opportunities
       SET status = 'promoted-to-project', promoted_project_id = $3, updated_at = $4
       WHERE id = $1 AND program_id = $2`,
      [opportunityId, programId, projectId, createdAt]
    );
    await client.query(
      `INSERT INTO opportunity_status_events (
        id, program_id, opportunity_id, previous_status, status, note, created_at
      ) VALUES ($1, $2, $3, 'prioritized', 'promoted-to-project', $4, $5)`,
      [makeId("OSE"), programId, opportunityId, `Created Project ${project.name}.`, createdAt]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: 0,
      timestamp: createdAt,
      type: "project-created-from-opportunity",
      title: "Project created from prioritized Opportunity",
      detail: `${project.name} preserves an immutable origin snapshot from ${opportunity.title}.`,
      entityType: "project",
      entityId: projectId,
      actorType: "researcher",
      payload: { opportunityId, sourceClaimId: opportunity.source_claim_id }
    });
    await insertProgramEvent(
      client,
      program,
      "opportunity-promoted",
      "Prioritized Opportunity created a Project",
      `${opportunity.title} created ${project.name} after researcher confirmation.`,
      { opportunityId, projectId }
    );
  });
  return {
    landscape: await getProgramLandscape(programId),
    project: (await loadState(projectId)).project
  };
}

async function assertNoProjectRelationCycle(client, relation) {
  if (relation.relationKind === "parallel") return;
  const result = await client.query(
    `WITH RECURSIVE downstream(project_id) AS (
       SELECT right_project_id
       FROM project_relations
       WHERE program_id = $1 AND relation_kind = $2 AND status = 'active'
         AND left_project_id = $3
       UNION
       SELECT relation.right_project_id
       FROM project_relations relation
       JOIN downstream current ON relation.left_project_id = current.project_id
       WHERE relation.program_id = $1 AND relation.relation_kind = $2
         AND relation.status = 'active'
     )
     SELECT 1 FROM downstream WHERE project_id = $4 LIMIT 1`,
    [
      relation.programId,
      relation.relationKind,
      relation.rightProjectId,
      relation.leftProjectId
    ]
  );
  if (result.rowCount) {
    throw new Error("This project relationship would create a directional cycle");
  }
}

async function insertInheritedRecord(client, {
  programId,
  relationId,
  sourceProjectId,
  targetProjectId,
  record,
  rationale
}) {
  let sourceVersion = null;
  let found;
  if (record.recordType === "evidence") {
    found = await client.query(
      "SELECT 1 FROM evidence_records WHERE project_id = $1 AND id = $2",
      [sourceProjectId, record.recordId]
    );
  } else if (record.recordType === "hypothesis") {
    sourceVersion = record.sourceVersion;
    found = await client.query(
      `SELECT 1 FROM hypothesis_versions
       WHERE project_id = $1 AND hypothesis_id = $2 AND version = $3`,
      [sourceProjectId, record.recordId, sourceVersion]
    );
  } else {
    found = await client.query(
      "SELECT 1 FROM reaction_records WHERE project_id = $1 AND id = $2",
      [sourceProjectId, record.recordId]
    );
  }
  if (!found.rowCount) throw new Error("Inherited source record not found in the related project");

  await client.query(
    `INSERT INTO project_inherited_records (
      id, program_id, relation_id, source_project_id, target_project_id,
      record_type, record_id, source_version, rationale, created_by, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'researcher', NOW())`,
    [
      makeId("INH"),
      programId,
      relationId,
      sourceProjectId,
      targetProjectId,
      record.recordType,
      record.recordId,
      sourceVersion,
      rationale
    ]
  );
}

export async function getProjectConnections(projectId) {
  const projectResult = await query(
    `SELECT project.*, program.name AS program_name, program.status AS program_status
     FROM projects project
     JOIN research_programs program ON program.id = project.program_id
     WHERE project.id = $1`,
    [projectId]
  );
  if (!projectResult.rowCount) throw new Error("Research project not found");
  const project = projectResult.rows[0];

  const [
    relationResult,
    inheritedResult,
    candidateProjectResult,
    availableRecordResult,
    returnResult,
    resultEvidenceResult,
    claimTargetResult,
    opportunityTargetResult
  ] = await Promise.all([
    query(
      `SELECT relation.*,
        left_project.name AS left_project_name, left_project.status AS left_project_status,
        right_project.name AS right_project_name, right_project.status AS right_project_status
       FROM project_relations relation
       JOIN projects left_project ON left_project.id = relation.left_project_id
       JOIN projects right_project ON right_project.id = relation.right_project_id
       WHERE relation.left_project_id = $1 OR relation.right_project_id = $1
       ORDER BY (relation.status = 'active') DESC, relation.created_at DESC`,
      [projectId]
    ),
    query(
      `SELECT inherited.*, source_project.name AS source_project_name,
        COALESCE(evidence.title, hypothesis_version.title, reaction.title) AS record_title,
        COALESCE(evidence.summary, hypothesis_version.statement, reaction.notes, '') AS record_summary,
        COALESCE(hypothesis_version.status, reaction.outcome, evidence.type) AS record_status
       FROM project_inherited_records inherited
       JOIN projects source_project ON source_project.id = inherited.source_project_id
       LEFT JOIN evidence_records evidence
         ON inherited.record_type = 'evidence' AND evidence.id = inherited.record_id
       LEFT JOIN hypothesis_versions hypothesis_version
         ON inherited.record_type = 'hypothesis'
        AND hypothesis_version.hypothesis_id = inherited.record_id
        AND hypothesis_version.version = inherited.source_version
       LEFT JOIN reaction_records reaction
         ON inherited.record_type = 'reaction' AND reaction.id = inherited.record_id
       WHERE inherited.target_project_id = $1
       ORDER BY inherited.created_at DESC, inherited.id`,
      [projectId]
    ),
    query(
      `SELECT candidate.id, candidate.name, candidate.status, candidate.updated_at,
        (SELECT COUNT(*)::integer FROM evidence_records evidence WHERE evidence.project_id = candidate.id) AS evidence_count,
        (SELECT COUNT(*)::integer FROM hypotheses hypothesis WHERE hypothesis.project_id = candidate.id) AS hypothesis_count,
        (SELECT COUNT(*)::integer FROM reaction_records reaction WHERE reaction.project_id = candidate.id) AS reaction_count,
        EXISTS (
          SELECT 1 FROM project_relations relation
          WHERE relation.status = 'active'
            AND ((relation.left_project_id = $1 AND relation.right_project_id = candidate.id)
              OR (relation.right_project_id = $1 AND relation.left_project_id = candidate.id))
        ) AS already_connected
       FROM projects candidate
       WHERE candidate.program_id = $2 AND candidate.id <> $1
         AND candidate.mode <> 'public-sandbox' AND candidate.status = 'active'
       ORDER BY candidate.updated_at DESC, candidate.name`,
      [projectId, project.program_id]
    ),
    query(
      `SELECT source.source_project_id, source.record_type, source.record_id,
        source.title, source.summary, source.status, source.source_version
       FROM (
         SELECT evidence.project_id AS source_project_id, 'evidence'::text AS record_type, evidence.id AS record_id,
           evidence.title, evidence.summary, evidence.type AS status, NULL::integer AS source_version,
           evidence.available_to_system_at AS sort_time
         FROM evidence_records evidence
         JOIN projects source_project ON source_project.id = evidence.project_id
         WHERE source_project.program_id = $2 AND source_project.id <> $1
           AND source_project.mode <> 'public-sandbox'
         UNION ALL
         SELECT hypothesis.project_id AS source_project_id, 'hypothesis', hypothesis.id, hypothesis.title,
           hypothesis.statement, hypothesis.status, hypothesis.current_version, hypothesis.updated_at
         FROM hypotheses hypothesis
         JOIN projects source_project ON source_project.id = hypothesis.project_id
         WHERE source_project.program_id = $2 AND source_project.id <> $1
           AND source_project.mode <> 'public-sandbox'
         UNION ALL
         SELECT reaction.project_id AS source_project_id, 'reaction', reaction.id, reaction.title,
           reaction.notes, reaction.outcome, NULL::integer, reaction.available_to_system_at
         FROM reaction_records reaction
         JOIN projects source_project ON source_project.id = reaction.project_id
         WHERE source_project.program_id = $2 AND source_project.id <> $1
           AND source_project.mode <> 'public-sandbox'
       ) source
       WHERE NOT EXISTS (
         SELECT 1 FROM project_inherited_records inherited
         WHERE inherited.target_project_id = $1
           AND inherited.record_type = source.record_type
           AND inherited.record_id = source.record_id
       )
       ORDER BY source.source_project_id, source.record_type, source.sort_time DESC`,
      [projectId, project.program_id]
    ),
    query(
      `SELECT returned.*, project.name AS project_name, evidence.title AS evidence_title,
        COALESCE(claim.title, opportunity.title, program.name) AS target_title
       FROM program_knowledge_returns returned
       JOIN projects project ON project.id = returned.project_id
       JOIN evidence_records evidence ON evidence.id = returned.evidence_id
       JOIN research_programs program ON program.id = returned.program_id
       LEFT JOIN landscape_claims claim
         ON returned.target_type = 'landscape-claim' AND claim.id = returned.target_id
       LEFT JOIN research_opportunities opportunity
         ON returned.target_type = 'opportunity' AND opportunity.id = returned.target_id
       WHERE returned.project_id = $1
       ORDER BY returned.created_at DESC, returned.id`,
      [projectId]
    ),
    query(
      `SELECT id, title, summary, type, source_type, observed_at, available_to_system_at
       FROM evidence_records
       WHERE project_id = $1 AND evidence_basis = 'observed' AND type <> 'literature'
         AND NOT EXISTS (
           SELECT 1 FROM program_knowledge_returns returned
           WHERE returned.evidence_id = evidence_records.id
         )
       ORDER BY available_to_system_at DESC, id`,
      [projectId]
    ),
    query(
      `SELECT id, title, claim_type, status
       FROM landscape_claims
       WHERE program_id = $1 AND status = 'active'
       ORDER BY created_at DESC, id`,
      [project.program_id]
    ),
    query(
      `SELECT id, title, status
       FROM research_opportunities
       WHERE program_id = $1 AND status IN ('draft', 'under-review', 'prioritized')
       ORDER BY updated_at DESC, id`,
      [project.program_id]
    )
  ]);

  const relations = relationResult.rows.map((row) => mapProjectRelation(row, projectId));
  const inheritedRecords = inheritedResult.rows.map(mapInheritedRecord);
  const knowledgeReturns = returnResult.rows.map(mapKnowledgeReturn);
  return {
    project: mapProject(project),
    editable: project.status === "active"
      && project.mode !== "public-sandbox"
      && project.program_status === "active",
    relations,
    inheritedRecords,
    availableProjects: candidateProjectResult.rows.map((row) => ({
      id: row.id,
      name: row.name,
      status: row.status,
      evidenceCount: Number(row.evidence_count),
      hypothesisCount: Number(row.hypothesis_count),
      reactionCount: Number(row.reaction_count),
      alreadyConnected: row.already_connected,
      updatedAt: iso(row.updated_at)
    })),
    availableRecords: availableRecordResult.rows.map((row) => ({
      sourceProjectId: row.source_project_id,
      recordType: row.record_type,
      recordId: row.record_id,
      sourceVersion: row.source_version == null ? null : Number(row.source_version),
      title: row.title,
      summary: row.summary,
      status: row.status
    })),
    availableResults: resultEvidenceResult.rows.map((row) => ({
      id: row.id,
      title: row.title,
      summary: row.summary,
      type: row.type,
      sourceType: row.source_type,
      observedAt: iso(row.observed_at),
      availableToSystemAt: iso(row.available_to_system_at)
    })),
    knowledgeReturns,
    landscapeTargets: claimTargetResult.rows.map((row) => ({
      id: row.id,
      title: row.title,
      claimType: row.claim_type,
      status: row.status
    })),
    opportunityTargets: opportunityTargetResult.rows.map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status
    })),
    metrics: {
      activeRelations: relations.filter((relation) => relation.status === "active").length,
      inheritedRecords: inheritedRecords.length,
      knowledgeReturns: knowledgeReturns.length
    }
  };
}

export async function createProjectRelation(projectId, relationInput) {
  let relationId;
  await withTransaction(async (client) => {
    const projectsResult = await client.query(
      `SELECT project.*, program.status AS program_status
       FROM projects project
       JOIN research_programs program ON program.id = project.program_id
       WHERE project.id = ANY($1::text[])
       ORDER BY project.id FOR UPDATE OF project`,
      [[projectId, relationInput.relatedProjectId]]
    );
    if (projectsResult.rowCount !== 2) throw new Error("Related project not found");
    const current = projectsResult.rows.find((row) => row.id === projectId);
    const related = projectsResult.rows.find((row) => row.id === relationInput.relatedProjectId);
    if (!current || !related) throw new Error("Related project not found");
    if (current.program_id !== related.program_id) {
      throw new Error("Related projects must belong to the same research program");
    }
    if (current.program_status !== "active") throw new Error("Archived research programs are read-only");
    if (current.status !== "active" || related.status !== "active") {
      throw new Error("Both projects must be active before creating a relationship");
    }
    if (current.mode === "public-sandbox" || related.mode === "public-sandbox") {
      throw new Error("The public simulation sandbox cannot participate in private Project relationships");
    }
    const normalized = {
      ...normalizeProjectRelation(projectId, related.id, relationInput.relationshipType),
      programId: current.program_id
    };
    const existing = await client.query(
      `SELECT 1 FROM project_relations
       WHERE program_id = $1 AND status = 'active'
         AND ((left_project_id = $2 AND right_project_id = $3)
           OR (left_project_id = $3 AND right_project_id = $2))`,
      [current.program_id, projectId, related.id]
    );
    if (existing.rowCount) throw new Error("These projects already have an active relationship");
    await assertNoProjectRelationCycle(client, normalized);
    relationId = makeId("REL");
    await client.query(
      `INSERT INTO project_relations (
        id, program_id, left_project_id, right_project_id, relation_kind,
        status, created_by, created_at
      ) VALUES ($1, $2, $3, $4, $5, 'active', 'researcher', NOW())`,
      [
        relationId,
        current.program_id,
        normalized.leftProjectId,
        normalized.rightProjectId,
        normalized.relationKind
      ]
    );
    for (const record of relationInput.inheritedRecords) {
      await insertInheritedRecord(client, {
        programId: current.program_id,
        relationId,
        sourceProjectId: related.id,
        targetProjectId: current.id,
        record,
        rationale: relationInput.inheritanceRationale
      });
    }
    const detail = `${current.name} was connected to ${related.name} as ${relationInput.relationshipType}.`;
    for (const project of [current, related]) {
      await insertAuditEvent(client, project.id, {
        id: makeId("EVT"),
        cycle: project.cycle,
        timestamp: new Date(),
        type: "project-relation-created",
        title: "Project relationship recorded",
        detail,
        entityType: "project-relation",
        entityId: relationId,
        actorType: "researcher",
        payload: {
          currentProjectId: current.id,
          relatedProjectId: related.id,
          relationshipType: relationInput.relationshipType,
          inheritedRecordCount: relationInput.inheritedRecords.length
        }
      });
    }
    await client.query(
      "UPDATE projects SET updated_at = NOW() WHERE id = ANY($1::text[])",
      [[current.id, related.id]]
    );
  });
  return getProjectConnections(projectId);
}

export async function endProjectRelation(projectId, relationId, endInput) {
  await withTransaction(async (client) => {
    const relationResult = await client.query(
      `SELECT relation.*, left_project.name AS left_project_name,
        left_project.cycle AS left_project_cycle,
        right_project.name AS right_project_name, right_project.cycle AS right_project_cycle
       FROM project_relations relation
       JOIN projects left_project ON left_project.id = relation.left_project_id
       JOIN projects right_project ON right_project.id = relation.right_project_id
       WHERE relation.id = $1 FOR UPDATE OF relation`,
      [relationId]
    );
    if (!relationResult.rowCount) throw new Error("Project relationship not found");
    const relation = relationResult.rows[0];
    if (![relation.left_project_id, relation.right_project_id].includes(projectId)) {
      throw new Error("Project relationship not found");
    }
    if (relation.status !== "active") throw new Error("Project relationship is already ended");
    await client.query(
      `UPDATE project_relations
       SET status = 'ended', ended_by = 'researcher', ended_at = NOW(), end_reason = $2
       WHERE id = $1`,
      [relationId, endInput.reason]
    );
    for (const project of [
      { id: relation.left_project_id, name: relation.left_project_name, cycle: relation.left_project_cycle },
      { id: relation.right_project_id, name: relation.right_project_name, cycle: relation.right_project_cycle }
    ]) {
      await insertAuditEvent(client, project.id, {
        id: makeId("EVT"),
        cycle: project.cycle,
        timestamp: new Date(),
        type: "project-relation-ended",
        title: "Project relationship ended",
        detail: `${relation.left_project_name} and ${relation.right_project_name} are no longer actively connected. ${endInput.reason}`,
        entityType: "project-relation",
        entityId: relationId,
        actorType: "researcher",
        payload: { reason: endInput.reason }
      });
    }
  });
  return getProjectConnections(projectId);
}

export async function createProgramKnowledgeReturn(projectId, returnInput) {
  await withTransaction(async (client) => {
    const projectResult = await client.query(
      `SELECT project.*, program.status AS program_status, program.name AS program_name
       FROM projects project
       JOIN research_programs program ON program.id = project.program_id
       WHERE project.id = $1 FOR UPDATE OF project`,
      [projectId]
    );
    if (!projectResult.rowCount) throw new Error("Research project not found");
    const project = projectResult.rows[0];
    if (project.status !== "active" || project.program_status !== "active") {
      throw new Error("Restore the Project and Program before returning knowledge");
    }
    if (project.mode === "public-sandbox") {
      throw new Error("Public simulation results cannot return to a private research Program");
    }
    const evidenceResult = await client.query(
      `SELECT * FROM evidence_records
       WHERE id = $1 AND project_id = $2 FOR SHARE`,
      [returnInput.evidenceId, projectId]
    );
    if (!evidenceResult.rowCount) throw new Error("Evidence record not found");
    const evidence = evidenceResult.rows[0];
    if (evidence.evidence_basis !== "observed" || evidence.type === "literature") {
      throw new Error("Knowledge returns require observed non-literature Evidence");
    }

    let targetTitle = project.program_name;
    if (returnInput.targetType === "landscape-claim") {
      const target = await client.query(
        "SELECT * FROM landscape_claims WHERE id = $1 AND program_id = $2 FOR UPDATE",
        [returnInput.targetId, project.program_id]
      );
      if (!target.rowCount) throw new Error("Landscape claim not found");
      targetTitle = target.rows[0].title;
      if (returnInput.action === "retire-claim") {
        if (target.rows[0].status !== "active") throw new Error("Landscape claim is already retired");
        await client.query(
          "UPDATE landscape_claims SET status = 'retired', retired_at = NOW() WHERE id = $1",
          [returnInput.targetId]
        );
      }
    }
    if (returnInput.targetType === "opportunity") {
      const target = await client.query(
        "SELECT * FROM research_opportunities WHERE id = $1 AND program_id = $2 FOR UPDATE",
        [returnInput.targetId, project.program_id]
      );
      if (!target.rowCount) throw new Error("Research opportunity not found");
      targetTitle = target.rows[0].title;
      if (returnInput.action === "close-opportunity") {
        assertOpportunityTransition(target.rows[0].status, "closed");
        await client.query(
          `UPDATE research_opportunities SET status = 'closed', updated_at = NOW()
           WHERE id = $1`,
          [returnInput.targetId]
        );
        await client.query(
          `INSERT INTO opportunity_status_events (
            id, program_id, opportunity_id, previous_status, status, note,
            created_by, created_at
          ) VALUES ($1, $2, $3, $4, 'closed', $5, 'researcher', NOW())`,
          [
            makeId("OSE"),
            project.program_id,
            returnInput.targetId,
            target.rows[0].status,
            `Closed by approved knowledge return: ${returnInput.title}`
          ]
        );
      }
    }

    const returnId = makeId("KRT");
    await client.query(
      `INSERT INTO program_knowledge_returns (
        id, program_id, project_id, evidence_id, target_type, target_id,
        action, title, summary, created_by, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'researcher', NOW())`,
      [
        returnId,
        project.program_id,
        projectId,
        returnInput.evidenceId,
        returnInput.targetType,
        returnInput.targetId,
        returnInput.action,
        returnInput.title,
        returnInput.summary
      ]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: new Date(),
      type: "knowledge-returned-to-program",
      title: "Approved result returned to the Program",
      detail: `${returnInput.title} was returned to ${targetTitle} without changing the source Evidence.`,
      entityType: "knowledge-return",
      entityId: returnId,
      actorType: "researcher",
      payload: {
        evidenceId: returnInput.evidenceId,
        targetType: returnInput.targetType,
        targetId: returnInput.targetId,
        action: returnInput.action
      }
    });
    await insertProgramEvent(
      client,
      { id: project.program_id },
      "project-knowledge-returned",
      "Approved Project result returned to the Program",
      `${project.name} returned ${returnInput.title} to ${targetTitle}.`,
      {
        returnId,
        projectId,
        evidenceId: returnInput.evidenceId,
        targetType: returnInput.targetType,
        targetId: returnInput.targetId,
        action: returnInput.action
      }
    );
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return getProjectConnections(projectId);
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
        (SELECT COUNT(*)::integer
         FROM landscape_claim_evidence_links link
         JOIN evidence_records evidence ON evidence.id = link.evidence_id
         WHERE evidence.project_id = p.id) AS landscape_reference_count,
        (SELECT COUNT(*)::integer
         FROM opportunity_project_promotions promotion
         WHERE promotion.project_id = p.id) AS opportunity_origin_count,
        (SELECT COUNT(*)::integer FROM project_relations relation
         WHERE relation.status = 'active'
           AND (relation.left_project_id = p.id OR relation.right_project_id = p.id)) AS active_relation_count,
        (SELECT COUNT(*)::integer FROM project_inherited_records inherited
         WHERE inherited.source_project_id = p.id OR inherited.target_project_id = p.id) AS inheritance_reference_count,
        (SELECT COUNT(*)::integer FROM program_knowledge_returns returned
         WHERE returned.project_id = p.id) AS knowledge_return_count,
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
    if (Number(project.landscape_reference_count) > 0) {
      throw new Error("This project cannot be deleted because Program Landscape claims reference its Evidence");
    }
    if (Number(project.opportunity_origin_count) > 0) {
      throw new Error("This project cannot be deleted because its Opportunity origin snapshot is part of Program provenance");
    }
    if (Number(project.active_relation_count) > 0) {
      throw new Error("End active Project relationships before permanently deleting this project");
    }
    if (Number(project.inheritance_reference_count) > 0) {
      throw new Error("This project cannot be deleted because inherited record references preserve its provenance");
    }
    if (Number(project.knowledge_return_count) > 0) {
      throw new Error("This project cannot be deleted because approved results were returned to its Program");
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

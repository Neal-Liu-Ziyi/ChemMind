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
  assessBaselineModelReadiness,
  buildModelingDatasetPreview,
  trainBaselineModel
} from "@auto-r/modeling";
import { encodeReaction, auditReactionElementSources } from "@auto-r/chemistry";
import {registerApprovedProposalExperiment} from '@auto-r/research-core';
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
    researchMode: row.research_mode || null,
    researchBriefStatus: row.research_brief_status || null,
    researchBriefVersion: row.research_brief_version == null
      ? null
      : Number(row.research_brief_version),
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
    evidenceSourceLocator: row.evidence_source_locator,
    evidenceProjectId: row.evidence_project_id,
    evidenceProjectName: row.evidence_project_name,
    relationship: row.relationship,
    rationale: row.rationale,
    createdAt: iso(row.created_at)
  };
}

function mapLandscapeClaim(row, evidenceLinks = []) {
  const dependencyCount = Number(row.opportunity_count || 0)
    + Number(row.knowledge_return_count || 0);
  return {
    id: row.id,
    programId: row.program_id,
    claimType: row.claim_type,
    title: row.title,
    statement: row.statement,
    status: row.status,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at || row.created_at),
    currentVersion: Number(row.current_version || 1),
    retiredAt: row.retired_at ? iso(row.retired_at) : null,
    evidenceLinks: evidenceLinks
      .filter((link) => link.claim_id === row.id)
      .map(mapLandscapeEvidenceLink),
    opportunityCount: Number(row.opportunity_count || 0),
    knowledgeReturnCount: Number(row.knowledge_return_count || 0),
    dependencyCount,
    canDelete: dependencyCount === 0
  };
}

function mapOpportunity(row, evidenceLinks = [], statusEvents = []) {
  return {
    id: row.id,
    programId: row.program_id,
    sourceClaimId: row.source_claim_id,
    sourceClaimTitle: row.source_claim_title_snapshot || row.source_claim_title,
    sourceClaimStatement: row.source_claim_statement_snapshot || row.source_claim_statement,
    title: row.title,
    researchQuestion: row.research_question,
    rationale: row.rationale,
    status: row.status,
    promotedProjectId: row.promoted_project_id,
    promotedProjectName: row.promoted_project_name,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    currentVersion: Number(row.current_version || 1),
    knowledgeReturnCount: Number(row.knowledge_return_count || 0),
    canDelete: row.status === "draft" && Number(row.knowledge_return_count || 0) === 0,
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
  const referenceUsage = {
    hypotheses: Number(row.hypothesis_reference_count || 0),
    reactions: Number(row.reaction_reference_count || 0),
    landscapeClaims: Number(row.landscape_reference_count || 0),
    opportunities: Number(row.opportunity_reference_count || 0),
    inheritedProjects: Number(row.inheritance_reference_count || 0),
    knowledgeReturns: Number(row.knowledge_return_reference_count || 0),
    candidates: Number(row.candidate_reference_count || 0),
    experimentPlans: Number(row.experiment_plan_reference_count || 0),
    modelingDatasets: Number(row.modeling_dataset_reference_count || 0)
  };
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
    confidence: row.confidence == null ? null : Number(row.confidence),
    supersededByEvidenceId: row.superseded_by || null,
    immutable: row.immutable,
    observedAt: iso(row.observed_at),
    recordedAt: iso(row.recorded_at),
    availableToSystemAt: iso(row.available_to_system_at),
    linkedHypotheses: row.linked_hypotheses,
    createdBy: row.created_by,
    referenceUsage: {
      ...referenceUsage,
      total: Object.values(referenceUsage).reduce((sum, count) => sum + count, 0)
    }
  };
}

const evidenceReferenceUsageSelect = `
  (SELECT COUNT(*)::integer FROM research_proposal_reviews reference
   WHERE reference.project_id=evidence.project_id AND EXISTS(
     SELECT 1 FROM jsonb_array_elements(reference.records->'evidence') item
     WHERE item->>'recordId'=evidence.id)) AS experiment_plan_reference_count,
  (SELECT superseded_by FROM superseded_measurement_evidence s WHERE s.evidence_id=evidence.id LIMIT 1) AS superseded_by,
  (SELECT COUNT(*)::integer
   FROM hypothesis_evidence_links reference
   WHERE reference.evidence_id = evidence.id) AS hypothesis_reference_count,
  (SELECT COUNT(*)::integer
   FROM reaction_records reference
   WHERE reference.source_evidence_id = evidence.id) AS reaction_reference_count,
  (SELECT COUNT(*)::integer
   FROM landscape_claim_evidence_links reference
   WHERE reference.evidence_id = evidence.id) AS landscape_reference_count,
  (SELECT COUNT(*)::integer
   FROM opportunity_evidence_links reference
   WHERE reference.evidence_id = evidence.id) AS opportunity_reference_count,
  (SELECT COUNT(*)::integer
   FROM project_inherited_records reference
   WHERE reference.record_type = 'evidence' AND reference.record_id = evidence.id) AS inheritance_reference_count,
  (SELECT COUNT(*)::integer
   FROM program_knowledge_returns reference
   WHERE reference.evidence_id = evidence.id) AS knowledge_return_reference_count,
  (SELECT COUNT(*)::integer
   FROM research_workspaces workspace
   CROSS JOIN LATERAL jsonb_array_elements(workspace.candidates) candidate
   WHERE workspace.project_id = evidence.project_id
     AND COALESCE(candidate->'sources', '[]'::jsonb) ? evidence.id) AS candidate_reference_count,
  (SELECT COUNT(*)::integer
   FROM modeling_dataset_rows reference
   WHERE reference.source_evidence_id = evidence.id) AS modeling_dataset_reference_count`;

function evidenceReferenceError(evidence) {
  const usage = mapEvidence(evidence).referenceUsage;
  const labels = {
    hypotheses: "Hypotheses",
    reactions: "Reactions",
    landscapeClaims: "Landscape claims",
    opportunities: "Opportunities",
    inheritedProjects: "Project inheritances",
    knowledgeReturns: "Knowledge returns",
    candidates: "Experiment candidates",
    experimentPlans: "Research experiment plans",
    modelingDatasets: "Modeling dataset rows"
  };
  const references = Object.entries(usage)
    .filter(([key, count]) => key !== "total" && count > 0)
    .map(([key, count]) => `${count} ${labels[key]}`);
  const error = new Error(
    `This Evidence cannot be deleted because it is used by ${references.join(", ")}.`
  );
  error.code = "EVIDENCE_REFERENCED";
  error.details = { referenceUsage: usage };
  return error;
}

const numericOrNull = (value) => value == null ? null : Number(value);

function mapReaction(row, allComponents = [], allReactionEncodings = [], allComponentEncodings = []) {
  const reactionEncoding = allReactionEncodings.find(
    (encoding) => encoding.reaction_id === row.id
  );
  const components = allComponents
    .filter((component) => component.reaction_id === row.id)
    .map((component) => {
      const encoding = allComponentEncodings.find(
        (candidate) => candidate.component_id === component.id
      );
      return {
        id: component.id,
        role: component.role,
        name: component.name,
        smiles: component.smiles,
        amountValue: numericOrNull(component.amount_value),
        amountUnit: component.amount_unit,
        equivalents: numericOrNull(component.equivalents),
        position: component.position,
        sourceStructureStatus: component.structure_status,
        structureStatus: encoding?.status || (component.smiles ? "unvalidated" : "not_provided"),
        canonicalSmiles: encoding?.canonical_smiles || "",
        descriptors: encoding?.descriptors || {},
        morganFingerprint: encoding?.morgan_fingerprint || "",
        fingerprintRadius: encoding ? Number(encoding.fingerprint_radius) : null,
        fingerprintBits: encoding ? Number(encoding.fingerprint_bits) : null,
        encodingError: encoding?.error_message || ""
      };
    });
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
    encodingStatus: reactionEncoding?.status || "unvalidated",
    canonicalReactionSmiles: reactionEncoding?.canonical_reaction_smiles || "",
    encodingToolkit: reactionEncoding?.toolkit || "",
    encodingToolkitVersion: reactionEncoding?.toolkit_version || "",
    encodingProfile: reactionEncoding?.encoding_profile || "",
    encodingError: reactionEncoding?.error_summary || "",
    encodedAt: reactionEncoding?.created_at ? iso(reactionEncoding.created_at) : null,
    components,
    observedAt: iso(row.observed_at),
    recordedAt: iso(row.recorded_at),
    availableToSystemAt: iso(row.available_to_system_at),
    createdBy: row.created_by,
    immutable: row.immutable,
    revisionNumber: Number(row.revision_number || 1),
    supersedesReactionId: row.supersedes_reaction_id || null
  };
}

function mapExperimentResult(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    experimentId: row.experiment_id,
    candidateId: row.candidate_id,
    hypothesisId: row.hypothesis_id,
    evidenceId: row.evidence_id,
    evidenceTitle: row.evidence_title || "",
    reactionId: row.reaction_id,
    reactionTitle: row.reaction_title || "",
    hypothesisOutcome: row.hypothesis_outcome,
    reactionOutcome: row.reaction_outcome,
    informationCutoff: iso(row.information_cutoff),
    modelingDatasetSnapshotId: row.modeling_dataset_snapshot_id,
    modelingDatasetSnapshotName: row.modeling_dataset_snapshot_name || "",
    modelRunId: row.model_run_id,
    modelRunName: row.model_run_name || "",
    observedAt: iso(row.observed_at),
    availableToSystemAt: iso(row.available_to_system_at),
    recordedAt: iso(row.recorded_at),
    submissionKey: row.submission_key,
    summary: row.summary,
    evidenceConfidence: row.evidence_confidence == null ? null : Number(row.evidence_confidence),
    currentVersion: Number(row.current_version || 1),
    researcherConfirmed: row.researcher_confirmed,
    provenance: row.provenance || {},
    createdBy: row.created_by,
    immutable: row.immutable
  };
}

function mapModelingDatasetRow(row) {
  return {
    id: row.id,
    snapshotId: row.snapshot_id,
    projectId: row.project_id,
    sourceReactionId: row.source_reaction_id,
    reactionRevisionNumber: Number(row.reaction_revision_number),
    reactionTitle: row.reaction_title || "",
    sourceEvidenceId: row.source_evidence_id,
    sourceEvidenceTitle: row.source_evidence_title || "",
    reactionObservedAt: iso(row.reaction_observed_at),
    reactionAvailableAt: iso(row.reaction_available_at),
    reactionEncodingId: row.reaction_structure_encoding_id,
    encodingCreatedAt: row.encoding_created_at ? iso(row.encoding_created_at) : null,
    eligibilityStatus: row.eligibility_status,
    exclusionReasons: row.exclusion_reasons || [],
    partition: row.partition,
    groupKey: row.group_key,
    targetValue: row.target_value,
    features: row.features || {},
    provenance: row.provenance || {},
    createdAt: iso(row.created_at)
  };
}

function mapModelingDatasetSnapshot(row, rows = []) {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    schemaVersion: row.schema_version,
    featureProfile: row.feature_profile,
    target: row.target_type,
    informationCutoff: iso(row.information_cutoff),
    splitStrategy: row.split_strategy,
    testFraction: Number(row.test_fraction),
    status: row.status,
    metrics: {
      totalCount: Number(row.total_row_count),
      includedCount: Number(row.included_row_count),
      excludedCount: Number(row.excluded_row_count),
      trainCount: Number(row.train_row_count),
      testCount: Number(row.test_row_count),
      groupCount: Number(row.group_count),
      splitReady: row.split_ready
    },
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    immutable: row.immutable,
    rows
  };
}

function mapBaselineModelRun(row, { includeDetail = false } = {}) {
  return {
    id: row.id,
    projectId: row.project_id,
    snapshotId: row.snapshot_id,
    snapshotName: row.snapshot_name || "",
    name: row.name,
    target: row.target_type,
    status: row.status,
    algorithm: row.algorithm,
    algorithmVersion: row.algorithm_version,
    featureProfile: row.feature_profile,
    evaluationProtocol: row.evaluation_protocol,
    randomSeed: Number(row.random_seed),
    parameters: row.parameters || {},
    readiness: row.readiness || {},
    metrics: row.metrics || {},
    uncertainty: row.uncertainty || {},
    diagnostics: row.diagnostics || {},
    artifact: includeDetail ? (row.artifact || {}) : undefined,
    predictions: includeDetail ? (row.predictions || []) : undefined,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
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
    confidence: row.confidence == null ? null : Number(row.confidence),
    currentVersion: Number(row.current_version),
    versionCount: Number(row.version_count ?? row.current_version),
    supportingEvidence: links
      .filter((link) => !link.superseded_by && link.hypothesis_id === row.id && link.relationship === "supporting")
      .map((link) => link.evidence_id),
    opposingEvidence: links
      .filter((link) => !link.superseded_by && link.hypothesis_id === row.id && link.relationship === "opposing")
      .map((link) => link.evidence_id),
    contextEvidence: links.filter(link=>!link.superseded_by&&link.hypothesis_id===row.id&&link.relationship==='context').map(link=>link.evidence_id),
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
    confidence: row.confidence == null ? null : Number(row.confidence),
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
    supersededByEvidenceId: row.superseded_by || null,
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

function mapProgramEvent(row) {
  return {
    id: row.id,
    programId: row.program_id,
    cycle: null,
    scope: "program",
    timestamp: iso(row.occurred_at),
    occurredAt: iso(row.occurred_at),
    type: row.type,
    title: row.title,
    detail: row.detail,
    entityType: row.payload?.entityType || null,
    entityId: row.payload?.entityId || null,
    actorType: row.actor_type,
    payload: row.payload,
    modelVersion: null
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
    `SELECT * FROM current_hypothesis_evidence_links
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
  if(!process.env.AUTO_R_WORKSPACE_SCHEMA||process.env.AUTO_R_WORKSPACE_SCHEMA==='public')await ensurePublicSandbox();
}

export const ensureRuntimeState = initializeResearchRepository;

export async function listProjects() {
  const result = await query(`
    SELECT
      p.*,
      program.name AS program_name,
      brief.research_mode,
      brief.status AS research_brief_status,
      brief.current_version AS research_brief_version,
      (SELECT COUNT(*)::integer FROM evidence_records e WHERE e.project_id = p.id) AS evidence_count,
      (SELECT COUNT(*)::integer FROM audit_events a WHERE a.project_id = p.id) AS audit_event_count,
      (SELECT COUNT(*)::integer FROM hypotheses h WHERE h.project_id = p.id) AS hypothesis_count,
      (SELECT COUNT(*)::integer
       FROM reaction_records r
       WHERE r.project_id = p.id
         AND NOT EXISTS (
           SELECT 1 FROM reaction_records revision
           WHERE revision.supersedes_reaction_id = r.id
         )) AS reaction_count,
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
    LEFT JOIN research_briefs brief ON brief.project_id = p.id
    LEFT JOIN research_workspaces w ON w.project_id = p.id
    WHERE p.deleted_at IS NULL AND program.deleted_at IS NULL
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
    LEFT JOIN projects project ON project.program_id = program.id AND project.deleted_at IS NULL
    WHERE program.deleted_at IS NULL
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
    if(program.deleted_at)throw new Error('请在回收站中恢复此研究计划。');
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
     WHERE evidence.id = ANY($1::text[]) AND NOT EXISTS (SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=evidence.id)`,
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
        (SELECT COUNT(*)::integer FROM research_opportunities opportunity WHERE opportunity.source_claim_id = claim.id) AS opportunity_count,
        (SELECT COUNT(*)::integer FROM program_knowledge_returns returned
         WHERE returned.target_type = 'landscape-claim' AND returned.target_id = claim.id) AS knowledge_return_count
       FROM landscape_claims claim
       WHERE claim.program_id = $1
       ORDER BY claim.created_at DESC, claim.id`,
      [programId]
    ),
    query(
      `SELECT link.*, evidence.title AS evidence_title, evidence.type AS evidence_type,
        evidence.summary AS evidence_summary, evidence.source_locator AS evidence_source_locator,
        project.id AS evidence_project_id,
        project.name AS evidence_project_name
       FROM landscape_claim_evidence_links link
       JOIN evidence_records evidence ON evidence.id = link.evidence_id
       JOIN projects project ON project.id = evidence.project_id
       WHERE link.program_id = $1
       ORDER BY link.created_at, link.id`,
      [programId]
    ),
    query(
      `SELECT opportunity.*,
        claim.title AS source_claim_title,
        claim.statement AS source_claim_statement,
        (SELECT COUNT(*)::integer FROM program_knowledge_returns returned
         WHERE returned.target_type = 'opportunity' AND returned.target_id = opportunity.id) AS knowledge_return_count,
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
        evidence.summary AS evidence_summary, evidence.source_locator AS evidence_source_locator,
        project.id AS evidence_project_id,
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
        evidence.confidence, evidence.evidence_basis, evidence.source_title,
        evidence.source_locator, evidence.available_to_system_at,
        project.id AS project_id, project.name AS project_name
       FROM evidence_records evidence
       JOIN projects project ON project.id = evidence.project_id
       WHERE project.program_id = $1 AND project.mode <> 'public-sandbox'
         AND NOT EXISTS (SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=evidence.id)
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
      confidence: row.confidence == null ? null : Number(row.confidence),
      evidenceBasis: row.evidence_basis,
      sourceTitle: row.source_title,
      sourceLocator: row.source_locator,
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
    await client.query(
      `INSERT INTO landscape_claim_versions (
        id, program_id, claim_id, version, claim_type, title, statement,
        change_reason, created_by, created_at
      ) VALUES ($1, $2, $3, 1, $4, $5, $6, $7, 'researcher', NOW())`,
      [
        makeId("LCV"),
        programId,
        claimId,
        claimInput.claimType,
        claimInput.title,
        claimInput.statement,
        "Initial Evidence-grounded Landscape claim."
      ]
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

function changedFields(current, next, fields) {
  return Object.entries(fields).reduce((changes, [key, label]) => {
    if (current[key] !== next[key]) {
      changes[key] = { label, before: current[key], after: next[key] };
    }
    return changes;
  }, {});
}

export async function reviseLandscapeClaim(programId, claimId, claimInput) {
  await withTransaction(async (client) => {
    const program = await lockActiveProgram(client, programId);
    const result = await client.query(
      `SELECT claim.*,
        (SELECT COUNT(*)::integer FROM research_opportunities opportunity
         WHERE opportunity.source_claim_id = claim.id) AS opportunity_count
       FROM landscape_claims claim
       WHERE claim.id = $1 AND claim.program_id = $2
       FOR UPDATE OF claim`,
      [claimId, programId]
    );
    if (!result.rowCount) throw new Error("Landscape claim not found");
    const claim = result.rows[0];
    if (claim.status !== "active") {
      throw new Error("Retired Landscape claims cannot be edited");
    }
    if (Number(claim.opportunity_count) > 0 && claim.claim_type !== claimInput.claimType) {
      throw new Error("A Landscape claim with Opportunities cannot change its claim type");
    }
    const changes = changedFields(
      claim,
      {
        claim_type: claimInput.claimType,
        title: claimInput.title,
        statement: claimInput.statement
      },
      { claim_type: "Claim type", title: "Title", statement: "Statement" }
    );
    if (!Object.keys(changes).length) throw new Error("No changes were made to this Landscape claim");
    const nextVersion = Number(claim.current_version || 1) + 1;
    await client.query(
      `UPDATE landscape_claims
       SET claim_type = $3, title = $4, statement = $5,
           current_version = $6, updated_at = NOW()
       WHERE id = $1 AND program_id = $2`,
      [claimId, programId, claimInput.claimType, claimInput.title, claimInput.statement, nextVersion]
    );
    await client.query(
      `INSERT INTO landscape_claim_versions (
        id, program_id, claim_id, version, claim_type, title, statement,
        change_reason, created_by, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'researcher', NOW())`,
      [
        makeId("LCV"), programId, claimId, nextVersion, claimInput.claimType,
        claimInput.title, claimInput.statement, claimInput.changeReason
      ]
    );
    await insertProgramEvent(
      client,
      program,
      "landscape-claim-revised",
      "Landscape claim edited",
      `${claimInput.title} was updated. ${Object.values(changes).map((change) => change.label).join(", ")} changed.`,
      {
        entityType: "landscape-claim",
        entityId: claimId,
        claimId,
        version: nextVersion,
        changeReason: claimInput.changeReason,
        changes
      }
    );
    await client.query("UPDATE research_programs SET updated_at = NOW() WHERE id = $1", [programId]);
  });
  return getProgramLandscape(programId);
}

export async function retireLandscapeClaim(programId, claimId) {
  await withTransaction(async (client) => {
    const program = await lockActiveProgram(client, programId);
    const result = await client.query(
      `SELECT * FROM landscape_claims
       WHERE id = $1 AND program_id = $2 FOR UPDATE`,
      [claimId, programId]
    );
    if (!result.rowCount) throw new Error("Landscape claim not found");
    const claim = result.rows[0];
    if (claim.status !== "active") throw new Error("Landscape claim is already retired");
    await client.query(
      `UPDATE landscape_claims
       SET status = 'retired', retired_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND program_id = $2`,
      [claimId, programId]
    );
    await insertProgramEvent(
      client,
      program,
      "landscape-claim-retired",
      "Landscape claim retired",
      `${claim.title} was retired while its Evidence and downstream references were preserved.`,
      { entityType: "landscape-claim", entityId: claimId, claimId }
    );
  });
  return getProgramLandscape(programId);
}

export async function deleteLandscapeClaim(programId, claimId) {
  await withTransaction(async (client) => {
    const program = await lockActiveProgram(client, programId);
    const result = await client.query(
      `SELECT claim.*,
        (SELECT COUNT(*)::integer FROM research_opportunities opportunity
         WHERE opportunity.source_claim_id = claim.id) AS opportunity_count,
        (SELECT COUNT(*)::integer FROM program_knowledge_returns returned
         WHERE returned.target_type = 'landscape-claim' AND returned.target_id = claim.id) AS knowledge_return_count
       FROM landscape_claims claim
       WHERE claim.id = $1 AND claim.program_id = $2
       FOR UPDATE OF claim`,
      [claimId, programId]
    );
    if (!result.rowCount) throw new Error("Landscape claim not found");
    const claim = result.rows[0];
    const dependencies = Number(claim.opportunity_count) + Number(claim.knowledge_return_count);
    if (dependencies > 0) {
      const error = new Error("This Landscape claim cannot be deleted because downstream research records depend on it. Retire it instead.");
      error.code = "LANDSCAPE_CLAIM_REFERENCED";
      throw error;
    }
    await client.query(
      "SELECT set_config('auto_r.allow_unused_landscape_delete', 'on', TRUE)"
    );
    await client.query("DELETE FROM landscape_claim_evidence_links WHERE claim_id = $1", [claimId]);
    await client.query("DELETE FROM landscape_claim_versions WHERE claim_id = $1", [claimId]);
    await client.query(
      "DELETE FROM landscape_claims WHERE id = $1 AND program_id = $2",
      [claimId, programId]
    );
    await insertProgramEvent(
      client,
      program,
      "landscape-claim-deleted",
      "Unused Landscape claim deleted",
      `${claim.title} was permanently deleted after researcher confirmation because no downstream record depended on it.`,
      {
        entityType: "landscape-claim",
        entityId: claimId,
        claimId,
        researcherConfirmed: true,
        deletedVersionCount: Number(claim.current_version || 1)
      }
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
        id, program_id, source_claim_id, source_claim_title_snapshot,
        source_claim_statement_snapshot, title, research_question, rationale,
        status, created_by, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'draft', 'researcher', NOW(), NOW())`,
      [
        opportunityId,
        programId,
        claim.id,
        claim.title,
        claim.statement,
        opportunityInput.title,
        opportunityInput.researchQuestion,
        opportunityInput.rationale
      ]
    );
    await client.query(
      `INSERT INTO research_opportunity_versions (
        id, program_id, opportunity_id, version, title, research_question,
        rationale, status, change_reason, created_by, created_at
      ) VALUES ($1, $2, $3, 1, $4, $5, $6, 'draft', $7, 'researcher', NOW())`,
      [
        makeId("OPV"),
        programId,
        opportunityId,
        opportunityInput.title,
        opportunityInput.researchQuestion,
        opportunityInput.rationale,
        "Initial Opportunity draft."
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

export async function reviseResearchOpportunity(programId, opportunityId, opportunityInput) {
  await withTransaction(async (client) => {
    const program = await lockActiveProgram(client, programId);
    const result = await client.query(
      `SELECT * FROM research_opportunities
       WHERE id = $1 AND program_id = $2 FOR UPDATE`,
      [opportunityId, programId]
    );
    if (!result.rowCount) throw new Error("Research opportunity not found");
    const opportunity = result.rows[0];
    if (!["draft", "under-review"].includes(opportunity.status)) {
      throw new Error("Only Draft or Under Review Opportunities can be edited");
    }
    const changes = changedFields(
      opportunity,
      {
        title: opportunityInput.title,
        research_question: opportunityInput.researchQuestion,
        rationale: opportunityInput.rationale
      },
      { title: "Title", research_question: "Research question", rationale: "Review rationale" }
    );
    if (!Object.keys(changes).length) throw new Error("No changes were made to this Opportunity");
    const nextVersion = Number(opportunity.current_version || 1) + 1;
    await client.query(
      `UPDATE research_opportunities
       SET title = $3, research_question = $4, rationale = $5,
           status = 'draft', current_version = $6, updated_at = NOW()
       WHERE id = $1 AND program_id = $2`,
      [
        opportunityId, programId, opportunityInput.title,
        opportunityInput.researchQuestion, opportunityInput.rationale, nextVersion
      ]
    );
    await client.query(
      `INSERT INTO research_opportunity_versions (
        id, program_id, opportunity_id, version, title, research_question,
        rationale, status, change_reason, created_by, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft', $8, 'researcher', NOW())`,
      [
        makeId("OPV"), programId, opportunityId, nextVersion, opportunityInput.title,
        opportunityInput.researchQuestion, opportunityInput.rationale,
        opportunityInput.changeReason
      ]
    );
    if (opportunity.status === "under-review") {
      await client.query(
        `INSERT INTO opportunity_status_events (
          id, program_id, opportunity_id, previous_status, status, note
        ) VALUES ($1, $2, $3, 'under-review', 'draft', $4)`,
        [makeId("OSE"), programId, opportunityId, "Content was edited and returned to Draft for review."]
      );
    }
    await insertProgramEvent(
      client,
      program,
      "opportunity-revised",
      "Opportunity edited",
      `${opportunityInput.title} was updated${opportunity.status === "under-review" ? " and returned to Draft" : ""}. ${Object.values(changes).map((change) => change.label).join(", ")} changed.`,
      {
        entityType: "opportunity",
        entityId: opportunityId,
        opportunityId,
        version: nextVersion,
        previousStatus: opportunity.status,
        status: "draft",
        changeReason: opportunityInput.changeReason,
        changes
      }
    );
    await client.query("UPDATE research_programs SET updated_at = NOW() WHERE id = $1", [programId]);
  });
  return getProgramLandscape(programId);
}

export async function deleteResearchOpportunity(programId, opportunityId) {
  await withTransaction(async (client) => {
    const program = await lockActiveProgram(client, programId);
    const result = await client.query(
      `SELECT opportunity.*,
        (SELECT COUNT(*)::integer FROM program_knowledge_returns returned
         WHERE returned.target_type = 'opportunity' AND returned.target_id = opportunity.id) AS knowledge_return_count
       FROM research_opportunities opportunity
       WHERE opportunity.id = $1 AND opportunity.program_id = $2
       FOR UPDATE OF opportunity`,
      [opportunityId, programId]
    );
    if (!result.rowCount) throw new Error("Research opportunity not found");
    const opportunity = result.rows[0];
    if (opportunity.status !== "draft" || Number(opportunity.knowledge_return_count) > 0) {
      const error = new Error("Only a Draft Opportunity with no downstream knowledge return can be deleted. Close this Opportunity instead.");
      error.code = "OPPORTUNITY_REFERENCED";
      throw error;
    }
    await client.query(
      "SELECT set_config('auto_r.allow_draft_opportunity_delete', 'on', TRUE)"
    );
    await client.query("DELETE FROM opportunity_evidence_links WHERE opportunity_id = $1", [opportunityId]);
    await client.query("DELETE FROM opportunity_status_events WHERE opportunity_id = $1", [opportunityId]);
    await client.query("DELETE FROM research_opportunity_versions WHERE opportunity_id = $1", [opportunityId]);
    await client.query(
      "DELETE FROM research_opportunities WHERE id = $1 AND program_id = $2",
      [opportunityId, programId]
    );
    await insertProgramEvent(
      client,
      program,
      "opportunity-deleted",
      "Draft Opportunity deleted",
      `${opportunity.title} was permanently deleted after researcher confirmation while it was still a Draft.`,
      {
        entityType: "opportunity",
        entityId: opportunityId,
        opportunityId,
        researcherConfirmed: true,
        deletedVersionCount: Number(opportunity.current_version || 1)
      }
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
      `SELECT opportunity.*,
        opportunity.source_claim_title_snapshot AS source_claim_title,
        opportunity.source_claim_statement_snapshot AS source_claim_statement
       FROM research_opportunities opportunity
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
        (SELECT COUNT(*)::integer
         FROM reaction_records reaction
         WHERE reaction.project_id = candidate.id
           AND NOT EXISTS (
             SELECT 1 FROM reaction_records revision
             WHERE revision.supersedes_reaction_id = reaction.id
           )) AS reaction_count,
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
           AND NOT EXISTS (
             SELECT 1 FROM reaction_records revision
             WHERE revision.supersedes_reaction_id = reaction.id
           )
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
          "UPDATE landscape_claims SET status = 'retired', retired_at = NOW(), updated_at = NOW() WHERE id = $1",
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
    reactionEncodingResult,
    componentEncodingResult,
    experimentResultResult,
    eventsResult,
    programEventsResult
  ] = await Promise.all([
    query("SELECT * FROM research_workspaces WHERE project_id = $1", [projectId]),
    query(
      `SELECT evidence.*, ${evidenceReferenceUsageSelect}
       FROM evidence_records evidence
       WHERE evidence.project_id = $1
       ORDER BY evidence.available_to_system_at, evidence.recorded_at`,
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
      `SELECT * FROM current_hypothesis_evidence_links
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
         AND NOT EXISTS (
           SELECT 1 FROM reaction_records revision
           WHERE revision.supersedes_reaction_id = r.id
         )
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
      `SELECT DISTINCT ON (reaction_id) *
       FROM reaction_structure_encodings
       WHERE project_id = $1
       ORDER BY reaction_id, created_at DESC, id DESC`,
      [projectId]
    ),
    query(
      `SELECT DISTINCT ON (component_id) *
       FROM component_structure_encodings
       WHERE project_id = $1
       ORDER BY component_id, created_at DESC, id DESC`,
      [projectId]
    ),
    query(
      `SELECT result.*,
        evidence.title AS evidence_title,
        reaction.title AS reaction_title,
        snapshot.name AS modeling_dataset_snapshot_name,
        model.name AS model_run_name
       FROM current_experiment_results result
       JOIN evidence_records evidence
         ON evidence.project_id = result.project_id AND evidence.id = result.evidence_id
       LEFT JOIN reaction_records reaction
         ON reaction.project_id = result.project_id AND reaction.id = result.reaction_id
       LEFT JOIN modeling_dataset_snapshots snapshot
         ON snapshot.project_id = result.project_id
        AND snapshot.id = result.modeling_dataset_snapshot_id
       LEFT JOIN baseline_model_runs model
         ON model.project_id = result.project_id AND model.id = result.model_run_id
       WHERE result.project_id = $1
       ORDER BY result.recorded_at, result.id`,
      [projectId]
    ),
    query(
      "SELECT * FROM audit_events WHERE project_id = $1 ORDER BY occurred_at, id",
      [projectId]
    ),
    query(
      "SELECT * FROM research_program_events WHERE program_id = $1 ORDER BY occurred_at, id",
      [projectResult.rows[0].program_id]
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
  const experimentResults = experimentResultResult.rows.map(mapExperimentResult);
  const resultsByExperiment = new Map(
    experimentResults.map((result) => [result.experimentId, result])
  );

  return {
    meta: { ...workspace.meta, storageRevision: Number(workspace.revision) },
    project: mapProject(projectResult.rows[0]),
    evidence: evidenceResult.rows.filter(row=>!row.superseded_by).map((row) => ({
      ...mapEvidence(row),
      linkedHypotheses: linkedHypotheses.get(row.id) || []
    })),
    supersededEvidence: evidenceResult.rows.filter(row=>row.superseded_by).map(mapEvidence),
    hypotheses: hypothesisResult.rows.map((row) => mapHypothesis(row, linkResult.rows)),
    reactions: reactionResult.rows.map((row) => mapReaction(
      row,
      componentResult.rows,
      reactionEncodingResult.rows,
      componentEncodingResult.rows
    )),
    candidates: workspace.candidates,
    experiments: workspace.experiments.map((experiment) => ({
      ...experiment,
      receipt: resultsByExperiment.get(experiment.id) || null
    })),
    experimentResults,
    events: eventsResult.rows.map(mapEvent),
    programEvents: programEventsResult.rows.map(mapProgramEvent)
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
      || (current.confidence == null ? null : Number(current.confidence)) !== hypothesis.confidence;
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

async function persistResearchState(client, state) {
  const expectedRevision = Number(state.meta?.storageRevision || 0);
  await client.query(
    "UPDATE projects SET cycle = $2, updated_at = NOW() WHERE id = $1",
    [state.project.id, state.project.cycle]
  );
  const nextMeta = { ...state.meta };
  delete nextMeta.storageRevision;
  const experiments = state.experiments.map(({ receipt, ...experiment }) => experiment);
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
      JSON.stringify(experiments),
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
}

export async function saveState(state) {
  await withTransaction(async (client) => persistResearchState(client, state));
  return loadState(state.project.id);
}

function mapProposalExperimentLink(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    proposalCandidateId: row.proposal_candidate_id,
    proposalCandidateVersionId: row.proposal_candidate_version_id,
    experimentId: row.experiment_id,
    researchCandidateId: row.research_candidate_id,
    hypothesisId: row.hypothesis_id,
    proposalHash: row.proposal_hash,
    executionAuthority: row.execution_authority,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

export async function getAgentProposalExperimentLink(proposalCandidateId) {
  const result = await query(
    "SELECT * FROM agent_proposal_experiment_links WHERE proposal_candidate_id = $1 ORDER BY sequence DESC LIMIT 1",
    [proposalCandidateId]
  );
  return result.rowCount ? mapProposalExperimentLink(result.rows[0]) : null;
}

export async function getAgentProposalExperimentLinkByExperiment(projectId, experimentId) {
  const result = await query(
    "SELECT * FROM agent_proposal_experiment_links WHERE project_id = $1 AND experiment_id = $2 ORDER BY sequence DESC LIMIT 1",
    [projectId, experimentId]
  );
  return result.rowCount ? mapProposalExperimentLink(result.rows[0]) : null;
}

export async function listRunAgentProposalExperimentLinks(runId) {
  const result = await query(
    "SELECT * FROM agent_proposal_experiment_links WHERE run_id = $1 ORDER BY sequence",
    [runId]
  );
  return result.rows.map(mapProposalExperimentLink);
}

export async function commitAgentProposalExperiment(state, link) {
  let stored;
  await withTransaction(async (client) => {
    const project = await client.query("SELECT status FROM projects WHERE id = $1 FOR UPDATE", [state.project.id]);
    if (!project.rowCount || project.rows[0].status !== "active") throw new Error("Active Project is required to create an Experiment plan");
    const existing = await client.query(
      "SELECT * FROM agent_proposal_experiment_links WHERE proposal_candidate_version_id = $1",
      [link.proposalCandidateVersionId]
    );
    if (existing.rowCount) {
      if (existing.rows[0].proposal_hash !== link.proposalHash) {
        throw new Error("Proposal Experiment link conflicts with its immutable Candidate Version");
      }
      stored = mapProposalExperimentLink(existing.rows[0]);
      return;
    }
    await persistResearchState(client, state);
    const result = await client.query(
      `INSERT INTO agent_proposal_experiment_links (
        id, run_id, project_id, proposal_candidate_id, proposal_candidate_version_id,
        experiment_id, research_candidate_id, hypothesis_id, proposal_hash,
        execution_authority
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'researcher-only')
      RETURNING *`,
      [link.id, link.runId, state.project.id, link.proposalCandidateId,
        link.proposalCandidateVersionId, link.experimentId, link.researchCandidateId,
        link.hypothesisId, link.proposalHash]
    );
    stored = mapProposalExperimentLink(result.rows[0]);
  });
  return { state: await loadState(state.project.id), link: stored };
}

export async function commitWorkspaceExperimentsWithClient(client,projectId,{planId,versionId,proposal}){
  const project=await lockEditableProject(client,projectId);
  const workspace=(await client.query('SELECT * FROM research_workspaces WHERE project_id=$1 FOR UPDATE',[projectId])).rows[0];
  if(!workspace)throw new Error('Research workspace not found');
  const rows=(await client.query('SELECT * FROM hypotheses WHERE project_id=$1',[projectId])).rows;
  const links=(await client.query('SELECT * FROM hypothesis_evidence_links WHERE project_id=$1',[projectId])).rows;
  let state={project:{id:projectId,cycle:project.cycle},meta:workspace.meta,hypotheses:rows.map(h=>mapHypothesis(h,links)),candidates:workspace.candidates,experiments:workspace.experiments,events:[]};
  const records=[];
  for(const run of proposal.experiment.design.runs)for(let replicate=1;replicate<=run.replicates;replicate++){
    const candidateId=makeId('CAN'),experimentId=makeId('EXP');
    state=registerApprovedProposalExperiment(state,{candidateId,experimentId,hypothesisId:proposal.hypothesisBindings[0].id,proposalCandidateId:planId,proposalCandidateVersionId:versionId,proposal,designRunId:run.id,replicateIndex:replicate});
    records.push({runId:run.id,replicate,candidateId,experimentId});
  }
  await client.query('UPDATE research_workspaces SET candidates=$2,experiments=$3,meta=$4,revision=revision+1,updated_at=NOW() WHERE project_id=$1',[projectId,JSON.stringify(state.candidates),JSON.stringify(state.experiments),state.meta]);
  for(const event of state.events)await insertAuditEvent(client,projectId,{...event,actorType:'researcher',entityType:'experiment-plan',entityId:planId,payload:{versionId,proposalHash:proposal.proposalHash}});
  await client.query('UPDATE projects SET updated_at=NOW() WHERE id=$1',[projectId]);
  return {experiments:records,total:records.length,executionAuthority:'researcher-only',resultsWritten:0};
}

export async function recordMeasurementRevisionWithClient(client,projectId,{experiment,input,analysis,previous,base,requestId,requestHash,contextHash,reason,inputHash,sourceChanged,reconcileHypotheses=false}){
  const project=await lockEditableProject(client,projectId),now=new Date().toISOString(),resultId=base?.id||makeId('RES'),revisionId=makeId('MRV'),evidenceId=makeId('EVD'),version=(previous?.version||0)+1;
  const sourceSummary=input.metrics.map(m=>`${m.name}: ${m.status==='measured'?`${m.value} ${m.unit}`:m.status}; ${m.validity}`).join('\n');
  await insertEvidence(client,projectId,{id:evidenceId,cycle:project.cycle,type:'observation',title:`${input.sampleId} · 测量记录 v${version}`,summary:input.summary+'\n'+sourceSummary+'\n'+analysis.summary,sourceType:'experiment',sourceTitle:`实验 ${experiment.id} / ${input.sampleId}`,sourceLocator:`/api/projects/${projectId}/measurement-results/${experiment.id}`,evidenceBasis:'observed',confidence:null,observedAt:input.observedAt,recordedAt:now,availableToSystemAt:now,createdBy:'researcher',provenance:{recordContract:'measurement-result-v1',resultId,revisionId,version,recordingMode:input.recordingMode,files:input.files,measurementChecks:analysis.checks,conditionsMode:input.conditionsMode}});
  for(const binding of experiment.protocol.hypothesisBindings){
    const current=(await client.query('SELECT * FROM hypotheses WHERE project_id=$1 AND id=$2 FOR UPDATE',[projectId,binding.id])).rows[0];
    const impact=input.impacts.find(i=>i.hypothesisId===binding.id)||{effect:'inconclusive',reason:'未提供当前假设的影响判断。'};
    const old=previous?.analysis?.hypothesisApplications?.find(a=>a.hypothesisId===binding.id);
    const canRestore=old?.applied===true&&current?.current_version===old.afterVersion;
    const canApply=!!current&&current.status!=='retired'&&(reconcileHypotheses||!sourceChanged&&(previous?canRestore:current.statement===binding.statement));
    const beforeStatus=canRestore?old.baselineStatus:current?.status;
    const beforeVersion=current?.current_version;
    const nextStatus=impact.effect==='contradicted'?'weakened':beforeStatus;
    let afterVersion=beforeVersion;
    if(canApply){
      afterVersion=beforeVersion+1;
      await client.query('UPDATE hypotheses SET status=$3,current_version=$4,updated_at=NOW() WHERE project_id=$1 AND id=$2',[projectId,binding.id,nextStatus,afterVersion]);
      await client.query('INSERT INTO hypothesis_versions(id,project_id,hypothesis_id,version,title,statement,status,confidence,change_reason,change_source,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[makeId('HVR'),projectId,binding.id,afterVersion,current.title,current.statement,nextStatus,current.confidence,reason,'measurement-result-review','researcher']);
    }
    if(current)await insertHypothesisEvidenceLink(client,projectId,binding.id,{evidenceId,relationship:canApply&&impact.effect!=='inconclusive'?(impact.effect==='supported'?'supporting':'opposing'):'context',rationale:impact.reason},{createdAt:now,createdBy:'researcher'});
    analysis.hypothesisApplications.push({hypothesisId:binding.id,effect:impact.effect,applied:canApply,baselineStatus:beforeStatus,baselineVersion:canRestore?old.baselineVersion:beforeVersion,afterVersion,reason:canApply?'reviewed-measurement':sourceChanged?'source-context-changed':'hypothesis-version-changed'});
  }
  if(analysis.hypothesisApplications.some(a=>{const old=previous?.analysis?.hypothesisApplications?.find(v=>v.hypothesisId===a.hypothesisId);return !a.applied&&(a.effect!=='inconclusive'||old?.applied&&old.effect!=='inconclusive');})){analysis.requiresReconciliation=true;analysis.nextAction='analyze-data';analysis.summary+=' 当前假设或来源已有变化，相关判断需重新核对；未覆盖新的人工状态。';if(!analysis.hypothesisApplications.find(a=>a.hypothesisId===experiment.hypothesisId)?.applied){analysis.reviewedPrimaryOutcome=analysis.primaryOutcome;analysis.primaryOutcome='inconclusive';}}
  if(!base)await client.query(`INSERT INTO experiment_result_records(id,project_id,experiment_id,candidate_id,hypothesis_id,evidence_id,reaction_id,hypothesis_outcome,reaction_outcome,information_cutoff,observed_at,available_to_system_at,submission_key,summary,evidence_confidence,researcher_confirmed,provenance) VALUES($1,$2,$3,$4,$5,$6,NULL,$7,'unknown',$8,$9,$10,$11,$12,NULL,TRUE,$13)`,[resultId,projectId,experiment.id,experiment.candidateId,experiment.hypothesisId,evidenceId,analysis.primaryOutcome,experiment.informationCutoff,input.observedAt,now,requestId,input.summary,{recordContract:'measurement-result-v1',recordingMode:input.recordingMode,proposalHash:experiment.protocol.proposalHash}]);
  await client.query('INSERT INTO experiment_result_revisions(id,project_id,result_id,version,input,input_hash,context_hash,analysis,evidence_id,reason,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',[revisionId,projectId,resultId,version,input,inputHash,contextHash,analysis,evidenceId,reason,requestId,requestHash]);
  for(const f of input.files)await client.query('INSERT INTO experiment_result_file_links(project_id,revision_id,file_id,sha256) VALUES($1,$2,$3,$4)',[projectId,revisionId,f.fileId,f.sha256]);
  const workspace=(await client.query('SELECT * FROM research_workspaces WHERE project_id=$1 FOR UPDATE',[projectId])).rows[0];
  const receipt={id:resultId,currentVersion:version,experimentId:experiment.id,evidenceId,reactionId:null,hypothesisOutcome:analysis.primaryOutcome,reactionOutcome:'unknown',summary:input.summary,submissionKey:requestId,observedAt:input.observedAt,availableToSystemAt:now,recordedAt:now,researcherConfirmed:true,provenance:{recordContract:'measurement-result-v1',measurementAnalysis:analysis,measurementInput:input}};
  const experiments=workspace.experiments.map(e=>e.id===experiment.id?{...e,status:'completed',completedAt:e.completedAt||now,result:receipt}:e),candidates=workspace.candidates.map(c=>c.id===experiment.candidateId?{...c,status:'completed'}:c);
  await client.query('UPDATE research_workspaces SET experiments=$2,candidates=$3,revision=revision+1,updated_at=NOW() WHERE project_id=$1',[projectId,JSON.stringify(experiments),JSON.stringify(candidates)]);
  await synchronizeHypothesisWorkspace(client,projectId);
  await insertAuditEvent(client,projectId,{id:makeId('EVT'),cycle:project.cycle,timestamp:now,type:previous?'experiment-result-corrected':'experiment-feedback-recorded',title:'Reviewed measurement result recorded',detail:analysis.summary,entityType:'experiment-result',entityId:resultId,actorType:'researcher',payload:{revisionId,version,experimentId:experiment.id,rawFileIds:input.files.map(f=>f.fileId),recordingMode:input.recordingMode}});
  return {resultId,revisionId,version,analysis,evidenceId};
}

function experimentResultConflict() {
  const error = new Error("This experiment already has a different confirmed result");
  error.code = "EXPERIMENT_RESULT_CONFLICT";
  return error;
}

export async function commitExperimentFeedback(state, feedbackInput, encoding) {
  const experiment = state.experiments.find(
    (candidate) => candidate.id === feedbackInput.experimentId
  );
  if (!experiment?.result) throw new Error("Completed experiment result is missing");
  const candidate = state.candidates.find((item) => item.id === experiment.candidateId);
  if (!candidate) throw new Error("Experiment candidate not found");
  const result = experiment.result;
  const recordedAt = new Date(experiment.completedAt);

  await withTransaction(async (client) => {
    const projectResult = await client.query(
      "SELECT * FROM projects WHERE id = $1 FOR UPDATE",
      [state.project.id]
    );
    if (!projectResult.rowCount) throw new Error("Research project not found");
    const project = projectResult.rows[0];
    if (project.status !== "active") {
      throw new Error("Archived projects are read-only. Restore the project before recording a result.");
    }

    const existing = await client.query(
      `SELECT submission_key FROM experiment_result_records
       WHERE project_id = $1 AND experiment_id = $2
       FOR UPDATE`,
      [state.project.id, experiment.id]
    );
    if (existing.rowCount) {
      if (existing.rows[0].submission_key === feedbackInput.submissionKey) return;
      throw experimentResultConflict();
    }

    await persistResearchState(client, state);
    await insertReactionRecord(client, {
      project: { ...project, cycle: experiment.cycle },
      reactionId: result.reactionId,
      reactionInput: {
        ...feedbackInput.reaction,
        notes: feedbackInput.summary,
        sourceEvidenceId: result.evidenceId
      },
      encoding,
      recordedAt
    });

    await client.query(
      `INSERT INTO experiment_result_records (
        id, project_id, experiment_id, candidate_id, hypothesis_id,
        evidence_id, reaction_id, hypothesis_outcome, reaction_outcome,
        information_cutoff, modeling_dataset_snapshot_id, model_run_id,
        observed_at, available_to_system_at, recorded_at, submission_key,
        summary, evidence_confidence, researcher_confirmed, provenance,
        created_by, immutable
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9,
        $10, $11, $12,
        $13, $14, $15, $16,
        $17, $18, TRUE, $19::jsonb,
        'researcher', TRUE
      )`,
      [
        result.id,
        state.project.id,
        experiment.id,
        candidate.id,
        candidate.hypothesisId,
        result.evidenceId,
        result.reactionId,
        result.hypothesisOutcome,
        result.reactionOutcome,
        result.informationCutoff,
        result.modelingDatasetSnapshotId,
        result.modelRunId,
        result.observedAt,
        result.availableToSystemAt,
        recordedAt,
        feedbackInput.submissionKey,
        feedbackInput.summary,
        feedbackInput.evidenceConfidence,
        JSON.stringify({
          candidate: {
            id: candidate.id,
            name: candidate.name,
            category: candidate.category,
            score: candidate.score,
            sources: candidate.sources || []
          },
          protocol: experiment.protocol || {},
          informationCutoff: result.informationCutoff,
          modelingDatasetSnapshotId: result.modelingDatasetSnapshotId,
          modelRunId: result.modelRunId
        })
      ]
    );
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
    detail: projectInput.objective ? "The project and initial research context were recorded." : "The project was created. Research context can be developed in conversation.",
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

export async function deleteEvidence(projectId, evidenceId) {
  await withTransaction(async (client) => {
    const projectResult = await client.query(
      "SELECT * FROM projects WHERE id = $1 FOR UPDATE",
      [projectId]
    );
    if (!projectResult.rowCount) throw new Error("Research project not found");
    const project = projectResult.rows[0];
    if (project.id === PUBLIC_PROJECT_ID) {
      throw new Error("The public simulation sandbox is read-only. Reset the sandbox to restore its original records.");
    }
    if (project.status !== "active") {
      throw new Error("Archived projects are read-only. Restore the project before deleting unused Evidence.");
    }

    const evidenceResult = await client.query(
      `SELECT evidence.*, ${evidenceReferenceUsageSelect}
       FROM evidence_records evidence
       WHERE evidence.project_id = $1 AND evidence.id = $2
       FOR UPDATE OF evidence`,
      [projectId, evidenceId]
    );
    if (!evidenceResult.rowCount) throw new Error("Evidence record not found");
    const evidence = evidenceResult.rows[0];

    const usage = mapEvidence(evidence).referenceUsage;
    if (usage.total > 0) throw evidenceReferenceError(evidence);

    await client.query(
      "SELECT set_config('auto_r.allow_unreferenced_evidence_delete', 'on', TRUE)"
    );
    const spanResult = await client.query(
      `DELETE FROM literature_evidence_spans
       WHERE project_id = $1 AND evidence_id = $2
       RETURNING document_id, page_number, locator_label`,
      [projectId, evidenceId]
    );
    await client.query(
      "DELETE FROM evidence_records WHERE project_id = $1 AND id = $2",
      [projectId, evidenceId]
    );
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: new Date(),
      type: "evidence-deleted",
      title: "Unused Evidence permanently deleted",
      detail: `${evidence.title} was deleted after the researcher confirmed it was an unused accidental record.`,
      entityType: "evidence",
      entityId: evidence.id,
      actorType: "researcher",
      payload: {
        researcherConfirmed: true,
        deletedEvidenceTitle: evidence.title,
        evidenceType: evidence.type,
        sourceType: evidence.source_type,
        sourceTitle: evidence.source_title,
        sourceLocator: evidence.source_locator,
        literatureSpanRemoved: spanResult.rowCount === 1,
        referenceUsage: usage
      }
    });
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
      detail: hypothesisInput.confidence == null ? `${hypothesisInput.title} was recorded with confidence not assessed.` : `${hypothesisInput.title} was recorded at ${Math.round(hypothesisInput.confidence * 100)}% researcher-assessed confidence.`,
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

// The workspace handoff uses the same record, version, relationship and audit
// writers as the existing ledger APIs, inside the caller's atomic review.
export async function recordReviewedProposalWithClient(client,projectId,{review,proposalId,jobId}){
  const project=await lockEditableProject(client,projectId),now=new Date().toISOString();
  const hypotheses=[],evidence=[],bySource=new Map();
  for(const h of review.hypotheses){
    const id=makeId('HYP');
    const statement=[h.statement,`区分性预测：${h.prediction}`,`替代解释：${h.alternativeExplanation}`,h.missingObservations.length?`尚缺观察：${h.missingObservations.join('；')}`:''].filter(Boolean).join('\n\n');
    await insertHypothesis(client,projectId,{id,title:h.title,statement,status:'active',confidence:null},{createdAt:now,changeReason:review.reason,changeSource:'researcher',createdBy:'researcher'});
    hypotheses.push({draftId:h.id,recordId:id});
    const linked=new Map();
    for(const source of h.evidence){
      const sourceKey=['project-result','project-structure'].includes(source.kind)?`record:${source.evidenceId}`:source.id;
      let evidenceId=bySource.get(sourceKey);
      if(!evidenceId){
        if(source.kind==='project-result'){
          const current=(await client.query('SELECT e.id FROM evidence_records e JOIN current_experiment_results r ON r.evidence_id=e.id AND r.project_id=e.project_id WHERE e.project_id=$1 AND e.id=$2 AND r.id=$3 AND r.current_version=$4',[projectId,source.evidenceId,source.resultId,source.resultVersion])).rows[0];
          if(!current)throw new Error('测量来源已有更新，请重新核查候选。');
          evidenceId=current.id;
        }else if(source.kind==='project-structure'){
          const current=(await client.query('SELECT e.id FROM evidence_records e JOIN reaction_records r ON r.source_evidence_id=e.id AND r.project_id=e.project_id WHERE e.project_id=$1 AND e.id=$2 AND r.id=$3 AND NOT EXISTS(SELECT 1 FROM reaction_records successor WHERE successor.supersedes_reaction_id=r.id) AND NOT EXISTS(SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=e.id)',[projectId,source.evidenceId,source.reactionId])).rows[0];if(!current)throw new Error('结构来源已有更新，请重新核查候选。');evidenceId=current.id;
        }else{
        evidenceId=makeId('EVD');
        await insertEvidence(client,projectId,{id:evidenceId,cycle:project.cycle,type:'literature',title:source.title.slice(0,240),summary:source.quote,sourceType:'literature',sourceTitle:source.title.slice(0,500),sourceLocator:`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(source.documentId)}/file#page=${source.pages[0]}`,evidenceBasis:'reported',confidence:null,observedAt:now,recordedAt:now,availableToSystemAt:now,createdBy:'researcher',provenance:{entrySurface:'research-proposal-review',proposalId,jobId,source,sourceReviewedAt:now,timestampMeaning:'source-reviewed-at',reportedExperimentTime:null,researcherConfirmed:true}});
        }
        bySource.set(sourceKey,evidenceId);
        evidence.push({sourceKey:source.id,recordId:evidenceId});
      }
      if(linked.has(evidenceId)){if(linked.get(evidenceId)!==source.relationship)throw new Error('同一结果对同一假设的关系不一致，请合并核对后再记录。');continue;}
      linked.set(evidenceId,source.relationship);
      await insertHypothesisEvidenceLink(client,projectId,id,{evidenceId,relationship:source.relationship,rationale:source.rationale},{createdAt:now,createdBy:'researcher'});
    }
    await insertAuditEvent(client,projectId,{id:makeId('EVT'),cycle:project.cycle,timestamp:now,type:'hypothesis-created',title:'Reviewed research hypothesis recorded',detail:`${h.title}; confidence not assessed; no experiment approved.`,entityType:'hypothesis',entityId:id,actorType:'researcher',payload:{proposalId,jobId,reviewReason:review.reason,confidence:null}});
  }
  await synchronizeHypothesisWorkspace(client,projectId);
  await client.query('UPDATE projects SET updated_at=NOW() WHERE id=$1',[projectId]);
  return {hypotheses,evidence,experimentApproved:false,experimentResultsWritten:0};
}

export async function recordReviewedReactionCandidateWithClient(client,projectId,{review,components,encoding,sourceAudit,hypotheses,candidate,jobId,candidateId,sourceSnapshot}){
  const project=await lockEditableProject(client,projectId),now=new Date().toISOString(),evidenceId=makeId('EVD'),reactionId=makeId('RXN');
  const provenance={recordContract:'planned-reaction-v1',jobId,candidateId,originalCandidate:candidate,sourceSnapshot,sourceAudit,review,reviewedHypotheses:hypotheses,researcherConfirmed:true,reactionVerified:false,timestampMeaning:'target-structure-reviewed-at; not an experiment date',experimentPerformed:false};
  await insertEvidence(client,projectId,{id:evidenceId,cycle:project.cycle,type:'unknown',title:review.title,summary:`待验证反应目标：${review.rationale}`,sourceType:'researcher-note',sourceTitle:'Reviewed reaction candidate',sourceLocator:`chat:${jobId}:${candidateId}`,evidenceBasis:'inferred',confidence:null,observedAt:now,recordedAt:now,availableToSystemAt:now,createdBy:'researcher',provenance,linkedHypotheses:[]});
  await insertReactionRecord(client,{project,reactionId,reactionInput:{title:review.title,outcome:'unknown',yieldPercent:null,selectivityPercent:null,temperatureC:null,durationHours:null,notes:`待验证反应目标，未执行实验。\n${review.rationale}\n审阅说明：${review.reason}`,sourceEvidenceId:evidenceId,observedAt:now,availableToSystemAt:now,components},encoding,recordedAt:now});
  for(const h of hypotheses)await insertHypothesisEvidenceLink(client,projectId,h.id,{evidenceId,relationship:'context',rationale:'关联待验证反应目标；尚无实验结果，不作为支持或反对假设的证据。'},{createdAt:now,createdBy:'researcher'});
  await insertAuditEvent(client,projectId,{id:makeId('EVT'),cycle:project.cycle,timestamp:now,type:'reaction-recorded',title:'Planned reaction candidate recorded',detail:review.reason,entityType:'reaction',entityId:reactionId,actorType:'researcher',payload:{jobId,candidateId,evidenceId,evidenceBasis:'inferred',outcome:'unknown',experimentPerformed:false}});
  if(hypotheses.length)await synchronizeHypothesisWorkspace(client,projectId);
  await client.query('UPDATE projects SET updated_at=NOW() WHERE id=$1',[projectId]);
  return {reactionId,evidenceId,hypothesisIds:hypotheses.map(h=>h.id),outcome:'unknown',evidenceBasis:'inferred',experimentResultsWritten:0,experimentApproved:false,reactionVerified:false};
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
        previousConfidence: current.confidence == null ? null : Number(current.confidence),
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
      "SELECT title FROM evidence_records e WHERE project_id = $1 AND id = $2 AND NOT EXISTS(SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=e.id)",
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
      `SELECT l.*, e.title AS evidence_title, s.superseded_by
       FROM hypothesis_evidence_links l
       JOIN evidence_records e ON e.project_id = l.project_id AND e.id = l.evidence_id
       LEFT JOIN superseded_measurement_evidence s ON s.evidence_id=l.evidence_id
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

async function insertReactionEncoding(
  client,
  projectId,
  reactionId,
  componentIdsByPosition,
  encoding,
  createdAt
) {
  for (const component of encoding.components) {
    if (!component.rawSmiles || component.status === "not_provided") continue;
    const componentId = componentIdsByPosition.get(component.position);
    if (!componentId) throw new Error("Chemistry encoding component position does not match the reaction record");
    await client.query(
      `INSERT INTO component_structure_encodings (
        id, project_id, reaction_id, component_id, raw_smiles, status,
        canonical_smiles, descriptors, morgan_fingerprint, fingerprint_radius,
        fingerprint_bits, toolkit, toolkit_version, encoding_profile,
        error_code, error_message, created_by, created_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8::jsonb, $9, $10,
        $11, $12, $13, $14,
        $15, $16, 'system', $17
      )
      ON CONFLICT (component_id, toolkit, toolkit_version, encoding_profile) DO NOTHING`,
      [
        makeId("CSE"), projectId, reactionId, componentId, component.rawSmiles, component.status,
        component.canonicalSmiles, JSON.stringify(component.descriptors), component.morganFingerprint,
        encoding.fingerprintRadius, encoding.fingerprintBits, encoding.toolkit,
        encoding.toolkitVersion, encoding.encodingProfile, component.errorCode,
        component.errorMessage, createdAt
      ]
    );
  }

  const inserted = await client.query(
    `INSERT INTO reaction_structure_encodings (
      id, project_id, reaction_id, status, canonical_reaction_smiles,
      encoded_component_count, invalid_component_count, toolkit, toolkit_version,
      encoding_profile, error_summary, created_by, created_at
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9,
      $10, $11, 'system', $12
    )
    ON CONFLICT (reaction_id, toolkit, toolkit_version, encoding_profile) DO NOTHING`,
    [
      makeId("RSE"), projectId, reactionId, encoding.status,
      encoding.canonicalReactionSmiles, encoding.encodedComponentCount,
      encoding.invalidComponentCount, encoding.toolkit, encoding.toolkitVersion,
      encoding.encodingProfile, encoding.errorSummary, createdAt
    ]
  );
  return inserted.rowCount;
}

async function insertReactionRecord(client, {
  project,
  reactionId,
  reactionInput,
  encoding,
  recordedAt,
  supersedesReactionId = null,
  revisionNumber = 1
}) {
  const source=(await client.query("SELECT provenance->>'recordContract' AS contract FROM evidence_records WHERE project_id=$1 AND id=$2",[project.id,reactionInput.sourceEvidenceId])).rows[0];
  if(source?.contract==='planned-reaction-v1'&&(reactionInput.outcome!=='unknown'||reactionInput.yieldPercent!=null||reactionInput.selectivityPercent!=null))throw new Error('待验证反应目标不能作为实验结果来源；请先关联真实结果依据。');
  if(source?.contract==='planned-reaction-v1'){
    const reactants=reactionInput.components.filter(c=>c.role==='reactant'),products=reactionInput.components.filter(c=>c.role==='product');
    if(!reactants.length||!products.length||[...reactants,...products].some(c=>!c.smiles))throw new Error('待验证目标需要明确的反应物和产物结构。');
    const audit=await auditReactionElementSources(reactionInput.components.filter(c=>c.role!=='product'&&c.smiles).map(c=>c.smiles),products.map(c=>c.smiles).join('.'));
    if(audit.status!=='element-sources-present')throw new Error('产物元素在已列输入中缺少来源，或结构不完整；请补充明确供体后再记录目标。');
  }
  await client.query(
    `INSERT INTO reaction_records (
      id, project_id, cycle, title, outcome, yield_percent, selectivity_percent,
      temperature_c, duration_hours, notes, source_evidence_id, observed_at,
      recorded_at, available_to_system_at, created_by, immutable,
      supersedes_reaction_id, revision_number
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11, $12,
      $13, $14, 'researcher', TRUE, $15, $16
    )`,
    [
      reactionId,
      project.id,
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
      reactionInput.availableToSystemAt,
      supersedesReactionId,
      revisionNumber
    ]
  );

  const componentIdsByPosition = new Map();
  for (const [position, component] of reactionInput.components.entries()) {
    const componentId = makeId("RCP");
    componentIdsByPosition.set(position, componentId);
    await client.query(
      `INSERT INTO reaction_components (
        id, project_id, reaction_id, role, name, smiles, amount_value,
        amount_unit, equivalents, position, structure_status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'unvalidated', $11)`,
      [
        componentId,
        project.id,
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

  if (encoding) {
    await insertReactionEncoding(
      client,
      project.id,
      reactionId,
      componentIdsByPosition,
      encoding,
      recordedAt
    );
  }
}

const reactionFieldValue = (value, unit = "") => value == null || value === ""
  ? "not recorded"
  : `${value}${unit}`;

function componentRevisionSnapshot(component) {
  return {
    role: component.role,
    name: component.name || "",
    smiles: component.smiles || "",
    amountValue: numericOrNull(component.amount_value ?? component.amountValue),
    amountUnit: component.amount_unit ?? component.amountUnit ?? "",
    equivalents: numericOrNull(component.equivalents)
  };
}

function componentRevisionSummary(components) {
  return components.map((component) => {
    const snapshot = componentRevisionSnapshot(component);
    return `${snapshot.role} ${snapshot.name || snapshot.smiles || "unnamed component"}`;
  }).join(", ");
}

function describeReactionRevision(previous, previousComponents, next, nextEvidenceTitle) {
  const changes = {};
  const descriptions = [];
  const addChange = (key, label, before, after, format = reactionFieldValue) => {
    if (before === after) return;
    changes[key] = { before, after };
    descriptions.push(`${label}: ${format(before)} -> ${format(after)}`);
  };

  addChange("title", "Title", previous.title, next.title);
  if (previous.source_evidence_id !== next.sourceEvidenceId) {
    changes.sourceEvidence = {
      before: { id: previous.source_evidence_id, title: previous.source_evidence_title },
      after: { id: next.sourceEvidenceId, title: nextEvidenceTitle }
    };
    descriptions.push(
      `Source Evidence: ${reactionFieldValue(previous.source_evidence_title)} -> ${reactionFieldValue(nextEvidenceTitle)}`
    );
  }
  addChange("outcome", "Outcome", previous.outcome, next.outcome);
  addChange(
    "temperatureC",
    "Temperature",
    numericOrNull(previous.temperature_c),
    next.temperatureC,
    (value) => reactionFieldValue(value, " C")
  );
  addChange(
    "durationHours",
    "Duration",
    numericOrNull(previous.duration_hours),
    next.durationHours,
    (value) => reactionFieldValue(value, " h")
  );
  addChange(
    "yieldPercent",
    "Yield",
    numericOrNull(previous.yield_percent),
    next.yieldPercent,
    (value) => reactionFieldValue(value, "%")
  );
  addChange(
    "selectivityPercent",
    "Selectivity",
    numericOrNull(previous.selectivity_percent),
    next.selectivityPercent,
    (value) => reactionFieldValue(value, "%")
  );
  addChange("observedAt", "Observed at", iso(previous.observed_at), next.observedAt);
  addChange(
    "availableToSystemAt",
    "Available to system at",
    iso(previous.available_to_system_at),
    next.availableToSystemAt
  );
  if (previous.notes !== next.notes) {
    changes.notes = { before: previous.notes, after: next.notes };
    descriptions.push("Notes updated");
  }

  const previousComponentSnapshot = previousComponents.map(componentRevisionSnapshot);
  const nextComponentSnapshot = next.components.map(componentRevisionSnapshot);
  if (JSON.stringify(previousComponentSnapshot) !== JSON.stringify(nextComponentSnapshot)) {
    changes.components = {
      before: previousComponentSnapshot,
      after: nextComponentSnapshot
    };
    descriptions.push(
      `Components: ${componentRevisionSummary(previousComponents)} -> ${componentRevisionSummary(next.components)}`
    );
  }

  return { changes, descriptions };
}

export async function appendReaction(projectId, reactionInput, encoding = null) {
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

    await insertReactionRecord(client, {
      project,
      reactionId,
      reactionInput,
      encoding,
      recordedAt
    });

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
        structureStatus: encoding?.status || "unvalidated",
        encodingProfile: encoding?.encodingProfile || null,
        toolkitVersion: encoding?.toolkitVersion || null
      }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return loadState(projectId);
}

export function buildPromotedReactionComponents(reactionRecord = {}) {
  const component = (role, name, smiles) => ({ role, name, smiles, amountValue: null, amountUnit: "", equivalents: null });
  return [
    ...(reactionRecord.components?.substrates || []).map((item) => component("reactant", "", item.rawSmiles)),
    ...(reactionRecord.components?.products || []).map((item) => component("product", "", item.rawSmiles)),
    ...(reactionRecord.conditions?.catalysts || []).map((name) => component("catalyst", name, "")),
    ...(reactionRecord.conditions?.ligands || []).map((name) => component("ligand", name, "")),
    ...(reactionRecord.conditions?.solvents || []).map((name) => component("solvent", name, "")),
    ...(reactionRecord.conditions?.bases || []).map((name) => component("base", name, ""))
  ];
}

export async function promoteApprovedResearchDrafts(projectId, runId, input) {
  let promotion;
  await withTransaction(async (client) => {
    const project = await lockEditableProject(client, projectId);
    const runResult = await client.query(
      "SELECT id, project_id, state_version FROM agent_runs WHERE id = $1 FOR UPDATE",
      [runId]
    );
    if (!runResult.rowCount || runResult.rows[0].project_id !== projectId) {
      throw new Error("Agent Run not found");
    }
    const existing = await client.query(
      "SELECT id FROM agent_draft_promotions WHERE run_id = $1",
      [runId]
    );
    if (existing.rowCount) throw new Error("Research Drafts have already been promoted for this Run");
    const artifactIds = [
      [input.evidenceDraftArtifactId, input.evidenceDraftVersion, "evidence-draft"],
      [input.hypothesisDraftArtifactId, input.hypothesisDraftVersion, "hypothesis-draft"],
      [input.structuredDraftArtifactId, input.structuredDraftVersion, "structured-extraction"]
    ];
    const artifacts = {};
    for (const [artifactId, version, expectedType] of artifactIds) {
      const result = await client.query(
        `SELECT artifact.id, artifact.artifact_type, artifact.status,
          version.version, version.content, version.created_by_role
         FROM agent_artifacts artifact
         JOIN agent_artifact_versions version
           ON version.artifact_id = artifact.id AND version.version = $3
         WHERE artifact.id = $1 AND artifact.run_id = $2`,
        [artifactId, runId, version]
      );
      if (!result.rowCount || result.rows[0].artifact_type !== expectedType || result.rows[0].status !== "approved") {
        throw new Error(`Approved ${expectedType} Draft version is required for promotion`);
      }
      artifacts[expectedType] = result.rows[0];
    }
    const evidenceContent = artifacts["evidence-draft"].content;
    const hypothesisContent = artifacts["hypothesis-draft"].content;
    const structuredContent = artifacts["structured-extraction"].content;
    const citationReports = evidenceContent.sourceCitations || [];
    if (!evidenceContent.draftOnly || !citationReports.length) {
      throw new Error("Evidence Draft must retain Citation Reports before promotion");
    }
    const citedSources = [...new Map(citationReports.map((citation) => [
      `${citation.documentId}:${citation.pageNumber}`,
      citation
    ])).values()];
    for (const citation of citedSources) {
      const sourceResult = await client.query(
        `SELECT 1
         FROM literature_pages page
         JOIN project_literature_links link
           ON link.project_id = $1 AND link.document_id = page.document_id
         WHERE page.document_id = $2 AND page.page_number = $3`,
        [projectId, citation.documentId, citation.pageNumber]
      );
      if (!sourceResult.rowCount) {
        throw new Error(`Project must link cited literature source ${citation.documentId} before promotion`);
      }
    }
    const reactionRecord = (structuredContent.reactionRecords || []).find((record) => {
      const substrates = record.components?.substrates || [];
      const products = record.components?.products || [];
      return substrates.length > 0 && products.length > 0
        && substrates.every((item) => item.encoding?.status === "validated")
        && products.every((item) => item.encoding?.status === "validated");
    });
    if (!reactionRecord) {
      throw new Error("Promotion requires at least one complete Reaction Draft with validated reactant and product SMILES");
    }
    const researcherStructure = reactionRecord.structureEvidence?.kind === "researcher-confirmed-brief-structure"
      ? reactionRecord.structureEvidence
      : null;
    if (researcherStructure && (artifacts["structured-extraction"].created_by_role !== "researcher"
      || researcherStructure.researcherConfirmed !== true
      || researcherStructure.literatureClaim !== false)) {
      throw new Error("Researcher-confirmed Reaction structure provenance is invalid");
    }
    if (researcherStructure) {
      const binding = await client.query("SELECT research_brief_id, research_brief_version FROM agent_runs WHERE id = $1", [runId]);
      if (!binding.rowCount || researcherStructure.researchBriefId !== binding.rows[0].research_brief_id
        || Number(researcherStructure.researchBriefVersion) !== Number(binding.rows[0].research_brief_version)) {
        throw new Error("Researcher-confirmed Reaction structure is not bound to this Run Brief");
      }
    }
    const evidenceId = makeId("EVD");
    const hypothesisId = makeId("HYP");
    const reactionId = makeId("RXN");
    const sourceTitle = researcherStructure
      ? "Researcher-confirmed target reaction"
      : structuredContent.reactionRecords?.[0]?.documentTitle || "Program literature source";
    await insertEvidence(client, projectId, {
      id: evidenceId,
      cycle: project.cycle,
      type: "literature",
      title: input.evidenceTitle,
      summary: input.evidenceSummary,
      sourceType: "literature",
      sourceTitle,
      sourceLocator: (evidenceContent.sourceSpanIds || []).join(", "),
      evidenceBasis: "reported",
      provenance: {
        promotion: "agent-draft-promotion-v1",
        runId,
        evidenceDraftArtifactId: input.evidenceDraftArtifactId,
        evidenceDraftVersion: input.evidenceDraftVersion,
        sourceSpanIds: evidenceContent.sourceSpanIds || [],
        sourceCitations: citationReports,
        structuredChemistry: evidenceContent.structuredChemistry || []
      },
      confidence: input.evidenceConfidence,
      observedAt: input.observedAt,
      availableToSystemAt: input.availableToSystemAt,
      linkedHypotheses: [hypothesisId],
      createdBy: "researcher"
    });
    let reactionEvidenceId = evidenceId;
    if (researcherStructure) {
      reactionEvidenceId = makeId("EVD");
      await insertEvidence(client, projectId, {
        id: reactionEvidenceId,
        cycle: project.cycle,
        type: "unknown",
        title: "Researcher-confirmed target reaction structure",
        summary: "The researcher confirmed the planned reactant and product structures. This record is not a literature-reported reaction result or condition set.",
        sourceType: "researcher-note",
        sourceTitle: "Approved Research Brief",
        sourceLocator: `${researcherStructure.researchBriefId} v${researcherStructure.researchBriefVersion}`,
        evidenceBasis: "reported",
        provenance: {
          promotion: "researcher-confirmed-brief-structure-v1",
          runId,
          structuredDraftArtifactId: input.structuredDraftArtifactId,
          structuredDraftVersion: input.structuredDraftVersion,
          structureEvidence: researcherStructure,
          literatureClaim: false
        },
        confidence: 1,
        observedAt: researcherStructure.confirmedAt || input.observedAt,
        availableToSystemAt: input.availableToSystemAt,
        linkedHypotheses: [],
        createdBy: "researcher"
      });
    }
    const firstCitation = citedSources[0];
    const firstQuote = (firstCitation.fields || [])
      .find((field) => field.status === "reported" && field.quote)?.quote
      || "Verified citation-linked literature source.";
    await client.query(
      `INSERT INTO literature_evidence_spans (
        id, program_id, project_id, document_id, page_number, evidence_id,
        quoted_text, context_text, locator_label, bounding_boxes, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '[]'::jsonb, 'researcher')`,
      [
        makeId("LSP"),
        project.program_id,
        projectId,
        firstCitation.documentId,
        firstCitation.pageNumber,
        evidenceId,
        firstQuote,
        firstQuote,
        `${firstCitation.documentId} | PDF p.${firstCitation.pageNumber}`
      ]
    );
    await insertHypothesis(client, projectId, {
      id: hypothesisId,
      title: hypothesisContent.title,
      statement: hypothesisContent.statement,
      status: "active",
      confidence: hypothesisContent.confidence
    }, {
      createdBy: "researcher",
      changeReason: input.reason,
      changeSource: "agent-draft-promotion"
    });
    await insertHypothesisEvidenceLink(client, projectId, hypothesisId, {
      evidenceId,
      relationship: "supporting",
      rationale: "Promoted from the researcher-approved citation-linked Evidence Draft."
    }, { createdBy: "researcher" });
    const components = buildPromotedReactionComponents(reactionRecord);
    const reactionInput = {
      title: researcherStructure ? "Researcher-confirmed planned target reaction" : `Promoted reaction from ${sourceTitle} p.${reactionRecord.pageNumber}`,
      outcome: "unknown",
      yieldPercent: reactionRecord.conditions?.reportedYieldPercent ?? null,
      temperatureC: reactionRecord.conditions?.temperatureC ?? null,
      durationHours: reactionRecord.conditions?.durationHours ?? null,
      selectivityPercent: null,
      notes: researcherStructure
        ? "Reactant and product structures were confirmed by the researcher and are not claimed as literature-reported conditions or results."
        : "Promoted from an approved Reaction/Mechanism Draft; mechanism claims were not inferred.",
      sourceEvidenceId: reactionEvidenceId,
      observedAt: input.observedAt,
      availableToSystemAt: input.availableToSystemAt,
      components
    };
    const encoding = await encodeReaction(components);
    await insertReactionRecord(client, {
      project,
      reactionId,
      reactionInput,
      encoding,
      recordedAt: new Date()
    });
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: new Date(),
      type: "agent-drafts-promoted",
      title: "Approved Agent Drafts promoted to formal research records",
      detail: `${input.evidenceTitle} and its approved Hypothesis/Reaction Drafts were promoted after researcher confirmation.`,
      entityType: "agent-draft-promotion",
      entityId: runId,
      actorType: "researcher",
      payload: {
        runId,
        evidenceDraftArtifactId: input.evidenceDraftArtifactId,
        hypothesisDraftArtifactId: input.hypothesisDraftArtifactId,
        structuredDraftArtifactId: input.structuredDraftArtifactId,
        evidenceId,
        reactionEvidenceId,
        hypothesisId,
        reactionIds: [reactionId],
        researcherConfirmed: true
      }
    });
    await synchronizeHypothesisWorkspace(client, projectId);
    await client.query(
      `INSERT INTO agent_draft_promotions (
        id, run_id, project_id, evidence_draft_artifact_id,
        hypothesis_draft_artifact_id, structured_draft_artifact_id,
        evidence_id, hypothesis_id, reaction_ids, status,
        researcher_confirmed, reason
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb,
        'completed', TRUE, $10)`,
      [
        makeId("ADP"), runId, projectId, input.evidenceDraftArtifactId,
        input.hypothesisDraftArtifactId, input.structuredDraftArtifactId,
        evidenceId, hypothesisId, JSON.stringify([reactionId]), input.reason
      ]
    );
    await client.query(
      `UPDATE agent_runs
       SET verified_state = verified_state || $2::jsonb,
           proposed_state = proposed_state || $3::jsonb,
           state_version = state_version + 1, updated_at = NOW()
       WHERE id = $1`,
      [runId, JSON.stringify({ formalRecordWritten: true, formalEvidenceId: evidenceId, formalHypothesisId: hypothesisId, formalReactionIds: [reactionId] }), JSON.stringify({ promotionCompleted: true })]
    );
    promotion = { runId, projectId, evidenceId, hypothesisId, reactionIds: [reactionId], status: "completed" };
  });
  return { promotion, state: await loadState(projectId) };
}

export async function reviseReaction(projectId, reactionId, reactionInput, encoding = null) {
  const revisedReactionId = makeId("RXN");
  const recordedAt = new Date();
  await withTransaction(async (client) => {
    const projectResult = await client.query(
      "SELECT * FROM projects WHERE id = $1 FOR UPDATE",
      [projectId]
    );
    if (!projectResult.rowCount) throw new Error("Research project not found");
    const project = projectResult.rows[0];
    if (project.id === PUBLIC_PROJECT_ID) {
      throw new Error("The public simulation sandbox is read-only. Create a private project to edit reaction data.");
    }
    if (project.status !== "active") {
      throw new Error("Archived projects are read-only. Restore the project before editing reaction data.");
    }

    const previousResult = await client.query(
      `SELECT reaction.*, evidence.title AS source_evidence_title,
              evidence.provenance->>'recordContract' AS source_record_contract
       FROM reaction_records reaction
       JOIN evidence_records evidence
         ON evidence.project_id = reaction.project_id
        AND evidence.id = reaction.source_evidence_id
       WHERE reaction.project_id = $1 AND reaction.id = $2
       FOR UPDATE OF reaction`,
      [projectId, reactionId]
    );
    if (!previousResult.rowCount) throw new Error("Reaction record not found");
    const previous = previousResult.rows[0];
    const supersedingResult = await client.query(
      "SELECT id FROM reaction_records WHERE supersedes_reaction_id = $1",
      [reactionId]
    );
    if (supersedingResult.rowCount) {
      throw new Error("This Reaction has already been edited. Refresh the page before making another change.");
    }

    const [evidenceResult, componentResult] = await Promise.all([
      client.query(
        "SELECT title, evidence_basis, provenance FROM evidence_records WHERE project_id = $1 AND id = $2",
        [projectId, reactionInput.sourceEvidenceId]
      ),
      client.query(
        `SELECT * FROM reaction_components
         WHERE project_id = $1 AND reaction_id = $2
         ORDER BY position`,
        [projectId, reactionId]
      )
    ]);
    if (!evidenceResult.rowCount) throw new Error("Evidence record not found");

    // A source edit must not erase the planned-target boundary through a generic note.
    const nextSource=evidenceResult.rows[0];
    if(previous.source_record_contract==='planned-reaction-v1'&&
       nextSource.provenance?.recordContract!=='planned-reaction-v1'&&
       !['observed','reported'].includes(nextSource.evidence_basis)){
      throw new Error('待验证反应目标不能通过更换为推断笔记变成结果记录；请关联可核查的实测或文献报告依据。');
    }

    const revision = describeReactionRevision(
      previous,
      componentResult.rows,
      reactionInput,
      evidenceResult.rows[0].title
    );
    if (!revision.descriptions.length) {
      throw new Error("No changes were made to this Reaction.");
    }

    await insertReactionRecord(client, {
      project,
      reactionId: revisedReactionId,
      reactionInput,
      encoding,
      recordedAt,
      supersedesReactionId: reactionId,
      revisionNumber: Number(previous.revision_number || 1) + 1
    });

    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: recordedAt,
      type: "reaction-revised",
      title: "Reaction record edited",
      detail: `${reactionInput.title} was edited. ${revision.descriptions.join("; ")}.`,
      entityType: "reaction",
      entityId: revisedReactionId,
      actorType: "researcher",
      payload: {
        previousReactionId: reactionId,
        reactionId: revisedReactionId,
        revisionNumber: Number(previous.revision_number || 1) + 1,
        changes: revision.changes,
        structureStatus: encoding?.status || "unvalidated",
        encodingProfile: encoding?.encodingProfile || null,
        toolkitVersion: encoding?.toolkitVersion || null
      }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return loadState(projectId);
}

export async function appendReactionEncodings(projectId, reactionEncodings) {
  if (!reactionEncodings.length) return loadState(projectId);
  await withTransaction(async (client) => {
    const projectResult = await client.query(
      "SELECT * FROM projects WHERE id = $1 FOR UPDATE",
      [projectId]
    );
    if (!projectResult.rowCount) throw new Error("Research project not found");
    const project = projectResult.rows[0];
    if (project.id === PUBLIC_PROJECT_ID) {
      throw new Error("The public simulation sandbox is read-only. Create a private project to encode reaction data.");
    }
    if (project.status !== "active") {
      throw new Error("Archived projects are read-only. Restore the project before encoding reaction data.");
    }

    let insertedCount = 0;
    for (const item of reactionEncodings) {
      const reactionResult = await client.query(
        "SELECT id FROM reaction_records WHERE project_id = $1 AND id = $2",
        [projectId, item.reactionId]
      );
      if (!reactionResult.rowCount) throw new Error("Reaction record not found");
      const componentResult = await client.query(
        `SELECT id, position FROM reaction_components
         WHERE project_id = $1 AND reaction_id = $2
         ORDER BY position`,
        [projectId, item.reactionId]
      );
      insertedCount += await insertReactionEncoding(
        client,
        projectId,
        item.reactionId,
        new Map(componentResult.rows.map((row) => [row.position, row.id])),
        item.encoding,
        new Date()
      );
    }

    if (insertedCount) {
      await insertAuditEvent(client, projectId, {
        id: makeId("EVT"),
        cycle: project.cycle,
        timestamp: new Date(),
        type: "chemistry-encoding-completed",
        title: "Reaction structures encoded with RDKit",
        detail: `${insertedCount} existing reaction record${insertedCount === 1 ? " was" : "s were"} encoded without changing the original SMILES values.`,
        entityType: "chemistry-encoding",
        entityId: projectId,
        actorType: "system",
        payload: { reactionCount: insertedCount }
      });
    }
  });
  return loadState(projectId);
}

async function loadModelingDatasetSource(projectId, client = null) {
  const statements = [
    `SELECT * FROM reaction_records
       WHERE project_id = $1
       ORDER BY available_to_system_at, recorded_at, id`,
    `SELECT id, title, available_to_system_at, evidence_basis
       FROM evidence_records
       WHERE project_id = $1`,
    `SELECT * FROM reaction_components
       WHERE project_id = $1
       ORDER BY reaction_id, position`,
    `SELECT * FROM reaction_structure_encodings
       WHERE project_id = $1
       ORDER BY reaction_id, created_at, id`,
    `SELECT * FROM component_structure_encodings
       WHERE project_id = $1
       ORDER BY component_id, created_at, id`
  ];
  let results;
  if (client) {
    results = [];
    for (const statement of statements) {
      results.push(await client.query(statement, [projectId]));
    }
  } else {
    results = await Promise.all(statements.map((statement) => query(statement, [projectId])));
  }
  const [reactionResult, evidenceResult, componentResult, reactionEncodingResult, componentEncodingResult] = results;
  const {currentRecordSources}=await import('./current-record-sources.mjs');
  const sourceChecks=await currentRecordSources(client||{query},projectId,[...new Set(reactionResult.rows.map(r=>r.source_evidence_id))]);
  const sourceById=new Map(sourceChecks.checks.map(check=>[check.id,check]));

  return {
    reactions: reactionResult.rows.map((row) => ({
      id: row.id,
      title: row.title,
      outcome: row.outcome,
      yieldPercent: numericOrNull(row.yield_percent),
      temperatureC: numericOrNull(row.temperature_c),
      durationHours: numericOrNull(row.duration_hours),
      sourceEvidenceId: row.source_evidence_id,
      observedAt: iso(row.observed_at),
      availableToSystemAt: iso(row.available_to_system_at),
      revisionNumber: Number(row.revision_number || 1),
      supersedesReactionId: row.supersedes_reaction_id || null
    })),
    evidence: evidenceResult.rows.map((row) => ({
      id: row.id,
      title: row.title,
      evidenceBasis: row.evidence_basis,
      sourceAvailable: sourceById.get(row.id)?.sourceAvailable===true,
      sourceFingerprint: sourceById.get(row.id)?.sourceFingerprint || null,
      availableToSystemAt: iso(row.available_to_system_at)
    })),
    components: componentResult.rows.map((row) => ({
      id: row.id,
      reactionId: row.reaction_id,
      role: row.role,
      name: row.name,
      smiles: row.smiles,
      amountValue: numericOrNull(row.amount_value),
      amountUnit: row.amount_unit,
      equivalents: numericOrNull(row.equivalents),
      position: Number(row.position)
    })),
    reactionEncodings: reactionEncodingResult.rows.map((row) => ({
      id: row.id,
      reactionId: row.reaction_id,
      status: row.status,
      canonicalReactionSmiles: row.canonical_reaction_smiles,
      toolkit: row.toolkit,
      toolkitVersion: row.toolkit_version,
      encodingProfile: row.encoding_profile,
      createdAt: iso(row.created_at)
    })),
    componentEncodings: componentEncodingResult.rows.map((row) => ({
      id: row.id,
      componentId: row.component_id,
      status: row.status,
      canonicalSmiles: row.canonical_smiles,
      descriptors: row.descriptors || {},
      morganFingerprint: row.morgan_fingerprint,
      createdAt: iso(row.created_at)
    }))
  };
}

export async function previewModelingDataset(projectId, configuration) {
  const projectResult = await query("SELECT id FROM projects WHERE id = $1", [projectId]);
  if (!projectResult.rowCount) throw new Error("Research project not found");
  return buildModelingDatasetPreview(
    await loadModelingDatasetSource(projectId),
    configuration
  );
}

export async function listModelingDatasetSnapshots(projectId) {
  const projectResult = await query("SELECT id FROM projects WHERE id = $1", [projectId]);
  if (!projectResult.rowCount) throw new Error("Research project not found");
  const result = await query(
    `SELECT * FROM modeling_dataset_snapshots
     WHERE project_id = $1
     ORDER BY created_at DESC, id DESC`,
    [projectId]
  );
  return result.rows.map((row) => mapModelingDatasetSnapshot(row));
}

async function modelingSnapshotSourceStatus(client,projectId,rows){
  const {currentRecordSources}=await import('./current-record-sources.mjs');
  const ids=[...new Set(rows.filter(r=>r.eligibilityStatus==='included').map(r=>r.sourceEvidenceId))];
  const current=await currentRecordSources(client,projectId,ids);
  return {available:current.available&&current.checks.every(c=>!['inferred','unknown'].includes(c.basis)),checks:current.checks.map(c=>({id:c.id,available:c.sourceAvailable&&!['inferred','unknown'].includes(c.basis),reason:['inferred','unknown'].includes(c.basis)?'not-measured-evidence':c.reason}))};
}

export async function getModelingDatasetSnapshot(projectId, snapshotId) {
  const [snapshotResult, rowResult] = await Promise.all([
    query(
      `SELECT * FROM modeling_dataset_snapshots
       WHERE project_id = $1 AND id = $2`,
      [projectId, snapshotId]
    ),
    query(
      `SELECT dataset_row.*, reaction.title AS reaction_title, evidence.title AS source_evidence_title
       FROM modeling_dataset_rows dataset_row
       JOIN reaction_records reaction
         ON reaction.project_id = dataset_row.project_id
        AND reaction.id = dataset_row.source_reaction_id
       JOIN evidence_records evidence
         ON evidence.project_id = dataset_row.project_id
        AND evidence.id = dataset_row.source_evidence_id
       WHERE dataset_row.project_id = $1 AND dataset_row.snapshot_id = $2
       ORDER BY dataset_row.reaction_available_at, dataset_row.source_reaction_id`,
      [projectId, snapshotId]
    )
  ]);
  if (!snapshotResult.rowCount) throw new Error("Modeling dataset snapshot not found");
  const snapshot=mapModelingDatasetSnapshot(
    snapshotResult.rows[0],
    rowResult.rows.map(mapModelingDatasetRow)
  );
  return {...snapshot,sourceValidation:await modelingSnapshotSourceStatus({query},projectId,snapshot.rows)};
}

export async function createModelingDatasetSnapshot(projectId, snapshotInput) {
  const snapshotId = makeId("MDS");
  const createdAt = new Date();
  await withTransaction(async (client) => {
    const projectResult = await client.query(
      "SELECT * FROM projects WHERE id = $1 FOR UPDATE",
      [projectId]
    );
    if (!projectResult.rowCount) throw new Error("Research project not found");
    const project = projectResult.rows[0];
    if (project.id === PUBLIC_PROJECT_ID) {
      throw new Error("The public simulation sandbox is read-only. Create a private project to freeze modeling datasets.");
    }
    if (project.status !== "active") {
      throw new Error("Archived projects are read-only. Restore the project before freezing a modeling dataset.");
    }

    const preview = buildModelingDatasetPreview(
      await loadModelingDatasetSource(projectId, client),
      snapshotInput
    );
    if(snapshotInput.previewHash!==preview.previewHash){
      throw Object.assign(new Error('数据集预览或来源已变化，请重新预览并确认后再冻结。'),{code:'MODELING_PREVIEW_CHANGED'});
    }
    if (!preview.metrics.includedCount) {
      const error = new Error("No eligible Reaction rows are available for this snapshot. Review the exclusion reasons first.");
      error.code = "MODELING_DATASET_EMPTY";
      error.details = { metrics: preview.metrics, rows: preview.rows };
      throw error;
    }

    await client.query(
      `INSERT INTO modeling_dataset_snapshots (
        id, project_id, name, schema_version, feature_profile, target_type,
        information_cutoff, split_strategy, test_fraction, status,
        total_row_count, included_row_count, excluded_row_count,
        train_row_count, test_row_count, group_count, split_ready,
        created_by, created_at, immutable
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10,
        $11, $12, $13,
        $14, $15, $16, $17,
        'researcher', $18, TRUE
      )`,
      [
        snapshotId, projectId, snapshotInput.name, preview.schemaVersion,
        preview.featureProfile, preview.target, preview.informationCutoff,
        preview.splitStrategy, preview.testFraction, preview.status,
        preview.metrics.totalCount, preview.metrics.includedCount,
        preview.metrics.excludedCount, preview.metrics.trainCount,
        preview.metrics.testCount, preview.metrics.groupCount,
        preview.metrics.splitReady, createdAt
      ]
    );

    for (const row of preview.rows) {
      await client.query(
        `INSERT INTO modeling_dataset_rows (
          id, snapshot_id, project_id, source_reaction_id,
          reaction_revision_number, source_evidence_id,
          reaction_observed_at, reaction_available_at,
          reaction_structure_encoding_id, encoding_created_at,
          eligibility_status, exclusion_reasons, partition, group_key,
          target_value, features, provenance, created_at
        ) VALUES (
          $1, $2, $3, $4,
          $5, $6,
          $7, $8,
          $9, $10,
          $11, $12::jsonb, $13, $14,
          $15::jsonb, $16::jsonb, $17::jsonb, $18
        )`,
        [
          makeId("MDR"), snapshotId, projectId, row.sourceReactionId,
          row.reactionRevisionNumber, row.sourceEvidenceId,
          row.reactionObservedAt, row.reactionAvailableAt,
          row.reactionEncodingId, row.encodingCreatedAt,
          row.eligibilityStatus, JSON.stringify(row.exclusionReasons),
          row.partition, row.groupKey, JSON.stringify(row.targetValue),
          JSON.stringify(row.features), JSON.stringify(row.provenance), createdAt
        ]
      );
    }

    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: createdAt,
      type: "modeling-dataset-snapshot-created",
      title: "Immutable modeling dataset snapshot created",
      detail: `${snapshotInput.name} froze ${preview.metrics.includedCount} eligible Reaction row${preview.metrics.includedCount === 1 ? "" : "s"} and retained ${preview.metrics.excludedCount} exclusion decision${preview.metrics.excludedCount === 1 ? "" : "s"}.`,
      entityType: "modeling-dataset",
      entityId: snapshotId,
      actorType: "researcher",
      payload: {
        target: preview.target,
        informationCutoff: preview.informationCutoff,
        splitStrategy: preview.splitStrategy,
        testFraction: preview.testFraction,
        status: preview.status,
        metrics: preview.metrics,
        schemaVersion: preview.schemaVersion,
        featureProfile: preview.featureProfile,
        previewHash:preview.previewHash
      }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return getModelingDatasetSnapshot(projectId, snapshotId);
}

export async function getBaselineModelReadiness(projectId, snapshotId) {
  return assessBaselineModelReadiness(
    await getModelingDatasetSnapshot(projectId, snapshotId)
  );
}

export async function listBaselineModelRuns(projectId) {
  const projectResult = await query("SELECT id FROM projects WHERE id = $1", [projectId]);
  if (!projectResult.rowCount) throw new Error("Research project not found");
  const result = await query(
    `SELECT model_run.*, snapshot.name AS snapshot_name
     FROM baseline_model_runs model_run
     JOIN modeling_dataset_snapshots snapshot
       ON snapshot.project_id = model_run.project_id
      AND snapshot.id = model_run.snapshot_id
     WHERE model_run.project_id = $1
     ORDER BY model_run.created_at DESC, model_run.id DESC`,
    [projectId]
  );
  return result.rows.map((row) => mapBaselineModelRun(row));
}

export async function getBaselineModelRun(projectId, runId) {
  const result = await query(
    `SELECT model_run.*, snapshot.name AS snapshot_name
     FROM baseline_model_runs model_run
     JOIN modeling_dataset_snapshots snapshot
       ON snapshot.project_id = model_run.project_id
      AND snapshot.id = model_run.snapshot_id
     WHERE model_run.project_id = $1 AND model_run.id = $2`,
    [projectId, runId]
  );
  if (!result.rowCount) throw new Error("Baseline model run not found");
  return mapBaselineModelRun(result.rows[0], { includeDetail: true });
}

export async function createBaselineModelRun(projectId, input) {
  const snapshot = await getModelingDatasetSnapshot(projectId, input.snapshotId);
  const trained = trainBaselineModel(snapshot, input);
  const runId = makeId("MLR");
  const createdAt = new Date();
  await withTransaction(async (client) => {
    const projectResult = await client.query(
      "SELECT * FROM projects WHERE id = $1 FOR UPDATE",
      [projectId]
    );
    if (!projectResult.rowCount) throw new Error("Research project not found");
    const project = projectResult.rows[0];
    if (project.id === PUBLIC_PROJECT_ID) {
      throw new Error("The public simulation sandbox is read-only. Create a private project to train baseline models.");
    }
    if (project.status !== "active") {
      throw new Error("Archived projects are read-only. Restore the project before training a baseline model.");
    }
    const snapshotResult = await client.query(
      `SELECT id FROM modeling_dataset_snapshots
       WHERE project_id = $1 AND id = $2 AND split_ready = TRUE
       FOR SHARE`,
      [projectId, input.snapshotId]
    );
    if (!snapshotResult.rowCount) {
      throw new Error("The selected modeling snapshot is no longer available or ready.");
    }
    if(!(await modelingSnapshotSourceStatus(client,projectId,snapshot.rows)).available){
      throw Object.assign(new Error('建模来源已失效或不属于实测／报告依据，请重新核对数据集。'),{code:'MODELING_SOURCE_UNAVAILABLE'});
    }

    await client.query(
      `INSERT INTO baseline_model_runs (
        id, project_id, snapshot_id, name, target_type, status,
        algorithm, algorithm_version, feature_profile, evaluation_protocol,
        random_seed, parameters, readiness, metrics, uncertainty,
        diagnostics, artifact, predictions, created_by, created_at, immutable
      ) VALUES (
        $1, $2, $3, $4, $5, 'completed',
        $6, $7, $8, $9,
        $10, $11::jsonb, $12::jsonb, $13::jsonb, $14::jsonb,
        $15::jsonb, $16::jsonb, $17::jsonb, 'researcher', $18, TRUE
      )`,
      [
        runId, projectId, snapshot.id, input.name, trained.target,
        trained.algorithm, trained.algorithmVersion, trained.featureProfile,
        trained.evaluationProtocol, trained.randomSeed,
        JSON.stringify(trained.parameters), JSON.stringify(trained.readiness),
        JSON.stringify(trained.metrics), JSON.stringify(trained.uncertainty),
        JSON.stringify(trained.diagnostics), JSON.stringify(trained.artifact),
        JSON.stringify(trained.predictions), createdAt
      ]
    );

    const primaryMetric = trained.target === "yield-percent"
      ? `held-out MAE ${trained.metrics.model.test.mae}`
      : `held-out accuracy ${trained.metrics.model.test.accuracy}`;
    await insertAuditEvent(client, projectId, {
      id: makeId("EVT"),
      cycle: project.cycle,
      timestamp: createdAt,
      type: "baseline-model-run-completed",
      title: "Baseline model run completed",
      detail: `${input.name} trained ${trained.algorithm} on immutable snapshot ${snapshot.name}; ${primaryMetric}.`,
      entityType: "baseline-model-run",
      entityId: runId,
      actorType: "researcher",
      modelVersion: trained.algorithmVersion,
      payload: {
        snapshotId: snapshot.id,
        snapshotName: snapshot.name,
        target: trained.target,
        algorithm: trained.algorithm,
        algorithmVersion: trained.algorithmVersion,
        featureProfile: trained.featureProfile,
        evaluationProtocol: trained.evaluationProtocol,
        randomSeed: trained.randomSeed,
        parameters: trained.parameters,
        metrics: trained.metrics,
        uncertainty: trained.uncertainty,
        diagnostics: trained.diagnostics
      }
    });
    await client.query("UPDATE projects SET updated_at = NOW() WHERE id = $1", [projectId]);
  });
  return getBaselineModelRun(projectId, runId);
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
    if(project.deleted_at)throw new Error('请在回收站中恢复此项目。');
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

async function purgeProjectRuntimeState(client, projectId) {
  await client.query('DELETE FROM research_cycle_events WHERE cycle_id IN(SELECT id FROM research_cycles WHERE project_id=$1)',[projectId]);
  await client.query('DELETE FROM research_cycle_rounds WHERE cycle_id IN(SELECT id FROM research_cycles WHERE project_id=$1)',[projectId]);
  await client.query('DELETE FROM research_cycles WHERE project_id=$1',[projectId]);
  await client.query('DELETE FROM experiment_result_file_links WHERE project_id=$1',[projectId]);
  await client.query('DELETE FROM experiment_result_revisions WHERE project_id=$1',[projectId]);
  await client.query('DELETE FROM research_proposal_reviews WHERE project_id=$1',[projectId]);
  const runFilter = "SELECT id FROM agent_runs WHERE project_id = $1";
  const intakeFilter = "SELECT id FROM agent_research_intakes WHERE project_id = $1";
  const threadFilter = "SELECT id FROM agent_conversation_threads WHERE project_id = $1";
  const memoryFilter = `
    SELECT id
    FROM agent_memory_items
    WHERE project_id = $1
       OR created_in_run_id IN (${runFilter})`;

  // Memory is append-only during normal operation. Project deletion is the
  // explicit lifecycle reset, so remove its dependent ledger rows first and
  // avoid relying on a cascading delete to invoke append-only triggers.
  await client.query(`DELETE FROM agent_memory_promotion_decisions
    WHERE candidate_memory_id IN (${memoryFilter})
       OR promoted_memory_id IN (${memoryFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_memory_embedding_events
    WHERE memory_id IN (${memoryFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_memory_embeddings
    WHERE memory_id IN (${memoryFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_memory_verifications
    WHERE memory_id IN (${memoryFilter})
       OR run_id IN (${runFilter})
       OR project_id = $1`, [projectId]);
  await client.query(`DELETE FROM agent_memory_relations
    WHERE source_memory_id IN (${memoryFilter})
       OR target_memory_id IN (${memoryFilter})
       OR run_id IN (${runFilter})
       OR project_id = $1`, [projectId]);
  await client.query(`DELETE FROM agent_memory_access_grants
    WHERE memory_id IN (${memoryFilter})
       OR run_id IN (${runFilter})
       OR project_id = $1`, [projectId]);
  await client.query(`DELETE FROM agent_memory_links
    WHERE memory_id IN (${memoryFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_memory_manifest_decisions
    WHERE manifest_id IN (
      SELECT id FROM agent_memory_manifests
      WHERE project_id = $1 OR run_id IN (${runFilter})
    )
       OR run_id IN (${runFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_memory_events
    WHERE memory_id IN (${memoryFilter})
       OR run_id IN (${runFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_memory_items
    WHERE id IN (${memoryFilter})`, [projectId]);

  // Context manifests are also append-only and are owned by the project's
  // runs. Remove their evaluation rows before the manifests themselves so
  // the later project cascade does not invoke those triggers.
  const contextManifestFilter = `SELECT id FROM agent_context_manifests WHERE run_id IN (${runFilter})`;
  await client.query(`DELETE FROM agent_context_contract_evaluations
    WHERE run_id IN (${runFilter})
       OR context_manifest_id IN (${contextManifestFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_context_manifests
    WHERE run_id IN (${runFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_memory_manifests
    WHERE project_id = $1 OR run_id IN (${runFilter})`, [projectId]);

  await client.query(`DELETE FROM agent_online_literature_acquisitions WHERE project_id = $1 OR run_id IN (${runFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_online_literature_candidate_decisions WHERE run_id IN (${runFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_approval_requests WHERE run_id IN (${runFilter})`, [projectId]);
  await client.query("DELETE FROM agent_autopilot_decisions WHERE project_id = $1", [projectId]);
  await client.query("DELETE FROM agent_project_autopilot_policies WHERE project_id = $1", [projectId]);

  await client.query(`DELETE FROM agent_research_intake_events WHERE intake_id IN (${intakeFilter}) OR run_id IN (${runFilter})`, [projectId]);
  await client.query(`DELETE FROM agent_conversation_supervisor_turns WHERE project_id = $1 OR intake_id IN (${intakeFilter}) OR thread_id IN (${threadFilter})`, [projectId]);
  await client.query("DELETE FROM agent_research_intakes WHERE project_id = $1", [projectId]);
  await client.query("DELETE FROM agent_conversation_messages WHERE project_id = $1", [projectId]);
  await client.query("DELETE FROM agent_conversation_threads WHERE project_id = $1", [projectId]);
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
        (SELECT COUNT(*)::integer FROM modeling_dataset_snapshots snapshot WHERE snapshot.project_id = p.id) AS modeling_dataset_count,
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
    await purgeProjectRuntimeState(client, projectId);
    await client.query("DELETE FROM projects WHERE id = $1", [projectId]);
    return {
      deleted: true,
      projectId,
      deletedCounts: {
        evidence: project.evidence_count,
        auditEvents: project.audit_event_count,
        hypotheses: project.hypothesis_count,
        reactions: project.reaction_count,
        modelingDatasets: project.modeling_dataset_count,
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

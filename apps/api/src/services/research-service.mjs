import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { encodeReaction, getChemistryToolkitInfo } from "@auto-r/chemistry";
import {
  approveCandidate,
  generateCandidates,
  publicState,
  recordExperimentResult,
  rejectCandidate
} from "../../../../packages/research-core/src/research-engine.mjs";
import {
  validateEvidenceDeletionInput,
  validateEvidenceInput,
  validateExperimentFeedbackInput,
  validateHypothesisEvidenceLinkInput,
  validateHypothesisInput,
  validateLandscapeClaimInput,
  validateLandscapeClaimRevisionInput,
  validateOpportunityInput,
  validateOpportunityPromotionInput,
  validateOpportunityRevisionInput,
  validateOpportunityStatusInput,
  validateKnowledgeReturnInput,
  validateBaselineModelRunInput,
  validateModelingDatasetPreviewInput,
  validateModelingDatasetSnapshotInput,
  validateProjectDeletionInput,
  validateProjectRelationEndInput,
  validateProjectRelationInput,
  validateProgramDeletionInput,
  validateProgramInput,
  validateProjectInput,
  validateResearchBriefInput,
  validateReactionInput
} from "../../../../packages/contracts/src/research-contracts.mjs";
import {
  appendEvidence,
  appendReaction,
  appendReactionEncodings,
  archiveProgram,
  archiveProject,
  createHypothesis,
  createProgramKnowledgeReturn,
  createProjectRelation,
  createLandscapeClaim,
  createBaselineModelRun,
  createModelingDatasetSnapshot,
  createResearchOpportunity,
  createProgram,
  createProject,
  deleteEvidence,
  deleteLandscapeClaim,
  deleteResearchOpportunity,
  deleteProgram,
  deleteProject,
  endProjectRelation,
  getHypothesisHistory,
  getBaselineModelReadiness,
  getBaselineModelRun,
  getModelingDatasetSnapshot,
  getProgramLandscape,
  getProjectConnections,
  getStorageStatus,
  linkHypothesisEvidence,
  listAuditEvents,
  listBaselineModelRuns,
  listModelingDatasetSnapshots,
  listPrograms,
  listProjects,
  loadState,
  resetState,
  changeResearchOpportunityStatus,
  commitExperimentFeedback,
  promoteResearchOpportunity,
  previewModelingDataset,
  retireLandscapeClaim,
  reviseLandscapeClaim,
  reviseResearchOpportunity,
  reviseReaction,
  reviseHypothesis,
  restoreProgram,
  restoreProject,
  saveState
} from "../repositories/research-state-repository.mjs";
import {
  getResearchBrief,
  saveResearchBrief
} from "../repositories/research-brief-repository.mjs";
import {
  getLatestLiteratureStorageMaintenance,
  getLiteratureStorageRoot,
  reconcileLiteratureStorage
} from "./literature-service.mjs";
import { getModelProviderStatus } from "./model-provider-config.mjs";
import { getAgentModelAdapterStatus } from "./model-adapter-service.mjs";

const runFile = promisify(execFile);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const runtimeRoot = process.env.AUTO_R_RUNTIME_ROOT || path.join(projectRoot, "runtime");
const literatureStorageRoot = getLiteratureStorageRoot();
const logPath = path.join(runtimeRoot, "auto-r.log");
const databaseVolumeName = "auto-research-chemistry_postgres-data";

export async function getResearchState(projectId) {
  return publicState(await loadState(projectId));
}

export async function getSystemStatus() {
  const [storage, chemistry, modelProvider, modelAdapter] = await Promise.all([
    getStorageStatus(),
    getChemistryToolkitInfo(),
    getModelProviderStatus(),
    getAgentModelAdapterStatus()
  ]);
  const isolatedWorkspace = process.env.AUTO_R_WORKSPACE_CHILD === "1";
  return {
    api: { status: "online", label: "Connected", transport: "REST" },
    engine: { status: "online", label: "Local rule engine", agentic: false },
    storage: {
      status: "online",
      label: `PostgreSQL | ${storage.name}`,
      durable: true,
      database: storage.name,
      locations: {
        database: {
          kind: "docker-volume",
          name: isolatedWorkspace ? "isolated-account-schema" : databaseVolumeName,
          label: isolatedWorkspace ? "Isolated PostgreSQL account workspace" : "Docker-managed PostgreSQL volume"
        },
        literature: {
          kind: "folder",
          path: isolatedWorkspace ? null : literatureStorageRoot,
          redacted: isolatedWorkspace,
          label: isolatedWorkspace ? "Isolated account literature storage" : "Original literature PDFs"
        },
        logs: {
          kind: "file",
          path: isolatedWorkspace ? null : logPath,
          redacted: isolatedWorkspace,
          label: isolatedWorkspace ? "Isolated account workspace log" : "Local service log"
        }
      },
      maintenance: getLatestLiteratureStorageMaintenance()
    },
    agent: {
      status: "foundation-ready",
      label: "Harness foundation ready",
      provider: modelProvider.status === "configured" ? modelProvider.baseUrl : null,
      model: modelProvider.status === "configured" ? modelProvider.model : null,
      modelAdapter,
      message: modelAdapter.enabled
        ? "The ModelAdapter feature flag is enabled; all model responses remain subject to Context, Tool, Citation, Verifier and researcher gates."
        : modelProvider.status === "configured"
          ? "The governed Agent Runtime foundation is connected without model execution. Enable the ModelAdapter feature flag only for a controlled experiment."
          : "The governed Agent Runtime foundation is connected without model execution. Model Provider credentials and the ModelAdapter feature flag are not active."
    },
    modelProvider,
    chemistry: { status: "online", label: `${chemistry.toolkit} ${chemistry.toolkitVersion}`, ...chemistry }
  };
}

export async function openLocalStorageFolder(payload = {}) {
  if (payload.target !== "literature") {
    throw new Error("Only the literature storage folder can be opened");
  }
  if (process.platform !== "darwin") {
    throw new Error("Open Folder is currently available only on macOS");
  }
  await mkdir(literatureStorageRoot, { recursive: true });
  await runFile("open", [literatureStorageRoot]);
  return {
    opened: true,
    target: "literature",
    path: literatureStorageRoot
  };
}

export async function checkLiteratureStorage() {
  return {
    maintenance: await reconcileLiteratureStorage({ trigger: "manual" })
  };
}

export async function getResearchProjects() {
  return { projects: await listProjects() };
}

export async function getProjectResearchBrief(projectId) {
  return getResearchBrief(projectId);
}

export async function saveProjectResearchBrief(projectId, payload) {
  return saveResearchBrief(projectId, validateResearchBriefInput(payload));
}

export async function getResearchPrograms() {
  return { programs: await listPrograms() };
}

export async function getResearchProgramLandscape(programId) {
  return getProgramLandscape(programId);
}

export async function getResearchProjectConnections(projectId) {
  return getProjectConnections(projectId);
}

export async function addResearchProjectRelation(projectId, payload) {
  return createProjectRelation(projectId, validateProjectRelationInput(payload));
}

export async function endResearchProjectRelation(projectId, relationId, payload) {
  return endProjectRelation(
    projectId,
    relationId,
    validateProjectRelationEndInput(payload)
  );
}

export async function returnProjectKnowledgeToProgram(projectId, payload) {
  return createProgramKnowledgeReturn(projectId, validateKnowledgeReturnInput(payload));
}

export async function addResearchLandscapeClaim(programId, payload) {
  return createLandscapeClaim(programId, validateLandscapeClaimInput(payload));
}

export async function updateResearchLandscapeClaim(programId, claimId, payload) {
  return reviseLandscapeClaim(
    programId,
    claimId,
    validateLandscapeClaimRevisionInput(payload)
  );
}

export async function retireResearchLandscapeClaim(programId, claimId) {
  return retireLandscapeClaim(programId, claimId);
}

export async function permanentlyDeleteResearchLandscapeClaim(programId, claimId) {
  return deleteLandscapeClaim(programId, claimId);
}

export async function addResearchOpportunity(programId, payload) {
  return createResearchOpportunity(programId, validateOpportunityInput(payload));
}

export async function updateResearchOpportunity(programId, opportunityId, payload) {
  return reviseResearchOpportunity(
    programId,
    opportunityId,
    validateOpportunityRevisionInput(payload)
  );
}

export async function permanentlyDeleteResearchOpportunity(programId, opportunityId) {
  return deleteResearchOpportunity(programId, opportunityId);
}

export async function updateResearchOpportunityStatus(programId, opportunityId, payload) {
  return changeResearchOpportunityStatus(
    programId,
    opportunityId,
    validateOpportunityStatusInput(payload)
  );
}

export async function promoteOpportunityToProject(programId, opportunityId, payload) {
  return promoteResearchOpportunity(
    programId,
    opportunityId,
    validateOpportunityPromotionInput(payload)
  );
}

export async function createResearchProgram(payload) {
  return { program: await createProgram(validateProgramInput(payload)) };
}

export async function archiveResearchProgram(programId) {
  return { program: await archiveProgram(programId) };
}

export async function restoreResearchProgram(programId) {
  return { program: await restoreProgram(programId) };
}

export async function permanentlyDeleteResearchProgram(programId, payload) {
  const { confirmationName } = validateProgramDeletionInput(payload);
  return deleteProgram(programId, confirmationName);
}

export async function createResearchProject(payload) {
  return publicState(await createProject(validateProjectInput(payload)));
}

export async function archiveResearchProject(projectId) {
  return publicState(await archiveProject(projectId));
}

export async function restoreResearchProject(projectId) {
  return publicState(await restoreProject(projectId));
}

export async function permanentlyDeleteResearchProject(projectId, payload) {
  const { confirmationName } = validateProjectDeletionInput(payload);
  return deleteProject(projectId, confirmationName);
}

export async function addProjectEvidence(projectId, payload) {
  return publicState(await appendEvidence(projectId, validateEvidenceInput(payload)));
}

export async function permanentlyDeleteProjectEvidence(projectId, evidenceId, payload) {
  validateEvidenceDeletionInput(payload);
  return publicState(await deleteEvidence(projectId, evidenceId));
}

export async function addProjectReaction(projectId, payload) {
  const reaction = validateReactionInput(payload);
  const encoding = await encodeReaction(reaction.components);
  return publicState(await appendReaction(projectId, reaction, encoding));
}

export async function reviseProjectReaction(projectId, reactionId, payload) {
  const reaction = validateReactionInput(payload);
  const encoding = await encodeReaction(reaction.components);
  return publicState(await reviseReaction(projectId, reactionId, reaction, encoding));
}

export async function encodeExistingProjectReactions(projectId) {
  const state = await loadState(projectId);
  const unencoded = state.reactions.filter((reaction) => reaction.encodingStatus === "unvalidated");
  const reactionEncodings = await Promise.all(unencoded.map(async (reaction) => ({
    reactionId: reaction.id,
    encoding: await encodeReaction(reaction.components)
  })));
  return publicState(await appendReactionEncodings(projectId, reactionEncodings));
}

export async function previewProjectModelingDataset(projectId, payload) {
  return previewModelingDataset(
    projectId,
    validateModelingDatasetPreviewInput(payload)
  );
}

export async function getProjectModelingDatasetSnapshots(projectId) {
  return { snapshots: await listModelingDatasetSnapshots(projectId) };
}

export async function getProjectModelingDatasetSnapshot(projectId, snapshotId) {
  return { snapshot: await getModelingDatasetSnapshot(projectId, snapshotId) };
}

export async function addProjectModelingDatasetSnapshot(projectId, payload) {
  return {
    snapshot: await createModelingDatasetSnapshot(
      projectId,
      validateModelingDatasetSnapshotInput(payload)
    )
  };
}

export async function getProjectBaselineModelReadiness(projectId, snapshotId) {
  return { readiness: await getBaselineModelReadiness(projectId, snapshotId) };
}

export async function getProjectBaselineModelRuns(projectId) {
  return { runs: await listBaselineModelRuns(projectId) };
}

export async function getProjectBaselineModelRun(projectId, runId) {
  return { run: await getBaselineModelRun(projectId, runId) };
}

export async function addProjectBaselineModelRun(projectId, payload) {
  return {
    run: await createBaselineModelRun(
      projectId,
      validateBaselineModelRunInput(payload)
    )
  };
}

function csvCell(value) {
  if (value == null) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function reactionValues(reaction, role, field = "smiles") {
  return reaction.components
    .filter((component) => component.role === role && component[field])
    .map((component) => component[field])
    .join(".");
}

export async function exportProjectReactions(projectId) {
  const state = await loadState(projectId);
  const evidenceById=new Map(state.evidence.map(e=>[e.id,e]));
  const columns = [
    "reaction_id",
    "title",
    "outcome",
    "reaction_smiles",
    "encoding_status",
    "canonical_reaction_smiles",
    "encoding_toolkit",
    "encoding_toolkit_version",
    "encoding_profile",
    "reactant_smiles",
    "product_smiles",
    "reagent_smiles",
    "catalyst_smiles",
    "ligand_smiles",
    "base_smiles",
    "additive_smiles",
    "solvent_smiles",
    "component_names",
    "temperature_c",
    "duration_hours",
    "yield_percent",
    "selectivity_percent",
    "observed_at",
    "available_to_system_at",
    "source_evidence_id",
    "component_encodings_json",
    "record_purpose",
    "evidence_basis",
    "timestamp_meaning"
  ];
  const rows = state.reactions.map((reaction) => [
    reaction.id,
    reaction.title,
    reaction.outcome,
    reaction.reactionSmiles,
    reaction.encodingStatus,
    reaction.canonicalReactionSmiles,
    reaction.encodingToolkit,
    reaction.encodingToolkitVersion,
    reaction.encodingProfile,
    reactionValues(reaction, "reactant"),
    reactionValues(reaction, "product"),
    reactionValues(reaction, "reagent"),
    reactionValues(reaction, "catalyst"),
    reactionValues(reaction, "ligand"),
    reactionValues(reaction, "base"),
    reactionValues(reaction, "additive"),
    reactionValues(reaction, "solvent"),
    reaction.components.map((component) => component.name).filter(Boolean).join(" | "),
    reaction.temperatureC,
    reaction.durationHours,
    reaction.yieldPercent,
    reaction.selectivityPercent,
    reaction.observedAt,
    reaction.availableToSystemAt,
    reaction.sourceEvidenceId,
    JSON.stringify(reaction.components.map((component) => ({
      id: component.id,
      role: component.role,
      rawSmiles: component.smiles,
      status: component.structureStatus,
      canonicalSmiles: component.canonicalSmiles,
      descriptors: component.descriptors,
      fingerprintRadius: component.fingerprintRadius,
      fingerprintBits: component.fingerprintBits,
      morganFingerprint: component.morganFingerprint,
      error: component.encodingError
    }))),
    evidenceById.get(reaction.sourceEvidenceId)?.provenance?.recordContract==='planned-reaction-v1'?'planned-target':'reaction-record',
    evidenceById.get(reaction.sourceEvidenceId)?.evidenceBasis||'',
    evidenceById.get(reaction.sourceEvidenceId)?.provenance?.timestampMeaning||''
  ]);
  const csv = [columns, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n") + "\r\n";
  const safeName = state.project.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80) || state.project.id.toLowerCase();
  return { csv, filename: `${safeName}-reactions.csv` };
}

export async function exportProjectModelingDataset(projectId, snapshotId) {
  const snapshot = await getModelingDatasetSnapshot(projectId, snapshotId);
  const columns = [
    "snapshot_id",
    "schema_version",
    "feature_profile",
    "target_type",
    "information_cutoff",
    "split_strategy",
    "test_fraction",
    "row_id",
    "source_reaction_id",
    "reaction_revision_number",
    "source_evidence_id",
    "reaction_available_at",
    "eligibility_status",
    "exclusion_reason_codes",
    "partition",
    "group_key",
    "target_value",
    "canonical_reaction_smiles",
    "temperature_c",
    "duration_hours",
    "components_json",
    "provenance_json"
  ];
  const rows = snapshot.rows.map((row) => [
    snapshot.id,
    snapshot.schemaVersion,
    snapshot.featureProfile,
    snapshot.target,
    snapshot.informationCutoff,
    snapshot.splitStrategy,
    snapshot.testFraction,
    row.id,
    row.sourceReactionId,
    row.reactionRevisionNumber,
    row.sourceEvidenceId,
    row.reactionAvailableAt,
    row.eligibilityStatus,
    row.exclusionReasons.map((reason) => reason.code).join("|"),
    row.partition,
    row.groupKey,
    row.targetValue == null ? "" : row.targetValue,
    row.features.canonicalReactionSmiles || "",
    row.features.conditions?.temperatureC ?? "",
    row.features.conditions?.durationHours ?? "",
    JSON.stringify(row.features.components || []),
    JSON.stringify(row.provenance)
  ]);
  const csv = [columns, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n") + "\r\n";
  const safeName = snapshot.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80) || snapshot.id.toLowerCase();
  return { csv, filename: `${safeName}-snapshot.csv` };
}

export async function addProjectHypothesis(projectId, payload) {
  return publicState(await createHypothesis(projectId, validateHypothesisInput(payload)));
}

export async function reviseProjectHypothesis(projectId, hypothesisId, payload) {
  return publicState(
    await reviseHypothesis(projectId, hypothesisId, validateHypothesisInput(payload))
  );
}

export async function addHypothesisEvidenceLink(projectId, hypothesisId, payload) {
  return publicState(
    await linkHypothesisEvidence(
      projectId,
      hypothesisId,
      validateHypothesisEvidenceLinkInput(payload)
    )
  );
}

export async function getProjectHypothesisHistory(projectId, hypothesisId) {
  return getHypothesisHistory(projectId, hypothesisId);
}

export async function getProjectAuditEvents(projectId) {
  return { events: await listAuditEvents(projectId) };
}

export async function resetResearchState(projectId) {
  return publicState(await resetState(projectId));
}

function assertDecisionReady(state) {
  const testable = state.hypotheses.filter((hypothesis) => hypothesis.status !== "retired");
  if (testable.length < 2) {
    throw new Error("Candidate generation requires at least two non-retired competing hypotheses.");
  }
}

async function mutateProject(projectId, operation) {
  const current = await loadState(projectId);
  if (current.project.status !== "active") {
    throw new Error("Archived projects are read-only. Restore the project before continuing research.");
  }
  const next = operation(current);
  return publicState(await saveState(next));
}

export async function generateExperimentCandidates(projectId) {
  return mutateProject(projectId, (state) => {
    assertDecisionReady(state);
    return generateCandidates(state);
  });
}

export async function approveExperimentCandidate(projectId, candidateId) {
  return mutateProject(projectId, (state) => approveCandidate(state, candidateId));
}

export async function deferExperimentCandidate(projectId, candidateId, reason) {
  return mutateProject(projectId, (state) => rejectCandidate(state, candidateId, reason));
}

export async function submitExperimentResult(projectId, experimentId, payload) {
  const input = validateExperimentFeedbackInput(payload);
  const current = await loadState(projectId);
  if (current.project.status !== "active") {
    throw new Error("Archived projects are read-only. Restore the project before recording a result.");
  }
  const experiment = current.experiments.find((item) => item.id === experimentId);
  if (!experiment) throw new Error("Experiment not found");
  if (experiment.status !== "awaiting-result") {
    if (experiment.result?.submissionKey === input.submissionKey) return publicState(current);
    const error = new Error("This experiment already has a different confirmed result");
    error.code = "EXPERIMENT_RESULT_CONFLICT";
    throw error;
  }

  const identity = {
    resultId: `RES-${crypto.randomUUID()}`,
    evidenceId: `EVD-${crypto.randomUUID()}`,
    reactionId: `RXN-${crypto.randomUUID()}`,
    completedAt: new Date().toISOString()
  };
  const next = recordExperimentResult(current, experimentId, input, identity);
  const encoding = await encodeReaction(input.reaction.components);
  try {
    return publicState(await commitExperimentFeedback(
      next,
      { ...input, experimentId },
      encoding
    ));
  } catch (error) {
    if (!/research state changed in another request/i.test(error.message)) throw error;
    const latest = await loadState(projectId);
    const completed = latest.experiments.find((item) => item.id === experimentId);
    if (completed?.result?.submissionKey === input.submissionKey) return publicState(latest);
    throw error;
  }
}

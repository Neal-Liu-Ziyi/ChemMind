import {
  approveCandidate,
  generateCandidates,
  publicState,
  recordExperimentResult,
  rejectCandidate
} from "../../../../packages/research-core/src/research-engine.mjs";
import {
  validateEvidenceInput,
  validateProjectDeletionInput,
  validateProjectInput
} from "../../../../packages/contracts/src/research-contracts.mjs";
import {
  appendEvidence,
  archiveProject,
  createProject,
  deleteProject,
  getStorageStatus,
  listAuditEvents,
  listProjects,
  loadState,
  resetState,
  restoreProject,
  saveState
} from "../repositories/research-state-repository.mjs";

export async function getResearchState(projectId) {
  return publicState(await loadState(projectId));
}

export async function getSystemStatus() {
  const storage = await getStorageStatus();
  return {
    api: { status: "online", label: "Connected", transport: "REST" },
    engine: { status: "online", label: "Local rule engine", agentic: false },
    storage: {
      status: "online",
      label: `PostgreSQL | ${storage.name}`,
      durable: true,
      database: storage.name
    },
    agent: {
      status: "not-configured",
      label: "Not configured",
      provider: null,
      model: null,
      message: "No model, literature retrieval tool, chemistry tool, or laboratory adapter is connected. The current candidate generator is deterministic and is not an AI agent."
    }
  };
}

export async function getResearchProjects() {
  return { projects: await listProjects() };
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

export async function getProjectAuditEvents(projectId) {
  return { events: await listAuditEvents(projectId) };
}

export async function resetResearchState(projectId) {
  return publicState(await resetState(projectId));
}

function assertDecisionReady(state) {
  if (!state.hypotheses.length) {
    throw new Error("This project has no hypotheses yet. Hypothesis authoring is the next development stage.");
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
  return mutateProject(
    projectId,
    (state) => recordExperimentResult(state, experimentId, payload)
  );
}

import {
  approveCandidate,
  generateCandidates,
  publicState,
  recordExperimentResult,
  rejectCandidate
} from "../../../../packages/research-core/src/research-engine.mjs";
import {
  loadState,
  resetState,
  saveState
} from "../repositories/research-state-repository.mjs";

export async function getResearchState() {
  return publicState(await loadState());
}

export function getSystemStatus() {
  return {
    api: { status: "online", label: "Connected", transport: "REST" },
    engine: { status: "online", label: "Local rule engine", agentic: false },
    storage: { status: "online", label: "Local JSON ledger", durable: true },
    agent: {
      status: "not-configured",
      label: "Not configured",
      provider: null,
      model: null,
      message: "No model, literature retrieval tool, chemistry tool, or laboratory adapter is connected. The current candidate generator is deterministic and is not an AI agent."
    }
  };
}

export async function resetResearchState() {
  return publicState(await resetState());
}

export async function generateExperimentCandidates() {
  const next = generateCandidates(await loadState());
  await saveState(next);
  return publicState(next);
}

export async function approveExperimentCandidate(candidateId) {
  const next = approveCandidate(await loadState(), candidateId);
  await saveState(next);
  return publicState(next);
}

export async function deferExperimentCandidate(candidateId, reason) {
  const next = rejectCandidate(await loadState(), candidateId, reason);
  await saveState(next);
  return publicState(next);
}

export async function submitExperimentResult(experimentId, payload) {
  const next = recordExperimentResult(await loadState(), experimentId, payload);
  await saveState(next);
  return publicState(next);
}

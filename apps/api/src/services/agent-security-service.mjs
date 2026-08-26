import {
  getAgentSecurityStatus,
  getRunSecurityStatus
} from "../repositories/agent-security-repository.mjs";

export async function getAgentSecurityBoundary() {
  return getAgentSecurityStatus();
}

export async function getAgentRunSecurityBoundary(runId) {
  return getRunSecurityStatus(runId);
}

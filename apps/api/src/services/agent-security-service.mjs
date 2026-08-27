import {
  getAgentSecurityStatus,
  getRunSecurityStatus,
  revokeRunResources
} from "../repositories/agent-security-repository.mjs";
import { validateKillSwitchInput } from "@auto-r/contracts/agent";
import { detectOsSandbox } from "@auto-r/agent";

export async function getAgentSecurityBoundary() {
  const [status, isolation] = await Promise.all([
    getAgentSecurityStatus(),
    detectOsSandbox()
  ]);
  return {
    ...status,
    boundary: {
      ...status.boundary,
      processIsolationAvailable: isolation.available,
      processIsolationType: isolation.type
    }
  };
}

export async function getAgentRunSecurityBoundary(runId) {
  return getRunSecurityStatus(runId);
}

export async function activateAgentRunKillSwitch(runId, payload) {
  const input = validateKillSwitchInput(payload);
  return revokeRunResources(runId, input.reason);
}

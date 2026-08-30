import { buildEnvironmentObservation, verifyEnvironmentObservation } from "@auto-r/agent";
import { validateEnvironmentObservationRequestInput } from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { listRunAgentEnvironmentObservations, recordAgentEnvironmentObservation } from "../repositories/agent-environment-repository.mjs";
import { getAgentRunSecurityBoundary, getAgentSecurityBoundary } from "./agent-security-service.mjs";
import { getPythonWorkerStatus } from "./python-worker-service.mjs";
import { getAgentProviderHealthStatus } from "./model-adapter-service.mjs";

export async function observeAgentRunEnvironment(runId, payload, dependencies = {}) {
  const input = (dependencies.validate || validateEnvironmentObservationRequestInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)) throw new Error("Terminal Run cannot create a new Environment Observation");
  const [globalSecurity, runSecurity, pythonWorker, providerHealth] = await Promise.all([
    (dependencies.getGlobalSecurity || getAgentSecurityBoundary)(),
    (dependencies.getRunSecurity || getAgentRunSecurityBoundary)(runId),
    (dependencies.getPythonWorker || getPythonWorkerStatus)(),
    (dependencies.getProviderHealth || getAgentProviderHealthStatus)()
  ]);
  const observations = {
    runtime: { platform: process.platform, architecture: process.arch, nodeMajor: Number(process.versions.node.split(".")[0]) },
    "process-isolation": { connected: globalSecurity.boundary.processIsolationConnected, available: globalSecurity.boundary.processIsolationAvailable, type: globalSecurity.boundary.processIsolationType },
    "python-worker": { enabled: pythonWorker.enabled, ready: pythonWorker.ready, workerVersion: pythonWorker.workerVersion, isolationAvailable: pythonWorker.isolationAvailable, isolationVerified: pythonWorker.isolationVerified, operations: pythonWorker.operations },
    "provider-circuit": { state: providerHealth.states?.[0]?.state || "uninitialized", failureCount: Number(providerHealth.states?.[0]?.failureCount || 0), eventCount: providerHealth.events?.length || 0 },
    "active-resources": { sandboxes: runSecurity.sandboxes.filter((sandbox) => !["destroyed"].includes(sandbox.status)).length, capabilityTokens: runSecurity.tokens.filter((token) => token.status === "active").length, securityEvents: runSecurity.events.length }
  };
  const binding = { runId, projectId: detail.run.projectId, programId: detail.run.programId, runStateVersion: detail.run.stateVersion };
  const observation = (dependencies.build || buildEnvironmentObservation)({ ...binding, observations });
  const verification = (dependencies.verify || verifyEnvironmentObservation)(observation, binding);
  if (verification.status !== "passed") throw new Error("Environment Observation failed independent Verification");
  return (dependencies.record || recordAgentEnvironmentObservation)({ observation, verification, reason: input.reason, createdBy: "harness", researcherConfirmed: true, idempotencyKey: input.idempotencyKey });
}

export async function getAgentRunEnvironmentObservations(runId) {
  return { observations: await listRunAgentEnvironmentObservations(runId) };
}

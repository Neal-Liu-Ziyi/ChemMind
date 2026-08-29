import { getWorkflowProtocol, routeFailure, scanForSensitiveData } from "@auto-r/agent";
import { validateObservedFailureInput } from "@auto-r/contracts/agent";
import { getAgentRun, PostgresAgentSessionStore } from "../repositories/agent-runtime-repository.mjs";

export async function recordObservedRunFailure(runId, payload, dependencies = {}) {
  const input = (dependencies.validateInput || validateObservedFailureInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (detail.run.stateVersion !== input.expectedRunStateVersion) throw new Error("Agent Run state changed before Failure Attribution");
  const step = detail.steps.find((item) => item.id === input.stepId);
  const expectedStepStatus = input.executionSource === "worker" ? "waiting-for-worker" : "waiting-for-tool";
  if (!step || step.status !== expectedStepStatus || detail.run.status !== expectedStepStatus) throw new Error("Observed Failure does not match the active Run/Step execution boundary");
  if (!scanForSensitiveData(input.strategy).safe) throw new Error("Failure strategy contains secret-like content");
  const workflow = getWorkflowProtocol(detail.run.workflowProtocolId, detail.run.workflowProtocolVersion);
  const failureRouting = routeFailure({
    error: { code: input.errorCode, message: input.observed, details: input.errorDetails },
    expected: input.expected,
    strategy: input.strategy,
    evidence: input.evidence,
    previousAttributions: detail.failureAttributions,
    recoveryAttemptCount: detail.recoveryAttempts.length,
    maxRecoveryAttempts: Math.min(input.maxRecoveryAttempts, workflow?.retryRevisionBudget?.maxRetriesPerStep ?? input.maxRecoveryAttempts)
  });
  const store = dependencies.sessionStore || new PostgresAgentSessionStore();
  return store.failDeterministicExecution(runId, input.expectedRunStateVersion, input.stepId, { code: input.errorCode, message: input.observed, details: input.errorDetails }, {
    executionSource: input.executionSource,
    modelExecutionStarted: input.evidence.modelCallIds.length > 0,
    contextManifestId: input.evidence.contextManifestIds[0] || null,
    modelCallId: input.evidence.modelCallIds[0] || null,
    workerInvocationId: input.evidence.workerInvocationIds[0] || null,
    failureRouting
  });
}

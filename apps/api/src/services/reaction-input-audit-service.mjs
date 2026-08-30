import crypto from "node:crypto";
import {
  compileContextManifest,
  buildTypedHandoffContext,
  getWorkflowProtocol,
  ResourceSecurityError,
  routeFailure,
  verifyReactionInputAudit
} from "@auto-r/agent";
import { validateTaskEnvelope } from "@auto-r/contracts/agent";
import { validateReactionInputAuditInput } from "@auto-r/contracts/worker";
import {
  getAgentRun,
  PostgresAgentSessionStore
} from "../repositories/agent-runtime-repository.mjs";
import { persistContextManifest } from "../repositories/agent-context-repository.mjs";
import { getApprovedBriefForRun } from "../repositories/agent-tool-repository.mjs";
import { executeIsolatedPythonWorkerTask } from "./python-worker-execution-service.mjs";
import { getPythonWorkerStatus } from "./python-worker-service.mjs";
import { prepareWorkerMemoryContext } from "./memory-manifest-retrieval-service.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;

export async function auditAgentRunReactionInput(runId, payload, {
  sessionStore = new PostgresAgentSessionStore(),
  runReader = getAgentRun,
  briefReader = getApprovedBriefForRun,
  workerStatusReader = getPythonWorkerStatus,
  workerExecutor = executeIsolatedPythonWorkerTask,
  contextPersister = persistContextManifest,
  memoryPreparer = null
} = {}) {
  const input = validateReactionInputAuditInput(payload);
  const current = await runReader(runId);
  if (Number(current.run.stateVersion) !== input.expectedRunStateVersion) {
    const error = new Error("Agent Run state changed before Reaction Input Audit");
    error.code = "AGENT_RUN_CONFLICT";
    throw error;
  }
  const workerStatus = await workerStatusReader();
  if (!workerStatus.ready) {
    const error = new Error("Python Worker is not ready for Reaction Input Audit");
    error.code = "PYTHON_WORKER_NOT_READY";
    error.details = { reason: workerStatus.reason, attestationReasons: workerStatus.attestationReasons || [] };
    throw error;
  }
  const brief = await briefReader(runId);
  const stepId = makeId("STEP");
  const artifactId = makeId("ART");
  const approvalRequestId = makeId("APR");
  const requestId = makeId("WRK");
  const agentId = "chemistry-extractor-worker-001";
  const task = validateTaskEnvelope({
    runId,
    parentStepId: null,
    workerRole: "chemistry-extractor",
    objective: "Audit researcher-supplied Reaction components for structural completeness without inferring chemistry.",
    inputRefs: [`${brief.briefId}:v${brief.briefVersion}`],
    allowedTools: [],
    allowedSkills: [],
    allowedWorkerCapabilities: ["reaction-input-audit"],
    allowedSources: ["researcher-input"],
    informationCutoff: brief.informationCutoff,
    budget: {
      maxToolCalls: 0,
      maxTokens: Math.min(1000, current.run.budget.maxTokens),
      maxDurationSeconds: Math.min(30, current.run.budget.maxDurationSeconds)
    },
    outputSchema: "reaction-input-audit-v1",
    sideEffectLevel: "draft-only"
  });
  const started = await sessionStore.startDeterministicExecution(runId, current.run.stateVersion, {
    ...task,
    stepId,
    executionTarget: "worker",
    workerOperation: "reaction-input-audit",
    idempotencyKey: input.idempotencyKey
  });
  let contextManifest = null;
  let workerInvocationId = null;
  try {
    const prepareMemory = memoryPreparer || (contextPersister !== persistContextManifest
      ? async () => ({ manifest: { id: "MMF-TEST-UNBOUND" }, memoryItems: [] })
      : prepareWorkerMemoryContext);
    const memoryContext = await prepareMemory({
      runId,
      stepId,
      agentId,
      roleId: "chemistry-extractor",
      purpose: "reaction-input-audit",
      queryText: input.reason,
      idempotencyKey: `worker-memory:${started.stateVersion}:${agentId}`
    });
    const handoffContext = buildTypedHandoffContext({ fromAgentId: "research-supervisor-001", toRole: "chemistry-extractor", objective: task.objective, constraints: ["Do not infer missing chemistry", "No database, network or formal-record authority"], knownUnknowns: input.components.filter((component) => !component.smiles).map((component) => `${component.role}:${component.name || "unnamed"}:smiles-missing`), requiredOutputSchema: task.outputSchema });
    contextManifest = await contextPersister(compileContextManifest({
      run: { ...current.run, status: started.status, stateVersion: started.stateVersion },
      brief: { id: brief.briefId, version: brief.briefVersion, researchMode: brief.researchMode, objective: brief.objective, scope: brief.scope, successCriteria: brief.successCriteria, safetyBoundaries: brief.safetyBoundaries, informationCutoff: brief.informationCutoff },
      step: { ...task, id: stepId },
      roleId: "chemistry-extractor",
      agentId,
      foldedContextItems: current.contextFolds || [],
      contextCheckpointId: current.contextResumeEvents?.at(-1)?.checkpointId || null,
      contextResume: current.contextResumeEvents?.at(-1) || null,
      handoffContext,
      memoryItems: memoryContext.memoryItems,
      memoryManifestId: memoryContext.manifest.id,
      systemProceduralMemory: memoryContext.systemProceduralMemory || [],
      executionKind: "worker",
      additionalContext: { workerInput: { operation: "reaction-input-audit", components: input.components, reason: input.reason } }
    }));
    const workerTask = {
      protocolVersion: "worker-protocol-v1",
      requestId,
      runId,
      runStateVersion: started.stateVersion,
      stepId,
      contextManifestId: contextManifest.id,
      projectId: brief.projectId,
      agentId,
      roleId: "chemistry-extractor",
      workerType: "chemistry-worker",
      operation: "reaction-input-audit",
      inputRefs: task.inputRefs,
      allowedCapabilities: task.allowedWorkerCapabilities,
      informationCutoff: brief.informationCutoff,
      payload: { components: input.components },
      budget: { maxDurationMs: task.budget.maxDurationSeconds * 1000, maxOutputBytes: 200_000 },
      outputSchema: task.outputSchema,
      sideEffectLevel: "read-only"
    };
    const workerExecution = await workerExecutor(workerTask, { idempotencyKey: input.idempotencyKey });
    workerInvocationId = workerExecution.invocation.id;
    const verificationReport = verifyReactionInputAudit({
      runId,
      projectId: brief.projectId,
      task: workerTask,
      workerResult: workerExecution.result,
      invocation: workerExecution.invocation
    });
    if (verificationReport.classification !== "correct") {
      throw new ResourceSecurityError("Verifier rejected the Reaction Input Audit", "VERIFICATION_FAILED", {
        classification: verificationReport.classification,
        findings: verificationReport.findings
      });
    }
    return sessionStore.completeDeterministicExecution(runId, started.stateVersion, {
      executionSource: "worker",
      stepId,
      workerRole: "chemistry-extractor",
      workerOperation: "reaction-input-audit",
      workerInvocationId: workerExecution.invocation.id,
      artifactId,
      artifactType: "review",
      approvalRequestId,
      approvalType: "worker-audit",
      requestedAction: "review-reaction-input-audit",
      approvalRationale: "Review the structural completeness audit. Approval records acceptance of the audit only and does not create a Reaction or perform chemistry encoding.",
      riskLevel: "draft-only",
      contextManifestId: contextManifest.id,
      verificationReport,
      modelExecutionStarted: false,
      artifactContent: {
        reviewType: "reaction-input-audit",
        reason: input.reason,
        originalComponents: input.components,
        audit: workerExecution.result.artifacts[0],
        observations: workerExecution.result.observations,
        uncertainties: workerExecution.result.uncertainties,
        worker: {
          invocationId: workerExecution.invocation.id,
          requestId,
          workerType: workerExecution.result.workerType,
          workerVersion: workerExecution.result.workerVersion,
          isolationType: workerExecution.invocation.isolationType,
          databaseWriteAuthority: false,
          networkAuthority: false,
          formalRecordAuthority: false
        },
        chemistryEncodingPerformed: false,
        formalRecordWritten: false
      }
    });
  } catch (error) {
    try {
      const workflow = getWorkflowProtocol(current.run.workflowProtocolId, current.run.workflowProtocolVersion);
      const failureRouting = routeFailure({
        error,
        expected: "The isolated Chemistry Worker returns a schema-valid, independently verified Reaction Input Audit Draft",
        strategy: { operation: "reaction-input-audit", componentCount: input.components.length },
        evidence: {
          contextManifestIds: contextManifest?.id ? [contextManifest.id] : [],
          workerInvocationIds: workerInvocationId ? [workerInvocationId] : [],
          checkpointIds: current.contextCheckpoints?.at(-1)?.id ? [current.contextCheckpoints.at(-1).id] : []
        },
        previousAttributions: current.failureAttributions,
        recoveryAttemptCount: current.recoveryAttempts.length,
        maxRecoveryAttempts: workflow?.retryRevisionBudget?.maxRetriesPerStep ?? 0
      });
      return await sessionStore.failDeterministicExecution(runId, started.stateVersion, stepId, error, {
        executionSource: "worker",
        modelExecutionStarted: false,
        contextManifestId: contextManifest?.id || null,
        workerInvocationId,
        failureRouting
      });
    } catch {
      throw error;
    }
  }
}

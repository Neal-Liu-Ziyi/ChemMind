import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import {
  CapabilityTokenService,
  LocalSandboxProvider,
  ProcessSandboxProvider,
  ResourceSecurityError,
  ToolProxy,
  buildPreservationContract,
  compileContextManifest,
  createLiteratureRetrievalTask,
  verifyStructuredExtractionCitations,
  extractStructuredChemistry,
  getWorkflowProtocol,
  routeFailure,
  verifyLiteratureRetrieval,
  verifyModelLiteratureFinding,
  verifyApprovedBriefFinding
} from "@auto-r/agent";
import { validateCapabilityRequestInput, validateTaskEnvelope } from "@auto-r/contracts/agent";
import {
  PostgresAgentSessionStore,
  getAgentRun
} from "../repositories/agent-runtime-repository.mjs";
import {
  PostgresCapabilityTokenStore,
  registerSandbox,
  destroySandboxRecord
} from "../repositories/agent-security-repository.mjs";
import {
  APPROVED_BRIEF_TOOL_ID,
  PostgresToolInvocationStore,
  PostgresToolRegistry,
  authorizeAndLoadCapabilitiesForRun,
  authorizeAndLoadSkillsForRun,
  discoverCapabilitiesForRun,
  discoverSkillsForRun,
  getApprovedBriefForRun,
  releaseLoadedCapabilitiesForRun,
  releaseLoadedSkillsForRun,
  verifyCapabilityBindingForInvocation
} from "../repositories/agent-tool-repository.mjs";
import { persistContextManifest } from "../repositories/agent-context-repository.mjs";
import { readLiteratureSourceSpan, searchProgramLiterature } from "./literature-service.mjs";
import { generateWithAgentModel, getAgentModelAdapterStatus } from "./model-adapter-service.mjs";
import { createToolCredentialResolver } from "./tool-credential-vault-service.mjs";
import { verifyRecoveryJobDispatch } from "../repositories/recovery-job-repository.mjs";
import {
  listRunMemoryManifests,
  loadReadyMemoryManifestItems
} from "../repositories/agent-memory-manifest-repository.mjs";
import { createRetrievedAgentMemoryManifest, matchesMemoryManifestRetrievalRequest, prepareWorkerMemoryContext } from "./memory-manifest-retrieval-service.mjs";
import { listAgentPlaybookItems } from "../repositories/agent-playbook-repository.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const ROLE_ID = "research-supervisor";
function modelLiteratureFindingSchema(query, sourceSpanIds) {
  return {
    name: "literature-finding-v1",
    schema: {
    type: "object",
    additionalProperties: false,
    required: ["query", "summary", "claims", "unknowns"],
    properties: {
      query: { type: "string", enum: [query] },
      summary: { type: "string", minLength: 1, maxLength: 2000 },
      claims: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["claim", "sourceSpanIds", "confidence"],
          properties: {
            claim: { type: "string", minLength: 1, maxLength: 800 },
            sourceSpanIds: {
              type: "array",
              minItems: 1,
              maxItems: 5,
              items: { type: "string", enum: sourceSpanIds }
            },
            confidence: { type: "number", minimum: 0, maximum: 1 }
          }
        }
      },
      unknowns: {
        type: "array",
        maxItems: 20,
        items: { type: "string", minLength: 1, maxLength: 300 }
      }
    }
    }
  };
}
const localSandboxProvider = new LocalSandboxProvider({
  rootDir: process.env.AUTO_R_SANDBOX_ROOT || path.join(os.tmpdir(), "auto-r-sandboxes"),
  defaultQuota: { maxFileBytes: 200_000, maxTotalBytes: 1_000_000, maxFiles: 20 }
});
const processSandboxProvider = new ProcessSandboxProvider({ sandboxProvider: localSandboxProvider });
const sessionStore = new PostgresAgentSessionStore();

function parseProcessRequest(result, runId) {
  let request;
  try {
    request = JSON.parse(result.stdout.trim());
  } catch {
    throw new ResourceSecurityError("Sandbox returned an invalid Tool request", "TOOL_REQUEST_INVALID");
  }
  if (!request || request.runId !== runId || request.toolId !== APPROVED_BRIEF_TOOL_ID
      || !request.input || request.input.runId !== runId) {
    throw new ResourceSecurityError("Sandbox Tool request does not match the Run binding", "TOOL_REQUEST_BINDING_MISMATCH");
  }
  return request;
}

function parseRetrievalRequest(result, runId, query, maxResults) {
  let request;
  try {
    request = JSON.parse(result.stdout.trim());
  } catch {
    throw new ResourceSecurityError("Sandbox returned an invalid retrieval request", "RETRIEVAL_REQUEST_INVALID");
  }
  if (!request || request.runId !== runId || request.toolId !== "search-literature-v1"
      || request.input?.runId !== runId || request.input?.query !== query
      || Number(request.input?.maxResults) !== Number(maxResults)) {
    throw new ResourceSecurityError("Sandbox retrieval request does not match the Run binding", "RETRIEVAL_REQUEST_BINDING_MISMATCH");
  }
  return request;
}

function buildModelLiteratureContext({ query, results, sourceSpans, sourceTextCharacters = 900 }) {
  return {
    retrieval: {
      query,
      evidence: sourceSpans.map((sourceSpan) => {
        const matched = results.find((result) => result.documentId === sourceSpan.documentId
          && Number(result.pageNumber) === Number(sourceSpan.pageNumber));
        return {
          sourceSpanId: `${sourceSpan.documentId}:p${sourceSpan.pageNumber}`,
          documentTitle: sourceSpan.documentTitle,
          pageNumber: sourceSpan.pageNumber,
          text: String(matched?.context || matched?.quote || sourceSpan.textContent || "").slice(0, sourceTextCharacters)
        };
      })
    },
    modelInstructions: {
      task: "Summarize only claims supported by the supplied Source Spans. Every claim must cite one or more exact Source Span IDs. Preserve uncertainty in unknowns; do not infer missing chemical structures or conditions.",
      outputContract: "literature-finding-v1"
    }
  };
}

async function destroyResources(sandbox, issued) {
  const issuedTokens = Array.isArray(issued) ? issued : issued ? [issued] : [];
  for (const token of issuedTokens) {
    try {
      const tokenStore = new PostgresCapabilityTokenStore();
      await tokenStore.revoke(token.tokenId, "execution-complete");
    } catch {
      // Preserve the primary execution result; the security event is best effort here.
    }
  }
  if (sandbox) {
    try {
      await localSandboxProvider.destroy(sandbox);
    } finally {
      await destroySandboxRecord(sandbox.sandboxId);
    }
  }
}

export async function executeProjectAgentRun(runId) {
  const current = await getAgentRun(runId);
  if (current.run.status !== "planned") {
    throw new Error("Agent Run must be planned and researcher-approved before execution");
  }
  const isolation = await processSandboxProvider.inspect();
  if (!isolation.available) {
    throw new ResourceSecurityError(
      "OS process isolation is unavailable; deterministic execution is blocked",
      "OS_ISOLATION_UNAVAILABLE",
      { isolation: isolation.type }
    );
  }
  const brief = await getApprovedBriefForRun(runId);
  const playbookItems = await listAgentPlaybookItems({ programId: current.run.programId, status: "active", limit: 50 });
  const toolId = APPROVED_BRIEF_TOOL_ID;
  const stepId = makeId("STEP");
  const artifactId = makeId("ART");
  const approvalRequestId = makeId("APR");
  const idempotencyKey = `brief-${brief.briefId}-v${brief.briefVersion}`;
  const task = validateTaskEnvelope({
    runId,
    parentStepId: null,
    workerRole: ROLE_ID,
    objective: "Read the approved Research Brief through the internal Tool and create a reviewable finding draft.",
    inputRefs: [`${brief.briefId}:v${brief.briefVersion}`],
    allowedTools: [toolId],
    allowedSources: ["approved-research-brief"],
    informationCutoff: brief.informationCutoff,
    budget: {
      maxToolCalls: 1,
      maxTokens: Math.min(2000, current.run.budget.maxTokens),
      maxDurationSeconds: Math.min(120, current.run.budget.maxDurationSeconds)
    },
    outputSchema: "finding-v1",
    sideEffectLevel: "draft-only"
  });
  const started = await sessionStore.startDeterministicExecution(runId, current.run.stateVersion, {
    ...task,
    stepId,
    toolId,
    idempotencyKey
  });
  let sandbox;
  let issued;
  let contextManifest;
  let capabilityRequestId = null;
  let capabilityLoadIds = [];
  try {
    const registeredTools = new Map(
      (await new PostgresToolRegistry().list()).map((registeredTool) => [registeredTool.toolId, registeredTool])
    );
    const registeredTool = registeredTools.get(toolId);
    if (!registeredTool) {
      throw new ResourceSecurityError("Approved internal Tool is not registered", "TOOL_NOT_REGISTERED");
    }
    const agentId = "research-supervisor-001";
    const memoryContext = await prepareWorkerMemoryContext({
      runId,
      stepId,
      agentId,
      roleId: ROLE_ID,
      purpose: "supervisor-approved-brief",
      queryText: current.run.runInstruction,
      idempotencyKey: `supervisor-memory:${started.stateVersion}:${agentId}`
    });
    const discovery = await discoverCapabilitiesForRun(runId, validateCapabilityRequestInput({
      stepId,
      agentId,
      roleId: ROLE_ID,
      expectedRunStateVersion: started.stateVersion,
      serverDomain: "research-runtime",
      capability: "read the approved Research Brief",
      operation: "read",
      target: "the exact approved Research Brief bound to this Run",
      requiredInputs: ["runId"],
      expectedOutput: "the approved Brief with version and safety boundaries",
      requiredScopes: ["brief:read"],
      sideEffectLevel: "read-only",
      privacyScope: "project",
      latencyClass: "interactive",
      reason: "The deterministic Supervisor Step requires its fixed approved Brief Tool.",
      maxCandidates: 1,
      schemaTokenBudget: 600,
      idempotencyKey: `brief-discovery:${stepId}`
    }));
    capabilityRequestId = discovery.request.id;
    const authorization = await authorizeAndLoadCapabilitiesForRun({
      runId,
      requestId: capabilityRequestId,
      expectedRunStateVersion: started.stateVersion,
      toolIds: [toolId]
    });
    const loadedDefinition = authorization.loadedDefinitions.find((definition) => definition.toolId === toolId);
    if (!loadedDefinition) {
      throw new ResourceSecurityError("Capability Authorization did not load the approved Brief Tool Schema", "CAPABILITY_SCHEMA_LOAD_INSUFFICIENT", { requestId: capabilityRequestId });
    }
    capabilityLoadIds = authorization.loads.filter((load) => load.status === "loaded").map((load) => load.id);
    const capabilityAuthorizationId = authorization.authorizations.find((entry) => entry.toolId === toolId)?.id;
    const capabilityLoadId = authorization.loads.find((entry) => entry.toolId === toolId && entry.status === "loaded")?.id;
    contextManifest = await persistContextManifest(compileContextManifest({
      run: {
        ...current.run,
        status: started.status,
        stateVersion: started.stateVersion
      },
      brief: {
        id: brief.briefId,
        version: brief.briefVersion,
        researchMode: brief.researchMode,
        objective: brief.objective,
        scope: brief.scope,
        successCriteria: brief.successCriteria,
        safetyBoundaries: brief.safetyBoundaries,
        informationCutoff: brief.informationCutoff
      },
      step: { ...task, id: stepId },
      roleId: ROLE_ID,
      agentId,
      toolDefinitions: [loadedDefinition],
      memoryItems: memoryContext.memoryItems,
      memoryManifestId: memoryContext.manifest.id,
      systemProceduralMemory: memoryContext.systemProceduralMemory,
      playbookItems,
      foldedContextItems: current.contextFolds || [],
      contextCheckpointId: current.contextResumeEvents?.at(-1)?.checkpointId || null,
      contextResume: current.contextResumeEvents?.at(-1) || null,
      capabilityRequestIds: [capabilityRequestId],
      capabilityAuthorizationIds: [capabilityAuthorizationId],
      capabilityLoadIds: [capabilityLoadId]
    }));
    sandbox = await localSandboxProvider.provision({
      runId,
      agentId,
      projectId: brief.projectId,
      roleId: ROLE_ID,
      inputRefs: task.inputRefs,
      quota: { maxFileBytes: 200_000, maxTotalBytes: 1_000_000, maxFiles: 20 }
    });
    await registerSandbox({
      sandboxId: sandbox.sandboxId,
      runId,
      projectId: brief.projectId,
      agentId: sandbox.agentId,
      roleId: ROLE_ID,
      providerType: "process",
      rootRef: `${runId}/${sandbox.agentId}`,
      resourcePolicy: {
        filesystem: "inputs-read-scratch-write-outputs-write",
        network: "deny",
        hostAccess: false,
        quota: sandbox.quota,
        isolation: isolation.type
      }
    });
    const taskModule = `const request = JSON.parse(process.env.AUTO_R_TOOL_REQUEST_JSON || "null");\nif (!request || request.toolId !== "${toolId}") process.exit(2);\nprocess.stdout.write(JSON.stringify(request));\n`;
    await localSandboxProvider.writeTaskModule(sandbox, "tool-request.mjs", taskModule);
    const processResult = await processSandboxProvider.execute({
      sandbox,
      taskModule: path.join(sandbox.root, "scratch", "tool-request.mjs"),
      timeoutMs: Math.min(120_000, task.budget.maxDurationSeconds * 1000),
      env: {
        AUTO_R_TOOL_REQUEST_JSON: JSON.stringify({
          runId,
          toolId,
          input: { runId }
        })
      }
    });
    const request = parseProcessRequest(processResult, runId);
    const tokenService = new CapabilityTokenService({ tokenStore: new PostgresCapabilityTokenStore() });
    issued = await tokenService.issue({
      roleId: ROLE_ID,
      agentId: sandbox.agentId,
      runId,
      projectId: brief.projectId,
      toolId,
      scopes: ["brief:read"],
      sideEffectLevel: "read-only",
      resourceIds: [`${brief.briefId}:v${brief.briefVersion}`],
      expiresInSeconds: Math.min(900, task.budget.maxDurationSeconds)
    });
    const invocationStore = new PostgresToolInvocationStore();
    const proxy = new ToolProxy({
      registry: registeredTools,
      tokenService,
      idempotencyStore: invocationStore,
      invocationRecorder: invocationStore,
      credentialResolver: createToolCredentialResolver(),
      requireCapabilityBinding: true,
      capabilityBindingVerifier: verifyCapabilityBindingForInvocation,
      invoke: async (definition, input) => {
        if (definition.toolId !== toolId || input.runId !== runId) {
          throw new ResourceSecurityError("Internal Tool input is outside the Run binding", "TOOL_INPUT_BINDING_MISMATCH");
        }
        return getApprovedBriefForRun(input.runId);
      }
    });
    const result = await proxy.invoke({
      token: issued.token,
      roleId: ROLE_ID,
      agentId: sandbox.agentId,
      runId,
      projectId: brief.projectId,
      stepId,
      toolId,
      scopes: ["brief:read"],
      sideEffectLevel: "read-only",
      resourceIds: [`${brief.briefId}:v${brief.briefVersion}`],
      input: request.input,
      idempotencyKey,
      capabilityRequestId,
      capabilityAuthorizationId,
      capabilityLoadId
    });
    const artifactContent = {
      findingType: "approved-brief-binding",
      statement: "The deterministic Harness successfully retrieved the researcher-approved Brief through the internal read-only Tool.",
      brief: result.output,
      tool: {
        toolId,
        invocationId: result.invocationId || null,
        sideEffectLevel: "read-only",
        externalNetworkUsed: false,
        modelExecutionStarted: false
      }
    };
    const verificationReport = verifyApprovedBriefFinding({
      runId,
      projectId: brief.projectId,
      brief,
      tool: registeredTool,
      invocation: { status: "completed", toolId, invocationId: result.invocationId || null },
      finding: {
        runId,
        projectId: brief.projectId,
        briefId: brief.briefId,
        briefVersion: brief.briefVersion,
        toolId,
        externalNetworkUsed: false,
        modelExecutionStarted: false
      }
    });
    if (verificationReport.classification !== "correct") {
      throw new ResourceSecurityError("Verifier rejected the deterministic finding", "VERIFICATION_FAILED", { classification: verificationReport.classification });
    }
    const completed = await sessionStore.completeDeterministicExecution(runId, started.stateVersion, {
      stepId,
      artifactId,
      approvalRequestId,
      toolId,
      toolInvocationId: result.invocationId || null,
      contextManifestId: contextManifest.id,
      verificationReport,
      artifactContent
    });
    await releaseLoadedCapabilitiesForRun({
      runId,
      requestId: capabilityRequestId,
      loadIds: capabilityLoadIds,
      reason: "Deterministic Brief Tool verification completed; remove Level 2 Schema from active Context."
    });
    capabilityLoadIds = [];
    await destroyResources(sandbox, issued);
    return completed;
  } catch (error) {
    if (capabilityRequestId && capabilityLoadIds.length) {
      await releaseLoadedCapabilitiesForRun({
        runId,
        requestId: capabilityRequestId,
        loadIds: capabilityLoadIds,
        reason: `Deterministic Tool execution ended before completion: ${error.code || "EXECUTION_FAILED"}`
      }).catch(() => {});
      capabilityLoadIds = [];
    }
    await destroyResources(sandbox, issued);
    try {
      return await sessionStore.failDeterministicExecution(runId, started.stateVersion, stepId, error);
    } catch {
      throw error;
    }
  }
}

export async function retrieveLiteratureForAgentRun(runId, payload = {}, executionContext = {}) {
  const assertExecutionActive = () => {
    if (!executionContext.signal?.aborted) return;
    const reason = executionContext.signal.reason;
    throw new ResourceSecurityError(reason?.message || "Recovery execution was cancelled", reason?.code || "RECOVERY_JOB_CANCELLED");
  };
  assertExecutionActive();
  const candidateAction = executionContext.candidateAction || null;
  const preferredSourceRefs = [...new Set((Array.isArray(payload.preferredSourceRefs) ? payload.preferredSourceRefs : []).map((value) => String(value || "").trim()).filter(Boolean))];
  if (preferredSourceRefs.length > 20 || preferredSourceRefs.some((value) => !/^[^:]+:p[1-9]\d*$/.test(value))) {
    throw new ResourceSecurityError("Agentic preferred Source refs are invalid", "PREFERRED_SOURCE_REFS_INVALID");
  }
  if (candidateAction && (candidateAction.runId !== runId || candidateAction.route !== "retrieve" || !candidateAction.id || !candidateAction.candidateId || !candidateAction.candidateVersionId || !candidateAction.findingId || !candidateAction.requestHash)) throw new Error("Candidate retrieval Action execution binding is invalid");
  const modelAssist = payload.modelAssist === true;
  if (modelAssist) {
    const modelAdapter = await getAgentModelAdapterStatus();
    if (!modelAdapter.enabled) {
      throw new ResourceSecurityError(
        "Model-assisted retrieval is disabled; enable AUTO_R_ENABLE_MODEL_ADAPTER for a controlled experiment",
        "MODEL_ADAPTER_DISABLED",
        { featureFlag: modelAdapter.featureFlag, reason: modelAdapter.reason }
      );
    }
  }
  const current = await getAgentRun(runId);
  assertExecutionActive();
  const settledCandidateReview = Boolean(candidateAction) && current.run.status === "waiting-for-researcher" && (current.approvals || []).every((approval) => approval.status !== "pending");
  if (current.run.status !== "planned" && !settledCandidateReview) {
    throw new Error("Agent Run must be planned and researcher-approved before literature retrieval");
  }
  const literatureStage = current.workflowStages?.[1] || null;
  if (!candidateAction && literatureStage && !["ready", "in-progress"].includes(literatureStage.status)) {
    const error = new Error(`Literature Workflow Stage is ${literatureStage.status}; complete the prior gate before retrieval`);
    error.code = "WORKFLOW_STAGE_NOT_READY";
    throw error;
  }
  if (current.run.budget.maxToolCalls < 1) {
    throw new ResourceSecurityError("Run Tool budget does not allow literature retrieval", "TOOL_BUDGET_EXHAUSTED");
  }
  const isolation = await processSandboxProvider.inspect();
  if (!isolation.available) {
    throw new ResourceSecurityError(
      "OS process isolation is unavailable; literature retrieval is blocked",
      "OS_ISOLATION_UNAVAILABLE",
      { isolation: isolation.type }
    );
  }
  const brief = await getApprovedBriefForRun(runId);
  const recoveryStrategy = current.run.proposedState?.recoveryStrategy || null;
  const playbookItems = await listAgentPlaybookItems({ programId: current.run.programId, status: "active", limit: 50 });
  if (recoveryStrategy?.action === "retry-provider") {
    if (!executionContext.recoveryJob) {
      throw new ResourceSecurityError("Provider retry is owned by the durable Recovery Scheduler", "RECOVERY_SCHEDULER_REQUIRED");
    }
    await verifyRecoveryJobDispatch({ ...executionContext.recoveryJob, runId });
  }
  if (recoveryStrategy?.action === "revise-query" && payload.query !== recoveryStrategy.revisedQuery) {
    throw new ResourceSecurityError("Retrieval query must match the accepted Recovery Decision", "RECOVERY_QUERY_MISMATCH");
  }
  if (recoveryStrategy?.action === "retry-provider") {
    const latestRecovery = current.recoveryAttempts.at(-1);
    const elapsedSeconds = latestRecovery ? (Date.now() - new Date(latestRecovery.createdAt).getTime()) / 1000 : 0;
    if (elapsedSeconds < Number(recoveryStrategy.backoffSeconds || 0)) {
      throw new ResourceSecurityError("Provider recovery backoff has not elapsed", "RECOVERY_BACKOFF_PENDING", {
        remainingSeconds: Math.ceil(Number(recoveryStrategy.backoffSeconds) - elapsedSeconds)
      });
    }
  }
  const requestedTask = createLiteratureRetrievalTask({ runId, ...payload });
  const candidateActionContext = candidateAction ? {
    actionId: candidateAction.id,
    candidateId: candidateAction.candidateId,
    candidateVersionId: candidateAction.candidateVersionId,
    findingId: candidateAction.findingId,
    route: candidateAction.route,
    actionRequestHash: candidateAction.requestHash,
    queryHash: candidateAction.queryHash,
    executionRequestHash: candidateAction.executionRequestHash
  } : null;
  const effectiveMaxToolCalls = Math.min(current.run.budget.maxToolCalls, requestedTask.budget.maxToolCalls);
  const sourceSpanBudget = Math.max(0, effectiveMaxToolCalls - 1);
  const searchMaxResults = sourceSpanBudget > 0
    ? Math.min(requestedTask.maxResults, sourceSpanBudget)
    : requestedTask.maxResults;
  const task = validateTaskEnvelope({
    runId,
    parentStepId: null,
    workerRole: requestedTask.workerRole,
    objective: candidateAction ? "Acquire bounded source evidence for the exact insufficient-evidence Candidate Finding." : requestedTask.objective,
    inputRefs: [`${brief.briefId}:v${brief.briefVersion}`, ...(candidateAction ? [candidateAction.id, candidateAction.candidateVersionId, candidateAction.findingId] : [])],
    allowedTools: requestedTask.allowedTools,
    allowedSkills: requestedTask.allowedSkills,
    allowedSources: requestedTask.allowedSources,
    informationCutoff: brief.informationCutoff,
    budget: {
      maxToolCalls: effectiveMaxToolCalls,
      maxTokens: Math.min(3000, current.run.budget.maxTokens),
      maxDurationSeconds: Math.min(180, current.run.budget.maxDurationSeconds)
    },
    outputSchema: requestedTask.outputSchema,
    sideEffectLevel: requestedTask.sideEffectLevel
  });
  const agentId = candidateAction ? `retrieval-worker-${candidateAction.id.slice(-12)}` : `retrieval-worker-${String(current.recoveryAttempts.length + 1).padStart(3, "0")}`;
  const memoryPurpose = candidateAction ? `candidate-retrieval:${candidateAction.id}` : "literature-retrieval-context";
  const existingMemoryManifests = await listRunMemoryManifests(runId);
  let preflightMemoryManifest = [...existingMemoryManifests].reverse().find((manifest) => matchesMemoryManifestRetrievalRequest(manifest, { runStateVersion: current.run.stateVersion, agentId, roleId: requestedTask.workerRole, purpose: memoryPurpose, queryText: requestedTask.query }));
  if (!preflightMemoryManifest) {
    preflightMemoryManifest = await createRetrievedAgentMemoryManifest({
      runId,
      agentId,
      roleId: requestedTask.workerRole,
      purpose: memoryPurpose,
      queryText: requestedTask.query,
      softTokenBudget: 1200,
      hardTokenLimit: 3000,
      maxItems: 20,
      relationshipTokenBudget: 600,
      idempotencyKey: `retrieval-memory:${current.run.stateVersion}:${agentId}`
    });
  }
  if (preflightMemoryManifest.effectiveStatus === "awaiting-researcher") {
    throw new ResourceSecurityError(
      "Memory Context exceeds its soft model-input budget and requires a researcher decision",
      "MEMORY_MANIFEST_DECISION_REQUIRED",
      {
        manifestId: preflightMemoryManifest.id,
        selectedTokens: preflightMemoryManifest.selectedTokens,
        softTokenBudget: preflightMemoryManifest.softTokenBudget,
        overflowIds: preflightMemoryManifest.overflowIds,
        requiredRelatedIds: preflightMemoryManifest.requiredRelatedIds,
        relationshipReviewReasons: preflightMemoryManifest.relationshipReviewReasons,
        relationshipBlocked: preflightMemoryManifest.relationshipBlocked
      }
    );
  }
  if (preflightMemoryManifest.effectiveStatus === "cancelled") {
    throw new ResourceSecurityError("Memory Context was cancelled by the researcher", "MEMORY_MANIFEST_CANCELLED", { manifestId: preflightMemoryManifest.id });
  }
  const preflightLoadedMemory = await loadReadyMemoryManifestItems(preflightMemoryManifest.id);
  const stepId = makeId("STEP");
  const artifactId = makeId("ART");
  const approvalRequestId = makeId("APR");
  const searchToolId = "search-literature-v1";
  const sourceToolId = "get-source-span-v1";
  const idempotencyKey = `literature-${crypto.createHash("sha256").update(`${brief.briefId}:${brief.briefVersion}:${requestedTask.query}:${candidateAction?.id || "workflow"}`).digest("hex").slice(0, 32)}`;
  const started = await sessionStore.startDeterministicExecution(runId, current.run.stateVersion, {
    ...task,
    stepId,
    toolId: searchToolId,
    settledCandidateResume: settledCandidateReview,
    ...(candidateAction ? {} : { workflowStageIndex: 1 }),
    idempotencyKey
  });
  let sandbox;
  let issuedTokens = [];
  let contextManifest;
  let modelContextManifest;
  let modelResult;
  let modelVerificationReport;
  let capabilityRequestId = null;
  let capabilityLoadIds = [];
  let skillRequestId = null;
  let skillLoadIds = [];
  let memoryManifest = preflightMemoryManifest;
  let scopedMemory = preflightLoadedMemory.memoryItems;
  try {
    const executionMemory = await prepareWorkerMemoryContext({
      runId,
      stepId,
      agentId,
      roleId: requestedTask.workerRole,
      purpose: `${memoryPurpose}:execution`,
      queryText: requestedTask.query,
      softTokenBudget: 3000,
      hardTokenLimit: 3000,
      maxItems: 20,
      relationshipTokenBudget: 600,
      idempotencyKey: `retrieval-execution-memory:${started.stateVersion}:${agentId}`
    });
    memoryManifest = executionMemory.manifest;
    scopedMemory = executionMemory.memoryItems;
    const registeredTools = new Map(
      (await new PostgresToolRegistry().list()).map((registeredTool) => [registeredTool.toolId, registeredTool])
    );
    const registeredSearchTool = registeredTools.get(searchToolId);
    const registeredSourceTool = registeredTools.get(sourceToolId);
    if (!registeredSearchTool || !registeredSourceTool) {
      throw new ResourceSecurityError("Literature Tools are not registered", "TOOL_NOT_REGISTERED");
    }
    const discovery = await discoverCapabilitiesForRun(runId, validateCapabilityRequestInput({
      stepId,
      agentId,
      roleId: requestedTask.workerRole,
      expectedRunStateVersion: started.stateVersion,
      serverDomain: "research-runtime",
      capability: "search chemistry literature and read exact source spans",
      operation: "search",
      target: "approved Program PDF pages visible to the current Project",
      requiredInputs: ["query", "documentId", "pageNumber", "informationCutoff"],
      expectedOutput: "bounded source spans with document and page citations",
      requiredScopes: ["literature:read", "source-span:read"],
      sideEffectLevel: "read-only",
      privacyScope: "project",
      latencyClass: "interactive",
      reason: "The Retrieval Worker requires the two fixed read-only literature capabilities in its Task Envelope.",
      maxCandidates: 3,
      schemaTokenBudget: 800,
      idempotencyKey: `retrieval-discovery:${stepId}:literature-read`
    }));
    const discoveredToolIds = new Set(discovery.request.selectedCandidateIds);
    if (![searchToolId, sourceToolId].every((toolId) => discoveredToolIds.has(toolId))) {
      throw new ResourceSecurityError("Capability Discovery did not find every required literature Tool", "CAPABILITY_DISCOVERY_INSUFFICIENT", {
        requestId: discovery.request.id,
        selectedCandidateIds: [...discoveredToolIds]
      });
    }
    capabilityRequestId = discovery.request.id;
    const authorization = await authorizeAndLoadCapabilitiesForRun({
      runId,
      requestId: capabilityRequestId,
      expectedRunStateVersion: started.stateVersion,
      toolIds: [searchToolId, sourceToolId]
    });
    const loadedToolIds = new Set(authorization.loadedDefinitions.map((definition) => definition.toolId));
    if (![searchToolId, sourceToolId].every((toolId) => loadedToolIds.has(toolId))) {
      throw new ResourceSecurityError("Capability Authorization did not load every required literature Tool Schema", "CAPABILITY_SCHEMA_LOAD_INSUFFICIENT", {
        requestId: capabilityRequestId,
        loadedCapabilityIds: [...loadedToolIds]
      });
    }
    const skillDiscovery = await discoverSkillsForRun(runId, {
      stepId,
      agentId,
      roleId: requestedTask.workerRole,
      expectedRunStateVersion: started.stateVersion,
      serverDomain: "research-runtime",
      capability: "source-grounded chemistry literature retrieval workflow",
      operation: "search",
      target: "approved Program PDF pages visible to the current Project",
      requiredInputs: ["query", "documentId", "pageNumber"],
      expectedOutput: "bounded Source Spans with citation provenance",
      requiredScopes: ["literature:read", "source-span:read"],
      sideEffectLevel: "draft-only",
      privacyScope: "project",
      latencyClass: "interactive",
      reason: "The Retrieval Worker requires the trusted, evaluated retrieval instructions as Context only.",
      maxCandidates: 1,
      instructionTokenBudget: 600,
      idempotencyKey: `retrieval-skill-discovery:${stepId}:literature-retrieval`
    });
    const discoveredSkillIds = new Set(skillDiscovery.request.selectedSkillIds);
    const skillId = "literature-retrieval-skill-v1";
    if (!discoveredSkillIds.has(skillId)) {
      throw new ResourceSecurityError("Trusted literature retrieval Skill was not discovered", "SKILL_DISCOVERY_INSUFFICIENT", {
        requestId: skillDiscovery.request.id,
        selectedSkillIds: [...discoveredSkillIds]
      });
    }
    skillRequestId = skillDiscovery.request.id;
    const skillAuthorization = await authorizeAndLoadSkillsForRun({
      runId,
      requestId: skillRequestId,
      expectedRunStateVersion: started.stateVersion,
      skillIds: [skillId]
    });
    const loadedSkill = skillAuthorization.loadedDefinitions.find((skill) => skill.skillId === skillId);
    if (!loadedSkill) {
      throw new ResourceSecurityError("Trusted Skill instructions were not loaded", "SKILL_INSTRUCTIONS_LOAD_INSUFFICIENT", { requestId: skillRequestId });
    }
    skillLoadIds = skillAuthorization.loads.filter((load) => load.status === "loaded").map((load) => load.id);
    capabilityLoadIds = authorization.loads.filter((load) => load.status === "loaded").map((load) => load.id);
    contextManifest = await persistContextManifest(compileContextManifest({
      run: { ...current.run, status: started.status, stateVersion: started.stateVersion },
      brief: {
        id: brief.briefId,
        version: brief.briefVersion,
        researchMode: brief.researchMode,
        objective: brief.objective,
        scope: brief.scope,
        successCriteria: brief.successCriteria,
        safetyBoundaries: brief.safetyBoundaries,
        informationCutoff: brief.informationCutoff
      },
      step: { ...task, id: stepId },
      roleId: requestedTask.workerRole,
      agentId,
      toolDefinitions: authorization.loadedDefinitions,
      skillDefinitions: skillAuthorization.loadedDefinitions,
      memoryItems: scopedMemory,
      systemProceduralMemory: executionMemory.systemProceduralMemory,
      playbookItems,
      foldedContextItems: current.contextFolds || [],
      contextCheckpointId: current.contextResumeEvents?.at(-1)?.checkpointId || null,
      contextResume: current.contextResumeEvents?.at(-1) || null,
      memoryManifestId: memoryManifest.id,
      capabilityRequestIds: [capabilityRequestId],
      capabilityAuthorizationIds: authorization.authorizations.filter((entry) => entry.status === "authorized").map((entry) => entry.id),
      capabilityLoadIds,
      skillAuthorizationIds: skillAuthorization.authorizations.filter((entry) => entry.status === "authorized").map((entry) => entry.id),
      skillLoadIds,
      ...(candidateActionContext ? { additionalContext: { candidateAction: candidateActionContext } } : {})
    }));
    sandbox = await localSandboxProvider.provision({
      runId,
      agentId,
      projectId: brief.projectId,
      roleId: requestedTask.workerRole,
      inputRefs: task.inputRefs,
      quota: { maxFileBytes: 200_000, maxTotalBytes: 1_000_000, maxFiles: 20 }
    });
    await registerSandbox({
      sandboxId: sandbox.sandboxId,
      runId,
      projectId: brief.projectId,
      agentId: sandbox.agentId,
      roleId: requestedTask.workerRole,
      providerType: "process",
      rootRef: `${runId}/${sandbox.agentId}`,
      resourcePolicy: {
        filesystem: "inputs-read-scratch-write-outputs-write",
        network: "deny",
        hostAccess: false,
        quota: sandbox.quota,
        isolation: isolation.type
      }
    });
    const taskModule = `const request = JSON.parse(process.env.AUTO_R_TOOL_REQUEST_JSON || "null");\nif (!request || request.toolId !== "${searchToolId}") process.exit(2);\nprocess.stdout.write(JSON.stringify(request));\n`;
    await localSandboxProvider.writeTaskModule(sandbox, "retrieval-request.mjs", taskModule);
    const processResult = await processSandboxProvider.execute({
      sandbox,
      taskModule: path.join(sandbox.root, "scratch", "retrieval-request.mjs"),
      timeoutMs: Math.min(180_000, task.budget.maxDurationSeconds * 1000),
      env: {
        AUTO_R_TOOL_REQUEST_JSON: JSON.stringify({
          runId,
          toolId: searchToolId,
          input: { runId, query: requestedTask.query, maxResults: searchMaxResults }
        })
      },
      signal: executionContext.signal
    });
    assertExecutionActive();
    const request = parseRetrievalRequest(processResult, runId, requestedTask.query, searchMaxResults);
    const tokenService = new CapabilityTokenService({ tokenStore: new PostgresCapabilityTokenStore() });
    const invocationStore = new PostgresToolInvocationStore();
    const proxy = new ToolProxy({
      registry: registeredTools,
      tokenService,
      idempotencyStore: invocationStore,
      invocationRecorder: invocationStore,
      credentialResolver: createToolCredentialResolver(),
      requireCapabilityBinding: true,
      capabilityBindingVerifier: verifyCapabilityBindingForInvocation,
      invoke: async (definition, input, binding) => {
        if (definition.toolId === searchToolId) {
          const searched = await searchProgramLiterature(binding.projectId, input.query, input.maxResults);
          return {
            runId: binding.runId,
            projectId: binding.projectId,
            query: input.query,
            results: searched.results.map(({ documentId, documentTitle, pageNumber, quote, context, rank }) => ({
              documentId,
              documentTitle,
              pageNumber,
              quote,
              context,
              rank
            }))
          };
        }
        if (definition.toolId === sourceToolId) {
          const span = await readLiteratureSourceSpan(binding.projectId, input.documentId, input.pageNumber);
          const { documentId, documentTitle, pageNumber, printedPageLabel, textContent, textItems } = span.sourceSpan;
          return { runId: binding.runId, projectId: binding.projectId, documentId, documentTitle, pageNumber, printedPageLabel, textContent, textItems };
        }
        throw new ResourceSecurityError("Retrieval Worker requested an unsupported Tool", "TOOL_NOT_REGISTERED");
      }
    });
    const capabilityBindingFor = (toolId) => ({
      capabilityRequestId,
      capabilityAuthorizationId: authorization.authorizations.find((entry) => entry.toolId === toolId)?.id,
      capabilityLoadId: authorization.loads.find((entry) => entry.toolId === toolId && entry.status === "loaded")?.id
    });
    const searchToken = await tokenService.issue({
      roleId: requestedTask.workerRole,
      agentId: sandbox.agentId,
      runId,
      projectId: brief.projectId,
      toolId: searchToolId,
      scopes: ["literature:read"],
      sideEffectLevel: "read-only",
      resourceIds: [],
      expiresInSeconds: Math.min(900, task.budget.maxDurationSeconds)
    });
    issuedTokens.push(searchToken);
    const searchInvocation = await proxy.invoke({
      token: searchToken.token,
      roleId: requestedTask.workerRole,
      agentId: sandbox.agentId,
      runId,
      projectId: brief.projectId,
      stepId,
      toolId: searchToolId,
      scopes: ["literature:read"],
      sideEffectLevel: "read-only",
      resourceIds: [],
      input: request.input,
      idempotencyKey,
      ...capabilityBindingFor(searchToolId)
    });
    const sourceSpans = [];
    const sourceInvocationIds = [];
    const preferredCandidates = preferredSourceRefs.map((sourceRef) => {
      const match = sourceRef.match(/^([^:]+):p([1-9]\d*)$/);
      return { documentId: match[1], pageNumber: Number(match[2]), sourceRef, preferred: true };
    });
    const searchCandidates = searchInvocation.output.results.map((result) => ({ ...result, sourceRef: `${result.documentId}:p${result.pageNumber}`, preferred: false }));
    const selectedCandidates = [];
    const selectedKeys = new Set();
    for (const candidate of [...preferredCandidates, ...searchCandidates]) {
      if (selectedCandidates.length >= sourceSpanBudget || selectedKeys.has(candidate.sourceRef)) continue;
      selectedKeys.add(candidate.sourceRef);
      selectedCandidates.push(candidate);
    }
    const selectedSearchResults = searchInvocation.output.results.filter((result) => selectedKeys.has(`${result.documentId}:p${result.pageNumber}`));
    const selectedResultKeys = new Set(selectedSearchResults.map((result) => `${result.documentId}:p${result.pageNumber}`));
    for (const [index, result] of selectedCandidates.entries()) {
      assertExecutionActive();
      const resourceId = `${result.documentId}:p${result.pageNumber}`;
      const sourceToken = await tokenService.issue({
        roleId: requestedTask.workerRole,
        agentId: sandbox.agentId,
        runId,
        projectId: brief.projectId,
        toolId: sourceToolId,
        scopes: ["source-span:read"],
        sideEffectLevel: "read-only",
        resourceIds: [resourceId],
        expiresInSeconds: Math.min(900, task.budget.maxDurationSeconds)
      });
      issuedTokens.push(sourceToken);
      const sourceInvocation = await proxy.invoke({
        token: sourceToken.token,
        roleId: requestedTask.workerRole,
        agentId: sandbox.agentId,
        runId,
        projectId: brief.projectId,
        stepId,
        toolId: sourceToolId,
        scopes: ["source-span:read"],
        sideEffectLevel: "read-only",
        resourceIds: [resourceId],
        input: { runId, documentId: result.documentId, pageNumber: result.pageNumber },
        idempotencyKey: `literature-span-${index}-${result.documentId}-${result.pageNumber}`,
        ...capabilityBindingFor(sourceToolId)
      });
      sourceSpans.push(sourceInvocation.output);
      if (!selectedResultKeys.has(resourceId)) {
        selectedResultKeys.add(resourceId);
        const excerpt = String(sourceInvocation.output.textContent || "").slice(0, 500);
        selectedSearchResults.push({ documentId: sourceInvocation.output.documentId, documentTitle: sourceInvocation.output.documentTitle, pageNumber: sourceInvocation.output.pageNumber, quote: excerpt, context: excerpt, rank: selectedSearchResults.length + 1, retrievalChannel: "agentic-preferred" });
      }
      if (sourceInvocation.invocationId) sourceInvocationIds.push(sourceInvocation.invocationId);
    }
    const sourceSpanIds = sourceSpans.map((sourceSpan) => `${sourceSpan.documentId}:p${sourceSpan.pageNumber}`);
    const structuredExtractions = await Promise.all(
      sourceSpans.map((sourceSpan) => extractStructuredChemistry({ sourceSpan }))
    );
    const citationReports = structuredExtractions.map((extraction, index) => verifyStructuredExtractionCitations({
      extraction,
      sourceSpan: sourceSpans[index]
    }));
    if (modelAssist) {
      if (!sourceSpans.length) {
        throw new ResourceSecurityError("Model-assisted retrieval requires at least one exact Source Span", "MODEL_SOURCE_SPANS_REQUIRED");
      }
      const maxTotalTokens = Math.min(current.run.budget.maxTokens, 12_000);
      const defaultMaxOutputTokens = Math.min(800, Math.max(300, Math.floor(maxTotalTokens * 0.15)));
      const maxOutputTokens = recoveryStrategy?.contextProfile?.maxOutputTokens
        ? Math.min(defaultMaxOutputTokens, Number(recoveryStrategy.contextProfile.maxOutputTokens))
        : defaultMaxOutputTokens;
      const sourceTextCharacters = recoveryStrategy?.contextProfile?.sourceTextCharacters
        ? Math.min(900, Number(recoveryStrategy.contextProfile.sourceTextCharacters))
        : 900;
      const additionalContext = {
        ...buildModelLiteratureContext({
          query: requestedTask.query,
          results: selectedSearchResults,
          sourceSpans,
          sourceTextCharacters
        }),
        ...(candidateActionContext ? { candidateAction: candidateActionContext } : {})
      };
      const contextPreservationContract = buildPreservationContract({
        requiredIds: sourceSpanIds,
        requiredSourceRefs: sourceSpanIds,
        requiredFields: ["retrieval", "modelInstructions"],
        guardrailFields: ["modelInstructions"],
        outputSchema: "literature-finding-v1",
        reason: "Preserve the exact Source Span bindings, retrieval task and output guardrails during Context management."
      });
      const contextSoftTokenLimit = Math.max(512, Math.min(maxTotalTokens - maxOutputTokens, 4_000));
      const contextHardTokenLimit = Math.max(contextSoftTokenLimit, Math.min(maxTotalTokens - maxOutputTokens, 8_000));
      modelContextManifest = await persistContextManifest(compileContextManifest({
        run: { ...current.run, status: started.status, stateVersion: started.stateVersion },
        brief: {
          id: brief.briefId,
          version: brief.briefVersion,
          researchMode: brief.researchMode,
          objective: brief.objective,
          scope: brief.scope,
          successCriteria: brief.successCriteria,
          safetyBoundaries: brief.safetyBoundaries,
          informationCutoff: brief.informationCutoff
        },
        step: { ...task, id: stepId },
        roleId: requestedTask.workerRole,
        agentId,
        toolDefinitions: authorization.loadedDefinitions,
        skillDefinitions: skillAuthorization.loadedDefinitions,
        memoryItems: scopedMemory,
        systemProceduralMemory: executionMemory.systemProceduralMemory,
        foldedContextItems: current.contextFolds || [],
        contextCheckpointId: current.contextResumeEvents?.at(-1)?.checkpointId || null,
        contextResume: current.contextResumeEvents?.at(-1) || null,
        memoryManifestId: memoryManifest.id,
        sourceSpanIds,
        checkpointId: contextManifest.id,
        capabilityRequestIds: [capabilityRequestId],
        capabilityAuthorizationIds: authorization.authorizations.filter((entry) => entry.status === "authorized").map((entry) => entry.id),
        capabilityLoadIds,
        skillAuthorizationIds: skillAuthorization.authorizations.filter((entry) => entry.status === "authorized").map((entry) => entry.id),
        skillLoadIds,
        contextManagement: {
          items: [
            { id: `TASK-${stepId}`, kind: "task", required: true },
            ...sourceSpanIds.map((sourceSpanId) => ({ id: sourceSpanId, kind: "source-ref", required: true, sourceRefs: [sourceSpanId], persistable: true })),
            { id: "MODEL-INSTRUCTIONS", kind: "guardrail", required: true }
          ],
          softTokenLimit: contextSoftTokenLimit,
          hardTokenLimit: contextHardTokenLimit,
          preservationContract: contextPreservationContract,
          compressionProfileVersions: ["literature-observation-v1"]
        },
        playbookItems,
        executionKind: "model",
        additionalContext
      }));
      modelResult = await generateWithAgentModel({
        runId,
        stepId,
        contextManifestId: modelContextManifest.id,
        researchMode: brief.researchMode,
        operation: "literature-synthesis",
        requiredCapabilities: ["structured-generation", "literature-synthesis"],
        context: modelContextManifest.context,
        outputSchema: modelLiteratureFindingSchema(requestedTask.query, sourceSpanIds),
        maxOutputTokens,
        maxTotalTokens,
        reasoningEffort: "low",
        metadata: { experiment: "retrieval-worker-model-assist-v1", runId },
        signal: executionContext.signal,
        fallbackRecovery: recoveryStrategy?.action === "retry-provider"
          && executionContext.recoveryJob
          ? {
              ...executionContext.recoveryJob,
              recoveryAttemptId: payload.recoveryAttemptId || null
            }
          : null
      });
      modelVerificationReport = verifyModelLiteratureFinding({
        runId,
        projectId: brief.projectId,
        query: requestedTask.query,
        output: modelResult.output,
        sourceSpans
      });
      if (modelVerificationReport.classification !== "correct") {
        throw new ResourceSecurityError("Verifier rejected the model-assisted literature finding", "VERIFICATION_FAILED", {
          classification: modelVerificationReport.classification,
          findings: modelVerificationReport.findings,
          requirementCoverage: modelVerificationReport.requirementCoverage,
          sourceCoverage: modelVerificationReport.sourceCoverage,
          modelExecutionStarted: true,
          contextManifestId: modelContextManifest.id,
          modelCallId: modelResult.ledger?.id || null
        });
      }
    }
    const verificationReport = verifyLiteratureRetrieval({
      runId,
      projectId: brief.projectId,
      query: requestedTask.query,
      results: selectedSearchResults,
      sourceSpans,
      structuredExtractions,
      citationReports,
      sourceSpanRequired: sourceSpanBudget > 0,
      externalNetworkUsed: false,
      modelExecutionStarted: false
    });
    if (verificationReport.classification !== "correct") {
      throw new ResourceSecurityError("Verifier rejected the literature retrieval", "VERIFICATION_FAILED", { classification: verificationReport.classification });
    }
    const combinedVerificationReport = modelVerificationReport
      ? {
          ...verificationReport,
          reportVersion: "verifier-report-v2",
          findings: [...verificationReport.findings, ...modelVerificationReport.findings],
          requirementCoverage: [...verificationReport.requirementCoverage, ...modelVerificationReport.requirementCoverage],
          sourceCoverage: [...verificationReport.sourceCoverage, ...modelVerificationReport.sourceCoverage],
          safetyFindings: [...verificationReport.safetyFindings, ...modelVerificationReport.safetyFindings],
          confidence: Math.min(verificationReport.confidence, modelVerificationReport.confidence),
          modelExecutionStarted: true,
          modelReportVersion: modelVerificationReport.reportVersion
        }
      : verificationReport;
    await releaseLoadedCapabilitiesForRun({
      runId,
      requestId: capabilityRequestId,
      loadIds: capabilityLoadIds,
      reason: "Retrieval verification completed; remove Level 2 Schemas from active Context."
    });
    capabilityLoadIds = [];
    await releaseLoadedSkillsForRun({
      runId,
      requestId: skillRequestId,
      loadIds: skillLoadIds,
      reason: "Retrieval verification completed; remove trusted Skill instructions from active Context."
    });
    skillLoadIds = [];
    assertExecutionActive();
    if (executionContext.recoveryJob) {
      await verifyRecoveryJobDispatch({ ...executionContext.recoveryJob, runId });
    }
    const completed = await sessionStore.completeDeterministicExecution(runId, started.stateVersion, {
      stepId,
      artifactId,
      approvalRequestId,
      workerRole: requestedTask.workerRole,
      artifactType: "finding",
      toolId: searchToolId,
      toolIds: [searchToolId, sourceToolId],
      toolInvocationId: searchInvocation.invocationId || null,
      toolInvocationIds: [searchInvocation.invocationId, ...sourceInvocationIds].filter(Boolean),
      contextManifestId: (modelContextManifest || contextManifest).id,
      sourceSpanIds,
      verificationReport: combinedVerificationReport,
      modelExecutionStarted: modelAssist,
      ...(candidateAction ? {} : { workflowStageIndex: 1 }),
      approvalRationale: modelAssist
        ? candidateAction ? "Review the Candidate-bound Source Spans and model-assisted draft before Candidate regeneration and fresh verification." : "Review the Tool-retrieved Source Spans and model-assisted Finding Draft before they can inform structured chemistry records or experiment proposals."
        : candidateAction ? "Review the Candidate-bound Source Spans before Candidate regeneration and fresh verification." : "Review the retrieved literature Source Spans before they can inform structured chemistry records or experiment proposals.",
      artifactContent: {
        findingType: "literature-retrieval",
        query: requestedTask.query,
        results: selectedSearchResults,
        sourceSpans,
        structuredExtractions,
        citationReports,
        modelFinding: modelResult?.output || null,
        modelVerification: modelVerificationReport || null,
        candidateAction: candidateActionContext,
        retrieval: {
          tools: [searchToolId, sourceToolId],
          externalNetworkUsed: false,
          modelExecutionStarted: modelAssist,
          modelCall: modelResult?.ledger || null,
          sourceSpanCount: sourceSpans.length,
          preferredSourceRefs,
          extractionRole: "chemistry-extractor",
          extractionVersion: "deterministic-chemistry-extraction-v1",
          contextManifestId: (modelContextManifest || contextManifest).id
        }
      }
    });
    await destroyResources(sandbox, issuedTokens);
    return completed;
  } catch (error) {
    if (capabilityRequestId && capabilityLoadIds.length) {
      await releaseLoadedCapabilitiesForRun({
        runId,
        requestId: capabilityRequestId,
        loadIds: capabilityLoadIds,
        reason: `Retrieval execution ended before completion: ${error.code || "EXECUTION_FAILED"}`
      }).catch((releaseError) => {
        error.details = { ...(error.details || {}), capabilityReleaseError: releaseError.message };
      });
      capabilityLoadIds = [];
    }
    if (skillRequestId && skillLoadIds.length) {
      await releaseLoadedSkillsForRun({
        runId,
        requestId: skillRequestId,
        loadIds: skillLoadIds,
        reason: `Retrieval execution ended before completion: ${error.code || "EXECUTION_FAILED"}`
      }).catch((releaseError) => {
        error.details = { ...(error.details || {}), skillReleaseError: releaseError.message };
      });
      skillLoadIds = [];
    }
    await destroyResources(sandbox, issuedTokens);
    try {
      const workflow = getWorkflowProtocol(current.run.workflowProtocolId, current.run.workflowProtocolVersion);
      const failureRouting = routeFailure({
        error,
        expected: "A Source Span-grounded literature Finding passes Verifier and remains researcher-gated",
        strategy: {
          query: requestedTask.query,
          modelAssist,
          sourceTextCharacters: recoveryStrategy?.contextProfile?.sourceTextCharacters || 900,
          maxOutputTokens: recoveryStrategy?.contextProfile?.maxOutputTokens || Math.min(800, Math.max(300, Math.floor(Math.min(current.run.budget.maxTokens, 12_000) * 0.15))),
          recoveryAction: recoveryStrategy?.action || null,
          providerRetryAt: error.details?.retryAt || null
        },
        evidence: {
          contextManifestIds: [modelContextManifest?.id, contextManifest?.id].filter(Boolean),
          sourceSpanIds: modelContextManifest?.sourceSpanIds || contextManifest?.sourceSpanIds || [],
          modelCallIds: [modelResult?.ledger?.id || error.details?.modelCallId].filter(Boolean),
          memoryIds: scopedMemory.map((memory) => memory.id),
          checkpointIds: current.contextCheckpoints?.at(-1)?.id ? [current.contextCheckpoints.at(-1).id] : []
        },
        previousAttributions: current.failureAttributions,
        recoveryAttemptCount: current.recoveryAttempts.length,
        maxRecoveryAttempts: workflow?.retryRevisionBudget?.maxRetriesPerStep ?? 0
      });
      return await sessionStore.failDeterministicExecution(runId, started.stateVersion, stepId, error, {
        modelExecutionStarted: Boolean(modelResult) || error.details?.modelExecutionStarted === true,
        contextManifestId: modelContextManifest?.id || contextManifest?.id || null,
        modelCallId: modelResult?.ledger?.id || error.details?.modelCallId || null,
        failureRouting
      });
    } catch {
      throw error;
    }
  }
}

import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import {
  CapabilityTokenService,
  LocalSandboxProvider,
  ProcessSandboxProvider,
  ResourceSecurityError,
  ToolProxy,
  compileContextManifest,
  verifyApprovedBriefFinding
} from "@auto-r/agent";
import { validateTaskEnvelope } from "@auto-r/contracts/agent";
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
  getApprovedBriefForRun
} from "../repositories/agent-tool-repository.mjs";
import { persistContextManifest } from "../repositories/agent-context-repository.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const ROLE_ID = "research-supervisor";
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

async function destroyResources(sandbox, issued) {
  if (issued) {
    try {
      const tokenStore = new PostgresCapabilityTokenStore();
      await tokenStore.revoke(issued.tokenId, "execution-complete");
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
  try {
    const registeredTools = new Map(
      (await new PostgresToolRegistry().list()).map((registeredTool) => [registeredTool.toolId, registeredTool])
    );
    const registeredTool = registeredTools.get(toolId);
    if (!registeredTool) {
      throw new ResourceSecurityError("Approved internal Tool is not registered", "TOOL_NOT_REGISTERED");
    }
    const agentId = "research-supervisor-001";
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
      toolDefinitions: [registeredTool]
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
      idempotencyKey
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
    await destroyResources(sandbox, issued);
    return completed;
  } catch (error) {
    await destroyResources(sandbox, issued);
    try {
      return await sessionStore.failDeterministicExecution(runId, started.stateVersion, stepId, error);
    } catch {
      throw error;
    }
  }
}

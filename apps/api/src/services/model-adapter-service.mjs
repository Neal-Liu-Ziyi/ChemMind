import {
  AnthropicMessagesAdapter,
  DisabledModelAdapter,
  ModelAdapterError,
  OpenAICompatibleResponsesAdapter,
  modelAdapterFeatureEnabled,
  resolveAndAuthorizeNetworkEgress
} from "@auto-r/agent";
import { evaluateContextManifestContract } from "@auto-r/agent";
import {
  anthropicAdapterFeatureEnabled,
  getAnthropicProviderStatus,
  getModelProviderStatus,
  loadAnthropicProviderCredential,
  loadModelProviderCredential
} from "./model-provider-config.mjs";
import { recordModelCall } from "../repositories/model-call-repository.mjs";
import {
  acquireProviderRequest,
  completeProviderRequest,
  getProviderCircuitStatus
} from "../repositories/provider-circuit-repository.mjs";
import crypto from "node:crypto";
import { getModelProviderRegistryStatus, routeAgentModelProvider } from "./model-provider-registry-service.mjs";
import { getContextContractEvaluation, getContextManifest } from "../repositories/agent-context-repository.mjs";
import { appendModelProviderAttemptEvent } from "../repositories/model-provider-attempt-repository.mjs";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { verifyRecoveryJobDispatch } from "../repositories/recovery-job-repository.mjs";
import { assertSecurityScopeActive } from "../repositories/agent-security-repository.mjs";
import {modelRequestTimeoutMs,withProviderCapacityRetry,isRejectedProviderCapacity} from './model-request-policy.mjs';
import {
  createModelProviderAdapterEvaluation,
  getModelProviderAdapterEvaluationByIdempotencyKey,
  listModelProviderAdapterEvaluations
} from "../repositories/model-provider-evaluation-repository.mjs";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, stableValue(child)])
    );
  }
  return value;
}

function eventHash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function providerBinding({ runId = null, stepId = null, contextManifestId = null, profile = null } = {}) {
  const baseUrl = String(profile?.protocol === "anthropic-messages"
    ? process.env.ANTHROPIC_AI_BASE_URL || ""
    : process.env.MODELING_AI_BASE_URL || "");
  const model = String(profile?.modelRef || process.env.MODELING_AI_MODEL || "unknown");
  const providerKey = profile?.profileHash || `sha256:${crypto.createHash("sha256").update(`${baseUrl}|${model}`).digest("hex")}`;
  let providerLabel = model;
  try {
    providerLabel = `${new URL(baseUrl).host} · ${model}`;
  } catch {
    // Keep the non-secret model label when URL configuration is incomplete.
  }
  return { providerKey, providerLabel, runId, stepId, contextManifestId };
}

function transientProviderFailure(error) {
  if (error.code === "MODEL_PROVIDER_REQUEST_FAILED") return true;
  return error.code === "MODEL_PROVIDER_REJECTED"
    && [408, 409, 425, 429, 500, 502, 503, 504].includes(Number(error.details?.status));
}

function fallbackEligibleFailure(error) {
  return error?.code === "MODEL_PROVIDER_CIRCUIT_OPEN" || transientProviderFailure(error);
}

function normalizedAttemptProfile(profile, fallback = {}) {
  const normalized = {
    profileId: String(profile?.profileId || fallback.profileId || "").trim(),
    version: Number(profile?.version || fallback.version || 1),
    profileHash: String(profile?.profileHash || fallback.profileHash || "").trim(),
    modelRef: String(profile?.modelRef || fallback.modelRef || "unknown").trim(),
    protocol: String(profile?.protocol || fallback.protocol || "").trim(),
    fallbackGroup: profile?.fallbackGroup || null
  };
  if (!normalized.profileId || !Number.isInteger(normalized.version) || normalized.version < 1
    || !/^sha256:/.test(normalized.profileHash)
    || !["openai-compatible-responses", "anthropic-messages"].includes(normalized.protocol)) {
    throw new ModelAdapterError(
      "Model Provider route returned an incomplete Profile binding",
      "MODEL_PROVIDER_PROFILE_BINDING_INVALID",
      { modelExecutionStarted: false }
    );
  }
  return normalized;
}

async function recordAttemptEvent(recorder, input) {
  if (!recorder) return null;
  const event = { ...input, eventHash: eventHash(input) };
  const result = await recorder(event);
  return result.event || result;
}

function configuredOpenAIAdapter() {
  const baseUrl = process.env.MODELING_AI_BASE_URL;
  let providerOrigin = baseUrl;
  let providerPath = "/responses";
  try {
    const parsed = new URL(baseUrl);
    providerOrigin = parsed.origin;
    providerPath = `${parsed.pathname.replace(/\/+$/, "") || ""}/responses`;
  } catch {
    // The adapter will return a typed configuration/egress error at call time.
  }
  return new OpenAICompatibleResponsesAdapter({
    baseUrl,
    model: process.env.MODELING_AI_MODEL,
    credentialLoader: loadModelProviderCredential,
    inputTokenOverhead: Number(process.env.MODELING_AI_INPUT_TOKEN_OVERHEAD || 4000),
    egressAuthorizer: (request) => resolveAndAuthorizeNetworkEgress(
      request,
      [{
        policyId: "configured-model-provider",
        baseUrl: providerOrigin,
        pathPrefix: providerPath,
        methods: ["POST"],
        dataClasses: ["model-context"]
      }]
    ),
    enabled: true
  });
}

function configuredAnthropicAdapter() {
  const baseUrl = process.env.ANTHROPIC_AI_BASE_URL;
  let providerOrigin = baseUrl;
  let providerPath = "/messages";
  try {
    const parsed = new URL(baseUrl);
    providerOrigin = parsed.origin;
    providerPath = `${parsed.pathname.replace(/\/+$/, "") || ""}/messages`;
  } catch {
    // The adapter returns a typed configuration/egress error at call time.
  }
  return new AnthropicMessagesAdapter({
    baseUrl,
    model: process.env.ANTHROPIC_AI_MODEL,
    credentialLoader: loadAnthropicProviderCredential,
    inputTokenOverhead: Number(process.env.ANTHROPIC_AI_INPUT_TOKEN_OVERHEAD || 4000),
    egressAuthorizer: (request) => resolveAndAuthorizeNetworkEgress(
      request,
      [{
        policyId: "anthropic-model-provider",
        baseUrl: providerOrigin,
        pathPrefix: providerPath,
        methods: ["POST"],
        dataClasses: ["model-context"]
      }]
    ),
    enabled: anthropicAdapterFeatureEnabled()
  });
}

function configuredAdapterForProfile(profile) {
  if (profile.protocol === "anthropic-messages") return configuredAnthropicAdapter();
  if (profile.protocol === "openai-compatible-responses") return configuredOpenAIAdapter();
  return null;
}

function anyModelAdapterFeatureEnabled() {
  return modelAdapterFeatureEnabled() || anthropicAdapterFeatureEnabled();
}

export async function getAgentModelAdapterStatus() {
  const [provider, anthropic] = await Promise.all([
    getModelProviderStatus(),
    getAnthropicProviderStatus()
  ]);
  const enabled = anyModelAdapterFeatureEnabled();
  return {
    enabled,
    protocol: "model-provider-router-v1",
    reason: enabled ? null : "feature-flag-disabled",
    featureFlag: enabled,
    provider: {
      status: provider.status,
      protocol: provider.protocol,
      model: provider.model,
      baseUrl: provider.baseUrl,
      keySource: provider.keySource,
      reachable: provider.reachable
    },
    providers: [provider, anthropic].map((item) => ({
      status: item.status,
      protocol: item.protocol,
      model: item.model,
      baseUrl: item.baseUrl,
      keySource: item.keySource,
      reachable: item.reachable,
      executionEnabled: item.protocol === "anthropic-messages"
        ? anthropicAdapterFeatureEnabled()
        : modelAdapterFeatureEnabled()
    }))
  };
}

export async function getAgentProviderHealthStatus() {
  const registry = await getModelProviderRegistryStatus();
  const profile = registry.profiles.find((item) => item.currentDeployment && item.providerKind === "general-llm") || null;
  const binding = providerBinding({ profile });
  const circuit = await getProviderCircuitStatus(binding.providerKey);
  return { providerKey: binding.providerKey, providerLabel: binding.providerLabel, ...circuit };
}

export async function getModelProviderAdapterEvaluationAudit(dependencies = {}) {
  return {
    evaluations: await (
      dependencies.listEvaluations || listModelProviderAdapterEvaluations
    )()
  };
}

export async function evaluateModelProviderAdapter(profileId, profileVersion, payload = {}, dependencies = {}) {
  if (payload.researcherConfirmed !== true) {
    throw new Error("Researcher confirmation is required for Model Provider Adapter Evaluation");
  }
  const reason = String(payload.reason || "").trim();
  const idempotencyKey = String(payload.idempotencyKey || "").trim();
  if (!reason || reason.length > 1000 || !idempotencyKey || idempotencyKey.length > 240) {
    throw new Error("Model Provider Adapter Evaluation input is invalid");
  }
  const existing = await (
    dependencies.getExisting || getModelProviderAdapterEvaluationByIdempotencyKey
  )(idempotencyKey);
  if (existing) return { evaluation: existing, created: false, upgradedProfile: null };
  const registry = await (dependencies.getRegistry || getModelProviderRegistryStatus)();
  const profile = registry.profiles.find((item) => item.profileId === profileId
    && item.version === Number(profileVersion));
  if (!profile || profile.providerKind !== "general-llm" || profile.evaluationStatus !== "unverified"
    || !profile.currentDeployment || profile.deploymentStatus !== "available"
    || !["openai-compatible-responses", "anthropic-messages"].includes(profile.protocol)) {
    throw new Error("Model Provider Profile is not eligible for Adapter Evaluation");
  }
  const context = {
    probeVersion: "model-provider-adapter-probe-v1",
    probeId: "auto-r-provider-probe-v1",
    instruction: "Return the fixed probe ID and ok status through the required structured output."
  };
  const outputSchema = {
    name: "provider_adapter_probe_v1",
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["probeId", "status"],
      properties: {
        probeId: { type: "string", enum: ["auto-r-provider-probe-v1"] },
        status: { type: "string", enum: ["ok"] }
      }
    }
  };
  const adapter = dependencies.adapter || configuredAdapterForProfile(profile);
  if (!adapter || typeof adapter.generate !== "function") {
    throw new Error("Model Provider Profile has no configured Adapter");
  }
  const binding = providerBinding({ profile });
  let permit;
  let result;
  let caught;
  try {
    permit = await (dependencies.acquireProviderRequest || acquireProviderRequest)(binding);
    if (!permit.allowed) throw new ModelAdapterError("Model Provider Circuit blocked the Adapter probe", "MODEL_PROVIDER_CIRCUIT_OPEN", { retryAt: permit.retryAt, modelExecutionStarted: false });
    result = await adapter.generate({
      context,
      outputSchema,
      tools: [],
      maxOutputTokens: 64,
      maxTotalTokens: 10_000,
      reasoningEffort: "low",
      metadata: { probe: "model-provider-adapter-v1" }
    });
    if (result.output?.probeId !== "auto-r-provider-probe-v1" || result.output?.status !== "ok") {
      throw new ModelAdapterError("Model Provider Adapter probe output is incorrect", "MODEL_PROVIDER_PROBE_FAILED", { requestHash: result.requestHash, responseHash: result.responseHash, modelExecutionStarted: true });
    }
    await (dependencies.completeProviderRequest || completeProviderRequest)(binding, permit, {
      outcome: "success",
      reasonCode: "MODEL_PROVIDER_ADAPTER_PROBE_PASSED",
      statusCode: 200,
      details: { requestHash: result.requestHash, responseHash: result.responseHash }
    });
  } catch (error) {
    caught = error;
    if (permit?.allowed) {
      await (dependencies.completeProviderRequest || completeProviderRequest)(binding, permit, {
        outcome: transientProviderFailure(error) ? "transient-failure" : "neutral",
        reasonCode: "MODEL_PROVIDER_ADAPTER_PROBE_FAILED",
        statusCode: error.details?.status || null,
        errorCode: error.code || "MODEL_PROVIDER_PROBE_FAILED",
        details: { requestHash: error.details?.requestHash || null }
      }).catch(() => {});
    }
  }
  const requestHash = result?.requestHash
    || caught?.details?.requestHash
    || eventHash({ profileHash: profile.profileHash, context, outputSchema });
  const responseHash = result?.responseHash
    || caught?.details?.responseHash
    || eventHash({ errorCode: caught?.code || "MODEL_PROVIDER_PROBE_FAILED" });
  const evaluationBody = {
    evaluatorVersion: "model-provider-adapter-evaluator-v1",
    profileId: profile.profileId,
    profileVersion: profile.version,
    profileHash: profile.profileHash,
    protocol: profile.protocol,
    modelRef: profile.modelRef,
    endpointHash: profile.endpointHash,
    requestHash,
    responseHash,
    inputTokens: result?.usage?.input_tokens ?? null,
    outputTokens: result?.usage?.output_tokens ?? null,
    status: caught ? "failed" : "passed"
  };
  const stored = await (
    dependencies.createEvaluation || createModelProviderAdapterEvaluation
  )({
    ...evaluationBody,
    evaluationHash: eventHash(evaluationBody),
    reason,
    idempotencyKey
  });
  if (caught) {
    caught.evaluationId = stored.evaluation.id;
    throw caught;
  }
  const upgradedRegistry = await (dependencies.getRegistry || getModelProviderRegistryStatus)();
  const upgradedProfile = upgradedRegistry.profiles.find((item) => item.profileId === profile.profileId
    && item.version > profile.version && item.evaluationStatus === "limited") || null;
  return { ...stored, upgradedProfile };
}

export async function generateWithModelProviderEvaluationProfile({ profileId, profileVersion, context, outputSchema, maxOutputTokens = 1200, maxTotalTokens = 12000, reasoningEffort = "low", metadata = {} }, dependencies = {}) {
  const registry = await (dependencies.getRegistry || getModelProviderRegistryStatus)();
  const profile = registry.profiles.find((item) => item.profileId === profileId && item.version === Number(profileVersion));
  if (!profile || !profile.currentDeployment || profile.deploymentStatus !== "available"
    || !["limited", "passed"].includes(profile.evaluationStatus)
    || profile.providerKind !== "general-llm") throw new Error("Model Provider Profile is not eligible for held-out generation");
  const adapter = dependencies.adapter || configuredAdapterForProfile(profile);
  if (!adapter || typeof adapter.generate !== "function") throw new Error("Model Provider Profile has no configured Adapter");
  const binding = providerBinding({ profile });
  let permit;
  try {
    permit = await (dependencies.acquireProviderRequest || acquireProviderRequest)(binding);
    if (!permit.allowed) throw new ModelAdapterError("Model Provider Circuit blocked held-out generation", "MODEL_PROVIDER_CIRCUIT_OPEN", { retryAt: permit.retryAt, modelExecutionStarted: false });
    const result = await adapter.generate({ context, outputSchema, tools: [], maxOutputTokens, maxTotalTokens, reasoningEffort, metadata: { ...metadata, evaluationOnly: true } });
    await (dependencies.completeProviderRequest || completeProviderRequest)(binding, permit, { outcome: "success", reasonCode: "MODEL_PROVIDER_HELD_OUT_GENERATION_PASSED", statusCode: 200, details: { requestHash: result.requestHash, responseHash: result.responseHash } });
    return { profile, result };
  } catch (error) {
    if (permit?.allowed) await (dependencies.completeProviderRequest || completeProviderRequest)(binding, permit, { outcome: transientProviderFailure(error) ? "transient-failure" : "neutral", reasonCode: "MODEL_PROVIDER_HELD_OUT_GENERATION_FAILED", statusCode: error.details?.status || null, errorCode: error.code || "MODEL_PROVIDER_GENERATION_FAILED", details: { requestHash: error.details?.requestHash || null } }).catch(() => {});
    throw error;
  }
}

export async function generateWithConversationSupervisorModel({ projectId, threadId = null, routingResearchMode = "reaction-optimization", operation = "conversation-supervision", context, outputSchema, maxOutputTokens = 900, maxTotalTokens = 10000, reasoningEffort = "medium", metadata = {}, images = [], signal = null, retainOverBudgetResult=false, promptCache=null, onProviderWait=async()=>{}, onProviderStart=async()=>{} }, dependencies = {}) {
  const executionEnabled = dependencies.executionEnabled == null ? anyModelAdapterFeatureEnabled() : dependencies.executionEnabled === true;
  const routing = await (dependencies.routeProvider || routeAgentModelProvider)({
    runId: null,
    stepId: null,
    contextManifestId: null,
    operation,
    researchMode: routingResearchMode,
    requiredCapabilities: ["structured-generation"],
    dataClasses: ["model-context"],
    sideEffectLevel: "draft-only",
    allowedProviderKinds: ["general-llm"],
    allowedEvaluationStatuses: ["passed", "limited"],
    allowRemoteProvider: true,
    allowFallback: false,
    executionEnabled
  });
  if (routing.status !== "selected") throw new ModelAdapterError(executionEnabled ? "No evaluated Model Provider satisfies Conversation Supervisor routing" : "ModelAdapter is disabled by feature flag", executionEnabled ? "CONVERSATION_SUPERVISOR_PROVIDER_UNAVAILABLE" : "MODEL_ADAPTER_DISABLED", { routingDecisionId: routing.id, modelExecutionStarted: false });
  const profile = normalizedAttemptProfile(routing.selectedProfile, { profileId: routing.selectedProfileId, version: routing.selectedProfileVersion, profileHash: routing.candidateEvaluations?.find((item) => item.profileId === routing.selectedProfileId)?.profileHash });
  await (dependencies.assertProviderScopeActive || assertSecurityScopeActive)({ scopeType: "provider", scopeId: profile.profileId, binding: { projectId, threadId, operation } });
  const adapter = dependencies.adapter || configuredAdapterForProfile(profile);
  if (!adapter || typeof adapter.generate !== "function") throw new ModelAdapterError("Conversation Supervisor Profile has no configured Adapter", "CONVERSATION_SUPERVISOR_ADAPTER_UNAVAILABLE", { routingDecisionId: routing.id, modelExecutionStarted: false });
  const binding = providerBinding({ profile });
  const {acquireProviderSlot,noteProviderRateLimit,acquireAvailableProviderPermit,providerConcurrencySnapshot}=await import('./provider-concurrency-service.mjs');
  // Different model profiles using the configured endpoint share its capacity.
  let concurrencyKey=profile.profileId;
  if(!dependencies.adapter){
    const endpoint=profile.protocol==='anthropic-messages'?process.env.ANTHROPIC_AI_BASE_URL:process.env.MODELING_AI_BASE_URL;
    try{concurrencyKey=`endpoint:${eventHash(new URL(endpoint).origin)}`;}catch{concurrencyKey=profile.profileId;}
  }
  const timeoutMs=modelRequestTimeoutMs({context,outputSchema,maxOutputTokens});
  return withProviderCapacityRetry(async()=>{
  const pool=providerConcurrencySnapshot(concurrencyKey);
  if(pool&&pool.active>=pool.limit)await onProviderWait({reasonCode:'provider-capacity-wait'});
  const releaseSlot=await acquireProviderSlot(concurrencyKey,signal).catch(error=>{
    if(signal?.aborted)throw new ModelAdapterError('Model request cancelled while waiting for capacity','MODEL_PROVIDER_WAIT_CANCELLED',{modelExecutionStarted:false});
    throw error;
  });
  let permit;
  try {
    permit = await acquireAvailableProviderPermit(binding,{
      acquire:dependencies.acquireProviderRequest||acquireProviderRequest,
      signal,wait:dependencies.waitForProviderCapacity
    });
    if (!permit.allowed) throw new ModelAdapterError("Model service is temporarily unavailable; completed work is saved. Retry after recovery.", "MODEL_PROVIDER_CIRCUIT_OPEN", { reasonCode:permit.reasonCode, retryAt: permit.retryAt, routingDecisionId: routing.id, modelExecutionStarted: false });
    if(signal?.aborted)throw new ModelAdapterError('Model request cancelled before execution','MODEL_PROVIDER_WAIT_CANCELLED',{modelExecutionStarted:false});
    await onProviderStart();
    const result = await adapter.generate({ context, outputSchema, tools: [], maxOutputTokens, maxTotalTokens, reasoningEffort, images, signal, timeoutMs, retainOverBudgetResult, promptCache, metadata: { ...metadata, operation, providerProfileId: profile.profileId } });
    await (dependencies.completeProviderRequest || completeProviderRequest)(binding, permit, { outcome: "success", reasonCode: "CONVERSATION_SUPERVISOR_REQUEST_SUCCEEDED", statusCode: 200, details: { requestHash: result.requestHash, responseHash: result.responseHash } });
    return { ...result, routingDecisionId: routing.id, providerProfileId: profile.profileId, providerProfileVersion: profile.version, providerProfileHash: profile.profileHash, modelRef: profile.modelRef };
  } catch (error) {
    if(error.details?.status===429)noteProviderRateLimit(concurrencyKey,error.details.retryAfterMs??2000);
    if (permit?.allowed) await (dependencies.completeProviderRequest || completeProviderRequest)(binding, permit, { outcome: !isRejectedProviderCapacity(error)&&transientProviderFailure(error) ? "transient-failure" : "neutral", reasonCode: "CONVERSATION_SUPERVISOR_REQUEST_FAILED", statusCode: error.details?.status || null, errorCode: error.code || "CONVERSATION_SUPERVISOR_FAILED", details: { requestHash: error.details?.requestHash || null } }).catch(()=>{});
    throw error;
  }finally{releaseSlot();}
  },{signal,onWait:onProviderWait,wait:dependencies.waitForRateLimit});
}

export async function generateWithAgentModel({
  runId,
  stepId,
  contextManifestId,
  researchMode,
  operation,
  requiredCapabilities,
  context,
  outputSchema,
  tools = [],
  maxOutputTokens = 2000,
  maxTotalTokens = null,
  reasoningEffort = "low",
  metadata = {},
  signal = null,
  fallbackRecovery = null
}, dependencies = {}) {
  const recordCall = dependencies.recordModelCall || recordModelCall;
  const [contextManifest, contextEvaluation] = await Promise.all([(dependencies.getContextManifest || getContextManifest)(contextManifestId), (dependencies.getContextEvaluation || getContextContractEvaluation)(contextManifestId)]);
  const contextPreflight = (dependencies.evaluateContext || evaluateContextManifestContract)({ manifest: { ...contextManifest, context }, expected: { runId, stepId, agentId: contextManifest.agentId, agentRole: contextManifest.agentRole, executionKind: "model" } });
  if (contextEvaluation.status !== "passed" || contextEvaluation.contextHash !== contextManifest.contextHash || contextEvaluation.contextContractHash !== contextManifest.contextContractHash || contextPreflight.status !== "passed" || contextManifest.executionKind !== "model") {
    const error = new ModelAdapterError("Model Context failed the persisted Context Contract", "MODEL_CONTEXT_CONTRACT_INVALID", { contextManifestId, contextEvaluationId: contextEvaluation.id, findings: contextPreflight.findings, modelExecutionStarted: false });
    await recordCall({ runId, stepId, contextManifestId, contextEvaluationId: contextEvaluation.id, result: null, status: "blocked", errorCode: error.code }).catch(() => {});
    throw error;
  }
  let fallbackAuthorized = false;
  if (fallbackRecovery) {
    const fallbackRecoveryAttemptId = String(fallbackRecovery.recoveryAttemptId || "").trim();
    const detail = await (dependencies.getRun || getAgentRun)(runId);
    const attempt = (detail.recoveryAttempts || []).find((item) => item.id === fallbackRecoveryAttemptId);
    const latestAttempt = detail.recoveryAttempts?.at(-1) || null;
    if (!attempt || latestAttempt?.id !== attempt.id || attempt.action !== "retry-provider"
      || attempt.status !== "accepted" || attempt.createdBy !== "researcher") {
      throw new ModelAdapterError(
        "Provider fallback requires the latest researcher-accepted retry-provider Recovery Attempt",
        "MODEL_PROVIDER_FALLBACK_NOT_AUTHORIZED",
        { modelExecutionStarted: false, recoveryAttemptId: fallbackRecoveryAttemptId }
      );
    }
    await (dependencies.verifyRecoveryDispatch || verifyRecoveryJobDispatch)({
      jobId: fallbackRecovery.jobId,
      runId,
      leaseToken: fallbackRecovery.leaseToken,
      workerId: fallbackRecovery.workerId
    });
    fallbackAuthorized = true;
  }
  const executionEnabled = dependencies.executionEnabled == null
    ? anyModelAdapterFeatureEnabled()
    : dependencies.executionEnabled === true;
  const routeProvider = dependencies.routeProvider || routeAgentModelProvider;
  const routing = await routeProvider({
    runId,
    stepId,
    contextManifestId,
    operation,
    researchMode,
    requiredCapabilities,
    dataClasses: ["model-context"],
    sideEffectLevel: "draft-only",
    allowedProviderKinds: ["general-llm"],
    allowedEvaluationStatuses: ["passed", "limited"],
    allowRemoteProvider: true,
    allowFallback: fallbackAuthorized,
    executionEnabled
  });
  if (routing.status !== "selected") {
    throw new ModelAdapterError(
      executionEnabled ? "No evaluated Model Provider satisfies the routing policy" : "ModelAdapter is disabled by feature flag",
      executionEnabled ? "MODEL_PROVIDER_ROUTE_UNAVAILABLE" : "MODEL_ADAPTER_DISABLED",
      { routingDecisionId: routing.id, requestHash: routing.requestHash, modelExecutionStarted: false }
    );
  }
  const selectedProfile = normalizedAttemptProfile(routing.selectedProfile, {
    profileId: routing.selectedProfileId,
    version: routing.selectedProfileVersion,
    profileHash: routing.candidateEvaluations?.find((item) => item.profileId === routing.selectedProfileId)?.profileHash
  });
  const fallbackProfiles = fallbackAuthorized ? (routing.fallbackProfiles || []) : [];
  if (fallbackAuthorized) {
    const expectedIds = routing.fallbackProfileIds || [];
    if (routing.fallbackAllowed !== true
      || expectedIds.length !== fallbackProfiles.length
      || fallbackProfiles.some((profile, index) => profile.profileId !== expectedIds[index]
        || !selectedProfile.fallbackGroup
        || profile.fallbackGroup !== selectedProfile.fallbackGroup)) {
      throw new ModelAdapterError(
        "Model Provider fallback route is incomplete or incompatible",
        "MODEL_PROVIDER_FALLBACK_ROUTE_INVALID",
        { routingDecisionId: routing.id, modelExecutionStarted: false }
      );
    }
  }
  const attemptProfiles = [
    selectedProfile,
    ...fallbackProfiles.map((profile) => normalizedAttemptProfile(profile))
  ];
  if (attemptProfiles.length > 3) {
    throw new ModelAdapterError(
      "Model Provider fallback attempt budget exceeds three Profiles",
      "MODEL_PROVIDER_FALLBACK_BUDGET_EXCEEDED",
      { routingDecisionId: routing.id, modelExecutionStarted: false }
    );
  }
  const adapterForProfile = dependencies.adapterForProfile
    || ((profile, index) => index === 0
      ? dependencies.adapter || (executionEnabled
        ? configuredAdapterForProfile(profile)
        : new DisabledModelAdapter())
      : configuredAdapterForProfile(profile));
  const adapters = [];
  for (const [index, profile] of attemptProfiles.entries()) {
    const adapter = await adapterForProfile(profile, index);
    if (!adapter || typeof adapter.generate !== "function") {
      throw new ModelAdapterError(
        "Every routed Model Provider Profile requires an explicit Adapter",
        "MODEL_PROVIDER_FALLBACK_ADAPTER_UNAVAILABLE",
        { routingDecisionId: routing.id, profileId: profile.profileId, modelExecutionStarted: false }
      );
    }
    adapters.push(adapter);
  }
  const attemptRecorder = dependencies.recordProviderAttempt
    || (!dependencies.routeProvider && routing.id ? appendModelProviderAttemptEvent : null);
  let previousError = null;
  for (const [index, profile] of attemptProfiles.entries()) {
    if (index > 0 && !fallbackEligibleFailure(previousError)) break;
    const assertProviderActive = dependencies.assertProviderScopeActive
      || (!dependencies.routeProvider ? assertSecurityScopeActive : async () => ({ active: true }));
    await assertProviderActive({
      scopeType: "provider",
      scopeId: profile.profileId,
      binding: { runId, stepId, contextManifestId }
    });
    const attemptNumber = index + 1;
    const attemptBase = {
      routingDecisionId: routing.id,
      runId,
      stepId,
      contextManifestId,
      attemptNumber,
      profileId: profile.profileId,
      profileVersion: profile.version,
      profileHash: profile.profileHash,
      fallback: index > 0,
      previousProfileId: index > 0 ? attemptProfiles[index - 1].profileId : null,
      triggerErrorCode: index > 0 ? previousError?.code || "MODEL_ADAPTER_FAILED" : null
    };
    await recordAttemptEvent(attemptRecorder, {
      ...attemptBase,
      eventType: "started",
      errorCode: null,
      requestHash: null,
      responseHash: null,
      inputTokens: null,
      outputTokens: null
    });
    const binding = providerBinding({ runId, stepId, contextManifestId, profile });
    let permit;
    let permitCompleted = false;
    try {
      if (executionEnabled) {
        permit = await (dependencies.acquireProviderRequest || acquireProviderRequest)(binding);
        if (!permit.allowed) {
          const requestHash = `sha256:${crypto.createHash("sha256").update(JSON.stringify({ context, outputSchema, tools, maxOutputTokens, maxTotalTokens })).digest("hex")}`;
          throw new ModelAdapterError("Model Provider Circuit blocked the request", "MODEL_PROVIDER_CIRCUIT_OPEN", {
            reasonCode: permit.reasonCode,
            retryAt: permit.retryAt,
            requestHash,
            modelExecutionStarted: false,
            modelCallMetadata: {
              provider: "openai-compatible",
              protocol: "responses",
              model: profile.modelRef,
              requestHash,
              responseHash: null,
              usage: null,
              toolCalls: []
            }
          });
        }
      }
      const result = await adapters[index].generate({
        context,
        outputSchema,
        tools,
        maxOutputTokens,
        maxTotalTokens,
        reasoningEffort,
        metadata: { ...metadata, providerProfileId: profile.profileId, providerAttemptNumber: attemptNumber },
        signal
      });
      if (permit?.allowed) {
        await (dependencies.completeProviderRequest || completeProviderRequest)(binding, permit, {
          outcome: "success",
          reasonCode: "MODEL_PROVIDER_REQUEST_SUCCEEDED",
          statusCode: 200,
          details: { responseId: result.responseId || null, requestHash: result.requestHash }
        });
        permitCompleted = true;
      }
      const ledger = await recordCall({
        runId,
        stepId,
        contextManifestId,
        contextEvaluationId: contextEvaluation.id,
        routingDecisionId: routing.id,
        result
      });
      await recordAttemptEvent(attemptRecorder, {
        ...attemptBase,
        eventType: "succeeded",
        errorCode: null,
        requestHash: result.requestHash || null,
        responseHash: result.responseHash || null,
        inputTokens: result.usage?.input_tokens ?? null,
        outputTokens: result.usage?.output_tokens ?? null
      });
      return {
        ...result,
        routingDecisionId: routing.id,
        providerProfileId: profile.profileId,
        providerAttemptNumber: attemptNumber,
        fallbackUsed: index > 0,
        ledger
      };
    } catch (error) {
      if (permit?.allowed && !permitCompleted) {
        const transient = transientProviderFailure(error);
        await (dependencies.completeProviderRequest || completeProviderRequest)(binding, permit, {
          outcome: transient ? "transient-failure" : "neutral",
          reasonCode: transient ? "MODEL_PROVIDER_TRANSIENT_FAILURE" : "MODEL_REQUEST_RELEASED_WITHOUT_PROVIDER_FAILURE",
          statusCode: error.details?.status || null,
          errorCode: error.code || "MODEL_ADAPTER_FAILED",
          details: { requestHash: error.details?.requestHash || null }
        });
        permitCompleted = true;
      }
      const failureResult = error.details?.modelCallMetadata || null;
      const blocked = [
        "MODEL_CONTEXT_BUDGET_EXCEEDED",
        "MODEL_PROVIDER_CIRCUIT_OPEN",
        "MODEL_EGRESS_BLOCKED",
        "MODEL_CREDENTIAL_UNAVAILABLE"
      ].includes(error.code);
      await recordCall({
        runId,
        stepId,
        contextManifestId,
        contextEvaluationId: contextEvaluation.id,
        routingDecisionId: routing.id,
        result: failureResult,
        status: blocked ? "blocked" : "failed",
        errorCode: error.code || "MODEL_ADAPTER_FAILED"
      }).catch(() => {});
      await recordAttemptEvent(attemptRecorder, {
        ...attemptBase,
        eventType: blocked ? "blocked" : "failed",
        errorCode: error.code || "MODEL_ADAPTER_FAILED",
        requestHash: error.details?.requestHash || failureResult?.requestHash || null,
        responseHash: failureResult?.responseHash || null,
        inputTokens: failureResult?.usage?.input_tokens ?? null,
        outputTokens: failureResult?.usage?.output_tokens ?? null
      });
      previousError = error;
      if (index + 1 < attemptProfiles.length && fallbackEligibleFailure(error)) continue;
      throw error;
    }
  }
  throw previousError || new ModelAdapterError(
    "Model Provider fallback attempt plan did not execute",
    "MODEL_PROVIDER_FALLBACK_NOT_EXECUTED",
    { routingDecisionId: routing.id, modelExecutionStarted: false }
  );
}

import {
  DisabledModelAdapter,
  ModelAdapterError,
  OpenAICompatibleResponsesAdapter,
  modelAdapterFeatureEnabled,
  resolveAndAuthorizeNetworkEgress
} from "@auto-r/agent";
import { evaluateContextManifestContract } from "@auto-r/agent";
import { loadModelProviderCredential, getModelProviderStatus } from "./model-provider-config.mjs";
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
  const baseUrl = String(process.env.MODELING_AI_BASE_URL || "");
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
    fallbackGroup: profile?.fallbackGroup || null
  };
  if (!normalized.profileId || !Number.isInteger(normalized.version) || normalized.version < 1
    || !/^sha256:/.test(normalized.profileHash)) {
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

function configuredAdapter() {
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

export async function getAgentModelAdapterStatus() {
  const provider = await getModelProviderStatus();
  const adapter = modelAdapterFeatureEnabled()
    ? configuredAdapter()
    : new DisabledModelAdapter();
  return {
    ...adapter.status(),
    featureFlag: modelAdapterFeatureEnabled(),
    provider: {
      status: provider.status,
      protocol: provider.protocol,
      model: provider.model,
      baseUrl: provider.baseUrl,
      keySource: provider.keySource,
      reachable: provider.reachable
    }
  };
}

export async function getAgentProviderHealthStatus() {
  const registry = await getModelProviderRegistryStatus();
  const profile = registry.profiles.find((item) => item.currentDeployment && item.providerKind === "general-llm") || null;
  const binding = providerBinding({ profile });
  const circuit = await getProviderCircuitStatus(binding.providerKey);
  return { providerKey: binding.providerKey, providerLabel: binding.providerLabel, ...circuit };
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
    ? modelAdapterFeatureEnabled()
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
      ? dependencies.adapter || (executionEnabled ? configuredAdapter(profile) : new DisabledModelAdapter())
      : null);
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

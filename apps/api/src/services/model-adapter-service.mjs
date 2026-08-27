import {
  DisabledModelAdapter,
  ModelAdapterError,
  OpenAICompatibleResponsesAdapter,
  modelAdapterFeatureEnabled,
  resolveAndAuthorizeNetworkEgress
} from "@auto-r/agent";
import { loadModelProviderCredential, getModelProviderStatus } from "./model-provider-config.mjs";
import { recordModelCall } from "../repositories/model-call-repository.mjs";
import {
  acquireProviderRequest,
  completeProviderRequest,
  getProviderCircuitStatus
} from "../repositories/provider-circuit-repository.mjs";
import crypto from "node:crypto";

function providerBinding({ runId = null, stepId = null, contextManifestId = null } = {}) {
  const baseUrl = String(process.env.MODELING_AI_BASE_URL || "");
  const model = String(process.env.MODELING_AI_MODEL || "unknown");
  const providerKey = `sha256:${crypto.createHash("sha256").update(`${baseUrl}|${model}`).digest("hex")}`;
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
  const binding = providerBinding();
  const circuit = await getProviderCircuitStatus(binding.providerKey);
  return { providerKey: binding.providerKey, providerLabel: binding.providerLabel, ...circuit };
}

export async function generateWithAgentModel({ runId, stepId, contextManifestId, context, outputSchema, tools = [], maxOutputTokens = 2000, maxTotalTokens = null, reasoningEffort = "low", metadata = {}, signal = null }) {
  const adapter = modelAdapterFeatureEnabled()
    ? configuredAdapter()
    : new DisabledModelAdapter();
  const binding = providerBinding({ runId, stepId, contextManifestId });
  let permit;
  let permitCompleted = false;
  try {
    if (modelAdapterFeatureEnabled()) {
      permit = await acquireProviderRequest(binding);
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
            model: process.env.MODELING_AI_MODEL || "unknown",
            requestHash,
            responseHash: null,
            usage: null,
            toolCalls: []
          }
        });
      }
    }
    const result = await adapter.generate({ context, outputSchema, tools, maxOutputTokens, maxTotalTokens, reasoningEffort, metadata, signal });
    if (permit?.allowed) {
      await completeProviderRequest(binding, permit, {
        outcome: "success",
        reasonCode: "MODEL_PROVIDER_REQUEST_SUCCEEDED",
        statusCode: 200,
        details: { responseId: result.responseId || null, requestHash: result.requestHash }
      });
      permitCompleted = true;
    }
    const ledger = await recordModelCall({ runId, stepId, contextManifestId, result });
    return { ...result, ledger };
  } catch (error) {
    if (permit?.allowed && !permitCompleted) {
      const transient = transientProviderFailure(error);
      await completeProviderRequest(binding, permit, {
        outcome: transient ? "transient-failure" : "neutral",
        reasonCode: transient ? "MODEL_PROVIDER_TRANSIENT_FAILURE" : "MODEL_REQUEST_RELEASED_WITHOUT_PROVIDER_FAILURE",
        statusCode: error.details?.status || null,
        errorCode: error.code || "MODEL_ADAPTER_FAILED",
        details: { requestHash: error.details?.requestHash || null }
      });
      permitCompleted = true;
    }
    const failureResult = error.details?.modelCallMetadata || null;
    await recordModelCall({
      runId,
      stepId,
      contextManifestId,
      result: failureResult,
      status: ["MODEL_CONTEXT_BUDGET_EXCEEDED", "MODEL_PROVIDER_CIRCUIT_OPEN"].includes(error.code) ? "blocked" : "failed",
      errorCode: error.code || "MODEL_ADAPTER_FAILED"
    }).catch(() => {});
    throw error;
  }
}

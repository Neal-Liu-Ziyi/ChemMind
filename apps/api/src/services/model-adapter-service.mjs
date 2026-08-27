import {
  DisabledModelAdapter,
  OpenAICompatibleResponsesAdapter,
  modelAdapterFeatureEnabled,
  resolveAndAuthorizeNetworkEgress
} from "@auto-r/agent";
import { loadModelProviderCredential, getModelProviderStatus } from "./model-provider-config.mjs";
import { recordModelCall } from "../repositories/model-call-repository.mjs";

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

export async function generateWithAgentModel({ runId, stepId, contextManifestId, context, outputSchema, tools = [], maxOutputTokens = 2000, maxTotalTokens = null, reasoningEffort = "low", metadata = {} }) {
  const adapter = modelAdapterFeatureEnabled()
    ? configuredAdapter()
    : new DisabledModelAdapter();
  try {
    const result = await adapter.generate({ context, outputSchema, tools, maxOutputTokens, maxTotalTokens, reasoningEffort, metadata });
    const ledger = await recordModelCall({ runId, stepId, contextManifestId, result });
    return { ...result, ledger };
  } catch (error) {
    const failureResult = error.details?.modelCallMetadata || null;
    await recordModelCall({
      runId,
      stepId,
      contextManifestId,
      result: failureResult,
      status: error.code === "MODEL_CONTEXT_BUDGET_EXCEEDED" ? "blocked" : "failed",
      errorCode: error.code || "MODEL_ADAPTER_FAILED"
    }).catch(() => {});
    throw error;
  }
}

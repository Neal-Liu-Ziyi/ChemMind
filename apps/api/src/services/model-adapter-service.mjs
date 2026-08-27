import {
  DisabledModelAdapter,
  OpenAICompatibleResponsesAdapter,
  modelAdapterFeatureEnabled
} from "@auto-r/agent";
import { loadModelProviderCredential, getModelProviderStatus } from "./model-provider-config.mjs";
import { recordModelCall } from "../repositories/model-call-repository.mjs";

function configuredAdapter() {
  return new OpenAICompatibleResponsesAdapter({
    baseUrl: process.env.MODELING_AI_BASE_URL,
    model: process.env.MODELING_AI_MODEL,
    credentialLoader: loadModelProviderCredential,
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

export async function generateWithAgentModel({ runId, stepId, contextManifestId, context, outputSchema, tools = [], maxOutputTokens = 2000, reasoningEffort = "low", metadata = {} }) {
  const adapter = modelAdapterFeatureEnabled()
    ? configuredAdapter()
    : new DisabledModelAdapter();
  try {
    const result = await adapter.generate({ context, outputSchema, tools, maxOutputTokens, reasoningEffort, metadata });
    const ledger = await recordModelCall({ runId, stepId, contextManifestId, result });
    return { ...result, ledger };
  } catch (error) {
    await recordModelCall({
      runId,
      stepId,
      contextManifestId,
      result: null,
      errorCode: error.code || "MODEL_ADAPTER_FAILED"
    }).catch(() => {});
    throw error;
  }
}


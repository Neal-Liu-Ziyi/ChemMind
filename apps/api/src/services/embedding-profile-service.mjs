import { OllamaEmbeddingAdapter } from "@auto-r/agent";
import {
  AgentContractValidationError,
  validateEmbeddingProfileRegistrationInput
} from "@auto-r/contracts/agent";
import { createAgentEmbeddingProfile } from "../repositories/agent-embedding-repository.mjs";

const PROFILE_PROBE_TEXT = "ChemMind local embedding profile verification probe.";

function configuredSettings() {
  const baseUrl = String(process.env.OLLAMA_EMBEDDING_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const model = String(process.env.OLLAMA_EMBEDDING_MODEL || "").trim();
  const dimensions = Number(process.env.OLLAMA_EMBEDDING_DIMENSIONS || 0);
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.username || parsed.password || !["", "/"].includes(parsed.pathname)) {
    throw new Error("Ollama Embedding registration requires a credential-free literal 127.0.0.1 HTTP origin");
  }
  return { baseUrl, model, dimensions, origin: parsed.origin };
}

function localOllamaAuthorizer(origin) {
  return async ({ url, method }) => {
    const target = new URL(url);
    const allowed = new Set([`${origin}/api/tags`, `${origin}/api/embed`]);
    if (!allowed.has(target.href) || !["GET", "POST"].includes(method)) {
      throw new Error("Ollama Embedding request is outside the registered loopback endpoints");
    }
  };
}

export async function registerConfiguredEmbeddingProfile(payload, dependencies = {}) {
  const input = validateEmbeddingProfileRegistrationInput(payload);
  const settings = configuredSettings();
  if (!settings.model || !Number.isInteger(settings.dimensions)) throw new Error("Ollama Embedding model configuration is incomplete");
  if (input.expectedModel !== settings.model) {
    throw new AgentContractValidationError("expectedModel does not match the configured Ollama model", "expectedModel");
  }
  if (input.expectedDimensions !== settings.dimensions) {
    throw new AgentContractValidationError("expectedDimensions does not match the configured Ollama dimensions", "expectedDimensions");
  }
  const adapter = new OllamaEmbeddingAdapter({
    baseUrl: settings.baseUrl,
    model: settings.model,
    dimensions: settings.dimensions,
    enabled: true,
    fetchImplementation: dependencies.fetchImplementation || fetch,
    egressAuthorizer: localOllamaAuthorizer(settings.origin)
  });
  const inspected = await adapter.inspectModel();
  const probe = await adapter.embed({ inputs: [PROFILE_PROBE_TEXT] });
  if (probe.vectors.length !== 1 || probe.vectors[0].length !== settings.dimensions) {
    throw new Error("Ollama Embedding verification probe returned an unexpected vector shape");
  }
  const createProfile = dependencies.createProfileImplementation || createAgentEmbeddingProfile;
  const profile = await createProfile({
    profileId: input.profileId,
    status: "evaluation",
    providerType: "local",
    modelRef: settings.model,
    dimensions: settings.dimensions,
    maxInputCharacters: input.maxInputCharacters,
    configuration: {
      adapter: "ollama",
      localOrigin: settings.origin,
      modelDigest: inspected.digest,
      modelMetadataHash: inspected.metadataHash,
      modelSizeBytes: inspected.sizeBytes,
      modelFamily: inspected.family,
      parameterSize: inspected.parameterSize,
      quantizationLevel: inspected.quantizationLevel,
      truncate: false,
      probeRequestHash: probe.requestHash,
      probeResponseHash: probe.responseHash,
      registrationReason: input.reason
    },
    createdBy: "researcher",
    researcherConfirmed: true,
    idempotencyKey: input.idempotencyKey
  });
  return {
    profile,
    verification: {
      model: inspected.model,
      modelDigest: inspected.digest,
      dimensions: settings.dimensions,
      normalized: true,
      promptEvalCount: probe.promptEvalCount,
      modelMetadataHash: inspected.metadataHash,
      probeRequestHash: probe.requestHash,
      probeResponseHash: probe.responseHash,
      externalNetworkUsed: false,
      researchDataUsed: false
    }
  };
}

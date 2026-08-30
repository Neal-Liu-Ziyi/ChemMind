import crypto from "node:crypto";
import { defineModelProviderProfile, routeModelProvider } from "@auto-r/agent";
import { getChemistryToolkitInfo } from "@auto-r/chemistry";
import {
  getAnthropicProviderStatus,
  getChemistryModelProviderStatus,
  getModelProviderStatus
} from "./model-provider-config.mjs";
import {
  listModelProviderProfiles,
  modelProviderHasPassingRetrievalEvaluation,
  recordModelProviderRoutingDecision,
  registerModelProviderProfile
} from "../repositories/model-provider-registry-repository.mjs";
import { hasPassingChemistryModelEvaluation } from "../repositories/chemistry-model-repository.mjs";
import { hasPassingModelProviderAdapterEvaluation } from "../repositories/model-provider-evaluation-repository.mjs";

function digest(value) {
  return `sha256:${crypto.createHash("sha256").update(String(value)).digest("hex")}`;
}

function profileSuffix(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex").slice(0, 16);
}

async function currentProfiles() {
  const [configured, anthropic, chemistryModel, chemistry] = await Promise.all([
    getModelProviderStatus(),
    getAnthropicProviderStatus(),
    getChemistryModelProviderStatus(),
    getChemistryToolkitInfo()
  ]);
  const profiles = [defineModelProviderProfile({
    profileId: `deterministic-rdkit-${profileSuffix(chemistry.toolkitVersion)}`,
    version: 1,
    providerKind: "deterministic-chemistry",
    protocol: "local-library",
    modelRef: `${chemistry.toolkit}-${chemistry.toolkitVersion}`,
    deploymentStatus: "available",
    evaluationStatus: "passed",
    capabilities: ["canonicalize-smiles", "reaction-encoding", "morgan-similarity", "smarts-match"],
    researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"],
    dataClasses: ["validated-structure", "chemistry-record"],
    sideEffectLevels: ["read-only", "draft-only"],
    dataBoundary: "local-process",
    priority: 200
  })];
  if (configured.baseUrl && configured.model) {
    const configuredProfileId = `configured-general-llm-${profileSuffix(`${configured.baseUrl}|${configured.model}`)}`;
    const evaluated = configured.status === "configured" && configured.executionEnabled && (
      await modelProviderHasPassingRetrievalEvaluation({ baseUrl: configured.baseUrl, model: configured.model })
      || await hasPassingModelProviderAdapterEvaluation(configuredProfileId, 2)
    );
    const evaluationStatus = evaluated ? "limited" : "unverified";
    profiles.push(defineModelProviderProfile({
      profileId: configuredProfileId,
      version: evaluated ? 3 : configured.executionEnabled ? 2 : 1,
      providerKind: "general-llm",
      protocol: "openai-compatible-responses",
      modelRef: configured.model,
      deploymentStatus: configured.status === "configured" && configured.executionEnabled
        ? "available"
        : "unavailable",
      evaluationStatus,
      capabilities: ["structured-generation", "literature-synthesis"],
      researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"],
      dataClasses: ["model-context"],
      sideEffectLevels: ["draft-only"],
      dataBoundary: "remote-approved-context",
      credentialRefType: configured.keySource,
      endpointHash: digest(configured.baseUrl),
      fallbackGroup: "general-structured-generation",
      priority: 100
    }));
  }
  if (anthropic.baseUrl && anthropic.model) {
    const anthropicProfileId = `anthropic-general-llm-${profileSuffix(`${anthropic.baseUrl}|${anthropic.model}`)}`;
    const evaluated = anthropic.status === "configured" && anthropic.executionEnabled && (
      await modelProviderHasPassingRetrievalEvaluation({
        baseUrl: anthropic.baseUrl,
        model: anthropic.model
      }) || await hasPassingModelProviderAdapterEvaluation(anthropicProfileId, 2)
    );
    const evaluationStatus = evaluated ? "limited" : "unverified";
    profiles.push(defineModelProviderProfile({
      profileId: anthropicProfileId,
      version: evaluated ? 3 : anthropic.executionEnabled ? 2 : 1,
      providerKind: "general-llm",
      protocol: "anthropic-messages",
      modelRef: anthropic.model,
      deploymentStatus: anthropic.status === "configured" && anthropic.executionEnabled
        ? "available"
        : "unavailable",
      evaluationStatus,
      capabilities: ["structured-generation", "literature-synthesis"],
      researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"],
      dataClasses: ["model-context"],
      sideEffectLevels: ["draft-only"],
      dataBoundary: "remote-approved-context",
      credentialRefType: anthropic.keySource,
      endpointHash: digest(anthropic.baseUrl),
      fallbackGroup: "general-structured-generation",
      priority: 90
    }));
  }
  if (chemistryModel.baseUrl && chemistryModel.model) {
    const chemistryProfileId = `molecular-transformer-${profileSuffix(`${chemistryModel.baseUrl}|${chemistryModel.model}`)}`;
    const evaluated = chemistryModel.executionEnabled
      && await hasPassingChemistryModelEvaluation(chemistryProfileId, 2);
    profiles.push(defineModelProviderProfile({
      profileId: chemistryProfileId,
      version: evaluated ? 3 : chemistryModel.executionEnabled ? 2 : 1,
      providerKind: "chemistry-model",
      protocol: "molecular-transformer-http-v1",
      modelRef: chemistryModel.model,
      deploymentStatus: chemistryModel.status === "configured" && chemistryModel.executionEnabled
        ? "available"
        : "unavailable",
      evaluationStatus: evaluated ? "passed" : "unverified",
      capabilities: ["forward-reaction-prediction"],
      researchModes: ["reaction-optimization", "reaction-discovery"],
      dataClasses: ["validated-structure", "chemistry-record"],
      sideEffectLevels: ["draft-only"],
      dataBoundary: "local-process",
      endpointHash: digest(chemistryModel.baseUrl),
      fallbackGroup: "forward-reaction-prediction",
      priority: 150
    }));
  }
  return profiles;
}

async function ensureCurrentProfiles() {
  const profiles = await currentProfiles();
  await Promise.all(profiles.map(registerModelProviderProfile));
  return profiles;
}

export async function getModelProviderRegistryStatus() {
  const current = await ensureCurrentProfiles();
  const all = await listModelProviderProfiles();
  const currentKeys = new Set(current.map((profile) => `${profile.profileId}@${profile.version}`));
  return {
    routerVersion: "model-provider-router-v1",
    fallbackDefault: "deny",
    profiles: all.map((profile) => ({
      ...profile,
      currentDeployment: currentKeys.has(`${profile.profileId}@${profile.version}`)
    }))
  };
}

export async function routeAgentModelProvider({ runId = null, stepId = null, contextManifestId = null, ...request }) {
  const profiles = await ensureCurrentProfiles();
  const decision = routeModelProvider(request, profiles);
  const record = await recordModelProviderRoutingDecision({
    request,
    decision,
    runId,
    stepId,
    contextManifestId
  });
  return { ...decision, id: record.id, sequence: record.sequence };
}

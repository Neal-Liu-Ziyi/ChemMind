import crypto from "node:crypto";
import { defineModelProviderProfile, routeModelProvider } from "@auto-r/agent";
import { getChemistryToolkitInfo } from "@auto-r/chemistry";
import { getModelProviderStatus } from "./model-provider-config.mjs";
import {
  listModelProviderProfiles,
  modelProviderHasPassingRetrievalEvaluation,
  recordModelProviderRoutingDecision,
  registerModelProviderProfile
} from "../repositories/model-provider-registry-repository.mjs";

function digest(value) {
  return `sha256:${crypto.createHash("sha256").update(String(value)).digest("hex")}`;
}

function profileSuffix(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex").slice(0, 16);
}

async function currentProfiles() {
  const [configured, chemistry] = await Promise.all([
    getModelProviderStatus(),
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
    const evaluated = configured.status === "configured"
      && await modelProviderHasPassingRetrievalEvaluation({ baseUrl: configured.baseUrl, model: configured.model });
    const evaluationStatus = evaluated ? "limited" : "unverified";
    profiles.push(defineModelProviderProfile({
      profileId: `configured-general-llm-${profileSuffix(`${configured.baseUrl}|${configured.model}|${evaluationStatus}`)}`,
      version: 1,
      providerKind: "general-llm",
      protocol: "openai-compatible-responses",
      modelRef: configured.model,
      deploymentStatus: configured.status === "configured" ? "available" : "unavailable",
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

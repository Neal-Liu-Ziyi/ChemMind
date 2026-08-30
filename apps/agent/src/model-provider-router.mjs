import crypto from "node:crypto";

const PROVIDER_KINDS = new Set(["general-llm", "chemistry-model", "deterministic-chemistry"]);
const DEPLOYMENT_STATUSES = new Set(["available", "unavailable", "disabled"]);
const EVALUATION_STATUSES = new Set(["passed", "limited", "unverified", "failed"]);

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function requiredText(value, field) {
  const normalized = String(value || "").trim();
  if (!normalized) throw new Error(`${field} is required`);
  return normalized;
}

function uniqueTextList(value, field) {
  if (!Array.isArray(value)) throw new Error(`${field} must be an array`);
  const normalized = value.map((item) => requiredText(item, field));
  if (new Set(normalized).size !== normalized.length) throw new Error(`${field} cannot contain duplicates`);
  return normalized.sort();
}

export function defineModelProviderProfile(input = {}) {
  const profile = {
    profileId: requiredText(input.profileId, "profileId"),
    version: Number(input.version || 1),
    status: input.status === "deprecated" ? "deprecated" : "active",
    providerKind: requiredText(input.providerKind, "providerKind"),
    protocol: requiredText(input.protocol, "protocol"),
    modelRef: requiredText(input.modelRef, "modelRef"),
    deploymentStatus: requiredText(input.deploymentStatus, "deploymentStatus"),
    evaluationStatus: requiredText(input.evaluationStatus, "evaluationStatus"),
    capabilities: uniqueTextList(input.capabilities, "capabilities"),
    researchModes: uniqueTextList(input.researchModes, "researchModes"),
    dataClasses: uniqueTextList(input.dataClasses, "dataClasses"),
    sideEffectLevels: uniqueTextList(input.sideEffectLevels, "sideEffectLevels"),
    dataBoundary: requiredText(input.dataBoundary, "dataBoundary"),
    credentialRefType: input.credentialRefType ? requiredText(input.credentialRefType, "credentialRefType") : null,
    endpointHash: input.endpointHash ? requiredText(input.endpointHash, "endpointHash") : null,
    fallbackGroup: input.fallbackGroup ? requiredText(input.fallbackGroup, "fallbackGroup") : null,
    priority: Number(input.priority || 0)
  };
  if (!Number.isInteger(profile.version) || profile.version < 1) throw new Error("version must be a positive integer");
  if (!Number.isInteger(profile.priority) || profile.priority < 0 || profile.priority > 1000) throw new Error("priority must be an integer between 0 and 1000");
  if (!PROVIDER_KINDS.has(profile.providerKind)) throw new Error("providerKind is not supported");
  if (!DEPLOYMENT_STATUSES.has(profile.deploymentStatus)) throw new Error("deploymentStatus is not supported");
  if (!EVALUATION_STATUSES.has(profile.evaluationStatus)) throw new Error("evaluationStatus is not supported");
  if (!profile.capabilities.length || !profile.researchModes.length || !profile.dataClasses.length || !profile.sideEffectLevels.length) {
    throw new Error("Provider capability, mode, data-class and side-effect declarations cannot be empty");
  }
  return Object.freeze({ ...profile, profileHash: hash(profile) });
}

function evaluateProfile(profile, request) {
  const reasonCodes = [];
  if (profile.status !== "active") reasonCodes.push("PROFILE_INACTIVE");
  if (profile.deploymentStatus !== "available") reasonCodes.push("DEPLOYMENT_UNAVAILABLE");
  if (!request.allowedEvaluationStatuses.includes(profile.evaluationStatus)) reasonCodes.push("EVALUATION_NOT_ALLOWED");
  if (request.allowedProviderKinds.length && !request.allowedProviderKinds.includes(profile.providerKind)) reasonCodes.push("PROVIDER_KIND_NOT_ALLOWED");
  if (!profile.researchModes.includes(request.researchMode)) reasonCodes.push("RESEARCH_MODE_UNSUPPORTED");
  for (const capability of request.requiredCapabilities) {
    if (!profile.capabilities.includes(capability)) reasonCodes.push(`CAPABILITY_MISSING:${capability}`);
  }
  for (const dataClass of request.dataClasses) {
    if (!profile.dataClasses.includes(dataClass)) reasonCodes.push(`DATA_CLASS_UNSUPPORTED:${dataClass}`);
  }
  if (!profile.sideEffectLevels.includes(request.sideEffectLevel)) reasonCodes.push("SIDE_EFFECT_UNSUPPORTED");
  if (!request.allowRemoteProvider && profile.dataBoundary.startsWith("remote")) reasonCodes.push("REMOTE_PROVIDER_NOT_ALLOWED");
  if (!request.executionEnabled) reasonCodes.push("HARNESS_EXECUTION_DISABLED");
  return {
    profileId: profile.profileId,
    profileVersion: profile.version,
    eligible: reasonCodes.length === 0,
    reasonCodes
  };
}

export function routeModelProvider(input = {}, profiles = []) {
  const request = {
    operation: requiredText(input.operation, "operation"),
    researchMode: requiredText(input.researchMode, "researchMode"),
    requiredCapabilities: uniqueTextList(input.requiredCapabilities, "requiredCapabilities"),
    dataClasses: uniqueTextList(input.dataClasses, "dataClasses"),
    sideEffectLevel: requiredText(input.sideEffectLevel, "sideEffectLevel"),
    allowedProviderKinds: uniqueTextList(input.allowedProviderKinds || [], "allowedProviderKinds"),
    allowedEvaluationStatuses: uniqueTextList(input.allowedEvaluationStatuses || ["passed"], "allowedEvaluationStatuses"),
    preferredProfileId: input.preferredProfileId ? requiredText(input.preferredProfileId, "preferredProfileId") : null,
    allowRemoteProvider: input.allowRemoteProvider === true,
    allowFallback: input.allowFallback === true,
    executionEnabled: input.executionEnabled === true
  };
  if (!request.requiredCapabilities.length || !request.dataClasses.length) {
    throw new Error("Routing requires at least one capability and data class");
  }
  const normalizedProfiles = profiles.map((profile) => defineModelProviderProfile(profile));
  const candidateEvaluations = normalizedProfiles.map((profile) => ({
    profile,
    evaluation: evaluateProfile(profile, request)
  }));
  const eligible = candidateEvaluations
    .filter((item) => item.evaluation.eligible)
    .sort((left, right) => {
      const leftPreferred = left.profile.profileId === request.preferredProfileId ? 1 : 0;
      const rightPreferred = right.profile.profileId === request.preferredProfileId ? 1 : 0;
      return rightPreferred - leftPreferred
        || right.profile.priority - left.profile.priority
        || left.profile.profileId.localeCompare(right.profile.profileId)
        || right.profile.version - left.profile.version;
    });
  const selected = eligible[0]?.profile || null;
  const fallbackProfiles = selected && request.allowFallback
    ? eligible.slice(1)
      .map((item) => item.profile)
      .filter((profile) => profile.fallbackGroup
        && profile.fallbackGroup === selected.fallbackGroup
        && profile.dataBoundary === selected.dataBoundary)
      .slice(0, 2)
    : [];
  const publicEvaluations = candidateEvaluations.map(({ profile, evaluation }) => ({
    ...evaluation,
    providerKind: profile.providerKind,
    protocol: profile.protocol,
    modelRef: profile.modelRef,
    profileHash: profile.profileHash
  }));
  const decision = {
    routerVersion: "model-provider-router-v1",
    status: selected ? "selected" : "blocked",
    operation: request.operation,
    researchMode: request.researchMode,
    selectedProfileId: selected?.profileId || null,
    selectedProfileVersion: selected?.version || null,
    fallbackProfileIds: fallbackProfiles.map((profile) => profile.profileId),
    fallbackAllowed: request.allowFallback,
    reasonCodes: selected ? ["CAPABILITY_POLICY_MATCH"] : ["NO_ELIGIBLE_PROVIDER"],
    candidateEvaluations: publicEvaluations,
    requestHash: hash(request)
  };
  return Object.freeze({
    ...decision,
    decisionHash: hash(decision),
    selectedProfile: selected,
    fallbackProfiles
  });
}

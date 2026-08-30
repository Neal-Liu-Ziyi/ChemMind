import assert from "node:assert/strict";
import test from "node:test";
import { defineModelProviderProfile, routeModelProvider } from "../src/index.mjs";

const general = defineModelProviderProfile({
  profileId: "configured-general-llm-a1",
  version: 1,
  providerKind: "general-llm",
  protocol: "openai-compatible-responses",
  modelRef: "gpt-test",
  deploymentStatus: "available",
  evaluationStatus: "limited",
  capabilities: ["structured-generation", "literature-synthesis"],
  researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"],
  dataClasses: ["model-context"],
  sideEffectLevels: ["draft-only"],
  dataBoundary: "remote-approved-context",
  credentialRefType: "macos-keychain",
  endpointHash: "sha256:endpoint",
  fallbackGroup: "general-structured-generation",
  priority: 100
});

const chemistry = defineModelProviderProfile({
  profileId: "deterministic-rdkit-v1",
  version: 1,
  providerKind: "deterministic-chemistry",
  protocol: "local-library",
  modelRef: "rdkit-test",
  deploymentStatus: "available",
  evaluationStatus: "passed",
  capabilities: ["canonicalize-smiles", "morgan-similarity", "smarts-match"],
  researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"],
  dataClasses: ["validated-structure"],
  sideEffectLevels: ["read-only", "draft-only"],
  dataBoundary: "local-process",
  priority: 200
});

const fallbackGeneral = defineModelProviderProfile({
  ...general,
  profileId: "configured-general-llm-fallback",
  modelRef: "gpt-test-fallback",
  priority: 90,
  profileHash: undefined
});

const crossBoundaryGeneral = defineModelProviderProfile({
  ...general,
  profileId: "configured-general-llm-cross-boundary",
  modelRef: "gpt-test-cross-boundary",
  dataBoundary: "remote-other-boundary",
  priority: 95,
  profileHash: undefined
});

test("Provider Router selects only a capability-, mode-, data- and evaluation-compatible Provider", () => {
  const decision = routeModelProvider({
    operation: "literature-synthesis",
    researchMode: "mechanism",
    requiredCapabilities: ["structured-generation", "literature-synthesis"],
    dataClasses: ["model-context"],
    sideEffectLevel: "draft-only",
    allowedProviderKinds: ["general-llm"],
    allowedEvaluationStatuses: ["limited", "passed"],
    allowRemoteProvider: true,
    allowFallback: false,
    executionEnabled: true
  }, [chemistry, general]);
  assert.equal(decision.status, "selected");
  assert.equal(decision.selectedProfileId, general.profileId);
  assert.deepEqual(decision.fallbackProfileIds, []);
  assert.match(decision.requestHash, /^sha256:/);
  assert.match(decision.decisionHash, /^sha256:/);
  assert.equal(decision.candidateEvaluations.find((item) => item.profileId === chemistry.profileId).eligible, false);
});

test("Provider Router keeps deterministic chemistry local and blocks silent model substitution", () => {
  const local = routeModelProvider({
    operation: "structure-similarity",
    researchMode: "reaction-discovery",
    requiredCapabilities: ["morgan-similarity"],
    dataClasses: ["validated-structure"],
    sideEffectLevel: "read-only",
    allowedProviderKinds: ["deterministic-chemistry", "chemistry-model"],
    allowedEvaluationStatuses: ["passed"],
    allowRemoteProvider: false,
    executionEnabled: true
  }, [general, chemistry]);
  assert.equal(local.selectedProfileId, chemistry.profileId);
  assert.deepEqual(local.fallbackProfileIds, []);

  const blocked = routeModelProvider({
    operation: "literature-synthesis",
    researchMode: "mechanism",
    requiredCapabilities: ["literature-synthesis"],
    dataClasses: ["model-context"],
    sideEffectLevel: "draft-only",
    allowedProviderKinds: ["general-llm"],
    allowedEvaluationStatuses: ["limited"],
    allowRemoteProvider: false,
    executionEnabled: true
  }, [general, chemistry]);
  assert.equal(blocked.status, "blocked");
  assert.equal(blocked.selectedProfileId, null);
  assert.deepEqual(blocked.fallbackProfileIds, []);
});

test("Provider Router blocks all execution before Provider access when the Harness flag is off", () => {
  const decision = routeModelProvider({
    operation: "literature-synthesis",
    researchMode: "reaction-optimization",
    requiredCapabilities: ["literature-synthesis"],
    dataClasses: ["model-context"],
    sideEffectLevel: "draft-only",
    allowedProviderKinds: ["general-llm"],
    allowedEvaluationStatuses: ["limited"],
    allowRemoteProvider: true,
    executionEnabled: false
  }, [general]);
  assert.equal(decision.status, "blocked");
  assert.ok(decision.candidateEvaluations[0].reasonCodes.includes("HARNESS_EXECUTION_DISABLED"));
});

test("Provider Router exposes only explicitly allowed same-group compatible fallbacks", () => {
  const decision = routeModelProvider({
    operation: "literature-synthesis",
    researchMode: "reaction-optimization",
    requiredCapabilities: ["structured-generation"],
    dataClasses: ["model-context"],
    sideEffectLevel: "draft-only",
    allowedProviderKinds: ["general-llm"],
    allowedEvaluationStatuses: ["limited"],
    allowRemoteProvider: true,
    allowFallback: true,
    executionEnabled: true
  }, [crossBoundaryGeneral, fallbackGeneral, general]);
  assert.equal(decision.selectedProfileId, general.profileId);
  assert.deepEqual(decision.fallbackProfileIds, [fallbackGeneral.profileId]);
  assert.deepEqual(decision.fallbackProfiles.map((profile) => profile.profileId), [fallbackGeneral.profileId]);
});

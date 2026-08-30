import crypto from "node:crypto";
import {
  CHEMISTRY_MODEL_ADAPTER_VERSION,
  defineChemistryModelEvaluationCase,
  evaluateChemistryModelPrediction,
  evaluateChemistryModelSet,
  LocalMolecularTransformerAdapter
} from "@auto-r/agent";
import { encodeMolecule } from "@auto-r/chemistry";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createChemistryModelEvaluationCase,
  createChemistryModelEvaluationRun,
  createChemistryModelEvaluationSet,
  createChemistryModelPrediction,
  getChemistryModelEvaluationCase,
  getChemistryModelEvaluationRun,
  listChemistryModelEvaluationAudit,
  listRunChemistryModelPredictions
} from "../repositories/chemistry-model-repository.mjs";
import { getModelProviderRegistryStatus } from "./model-provider-registry-service.mjs";
import {
  chemistryModelAdapterFeatureEnabled,
  getChemistryModelProviderStatus
} from "./model-provider-config.mjs";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function requiredText(value, field, maxLength = 1000) {
  const normalized = String(value || "").trim();
  if (!normalized || normalized.length > maxLength) throw new Error(`${field} is invalid`);
  return normalized;
}

async function canonicalizeStructures(values, field) {
  if (!Array.isArray(values) || !values.length || values.length > 100) throw new Error(`${field} is invalid`);
  const encoded = await Promise.all(values.map((value) => encodeMolecule(value)));
  if (encoded.some((item) => item.status !== "validated")) throw new Error(`${field} contains invalid SMILES`);
  const canonical = [...new Set(encoded.map((item) => item.canonicalSmiles))].sort();
  if (!canonical.length) throw new Error(`${field} is invalid`);
  return canonical;
}

async function canonicalizeOptionalStructures(values, field) {
  return Array.isArray(values) && values.length ? canonicalizeStructures(values, field) : [];
}

async function resolveChemistryProfile(profileId, profileVersion, { allowUnverified = false } = {}, dependencies = {}) {
  const registry = await (dependencies.getRegistry || getModelProviderRegistryStatus)();
  const profile = registry.profiles.find((item) => item.profileId === profileId
    && item.version === Number(profileVersion));
  if (!profile || profile.providerKind !== "chemistry-model"
    || profile.protocol !== "molecular-transformer-http-v1"
    || !profile.capabilities.includes("forward-reaction-prediction")) {
    throw new Error("Chemistry Model Profile is not compatible");
  }
  if (!profile.currentDeployment || profile.deploymentStatus !== "available") {
    throw new Error("Chemistry Model Profile is not the current available deployment");
  }
  if (!allowUnverified && (profile.evaluationStatus !== "passed" || !profile.currentDeployment)) {
    throw new Error("Chemistry Model Profile requires a passing held-out evaluation and current deployment");
  }
  if (allowUnverified && !["unverified", "passed"].includes(profile.evaluationStatus)) {
    throw new Error("Chemistry Model Profile is not eligible for evaluation");
  }
  return profile;
}

function configuredAdapter() {
  return new LocalMolecularTransformerAdapter({
    baseUrl: process.env.CHEMISTRY_MODEL_BASE_URL,
    model: process.env.CHEMISTRY_MODEL_MODEL,
    enabled: chemistryModelAdapterFeatureEnabled()
  });
}

async function executePrediction(runId, payload, { allowUnverified = false } = {}, dependencies = {}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Chemistry Model prediction");
  const reason = requiredText(payload.reason, "reason");
  const idempotencyKey = requiredText(payload.idempotencyKey, "idempotencyKey", 240);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)
    || detail.run.verifiedState?.planApproved !== true) {
    throw new Error("Chemistry Model prediction requires an approved non-terminal Run");
  }
  const profile = await resolveChemistryProfile(
    payload.profileId,
    payload.profileVersion,
    { allowUnverified },
    dependencies
  );
  if (!profile.researchModes.includes(detail.run.researchMode)) {
    throw new Error("Chemistry Model Profile does not support this research mode");
  }
  const reactants = await canonicalizeStructures(payload.reactants, "reactants");
  const reagents = await canonicalizeOptionalStructures(payload.reagents, "reagents");
  const inputHash = hash({ reactants, reagents });
  const adapter = dependencies.adapter || configuredAdapter();
  const adapterResult = await adapter.predictProducts({
    reactants,
    reagents,
    topK: payload.topK || 5,
    signal: dependencies.signal || null
  });
  const predictions = await Promise.all(adapterResult.predictions.map(async (prediction) => {
    const encoded = await encodeMolecule(prediction.productSmiles);
    return {
      rank: prediction.rank,
      productSmiles: prediction.productSmiles,
      score: prediction.score,
      structureStatus: encoded.status,
      canonicalProductSmiles: encoded.status === "validated" ? encoded.canonicalSmiles : null,
      errorCode: encoded.errorCode || null
    };
  }));
  const status = predictions.every((prediction) => prediction.structureStatus === "validated")
    ? "verified-draft"
    : "invalid-draft";
  const outputHash = hash({
    adapterOutputHash: adapterResult.outputHash,
    profileHash: profile.profileHash,
    inputHash,
    predictions,
    status,
    authority: "draft-only",
    formalRecordWrite: false
  });
  return (dependencies.createPrediction || createChemistryModelPrediction)({
    runId,
    projectId: detail.run.projectId,
    profileId: profile.profileId,
    profileVersion: profile.version,
    profileHash: profile.profileHash,
    adapterVersion: adapterResult.adapterVersion || CHEMISTRY_MODEL_ADAPTER_VERSION,
    modelRef: adapterResult.model || profile.modelRef,
    reactants,
    reagents,
    inputHash,
    predictions,
    outputHash,
    status,
    reason,
    idempotencyKey
  });
}

export async function getChemistryModelRuntimeStatus(dependencies = {}) {
  const [configuration, registry, audit] = await Promise.all([
    (dependencies.getStatus || getChemistryModelProviderStatus)(),
    (dependencies.getRegistry || getModelProviderRegistryStatus)(),
    (dependencies.getAudit || listChemistryModelEvaluationAudit)()
  ]);
  const profiles = registry.profiles.filter((profile) => profile.providerKind === "chemistry-model");
  return {
    adapterVersion: CHEMISTRY_MODEL_ADAPTER_VERSION,
    configuration,
    profiles,
    predictionsEnabled: profiles.some((profile) => profile.currentDeployment
      && profile.evaluationStatus === "passed"),
    evaluation: {
      caseCount: audit.cases.length,
      runCount: audit.runs.length,
      setCount: audit.sets.length,
      passingSetCount: audit.sets.filter((set) => set.status === "passed").length
    },
    authority: "draft-only",
    formalRecordWrite: false
  };
}

export async function createRunChemistryModelPrediction(runId, payload, dependencies = {}) {
  return executePrediction(runId, payload, { allowUnverified: false }, dependencies);
}

export async function createRunChemistryModelEvaluationCase(runId, payload, dependencies = {}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Chemistry Model Evaluation Case");
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (detail.run.verifiedState?.planApproved !== true) throw new Error("Chemistry Model Evaluation requires an approved Run");
  const profile = await resolveChemistryProfile(
    payload.profileId,
    payload.profileVersion,
    { allowUnverified: true },
    dependencies
  );
  const reactants = await canonicalizeStructures(payload.reactants, "reactants");
  const reagents = await canonicalizeOptionalStructures(payload.reagents, "reagents");
  const expectedProductSmiles = await canonicalizeStructures(
    payload.expectedProductSmiles,
    "expectedProductSmiles"
  );
  const definition = defineChemistryModelEvaluationCase({
    runId,
    projectId: detail.run.projectId,
    profileId: profile.profileId,
    profileVersion: profile.version,
    profileHash: profile.profileHash,
    split: payload.split,
    reactants,
    reagents,
    expectedProductSmiles
  });
  return (dependencies.createCase || createChemistryModelEvaluationCase)({
    ...definition,
    reason: requiredText(payload.reason, "reason"),
    idempotencyKey: requiredText(payload.idempotencyKey, "idempotencyKey", 240)
  });
}

export async function executeRunChemistryModelEvaluationCase(runId, caseId, payload, dependencies = {}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Chemistry Model Evaluation Run");
  const caseDefinition = await (dependencies.getCase || getChemistryModelEvaluationCase)(caseId);
  if (caseDefinition.runId !== runId) throw new Error("Chemistry Model Evaluation Case is outside this Run");
  const predictionResult = await executePrediction(runId, {
    profileId: caseDefinition.profileId,
    profileVersion: caseDefinition.profileVersion,
    reactants: caseDefinition.reactants,
    reagents: caseDefinition.reagents,
    topK: payload.topK || 5,
    reason: requiredText(payload.reason, "reason"),
    idempotencyKey: `${requiredText(payload.idempotencyKey, "idempotencyKey", 220)}:prediction`,
    researcherConfirmed: true
  }, { allowUnverified: true }, dependencies);
  const prediction = predictionResult.prediction || predictionResult;
  const evaluation = evaluateChemistryModelPrediction({ caseDefinition, prediction });
  return (dependencies.createRun || createChemistryModelEvaluationRun)({
    ...evaluation,
    idempotencyKey: requiredText(payload.idempotencyKey, "idempotencyKey", 240)
  });
}

export async function createChemistryModelHeldOutSet(payload, dependencies = {}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Chemistry Model Evaluation Set");
  if (!Array.isArray(payload.evaluationRunIds) || payload.evaluationRunIds.length < 2
    || new Set(payload.evaluationRunIds).size !== payload.evaluationRunIds.length) {
    throw new Error("Chemistry Model Evaluation Set requires distinct Runs");
  }
  const runs = await Promise.all(payload.evaluationRunIds.map((id) => (
    dependencies.getEvaluationRun || getChemistryModelEvaluationRun
  )(id)));
  const cases = await Promise.all(runs.map((run) => (
    dependencies.getCase || getChemistryModelEvaluationCase
  )(run.caseId)));
  if (new Set(cases.map((item) => item.inputHash)).size !== cases.length) {
    throw new Error("Chemistry Model held-out Cases must use distinct inputs");
  }
  const evaluated = evaluateChemistryModelSet({
    runs,
    minHeldOutCases: payload.minHeldOutCases || 2,
    minTop1Accuracy: payload.minTop1Accuracy ?? 0,
    minTopKAccuracy: payload.minTopKAccuracy ?? 1
  });
  const result = await (dependencies.createSet || createChemistryModelEvaluationSet)({
    ...evaluated,
    reason: requiredText(payload.reason, "reason"),
    idempotencyKey: requiredText(payload.idempotencyKey, "idempotencyKey", 240)
  });
  const registry = evaluated.status === "passed"
    ? await (dependencies.getRegistry || getModelProviderRegistryStatus)()
    : null;
  const upgradedProfile = registry?.profiles.find((profile) => profile.profileId === evaluated.profileId
    && profile.version > evaluated.profileVersion && profile.evaluationStatus === "passed") || null;
  return { ...result, upgradedProfile };
}

export async function getRunChemistryModelAudit(runId, dependencies = {}) {
  const [predictions, evaluation] = await Promise.all([
    (dependencies.listPredictions || listRunChemistryModelPredictions)(runId),
    (dependencies.getAudit || listChemistryModelEvaluationAudit)()
  ]);
  const caseIds = new Set(evaluation.cases.filter((item) => item.runId === runId).map((item) => item.id));
  return {
    predictions,
    cases: evaluation.cases.filter((item) => item.runId === runId),
    runs: evaluation.runs.filter((item) => caseIds.has(item.caseId)),
    sets: evaluation.sets.filter((set) => set.evaluationRunIds.some((id) => (
      evaluation.runs.some((run) => run.id === id && caseIds.has(run.caseId))
    )))
  };
}

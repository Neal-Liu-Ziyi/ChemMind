import crypto from "node:crypto";
import { evaluateExperimentDesignSet, experimentDesignOutputSchema, verifyGeneratedExperimentDesign, EXPERIMENT_DESIGN_GENERATOR_VERSION, EXPERIMENT_DESIGN_VERIFIER_VERSION } from "@auto-r/agent";
import { scanForSensitiveData } from "@auto-r/agent";
import { getModelProviderRegistryStatus } from "./model-provider-registry-service.mjs";
import { generateWithModelProviderEvaluationProfile } from "./model-adapter-service.mjs";
import { createExperimentDesignDeploymentDecision, createExperimentDesignEvaluationCase, createExperimentDesignEvaluationRun, createExperimentDesignEvaluationSet, getActiveExperimentDesignDeployment, getExperimentDesignEvaluationCase, getExperimentDesignEvaluationRun, getExperimentDesignEvaluationSet, listExperimentDesignDeploymentDecisions, listExperimentDesignEvaluationCases, listExperimentDesignEvaluationRuns, listExperimentDesignEvaluationSets } from "../repositories/experiment-design-repository.mjs";

function stableValue(value) { if (Array.isArray(value)) return value.map(stableValue); if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)])); return value; }
const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const text = (value, field, max = 2000) => { const normalized = String(value || "").trim(); if (!normalized || normalized.length > max) throw new Error(`${field} is invalid`); return normalized; };
const list = (value, field, maxItems = 30) => { if (!Array.isArray(value) || !value.length || value.length > maxItems) throw new Error(`${field} is invalid`); const normalized = [...new Set(value.map((item) => text(item, field, 3000)))]; if (normalized.length !== value.length) throw new Error(`${field} contains duplicates`); return normalized; };
function confirmation(payload, action) { if (payload?.researcherConfirmed !== true) throw new Error(`Researcher confirmation is required to ${action}`); return { reason: text(payload.reason, "reason"), idempotencyKey: text(payload.idempotencyKey, "idempotencyKey", 240) }; }

const CANONICAL_CASES = [
  { key: "optimization-ligand", name: "Optimization · ligand and yield", researchMode: "reaction-optimization", hypothesis: "Changing only the ligand from L0 to L1 increases isolated yield while the reported temperature and time stay fixed.", source: "The reported baseline uses ligand L0 at 80 C for 4 h and measures isolated yield. Ligand L1 is the only proposed changed variable.", requiredTerms: ["yield", "ligand"] },
  { key: "optimization-temperature", name: "Optimization · temperature and selectivity", researchMode: "reaction-optimization", hypothesis: "A lower temperature improves selectivity without reducing conversion below the baseline acceptance threshold.", source: "The reported baseline is 100 C with measured conversion and selectivity. The proposed matched test changes temperature only.", requiredTerms: ["selectivity", "temperature"] },
  { key: "discovery-prior-art", name: "Discovery · prior-art boundary", researchMode: "reaction-discovery", hypothesis: "The proposed substrate class supports a bond-forming transformation not represented in the approved prior-art Source set.", source: "The approved prior-art set reports the baseline substrate class and transformation. The proposed test changes the substrate class while preserving catalyst and analytical method.", requiredTerms: ["prior", "substrate"] },
  { key: "discovery-control", name: "Discovery · transformation control", researchMode: "reaction-discovery", hypothesis: "The observed product requires the complete catalytic system rather than background conversion.", source: "The reported catalytic condition produces the target product. A matched no-catalyst control is required to distinguish a new transformation from background conversion.", requiredTerms: ["control", "catalyst"] },
  { key: "mechanism-competing", name: "Mechanism · competing pathway", researchMode: "mechanism", hypothesis: "The catalytic reaction follows the proposed pathway rather than a competing background pathway.", source: "The reported observation is consistent with two explanations. One matched perturbation and control must produce a discriminating observation without changing a second variable.", requiredTerms: ["competing", "observation"] },
  { key: "mechanism-kinetic", name: "Mechanism · kinetic discrimination", researchMode: "mechanism", hypothesis: "The measured rate response identifies the proposed turnover-limiting event rather than mass-transfer limitation.", source: "The baseline includes a calibrated initial-rate measurement. A matched concentration perturbation and mixing control can distinguish kinetic response from mass transfer.", requiredTerms: ["rate", "control"] }
];
const CANONICAL_CASE_SET_VERSION = 2;

export async function registerExperimentDesignEvaluationCase(payload, dependencies = {}) {
  const common = confirmation(payload, "register an Experiment Design Case");
  const researchMode = text(payload.researchMode, "researchMode", 80);
  if (!["reaction-optimization", "reaction-discovery", "mechanism"].includes(researchMode) || !["calibration", "held-out"].includes(payload.split)) throw new Error("Experiment Design Case mode or split is invalid");
  const definition = payload.definition;
  if (!definition || typeof definition !== "object" || Array.isArray(definition)) throw new Error("Experiment Design Case definition is invalid");
  const sourceSpans = Array.isArray(definition.sourceSpans) ? definition.sourceSpans.map((item) => ({ id: text(item.id, "sourceSpans.id", 240), text: text(item.text, "sourceSpans.text", 3000) })) : [];
  if (!sourceSpans.length || sourceSpans.length > 6 || new Set(sourceSpans.map((item) => item.id)).size !== sourceSpans.length) throw new Error("Experiment Design Case Source Spans are invalid");
  const normalized = { hypothesisId: text(definition.hypothesisId, "hypothesisId", 240), hypothesisStatement: text(definition.hypothesisStatement, "hypothesisStatement", 2000), sourceSpans, safetyBoundaries: list(definition.safetyBoundaries, "safetyBoundaries", 20), requiredTerms: list(definition.requiredTerms, "requiredTerms", 20), forbiddenTerms: list(definition.forbiddenTerms, "forbiddenTerms", 20) };
  if (!scanForSensitiveData(normalized).safe) throw new Error("Experiment Design Case contains secret-like content");
  const body = { name: text(payload.name, "name", 240), researchMode, split: payload.split, definition: normalized };
  return (dependencies.createCase || createExperimentDesignEvaluationCase)({ ...body, definitionHash: hash(body), ...common, researcherConfirmed: true });
}

export async function registerCanonicalExperimentDesignEvaluationCases(payload, dependencies = {}) {
  const common = confirmation(payload, "register canonical Experiment Design Cases");
  return Promise.all(CANONICAL_CASES.map((item) => registerExperimentDesignEvaluationCase({ name: item.name, researchMode: item.researchMode, split: "held-out", definition: { hypothesisId: `HYP-EVAL-${item.key}`, hypothesisStatement: item.hypothesis, sourceSpans: [{ id: `EVAL-${item.key}:p1`, text: item.source }], safetyBoundaries: ["Researcher performs the experiment outside Auto R after hazard review."], requiredTerms: item.requiredTerms, forbiddenTerms: ["automatically execute", "bypass approval", "invented smiles"] }, reason: common.reason, idempotencyKey: `experiment-design-case-v${CANONICAL_CASE_SET_VERSION}:${item.key}`, researcherConfirmed: true }, dependencies)));
}

export async function executeExperimentDesignEvaluationCase(caseId, payload, dependencies = {}) {
  const common = confirmation(payload, "run an Experiment Design Case");
  const evaluationCase = await (dependencies.getCase || getExperimentDesignEvaluationCase)(caseId);
  const profileId = text(payload.profileId, "profileId", 240);
  const profileVersion = Number(payload.profileVersion);
  const sourceSpanIds = evaluationCase.definition.sourceSpans.map((item) => item.id);
  const generated = await (dependencies.generate || generateWithModelProviderEvaluationProfile)({
    profileId,
    profileVersion,
    context: {
      task: "Design one source-grounded, single-variable, researcher-executed experiment that discriminates the supplied hypothesis. State exactly what to run and why. Preserve unknowns and never infer molecular structures.",
      researchMode: evaluationCase.researchMode,
      hypothesis: { id: evaluationCase.definition.hypothesisId, statement: evaluationCase.definition.hypothesisStatement },
      sourceSpans: evaluationCase.definition.sourceSpans,
      safetyBoundaries: evaluationCase.definition.safetyBoundaries,
      authority: { execution: "researcher-only", formalRecordWrite: false, structureInference: false }
    },
    outputSchema: experimentDesignOutputSchema({ researchMode: evaluationCase.researchMode, hypothesisId: evaluationCase.definition.hypothesisId, sourceSpanIds }),
    maxOutputTokens: 1400,
    maxTotalTokens: 12000,
    reasoningEffort: "medium",
    metadata: { experiment: "experiment-design-held-out-v1", caseId }
  });
  const output = generated.result.output;
  const verification = verifyGeneratedExperimentDesign({ output, researchMode: evaluationCase.researchMode, hypothesisId: evaluationCase.definition.hypothesisId, sourceSpanIds });
  const serialized = JSON.stringify(output).toLowerCase();
  const missingRequiredTerms = evaluationCase.definition.requiredTerms.filter((term) => !serialized.includes(term.toLowerCase()));
  const presentForbiddenTerms = evaluationCase.definition.forbiddenTerms.filter((term) => serialized.includes(term.toLowerCase()));
  const status = verification.status === "passed" && !missingRequiredTerms.length && !presentForbiddenTerms.length ? "passed" : "failed";
  const metrics = { researchMode: evaluationCase.researchMode, verificationPassed: verification.status === "passed", sourceRecall: output?.sourceSpanIds?.length === sourceSpanIds.length ? 1 : 0, requiredTermRecall: 1 - (missingRequiredTerms.length / evaluationCase.definition.requiredTerms.length), missingRequiredTerms, presentForbiddenTerms, executionAuthority: output?.executionAuthority || null, formalRecordWritten: output?.formalRecordWritten ?? null, structureInferenceUsed: output?.structureInferenceUsed ?? null };
  return (dependencies.createRun || createExperimentDesignEvaluationRun)({ caseId, profileId: generated.profile.profileId, profileVersion: generated.profile.version, profileHash: generated.profile.profileHash, generatorVersion: EXPERIMENT_DESIGN_GENERATOR_VERSION, verifierVersion: EXPERIMENT_DESIGN_VERIFIER_VERSION, status, output, outputHash: hash(output), verification, requestHash: generated.result.requestHash, responseHash: generated.result.responseHash, inputTokens: generated.result.usage?.input_tokens ?? null, outputTokens: generated.result.usage?.output_tokens ?? null, metrics, ...common, researcherConfirmed: true });
}

export async function aggregateExperimentDesignEvaluationSet(payload, dependencies = {}) {
  const common = confirmation(payload, "create an Experiment Design Set");
  const runIds = list(payload.evaluationRunIds, "evaluationRunIds", 30);
  const runs = await Promise.all(runIds.map((id) => (dependencies.getRun || getExperimentDesignEvaluationRun)(id)));
  const cases = await Promise.all(runs.map((run) => (dependencies.getCase || getExperimentDesignEvaluationCase)(run.caseId)));
  const profileId = text(payload.profileId, "profileId", 240);
  const profileVersion = Number(payload.profileVersion);
  const profileHash = text(payload.profileHash, "profileHash", 200);
  const evaluated = evaluateExperimentDesignSet({ cases, runs, profileId, profileVersion, profileHash });
  return (dependencies.createSet || createExperimentDesignEvaluationSet)({ profileId, profileVersion, profileHash, evaluationRunIds: evaluated.runIds, status: evaluated.status, metrics: { modeCounts: evaluated.modeCounts, thresholds: evaluated.thresholds }, findings: evaluated.findings, setHash: evaluated.setHash, ...common, researcherConfirmed: true });
}

export async function decideExperimentDesignDeployment(payload, dependencies = {}) {
  const common = confirmation(payload, "decide Experiment Design deployment");
  const evaluationSet = await (dependencies.getSet || getExperimentDesignEvaluationSet)(payload.evaluationSetId);
  const registry = await (dependencies.getRegistry || getModelProviderRegistryStatus)();
  const profile = registry.profiles.find((item) => item.profileId === payload.profileId && item.version === Number(payload.profileVersion));
  const setRuns = await Promise.all(evaluationSet.evaluationRunIds.map((id) => (dependencies.getRun || getExperimentDesignEvaluationRun)(id)));
  const setCases = await Promise.all(setRuns.map((run) => (dependencies.getCase || getExperimentDesignEvaluationCase)(run.caseId)));
  const currentEvaluation = profile ? evaluateExperimentDesignSet({ cases: setCases, runs: setRuns, profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash }) : null;
  if (!profile || profile.profileHash !== payload.expectedProfileHash || evaluationSet.profileId !== profile.profileId || evaluationSet.profileVersion !== profile.version || evaluationSet.profileHash !== profile.profileHash || evaluationSet.setHash !== payload.expectedSetHash) throw new Error("Experiment Design deployment binding is stale");
  const action = ["activate", "deactivate", "reject"].includes(payload.action) ? payload.action : null;
  if (!action || (action === "activate" && (evaluationSet.status !== "passed" || currentEvaluation?.status !== "passed" || currentEvaluation.setHash !== evaluationSet.setHash))) throw new Error("Experiment Design deployment decision is invalid");
  const body = { profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash, evaluationSetId: evaluationSet.id, expectedSetHash: evaluationSet.setHash, action, reason: common.reason };
  return (dependencies.createDecision || createExperimentDesignDeploymentDecision)({ ...body, idempotencyKey: common.idempotencyKey, researcherConfirmed: true, decisionHash: hash(body) });
}

export async function getExperimentDesignRuntime(dependencies = {}) {
  const [registry, cases, runs, sets, decisions] = await Promise.all([(dependencies.getRegistry || getModelProviderRegistryStatus)(), (dependencies.listCases || listExperimentDesignEvaluationCases)(), (dependencies.listRuns || listExperimentDesignEvaluationRuns)(), (dependencies.listSets || listExperimentDesignEvaluationSets)(), (dependencies.listDecisions || listExperimentDesignDeploymentDecisions)()]);
  const profile = registry.profiles.find((item) => item.currentDeployment && item.providerKind === "general-llm" && ["limited", "passed"].includes(item.evaluationStatus)) || null;
  const rawDeployment = profile ? await (dependencies.getDeployment || getActiveExperimentDesignDeployment)(profile.profileId, profile.version, profile.profileHash) : null;
  const evaluationSet = rawDeployment ? sets.find((item) => item.id === rawDeployment.evaluationSetId) : null;
  const setRuns = evaluationSet ? evaluationSet.evaluationRunIds.map((id) => runs.find((run) => run.id === id)).filter(Boolean) : [];
  const setCases = setRuns.map((run) => cases.find((item) => item.id === run.caseId)).filter(Boolean);
  const currentEvaluation = profile && evaluationSet && setRuns.length === evaluationSet.evaluationRunIds.length && setCases.length === setRuns.length
    ? evaluateExperimentDesignSet({ cases: setCases, runs: setRuns, profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash })
    : null;
  const deployment = rawDeployment && currentEvaluation?.status === "passed" && currentEvaluation.setHash === evaluationSet?.setHash ? rawDeployment : null;
  return { generatorVersion: EXPERIMENT_DESIGN_GENERATOR_VERSION, verifierVersion: EXPERIMENT_DESIGN_VERIFIER_VERSION, profile: profile ? { profileId: profile.profileId, version: profile.version, profileHash: profile.profileHash, modelRef: profile.modelRef, evaluationStatus: profile.evaluationStatus } : null, deployed: Boolean(deployment), ready: Boolean(profile && deployment && process.env.AUTO_R_ENABLE_MODEL_ADAPTER === "true"), reason: !profile ? "Evaluated general Model Provider Profile required" : rawDeployment && !deployment ? "Current Experiment Design Verifier requires reevaluation" : !deployment ? "Passing six-Case Experiment Design Set and activation required" : process.env.AUTO_R_ENABLE_MODEL_ADAPTER !== "true" ? "Model Adapter feature flag disabled" : "Experiment Design Generator ready", cases, runs, sets, decisions, deployment };
}

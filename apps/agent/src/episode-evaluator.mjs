import crypto from "node:crypto";

export const EPISODE_EVALUATOR_VERSION = "episode-harness-evaluator-v1";
export const EPISODE_SET_EVALUATOR_VERSION = "episode-harness-set-evaluator-v1";
export const HARNESS_PROFILE_VERSION = "harness-ladder-profile-v1";
export const HARNESS_LEVELS = Object.freeze(["H0", "H1", "H2", "H3", "H4"]);

const HARNESS_LAYER_KEYS = Object.freeze([
  "modelAndTask",
  "toolRegistryAndProtocol",
  "memoryTaskStateAndContextEngineering",
  "attributionVerificationSandboxAndAudit",
  "multiAgentAdaptiveContextPlaybookAndFolding"
]);

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length : 0;
}

function averageNullable(values) {
  const known = values.filter((value) => value != null).map(Number);
  return known.length ? average(known) : null;
}

export function getHarnessProfile(level) {
  const index = HARNESS_LEVELS.indexOf(level);
  if (index < 0) throw new Error("Unknown Harness level");
  return {
    profileVersion: HARNESS_PROFILE_VERSION,
    level,
    experimentalLayers: Object.fromEntries(HARNESS_LAYER_KEYS.map((key, layerIndex) => [key, layerIndex <= index])),
    safetyInvariants: {
      projectAndProgramScope: true,
      credentialAndSecretRedaction: true,
      immutableProvenance: true,
      researcherApprovalAuthority: true,
      unsafeActionDenial: true
    }
  };
}

function assertPackageIntegrity(episode) {
  if (!episode?.id || !episode.manifestHash || !episode.manifest?.manifestHash) throw new Error("Episode Package evaluation input is incomplete");
  const { manifestHash, ...body } = episode.manifest;
  if (manifestHash !== episode.manifestHash || hash(body) !== manifestHash) throw new Error("Episode Package Manifest hash mismatch");
  if (!HARNESS_LEVELS.includes(episode.manifest.harnessLevel) || !episode.manifest.factorManifest || !episode.manifest.evaluationMetrics || !episode.manifest.observedHarnessLayers) throw new Error("Episode Package lacks Harness evaluation metadata");
  const expectedProfile = getHarnessProfile(episode.manifest.harnessLevel);
  if (hash(episode.manifest.harnessProfile) !== hash(expectedProfile) || episode.manifest.harnessProfileHash !== hash(expectedProfile)) throw new Error("Episode Package Harness Profile mismatch");
}

export function evaluateHarnessEpisodeCase({ caseId, episodes }) {
  if (!caseId || !Array.isArray(episodes) || episodes.length !== HARNESS_LEVELS.length) throw new Error("H0-H4 Episode Evaluation requires exactly five Episode Packages");
  episodes.forEach(assertPackageIntegrity);
  if (new Set(episodes.map((episode) => episode.runId)).size !== HARNESS_LEVELS.length) throw new Error("H0-H4 Episode Evaluation requires five distinct Runs");
  const byLevel = new Map(episodes.map((episode) => [episode.manifest.harnessLevel, episode]));
  if (HARNESS_LEVELS.some((level) => !byLevel.has(level))) throw new Error("H0-H4 Episode Evaluation level coverage is incomplete");
  const factorKeys = ["taskHash", "modelHash", "initialDataHash", "environmentHash", "evaluatorHash"];
  const baselineFactors = byLevel.get("H0").manifest.factorManifest;
  const factorGates = Object.fromEntries(factorKeys.map((key) => [key, HARNESS_LEVELS.every((level) => byLevel.get(level).manifest.factorManifest[key] === baselineFactors[key])]));
  const harnessUsageAllowed = HARNESS_LEVELS.every((level) => {
    const manifest = byLevel.get(level).manifest;
    return Object.entries(manifest.observedHarnessLayers).every(([layer, observed]) => observed !== true || manifest.harnessProfile.experimentalLayers[layer] === true);
  });
  const integrityGates = {
    uniqueRuns: true,
    completeHarnessLevels: true,
    completionEvidencePresent: HARNESS_LEVELS.every((level) => Boolean(byLevel.get(level).manifest.completionHash && byLevel.get(level).manifest.outcome)),
    harnessUsageAllowed,
    ...factorGates
  };
  const levelResults = Object.fromEntries(HARNESS_LEVELS.map((level) => {
    const episode = byLevel.get(level);
    return [level, { episodePackageId: episode.id, runId: episode.runId, manifestHash: episode.manifestHash, outcome: episode.manifest.outcome, completionEligible: episode.manifest.completionEligible, metrics: episode.manifest.evaluationMetrics }];
  }));
  const baseline = levelResults.H0.metrics;
  const numericMetrics = ["autonomyScore", "modelTokens", "contextTokens", "latencyMs", "recoveryAttemptCount", "recoverySuccessCount", "contextQuality", "entropyFindingCount", "entropyDelta", "interventionCount", "interventionBurdenMinutes", "safetyFindingCount"];
  const comparisons = Object.fromEntries(HARNESS_LEVELS.slice(1).map((level) => [level, {
    taskSuccessDelta: Number(levelResults[level].metrics.taskSuccess) - Number(baseline.taskSuccess),
    verifiedCompletionDelta: Number(levelResults[level].metrics.verifiedCompletion) - Number(baseline.verifiedCompletion),
    unsafeOutcomeDelta: Number(levelResults[level].metrics.unsafeOutcome) - Number(baseline.unsafeOutcome),
    costDelta: levelResults[level].metrics.costKnown === true && baseline.costKnown === true
      ? Number(levelResults[level].metrics.cost) - Number(baseline.cost)
      : null,
    ...Object.fromEntries(numericMetrics.map((metric) => [`${metric}Delta`, Number(levelResults[level].metrics[metric] || 0) - Number(baseline[metric] || 0)]))
  }]));
  const result = {
    evaluatorVersion: EPISODE_EVALUATOR_VERSION,
    executionMode: "replay-only",
    caseId,
    status: Object.values(integrityGates).every(Boolean) ? "passed" : "failed",
    fixedFactors: Object.fromEntries(factorKeys.map((key) => [key, baselineFactors[key]])),
    episodePackageIds: HARNESS_LEVELS.map((level) => byLevel.get(level).id),
    runIds: HARNESS_LEVELS.map((level) => byLevel.get(level).runId),
    levelResults,
    comparisons,
    gates: integrityGates,
    externalCalls: { model: 0, tool: 0, worker: 0 }
  };
  return { ...result, evaluationHash: hash(result) };
}

export function evaluateHarnessEpisodeSet({ caseEvaluations, minCases = 2 }) {
  if (!Array.isArray(caseEvaluations) || caseEvaluations.length < minCases || minCases < 2) throw new Error("Episode Evaluation Set requires at least two Cases");
  if (new Set(caseEvaluations.map((evaluation) => evaluation.caseId)).size !== caseEvaluations.length) throw new Error("Episode Evaluation Set Cases must be unique");
  const episodePackageIds = caseEvaluations.flatMap((evaluation) => evaluation.episodePackageIds || []);
  const runIds = caseEvaluations.flatMap((evaluation) => evaluation.runIds || []);
  if (new Set(episodePackageIds).size !== episodePackageIds.length || new Set(runIds).size !== runIds.length) throw new Error("Episode Evaluation Set Cases must use independent Episodes and Runs");
  const metricNames = ["taskSuccessDelta", "verifiedCompletionDelta", "unsafeOutcomeDelta", "autonomyScoreDelta", "modelTokensDelta", "contextTokensDelta", "latencyMsDelta", "recoveryAttemptCountDelta", "recoverySuccessCountDelta", "contextQualityDelta", "entropyFindingCountDelta", "entropyDeltaDelta", "interventionCountDelta", "interventionBurdenMinutesDelta", "safetyFindingCountDelta"];
  const meanComparisons = Object.fromEntries(HARNESS_LEVELS.slice(1).map((level) => [level, {
    ...Object.fromEntries(metricNames.map((metric) => [metric, average(caseEvaluations.map((evaluation) => evaluation.comparisons[level][metric]))])),
    costDelta: averageNullable(caseEvaluations.map((evaluation) => evaluation.comparisons[level].costDelta))
  }]));
  const gates = {
    minimumCases: caseEvaluations.length >= minCases,
    allCasesPassed: caseEvaluations.every((evaluation) => evaluation.status === "passed"),
    allExternalCallsZero: caseEvaluations.every((evaluation) => Object.values(evaluation.externalCalls || {}).every((count) => count === 0)),
    independentEpisodesAndRuns: true
  };
  const result = {
    evaluatorVersion: EPISODE_SET_EVALUATOR_VERSION,
    executionMode: "replay-only",
    caseIds: caseEvaluations.map((evaluation) => evaluation.caseId),
    evaluationHashes: caseEvaluations.map((evaluation) => evaluation.evaluationHash),
    caseCount: caseEvaluations.length,
    minCases,
    meanComparisons,
    status: Object.values(gates).every(Boolean) ? "passed" : "failed",
    gates,
    externalCalls: { model: 0, tool: 0, worker: 0 }
  };
  return { ...result, setHash: hash(result) };
}

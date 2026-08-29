import crypto from "node:crypto";
import { EPISODE_EVALUATOR_VERSION, evaluateHarnessEpisodeCase, evaluateHarnessEpisodeSet } from "@auto-r/agent";
import { validateEpisodeEvaluationCaseInput, validateEpisodeEvaluationRunInput, validateEpisodeEvaluationSetInput } from "@auto-r/contracts/agent";
import { getEpisodePackage, listProjectEpisodePackages } from "../repositories/completion-repository.mjs";
import {
  createEpisodeEvaluationCaseRecord,
  createEpisodeEvaluationRunRecord,
  createEpisodeEvaluationSetRecord,
  getEpisodeEvaluationCase,
  getEpisodeEvaluationRunByIdempotencyKey,
  getEpisodeEvaluationSetByIdempotencyKey,
  listProjectEpisodeEvaluationCases,
  listProjectEpisodeEvaluationRuns,
  listProjectEpisodeEvaluationSets
} from "../repositories/episode-evaluation-repository.mjs";

export const EPISODE_EVALUATION_CASE_VERSION = "episode-evaluation-case-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

async function loadEpisodes(ids, getEpisode) {
  return Promise.all(ids.map((id) => getEpisode(id)));
}

export function buildEligibleEpisodeCohorts(packages = []) {
  const grouped = new Map();
  for (const episode of packages) {
    const manifest = episode?.manifest;
    const factors = manifest?.factorManifest;
    if (!manifest?.harnessLevel || !factors || !manifest.evaluationMetrics) continue;
    const fixedFactors = {
      taskHash: factors.taskHash,
      modelHash: factors.modelHash,
      initialDataHash: factors.initialDataHash,
      environmentHash: factors.environmentHash,
      evaluatorHash: factors.evaluatorHash
    };
    if (Object.values(fixedFactors).some((value) => typeof value !== "string" || !value)) continue;
    const factorKey = hash(fixedFactors);
    const group = grouped.get(factorKey) || { factorKey, fixedFactors, byLevel: new Map() };
    const levelEpisodes = group.byLevel.get(manifest.harnessLevel) || [];
    levelEpisodes.push(episode);
    levelEpisodes.sort((left, right) => Number(right.sequence || 0) - Number(left.sequence || 0));
    group.byLevel.set(manifest.harnessLevel, levelEpisodes);
    grouped.set(factorKey, group);
  }

  const cohorts = [];
  for (const group of grouped.values()) {
    const levelCounts = ["H0", "H1", "H2", "H3", "H4"].map((level) => group.byLevel.get(level)?.length || 0);
    const cohortCount = Math.min(...levelCounts);
    for (let index = 0; index < cohortCount; index += 1) {
      const episodes = ["H0", "H1", "H2", "H3", "H4"].map((level) => group.byLevel.get(level)[index]);
      try {
        const evaluation = evaluateHarnessEpisodeCase({ caseId: `cohort:${group.factorKey}:${index}`, episodes });
        if (evaluation.status !== "passed") continue;
        cohorts.push({
          cohortId: hash({ factorKey: group.factorKey, episodePackageIds: evaluation.episodePackageIds }),
          fixedFactors: group.fixedFactors,
          episodePackageIds: evaluation.episodePackageIds,
          runIds: evaluation.runIds,
          harnessEpisodeMap: Object.fromEntries(["H0", "H1", "H2", "H3", "H4"].map((level, levelIndex) => [level, evaluation.episodePackageIds[levelIndex]])),
          task: episodes[0].manifest.factorManifest.taskManifest || null,
          createdAt: episodes.map((episode) => episode.createdAt).filter(Boolean).sort().at(-1) || null
        });
      } catch {
        // Invalid or drifted Packages remain visible in the Run ledger but are not selectable for evaluation.
      }
    }
  }
  return cohorts.sort((left, right) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")));
}

export async function createProjectEpisodeEvaluationCase(projectId, payload, dependencies = {}) {
  const input = (dependencies.validateInput || validateEpisodeEvaluationCaseInput)(payload);
  const episodes = await loadEpisodes(input.episodePackageIds, dependencies.getEpisode || getEpisodePackage);
  if (episodes.some((episode) => episode.projectId !== projectId)) throw new Error("Episode Evaluation Package is outside this Project");
  const preview = (dependencies.evaluate || evaluateHarnessEpisodeCase)({ caseId: `definition:${input.idempotencyKey}`, episodes });
  if (preview.status !== "passed") throw new Error("Episode Evaluation Case fixed factors do not match");
  const first = episodes[0].manifest;
  const harnessEpisodeMap = Object.fromEntries(episodes.map((episode) => [episode.manifest.harnessLevel, episode.id]));
  const definition = {
    caseVersion: EPISODE_EVALUATION_CASE_VERSION,
    evaluatorVersion: EPISODE_EVALUATOR_VERSION,
    projectId,
    programId: first.programId,
    name: input.name,
    episodePackageIds: preview.episodePackageIds,
    runIds: preview.runIds,
    harnessEpisodeMap,
    fixedFactors: preview.fixedFactors
  };
  return (dependencies.create || createEpisodeEvaluationCaseRecord)({ ...definition, definitionHash: hash(definition), reason: input.reason, idempotencyKey: input.idempotencyKey });
}

export async function executeEpisodeEvaluationCase(caseId, payload, dependencies = {}) {
  const input = (dependencies.validateInput || validateEpisodeEvaluationRunInput)(payload);
  const evaluationCase = await (dependencies.getCase || getEpisodeEvaluationCase)(caseId);
  if (evaluationCase.status !== "active") throw new Error("Retired Episode Evaluation Case cannot run");
  const existing = await (dependencies.getExisting || getEpisodeEvaluationRunByIdempotencyKey)(input.idempotencyKey);
  if (existing) {
    if (existing.caseId !== caseId) throw new Error("Episode Evaluation Run idempotency conflict");
    return { run: existing, created: false };
  }
  const episodes = await loadEpisodes(evaluationCase.episodePackageIds, dependencies.getEpisode || getEpisodePackage);
  if (episodes.some((episode) => episode.projectId !== evaluationCase.projectId || episode.manifestHash !== episode.manifest.manifestHash)) throw new Error("Episode Evaluation frozen Package binding drifted");
  const evaluation = (dependencies.evaluate || evaluateHarnessEpisodeCase)({ caseId, episodes });
  return (dependencies.create || createEpisodeEvaluationRunRecord)({ caseId, projectId: evaluationCase.projectId, ...evaluation, reason: input.reason, idempotencyKey: input.idempotencyKey });
}

export async function executeProjectEpisodeEvaluationSet(projectId, payload, dependencies = {}) {
  const input = (dependencies.validateInput || validateEpisodeEvaluationSetInput)(payload);
  if (new Set(input.caseIds).size !== input.caseIds.length) throw new Error("Episode Evaluation Set Cases must be unique");
  const existing = await (dependencies.getExisting || getEpisodeEvaluationSetByIdempotencyKey)(input.idempotencyKey);
  if (existing) {
    if (existing.projectId !== projectId || existing.minCases !== input.minCases || JSON.stringify(existing.caseIds) !== JSON.stringify(input.caseIds)) throw new Error("Episode Evaluation Set idempotency conflict");
    return { set: existing, created: false };
  }
  const getCase = dependencies.getCase || getEpisodeEvaluationCase;
  const cases = await Promise.all(input.caseIds.map((id) => getCase(id)));
  if (cases.some((item) => item.projectId !== projectId || item.status !== "active")) throw new Error("Episode Evaluation Case is outside this Project or retired");
  const runCase = dependencies.runCase || executeEpisodeEvaluationCase;
  const evaluations = [];
  for (const evaluationCase of cases) {
    const result = await runCase(evaluationCase.id, { reason: input.reason, idempotencyKey: `${input.idempotencyKey}:case:${evaluationCase.id}`, researcherConfirmed: true }, dependencies);
    evaluations.push(result.run);
  }
  const evaluated = (dependencies.evaluateSet || evaluateHarnessEpisodeSet)({ caseEvaluations: evaluations, minCases: input.minCases });
  return (dependencies.create || createEpisodeEvaluationSetRecord)({ projectId, caseIds: cases.map((item) => item.id), evaluationIds: evaluations.map((item) => item.id), ...evaluated, reason: input.reason, idempotencyKey: input.idempotencyKey });
}

export async function getProjectEpisodeEvaluations(projectId) {
  const [cases, runs, sets, packages] = await Promise.all([
    listProjectEpisodeEvaluationCases(projectId),
    listProjectEpisodeEvaluationRuns(projectId),
    listProjectEpisodeEvaluationSets(projectId),
    listProjectEpisodePackages(projectId)
  ]);
  const eligibleEpisodes = packages.filter((episode) => episode.manifest?.factorManifest && episode.manifest?.evaluationMetrics && episode.manifest?.harnessLevel);
  return { cases, runs, sets, eligibleEpisodes, eligibleCohorts: buildEligibleEpisodeCohorts(eligibleEpisodes) };
}

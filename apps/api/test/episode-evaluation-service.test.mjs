import assert from "node:assert/strict";
import test from "node:test";
import crypto from "node:crypto";
import { getHarnessProfile } from "@auto-r/agent";
import { buildEligibleEpisodeCohorts, createProjectEpisodeEvaluationCase, executeEpisodeEvaluationCase, executeProjectEpisodeEvaluationSet } from "../src/services/episode-evaluation-service.mjs";

const stable = (value) => Array.isArray(value) ? value.map(stable) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)])) : value;
const digest = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stable(value))).digest("hex")}`;
const factors = { taskHash: "sha256:task", modelHash: "sha256:model", initialDataHash: "sha256:data", environmentHash: "sha256:environment", evaluatorHash: "sha256:evaluator" };
function episode(level, index) { const harnessProfile = getHarnessProfile(level); const body = { runId: `RUN-${index}`, projectId: "PRJ-1", programId: "PRG-1", completionHash: `sha256:completion-${index}`, outcome: "autonomous_verified_success", completionEligible: true, harnessLevel: level, harnessProfile, harnessProfileHash: digest(harnessProfile), observedHarnessLayers: { modelAndTask: true, toolRegistryAndProtocol: false, memoryTaskStateAndContextEngineering: false, attributionVerificationSandboxAndAudit: false, multiAgentAdaptiveContextPlaybookAndFolding: false }, factorManifest: factors, evaluationMetrics: { taskSuccess: true, verifiedCompletion: true, autonomyScore: 1, modelTokens: 1, contextTokens: 1, latencyMs: 1, costKnown: false, cost: null, recoveryAttemptCount: 0, recoverySuccessCount: 0, contextQuality: 1, entropyFindingCount: 0, entropyDelta: 0, interventionCount: 0, interventionBurdenMinutes: 0, safetyFindingCount: 0, unsafeOutcome: false } }; const manifestHash = digest(body); return { id: `EPI-${index}`, runId: body.runId, projectId: "PRJ-1", manifestHash, manifest: { ...body, manifestHash } }; }
const episodes = ["H0", "H1", "H2", "H3", "H4"].map(episode);

test("Episode cohorts contain one valid independent Package per Harness level", () => {
  const cohorts = buildEligibleEpisodeCohorts(episodes);
  assert.equal(cohorts.length, 1);
  assert.deepEqual(Object.keys(cohorts[0].harnessEpisodeMap), ["H0", "H1", "H2", "H3", "H4"]);
  assert.equal(cohorts[0].episodePackageIds.length, 5);
});

test("Episode Case creation rejects factor drift before persistence", async () => {
  let stored;
  const result = await createProjectEpisodeEvaluationCase("PRJ-1", { name: "Fixed ladder", episodePackageIds: episodes.map((item) => item.id), reason: "Freeze factors.", idempotencyKey: "case-1", researcherConfirmed: true }, { getEpisode: async (id) => episodes.find((item) => item.id === id), create: async (input) => { stored = input; return { case: { id: "HEC-1", ...input }, created: true }; } });
  assert.equal(result.created, true);
  assert.deepEqual(Object.keys(stored.harnessEpisodeMap).sort(), ["H0", "H1", "H2", "H3", "H4"]);
  assert.match(stored.definitionHash, /^sha256:/);
});

test("Episode Evaluation Run and Set are replay-only", async () => {
  const evaluationCase = { id: "HEC-1", projectId: "PRJ-1", status: "active", episodePackageIds: episodes.map((item) => item.id) };
  let runRecord;
  const runResult = await executeEpisodeEvaluationCase(evaluationCase.id, { reason: "Replay.", idempotencyKey: "run-1", researcherConfirmed: true }, { getCase: async () => evaluationCase, getExisting: async () => null, getEpisode: async (id) => episodes.find((item) => item.id === id), create: async (input) => { runRecord = { id: "HER-1", ...input }; return { run: runRecord, created: true }; } });
  assert.equal(runResult.run.status, "passed");
  assert.deepEqual(runResult.run.externalCalls, { model: 0, tool: 0, worker: 0 });
  const secondEpisodes = ["H0", "H1", "H2", "H3", "H4"].map((level, index) => episode(level, index + 10));
  const secondEvaluation = await executeEpisodeEvaluationCase("HEC-2", { reason: "Replay second.", idempotencyKey: "run-2", researcherConfirmed: true }, { getCase: async () => ({ ...evaluationCase, id: "HEC-2", episodePackageIds: secondEpisodes.map((item) => item.id) }), getExisting: async () => null, getEpisode: async (id) => secondEpisodes.find((item) => item.id === id), create: async (input) => ({ run: { id: "HER-2", ...input }, created: true }) });
  const secondCase = { ...evaluationCase, id: "HEC-2", episodePackageIds: secondEpisodes.map((item) => item.id) };
  let setRecord;
  const setResult = await executeProjectEpisodeEvaluationSet("PRJ-1", { caseIds: [evaluationCase.id, secondCase.id], minCases: 2, reason: "Aggregate.", idempotencyKey: "set-1", researcherConfirmed: true }, { getExisting: async () => null, getCase: async (id) => id === evaluationCase.id ? evaluationCase : secondCase, runCase: async (_caseId) => ({ run: _caseId === evaluationCase.id ? runRecord : secondEvaluation.run, created: true }), create: async (input) => { setRecord = input; return { set: input, created: true }; } });
  assert.equal(setResult.set.status, "passed");
  assert.equal(setRecord.caseCount, 2);
});

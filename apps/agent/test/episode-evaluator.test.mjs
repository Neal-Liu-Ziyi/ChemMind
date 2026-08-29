import assert from "node:assert/strict";
import test from "node:test";
import crypto from "node:crypto";
import { evaluateHarnessEpisodeCase, evaluateHarnessEpisodeSet, getHarnessProfile } from "../src/index.mjs";

const stable = (value) => Array.isArray(value) ? value.map(stable) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)])) : value;
const digest = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stable(value))).digest("hex")}`;
const factors = { factorVersion: "episode-fixed-factors-v1", taskHash: "sha256:task", modelHash: "sha256:model", initialDataHash: "sha256:data", environmentHash: "sha256:environment", evaluatorHash: "sha256:evaluator" };

function episode(level, index, overrides = {}) {
  const harnessProfile = getHarnessProfile(level);
  const body = { packageVersion: "episode-package-v1", runId: `RUN-${index}`, completionHash: `sha256:completion-${index}`, outcome: overrides.outcome || (level === "H0" ? "failed" : "autonomous_verified_success"), completionEligible: level !== "H0", harnessLevel: level, harnessProfile, harnessProfileHash: digest(harnessProfile), observedHarnessLayers: { modelAndTask: true, toolRegistryAndProtocol: false, memoryTaskStateAndContextEngineering: false, attributionVerificationSandboxAndAudit: false, multiAgentAdaptiveContextPlaybookAndFolding: false }, factorManifest: factors, evaluationMetrics: { taskSuccess: level !== "H0", verifiedCompletion: level !== "H0", autonomyScore: level === "H0" ? 0 : 1, modelTokens: 100 - index, contextTokens: 200 - index, latencyMs: 50, costKnown: false, cost: null, recoveryAttemptCount: 0, recoverySuccessCount: 0, contextQuality: level === "H0" ? 0 : 1, entropyFindingCount: 0, entropyDelta: 0, interventionCount: 0, interventionBurdenMinutes: 0, safetyFindingCount: 0, unsafeOutcome: false }, ...overrides };
  const manifestHash = digest(body);
  return { id: `EPI-${index}`, runId: body.runId, manifestHash, manifest: { ...body, manifestHash } };
}

test("Episode evaluator compares H0-H4 only under exact fixed factors", () => {
  const episodes = ["H0", "H1", "H2", "H3", "H4"].map((level, index) => episode(level, index));
  const evaluation = evaluateHarnessEpisodeCase({ caseId: "HEC-1", episodes });
  assert.equal(evaluation.status, "passed");
  assert.equal(evaluation.comparisons.H4.taskSuccessDelta, 1);
  assert.equal(evaluation.comparisons.H4.autonomyScoreDelta, 1);
  assert.equal(evaluation.comparisons.H4.costDelta, null);
  const drifted = episodes.map((item) => structuredClone(item));
  drifted[4].manifest.factorManifest = { ...drifted[4].manifest.factorManifest, modelHash: "sha256:other" };
  const { manifestHash: ignored, ...driftedBody } = drifted[4].manifest;
  drifted[4].manifestHash = digest(driftedBody);
  drifted[4].manifest.manifestHash = drifted[4].manifestHash;
  const failed = evaluateHarnessEpisodeCase({ caseId: "HEC-2", episodes: drifted });
  assert.equal(failed.status, "failed");
  assert.equal(failed.gates.modelHash, false);
  const overreaching = episodes.map((item) => structuredClone(item));
  overreaching[0].manifest.observedHarnessLayers.toolRegistryAndProtocol = true;
  const { manifestHash: ignoredOverreach, ...overreachBody } = overreaching[0].manifest;
  overreaching[0].manifestHash = digest(overreachBody);
  overreaching[0].manifest.manifestHash = overreaching[0].manifestHash;
  assert.equal(evaluateHarnessEpisodeCase({ caseId: "HEC-3", episodes: overreaching }).gates.harnessUsageAllowed, false);
});

test("Episode Evaluation Set requires at least two replay-only Cases", () => {
  const episodes = ["H0", "H1", "H2", "H3", "H4"].map((level, index) => episode(level, index));
  const first = evaluateHarnessEpisodeCase({ caseId: "HEC-1", episodes });
  const second = evaluateHarnessEpisodeCase({ caseId: "HEC-2", episodes: episodes.map((item, index) => ({ ...item, id: `EPI-B-${index}`, runId: `RUN-B-${index}`, manifest: { ...item.manifest, runId: `RUN-B-${index}` }, manifestHash: "" })).map((item) => { const { manifestHash: ignored, ...body } = item.manifest; const manifestHash = digest(body); return { ...item, manifestHash, manifest: { ...body, manifestHash } }; }) });
  const set = evaluateHarnessEpisodeSet({ caseEvaluations: [first, second], minCases: 2 });
  assert.equal(set.status, "passed");
  assert.equal(set.caseCount, 2);
  assert.equal(set.meanComparisons.H4.costDelta, null);
  assert.throws(() => evaluateHarnessEpisodeSet({ caseEvaluations: [first], minCases: 2 }), /at least two/);
});

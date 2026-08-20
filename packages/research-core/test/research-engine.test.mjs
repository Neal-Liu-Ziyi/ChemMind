import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  approveCandidate,
  computeCandidateScore,
  generateCandidates,
  recordExperimentResult,
  stateMetrics
} from "../src/research-engine.mjs";

async function seed() {
  return JSON.parse(await readFile(new URL("../../../data/fixtures/seed.json", import.meta.url), "utf8"));
}

test("candidate score is bounded and weighted", () => {
  assert.equal(computeCandidateScore({
    informationGain: 100,
    feasibility: 100,
    novelty: 100,
    evidenceStrength: 100,
    safety: 100,
    costEfficiency: 100
  }), 100);
  assert.equal(computeCandidateScore({}), 0);
});

test("generation creates complementary ranked candidates", async () => {
  const initial = await seed();
  const next = generateCandidates(initial);
  assert.equal(initial.candidates.length, 0, "input state remains immutable");
  assert.equal(next.candidates.length, 3);
  assert.deepEqual(
    new Set(next.candidates.map((item) => item.category)).size,
    3
  );
  assert.ok(next.candidates.every((item) => item.score >= 0 && item.score <= 100));
});

test("retired hypotheses are excluded from candidate generation", async () => {
  const initial = await seed();
  const retiredId = initial.hypotheses[0].id;
  initial.hypotheses[0].status = "retired";
  const next = generateCandidates(initial);

  assert.ok(next.candidates.every((item) => item.hypothesisId !== retiredId));
  assert.ok(next.candidates.every((item) => !item.differentiates.includes(retiredId)));
});

test("approving a candidate creates a human-gated experiment", async () => {
  const generated = generateCandidates(await seed());
  const candidate = generated.candidates[0];
  const approved = approveCandidate(generated, candidate.id);
  assert.equal(approved.candidates[0].status, "approved");
  assert.ok(approved.candidates.slice(1).every((item) => item.status === "deferred"));
  assert.equal(approved.experiments.length, 1);
  assert.equal(approved.experiments[0].status, "awaiting-result");
  assert.ok(approved.events.some((item) => item.type === "human-approval"));
});

test("failed result is appended and weakens the linked hypothesis", async () => {
  const generated = generateCandidates(await seed());
  const candidate = generated.candidates[0];
  const before = generated.hypotheses.find((item) => item.id === candidate.hypothesisId).confidence;
  const approved = approveCandidate(generated, candidate.id);
  const experiment = approved.experiments[0];
  const completed = recordExperimentResult(approved, experiment.id, {
    outcome: "contradicted",
    observedYield: 0,
    notes: "The simulated experiment produced no target signal"
  });
  const after = completed.hypotheses.find((item) => item.id === candidate.hypothesisId);

  assert.ok(after.confidence < before);
  assert.equal(completed.evidence.at(-1).type, "failure");
  assert.equal(completed.evidence.at(-1).immutable, true);
  assert.equal(completed.project.cycle, approved.project.cycle + 1);
});

test("metrics expose review and result queue state", async () => {
  const generated = generateCandidates(await seed());
  const approved = approveCandidate(generated, generated.candidates[0].id);
  const metrics = stateMetrics(approved);
  assert.equal(metrics.openCandidateCount, 0);
  assert.equal(metrics.awaitingResultCount, 1);
  assert.equal(metrics.reactionCount, 0);
});

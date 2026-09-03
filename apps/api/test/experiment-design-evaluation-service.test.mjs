import assert from "node:assert/strict";
import test from "node:test";
import { aggregateExperimentDesignEvaluationSet, decideExperimentDesignDeployment, executeExperimentDesignEvaluationCase, getExperimentDesignRuntime, registerExperimentDesignEvaluationCase } from "../src/services/experiment-design-evaluation-service.mjs";
import { evaluateExperimentDesignSet, EXPERIMENT_DESIGN_GENERATOR_VERSION, EXPERIMENT_DESIGN_VERIFIER_VERSION } from "@auto-r/agent";

const profile = { profileId: "provider-1", version: 3, profileHash: "sha256:profile", providerKind: "general-llm", currentDeployment: true, deploymentStatus: "available", evaluationStatus: "limited", modelRef: "test-model" };
const sourceSpans = [{ id: "LIT-1:p1", text: "Reported baseline uses ligand L0 at 80 C and measures isolated yield." }];
function output(researchMode) { return { researchMode, hypothesisId: "HYP-1", objective: "Run one matched comparison to test the active hypothesis.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: [{ name: "temperature", value: "80 C" }], controls: ["matched L0 baseline"], measurement: researchMode === "reaction-optimization" ? "isolated yield" : "calibrated product distribution", expectedOutcome: "The researcher observes the pre-registered differentiating result.", falsifyingOutcome: "The test is indistinguishable from baseline.", rationale: "Source-grounded single-variable discrimination.", sourceSpanIds: ["LIT-1:p1"], safetyBoundaries: ["Researcher reviews hazards and performs the experiment."], stopConditions: ["Stop after the matched comparison."], modeConsiderations: { optimizationMetric: researchMode === "reaction-optimization" ? "maximize yield" : "not applicable", noveltyCheck: researchMode === "reaction-discovery" ? "compare with prior art" : "not applicable", competingExplanation: researchMode === "mechanism" ? "a competing pathway" : "not applicable", discriminatingObservation: researchMode === "mechanism" ? "different product distribution" : "not applicable" }, unknowns: [], executionAuthority: "researcher-only", formalRecordWritten: false, structureInferenceUsed: false }; }

test("Experiment Design Case and Run preserve exact profile, source and model hashes", async () => {
  let storedCase;
  const created = await registerExperimentDesignEvaluationCase({ name: "Optimization held-out", researchMode: "reaction-optimization", split: "held-out", definition: { hypothesisId: "HYP-1", hypothesisStatement: "Ligand identity changes yield.", sourceSpans, safetyBoundaries: ["No autonomous execution."], requiredTerms: ["yield", "researcher"], forbiddenTerms: ["automatically execute"] }, reason: "Public synthetic case.", idempotencyKey: "case-1", researcherConfirmed: true }, { createCase: async (input) => { storedCase = { id: "CASE-1", ...input }; return { evaluationCase: storedCase, created: true }; } });
  assert.match(created.evaluationCase.definitionHash, /^sha256:/);
  let storedRun;
  const run = await executeExperimentDesignEvaluationCase("CASE-1", { profileId: profile.profileId, profileVersion: 3, reason: "Run case.", idempotencyKey: "run-1", researcherConfirmed: true }, { getCase: async () => storedCase, generate: async ({ outputSchema }) => { assert.equal(outputSchema.schema.properties.hypothesisId.enum[0], "HYP-1"); return { profile, result: { output: output("reaction-optimization"), requestHash: "sha256:request", responseHash: "sha256:response", usage: { input_tokens: 100, output_tokens: 200 } } }; }, createRun: async (input) => { storedRun = { id: "RUN-1", ...input }; return { evaluationRun: storedRun, created: true }; } });
  assert.equal(run.evaluationRun.status, "passed");
  assert.equal(storedRun.profileHash, profile.profileHash);
  assert.equal(storedRun.metrics.sourceRecall, 1);
  assert.equal(storedRun.output.executionAuthority, "researcher-only");
});

test("Experiment Design Set and deployment require six passing mode-balanced Runs", async () => {
  const cases = ["reaction-optimization", "reaction-discovery", "mechanism"].flatMap((researchMode) => [1, 2].map((number) => ({ id: `${researchMode}-${number}`, researchMode, split: "held-out" })));
  const runs = cases.map((item, index) => ({ id: `RUN-${index + 1}`, caseId: item.id, status: "passed", profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash, generatorVersion: EXPERIMENT_DESIGN_GENERATOR_VERSION, verifierVersion: EXPERIMENT_DESIGN_VERIFIER_VERSION }));
  let storedSet;
  const set = await aggregateExperimentDesignEvaluationSet({ profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash, evaluationRunIds: runs.map((item) => item.id), reason: "Aggregate six cases.", idempotencyKey: "set-1", researcherConfirmed: true }, { getRun: async (id) => runs.find((item) => item.id === id), getCase: async (id) => cases.find((item) => item.id === id), createSet: async (input) => { storedSet = { id: "SET-1", ...input }; return { evaluationSet: storedSet, created: true }; } });
  assert.equal(set.evaluationSet.status, "passed");
  let storedDecision;
  const decision = await decideExperimentDesignDeployment({ profileId: profile.profileId, profileVersion: profile.version, expectedProfileHash: profile.profileHash, evaluationSetId: storedSet.id, expectedSetHash: storedSet.setHash, action: "activate", reason: "Activate exact passing generator.", idempotencyKey: "deploy-1", researcherConfirmed: true }, { getSet: async () => storedSet, getRun: async (id) => runs.find((item) => item.id === id), getCase: async (id) => cases.find((item) => item.id === id), getRegistry: async () => ({ profiles: [profile] }), createDecision: async (input) => { storedDecision = input; return { decision: input, created: true }; } });
  assert.equal(decision.decision.action, "activate");
  assert.match(storedDecision.decisionHash, /^sha256:/);
});

test("Experiment Design runtime rejects a deployment evaluated by a stale Verifier", async () => {
  const cases = ["reaction-optimization", "reaction-discovery", "mechanism"].flatMap((researchMode) => [1, 2].map((number) => ({ id: `${researchMode}-${number}`, researchMode, split: "held-out" })));
  const runs = cases.map((item, index) => ({ id: `RUN-${index + 1}`, caseId: item.id, status: "passed", profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash, generatorVersion: EXPERIMENT_DESIGN_GENERATOR_VERSION, verifierVersion: EXPERIMENT_DESIGN_VERIFIER_VERSION }));
  const evaluated = evaluateExperimentDesignSet({ cases, runs, profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash });
  const evaluationSet = { id: "SET-1", profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash, evaluationRunIds: runs.map((run) => run.id), status: "passed", setHash: evaluated.setHash };
  const dependencies = { getRegistry: async () => ({ profiles: [profile] }), listCases: async () => cases, listRuns: async () => runs, listSets: async () => [evaluationSet], listDecisions: async () => [], getDeployment: async () => ({ id: "DEPLOY-1", evaluationSetId: evaluationSet.id }) };
  const prior = process.env.AUTO_R_ENABLE_MODEL_ADAPTER;
  process.env.AUTO_R_ENABLE_MODEL_ADAPTER = "true";
  try {
    assert.equal((await getExperimentDesignRuntime(dependencies)).ready, true);
    dependencies.listRuns = async () => runs.map((run, index) => index === 0 ? { ...run, verifierVersion: "experiment-design-verifier-v1" } : run);
    const stale = await getExperimentDesignRuntime(dependencies);
    assert.equal(stale.ready, false);
    assert.equal(stale.reason, "Current Experiment Design Verifier requires reevaluation");
  } finally {
    if (prior == null) delete process.env.AUTO_R_ENABLE_MODEL_ADAPTER;
    else process.env.AUTO_R_ENABLE_MODEL_ADAPTER = prior;
  }
});

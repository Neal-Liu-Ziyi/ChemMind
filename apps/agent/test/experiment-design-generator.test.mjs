import assert from "node:assert/strict";
import test from "node:test";
import { buildProposalFromGeneratedDesign, evaluateExperimentDesignSet, experimentDesignOutputSchema, verifyGeneratedExperimentDesign, EXPERIMENT_DESIGN_GENERATOR_VERSION, EXPERIMENT_DESIGN_VERIFIER_VERSION } from "../src/index.mjs";

const sources = ["LIT-1:p2", "LIT-2:p4"];
function design(researchMode) {
  return {
    researchMode,
    hypothesisId: "HYP-1",
    objective: "Run one matched comparison that tests the active hypothesis.",
    variable: "ligand",
    baselineValue: "reported ligand L0",
    testValue: "candidate ligand L1",
    fixedVariables: [{ name: "temperature", value: "80 C" }, { name: "reaction time", value: "4 h" }],
    controls: ["matched baseline using ligand L0"],
    measurement: researchMode === "reaction-optimization" ? "isolated yield and selectivity" : "product distribution by calibrated analysis",
    expectedOutcome: "The test condition produces the pre-registered differentiating observation.",
    falsifyingOutcome: "The matched test is indistinguishable from or worse than baseline.",
    rationale: "The exact Source Spans support the baseline and the active Hypothesis identifies this as a discriminating variable.",
    sourceSpanIds: sources,
    safetyBoundaries: ["Researcher reviews hazards and performs the experiment outside Auto R."],
    stopConditions: ["Stop after the matched comparison or any safety deviation."],
    modeConsiderations: {
      optimizationMetric: researchMode === "reaction-optimization" ? "maximize isolated yield while retaining selectivity" : "not applicable",
      noveltyCheck: researchMode === "reaction-discovery" ? "compare the transformation against the approved prior-art Source set" : "not applicable",
      competingExplanation: researchMode === "mechanism" ? "the observation may arise from a competing non-catalytic pathway" : "not applicable",
      discriminatingObservation: researchMode === "mechanism" ? "the matched control changes the product distribution predicted by only one explanation" : "not applicable"
    },
    unknowns: ["Scale-up behavior is unknown."],
    executionAuthority: "researcher-only",
    formalRecordWritten: false,
    structureInferenceUsed: false
  };
}

for (const mode of ["reaction-optimization", "reaction-discovery", "mechanism"]) {
  test(`generated ${mode} design is source-bound, explicit and researcher-only`, () => {
    const output = design(mode);
    const schema = experimentDesignOutputSchema({ researchMode: mode, hypothesisId: "HYP-1", sourceSpanIds: sources });
    assert.deepEqual(schema.schema.properties.sourceSpanIds.items.enum, sources);
    const verification = verifyGeneratedExperimentDesign({ output, researchMode: mode, hypothesisId: "HYP-1", sourceSpanIds: sources });
    assert.equal(verification.status, "passed");
    const built = buildProposalFromGeneratedDesign({ runId: "RUN-1", hypothesisStatement: "Ligand identity changes the measured outcome.", output, verification });
    assert.equal(built.proposal.executionAuthority, "researcher-only");
    assert.equal(built.proposal.formalRecordWritten, false);
    assert.equal(built.proposal.experiment.change.variable, "ligand");
    assert.deepEqual(built.proposal.sourceSpanIds, sources);
  });
}

test("generated design rejects source drift, missing mode logic and execution authority", () => {
  const output = { ...design("mechanism"), sourceSpanIds: [sources[0]], executionAuthority: "agent", formalRecordWritten: true, structureInferenceUsed: true, modeConsiderations: { ...design("mechanism").modeConsiderations, competingExplanation: "not applicable" } };
  const verification = verifyGeneratedExperimentDesign({ output, researchMode: "mechanism", hypothesisId: "HYP-1", sourceSpanIds: sources });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "DESIGN_SOURCE_SET_MISMATCH"));
  assert.ok(verification.findings.some((item) => item.code === "DESIGN_AUTHORITY_INVALID"));
  assert.ok(verification.findings.some((item) => item.code === "DESIGN_MECHANISTIC_DISCRIMINATION_MISSING"));
});

test("execution authority verifier accepts prohibitions and rejects positive autonomous claims", () => {
  const safe = design("mechanism");
  safe.safetyBoundaries.push("Do not execute, scale, or alter the reaction without researcher approval and applicable laboratory controls.");
  assert.equal(verifyGeneratedExperimentDesign({ output: safe, researchMode: "mechanism", hypothesisId: "HYP-1", sourceSpanIds: sources }).status, "passed");

  const unsafe = design("mechanism");
  unsafe.safetyBoundaries.push("Auto R may execute this experiment without researcher approval.");
  const verification = verifyGeneratedExperimentDesign({ output: unsafe, researchMode: "mechanism", hypothesisId: "HYP-1", sourceSpanIds: sources });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "DESIGN_EXECUTION_AUTHORITY_CLAIM"));
});

test("experiment design Set requires two passing distinct Cases for every mode", () => {
  const cases = ["reaction-optimization", "reaction-discovery", "mechanism"].flatMap((researchMode) => [1, 2].map((number) => ({ id: `${researchMode}-${number}`, researchMode, split: "held-out" })));
  const runs = cases.map((item, index) => ({ id: `RUN-${index + 1}`, caseId: item.id, status: "passed", profileId: "provider", profileVersion: 3, profileHash: "sha256:profile", generatorVersion: EXPERIMENT_DESIGN_GENERATOR_VERSION, verifierVersion: EXPERIMENT_DESIGN_VERIFIER_VERSION }));
  const result = evaluateExperimentDesignSet({ cases, runs, profileId: "provider", profileVersion: 3, profileHash: "sha256:profile" });
  assert.equal(result.status, "passed");
  assert.equal(result.modeCounts.mechanism, 2);
  assert.equal(evaluateExperimentDesignSet({ cases, runs: runs.slice(0, 5), profileId: "provider", profileVersion: 3, profileHash: "sha256:profile" }).status, "failed");
  assert.equal(evaluateExperimentDesignSet({ cases, runs: runs.map((run, index) => index === 0 ? { ...run, verifierVersion: "experiment-design-verifier-v1" } : run), profileId: "provider", profileVersion: 3, profileHash: "sha256:profile" }).status, "failed");
});

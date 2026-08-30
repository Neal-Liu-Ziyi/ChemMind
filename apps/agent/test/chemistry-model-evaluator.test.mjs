import assert from "node:assert/strict";
import test from "node:test";
import {
  defineChemistryModelEvaluationCase,
  evaluateChemistryModelPrediction,
  evaluateChemistryModelSet
} from "../src/index.mjs";

const profileHash = `sha256:${"a".repeat(64)}`;

function caseAndRun(index, correct = true) {
  const definition = defineChemistryModelEvaluationCase({
    runId: `RUN-${index}`,
    projectId: "PRJ-1",
    profileId: "chemistry-model-test",
    profileVersion: 1,
    profileHash,
    split: "held-out",
    reactants: [`C${"C".repeat(index)}`],
    reagents: ["O"],
    expectedProductSmiles: [`PRODUCT-${index}`]
  });
  const caseDefinition = { id: `CASE-${index}`, ...definition };
  const prediction = {
    id: `PRED-${index}`,
    profileId: definition.profileId,
    profileVersion: definition.profileVersion,
    profileHash,
    inputHash: definition.inputHash,
    predictions: [{
      structureStatus: "validated",
      canonicalProductSmiles: correct ? `PRODUCT-${index}` : "OTHER"
    }]
  };
  return {
    definition,
    run: { id: `EVAL-${index}`, ...evaluateChemistryModelPrediction({ caseDefinition, prediction }) }
  };
}

test("Chemistry Model held-out evaluation requires exact binding and valid products", () => {
  const first = caseAndRun(1);
  assert.equal(first.run.status, "passed");
  assert.equal(first.run.externalCalls.chemistryModel, 1);
  assert.throws(() => evaluateChemistryModelPrediction({
    caseDefinition: { id: "CASE-X", ...first.definition },
    prediction: { profileId: "other" }
  }), /binding drift/);
});

test("Chemistry Model Set requires independent held-out Runs and explicit thresholds", () => {
  const first = caseAndRun(1).run;
  const second = caseAndRun(2).run;
  const passing = evaluateChemistryModelSet({ runs: [first, second], minTop1Accuracy: 1 });
  assert.equal(passing.status, "passed");
  assert.equal(passing.heldOutCaseCount, 2);
  const failed = evaluateChemistryModelSet({
    runs: [first, caseAndRun(3, false).run],
    minTop1Accuracy: 1,
    minTopKAccuracy: 1
  });
  assert.equal(failed.status, "failed");
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  assessBaselineModelReadiness,
  BASELINE_FEATURE_PROFILE,
  trainBaselineModel,
  vectorizeModelingRow
} from "../src/index.mjs";

function fingerprint(bit) {
  const value = Array(2048).fill("0");
  value[bit] = "1";
  value[(bit * 7 + 13) % value.length] = "1";
  return value.join("");
}

function datasetRow(index, targetValue, partition) {
  return {
    id: `MDR-${index}`,
    sourceReactionId: `RXN-${index}`,
    reactionRevisionNumber: 1,
    reactionTitle: `Reaction ${index}`,
    eligibilityStatus: "included",
    partition,
    targetValue,
    features: {
      canonicalReactionSmiles: `C${index}>O>CO${index}`,
      conditions: {
        temperatureC: 20 + index * 5,
        durationHours: 1 + index * 0.25
      },
      components: [
        {
          role: "reactant",
          canonicalSmiles: `C${index}`,
          descriptors: {
            molecularWeight: 80 + index,
            cLogP: 1 + index * 0.1,
            topologicalPolarSurfaceArea: 10 + index,
            hydrogenBondDonors: 0,
            hydrogenBondAcceptors: 1,
            heavyAtomCount: 6 + index,
            ringCount: 1,
            fractionCsp3: 0.2 + index * 0.01
          },
          morganFingerprint: fingerprint(index)
        },
        {
          role: "product",
          canonicalSmiles: `CO${index}`,
          descriptors: {
            molecularWeight: 96 + index,
            cLogP: 0.8 + index * 0.08,
            topologicalPolarSurfaceArea: 22 + index,
            hydrogenBondDonors: 0,
            hydrogenBondAcceptors: 2,
            heavyAtomCount: 7 + index,
            ringCount: 1,
            fractionCsp3: 0.25 + index * 0.01
          },
          morganFingerprint: fingerprint(index + 100)
        }
      ]
    }
  };
}

function snapshot(target, targets) {
  const trainCount = targets.length - 3;
  return {
    id: `MDS-${target}`,
    name: `${target} snapshot`,
    target,
    immutable: true,
    metrics: {
      includedCount: targets.length,
      trainCount,
      testCount: 3,
      splitReady: true
    },
    rows: targets.map((value, index) => datasetRow(
      index,
      value,
      index < trainCount ? "train" : "test"
    ))
  };
}

test("vectorizes frozen chemistry rows with a stable, finite feature profile", () => {
  const first = vectorizeModelingRow(datasetRow(1, 50, "train"));
  const second = vectorizeModelingRow(datasetRow(2, 60, "test"));
  assert.deepEqual(first.names, second.names);
  assert.ok(first.names.includes("molecularWeight_product_minus_input"));
  assert.ok(first.names.includes("morgan_input_product_tanimoto"));
  assert.ok(first.values.every(Number.isFinite));
});

test("blocks model training when an immutable snapshot has no valid holdout", () => {
  const notReady = snapshot("yield-percent", [50]);
  notReady.rows[0].partition = "train";
  notReady.metrics = {
    includedCount: 1,
    trainCount: 1,
    testCount: 0,
    splitReady: false
  };
  const readiness = assessBaselineModelReadiness(notReady);
  assert.equal(readiness.ready, false);
  assert.ok(readiness.blockers.some((blocker) => blocker.code === "HELD_OUT_PARTITION"));
  assert.ok(readiness.blockers.some((blocker) => blocker.code === "MINIMUM_TRAINING_ROWS"));
  assert.throws(
    () => trainBaselineModel(notReady, {
      algorithm: "ridge-regression",
      regularization: 1,
      randomSeed: 42
    }),
    (error) => error.code === "BASELINE_ML_NOT_READY"
  );
});

test("trains a reproducible ridge baseline with comparator and held-out uncertainty", () => {
  const source = snapshot(
    "yield-percent",
    Array.from({ length: 12 }, (_, index) => 25 + index * 5)
  );
  const configuration = {
    algorithm: "ridge-regression",
    regularization: 1,
    randomSeed: 42
  };
  const stale={...source,sourceValidation:{available:false}};
  assert.equal(assessBaselineModelReadiness(stale).ready,false);
  assert.throws(()=>trainBaselineModel(stale,configuration),{code:'BASELINE_ML_NOT_READY'});
  assert.equal(assessBaselineModelReadiness({...source,sourceValidation:{available:true}}).ready,true);
  const first = trainBaselineModel(source, configuration);
  const second = trainBaselineModel(source, configuration);
  assert.equal(first.featureProfile, BASELINE_FEATURE_PROFILE);
  assert.equal(first.algorithmVersion, "auto-r-ridge-v1");
  assert.deepEqual(first.metrics, second.metrics);
  assert.deepEqual(first.predictions, second.predictions);
  assert.equal(first.predictions.length, 12);
  assert.equal(first.metrics.model.test.rowCount, 3);
  assert.equal(first.metrics.comparator.type, "training-mean");
  assert.equal(first.uncertainty.samples, 400);
  assert.equal(first.artifact.coefficients.length, first.artifact.featureNames.length);
});

test("trains a reproducible multiclass logistic baseline with per-class metrics", () => {
  const source = snapshot("outcome", [
    "failure", "failure", "failure", "failure",
    "success", "success", "success", "success", "success",
    "success", "success", "success"
  ]);
  const result = trainBaselineModel(source, {
    algorithm: "multinomial-logistic-regression",
    regularization: 1,
    randomSeed: 91
  });
  assert.equal(result.algorithmVersion, "auto-r-softmax-v1");
  assert.deepEqual(result.artifact.classes, ["failure", "success"]);
  assert.equal(result.metrics.model.test.rowCount, 3);
  assert.equal(result.metrics.comparator.type, "training-majority-class");
  assert.ok(result.metrics.model.test.accuracy >= 0 && result.metrics.model.test.accuracy <= 1);
  assert.ok(result.metrics.model.test.perClass.success);
  assert.ok(result.predictions.every((prediction) => prediction.probabilities));
});

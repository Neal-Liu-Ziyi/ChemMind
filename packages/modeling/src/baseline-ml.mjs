export const BASELINE_FEATURE_PROFILE = "auto-r-baseline-features-v1";
export const BASELINE_EVALUATION_PROTOCOL = "frozen-temporal-holdout-v1";
export const BASELINE_ALGORITHM_VERSIONS = Object.freeze({
  "ridge-regression": "auto-r-ridge-v1",
  "multinomial-logistic-regression": "auto-r-softmax-v1"
});

const roles = Object.freeze([
  "reactant",
  "product",
  "reagent",
  "catalyst",
  "ligand",
  "base",
  "additive",
  "solvent"
]);

const descriptorFields = Object.freeze([
  "molecularWeight",
  "cLogP",
  "topologicalPolarSurfaceArea",
  "hydrogenBondDonors",
  "hydrogenBondAcceptors",
  "heavyAtomCount",
  "ringCount",
  "fractionCsp3"
]);

const inputRoles = new Set(roles.filter((role) => role !== "product"));

function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function round(value, digits = 6) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function mean(values) {
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;
}

function standardDeviation(values, average = mean(values)) {
  if (!values.length) return 0;
  return Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
}

function seededRandom(seed) {
  let state = Number(seed) >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function fingerprintUnion(fingerprints) {
  const length = fingerprints.find((value) => /^[01]+$/.test(value))?.length || 0;
  if (!length) return "";
  const union = Array(length).fill("0");
  for (const fingerprint of fingerprints.filter((value) => value.length === length)) {
    for (let index = 0; index < length; index += 1) {
      if (fingerprint[index] === "1") union[index] = "1";
    }
  }
  return union.join("");
}

function fingerprintDensity(fingerprint) {
  if (!fingerprint) return 0;
  let enabled = 0;
  for (const bit of fingerprint) enabled += bit === "1" ? 1 : 0;
  return enabled / fingerprint.length;
}

function fingerprintTanimoto(left, right) {
  if (!left || !right || left.length !== right.length) return 0;
  let intersection = 0;
  let union = 0;
  for (let index = 0; index < left.length; index += 1) {
    const leftBit = left[index] === "1";
    const rightBit = right[index] === "1";
    if (leftBit && rightBit) intersection += 1;
    if (leftBit || rightBit) union += 1;
  }
  return union ? intersection / union : 0;
}

function sideComponents(components, side) {
  return components.filter((component) => side === "product"
    ? component.role === "product"
    : inputRoles.has(component.role));
}

function descriptorSum(components, field) {
  return components.reduce(
    (sum, component) => sum + finiteNumber(component.descriptors?.[field]),
    0
  );
}

export function vectorizeModelingRow(row) {
  const components = Array.isArray(row.features?.components) ? row.features.components : [];
  const inputs = sideComponents(components, "input");
  const products = sideComponents(components, "product");
  const inputFingerprint = fingerprintUnion(inputs.map((component) => component.morganFingerprint || ""));
  const productFingerprint = fingerprintUnion(products.map((component) => component.morganFingerprint || ""));
  const entries = [
    ["temperature_c", finiteNumber(row.features?.conditions?.temperatureC)],
    ["duration_hours", finiteNumber(row.features?.conditions?.durationHours)],
    ...roles.map((role) => [
      `component_count_${role}`,
      components.filter((component) => component.role === role).length
    ]),
    ["structured_input_count", inputs.filter((component) => component.canonicalSmiles).length],
    ["structured_product_count", products.filter((component) => component.canonicalSmiles).length]
  ];
  for (const field of descriptorFields) {
    const inputValue = descriptorSum(inputs, field);
    const productValue = descriptorSum(products, field);
    entries.push(
      [`${field}_input_sum`, inputValue],
      [`${field}_product_sum`, productValue],
      [`${field}_product_minus_input`, productValue - inputValue]
    );
  }
  entries.push(
    ["morgan_input_union_density", fingerprintDensity(inputFingerprint)],
    ["morgan_product_union_density", fingerprintDensity(productFingerprint)],
    ["morgan_input_product_tanimoto", fingerprintTanimoto(inputFingerprint, productFingerprint)]
  );
  return {
    names: entries.map(([name]) => name),
    values: entries.map(([, value]) => finiteNumber(value))
  };
}

function targetValues(rows) {
  return rows.map((row) => row.targetValue);
}

function classCounts(values) {
  return Object.fromEntries(
    [...new Set(values.map(String))]
      .sort()
      .map((label) => [label, values.filter((value) => String(value) === label).length])
  );
}

function readinessCheck(code, label, passed, detail) {
  return { code, label, passed, detail };
}

export function assessBaselineModelReadiness(snapshot) {
  const trainRows = (snapshot.rows || []).filter(
    (row) => row.eligibilityStatus === "included" && row.partition === "train"
  );
  const testRows = (snapshot.rows || []).filter(
    (row) => row.eligibilityStatus === "included" && row.partition === "test"
  );
  const includedRows = [...trainRows, ...testRows];
  const vectors = includedRows.map(vectorizeModelingRow);
  const consistentFeatures = vectors.length > 0
    && vectors.every((vector) => vector.names.join("\u0000") === vectors[0].names.join("\u0000"))
    && vectors.every((vector) => vector.values.every(Number.isFinite));
  const trainTargets = targetValues(trainRows);
  const testTargets = targetValues(testRows);
  const checks = [
    ...(snapshot.sourceValidation?[readinessCheck(
      "CURRENT_SOURCE_EVIDENCE", "Current source evidence", snapshot.sourceValidation.available===true,
      snapshot.sourceValidation.available===true?"Included sources remain available.":"Some included sources are unavailable, superseded or not measured/reported evidence. Review them before training."
    )]:[]),
    readinessCheck(
      "IMMUTABLE_SNAPSHOT",
      "Immutable snapshot",
      snapshot.immutable === true,
      snapshot.immutable ? "The source snapshot is immutable." : "Freeze an immutable dataset snapshot first."
    ),
    readinessCheck(
      "HELD_OUT_PARTITION",
      "Held-out partition",
      snapshot.metrics?.splitReady === true && testRows.length > 0,
      testRows.length
        ? `${trainRows.length} training rows and ${testRows.length} held-out rows are frozen.`
        : "No held-out rows are available. Create a snapshot with at least two chemistry groups."
    ),
    readinessCheck(
      "MINIMUM_TRAINING_ROWS",
      "Minimum training coverage",
      trainRows.length >= 8,
      trainRows.length >= 8
        ? `${trainRows.length} training rows meet the V1 minimum.`
        : `${trainRows.length} training rows are available; Baseline ML V1 requires at least 8.`
    ),
    readinessCheck(
      "MINIMUM_TEST_ROWS",
      "Minimum evaluation coverage",
      testRows.length >= 3,
      testRows.length >= 3
        ? `${testRows.length} held-out rows meet the V1 minimum.`
        : `${testRows.length} held-out rows are available; Baseline ML V1 requires at least 3.`
    ),
    readinessCheck(
      "FINITE_FEATURE_MATRIX",
      "Deterministic feature matrix",
      consistentFeatures,
      consistentFeatures
        ? `${vectors[0]?.names.length || 0} finite, versioned features can be reconstructed from every included row.`
        : "At least one included row cannot be converted into the versioned feature profile."
    )
  ];

  if (snapshot.target === "yield-percent") {
    const numericTargets = [...trainTargets, ...testTargets].every(
      (value) => Number.isFinite(Number(value))
    );
    checks.push(
      readinessCheck(
        "NUMERIC_TARGET",
        "Numeric yield target",
        numericTargets,
        numericTargets ? "Every included target is a finite yield value." : "At least one included yield target is not numeric."
      ),
      readinessCheck(
        "TARGET_VARIATION",
        "Training target variation",
        new Set(trainTargets.map((value) => Number(value))).size >= 2,
        new Set(trainTargets.map((value) => Number(value))).size >= 2
          ? "The training partition contains more than one yield value."
          : "The training partition needs at least two distinct yield values."
      )
    );
  } else if (snapshot.target === "outcome") {
    const trainingCounts = classCounts(trainTargets);
    const trainingClasses = new Set(Object.keys(trainingCounts));
    const unseenTestClasses = [...new Set(testTargets.map(String))]
      .filter((label) => !trainingClasses.has(label));
    checks.push(
      readinessCheck(
        "MULTIPLE_CLASSES",
        "Multiple training classes",
        trainingClasses.size >= 2,
        trainingClasses.size >= 2
          ? `${trainingClasses.size} outcome classes are represented in training.`
          : "Outcome classification requires at least two training classes."
      ),
      readinessCheck(
        "CLASS_COVERAGE",
        "Training class coverage",
        trainingClasses.size >= 2 && Object.values(trainingCounts).every((count) => count >= 2),
        Object.entries(trainingCounts).map(([label, count]) => `${label}: ${count}`).join(" | ")
          || "No training classes are available."
      ),
      readinessCheck(
        "NO_UNSEEN_TEST_CLASSES",
        "Held-out classes seen in training",
        unseenTestClasses.length === 0,
        unseenTestClasses.length
          ? `Held-out classes absent from training: ${unseenTestClasses.join(", ")}.`
          : "Every held-out class is represented in training."
      )
    );
  } else {
    checks.push(readinessCheck(
      "SUPPORTED_TARGET",
      "Supported prediction target",
      false,
      "Baseline ML V1 supports yield-percent and outcome snapshots only."
    ));
  }

  const blockers = checks.filter((check) => !check.passed);
  const warnings = [];
  if (testRows.length > 0 && testRows.length < 10) {
    warnings.push({
      code: "SMALL_TEST_SET",
      message: "The held-out set has fewer than 10 rows, so metric uncertainty will be wide."
    });
  }
  if (snapshot.target === "outcome" && trainRows.length) {
    const counts = Object.values(classCounts(trainTargets));
    const imbalance = Math.max(...counts) / Math.max(1, Math.min(...counts));
    if (imbalance >= 3) {
      warnings.push({
        code: "CLASS_IMBALANCE",
        message: "Training classes are imbalanced by at least 3:1; inspect per-class metrics."
      });
    }
  }

  return {
    ready: blockers.length === 0,
    snapshotId: snapshot.id,
    snapshotName: snapshot.name,
    target: snapshot.target,
    algorithm: snapshot.target === "yield-percent"
      ? "ridge-regression"
      : "multinomial-logistic-regression",
    algorithmVersion: BASELINE_ALGORITHM_VERSIONS[
      snapshot.target === "yield-percent" ? "ridge-regression" : "multinomial-logistic-regression"
    ],
    featureProfile: BASELINE_FEATURE_PROFILE,
    evaluationProtocol: BASELINE_EVALUATION_PROTOCOL,
    checks,
    blockers,
    warnings,
    counts: {
      train: trainRows.length,
      test: testRows.length,
      features: vectors[0]?.names.length || 0
    }
  };
}

function fitScaler(matrix) {
  const featureCount = matrix[0]?.length || 0;
  const means = Array.from({ length: featureCount }, (_, index) => mean(
    matrix.map((row) => row[index])
  ));
  const scales = means.map((average, index) => {
    const scale = standardDeviation(matrix.map((row) => row[index]), average);
    return scale > 1e-12 ? scale : 1;
  });
  return {
    means,
    scales,
    transform: (row) => row.map((value, index) => (value - means[index]) / scales[index])
  };
}

function fitRidge(matrix, targets, configuration) {
  const scaler = fitScaler(matrix);
  const transformed = matrix.map(scaler.transform);
  const targetMean = mean(targets);
  const targetScaleRaw = standardDeviation(targets, targetMean);
  const targetScale = targetScaleRaw > 1e-12 ? targetScaleRaw : 1;
  const normalizedTargets = targets.map((value) => (value - targetMean) / targetScale);
  const random = seededRandom(configuration.randomSeed);
  const weights = Array.from(
    { length: transformed[0].length },
    () => (random() - 0.5) * 0.002
  );
  let intercept = 0;
  const iterations = 2500;
  const learningRate = 0.03;
  const regularization = configuration.regularization;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const weightGradients = Array(weights.length).fill(0);
    let interceptGradient = 0;
    for (let rowIndex = 0; rowIndex < transformed.length; rowIndex += 1) {
      const prediction = intercept + transformed[rowIndex].reduce(
        (sum, value, index) => sum + value * weights[index],
        0
      );
      const error = prediction - normalizedTargets[rowIndex];
      interceptGradient += error;
      for (let index = 0; index < weights.length; index += 1) {
        weightGradients[index] += error * transformed[rowIndex][index];
      }
    }
    intercept -= learningRate * interceptGradient / transformed.length;
    for (let index = 0; index < weights.length; index += 1) {
      const gradient = weightGradients[index] / transformed.length
        + regularization * weights[index] / transformed.length;
      weights[index] -= learningRate * gradient;
    }
  }
  return {
    predict(row) {
      const normalized = intercept + scaler.transform(row).reduce(
        (sum, value, index) => sum + value * weights[index],
        0
      );
      return targetMean + normalized * targetScale;
    },
    artifact: {
      intercept: round(intercept),
      coefficients: weights.map(round),
      standardization: {
        means: scaler.means.map(round),
        scales: scaler.scales.map(round)
      },
      targetTransform: { mean: round(targetMean), scale: round(targetScale) },
      iterations,
      learningRate,
      regularization
    }
  };
}

function softmax(logits) {
  const maximum = Math.max(...logits);
  const exponents = logits.map((value) => Math.exp(value - maximum));
  const total = exponents.reduce((sum, value) => sum + value, 0);
  return exponents.map((value) => value / total);
}

function fitLogistic(matrix, targets, configuration) {
  const scaler = fitScaler(matrix);
  const transformed = matrix.map(scaler.transform);
  const classes = [...new Set(targets.map(String))].sort();
  const classIndexes = new Map(classes.map((label, index) => [label, index]));
  const random = seededRandom(configuration.randomSeed);
  const weights = classes.map(() => Array.from(
    { length: transformed[0].length },
    () => (random() - 0.5) * 0.002
  ));
  const intercepts = classes.map(() => 0);
  const iterations = 3000;
  const learningRate = 0.04;
  const regularization = configuration.regularization;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const weightGradients = weights.map((row) => row.map(() => 0));
    const interceptGradients = classes.map(() => 0);
    for (let rowIndex = 0; rowIndex < transformed.length; rowIndex += 1) {
      const probabilities = softmax(classes.map((_, classIndex) => (
        intercepts[classIndex] + transformed[rowIndex].reduce(
          (sum, value, featureIndex) => sum + value * weights[classIndex][featureIndex],
          0
        )
      )));
      const targetIndex = classIndexes.get(String(targets[rowIndex]));
      for (let classIndex = 0; classIndex < classes.length; classIndex += 1) {
        const error = probabilities[classIndex] - (classIndex === targetIndex ? 1 : 0);
        interceptGradients[classIndex] += error;
        for (let featureIndex = 0; featureIndex < transformed[rowIndex].length; featureIndex += 1) {
          weightGradients[classIndex][featureIndex] += error * transformed[rowIndex][featureIndex];
        }
      }
    }
    for (let classIndex = 0; classIndex < classes.length; classIndex += 1) {
      intercepts[classIndex] -= learningRate * interceptGradients[classIndex] / transformed.length;
      for (let featureIndex = 0; featureIndex < weights[classIndex].length; featureIndex += 1) {
        const gradient = weightGradients[classIndex][featureIndex] / transformed.length
          + regularization * weights[classIndex][featureIndex] / transformed.length;
        weights[classIndex][featureIndex] -= learningRate * gradient;
      }
    }
  }
  return {
    predict(row) {
      const transformedRow = scaler.transform(row);
      const probabilities = softmax(classes.map((_, classIndex) => (
        intercepts[classIndex] + transformedRow.reduce(
          (sum, value, featureIndex) => sum + value * weights[classIndex][featureIndex],
          0
        )
      )));
      const best = probabilities.reduce(
        (bestIndex, value, index) => value > probabilities[bestIndex] ? index : bestIndex,
        0
      );
      return {
        label: classes[best],
        probabilities: Object.fromEntries(classes.map((label, index) => [label, probabilities[index]]))
      };
    },
    artifact: {
      classes,
      intercepts: intercepts.map(round),
      coefficients: weights.map((values, classIndex) => ({
        classLabel: classes[classIndex],
        values: values.map(round)
      })),
      standardization: {
        means: scaler.means.map(round),
        scales: scaler.scales.map(round)
      },
      iterations,
      learningRate,
      regularization
    }
  };
}

function regressionMetrics(actual, predicted) {
  const errors = actual.map((value, index) => predicted[index] - value);
  const average = mean(actual);
  const totalSquares = actual.reduce((sum, value) => sum + (value - average) ** 2, 0);
  const residualSquares = errors.reduce((sum, value) => sum + value ** 2, 0);
  return {
    rowCount: actual.length,
    mae: round(mean(errors.map(Math.abs))),
    rmse: round(Math.sqrt(mean(errors.map((value) => value ** 2)))),
    r2: totalSquares > 1e-12 ? round(1 - residualSquares / totalSquares) : null
  };
}

function classificationMetrics(actual, predictions, probabilities, classes) {
  const confusionMatrix = Object.fromEntries(classes.map((actualLabel) => [
    actualLabel,
    Object.fromEntries(classes.map((predictedLabel) => [predictedLabel, 0]))
  ]));
  let correct = 0;
  let logLoss = 0;
  actual.forEach((labelValue, index) => {
    const label = String(labelValue);
    const predicted = String(predictions[index]);
    if (label === predicted) correct += 1;
    confusionMatrix[label][predicted] += 1;
    const probability = Math.max(1e-12, Math.min(1 - 1e-12, probabilities[index][label] || 0));
    logLoss -= Math.log(probability);
  });
  const perClass = Object.fromEntries(classes.map((label) => {
    const truePositive = confusionMatrix[label][label];
    const falsePositive = classes.reduce(
      (sum, actualLabel) => sum + (actualLabel === label ? 0 : confusionMatrix[actualLabel][label]),
      0
    );
    const falseNegative = classes.reduce(
      (sum, predictedLabel) => sum + (predictedLabel === label ? 0 : confusionMatrix[label][predictedLabel]),
      0
    );
    const precision = truePositive + falsePositive ? truePositive / (truePositive + falsePositive) : 0;
    const recall = truePositive + falseNegative ? truePositive / (truePositive + falseNegative) : 0;
    return [label, {
      support: actual.filter((value) => String(value) === label).length,
      precision: round(precision),
      recall: round(recall),
      f1: round(precision + recall ? 2 * precision * recall / (precision + recall) : 0)
    }];
  }));
  return {
    rowCount: actual.length,
    accuracy: round(correct / actual.length),
    macroF1: round(mean(Object.values(perClass).map((metrics) => metrics.f1))),
    logLoss: round(logLoss / actual.length),
    perClass,
    confusionMatrix
  };
}

function percentile(values, probability) {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(probability * sorted.length)));
  return round(sorted[index]);
}

function bootstrapIntervals(actual, predictions, metricBuilder, metricNames, seed) {
  const random = seededRandom(seed);
  const samples = 400;
  const values = Object.fromEntries(metricNames.map((name) => [name, []]));
  for (let sample = 0; sample < samples; sample += 1) {
    const indexes = Array.from(
      { length: actual.length },
      () => Math.floor(random() * actual.length)
    );
    const sampledMetrics = metricBuilder(indexes);
    for (const name of metricNames) {
      if (Number.isFinite(sampledMetrics[name])) values[name].push(sampledMetrics[name]);
    }
  }
  return {
    method: "deterministic-bootstrap",
    confidenceLevel: 0.95,
    samples,
    metrics: Object.fromEntries(metricNames.map((name) => [name, {
      lower: percentile(values[name], 0.025),
      upper: percentile(values[name], 0.975)
    }]))
  };
}

function rowPredictionBase(row) {
  return {
    datasetRowId: row.id,
    sourceReactionId: row.sourceReactionId,
    reactionRevisionNumber: row.reactionRevisionNumber,
    reactionTitle: row.reactionTitle,
    partition: row.partition,
    observed: row.targetValue
  };
}

export function trainBaselineModel(snapshot, configuration) {
  const readiness = assessBaselineModelReadiness(snapshot);
  if (!readiness.ready) {
    const error = new Error("The selected modeling snapshot is not ready for Baseline ML V1.");
    error.code = "BASELINE_ML_NOT_READY";
    error.details = readiness;
    throw error;
  }
  if (configuration.algorithm !== readiness.algorithm) {
    throw new Error(`The ${snapshot.target} target requires ${readiness.algorithm} in Baseline ML V1.`);
  }

  const trainRows = snapshot.rows.filter(
    (row) => row.eligibilityStatus === "included" && row.partition === "train"
  );
  const testRows = snapshot.rows.filter(
    (row) => row.eligibilityStatus === "included" && row.partition === "test"
  );
  const featureNames = vectorizeModelingRow(trainRows[0]).names;
  const trainMatrix = trainRows.map((row) => vectorizeModelingRow(row).values);
  const testMatrix = testRows.map((row) => vectorizeModelingRow(row).values);
  const trainTargets = trainRows.map((row) => row.targetValue);
  const testTargets = testRows.map((row) => row.targetValue);
  const parameters = {
    regularization: configuration.regularization,
    randomSeed: configuration.randomSeed
  };
  let metrics;
  let uncertainty;
  let artifact;
  let predictions;

  if (snapshot.target === "yield-percent") {
    const numericTrainTargets = trainTargets.map(Number);
    const numericTestTargets = testTargets.map(Number);
    const model = fitRidge(trainMatrix, numericTrainTargets, configuration);
    const trainPredictions = trainMatrix.map(model.predict);
    const testPredictions = testMatrix.map(model.predict);
    const comparatorValue = mean(numericTrainTargets);
    metrics = {
      model: {
        train: regressionMetrics(numericTrainTargets, trainPredictions),
        test: regressionMetrics(numericTestTargets, testPredictions)
      },
      comparator: {
        type: "training-mean",
        value: round(comparatorValue),
        train: regressionMetrics(numericTrainTargets, numericTrainTargets.map(() => comparatorValue)),
        test: regressionMetrics(numericTestTargets, numericTestTargets.map(() => comparatorValue))
      }
    };
    uncertainty = bootstrapIntervals(
      numericTestTargets,
      testPredictions,
      (indexes) => regressionMetrics(
        indexes.map((index) => numericTestTargets[index]),
        indexes.map((index) => testPredictions[index])
      ),
      ["mae", "rmse", "r2"],
      configuration.randomSeed + 101
    );
    artifact = {
      ...model.artifact,
      type: "linear-model",
      featureNames,
      coefficients: featureNames.map((feature, index) => ({
        feature,
        value: model.artifact.coefficients[index]
      }))
    };
    predictions = [
      ...trainRows.map((row, index) => ({
        ...rowPredictionBase(row),
        predicted: round(trainPredictions[index]),
        residual: round(trainPredictions[index] - numericTrainTargets[index])
      })),
      ...testRows.map((row, index) => ({
        ...rowPredictionBase(row),
        predicted: round(testPredictions[index]),
        residual: round(testPredictions[index] - numericTestTargets[index])
      }))
    ];
  } else {
    const stringTrainTargets = trainTargets.map(String);
    const stringTestTargets = testTargets.map(String);
    const model = fitLogistic(trainMatrix, stringTrainTargets, configuration);
    const trainOutputs = trainMatrix.map(model.predict);
    const testOutputs = testMatrix.map(model.predict);
    const classes = model.artifact.classes;
    const counts = classCounts(stringTrainTargets);
    const majorityClass = Object.entries(counts).sort((left, right) => (
      right[1] - left[1] || left[0].localeCompare(right[0])
    ))[0][0];
    const majorityProbabilities = Object.fromEntries(classes.map((label) => [
      label,
      counts[label] / stringTrainTargets.length
    ]));
    metrics = {
      model: {
        train: classificationMetrics(
          stringTrainTargets,
          trainOutputs.map((output) => output.label),
          trainOutputs.map((output) => output.probabilities),
          classes
        ),
        test: classificationMetrics(
          stringTestTargets,
          testOutputs.map((output) => output.label),
          testOutputs.map((output) => output.probabilities),
          classes
        )
      },
      comparator: {
        type: "training-majority-class",
        value: majorityClass,
        train: classificationMetrics(
          stringTrainTargets,
          stringTrainTargets.map(() => majorityClass),
          stringTrainTargets.map(() => majorityProbabilities),
          classes
        ),
        test: classificationMetrics(
          stringTestTargets,
          stringTestTargets.map(() => majorityClass),
          stringTestTargets.map(() => majorityProbabilities),
          classes
        )
      }
    };
    uncertainty = bootstrapIntervals(
      stringTestTargets,
      testOutputs.map((output) => output.label),
      (indexes) => classificationMetrics(
        indexes.map((index) => stringTestTargets[index]),
        indexes.map((index) => testOutputs[index].label),
        indexes.map((index) => testOutputs[index].probabilities),
        classes
      ),
      ["accuracy", "macroF1"],
      configuration.randomSeed + 101
    );
    artifact = {
      ...model.artifact,
      type: "multiclass-linear-model",
      featureNames,
      coefficients: model.artifact.coefficients.map((entry) => ({
        classLabel: entry.classLabel,
        values: featureNames.map((feature, index) => ({ feature, value: entry.values[index] }))
      }))
    };
    predictions = [
      ...trainRows.map((row, index) => ({
        ...rowPredictionBase(row),
        predicted: trainOutputs[index].label,
        probabilities: Object.fromEntries(Object.entries(trainOutputs[index].probabilities).map(
          ([label, value]) => [label, round(value)]
        ))
      })),
      ...testRows.map((row, index) => ({
        ...rowPredictionBase(row),
        predicted: testOutputs[index].label,
        probabilities: Object.fromEntries(Object.entries(testOutputs[index].probabilities).map(
          ([label, value]) => [label, round(value)]
        ))
      }))
    ];
  }

  const diagnostics = {
    warnings: readiness.warnings,
    comparatorImprovement: snapshot.target === "yield-percent"
      ? {
          metric: "mae",
          value: round(metrics.comparator.test.mae - metrics.model.test.mae),
          interpretation: metrics.model.test.mae < metrics.comparator.test.mae
            ? "The model improves on the training-mean comparator on the held-out partition."
            : "The model does not improve on the training-mean comparator on the held-out partition."
        }
      : {
          metric: "accuracy",
          value: round(metrics.model.test.accuracy - metrics.comparator.test.accuracy),
          interpretation: metrics.model.test.accuracy > metrics.comparator.test.accuracy
            ? "The model improves on the majority-class comparator on the held-out partition."
            : "The model does not improve on the majority-class comparator on the held-out partition."
        }
  };

  return {
    snapshotId: snapshot.id,
    target: snapshot.target,
    algorithm: configuration.algorithm,
    algorithmVersion: BASELINE_ALGORITHM_VERSIONS[configuration.algorithm],
    featureProfile: BASELINE_FEATURE_PROFILE,
    evaluationProtocol: BASELINE_EVALUATION_PROTOCOL,
    randomSeed: configuration.randomSeed,
    parameters,
    readiness,
    metrics,
    uncertainty,
    diagnostics,
    artifact,
    predictions
  };
}

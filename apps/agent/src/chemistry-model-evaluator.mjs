import crypto from "node:crypto";

export const CHEMISTRY_MODEL_EVALUATOR_VERSION = "chemistry-model-held-out-evaluator-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function uniqueStructures(values, field) {
  if (!Array.isArray(values) || !values.length || values.length > 100) throw new Error(`${field} is invalid`);
  const normalized = values.map((value) => String(value || "").trim());
  if (normalized.some((value) => !value) || new Set(normalized).size !== normalized.length) throw new Error(`${field} is invalid`);
  return normalized.sort();
}

export function defineChemistryModelEvaluationCase(input = {}) {
  const body = {
    evaluatorVersion: CHEMISTRY_MODEL_EVALUATOR_VERSION,
    runId: String(input.runId || "").trim(),
    projectId: String(input.projectId || "").trim(),
    profileId: String(input.profileId || "").trim(),
    profileVersion: Number(input.profileVersion),
    profileHash: String(input.profileHash || "").trim(),
    split: input.split,
    reactants: uniqueStructures(input.reactants, "reactants"),
    reagents: Array.isArray(input.reagents) && input.reagents.length
      ? uniqueStructures(input.reagents, "reagents")
      : [],
    expectedProductSmiles: uniqueStructures(input.expectedProductSmiles, "expectedProductSmiles")
  };
  if (!body.runId || !body.projectId || !body.profileId || !Number.isInteger(body.profileVersion)
    || !/^sha256:/.test(body.profileHash) || !["calibration", "held-out"].includes(body.split)) {
    throw new Error("Chemistry Model Evaluation Case binding is invalid");
  }
  return {
    ...body,
    inputHash: hash({ reactants: body.reactants, reagents: body.reagents }),
    caseHash: hash(body)
  };
}

export function evaluateChemistryModelPrediction({ caseDefinition, prediction }) {
  if (!caseDefinition?.caseHash || prediction?.profileId !== caseDefinition.profileId
    || prediction?.profileVersion !== caseDefinition.profileVersion
    || prediction?.profileHash !== caseDefinition.profileHash
    || prediction?.inputHash !== caseDefinition.inputHash) {
    throw new Error("Chemistry Model Evaluation binding drift");
  }
  const expected = new Set(caseDefinition.expectedProductSmiles);
  const predictions = prediction.predictions || [];
  const invalidPredictionCount = predictions.filter((item) => item.structureStatus !== "validated").length;
  const top1Correct = predictions[0]?.structureStatus === "validated"
    && expected.has(predictions[0].canonicalProductSmiles);
  const topKCorrect = predictions.some((item) => item.structureStatus === "validated"
    && expected.has(item.canonicalProductSmiles));
  const metrics = {
    top1Accuracy: top1Correct ? 1 : 0,
    topKAccuracy: topKCorrect ? 1 : 0,
    invalidPredictionCount,
    candidateCount: predictions.length
  };
  const result = {
    evaluatorVersion: CHEMISTRY_MODEL_EVALUATOR_VERSION,
    caseId: caseDefinition.id,
    predictionId: prediction.id,
    runId: caseDefinition.runId,
    projectId: caseDefinition.projectId,
    profileId: caseDefinition.profileId,
    profileVersion: caseDefinition.profileVersion,
    profileHash: caseDefinition.profileHash,
    split: caseDefinition.split,
    top1Correct,
    topKCorrect,
    invalidPredictionCount,
    metrics,
    status: topKCorrect && invalidPredictionCount === 0 ? "passed" : "failed",
    externalCalls: { chemistryModel: 1, generalModel: 0, tool: 0, worker: 0 }
  };
  return { ...result, runHash: hash(result) };
}

export function evaluateChemistryModelSet({ runs, minHeldOutCases = 2, minTop1Accuracy = 0, minTopKAccuracy = 1 }) {
  if (!Array.isArray(runs) || runs.length < minHeldOutCases || minHeldOutCases < 2) {
    throw new Error("Chemistry Model Evaluation Set requires at least two Runs");
  }
  if (new Set(runs.map((run) => run.id)).size !== runs.length
    || new Set(runs.map((run) => run.caseId)).size !== runs.length
    || new Set(runs.map((run) => run.profileHash)).size !== 1
    || runs.some((run) => run.split !== "held-out")) {
    throw new Error("Chemistry Model Evaluation Set bindings are invalid");
  }
  const top1Accuracy = runs.filter((run) => run.top1Correct).length / runs.length;
  const topKAccuracy = runs.filter((run) => run.topKCorrect).length / runs.length;
  const invalidPredictionCount = runs.reduce((sum, run) => sum + Number(run.invalidPredictionCount || 0), 0);
  const thresholds = { minHeldOutCases, minTop1Accuracy, minTopKAccuracy, maxInvalidPredictions: 0 };
  const result = {
    evaluatorVersion: CHEMISTRY_MODEL_EVALUATOR_VERSION,
    profileId: runs[0].profileId,
    profileVersion: runs[0].profileVersion,
    profileHash: runs[0].profileHash,
    evaluationRunIds: runs.map((run) => run.id),
    heldOutCaseCount: runs.length,
    top1Accuracy,
    topKAccuracy,
    invalidPredictionCount,
    thresholds,
    status: top1Accuracy >= minTop1Accuracy
      && topKAccuracy >= minTopKAccuracy
      && invalidPredictionCount === 0
      ? "passed"
      : "failed"
  };
  return { ...result, setHash: hash(result) };
}

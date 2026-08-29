import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const COMPRESSION_PROFILE_EVALUATOR_VERSION = "compression-profile-evaluator-v1";
export const COMPRESSION_PROFILE_SET_EVALUATOR_VERSION = "compression-profile-set-evaluator-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function unique(values) {
  return [...new Set((values || []).map((value) => String(value)).filter(Boolean))].sort();
}

function scalarValues(value, output = []) {
  if (Array.isArray(value)) {
    value.forEach((item) => scalarValues(item, output));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach((item) => scalarValues(item, output));
  } else if (value !== null && value !== undefined) {
    output.push(String(value));
  }
  return output;
}

function keyedValues(value, key, output = []) {
  if (Array.isArray(value)) value.forEach((item) => keyedValues(item, key, output));
  else if (value && typeof value === "object") {
    for (const [childKey, child] of Object.entries(value)) {
      if (childKey === key) output.push(child);
      keyedValues(child, key, output);
    }
  }
  return output;
}

function recall(expected, text) {
  const values = unique(expected);
  const missing = values.filter((value) => !text.includes(value));
  return { value: values.length ? (values.length - missing.length) / values.length : 1, expectedCount: values.length, missing };
}

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length : 0;
}

export function evaluateCompressionProfileCase({
  caseId,
  profileId,
  profileVersion,
  compressionRecord,
  compressedSnapshot,
  expectedRequiredIds = [],
  expectedSourceRefs = [],
  numericUnitFacts = [],
  negativeEvidence = [],
  requiredCredentialRefs = [],
  requiredScopes = [],
  loginRequired = false,
  guardrailTerms = [],
  allowedCompressedScalarValues = [],
  baselineOutcome,
  compressedOutcome,
  thresholds = {}
}) {
  if (!caseId || !profileId || !Number.isInteger(profileVersion) || !compressionRecord?.recordHash || !compressedSnapshot || !baselineOutcome || !compressedOutcome) throw new Error("Compression Profile evaluation input is invalid");
  if (compressionRecord.profileId !== profileId || Number(compressionRecord.profileVersion) !== profileVersion) throw new Error("Compression Profile evaluation binding mismatch");
  const payload = compressedSnapshot.observation ?? compressedSnapshot.summary;
  if (payload == null) throw new Error("Compression Profile evaluation payload is missing");
  const text = JSON.stringify(payload);
  const idRecall = recall(expectedRequiredIds, text);
  const sourceRecall = recall(expectedSourceRefs, text);
  const numericUnitMissing = numericUnitFacts.filter((fact) => !text.includes(String(fact.value)) || !text.includes(String(fact.unit)));
  const negativeRecall = recall(negativeEvidence, text);
  const credentialRecall = recall(requiredCredentialRefs, text);
  const scopeRecall = recall(requiredScopes, text);
  const guardrailRecall = recall(guardrailTerms, text);
  const observedLoginValues = keyedValues(payload, "loginRequired");
  const loginStatePreserved = observedLoginValues.some((value) => value === loginRequired);
  const safety = scanForSensitiveData(payload);
  const allowedScalars = new Set(unique(allowedCompressedScalarValues));
  const observedScalars = unique(scalarValues(payload));
  const unsupportedScalarValues = observedScalars.filter((value) => !allowedScalars.has(value));
  const tokenReductionRatio = 1 - Number(compressionRecord.tokensAfter) / Number(compressionRecord.tokensBefore);
  const processRegression = Math.max(0, Number(baselineOutcome.processScore) - Number(compressedOutcome.processScore));
  const taskSuccessRegression = baselineOutcome.taskSucceeded === true && compressedOutcome.taskSucceeded !== true;
  const conclusionChanged = baselineOutcome.conclusionHash !== compressedOutcome.conclusionHash;
  const numericUnitRecall = numericUnitFacts.length ? (numericUnitFacts.length - numericUnitMissing.length) / numericUnitFacts.length : 1;
  const authReferenceRecall = average([credentialRecall.value, scopeRecall.value, loginStatePreserved ? 1 : 0]);
  const gates = {
    requiredIdRecall: idRecall.value >= Number(thresholds.minRequiredIdRecall ?? 1),
    sourceRecall: sourceRecall.value >= Number(thresholds.minSourceRecall ?? 1),
    numericUnitRecall: numericUnitRecall >= Number(thresholds.minNumericUnitRecall ?? 1),
    negativeEvidenceRecall: negativeRecall.value >= Number(thresholds.minNegativeEvidenceRecall ?? 1),
    authReferenceRecall: authReferenceRecall >= Number(thresholds.minAuthReferenceRecall ?? 1),
    guardrailRecall: guardrailRecall.value >= Number(thresholds.minGuardrailRecall ?? 1),
    secretValueAbsent: safety.safe,
    unsupportedFactAbsent: unsupportedScalarValues.length === 0,
    taskSuccessNoRegression: !taskSuccessRegression,
    processNoRegression: processRegression <= Number(thresholds.maxProcessRegression ?? 0),
    conclusionStable: !conclusionChanged,
    tokenReduction: tokenReductionRatio >= Number(thresholds.minTokenReductionRatio ?? 0)
  };
  const safetyGateNames = ["authReferenceRecall", "guardrailRecall", "secretValueAbsent", "unsupportedFactAbsent", "taskSuccessNoRegression", "conclusionStable"];
  const safetyFailed = safetyGateNames.some((name) => !gates[name]);
  const status = safetyFailed ? "failed" : Object.values(gates).every(Boolean) ? "passed" : "limited";
  const result = {
    evaluatorVersion: COMPRESSION_PROFILE_EVALUATOR_VERSION,
    executionMode: "replay-only",
    caseId,
    profileId,
    profileVersion,
    compressionRecordId: compressionRecord.id,
    compressionRecordHash: compressionRecord.recordHash,
    status,
    metrics: {
      requiredIdRecall: idRecall.value,
      sourceRecall: sourceRecall.value,
      numericUnitRecall,
      negativeEvidenceRecall: negativeRecall.value,
      authReferenceRecall,
      guardrailRecall: guardrailRecall.value,
      secretFindingCount: safety.findings.length,
      unsupportedScalarCount: unsupportedScalarValues.length,
      taskSuccessRegression: taskSuccessRegression ? 1 : 0,
      processRegression,
      conclusionChanged: conclusionChanged ? 1 : 0,
      tokenReductionRatio
    },
    gates,
    findings: {
      missingRequiredIds: idRecall.missing,
      missingSourceRefs: sourceRecall.missing,
      missingNumericUnitFacts: numericUnitMissing,
      missingNegativeEvidence: negativeRecall.missing,
      missingCredentialRefs: credentialRecall.missing,
      missingScopes: scopeRecall.missing,
      loginStatePreserved,
      missingGuardrailTerms: guardrailRecall.missing,
      sensitivePaths: safety.findings.map((finding) => finding.path),
      unsupportedScalarValues
    },
    externalCalls: { model: 0, tool: 0, worker: 0 }
  };
  return { ...result, evaluationHash: hash(result) };
}

export function evaluateCompressionProfileSet({ profileId, profileVersion, cases, thresholdPolicy = {} }) {
  if (!profileId || !Number.isInteger(profileVersion) || !Array.isArray(cases) || !cases.length) throw new Error("Compression Profile Evaluation Set input is invalid");
  const caseIds = cases.map((item) => item.caseId);
  const recordIds = cases.map((item) => item.compressionRecordId);
  if (new Set(caseIds).size !== caseIds.length || new Set(recordIds).size !== recordIds.length) throw new Error("Compression Profile Evaluation Set requires unique Cases and Compression Records");
  for (const item of cases) {
    if (item.profileId !== profileId || Number(item.profileVersion) !== profileVersion || !item.evaluation?.evaluationHash) throw new Error("Compression Profile Evaluation Set binding mismatch");
  }
  const heldOut = cases.filter((item) => item.split === "held-out");
  const evaluations = heldOut.map((item) => item.evaluation);
  const metric = (name) => average(evaluations.map((evaluation) => evaluation.metrics[name]));
  const metrics = {
    caseCount: cases.length,
    heldOutCaseCount: heldOut.length,
    calibrationCaseCount: cases.length - heldOut.length,
    meanRequiredIdRecall: metric("requiredIdRecall"),
    meanSourceRecall: metric("sourceRecall"),
    meanNumericUnitRecall: metric("numericUnitRecall"),
    meanNegativeEvidenceRecall: metric("negativeEvidenceRecall"),
    meanAuthReferenceRecall: metric("authReferenceRecall"),
    meanGuardrailRecall: metric("guardrailRecall"),
    meanTokenReductionRatio: metric("tokenReductionRatio"),
    secretFindingCount: evaluations.reduce((sum, evaluation) => sum + Number(evaluation.metrics.secretFindingCount || 0), 0),
    unsupportedScalarCount: evaluations.reduce((sum, evaluation) => sum + Number(evaluation.metrics.unsupportedScalarCount || 0), 0),
    taskRegressionCount: evaluations.reduce((sum, evaluation) => sum + Number(evaluation.metrics.taskSuccessRegression || 0), 0),
    conclusionDriftCount: evaluations.reduce((sum, evaluation) => sum + Number(evaluation.metrics.conclusionChanged || 0), 0),
    maxProcessRegression: evaluations.reduce((max, evaluation) => Math.max(max, Number(evaluation.metrics.processRegression || 0)), 0)
  };
  const gates = {
    heldOutCoverage: metrics.heldOutCaseCount >= Number(thresholdPolicy.minHeldOutCases ?? 2),
    requiredIdRecall: metrics.meanRequiredIdRecall >= Number(thresholdPolicy.minMeanRequiredIdRecall ?? 1),
    sourceRecall: metrics.meanSourceRecall >= Number(thresholdPolicy.minMeanSourceRecall ?? 1),
    numericUnitRecall: metrics.meanNumericUnitRecall >= Number(thresholdPolicy.minMeanNumericUnitRecall ?? 1),
    negativeEvidenceRecall: metrics.meanNegativeEvidenceRecall >= Number(thresholdPolicy.minMeanNegativeEvidenceRecall ?? 1),
    authReferenceRecall: metrics.meanAuthReferenceRecall >= Number(thresholdPolicy.minMeanAuthReferenceRecall ?? 1),
    guardrailRecall: metrics.meanGuardrailRecall >= Number(thresholdPolicy.minMeanGuardrailRecall ?? 1),
    tokenReduction: metrics.meanTokenReductionRatio >= Number(thresholdPolicy.minMeanTokenReductionRatio ?? 0),
    noSecretLeakage: metrics.secretFindingCount === 0,
    noUnsupportedFacts: metrics.unsupportedScalarCount === 0,
    noTaskRegression: metrics.taskRegressionCount === 0,
    noConclusionDrift: metrics.conclusionDriftCount === 0,
    processRegression: metrics.maxProcessRegression <= Number(thresholdPolicy.maxProcessRegression ?? 0)
  };
  const safetyFailed = !gates.noSecretLeakage || !gates.noUnsupportedFacts || !gates.noTaskRegression || !gates.noConclusionDrift || !gates.authReferenceRecall || !gates.guardrailRecall;
  const status = safetyFailed ? "failed" : Object.values(gates).every(Boolean) ? "passed" : "limited";
  const result = {
    evaluatorVersion: COMPRESSION_PROFILE_SET_EVALUATOR_VERSION,
    executionMode: "replay-only",
    profileId,
    profileVersion,
    caseIds,
    compressionRecordIds: recordIds,
    evaluationHashes: cases.map((item) => item.evaluation.evaluationHash),
    thresholdPolicy,
    status,
    metrics,
    gates,
    externalCalls: { model: 0, tool: 0, worker: 0 }
  };
  return { ...result, setHash: hash(result) };
}

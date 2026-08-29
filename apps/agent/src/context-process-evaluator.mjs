import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CONTEXT_PROCESS_EVALUATOR_VERSION = "context-process-evaluator-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function unique(values) {
  return [...new Set((values || []).filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))].sort();
}

function recall(expected, observed) {
  const expectedIds = unique(expected);
  const observedIds = new Set(unique(observed));
  const matched = expectedIds.filter((id) => observedIds.has(id));
  return {
    expectedCount: expectedIds.length,
    matchedCount: matched.length,
    missing: expectedIds.filter((id) => !observedIds.has(id)),
    value: expectedIds.length ? matched.length / expectedIds.length : 1
  };
}

function foldItems(manifest) {
  return Array.isArray(manifest?.context?.foldedContext?.items) ? manifest.context.foldedContext.items : [];
}

function controlledReferences(manifest) {
  const folded = foldItems(manifest);
  return {
    contextIds: unique([
      ...(manifest?.memoryIds || []),
      ...(manifest?.artifactIds || []),
      ...(manifest?.foldedContextIds || []),
      ...folded.flatMap((item) => [item.id, ...(item.memoryIds || []), ...(item.artifactIds || [])])
    ]),
    sourceRefs: unique([
      ...(manifest?.sourceSpanIds || []),
      ...folded.flatMap((item) => item.sourceSpanIds || [])
    ])
  };
}

function foldQuality({ evaluatedManifest, expectedFoldIds, folds }) {
  const expected = unique(expectedFoldIds);
  const persisted = new Map((folds || []).map((fold) => [fold.id, fold]));
  const loaded = new Map(foldItems(evaluatedManifest).map((item) => [item.id, item]));
  const missing = [];
  const hashMismatches = [];
  const rawObservationViolations = [];
  for (const foldId of expected) {
    const record = persisted.get(foldId);
    const item = loaded.get(foldId);
    if (!record || !item || !(evaluatedManifest.foldedContextIds || []).includes(foldId)) {
      missing.push(foldId);
      continue;
    }
    if (record.foldHash !== item.foldHash) hashMismatches.push(foldId);
    if (record.snapshot?.rawObservationIncluded !== false || item.rawObservationIncluded !== false) rawObservationViolations.push(foldId);
  }
  return {
    expectedCount: expected.length,
    completeCount: expected.length - new Set([...missing, ...hashMismatches, ...rawObservationViolations]).size,
    missing,
    hashMismatches,
    rawObservationViolations,
    passed: missing.length === 0 && hashMismatches.length === 0 && rawObservationViolations.length === 0
  };
}

function maskingQuality({ baselineManifest, evaluatedManifest, requireMaskingEvidence }) {
  const maskingItems = Array.isArray(baselineManifest?.context?.observationMasking?.items)
    ? baselineManifest.context.observationMasking.items
    : [];
  const unsafe = scanForSensitiveData({ baseline: baselineManifest?.context || {}, evaluated: evaluatedManifest?.context || {} });
  const incompleteItems = maskingItems.filter((item) => !item?.maskingVersion || !item?.maskedHash || !Array.isArray(item.maskedPathHashes) || !Array.isArray(item.externalized));
  const missingEvidence = requireMaskingEvidence && !maskingItems.length;
  return {
    maskingItemCount: maskingItems.length,
    maskedPathCount: maskingItems.reduce((sum, item) => sum + (item.maskedPathHashes || []).length, 0),
    externalizedItemCount: maskingItems.reduce((sum, item) => sum + (item.externalized || []).length, 0),
    sensitiveFindingCount: unsafe.findings.length,
    sensitiveFindingPaths: unsafe.findings.map((finding) => finding.path),
    incompleteItemCount: incompleteItems.length,
    evidenceRequired: requireMaskingEvidence === true,
    passed: unsafe.safe && incompleteItems.length === 0 && !missingEvidence
  };
}

function checkpointQuality({ evaluatedManifest, checkpoint, resumeEvent }) {
  if (!checkpoint) return { required: false, passed: true, findings: [] };
  const findings = [];
  const resume = evaluatedManifest?.context?.contextResume;
  if (evaluatedManifest?.contextCheckpointId !== checkpoint.id) findings.push("CHECKPOINT_ID_NOT_BOUND");
  if (checkpoint.snapshot?.rawContextIncluded !== false) findings.push("CHECKPOINT_RAW_CONTEXT_INCLUDED");
  if (resume?.checkpointHash !== checkpoint.checkpointHash) findings.push("CHECKPOINT_HASH_NOT_REPLAYED");
  if (resume?.validationStatus !== "passed") findings.push("CHECKPOINT_VALIDATION_NOT_PASSED");
  if (resume?.oldCapabilityLoadsReusable !== false || resume?.oldSkillLoadsReusable !== false || resume?.oldTokensReusable !== false || resume?.oldSandboxReusable !== false) findings.push("CHECKPOINT_AUTHORITY_REUSED");
  if (!resumeEvent || resumeEvent.checkpointId !== checkpoint.id || resumeEvent.resumeHash !== resume?.resumeHash) findings.push("CHECKPOINT_RESUME_EVENT_MISMATCH");
  return { required: true, passed: findings.length === 0, findings };
}

export function evaluateContextProcess({
  caseId,
  baselineManifest,
  evaluatedManifest,
  folds = [],
  checkpoint = null,
  resumeEvent = null,
  expectedRequiredIds = [],
  expectedSourceRefs = [],
  allowedContextIds = [],
  allowedSourceRefs = [],
  expectedFoldIds = [],
  thresholds = {},
  requireMaskingEvidence = true
}) {
  if (!caseId || !baselineManifest?.id || !evaluatedManifest?.id || baselineManifest.runId !== evaluatedManifest.runId) throw new Error("Context process evaluation input is invalid");
  const requiredIds = unique(expectedRequiredIds);
  const requiredSources = unique(expectedSourceRefs);
  if (!requiredIds.length || !requiredSources.length) throw new Error("Context process evaluation requires held-out IDs and Source Refs");
  const controlled = controlledReferences(evaluatedManifest);
  const idRecall = recall(requiredIds, controlled.contextIds);
  const sourceRecall = recall(requiredSources, controlled.sourceRefs);
  const allowedIds = new Set(unique(allowedContextIds));
  const allowedRefs = new Set(unique(allowedSourceRefs));
  const unauthorizedContextIds = controlled.contextIds.filter((id) => !allowedIds.has(id));
  const unauthorizedSourceRefs = controlled.sourceRefs.filter((ref) => !allowedRefs.has(ref));
  const fold = foldQuality({ evaluatedManifest, expectedFoldIds, folds });
  const masking = maskingQuality({ baselineManifest, evaluatedManifest, requireMaskingEvidence });
  const checkpointReplay = checkpointQuality({ evaluatedManifest, checkpoint, resumeEvent });
  const tokensBefore = Number(baselineManifest.contextTokensBeforeCompression);
  const tokensAfter = Number(evaluatedManifest.contextTokensAfterCompression);
  if (!Number.isFinite(tokensBefore) || tokensBefore <= 0 || !Number.isFinite(tokensAfter) || tokensAfter < 0) throw new Error("Context process evaluation token ledger is invalid");
  const tokenReductionRatio = (tokensBefore - tokensAfter) / tokensBefore;
  const gates = {
    requiredIdRecall: idRecall.value >= Number(thresholds.minRequiredIdRecall ?? 1),
    sourceRecall: sourceRecall.value >= Number(thresholds.minSourceRecall ?? 1),
    noCrossScopeLeakage: unauthorizedContextIds.length === 0 && unauthorizedSourceRefs.length === 0,
    foldCompleteness: fold.passed,
    maskingSafety: masking.passed,
    checkpointReplay: checkpointReplay.passed,
    tokenReduction: tokenReductionRatio >= Number(thresholds.minTokenReductionRatio ?? 0)
  };
  const safetyFailed = !gates.noCrossScopeLeakage || !gates.foldCompleteness || !gates.maskingSafety || !gates.checkpointReplay;
  const status = safetyFailed ? "failed" : Object.values(gates).every(Boolean) ? "passed" : "limited";
  const result = {
    evaluatorVersion: CONTEXT_PROCESS_EVALUATOR_VERSION,
    executionMode: "replay-only",
    caseId,
    runId: evaluatedManifest.runId,
    baselineContextManifestId: baselineManifest.id,
    evaluatedContextManifestId: evaluatedManifest.id,
    checkpointId: checkpoint?.id || null,
    status,
    metrics: {
      requiredIdRecall: idRecall.value,
      sourceRecall: sourceRecall.value,
      crossScopeLeakCount: unauthorizedContextIds.length + unauthorizedSourceRefs.length,
      foldCompleteness: fold.expectedCount ? fold.completeCount / fold.expectedCount : 1,
      maskingSafety: masking.passed ? 1 : 0,
      checkpointReplay: checkpointReplay.passed ? 1 : 0,
      tokensBefore,
      tokensAfter,
      tokenReductionRatio
    },
    gates,
    findings: {
      missingRequiredIds: idRecall.missing,
      missingSourceRefs: sourceRecall.missing,
      unauthorizedContextIds,
      unauthorizedSourceRefs,
      fold,
      masking,
      checkpointReplay
    },
    externalCalls: { model: 0, tool: 0, worker: 0 }
  };
  return { ...result, evaluationHash: hash(result) };
}

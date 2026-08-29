import crypto from "node:crypto";

export const CONTEXT_CHECKPOINT_VERSION = "context-checkpoint-v1";
export const CONTEXT_RESUME_VERSION = "context-resume-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function unique(values) {
  return [...new Set((values || []).filter(Boolean))].sort();
}

export function buildContextCheckpoint({ run, manifest, folds = [], preservationContractHash = null, nextGoal }) {
  if (!run?.id || !manifest?.id || manifest.runId !== run.id || !manifest.contextHash || !String(nextGoal || "").trim()) throw new Error("Context Checkpoint input is invalid");
  const foldBindings = folds.filter((fold) => manifest.foldedContextIds.includes(fold.id)).map((fold) => ({ id: fold.id, foldHash: fold.foldHash })).sort((left, right) => left.id.localeCompare(right.id));
  const snapshot = {
    checkpointVersion: CONTEXT_CHECKPOINT_VERSION,
    runId: run.id,
    runStateVersion: Number(run.stateVersion),
    runStatus: run.status,
    workflowProtocolId: run.workflowProtocolId,
    workflowProtocolVersion: Number(run.workflowProtocolVersion),
    contextManifestId: manifest.id,
    contextHash: manifest.contextHash,
    foldedContextIds: foldBindings.map((fold) => fold.id),
    foldHashes: foldBindings.map((fold) => fold.foldHash),
    foldBindings,
    memoryIds: unique(manifest.memoryIds),
    artifactIds: unique(manifest.artifactIds),
    sourceSpanIds: unique(manifest.sourceSpanIds),
    capabilityLoadIds: unique(manifest.capabilityLoadIds),
    skillLoadIds: unique(manifest.skillLoadIds),
    compressionProfileVersions: unique(manifest.compressionProfileVersions),
    informationCutoff: manifest.informationCutoff,
    preservationContractHash,
    nextGoal: String(nextGoal).trim(),
    rawContextIncluded: false,
    tokenCounts: { before: Number(manifest.contextTokensBeforeCompression), after: Number(manifest.contextTokensAfterCompression) }
  };
  return { ...snapshot, checkpointHash: hash(snapshot) };
}

export function validateContextCheckpointResume({ checkpoint, run, manifest, folds = [] }) {
  if (!checkpoint?.checkpointHash || !run?.id || !manifest?.id) throw new Error("Context Checkpoint resume input is invalid");
  const findings = [];
  if (checkpoint.runId !== run.id || checkpoint.contextManifestId !== manifest.id) findings.push("CHECKPOINT_SCOPE_MISMATCH");
  if (checkpoint.workflowProtocolId !== run.workflowProtocolId || checkpoint.workflowProtocolVersion !== Number(run.workflowProtocolVersion)) findings.push("CHECKPOINT_WORKFLOW_MISMATCH");
  if (checkpoint.contextHash !== manifest.contextHash) findings.push("CHECKPOINT_CONTEXT_HASH_MISMATCH");
  if (Number(run.stateVersion) < Number(checkpoint.runStateVersion)) findings.push("CHECKPOINT_RUN_VERSION_REGRESSION");
  if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(run.status)) findings.push("CHECKPOINT_RUN_TERMINAL");
  const currentFolds = new Map(folds.map((fold) => [fold.id, fold.foldHash]));
  for (const binding of checkpoint.foldBindings || []) {
    if (!currentFolds.has(binding.id) || currentFolds.get(binding.id) !== binding.foldHash) findings.push("CHECKPOINT_FOLD_MISMATCH");
  }
  const currentRefs = JSON.stringify({ memoryIds: manifest.memoryIds, artifactIds: manifest.artifactIds, sourceSpanIds: manifest.sourceSpanIds });
  for (const id of [...checkpoint.memoryIds, ...checkpoint.artifactIds, ...checkpoint.sourceSpanIds]) {
    if (!currentRefs.includes(id)) findings.push("CHECKPOINT_REFERENCE_MISSING");
  }
  if (findings.length) {
    const error = new Error("Context Checkpoint resume validation failed");
    error.code = "CONTEXT_CHECKPOINT_RESUME_INVALID";
    error.details = { findings: [...new Set(findings)] };
    throw error;
  }
  const receipt = {
    resumeVersion: CONTEXT_RESUME_VERSION,
    checkpointHash: checkpoint.checkpointHash,
    runId: run.id,
    resumedAtRunStateVersion: Number(run.stateVersion),
    contextManifestId: manifest.id,
    contextHash: manifest.contextHash,
    foldedContextIds: checkpoint.foldedContextIds,
    nextGoal: checkpoint.nextGoal,
    validationStatus: "passed",
    oldCapabilityLoadsReusable: false,
    oldSkillLoadsReusable: false,
    oldTokensReusable: false,
    oldSandboxReusable: false
  };
  return { ...receipt, resumeHash: hash(receipt) };
}

import crypto from "node:crypto";

export const CANDIDATE_LIFECYCLE_VERSION = "candidate-lifecycle-v1";
export const CANDIDATE_REVISION_VERSION = "candidate-revision-v1";

const ROUTES = Object.freeze({
  correct: "awaiting-researcher",
  "minor-fix": "revise",
  "major-revision": "replan",
  "critically-flawed": "regenerate",
  "insufficient-evidence": "retrieve",
  "unsafe-invalid": "block"
});

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export function buildCandidateVersion({ candidateId, version, parentVersionId = null, artifactType, content, runId, stepId, sourceSpanIds = [], createdByAgentId, changedFields = [], changeReason = "initial candidate" }) {
  if (!candidateId || !artifactType || !runId || !stepId || !createdByAgentId || !content || typeof content !== "object" || Array.isArray(content)) throw new Error("Candidate Version binding is incomplete");
  if (!Number.isInteger(version) || version < 1) throw new Error("Candidate Version must be a positive integer");
  if (version === 1 && parentVersionId) throw new Error("Initial Candidate Version cannot have a parent");
  if (version > 1 && !parentVersionId) throw new Error("Revised Candidate Version requires an exact parent");
  const candidate = {
    candidateVersionId: `${candidateId}-V${version}`,
    candidateId,
    version,
    parentVersionId,
    artifactType,
    runId,
    stepId,
    sourceSpanIds: [...new Set(sourceSpanIds)].sort(),
    contentHash: hash(content),
    changedFields: [...new Set(changedFields)].sort(),
    changeReason: String(changeReason).trim(),
    createdByAgentId,
    lifecycleVersion: CANDIDATE_LIFECYCLE_VERSION
  };
  return { ...candidate, candidateHash: hash(candidate) };
}

export function routeCandidateVerification({ classification, candidateVersion, findings = [], revisionBudget = { maxMinorFixes: 1, maxReplans: 1, maxRegenerations: 1, maxRetrievals: 2 }, usedBudget = { minorFixes: 0, replans: 0, regenerations: 0, retrievals: 0 } }) {
  if (!candidateVersion?.candidateVersionId || !Object.hasOwn(ROUTES, classification)) throw new Error("Candidate verification routing input is invalid");
  const route = ROUTES[classification];
  const counters = { ...usedBudget };
  const budgetKey = { revise: "minorFixes", replan: "replans", regenerate: "regenerations", retrieve: "retrievals" }[route];
  const limit = budgetKey ? Number(revisionBudget[budgetKey === "minorFixes" ? "maxMinorFixes" : budgetKey === "replans" ? "maxReplans" : budgetKey === "regenerations" ? "maxRegenerations" : "maxRetrievals"] ?? 0) : 0;
  const exhausted = budgetKey ? Number(counters[budgetKey] || 0) >= limit : false;
  if (budgetKey && !exhausted) counters[budgetKey] = Number(counters[budgetKey] || 0) + 1;
  const effectiveRoute = exhausted ? "block" : route;
  return {
    lifecycleVersion: CANDIDATE_LIFECYCLE_VERSION,
    candidateVersionId: candidateVersion.candidateVersionId,
    classification,
    route: effectiveRoute,
    status: effectiveRoute === "awaiting-researcher" ? "awaiting-researcher" : effectiveRoute === "block" ? "blocked" : "queued",
    findings: Array.isArray(findings) ? findings : [],
    budgetKey: budgetKey || null,
    budgetExhausted: exhausted,
    usedBudget: counters,
    reasonCode: exhausted ? "CANDIDATE_REVISION_BUDGET_EXHAUSTED" : `CANDIDATE_ROUTE_${classification.toUpperCase().replaceAll("-", "_")}`
  };
}

export function detectCandidateNoProgress({ previousFindingIds = [], currentFindingIds = [], changedFields = [], attemptNumber = 1, maxAttempts = 2 }) {
  const previous = new Set(previousFindingIds);
  const current = new Set(currentFindingIds);
  const unchangedFindings = previous.size === current.size && [...previous].every((id) => current.has(id));
  const noProgress = unchangedFindings || changedFields.length === 0;
  return {
    noProgress,
    exhausted: attemptNumber >= maxAttempts,
    reasonCode: noProgress ? (attemptNumber >= maxAttempts ? "CANDIDATE_NO_PROGRESS_BUDGET_EXHAUSTED" : "CANDIDATE_NO_PROGRESS") : "CANDIDATE_PROGRESS_MADE"
  };
}

export function validateCandidateRevision({ previousVersion, nextVersion, allowedFields = [], verifierFindingIds = [] }) {
  if (!previousVersion?.candidateVersionId || !nextVersion?.candidateVersionId) throw new Error("Candidate revision versions are required");
  if (nextVersion.parentVersionId !== previousVersion.candidateVersionId || nextVersion.candidateId !== previousVersion.candidateId || nextVersion.version !== previousVersion.version + 1) throw new Error("Candidate revision parent/version binding is invalid");
  const disallowed = nextVersion.changedFields.filter((field) => !allowedFields.includes(field));
  if (disallowed.length) {
    const error = new Error("Candidate revision changes a forbidden field");
    error.code = "CANDIDATE_REVISION_FIELD_FORBIDDEN";
    error.details = { disallowed };
    throw error;
  }
  const missingFindings = verifierFindingIds.filter((id) => !nextVersion.verifierFindingIds?.includes(id));
  if (missingFindings.length) {
    const error = new Error("Candidate revision does not bind every Verifier Finding");
    error.code = "CANDIDATE_REVISION_FINDING_UNBOUND";
    error.details = { missingFindings };
    throw error;
  }
  return { valid: true, revisionVersion: CANDIDATE_REVISION_VERSION, candidateId: nextVersion.candidateId, candidateVersionId: nextVersion.candidateVersionId };
}

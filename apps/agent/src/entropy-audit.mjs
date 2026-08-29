import crypto from "node:crypto";

export const ENTROPY_AUDIT_VERSION = "entropy-audit-v1";
export const INTERVENTION_LEDGER_VERSION = "human-intervention-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

const categories = ["orphan", "duplicate", "stale", "abandoned-branch", "unreleased-capability", "expired-token", "scratch-residue", "permission-expansion", "cross-project-residue", "unreplayable-context"];

export function auditEntropy({ runId, resources = [], baseline = {}, now = new Date().toISOString() }) {
  if (!runId || !Array.isArray(resources) || resources.length > 1000) throw new Error("Entropy Audit input is invalid");
  const findings = [];
  const seen = new Map();
  for (const resource of resources) {
    if (!resource || typeof resource !== "object" || !resource.id || !categories.includes(resource.category)) continue;
    const key = `${resource.category}:${resource.id}`;
    seen.set(key, (seen.get(key) || 0) + 1);
    const severity = Number(resource.severity ?? (resource.category === "permission-expansion" || resource.category === "cross-project-residue" ? 3 : 1));
    findings.push({ category: resource.category, resourceId: resource.id, severity: Number.isInteger(severity) ? Math.min(3, Math.max(0, severity)) : 1, evidenceEventIds: [...new Set(resource.evidenceEventIds || [])].slice(0, 50), recommendedAction: resource.recommendedAction || "review-and-reconcile", projectId: resource.projectId || null, scope: resource.scope || null });
  }
  for (const [key, count] of seen.entries()) if (count > 1) {
    const [category, resourceId] = key.split(":");
    findings.push({ category: "duplicate", resourceId, severity: 1, evidenceEventIds: [], recommendedAction: `reconcile-duplicate-${category}` });
  }
  const baselineCount = Number(baseline.findingCount || 0);
  const entropyDelta = findings.length - (Number.isInteger(baselineCount) ? baselineCount : 0);
  const highRisk = findings.some((finding) => finding.severity >= 3);
  const result = {
    auditVersion: ENTROPY_AUDIT_VERSION,
    runId,
    findings,
    findingCount: findings.length,
    entropyDelta,
    status: highRisk ? "review-required" : findings.length ? "review-required" : "clean",
    highRisk,
    now: new Date(now).toISOString()
  };
  return { ...result, auditHash: hash(result) };
}

export function buildHumanIntervention({ runId, stepId = null, interventionType, reason, avoidable, burdenLevel, burdenMinutes = 0, harnessGap = null, changedResourceIds = [], researcherConfirmed = true }) {
  if (!runId || !interventionType || !reason || typeof avoidable !== "boolean" || !Number.isInteger(burdenLevel) || burdenLevel < 0 || burdenLevel > 3 || !Number.isFinite(Number(burdenMinutes)) || Number(burdenMinutes) < 0 || Number(burdenMinutes) > 100000) throw new Error("Human Intervention input is invalid");
  const intervention = {
    interventionVersion: INTERVENTION_LEDGER_VERSION,
    runId,
    stepId,
    interventionType,
    reason: String(reason).trim(),
    avoidable,
    burdenLevel,
    burdenMinutes: Number(burdenMinutes),
    harnessGap: harnessGap ? String(harnessGap).trim() : null,
    changedResourceIds: [...new Set(changedResourceIds)].filter(Boolean).slice(0, 100),
    researcherConfirmed: researcherConfirmed === true
  };
  if (!intervention.researcherConfirmed) throw new Error("Researcher confirmation is required for a Human Intervention record");
  return { ...intervention, interventionHash: hash(intervention) };
}

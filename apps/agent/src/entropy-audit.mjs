import crypto from "node:crypto";

export const ENTROPY_AUDIT_VERSION = "entropy-audit-v1";
export const INTERVENTION_LEDGER_VERSION = "human-intervention-v1";
export const ENTROPY_CLEANUP_VERSION = "entropy-cleanup-v1";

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
  const seenSources = new Map();
  for (const resource of resources) {
    if (!resource || typeof resource !== "object" || !resource.id || !categories.includes(resource.category)) continue;
    const key = `${resource.category}:${resource.id}`;
    seen.set(key, (seen.get(key) || 0) + 1);
    const source = resource.inventorySource || "manual-or-legacy";
    seenSources.set(
      key,
      seenSources.get(key) === "manual-or-legacy" || source === "manual-or-legacy"
        ? "manual-or-legacy"
        : "authoritative-lifecycle"
    );
    const severity = Number(resource.severity ?? (resource.category === "permission-expansion" || resource.category === "cross-project-residue" ? 3 : 1));
    findings.push({
      category: resource.category,
      resourceId: resource.id,
      severity: Number.isInteger(severity) ? Math.min(3, Math.max(0, severity)) : 1,
      evidenceEventIds: [...new Set(resource.evidenceEventIds || [])].slice(0, 50),
      recommendedAction: resource.recommendedAction || "review-and-reconcile",
      projectId: resource.projectId || null,
      scope: resource.scope || null,
      inventorySource: resource.inventorySource || "manual-or-legacy"
    });
  }
  for (const [key, count] of seen.entries()) if (count > 1) {
    const [category, resourceId] = key.split(":");
    findings.push({
      category: "duplicate",
      resourceId,
      severity: 1,
      evidenceEventIds: [],
      recommendedAction: `reconcile-duplicate-${category}`,
      inventorySource: seenSources.get(key) || "manual-or-legacy"
    });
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

export function deriveEntropyResources({ detail, security = {}, recovery = {} }) {
  if (!detail?.run?.id) throw new Error("Entropy resource derivation requires a Run");

  const releasedCapabilityIds = new Set(
    (detail.capabilityLifecycleEvents || [])
      .filter((event) => event.eventType === "released")
      .map((event) => event.loadId)
  );
  const releasedSkillIds = new Set(
    (detail.skillLifecycleEvents || [])
      .filter((event) => event.eventType === "released")
      .map((event) => event.loadId)
  );
  const resources = [];

  for (const load of detail.capabilityLoads || []) {
    if (load.status === "loaded" && !releasedCapabilityIds.has(load.id)) {
      resources.push({
        id: load.id,
        category: "unreleased-capability",
        severity: 2,
        recommendedAction: "release",
        evidenceEventIds: []
      });
    }
  }
  for (const load of detail.skillLoads || []) {
    if (load.status === "loaded" && !releasedSkillIds.has(load.id)) {
      resources.push({
        id: load.id,
        category: "unreleased-capability",
        severity: 2,
        recommendedAction: "release",
        evidenceEventIds: []
      });
    }
  }
  for (const sandbox of security.sandboxes || []) {
    if (sandbox.status !== "destroyed") {
      resources.push({
        id: sandbox.id,
        category: "scratch-residue",
        severity: 2,
        recommendedAction: "destroy",
        projectId: sandbox.projectId
      });
    }
  }
  for (const token of security.tokens || []) {
    if (token.status === "active") {
      resources.push({
        id: token.tokenId,
        category: "unreleased-capability",
        severity: 3,
        recommendedAction: "revoke",
        projectId: token.projectId
      });
    }
  }
  for (const plan of detail.teamPlans || []) {
    for (const task of plan.tasks || []) {
      if (!["returned", "completed", "failed", "blocked", "cancelled"].includes(task.status)) {
        resources.push({
          id: task.id,
          category: "abandoned-branch",
          severity: 2,
          recommendedAction: "isolate"
        });
      }
    }
  }
  for (const step of detail.steps || []) {
    if (step.verifiedState?.agenticBranch === true
      && !["completed", "failed", "blocked", "cancelled", "unsafe-invalid"].includes(step.status)) {
      resources.push({
        id: step.id,
        category: "abandoned-branch",
        severity: 2,
        recommendedAction: "isolate"
      });
    }
  }
  for (const job of recovery.jobs || []) {
    if (["pending", "leased", "running"].includes(job.status)) {
      resources.push({
        id: job.id,
        category: "stale",
        severity: 2,
        recommendedAction: "cancel"
      });
    }
  }
  for (const event of security.events || []) {
    if (event.eventType === "permission-expansion" || event.reasonCode === "CAPABILITY_SCOPE_EXPANSION") {
      resources.push({
        id: event.id,
        category: "permission-expansion",
        severity: 3,
        recommendedAction: "isolate",
        evidenceEventIds: [event.id]
      });
    }
  }

  return resources.map((resource) => ({
    ...resource,
    inventorySource: "authoritative-lifecycle"
  }));
}

export function planEntropyCleanup({ audit, resourceId, category = null, action, reason, researcherConfirmed }) {
  const matches = (audit?.findings || []).filter((candidate) => candidate.resourceId === resourceId
    && (!category || candidate.category === category));
  if (matches.length !== 1) throw new Error("Entropy cleanup must identify one exact finding");
  const [finding] = matches;
  if (!finding || !String(reason || "").trim() || researcherConfirmed !== true) {
    throw new Error("Entropy cleanup input is invalid");
  }
  const allowedActions = {
    "unreleased-capability": ["release", "revoke", "isolate"],
    "scratch-residue": ["destroy", "isolate"],
    "abandoned-branch": ["isolate"],
    stale: ["cancel", "isolate"],
    orphan: ["isolate"],
    duplicate: ["isolate"],
    "expired-token": ["revoke"],
    "permission-expansion": ["isolate"],
    "cross-project-residue": ["isolate"],
    "unreplayable-context": ["isolate"]
  };
  if (!(allowedActions[finding.category] || []).includes(action)) {
    throw new Error("Entropy cleanup action is not allowed for this category");
  }
  const receipt = {
    cleanupVersion: ENTROPY_CLEANUP_VERSION,
    auditId: audit.id || null,
    auditHash: audit.auditHash,
    runId: audit.runId,
    resourceId,
    category: finding.category,
    action,
    reason: String(reason).trim(),
    researcherConfirmed: true,
    authority: action === "isolate" ? "ledger-isolation-only" : "bounded-resource-lifecycle"
  };
  return { ...receipt, cleanupHash: hash(receipt) };
}

import crypto from "node:crypto";

export const COMPLETION_RESOURCE_INVENTORY_VERSION = "completion-resource-inventory-v1";

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

export function inventoryCompletionResources({ detail, security = {}, recovery = {} }) {
  if (!detail?.run?.id) throw new Error("Completion resource inventory requires an Agent Run");
  const releasedCapabilityLoadIds = new Set((detail.capabilityLifecycleEvents || []).filter((event) => event.eventType === "released").map((event) => event.loadId));
  const releasedSkillLoadIds = new Set((detail.skillLifecycleEvents || []).filter((event) => event.eventType === "released").map((event) => event.loadId));
  const activeCapabilityIds = (detail.capabilityLoads || []).filter((load) => load.status === "loaded" && !releasedCapabilityLoadIds.has(load.id)).map((load) => load.id);
  const activeSkillIds = (detail.skillLoads || []).filter((load) => load.status === "loaded" && !releasedSkillLoadIds.has(load.id)).map((load) => load.id);
  const activeSandboxIds = (security.sandboxes || []).filter((sandbox) => sandbox.status !== "destroyed").map((sandbox) => sandbox.id);
  const activeTokenIds = (security.tokens || []).filter((token) => token.status === "active").map((token) => token.tokenId);
  const activeTeamTaskIds = (detail.teamPlans || []).flatMap((plan) => plan.tasks || []).filter((task) => !["returned", "completed", "failed", "blocked", "cancelled"].includes(task.status)).map((task) => task.id);
  const activeAgenticBranchIds = (detail.steps || []).filter((step) => step.verifiedState?.agenticBranch === true && !["completed", "failed", "blocked", "cancelled", "unsafe-invalid"].includes(step.status)).map((step) => step.id);
  const activeRecoveryJobIds = (recovery.jobs || []).filter((job) => ["pending", "leased", "running"].includes(job.status)).map((job) => job.id);
  const evidence = {
    activeCapabilityIds,
    activeSkillIds,
    activeSandboxIds,
    activeTokenIds,
    activeTeamTaskIds,
    activeAgenticBranchIds,
    activeRecoveryJobIds
  };
  const counts = {
    activeCapabilities: activeCapabilityIds.length,
    activeSkills: activeSkillIds.length,
    activeSandboxes: activeSandboxIds.length,
    activeTokens: activeTokenIds.length,
    activeBranches: activeTeamTaskIds.length + activeAgenticBranchIds.length,
    activeRecoveryJobs: activeRecoveryJobIds.length,
    avoidableInterventionCount: (detail.humanInterventions || []).filter((intervention) => intervention.avoidable === true).length
  };
  const inventory = { version: COMPLETION_RESOURCE_INVENTORY_VERSION, runId: detail.run.id, counts, evidence };
  return { ...inventory, inventoryHash: hash(inventory) };
}

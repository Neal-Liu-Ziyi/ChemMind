import crypto from "node:crypto";
import { manageContext } from "./context-management.mjs";

const stableValue = (value) => {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
};

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function estimateTokens(value) {
  return Math.ceil(JSON.stringify(value).length / 4);
}

function toolManifest(tool) {
  return {
    toolId: tool.toolId,
    serverId: tool.serverId,
    version: tool.version,
    sideEffectLevel: tool.sideEffectLevel,
    requiredScopes: tool.requiredScopes,
    inputSchemaHash: hash(tool.inputSchema),
    outputSchemaHash: hash(tool.outputSchema),
    trustTier: tool.trustTier,
    status: tool.status
  };
}

function skillManifest(skill) {
  return {
    skillId: skill.skillId,
    serverId: skill.serverId,
    version: skill.version,
    requiredTools: skill.requiredTools || [],
    requiredScopes: skill.requiredScopes || [],
    sideEffectLevel: skill.sideEffectLevel,
    instructions: skill.instructions,
    evaluationVersion: skill.evaluationVersion,
    instructionHash: skill.instructionHash,
    instructionTokenCount: Number(skill.instructionTokenCount || 0),
    trustTier: skill.trustTier,
    status: skill.status
  };
}

export function compileContextManifest({
  run,
  brief,
  step,
  roleId,
  agentId,
  toolDefinitions = [],
  skillDefinitions = [],
  memoryItems = [],
  memoryManifestId = null,
  playbookItemIds = [],
  contextDeltaIds = [],
  sourceSpanIds = [],
  artifactIds = [],
  sessionEventIds = [],
  capabilityRequestIds = [],
  capabilityAuthorizationIds = [],
  capabilityLoadIds = [],
  skillAuthorizationIds = [],
  skillLoadIds = [],
  checkpointId = null,
  recentInteractionIds = [],
  additionalContext = {},
  contextManagement = null
}) {
  if (!run?.id || !brief || !step?.id || !roleId || !agentId) {
    throw new Error("Context Manifest requires Run, Brief, Step, Role and Agent bindings");
  }
  const memoryIds = memoryItems.map((item) => item.id).filter(Boolean);
  const protectedContextKeys = new Set(["stablePolicy", "agentRole", "capabilities", "skills", "mission", "runState", "memory", "evidence", "artifacts", "recentInteractions", "output"]);
  const conflictingKey = Object.keys(additionalContext).find((key) => protectedContextKeys.has(key));
  if (conflictingKey) throw new Error(`Additional Context cannot replace protected layer: ${conflictingKey}`);
  const context = {
    stablePolicy: {
      filesystem: "deny-by-default",
      networkEgress: "deny-by-default",
      hostAccess: false,
      approvalPolicy: "researcher-gated"
    },
    agentRole: { roleId, agentId, contextContractVersion: `${roleId}-context-v1` },
    capabilities: toolDefinitions.map(toolManifest),
    skills: skillDefinitions.map(skillManifest),
    mission: {
      briefId: brief.id || brief.briefId,
      briefVersion: Number(brief.version || brief.briefVersion),
      researchMode: brief.researchMode || brief.research_mode,
      objective: brief.objective,
      scope: brief.scope || [],
      successCriteria: brief.successCriteria || brief.success_criteria || [],
      safetyBoundaries: brief.safetyBoundaries || brief.safety_boundaries || [],
      informationCutoff: brief.informationCutoff || brief.information_cutoff
    },
    runState: {
      runId: run.id,
      status: run.status,
      stateVersion: Number(run.stateVersion),
      stepId: step.id,
      budget: run.budget,
      proposedState: run.proposedState || {},
      verifiedState: run.verifiedState || {},
      nextObjective: step.objective
    },
    memory: { ids: memoryIds, scopes: memoryItems.map((item) => item.scope || item.scopeType).filter(Boolean) },
    evidence: { sourceSpanIds: [...sourceSpanIds] },
    artifacts: { ids: [...artifactIds] },
    recentInteractions: { ids: [...recentInteractionIds], sessionEventIds: [...sessionEventIds] },
    output: {
      schema: step.outputSchema,
      sideEffectLevel: step.sideEffectLevel,
      allowedTools: step.allowedTools || [],
      allowedSkills: step.allowedSkills || [],
      allowedWorkerCapabilities: step.allowedWorkerCapabilities || [],
      allowedSources: step.allowedSources || []
    },
    ...additionalContext
  };
  const managedContext = contextManagement
    ? manageContext({
      items: contextManagement.items || [],
      softTokenLimit: contextManagement.softTokenLimit,
      hardTokenLimit: contextManagement.hardTokenLimit,
      preservationContract: contextManagement.preservationContract,
      maxBranchItems: contextManagement.maxBranchItems
    })
    : null;
  if (managedContext) context.contextManagement = managedContext;
  const contextTokensBeforeCompression = estimateTokens(context);
  const compressedContextTokens = contextManagement?.compressedContextTokens == null
    ? contextTokensBeforeCompression
    : Number(contextManagement.compressedContextTokens);
  if (!Number.isInteger(compressedContextTokens) || compressedContextTokens < 0 || compressedContextTokens > contextTokensBeforeCompression) {
    throw new Error("Context compression token count must be between zero and the pre-compression estimate");
  }
  const manifest = {
    manifestVersion: "context-manifest-v1",
    runId: run.id,
    stepId: step.id,
    agentId,
    agentRole: roleId,
    modelProvider: run.modelProviderRef || null,
    modelVersion: run.modelRef || null,
    promptVersion: `${roleId}-v1`,
    contextContractVersion: `${roleId}-context-v1`,
    briefVersion: Number(brief.version || brief.briefVersion),
    informationCutoff: brief.informationCutoff || brief.information_cutoff,
    memoryIds,
    memoryManifestId,
    playbookItemIds: [...playbookItemIds],
    contextDeltaIds: [...contextDeltaIds],
    artifactIds: [...artifactIds],
    sourceSpanIds: [...sourceSpanIds],
    sessionEventIds: [...sessionEventIds],
    capabilityRequestIds: [...capabilityRequestIds],
    capabilityAuthorizationIds: [...capabilityAuthorizationIds],
    capabilityLoadIds: [...capabilityLoadIds],
    skillAuthorizationIds: [...skillAuthorizationIds],
    skillLoadIds: [...skillLoadIds],
    loadedCapabilityIds: toolDefinitions.map((tool) => tool.toolId),
    toolSchemaVersions: toolDefinitions.map((tool) => `${tool.toolId}@${tool.version}`),
    skillVersions: skillDefinitions.map((skill) => `${skill.skillId}@${skill.version}`),
    compressionProfileVersions: contextManagement?.compressionProfileVersions || [],
    trustLabels: [
      { layer: "stable-policy", trust: "system", taint: "none" },
      { layer: "mission", trust: "researcher-confirmed", taint: "none" },
      { layer: "capability-registry", trust: "internal-registry", taint: "none" },
      { layer: "memory", trust: memoryItems.length ? "scoped-filtered" : "none", taint: "untrusted-content-isolated" }
    ],
    contextTokensBeforeCompression,
    contextTokensAfterCompression: compressedContextTokens,
    promptCacheKey: `${roleId}-context-v1`,
    checkpointId,
    context,
    contextHash: hash(context)
  };
  return manifest;
}

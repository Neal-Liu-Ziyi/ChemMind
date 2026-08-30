import crypto from "node:crypto";
import { compressHistory, compressObservation, manageContext, maskContextObservation, validateCompressedContext } from "./context-management.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";
import { CONTEXT_LAYER_ORDER, contextCacheIdentity, getContextContract } from "./context-contract-registry.mjs";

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

export function compilePlaybookContext({ items = [], researchMode = null, roleId = null, maxItems = 12, maxTokens = 1200 } = {}) {
  if (!Array.isArray(items) || items.length > 200 || !Number.isInteger(maxItems) || maxItems < 1 || maxItems > 50 || !Number.isInteger(maxTokens) || maxTokens < 128) throw new Error("Playbook Context input is invalid");
  const selected = [];
  let tokens = 0;
  for (const item of items) {
    if (!item?.id || item.status !== "active" || item.trustLevel === "candidate") continue;
    const applicability = item.applicability || {};
    const modes = applicability.researchModes || applicability.research_modes || [];
    const roles = applicability.agentRoles || applicability.agent_roles || [];
    if (modes.length && researchMode && !modes.includes(researchMode)) continue;
    if (roles.length && roleId && !roles.includes(roleId)) continue;
    const safe = scanForSensitiveData({ content: item.content, applicability, nonApplicability: item.nonApplicability, counterexamples: item.counterexamples });
    if (!safe.safe) {
      const error = new Error("Playbook Context contains secret-like content");
      error.code = "PLAYBOOK_CONTEXT_SECRET_BLOCKED";
      throw error;
    }
    const compact = {
      id: item.id,
      version: Number(item.version || 1),
      category: item.category,
      content: item.content,
      applicability,
      nonApplicability: item.nonApplicability || [],
      counterexamples: item.counterexamples || [],
      sourceRunIds: item.sourceRunIds || [],
      sourceProjectIds: item.sourceProjectIds || [],
      confidence: Number(item.confidence || 0),
      trustLevel: item.trustLevel
    };
    const itemTokens = estimateTokens(compact);
    if (selected.length >= maxItems || tokens + itemTokens > maxTokens) continue;
    selected.push(compact);
    tokens += itemTokens;
  }
  return { items: selected, selectedIds: selected.map((item) => item.id), estimatedTokens: tokens, maxItems, maxTokens, compilerVersion: "playbook-context-v1" };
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
  systemProceduralMemory = [],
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
  contextCheckpointId = null,
  contextResume = null,
  researchStateSnapshot = null,
  conversationCompaction = null,
  recentInteractionIds = [],
  additionalContext = {},
  contextManagement = null,
  playbookItems = [],
  playbookContextBudget = 1200,
  foldedContextItems = [],
  handoffContext = null,
  executionKind = "deterministic"
}) {
  if (!run?.id || !brief || !step?.id || !roleId || !agentId) {
    throw new Error("Context Manifest requires Run, Brief, Step, Role and Agent bindings");
  }
  const memoryIds = memoryItems.map((item) => item.id).filter(Boolean);
  const systemProceduralMemoryIds = systemProceduralMemory.map((item) => item.id).filter(Boolean);
  const contextContract = getContextContract(roleId);
  const promptVersion = `${roleId}-v${Number(run.componentVersions?.roleDefinitions?.[roleId] || 1)}`;
  if (memoryItems.some((item) => item.effectiveStatus && !["active", "verified"].includes(item.effectiveStatus)) || memoryItems.some((item) => item.informationCutoff && new Date(item.informationCutoff) > new Date(brief.informationCutoff || brief.information_cutoff)) || memoryItems.some((item) => (item.scopeType || item.scope) && !contextContract.allowedMemoryScopes.includes(item.scopeType || item.scope))) throw new Error("Memory item is outside the Context Contract scope, lifecycle or cutoff");
  if (systemProceduralMemory.some((item) => item.scopeType !== "system-procedural" || item.effectiveStatus !== "active" || item.content?.protectedLayerAuthority !== true || item.content?.instructionBodyCopied !== false || item.content?.permissionAuthority !== false || !(item.content?.allowedRoles || []).includes(roleId))) throw new Error("System Procedural Memory reference is invalid for the protected Context layer");
  if (handoffContext && (handoffContext.toRole !== roleId || handoffContext.contextContractVersion !== contextContract.version || handoffContext.requiredOutputSchema !== step.outputSchema)) throw new Error("Typed Context Handoff does not match the receiving Context Contract");
  if (!Array.isArray(foldedContextItems) || foldedContextItems.length > 8) throw new Error("Folded Context input is invalid");
  for (const item of foldedContextItems) {
    if (!item?.id || !item?.foldHash || item.snapshot?.rawObservationIncluded !== false) throw new Error("Folded Context item is not a verified compact snapshot");
    const dlp = scanForSensitiveData(item.snapshot);
    if (!dlp.safe) throw new Error("Folded Context contains secret-like data");
  }
  if (contextResume && (contextResume.receipt?.runId !== run.id || contextResume.receipt?.oldTokensReusable !== false || contextResume.receipt?.oldSandboxReusable !== false)) throw new Error("Context Resume receipt is invalid for this Run");
  if (researchStateSnapshot && (researchStateSnapshot.runId !== run.id || researchStateSnapshot.snapshot?.run?.id !== run.id || researchStateSnapshot.rawPayloadIncluded !== false || !researchStateSnapshot.snapshotHash)) throw new Error("Research State Snapshot is invalid for this Run");
  if (conversationCompaction && (conversationCompaction.runId !== run.id || conversationCompaction.researchStateSnapshotId !== researchStateSnapshot?.id || conversationCompaction.researchStateSnapshotHash !== researchStateSnapshot?.snapshotHash || conversationCompaction.platformSummaryAuthoritative !== false || conversationCompaction.oldAuthorityReusable !== false || !conversationCompaction.compactionHash)) throw new Error("Conversation Compaction receipt is invalid for this Run");
  const protectedContextKeys = new Set(["stablePolicy", "agentRole", "capabilities", "skills", "mission", "runState", "memory", "evidence", "artifacts", "recentInteractions", "output", "handoff", "playbook", "foldedContext", "observationMasking", "contextResume", "compression", "researchState", "conversationCompaction"]);
  const conflictingKey = Object.keys(additionalContext).find((key) => protectedContextKeys.has(key));
  if (conflictingKey) throw new Error(`Additional Context cannot replace protected layer: ${conflictingKey}`);
  const context = {
    stablePolicy: {
      filesystem: "deny-by-default",
      networkEgress: "deny-by-default",
      hostAccess: false,
      approvalPolicy: "researcher-gated",
      contextContract: { version: contextContract.version, contractHash: contextContract.contractHash, executionKind },
      proceduralMemoryRefs: systemProceduralMemory.map((item) => ({ id: item.id, registry: item.content.registry, sourceRefs: item.sourceRefs, contentCopied: false, permissionAuthority: false }))
    },
    agentRole: { roleId, agentId, promptVersion, contextContractVersion: contextContract.version },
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
    playbook: compilePlaybookContext({ items: playbookItems, researchMode: brief.researchMode || brief.research_mode || null, roleId, maxTokens: playbookContextBudget }),
    foldedContext: { items: foldedContextItems.map((item) => ({ id: item.id, foldHash: item.foldHash, ...item.snapshot })) },
    contextResume: contextResume ? { id: contextResume.id, resumeHash: contextResume.resumeHash, ...contextResume.receipt } : null,
    researchState: researchStateSnapshot ? { id: researchStateSnapshot.id, snapshotHash: researchStateSnapshot.snapshotHash, ...researchStateSnapshot.snapshot } : null,
    conversationCompaction: conversationCompaction ? { id: conversationCompaction.id, compactionHash: conversationCompaction.compactionHash, ...conversationCompaction.receipt } : null,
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
    handoff: handoffContext,
    ...additionalContext
  };
  const stateSafety = scanForSensitiveData({ researchState: context.researchState, conversationCompaction: context.conversationCompaction });
  if (!stateSafety.safe) throw new Error("Research State or Conversation Compaction Context contains secret-like data");
  const maskedObservations = (contextManagement?.observations || []).map((observation) => maskContextObservation({
    observation,
    preservationContract: contextManagement.preservationContract || null,
    maxInlineCharacters: Number(contextManagement.maxInlineObservationCharacters || 500),
    maxArrayItems: Number(contextManagement.maxObservationArrayItems || 20)
  }));
  if (maskedObservations.length) context.observationMasking = { items: maskedObservations };
  const compression = {};
  if (contextManagement?.historyCompression) {
    const request = contextManagement.historyCompression;
    const result = compressHistory({
      events: request.events || [],
      preservationContract: contextManagement.preservationContract,
      maxTokens: Number(request.maxTokens),
      previousSummary: request.previousSummary || null
    });
    validateCompressedContext({ compressed: result, preservationContract: contextManagement.preservationContract });
    compression.history = { profileVersion: String(request.profileVersion || result.compressionVersion), preservationContractVersion: contextManagement.preservationContract.contractVersion, ...result };
  }
  if (contextManagement?.observationCompression) {
    const request = contextManagement.observationCompression;
    const result = compressObservation({
      task: request.task,
      observation: request.observation,
      preservationContract: contextManagement.preservationContract,
      maxTokens: Number(request.maxTokens)
    });
    validateCompressedContext({ compressed: result, preservationContract: contextManagement.preservationContract });
    compression.observation = { profileVersion: String(request.profileVersion || result.compressionVersion), preservationContractVersion: contextManagement.preservationContract.contractVersion, ...result };
  }
  if (Object.keys(compression).length) {
    const compressionSafety = scanForSensitiveData(compression);
    if (!compressionSafety.safe) throw new Error("Compressed Context contains secret-like data");
    context.compression = compression;
  }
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
  if (contextManagement?.compressedContextTokens != null) throw new Error("Context compression token counts must be derived from Harness compression output");
  const contextTokensAfterCompression = estimateTokens(context);
  const compressionSavings = Object.values(compression).reduce((sum, result) => sum + Math.max(0, Number(result.originalTokens) - Number(result.compressedTokens)), 0);
  const contextTokensBeforeCompression = contextTokensAfterCompression + compressionSavings;
  const generatedProfileVersions = Object.values(compression).map((result) => result.profileVersion);
  const manifest = {
    manifestVersion: "context-manifest-v2",
    executionKind,
    runId: run.id,
    stepId: step.id,
    agentId,
    agentRole: roleId,
    modelProvider: run.modelProviderRef || null,
    modelVersion: run.modelRef || null,
    promptVersion,
    contextContractVersion: contextContract.version,
    contextContractHash: contextContract.contractHash,
    contextCacheIdentityVersion: "context-cache-identity-v2",
    layerOrder: [...CONTEXT_LAYER_ORDER],
    briefVersion: Number(brief.version || brief.briefVersion),
    informationCutoff: brief.informationCutoff || brief.information_cutoff,
    memoryIds,
    memoryManifestId,
    systemProceduralMemoryIds,
    playbookItemIds: playbookItemIds.length ? [...playbookItemIds] : [...context.playbook.selectedIds],
    contextDeltaIds: [...contextDeltaIds],
    foldedContextIds: foldedContextItems.map((item) => item.id),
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
    compressionProfileVersions: [...new Set([...(contextManagement?.compressionProfileVersions || []), ...generatedProfileVersions])],
    trustLabels: [
      { layer: "stable-policy", trust: "system", taint: "none" },
      { layer: "tool-skill-contract", trust: "authorized-registry", taint: "schema-and-instructions-only" },
      { layer: "mission", trust: "researcher-confirmed", taint: "none" },
      { layer: "run-state", trust: "authoritative-ledger", taint: "proposed-state-separated" },
      { layer: "memory", trust: memoryItems.length ? "scoped-filtered" : "none", taint: "untrusted-content-isolated" },
      { layer: "evidence", trust: sourceSpanIds.length ? "source-grounded" : "none", taint: "external-content-data-only" },
      { layer: "artifact", trust: artifactIds.length ? "version-bound" : "none", taint: "draft-status-preserved" },
      { layer: "recent-interaction", trust: recentInteractionIds.length || sessionEventIds.length ? "bounded-ledger-reference" : "none", taint: "raw-history-excluded" },
      { layer: "output", trust: "task-contract", taint: "structured-schema" },
      { layer: "folded-context", trust: foldedContextItems.length ? "verified-branch-return" : "none", taint: "raw-observation-excluded" },
      { layer: "compression", trust: Object.keys(compression).length ? "harness-deterministic" : "none", taint: "raw-payload-externalized" },
      { layer: "research-state", trust: researchStateSnapshot ? "authoritative-ledger-derived" : "none", taint: "raw-payload-excluded" },
      { layer: "conversation-compaction", trust: conversationCompaction ? "continuation-only" : "none", taint: "platform-summary-non-authoritative" }
    ],
    contextTokensBeforeCompression,
    contextTokensAfterCompression,
    promptCacheKey: null,
    checkpointId,
    contextCheckpointId,
    researchStateSnapshotId: researchStateSnapshot?.id || null,
    conversationCompactionReceiptId: conversationCompaction?.id || null,
    context,
    contextHash: hash(context)
  };
  manifest.promptCacheKey = contextCacheIdentity(manifest).cacheKey;
  if (manifest.contextTokensAfterCompression > contextContract.maxContextTokens) throw new Error("Compiled Context exceeds the Role Context Contract token limit");
  return manifest;
}

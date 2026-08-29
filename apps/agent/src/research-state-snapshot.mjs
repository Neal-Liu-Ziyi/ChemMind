import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const RESEARCH_STATE_SNAPSHOT_VERSION = "research-state-snapshot-v1";
export const CONVERSATION_COMPACTION_RECEIPT_VERSION = "conversation-compaction-receipt-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function unique(values, max = 500) {
  return [...new Set((values || []).filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))].sort().slice(0, max);
}

function collectNamedValues(value, sourceId, sourceStatus, output, path = "") {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectNamedValues(item, sourceId, sourceStatus, output, `${path}.${index}`));
    return;
  }
  if (!value || typeof value !== "object") return;
  const unknownKeys = new Set(["unknowns", "knownUnknowns", "limitations", "conflicts", "openQuestions", "blockers"]);
  const variableKeys = new Set(["variable", "baselineValue", "testValue", "temperature", "duration", "yield", "selectivity", "concentration", "equivalents", "unit"]);
  for (const [key, child] of Object.entries(value)) {
    const childPath = path ? `${path}.${key}` : key;
    if (unknownKeys.has(key) && Array.isArray(child)) {
      child.filter((item) => typeof item === "string").slice(0, 50).forEach((item) => output.unknowns.push({ sourceId, sourceStatus, fieldPath: childPath, value: item.slice(0, 500) }));
    } else if (variableKeys.has(key) && ["string", "number", "boolean"].includes(typeof child)) {
      output.variables.push({ sourceId, sourceStatus, fieldPath: childPath, value: child });
    }
    collectNamedValues(child, sourceId, sourceStatus, output, childPath);
  }
}

export function buildResearchStateSnapshot({ detail, brief, checkpoint, scientificState = {} }) {
  if (!detail?.run?.id || !brief?.id || brief.version !== detail.run.researchBriefVersion || brief.id !== detail.run.researchBriefId || !checkpoint?.checkpointHash || checkpoint.runId !== detail.run.id) throw new Error("Research State Snapshot binding is invalid");
  if (checkpoint.snapshot?.rawContextIncluded !== false) throw new Error("Research State Snapshot requires a raw-free Context Checkpoint");
  const extracted = { unknowns: [], variables: [] };
  for (const artifact of detail.artifacts || []) collectNamedValues(artifact.content, artifact.id, artifact.status, extracted);
  for (const candidate of detail.candidates || []) {
    if (candidate.currentVersion) collectNamedValues(candidate.currentVersion.content, candidate.currentVersion.id, candidate.status || "candidate", extracted);
  }
  const pendingApprovals = [
    ...(detail.approvals || []).filter((item) => item.status === "pending").map((item) => item.id),
    ...(detail.scientificCandidateApprovals || []).filter((item) => item.status === "pending").map((item) => item.id)
  ];
  const openFindingIds = (detail.candidates || []).flatMap((candidate) => (candidate.openFindings || []).map((finding) => finding.id));
  const unsafeVerificationIds = (detail.verificationReports || []).filter((report) => (report.safetyFindings || []).length > 0 || ["unsafe", "critical"].includes(report.classification)).map((report) => report.id);
  const snapshot = {
    snapshotVersion: RESEARCH_STATE_SNAPSHOT_VERSION,
    run: {
      id: detail.run.id,
      projectId: detail.run.projectId,
      programId: detail.run.programId,
      status: detail.run.status,
      stateVersion: Number(detail.run.stateVersion),
      workflowProtocolId: detail.run.workflowProtocolId,
      workflowProtocolVersion: Number(detail.run.workflowProtocolVersion),
      informationCutoff: detail.run.informationCutoff,
      approvalPolicy: detail.run.approvalPolicy,
      proposedStateHash: hash(detail.run.proposedState || {}),
      verifiedStateHash: hash(detail.run.verifiedState || {}),
      budgetHash: hash(detail.run.budget || {})
    },
    brief: {
      id: brief.id,
      version: Number(brief.version),
      title: brief.title,
      researchMode: brief.researchMode,
      objective: brief.objective,
      scope: [...(brief.scope || [])],
      exclusions: [...(brief.exclusions || [])],
      successCriteria: [...(brief.successCriteria || [])],
      safetyBoundaries: [...(brief.safetyBoundaries || [])],
      approvedSources: [...(brief.approvedSources || [])],
      requestedOutputs: [...(brief.requestedOutputs || [])],
      informationCutoff: brief.informationCutoff,
      approvalPolicy: brief.approvalPolicy,
      researcherConfirmed: brief.researcherConfirmed === true
    },
    workflow: {
      stages: (detail.workflowStages || []).map((stage) => ({ id: stage.id, stageIndex: stage.stageIndex, stageId: stage.stageId, status: stage.status, artifactIds: [...stage.artifactIds], verificationIds: [...stage.verificationIds], approvalIds: [...stage.approvalIds], candidateVersionIds: [...stage.candidateVersionIds] })),
      completedStepIds: (detail.steps || []).filter((step) => step.status === "completed").map((step) => step.id),
      pendingStepIds: (detail.steps || []).filter((step) => !["completed", "failed", "cancelled", "unsafe-invalid"].includes(step.status)).map((step) => step.id),
      failedStepIds: (detail.steps || []).filter((step) => ["failed", "unsafe-invalid"].includes(step.status)).map((step) => step.id)
    },
    scientificState: {
      activeHypothesisIds: unique((scientificState.hypotheses || []).filter((item) => item.status !== "retired").map((item) => item.id)),
      approvedProposalVersionIds: unique((scientificState.approvedProposals || []).map((item) => item.candidateVersionId)),
      approvedAnalysisVersionIds: unique((scientificState.approvedAnalyses || []).map((item) => item.candidateVersionId)),
      confirmedExperimentResultIds: unique((scientificState.experimentResults || []).map((item) => item.id)),
      confirmedEvidenceIds: unique((scientificState.experimentResults || []).map((item) => item.evidenceId)),
      confirmedReactionIds: unique((scientificState.experimentResults || []).map((item) => item.reactionId)),
      approvedArtifactIds: unique((detail.artifacts || []).filter((item) => item.status === "approved").map((item) => item.id)),
      currentCandidateVersionIds: unique((detail.candidates || []).map((item) => item.currentVersion?.id))
    },
    requirements: {
      verifiedIds: unique((detail.requirements || []).filter((item) => item.status === "verified").map((item) => item.id)),
      limitedIds: unique((detail.requirements || []).filter((item) => item.status === "limited").map((item) => item.id)),
      unresolvedIds: unique((detail.requirements || []).filter((item) => !["verified", "limited"].includes(item.status)).map((item) => item.id))
    },
    review: {
      pendingApprovalIds: unique(pendingApprovals),
      openFindingIds: unique(openFindingIds),
      pendingCandidateActionIds: unique((detail.candidateActions || []).filter((action) => ["queued", "waiting-for-adapter", "awaiting-researcher", "running"].includes(action.status)).map((action) => action.id)),
      blockedCandidateActionIds: unique((detail.candidateActions || []).filter((action) => action.status === "blocked").map((action) => action.id)),
      unsafeVerificationIds: unique(unsafeVerificationIds)
    },
    recovery: {
      failureAttributionIds: unique((detail.failureAttributions || []).map((item) => item.id)),
      recoveryAttemptIds: unique((detail.recoveryAttempts || []).map((item) => item.id)),
      checkpointId: checkpoint.id,
      checkpointHash: checkpoint.checkpointHash,
      contextManifestId: checkpoint.contextManifestId,
      compressionProfileVersions: unique(checkpoint.snapshot.compressionProfileVersions || []),
      nextGoal: checkpoint.nextGoal
    },
    context: {
      activeMemoryIds: unique((detail.memoryItems || []).filter((item) => !["expired", "archived", "revoked", "rejected", "superseded"].includes(item.effectiveStatus)).map((item) => item.id)),
      foldedContextIds: unique(checkpoint.snapshot.foldedContextIds || []),
      sourceSpanIds: unique(checkpoint.snapshot.sourceSpanIds || []),
      artifactIds: unique(checkpoint.snapshot.artifactIds || [])
    },
    variables: extracted.variables.slice(0, 100),
    knownUnknowns: extracted.unknowns.slice(0, 100),
    provenance: {
      sessionEventIds: unique((detail.events || []).map((item) => item.id)),
      transitionIds: unique((detail.transitions || []).map((item) => item.id)),
      toolInvocationIds: unique((detail.toolInvocations || []).map((item) => item.id)),
      workerInvocationIds: unique((detail.workerInvocations || []).map((item) => item.id)),
      modelCallIds: unique((detail.modelCalls || []).map((item) => item.id)),
      contextManifestIds: unique((detail.contextManifests || []).map((item) => item.id)),
      candidateActionIds: unique((detail.candidateActions || []).map((item) => item.id)),
      candidateActionEventIds: unique((detail.candidateActions || []).flatMap((item) => (item.events || []).map((event) => event.id))),
      candidateRetrievalReturnIds: unique((detail.candidateActions || []).map((item) => item.retrievalReturn?.id)),
      candidateRegenerationReturnIds: unique((detail.candidateActions || []).map((item) => item.regenerationReturn?.id)),
      candidateReplanReturnIds: unique((detail.candidateActions || []).map((item) => item.replanReturn?.id)),
      candidateReplanGenerationReturnIds: unique((detail.candidateActions || []).map((item) => item.replanGenerationReturn?.id)),
      candidateCriticalGenerationReturnIds: unique((detail.candidateActions || []).map((item) => item.criticalGenerationReturn?.id)),
      ledgerCounts: {
        events: (detail.events || []).length,
        transitions: (detail.transitions || []).length,
        artifacts: (detail.artifacts || []).length,
        candidates: (detail.candidates || []).length,
        candidateActions: (detail.candidateActions || []).length,
        verifications: (detail.verificationReports || []).length,
        checkpoints: (detail.contextCheckpoints || []).length
      }
    },
    rawPayloadIncluded: false,
    hiddenReasoningIncluded: false,
    authoritativeScientificFactsCopied: false
  };
  const safety = scanForSensitiveData(snapshot);
  if (!safety.safe) {
    const error = new Error("Research State Snapshot contains secret-like content");
    error.code = "RESEARCH_STATE_SECRET_BLOCKED";
    throw error;
  }
  return { ...snapshot, snapshotHash: hash(snapshot) };
}

export function buildConversationCompactionReceipt({ run, researchStateSnapshot, checkpoint, contextManifest, providerProfileId, providerSessionRefHash, providerCompactionRefHash, summaryHash, tokensBefore, tokensAfter }) {
  const researchState = researchStateSnapshot?.snapshot || researchStateSnapshot;
  if (!run?.id || !researchStateSnapshot?.snapshotHash || researchState?.run?.id !== run.id || !checkpoint?.checkpointHash || checkpoint.runId !== run.id || !contextManifest?.contextHash || contextManifest.runId !== run.id) throw new Error("Conversation Compaction receipt binding is invalid");
  if (researchState.recovery?.checkpointId !== checkpoint.id || researchState.recovery?.checkpointHash !== checkpoint.checkpointHash || checkpoint.contextManifestId !== contextManifest.id) throw new Error("Conversation Compaction receipt state lineage mismatch");
  if (!providerProfileId || !/^sha256:[a-f0-9]{64}$/.test(providerSessionRefHash) || !/^sha256:[a-f0-9]{64}$/.test(providerCompactionRefHash) || !/^sha256:[a-f0-9]{64}$/.test(summaryHash)) throw new Error("Conversation Compaction receipt hashes are invalid");
  if (!Number.isInteger(tokensBefore) || !Number.isInteger(tokensAfter) || tokensBefore <= 0 || tokensAfter < 0 || tokensAfter > tokensBefore) throw new Error("Conversation Compaction token ledger is invalid");
  const receipt = {
    receiptVersion: CONVERSATION_COMPACTION_RECEIPT_VERSION,
    runId: run.id,
    runStateVersion: Number(run.stateVersion),
    researchStateSnapshotId: researchStateSnapshot.id,
    researchStateSnapshotHash: researchStateSnapshot.snapshotHash,
    checkpointId: checkpoint.id,
    checkpointHash: checkpoint.checkpointHash,
    contextManifestId: contextManifest.id,
    contextHash: contextManifest.contextHash,
    providerProfileId,
    providerSessionRefHash,
    providerCompactionRefHash,
    summaryHash,
    tokensBefore,
    tokensAfter,
    tokenReductionRatio: 1 - tokensAfter / tokensBefore,
    continuationOnly: true,
    platformSummaryAuthoritative: false,
    summaryContentStored: false,
    rawConversationIncluded: false,
    oldCapabilityLoadsReusable: false,
    oldSkillLoadsReusable: false,
    oldTokensReusable: false,
    oldSandboxReusable: false,
    scientificRecordAuthority: false,
    approvalAuthority: false
  };
  return { ...receipt, compactionHash: hash(receipt) };
}

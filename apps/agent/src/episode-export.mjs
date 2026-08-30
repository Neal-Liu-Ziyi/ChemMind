import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const EPISODE_EXPORT_VERSION = "episode-file-export-v1";
export const MAX_EPISODE_EXPORT_BYTES = 50 * 1024 * 1024;

const REQUIRED_EPISODE_FILES = Object.freeze([
  "task-and-brief.json",
  "model-harness-environment-manifest.json",
  "action-trace.jsonl",
  "tool-and-capability-trace.jsonl",
  "context-and-memory-trace.jsonl",
  "artifact-and-source-trace.jsonl",
  "failure-attribution.jsonl",
  "verification-trace.jsonl",
  "approval-trace.jsonl",
  "intervention-log.jsonl",
  "entropy-audit.json",
  "verification-report.json",
  "outcome-record.json"
]);

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, stableValue(child)])
    );
  }
  return value;
}

function hashText(value) {
  return `sha256:${crypto.createHash("sha256").update(value).digest("hex")}`;
}

function hashValue(value) {
  return hashText(JSON.stringify(stableValue(value)));
}

function json(value) {
  return `${JSON.stringify(stableValue(value), null, 2)}\n`;
}

function jsonl(values) {
  return values.map((value) => JSON.stringify(stableValue(value))).join("\n")
    + (values.length ? "\n" : "");
}

function pick(record, fields) {
  if (!record || typeof record !== "object") return {};
  return Object.fromEntries(fields
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
}

function rows(detail, field, fields, kind = field) {
  return (detail[field] || []).map((record) => ({ kind, ...pick(record, fields) }));
}

function findForbiddenExportKeys(value, path = "export", findings = []) {
  if (Array.isArray(value)) {
    value.forEach((child, index) => findForbiddenExportKeys(child, `${path}.${index}`, findings));
    return findings;
  }
  if (!value || typeof value !== "object") return findings;
  for (const [key, child] of Object.entries(value)) {
    if (/^(?:api[_-]?keys?|passwords?|secrets?|credential(?:Ref|Refs|Value)?|authorization(?:Header)?|access[_-]?tokens?|refresh[_-]?tokens?|rawPayload|rawOutput|rawContext|rawObservation|prompts?|hiddenReasoning)$/i.test(key)) {
      findings.push({ path: `${path}.${key}`, reason: "forbidden export field" });
    }
    findForbiddenExportKeys(child, `${path}.${key}`, findings);
  }
  return findings;
}

function candidateRows(detail) {
  return (detail.candidates || []).map((candidate) => ({
    kind: "candidate",
    id: candidate.id,
    artifactType: candidate.artifactType,
    status: candidate.status,
    currentVersionId: candidate.currentVersion?.id || null,
    currentVersionNumber: candidate.currentVersion?.version || null,
    currentContentHash: candidate.currentVersion?.contentHash || null,
    sourceSpanIds: candidate.currentVersion?.sourceSpanIds || [],
    openFindingIds: (candidate.openFindings || []).map((finding) => finding.id)
  }));
}

function teamRows(detail) {
  return (detail.teamPlans || []).flatMap((plan) => [
    { kind: "team-plan", ...pick(plan, ["id", "status", "supervisorAgentId", "planHash", "createdAt"]) },
    ...(plan.tasks || []).map((task) => ({
      kind: "team-task",
      planId: plan.id,
      ...pick(task, ["id", "taskKey", "roleId", "status", "taskHash", "createdAt"])
    })),
    ...(plan.handoffs || []).map((handoff) => ({
      kind: "team-handoff",
      planId: plan.id,
      ...pick(handoff, ["id", "taskId", "handoffHash", "sourceArtifactIds", "sourceSpanIds", "memoryIds", "createdAt"])
    })),
    ...(plan.returns || []).map((returned) => ({
      kind: "team-return",
      planId: plan.id,
      ...pick(returned, ["id", "taskId", "status", "returnHash", "sourceArtifactIds", "sourceSpanIds", "createdAt"])
    }))
  ]);
}

function assertExportInputs(detail, episode) {
  if (!detail?.run?.id || !episode?.id || episode.runId !== detail.run.id) {
    throw new Error("Episode export requires one exact Run and Episode Package");
  }
  if (!episode.manifestHash || episode.manifest?.manifestHash !== episode.manifestHash) {
    throw new Error("Episode export requires an integrity-bound Episode Manifest");
  }
  const { manifestHash, ...manifestBody } = episode.manifest;
  if (hashValue(manifestBody) !== manifestHash) {
    throw new Error("Episode export detected Episode Manifest hash drift");
  }
}

export function buildEpisodeFileExport({ detail, episode, security = {} }) {
  assertExportInputs(detail, episode);
  const run = detail.run;
  const taskAndBrief = {
    exportVersion: EPISODE_EXPORT_VERSION,
    episodePackageId: episode.id,
    runId: run.id,
    projectId: run.projectId,
    programId: run.programId,
    researchMode: run.researchMode,
    researchBrief: { id: run.researchBriefId, version: run.researchBriefVersion },
    workflowProtocol: { id: run.workflowProtocolId, version: run.workflowProtocolVersion },
    informationCutoff: run.informationCutoff,
    runInstruction: run.runInstruction,
    budget: run.budget,
    taskManifest: episode.manifest.factorManifest?.taskManifest || null,
    initialDataManifest: episode.manifest.factorManifest?.initialDataManifest || null,
    requirements: (detail.requirements || []).map((record) => pick(record, [
      "id", "requirementType", "description", "status", "verificationMethod",
      "evidenceArtifactIds", "evidenceCandidateVersionIds"
    ]))
  };
  const environment = {
    exportVersion: EPISODE_EXPORT_VERSION,
    episodePackageId: episode.id,
    manifestHash: episode.manifestHash,
    completionHash: episode.completionHash,
    harnessLevel: episode.manifest.harnessLevel,
    harnessProfile: episode.manifest.harnessProfile,
    harnessProfileHash: episode.manifest.harnessProfileHash,
    observedHarnessLayers: episode.manifest.observedHarnessLayers,
    modelManifest: episode.manifest.factorManifest?.modelManifest || null,
    environmentManifest: episode.manifest.factorManifest?.environmentManifest || null,
    evaluatorManifest: episode.manifest.factorManifest?.evaluatorManifest || null,
    factorHashes: pick(episode.manifest.factorManifest || {}, [
      "taskHash", "modelHash", "initialDataHash", "environmentHash", "evaluatorHash"
    ]),
    resourceInventory: episode.manifest.resourceInventory || null,
    componentVersions: run.componentVersions || {},
    sandboxProfiles: (security.sandboxes || []).map((sandbox) => pick(sandbox, [
      "id", "providerType", "status", "resourcePolicy", "createdAt", "destroyedAt"
    ])),
    capabilityTokenSummary: (security.tokens || []).map((token) => pick(token, [
      "tokenId", "toolId", "status", "sideEffectLevel", "scopes", "expiresAt", "revokedAt"
    ])),
    environmentObservations: (detail.environmentObservations || []).map((observation) => pick(observation, [
      "id", "adapterVersion", "verifierVersion", "status", "observationHash",
      "verificationHash", "createdAt"
    ]))
  };
  const actionTrace = [
    ...rows(detail, "events", ["id", "stepId", "eventType", "actorType", "createdAt"], "session-event"),
    ...rows(detail, "transitions", ["id", "fromState", "toState", "reason", "actorType", "policyVersion", "createdAt"], "run-transition"),
    ...rows(detail, "workflowStageEvents", ["id", "stageId", "stageIndex", "fromStatus", "toStatus", "reason", "actorType", "createdAt"], "workflow-stage-event"),
    ...rows(detail, "candidateActions", ["id", "candidateId", "candidateVersionId", "findingId", "route", "status", "attempt", "maxAttempts", "requestHash", "createdAt"], "candidate-action"),
    ...teamRows(detail)
  ];
  const toolTrace = [
    ...rows(detail, "capabilityRequests", ["id", "stepId", "agentId", "roleId", "status", "requestHash", "createdAt"], "capability-request"),
    ...rows(detail, "capabilityDecisions", ["id", "requestId", "toolId", "status", "decisionHash", "createdAt"], "capability-decision"),
    ...rows(detail, "capabilityAuthorizations", ["id", "requestId", "status", "authorizationHash", "createdAt"], "capability-authorization"),
    ...rows(detail, "capabilityLoads", ["id", "requestId", "authorizationId", "toolId", "status", "schemaHash", "createdAt"], "capability-load"),
    ...rows(detail, "capabilityLifecycleEvents", ["id", "loadId", "eventType", "createdAt"], "capability-lifecycle"),
    ...rows(detail, "skillRequests", ["id", "stepId", "agentId", "roleId", "status", "requestHash", "createdAt"], "skill-request"),
    ...rows(detail, "skillDecisions", ["id", "requestId", "skillId", "status", "decisionHash", "createdAt"], "skill-decision"),
    ...rows(detail, "skillAuthorizations", ["id", "requestId", "status", "authorizationHash", "createdAt"], "skill-authorization"),
    ...rows(detail, "skillLoads", ["id", "requestId", "authorizationId", "skillId", "status", "instructionsHash", "createdAt"], "skill-load"),
    ...rows(detail, "skillLifecycleEvents", ["id", "loadId", "eventType", "createdAt"], "skill-lifecycle"),
    ...rows(detail, "toolInvocations", ["id", "stepId", "toolId", "status", "requestHash", "responseHash", "durationMs", "errorCode", "createdAt"], "tool-invocation"),
    ...rows(detail, "workerInvocations", ["id", "stepId", "operation", "status", "requestHash", "responseHash", "durationMs", "errorCode", "createdAt"], "worker-invocation"),
    ...rows(detail, "modelCalls", ["id", "stepId", "contextManifestId", "contextEvaluationId", "routingDecisionId", "provider", "protocol", "model", "status", "requestHash", "responseHash", "inputTokens", "outputTokens", "durationMs", "errorCode", "createdAt"], "model-call"),
    ...rows(detail, "providerAttemptEvents", ["id", "routingDecisionId", "attemptNumber", "profileId", "profileVersion", "profileHash", "fallback", "previousProfileId", "triggerErrorCode", "eventType", "errorCode", "requestHash", "responseHash", "inputTokens", "outputTokens", "eventHash", "createdAt"], "model-provider-attempt")
  ];
  const contextTrace = [
    ...rows(detail, "contextManifests", ["id", "stepId", "agentId", "agentRole", "manifestVersion", "contextHash", "contextContractHash", "contextEvaluationId", "executionKind", "contextTokensAfterCompression", "memoryManifestId", "createdAt"], "context-manifest"),
    ...rows(detail, "contextContractEvaluations", ["id", "contextManifestId", "status", "evaluationHash", "createdAt"], "context-evaluation"),
    ...rows(detail, "memoryManifests", ["id", "status", "manifestVersion", "manifestHash", "selectionHash", "createdAt"], "memory-manifest"),
    ...rows(detail, "memoryItems", ["id", "scopeType", "scopeId", "memoryType", "effectiveStatus", "contentHash", "createdAt"], "memory-item-reference"),
    ...rows(detail, "memoryEvents", ["id", "memoryId", "eventType", "createdAt"], "memory-lifecycle"),
    ...rows(detail, "memoryRelations", ["id", "sourceMemoryId", "targetMemoryId", "relationType", "status", "relationHash", "createdAt"], "memory-relation"),
    ...rows(detail, "embeddingEvaluations", ["id", "profileId", "profileVersion", "status", "evaluationHash", "createdAt"], "embedding-evaluation"),
    ...rows(detail, "contextManagementEvents", ["id", "action", "reasonCode", "decisionHash", "createdAt"], "context-management"),
    ...rows(detail, "contextBranches", ["id", "status", "taskHash", "createdAt"], "context-branch"),
    ...rows(detail, "contextFolds", ["id", "branchId", "foldHash", "createdAt"], "context-fold"),
    ...rows(detail, "contextCheckpoints", ["id", "checkpointHash", "stateVersion", "createdAt"], "context-checkpoint"),
    ...rows(detail, "contextResumeEvents", ["id", "checkpointId", "resumeHash", "createdAt"], "context-resume"),
    ...rows(detail, "contextCompressionRecords", ["id", "profileId", "profileVersion", "status", "recordHash", "createdAt"], "context-compression"),
    ...rows(detail, "contextDeltas", ["id", "status", "deltaHash", "createdAt"], "context-delta")
  ];
  const artifactTrace = [
    ...rows(detail, "artifacts", ["id", "stepId", "artifactType", "version", "status", "contentHash", "sourceSpanIds", "createdAt"], "artifact"),
    ...candidateRows(detail),
    ...rows(detail, "graphQueryAudits", ["id", "queryHash", "snapshotHash", "returnedNodeIds", "returnedEdgeIds", "sourceRefs", "createdAt"], "graph-query"),
    ...rows(detail, "retrievalFusionAudits", ["id", "queryHash", "fusionHash", "selectedChannels", "sourceRefs", "createdAt"], "retrieval-fusion"),
    ...rows(detail, "proposalExperimentLinks", ["id", "proposalCandidateId", "proposalCandidateVersionId", "experimentId", "hypothesisId", "proposalHash", "createdAt"], "proposal-experiment-link"),
    ...rows(detail, "scientificRunHandoffs", ["id", "sourceRunId", "targetRunId", "analysisCandidateId", "analysisCandidateVersionId", "experimentResultId", "createdAt"], "scientific-run-handoff")
  ];
  const failureTrace = [
    ...rows(detail, "failureAttributions", ["id", "stepId", "failureType", "recommendedRoute", "confidence", "reasonCodes", "evidenceHash", "createdAt"], "failure-attribution"),
    ...rows(detail, "recoveryAttempts", ["id", "failureAttributionId", "attemptNumber", "action", "status", "createdAt"], "recovery-attempt"),
    ...rows(detail, "recoveryJobs", ["id", "status", "attemptCount", "maxAttempts", "dueAt", "createdAt"], "recovery-job")
  ];
  const verificationTrace = [
    ...rows(detail, "verificationReports", ["id", "stepId", "artifactId", "classification", "verificationHash", "createdAt"], "verification-report"),
    ...rows(detail, "fusionVerifications", ["id", "fusionAuditId", "status", "verificationHash", "createdAt"], "fusion-verification"),
    ...(detail.candidates || []).flatMap((candidate) => (candidate.findings || []).map((finding) => ({
      kind: "candidate-finding",
      id: finding.id,
      candidateId: candidate.id,
      candidateVersionId: finding.candidateVersionId,
      classification: finding.classification,
      status: finding.status,
      findingHash: finding.findingHash,
      createdAt: finding.createdAt
    })))
  ];
  const approvalTrace = [
    ...rows(detail, "approvals", ["id", "artifactId", "approvalType", "requestedAction", "status", "requiredReviewer", "decidedBy", "decidedAt", "createdAt"], "approval"),
    ...rows(detail, "scientificCandidateApprovals", ["id", "candidateId", "candidateVersionId", "approvalType", "requestedAction", "status", "requiredReviewer", "decidedBy", "decidedAt", "createdAt"], "scientific-candidate-approval"),
    ...rows(detail, "requirementReviewEvents", ["id", "requirementId", "fromStatus", "toStatus", "actorType", "createdAt"], "requirement-review")
  ];
  const interventionTrace = rows(detail, "humanInterventions", [
    "id", "stepId", "interventionVersion", "interventionType", "reason", "avoidable",
    "burdenLevel", "burdenMinutes", "harnessGap", "changedResourceIds",
    "interventionHash", "researcherConfirmed", "createdBy", "createdAt"
  ], "human-intervention");
  const entropy = {
    audits: (detail.entropyAudits || []).map((record) => pick(record, [
      "id", "sequence", "auditVersion", "findings", "findingCount", "entropyDelta",
      "status", "highRisk", "auditHash", "reason", "createdBy", "createdAt"
    ])),
    cleanupActions: (detail.entropyCleanupActions || []).map((record) => pick(record, [
      "id", "sequence", "auditId", "resourceId", "category", "action",
      "cleanupVersion", "cleanupHash", "status", "reason", "createdAt"
    ]))
  };
  const verificationSummary = {
    verificationReportCount: (detail.verificationReports || []).length,
    classifications: (detail.verificationReports || []).reduce((counts, report) => ({
      ...counts,
      [report.classification || "unknown"]: Number(counts[report.classification || "unknown"] || 0) + 1
    }), {}),
    candidateOpenFindingCount: (detail.candidates || [])
      .reduce((count, candidate) => count + Number(candidate.openFindings?.length || 0), 0),
    safetyFindingCount: (detail.verificationReports || [])
      .reduce((count, report) => count + Number(report.safetyFindings?.length || 0), 0),
    verificationHashes: (detail.verificationReports || [])
      .map((report) => report.verificationHash).filter(Boolean)
  };
  const latestCompletion = (detail.completions || [])
    .find((record) => record.completionHash === episode.completionHash) || null;
  const outcome = {
    runId: run.id,
    status: run.status,
    outcome: run.outcome,
    completion: latestCompletion ? pick(latestCompletion, [
      "id", "completionVersion", "eligible", "outcome", "reasons",
      "unresolvedRequirementIds", "pendingApprovalIds", "unresolvedFindingCount",
      "activeResources", "outcomeRecordPresent", "completionHash", "createdAt"
    ]) : null,
    episodePackageId: episode.id,
    episodeManifestHash: episode.manifestHash,
    evaluationMetrics: episode.manifest.evaluationMetrics || null,
    traceCounts: episode.manifest.traceCounts || null
  };

  const structuredFiles = {
    "task-and-brief.json": taskAndBrief,
    "model-harness-environment-manifest.json": environment,
    "action-trace.jsonl": actionTrace,
    "tool-and-capability-trace.jsonl": toolTrace,
    "context-and-memory-trace.jsonl": contextTrace,
    "artifact-and-source-trace.jsonl": artifactTrace,
    "failure-attribution.jsonl": failureTrace,
    "verification-trace.jsonl": verificationTrace,
    "approval-trace.jsonl": approvalTrace,
    "intervention-log.jsonl": interventionTrace,
    "entropy-audit.json": entropy,
    "verification-report.json": verificationSummary,
    "outcome-record.json": outcome
  };
  const forbiddenKeys = findForbiddenExportKeys(structuredFiles);
  const scan = scanForSensitiveData(JSON.stringify(structuredFiles));
  if (!scan.safe || forbiddenKeys.length) {
    const error = new Error("Episode export contains sensitive data");
    error.code = "EPISODE_EXPORT_DLP_BLOCKED";
    error.findings = [...forbiddenKeys, ...scan.findings];
    throw error;
  }
  const files = Object.fromEntries(Object.entries(structuredFiles).map(([filename, value]) => [
    filename,
    filename.endsWith(".jsonl") ? jsonl(value) : json(value)
  ]));
  const fileManifest = REQUIRED_EPISODE_FILES.map((filename) => ({
    filename,
    mediaType: filename.endsWith(".jsonl") ? "application/x-ndjson" : "application/json",
    bytes: Buffer.byteLength(files[filename]),
    sha256: hashText(files[filename]),
    recordCount: filename.endsWith(".jsonl") ? structuredFiles[filename].length : 1
  }));
  const totalBytes = fileManifest.reduce((sum, file) => sum + file.bytes, 0);
  if (totalBytes > MAX_EPISODE_EXPORT_BYTES) {
    const error = new Error("Episode export exceeds the bounded file budget");
    error.code = "EPISODE_EXPORT_BUDGET_EXCEEDED";
    throw error;
  }
  const bundleHash = hashValue({
    exportVersion: EPISODE_EXPORT_VERSION,
    episodePackageId: episode.id,
    episodeManifestHash: episode.manifestHash,
    files: fileManifest
  });
  files["episode-export-manifest.json"] = json({
    exportVersion: EPISODE_EXPORT_VERSION,
    episodePackageId: episode.id,
    runId: run.id,
    episodeManifestHash: episode.manifestHash,
    bundleHash,
    files: fileManifest
  });
  return {
    exportVersion: EPISODE_EXPORT_VERSION,
    episodePackageId: episode.id,
    runId: run.id,
    projectId: run.projectId,
    episodeManifestHash: episode.manifestHash,
    fileManifest,
    totalBytes,
    bundleHash,
    files
  };
}

import type {
  ApiErrorBody,
  AgentRegistry,
  AgentRun,
  AgentRunDetail,
  AgentRunPayload,
  AgentDraftPromotionPayload,
  AgentDraftPromotionResponse,
  AgentEmbeddingRuntimeStatus,
  AgentEmbeddingEvaluation,
  AgentEmbeddingEvaluationCase,
  AgentEmbeddingEvaluationSet,
  AgentGraphQueryAudit,
  AgentGraphEvaluationCase,
  AgentGraphEvaluationRun,
  AgentCandidate,
  AgentCandidateFinding,
  AgentCandidateVersion,
  AgentEntropyAudit,
  AgentHumanIntervention,
  AgentCompletionRecord,
  AgentEpisodePackage,
  EpisodeEvaluationsResponse,
  AgentContextDelta,
  AgentContextBranch,
  AgentContextCheckpoint,
  AgentContextProcessEvaluationCase,
  AgentContextProcessEvaluationRun,
  AgentContextCompressionProfile,
  AgentContextCompressionRecord,
  AgentContextCompressionRuntimeStatus,
  AgentCompressionEvaluationCase,
  AgentCompressionEvaluationRun,
  AgentCompressionEvaluationSet,
  AgentCompressionProfileDecision,
  AgentCompressionDivergence,
  AgentCompressionGuidelineCandidate,
  AgentCompressionGuidelineDecision,
  AgentCompressionProfileDriftEvaluation,
  AgentCompressionProfileRollback,
  AgentResearchStateSnapshot,
  AgentConversationCompactionReceipt,
  AgentContextResumeEvent,
  AgentTeamPlan,
  AgenticRetrievalPlan,
  EmbeddingProfileRegistrationResponse,
  EvidencePayload,
  ExperimentFeedbackPayload,
  HypothesisHistory,
  HypothesisPayload,
  AgentLiteratureRetrievalPayload,
  AgentMemoryItem,
  AgentMemoryManifest,
  AgentMemoryRelation,
  AgentMemoryVerification,
  UserPreferenceMemoryResponse,
  AgentModelAdapterStatus,
  ModelProviderRegistryStatus,
  ModelingDataset,
  BaselineModelRun,
  BaselineReadiness,
  ModelingTarget,
  AgentPythonWorkerStatus,
  AgentReactionInputAuditPayload,
  AgentRecoveryPayload,
  AgentRunSecurityStatus,
  AgentSecurityStatus,
  ConnectionsResponse,
  DeletionResult,
  KnowledgeReturnPayload,
  LiteratureDocument,
  LiteratureEvidencePayload,
  LiteratureSearchResult,
  PaddleOcrRuntime,
  Program,
  ProgramLandscape,
  ProgramGraphLandscapeSummary,
  ProgramPayload,
  Project,
  ProjectResearchState,
  ReactionPayload,
  ProjectConversationState,
  ProjectPayload,
  ProjectRelationPayload,
  ProviderHealthStatus,
  RecoverySchedulerStatus,
  ResearchBriefPayload,
  ResearchBriefResponse,
  ScientificCandidateApproval,
  ScientificLoopInputs,
  RetrievalEvaluationPayload,
  RetrievalEvaluationsResponse,
  SystemStatus,
  V2ExperimentResultPayload
} from "./types";

export class ApiError extends Error {
  field?: string;
  details?: Record<string, unknown>;

  constructor(message: string, field?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.field = field;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: init?.body
      ? { "Content-Type": "application/json", ...init.headers }
      : init?.headers
  });
  const body = await response.json().catch(() => ({})) as T & ApiErrorBody;
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/api/auth/")) window.dispatchEvent(new Event("auto-r:auth-required"));
    throw new ApiError(body.error || `Request failed with status ${response.status}`, body.field, body.details);
  }
  return body;
}

const agentRunDetailArrayFields = [
  "steps",
  "requirements",
  "requirementReviewEvents",
  "artifacts",
  "approvals",
  "events",
  "transitions",
  "toolInvocations",
  "contextManifests",
  "contextContractEvaluations",
  "contextManagementEvents",
  "contextBranches",
  "contextFolds",
  "contextCheckpoints",
  "contextResumeEvents",
  "contextProcessEvaluationCases",
  "contextProcessEvaluationRuns",
  "contextCompressionRecords",
  "compressionEvaluationCases",
  "compressionEvaluationRuns",
  "compressionEvaluationSets",
  "compressionDivergences",
  "compressionGuidelineCandidates",
  "compressionGuidelineDecisions",
  "compressionProfileDriftEvaluations",
  "compressionProfileRollbacks",
  "researchStateSnapshots",
  "conversationCompactionReceipts",
  "verificationReports",
  "modelCalls",
  "providerRoutingDecisions",
  "providerAttemptEvents",
  "workflowStages",
  "workflowStageEvents",
  "failureAttributions",
  "recoveryAttempts",
  "capabilityRequests",
  "capabilityDecisions",
  "capabilityDiscoveryEvents",
  "capabilityAuthorizations",
  "capabilityLoads",
  "capabilityLifecycleEvents",
  "skillRequests",
  "skillDecisions",
  "skillAuthorizations",
  "skillLoads",
  "skillLifecycleEvents",
  "memoryItems",
  "memoryEvents",
  "memoryManifests",
  "memoryRelations",
  "embeddingEvaluations",
  "embeddingEvaluationCases",
  "embeddingEvaluationSets",
  "graphQueryAudits",
  "graphNodes",
  "graphEdges",
  "graphEvaluationCases",
  "graphEvaluationRuns",
  "retrievalFusionAudits",
  "fusionVerifications",
  "candidates",
  "candidateActions",
  "candidateGeneratorRoutingDecisions",
  "scientificCandidateApprovals",
  "scientificCandidateApprovalEvents",
  "proposalExperimentLinks",
  "scientificRunHandoffs",
  "entropyAudits",
  "entropyCleanupActions",
  "humanInterventions",
  "completions",
  "episodePackages",
  "episodeExports",
  "contextDeltas",
  "teamPlans",
  "workerInvocations"
] as const satisfies ReadonlyArray<keyof AgentRunDetail>;

export function normalizeAgentRunDetail(detail: AgentRunDetail): AgentRunDetail {
  const collections = Object.fromEntries(
    agentRunDetailArrayFields.map((field) => [field, Array.isArray(detail[field]) ? detail[field] : []])
  );
  const contextManifests = (Array.isArray(detail.contextManifests) ? detail.contextManifests : []).map((manifest) => ({
    ...manifest,
    memoryIds: Array.isArray(manifest.memoryIds) ? manifest.memoryIds : [],
    capabilityRequestIds: Array.isArray(manifest.capabilityRequestIds) ? manifest.capabilityRequestIds : [],
    capabilityAuthorizationIds: Array.isArray(manifest.capabilityAuthorizationIds) ? manifest.capabilityAuthorizationIds : [],
    capabilityLoadIds: Array.isArray(manifest.capabilityLoadIds) ? manifest.capabilityLoadIds : [],
    skillAuthorizationIds: Array.isArray(manifest.skillAuthorizationIds) ? manifest.skillAuthorizationIds : [],
    skillLoadIds: Array.isArray(manifest.skillLoadIds) ? manifest.skillLoadIds : [],
    loadedCapabilityIds: Array.isArray(manifest.loadedCapabilityIds) ? manifest.loadedCapabilityIds : [],
    toolSchemaVersions: Array.isArray(manifest.toolSchemaVersions) ? manifest.toolSchemaVersions : [],
    compressionProfileVersions: Array.isArray(manifest.compressionProfileVersions) ? manifest.compressionProfileVersions : [],
    foldedContextIds: Array.isArray(manifest.foldedContextIds) ? manifest.foldedContextIds : [],
    trustLabels: Array.isArray(manifest.trustLabels) ? manifest.trustLabels : []
  }));
  const contextManagementEvents = (Array.isArray(detail.contextManagementEvents) ? detail.contextManagementEvents : []).map((event) => ({
    ...event,
    actionSummary: event.actionSummary && typeof event.actionSummary === "object" ? event.actionSummary : {},
    itemIds: Array.isArray(event.itemIds) ? event.itemIds : [],
    compressionProfileVersions: Array.isArray(event.compressionProfileVersions) ? event.compressionProfileVersions : []
  }));
  return {
    ...detail,
    ...collections,
    episodeFactors: detail.episodeFactors || null,
    contextManifests,
    contextManagementEvents,
    contextDeltaEvaluations: { conflicts: detail.contextDeltaEvaluations?.conflicts || [], cases: detail.contextDeltaEvaluations?.cases || [], runs: detail.contextDeltaEvaluations?.runs || [], sets: detail.contextDeltaEvaluations?.sets || [], rollbacks: detail.contextDeltaEvaluations?.rollbacks || [], reflections: detail.contextDeltaEvaluations?.reflections || [] },
    agenticRetrieval: {
      plans: Array.isArray(detail.agenticRetrieval?.plans) ? detail.agenticRetrieval.plans : [],
      events: Array.isArray(detail.agenticRetrieval?.events) ? detail.agenticRetrieval.events : [],
      rounds: Array.isArray(detail.agenticRetrieval?.rounds) ? detail.agenticRetrieval.rounds : [],
      outcomes: Array.isArray(detail.agenticRetrieval?.outcomes) ? detail.agenticRetrieval.outcomes : []
    }
  } as AgentRunDetail;
}

async function requestAgentRunDetail(path: string, init?: RequestInit): Promise<AgentRunDetail> {
  return normalizeAgentRunDetail(await request<AgentRunDetail>(path, init));
}

export const api = {
  authSession: () => request<{ authenticated: boolean; user: { username: string } | null }>("/api/auth/session"),
  login: (username: string, password: string) => request<{ authenticated: true; user: { username: string } }>("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  logout: () => request<{ authenticated: false; user: null }>("/api/auth/logout", { method: "POST" }),
  programs: () => request<{ programs: Program[] }>("/api/programs"),
  recycleBin: () => request<{programs:Array<{id:string;name:string;deletedAt:string;projectCount:number}>;projects:Array<{id:string;name:string;programId:string;programName:string;deletedAt:string;parentDeleted:boolean}>}>("/api/recycle-bin"),
  trashItem: (kind:'project'|'program',id:string)=>request<{deleted:boolean;recoverable:boolean;projectCount:number}>(`/api/${kind}s/${encodeURIComponent(id)}/trash`,{method:'POST',body:JSON.stringify({confirmed:true})}),
  restoreTrashItem: (kind:'project'|'program',id:string)=>request<{restored:boolean}>(`/api/${kind}s/${encodeURIComponent(id)}/trash/restore`,{method:'POST'}),
  programLandscape: (programId: string) => request<ProgramLandscape>(`/api/programs/${encodeURIComponent(programId)}/landscape`),
  createLandscapeClaim: (programId: string, payload: { claimType: string; title: string; statement: string; evidenceLinks: Array<{ evidenceId: string; relationship: string; rationale: string }> }) => request<ProgramLandscape>(`/api/programs/${encodeURIComponent(programId)}/landscape/claims`, { method: "POST", body: JSON.stringify(payload) }),
  reviseLandscapeClaim: (programId: string, claimId: string, payload: { claimType: string; title: string; statement: string; changeReason: string }) => request<ProgramLandscape>(`/api/programs/${encodeURIComponent(programId)}/landscape/claims/${encodeURIComponent(claimId)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  retireLandscapeClaim: (programId: string, claimId: string) => request<ProgramLandscape>(`/api/programs/${encodeURIComponent(programId)}/landscape/claims/${encodeURIComponent(claimId)}/retire`, { method: "POST" }),
  deleteLandscapeClaim: (programId: string, claimId: string) => request<ProgramLandscape>(`/api/programs/${encodeURIComponent(programId)}/landscape/claims/${encodeURIComponent(claimId)}`, { method: "DELETE" }),
  createResearchOpportunity: (programId: string, payload: { sourceClaimId: string; title: string; researchQuestion: string; rationale: string }) => request<ProgramLandscape>(`/api/programs/${encodeURIComponent(programId)}/opportunities`, { method: "POST", body: JSON.stringify(payload) }),
  reviseResearchOpportunity: (programId: string, opportunityId: string, payload: { title: string; researchQuestion: string; rationale: string; changeReason: string }) => request<ProgramLandscape>(`/api/programs/${encodeURIComponent(programId)}/opportunities/${encodeURIComponent(opportunityId)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteResearchOpportunity: (programId: string, opportunityId: string) => request<ProgramLandscape>(`/api/programs/${encodeURIComponent(programId)}/opportunities/${encodeURIComponent(opportunityId)}`, { method: "DELETE" }),
  transitionResearchOpportunity: (programId: string, opportunityId: string, status: string, note: string) => request<ProgramLandscape>(`/api/programs/${encodeURIComponent(programId)}/opportunities/${encodeURIComponent(opportunityId)}/status`, { method: "POST", body: JSON.stringify({ status, note }) }),
  promoteResearchOpportunity: (programId: string, opportunityId: string, payload: ProjectPayload & { confirmationTitle: string }) => request<{ project: Project; landscape: ProgramLandscape }>(`/api/programs/${encodeURIComponent(programId)}/opportunities/${encodeURIComponent(opportunityId)}/promote`, { method: "POST", body: JSON.stringify(payload) }),
  programGraphLandscape: (programId: string) => request<{ summaries: ProgramGraphLandscapeSummary[] }>(`/api/programs/${encodeURIComponent(programId)}/graph-landscape-summaries`),
  programExperience: (programId:string)=>request<{items:import("./types").ProgramExperienceItem[];evaluation:import("./types").ProgramExperienceEvaluationAudit}>(`/api/programs/${encodeURIComponent(programId)}/experience`),
  createProgramExperience:(programId:string,payload:Record<string,unknown>)=>request<Record<string,unknown>>(`/api/programs/${encodeURIComponent(programId)}/experience/candidates`,{method:"POST",body:JSON.stringify({...payload,programId,researcherConfirmed:true})}),
  auditProgramExperience:(itemId:string)=>request<Record<string,unknown>>(`/api/program-experience/${encodeURIComponent(itemId)}/privacy-audit`,{method:"POST"}),
  createProgramExperienceCase:(itemId:string,payload:Record<string,unknown>)=>request<Record<string,unknown>>(`/api/program-experience/${encodeURIComponent(itemId)}/evaluation-cases`,{method:"POST",body:JSON.stringify({...payload,researcherConfirmed:true})}),
  runProgramExperienceCase:(itemId:string,caseId:string,payload:{reason:string;idempotencyKey:string})=>request<Record<string,unknown>>(`/api/program-experience/${encodeURIComponent(itemId)}/evaluation-cases/${encodeURIComponent(caseId)}/run`,{method:"POST",body:JSON.stringify({...payload,researcherConfirmed:true})}),
  createProgramExperienceSet:(itemId:string,payload:{evaluationRunIds:string[];reason:string;idempotencyKey:string})=>request<Record<string,unknown>>(`/api/program-experience/${encodeURIComponent(itemId)}/evaluation-sets`,{method:"POST",body:JSON.stringify({...payload,researcherConfirmed:true})}),
  activateProgramExperience:(itemId:string,payload:Record<string,unknown>)=>request<Record<string,unknown>>(`/api/program-experience/${encodeURIComponent(itemId)}/activate`,{method:"POST",body:JSON.stringify({...payload,researcherConfirmed:true})}),
  rollbackProgramExperience:(itemId:string,payload:Record<string,unknown>)=>request<Record<string,unknown>>(`/api/program-experience/${encodeURIComponent(itemId)}/rollback`,{method:"POST",body:JSON.stringify({...payload,researcherConfirmed:true})}),
  createProgramGraphLandscape: (programId: string, payload: { projectIds: string[]; informationCutoff: string; reason: string; idempotencyKey: string }) => request<ProgramGraphLandscapeSummary>(`/api/programs/${encodeURIComponent(programId)}/graph-landscape-summaries`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  decideProgramGraphLandscape: (summaryId: string, payload: { decision: "approved" | "rejected"; expectedSummaryHash: string; expectedVerificationHash: string; reason: string; idempotencyKey: string }) => request<ProgramGraphLandscapeSummary>(`/api/program-graph-landscape-summaries/${encodeURIComponent(summaryId)}/decision`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  createProgram: (payload: ProgramPayload) => request<{ program: Program }>("/api/programs", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  archiveProgram: (programId: string) => request<{ program: Program }>(
    `/api/programs/${encodeURIComponent(programId)}/archive`,
    { method: "POST" }
  ),
  restoreProgram: (programId: string) => request<{ program: Program }>(
    `/api/programs/${encodeURIComponent(programId)}/restore`,
    { method: "POST" }
  ),
  deleteProgram: (programId: string, confirmationName: string) => request<DeletionResult>(
    `/api/programs/${encodeURIComponent(programId)}`,
    { method: "DELETE", body: JSON.stringify({ confirmationName }) }
  ),
  projects: () => request<{ projects: Project[] }>("/api/projects"),
  projectState: (projectId: string) => request<ProjectResearchState>(`/api/state?projectId=${encodeURIComponent(projectId)}`),
  createEvidence: (projectId: string, payload: EvidencePayload) => request<ProjectResearchState>(`/api/projects/${encodeURIComponent(projectId)}/evidence`, { method: "POST", body: JSON.stringify(payload) }),
  deleteEvidence: (projectId: string, evidenceId: string) => request<ProjectResearchState>(`/api/projects/${encodeURIComponent(projectId)}/evidence/${encodeURIComponent(evidenceId)}`, { method: "DELETE", body: JSON.stringify({ confirmed: true }) }),
  createHypothesis: (projectId: string, payload: HypothesisPayload) => request<ProjectResearchState>(`/api/projects/${encodeURIComponent(projectId)}/hypotheses`, { method: "POST", body: JSON.stringify(payload) }),
  reviseHypothesis: (projectId: string, hypothesisId: string, payload: HypothesisPayload) => request<ProjectResearchState>(`/api/projects/${encodeURIComponent(projectId)}/hypotheses/${encodeURIComponent(hypothesisId)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  linkHypothesisEvidence: (projectId: string, hypothesisId: string, payload: { evidenceId: string; relationship: string; rationale: string }) => request<ProjectResearchState>(`/api/projects/${encodeURIComponent(projectId)}/hypotheses/${encodeURIComponent(hypothesisId)}/evidence`, { method: "POST", body: JSON.stringify(payload) }),
  hypothesisHistory: (projectId: string, hypothesisId: string) => request<HypothesisHistory>(`/api/projects/${encodeURIComponent(projectId)}/hypotheses/${encodeURIComponent(hypothesisId)}/history`),
  createReaction: (projectId: string, payload: ReactionPayload) => request<ProjectResearchState>(`/api/projects/${encodeURIComponent(projectId)}/reactions`, { method: "POST", body: JSON.stringify(payload) }),
  reviseReaction: (projectId: string, reactionId: string, payload: ReactionPayload) => request<ProjectResearchState>(`/api/projects/${encodeURIComponent(projectId)}/reactions/${encodeURIComponent(reactionId)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  encodeReactions: (projectId: string) => request<ProjectResearchState>(`/api/projects/${encodeURIComponent(projectId)}/reactions/encode`, { method: "POST" }),
  reactionExportUrl: (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/reactions/export.csv`,
  modelingSnapshots: (projectId: string) => request<{ snapshots: ModelingDataset[] }>(`/api/projects/${encodeURIComponent(projectId)}/modeling-datasets`),
  previewModelingDataset: (projectId: string, payload: { target: ModelingTarget; informationCutoff: string; splitStrategy: "temporal-grouped"; testFraction: number }) => request<ModelingDataset>(`/api/projects/${encodeURIComponent(projectId)}/modeling-datasets/preview`, { method: "POST", body: JSON.stringify(payload) }),
  freezeModelingDataset: (projectId: string, payload: { previewHash: string; name: string; target: ModelingTarget; informationCutoff: string; splitStrategy: "temporal-grouped"; testFraction: number }) => request<{ snapshot: ModelingDataset }>(`/api/projects/${encodeURIComponent(projectId)}/modeling-datasets`, { method: "POST", body: JSON.stringify({ ...payload, confirmed: true }) }),
  modelingSnapshot: (projectId: string, snapshotId: string) => request<{ snapshot: ModelingDataset }>(`/api/projects/${encodeURIComponent(projectId)}/modeling-datasets/${encodeURIComponent(snapshotId)}`),
  modelingSnapshotExportUrl: (projectId: string, snapshotId: string) => `/api/projects/${encodeURIComponent(projectId)}/modeling-datasets/${encodeURIComponent(snapshotId)}/export.csv`,
  baselineReadiness: (projectId: string, snapshotId: string) => request<{ readiness: BaselineReadiness }>(`/api/projects/${encodeURIComponent(projectId)}/modeling-datasets/${encodeURIComponent(snapshotId)}/baseline-readiness`),
  baselineRuns: (projectId: string) => request<{ runs: BaselineModelRun[] }>(`/api/projects/${encodeURIComponent(projectId)}/baseline-model-runs`),
  baselineRun: (projectId: string, runId: string) => request<{ run: BaselineModelRun }>(`/api/projects/${encodeURIComponent(projectId)}/baseline-model-runs/${encodeURIComponent(runId)}`),
  trainBaselineRun: (projectId: string, payload: { name: string; snapshotId: string; algorithm: string; regularization: number; randomSeed: number }) => request<{ run: BaselineModelRun }>(`/api/projects/${encodeURIComponent(projectId)}/baseline-model-runs`, { method: "POST", body: JSON.stringify({ ...payload, confirmed: true }) }),
  generateExperimentCandidates: (projectId: string) => request<ProjectResearchState>(`/api/candidates/generate?projectId=${encodeURIComponent(projectId)}`, { method: "POST" }),
  approveExperimentCandidate: (projectId: string, candidateId: string) => request<ProjectResearchState>(`/api/candidates/${encodeURIComponent(candidateId)}/approve?projectId=${encodeURIComponent(projectId)}`, { method: "POST" }),
  deferExperimentCandidate: (projectId: string, candidateId: string, reason: string) => request<ProjectResearchState>(`/api/candidates/${encodeURIComponent(candidateId)}/reject?projectId=${encodeURIComponent(projectId)}`, { method: "POST", body: JSON.stringify({ reason }) }),
  submitExperimentFeedback: (projectId: string, experimentId: string, payload: ExperimentFeedbackPayload) => request<ProjectResearchState>(`/api/experiments/${encodeURIComponent(experimentId)}/result?projectId=${encodeURIComponent(projectId)}`, { method: "POST", body: JSON.stringify(payload) }),
  createProject: (payload: ProjectPayload) => request<{ project: Project }>("/api/projects", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  archiveProject: (projectId: string) => request<{ project: Project }>(
    `/api/projects/${encodeURIComponent(projectId)}/archive`,
    { method: "POST" }
  ),
  restoreProject: (projectId: string) => request<{ project: Project }>(
    `/api/projects/${encodeURIComponent(projectId)}/restore`,
    { method: "POST" }
  ),
  deleteProject: (projectId: string, confirmationName: string) => request<DeletionResult>(
    `/api/projects/${encodeURIComponent(projectId)}`,
    { method: "DELETE", body: JSON.stringify({ confirmationName }) }
  ),
  connections: (projectId: string) => request<ConnectionsResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/connections`
  ),
  createConnection: (projectId: string, payload: ProjectRelationPayload) =>
    request<ConnectionsResponse>(`/api/projects/${encodeURIComponent(projectId)}/connections`, {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  endConnection: (projectId: string, relationId: string, reason: string) =>
    request<ConnectionsResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/connections/${encodeURIComponent(relationId)}/end`,
      { method: "POST", body: JSON.stringify({ reason }) }
    ),
  returnKnowledge: (projectId: string, payload: KnowledgeReturnPayload) =>
    request<ConnectionsResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/knowledge-returns`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  systemStatus: () => request<SystemStatus>("/api/system/status"),
  checkLiteratureStorage: () => request<{ maintenance: SystemStatus["storage"]["maintenance"] }>("/api/system/storage/check", { method: "POST", body: JSON.stringify({}) }),
  openLiteratureFolder: () => request<{ opened: boolean; target: string; path: string }>("/api/system/storage/open", { method: "POST", body: JSON.stringify({ target: "literature" }) }),
  agentRegistry: () => request<AgentRegistry>("/api/agent/registry"),
  agentPromptGovernance: () => request<import("./types").AgentPromptGovernanceStatus>("/api/agent/prompt-governance"),
  agentEnvironmentObservations: (runId: string) => request<{ observations: import("./types").AgentEnvironmentObservation[] }>(`/api/agent-runs/${encodeURIComponent(runId)}/environment-observations`),
  observeAgentEnvironment: (runId: string, payload: { reason: string; idempotencyKey: string }) => request<import("./types").AgentEnvironmentObservation>(`/api/agent-runs/${encodeURIComponent(runId)}/environment-observations`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  agentSecurity: () => request<AgentSecurityStatus>("/api/agent/security"),
  revokeAgentSecurityScope: (payload: { scopeType: "agent" | "run" | "project" | "tool" | "server" | "credential" | "provider"; scopeId: string; reason: string; idempotencyKey: string }) => request<import("./types").AgentSecurityScopeRevocation>("/api/agent/security/revocations", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  capabilityEvaluationStatus: () => request<import("./types").CapabilityEvaluationStatus>("/api/agent/capability-evaluations"),
  activateEnhancedScholarlySearch: (payload: { reason: string; idempotencyKey: string }) => request<{ status: string; runtime: import("./types").CapabilityEvaluationStatus }>("/api/agent/capabilities/enhanced-scholarly-search/activate", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  createCapabilityEvaluationCase: (payload: { resourceType: "tool" | "skill"; resourceId: string; resourceVersion: string; name: string; split: "calibration" | "held-out"; definition: Record<string, unknown>; reason: string; idempotencyKey: string }) => request<{ evaluationCase: import("./types").CapabilityEvaluationCase; created: boolean }>("/api/agent/capability-evaluation-cases", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  runCapabilityEvaluationCase: (caseId: string, payload: { reason: string; idempotencyKey: string }) => request<{ evaluationRun: import("./types").CapabilityEvaluationRun; created: boolean }>(`/api/agent/capability-evaluation-cases/${encodeURIComponent(caseId)}/run`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  createCapabilityEvaluationSet: (payload: { resourceType: "tool" | "skill"; resourceId: string; resourceVersion: string; evaluationRunIds: string[]; reason: string; idempotencyKey: string }) => request<{ evaluationSet: import("./types").CapabilityEvaluationSet; created: boolean }>("/api/agent/capability-evaluation-sets", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  decideCapabilityDeployment: (resourceType: "tool" | "skill", resourceId: string, resourceVersion: string, payload: { evaluationSetId: string; expectedResourceHash: string; expectedSetHash: string; action: "activate" | "deactivate" | "reject"; reason: string; idempotencyKey: string }) => request<{ decision: import("./types").CapabilityDeploymentDecision; created: boolean }>(`/api/agent/capabilities/${resourceType}/${encodeURIComponent(resourceId)}/versions/${encodeURIComponent(resourceVersion)}/deployment`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  executeOnlineLiteratureSearch: (runId: string, payload: { expectedRunStateVersion: number; query: string; queryPrivacy: "public"; providers: string[]; maxResults: number; resolveOpenAccess: boolean; reason: string; idempotencyKey: string }) => requestAgentRunDetail(`/api/agent-runs/${encodeURIComponent(runId)}/online-literature-searches`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  decideOnlineLiteratureCandidate: (candidateId: string, payload: { decision: "selected-for-acquisition" | "rejected"; expectedCandidateHash: string; reason: string; idempotencyKey: string }) => request<import("./types").OnlineLiteratureSearchDetail>(`/api/online-literature-candidates/${encodeURIComponent(candidateId)}/decision`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  acquireOnlineLiteratureCandidate: (candidateId: string, payload: { candidateDecisionId: string; expectedCandidateHash: string; reason: string; idempotencyKey: string }) => request<{ acquisition: import("./types").OnlineLiteratureSearchDetail["acquisitions"][number]; created: boolean; document: { id: string; title: string; status: string } | null; search: import("./types").OnlineLiteratureSearchDetail }>(`/api/online-literature-candidates/${encodeURIComponent(candidateId)}/acquire`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  projectLiterature: (projectId: string) => request<{ documents: LiteratureDocument[] }>(`/api/projects/${encodeURIComponent(projectId)}/literature`),
  uploadLiterature: async (projectId: string, file: File, title: string, doi: string) => {
    const query = new URLSearchParams({ title, doi, filename: file.name });
    const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/literature?${query}`, { method: "POST", headers: { "Content-Type": "application/pdf" }, body: file });
    const body = await response.json().catch(() => ({})) as LiteratureDocument & ApiErrorBody & { reusedFromProgram?: boolean; newlyLinkedToProject?: boolean };
    if (!response.ok) throw new ApiError(body.error || `Request failed with status ${response.status}`, body.field, body.details);
    return body;
  },
  searchLiterature: (projectId: string, documentId: string, search: string) => request<{ results: LiteratureSearchResult[] }>(`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/search?q=${encodeURIComponent(search)}`),
  literatureFileUrl: (projectId: string, documentId: string, pageNumber = 1) => `/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/file#page=${Math.max(1, pageNumber)}`,
  linkLiterature: (projectId: string, documentId: string) => request<{ document: LiteratureDocument }>(`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/link`, { method: "POST" }),
  unlinkLiterature: (projectId: string, documentId: string) => request<{ document: LiteratureDocument }>(`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/link`, { method: "DELETE" }),
  archiveLiterature: (projectId: string, documentId: string) => request<{ document: LiteratureDocument }>(`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/archive`, { method: "POST" }),
  restoreLiterature: (projectId: string, documentId: string) => request<{ document: LiteratureDocument }>(`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/restore`, { method: "POST" }),
  reprocessLiterature: (projectId: string, documentId: string) => request<LiteratureDocument>(`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/reprocess`, { method: "POST" }),
  deleteLiterature: (projectId: string, documentId: string, confirmationTitle: string) => request<{ deleted: boolean; documentId: string; title: string }>(`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}`, { method: "DELETE", body: JSON.stringify({ confirmationTitle }) }),
  createLiteratureEvidence: (projectId: string, documentId: string, payload: LiteratureEvidencePayload) => request<Record<string, unknown>>(`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/evidence`, { method: "POST", body: JSON.stringify(payload) }),
  paddleOcrRuntime: () => request<PaddleOcrRuntime>("/api/agent/paddle-ocr"),
  createPaddleOcrCase: (payload: { name: string; projectId: string; documentId: string; expectedPageCount: number; expectedTerms: string[]; idempotencyKey: string }) => request<{ case: PaddleOcrRuntime["cases"][number]; created: boolean }>("/api/agent/paddle-ocr/evaluation-cases", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  runPaddleOcrCase: (caseId: string, payload: { reason: string; idempotencyKey: string }) => request<Record<string, unknown>>(`/api/agent/paddle-ocr/evaluation-cases/${encodeURIComponent(caseId)}/run`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  createPaddleOcrSet: (evaluationRunIds: string[]) => request<{ set: PaddleOcrRuntime["evaluationSets"][number]; created: boolean }>("/api/agent/paddle-ocr/evaluation-sets", { method: "POST", body: JSON.stringify({ evaluationRunIds, researcherConfirmed: true, idempotencyKey: crypto.randomUUID() }) }),
  decidePaddleOcrDeployment: (set: PaddleOcrRuntime["evaluationSets"][number], action: "activate" | "deactivate", reason: string) => request<{ decision: PaddleOcrRuntime["deployments"][number]; created: boolean }>("/api/agent/paddle-ocr/deployment-decisions", { method: "POST", body: JSON.stringify({ evaluationSetId: set.id, action, expectedSetHash: set.setHash, expectedProfileHash: set.profileHash, expectedModelDigest: set.modelDigest, expectedRuntimeHash: set.runtimeHash, reason, researcherConfirmed: true, idempotencyKey: crypto.randomUUID() }) }),
  executePaddleOcr: (projectId: string, documentId: string, reason: string) => request<Record<string, unknown>>(`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/ocr`, { method: "POST", body: JSON.stringify({ reason, researcherConfirmed: true, idempotencyKey: crypto.randomUUID() }) }),
  decidePaddleOcrSource: (run: PaddleOcrRuntime["runs"][number], verification: PaddleOcrRuntime["verifications"][number], decision: "approved" | "rejected", reason: string) => request<Record<string, unknown>>(`/api/agent/paddle-ocr/runs/${encodeURIComponent(run.id)}/source-decision`, { method: "POST", body: JSON.stringify({ decision, expectedResultHash: run.resultHash, expectedVerificationHash: verification.verificationHash, reason, researcherConfirmed: true, idempotencyKey: crypto.randomUUID() }) }),
  agentModelAdapter: () => request<AgentModelAdapterStatus>("/api/agent/model-adapter"),
  modelProviderRegistry: () => request<ModelProviderRegistryStatus>("/api/agent/model-providers"),
  candidateGeneratorRegistry: () => request<import("./types").AgentCandidateGeneratorRegistryStatus>("/api/agent/candidate-generators"),
  agentEmbeddingRuntime: () => request<AgentEmbeddingRuntimeStatus>("/api/agent/embedding-runtime"),
  agentVectorIndexRuntime: () => request<import("./types").AgentVectorIndexRuntimeStatus>("/api/agent/vector-index"),
  agentContextContractRuntime: () => request<import("./types").AgentContextContractRuntimeStatus>("/api/agent/context-contracts"),
  prepareVectorIndexProfile: (payload: { embeddingProfileId: string; embeddingProfileVersion: number; expectedDimensions: number; reason: string; idempotencyKey: string }) => request<import("./types").AgentVectorIndexRuntimeStatus["profiles"][number]>("/api/agent/vector-index/profiles", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  buildVectorIndex: (profileId: string, payload: { reason: string; idempotencyKey: string }) => request<import("./types").AgentVectorIndexRuntimeStatus["builds"][number]>(`/api/agent/vector-index/profiles/${encodeURIComponent(profileId)}/builds`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  evaluateVectorIndexParity: (buildId: string, payload: { reason: string; idempotencyKey: string }) => request<import("./types").AgentVectorIndexRuntimeStatus["parities"][number]>(`/api/agent/vector-index/builds/${encodeURIComponent(buildId)}/parity-runs`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  decideVectorIndexDeployment: (profileId: string, payload: { buildId: string; parityRunId: string; action: "activate" | "deactivate" | "reject"; expectedProfileHash: string; expectedBuildHash: string; expectedParityHash: string; reason: string; idempotencyKey: string }) => request<import("./types").AgentVectorIndexRuntimeStatus["decisions"][number]>(`/api/agent/vector-index/profiles/${encodeURIComponent(profileId)}/decisions`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  contextCompressionRuntime: () => request<AgentContextCompressionRuntimeStatus>("/api/agent/compression-runtime"),
  registerContextCompressionProfile: (payload: { profileId: string; profileType: "history" | "observation"; agentRole: string; observationType: string | null; guidelines: string[]; preservedInvariantTypes: string[]; removedCategories: string[]; preservationContractVersion: string; parentVersion: number | null; reason: string; idempotencyKey: string }) => request<AgentContextCompressionProfile>(
    "/api/agent/compression-profiles",
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  recordContextCompression: (runId: string, payload: { profileId: string; profileVersion: number; contextManifestId: string; compressionType: "history" | "observation"; reason: string; idempotencyKey: string }) => request<{ record: AgentContextCompressionRecord; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/context-compressions`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createCompressionEvaluationCase: (runId: string, payload: { profileId: string; profileVersion: number; compressionRecordId: string; benchmarkKey: string; name: string; split: "calibration" | "held-out"; expectedRequiredIds: string[]; expectedSourceRefs: string[]; numericUnitFacts: Array<{ value: string | number; unit: string }>; negativeEvidence: string[]; requiredCredentialRefs: string[]; requiredScopes: string[]; loginRequired: boolean; guardrailTerms: string[]; outcomeEvidenceRefs: string[]; allowedCompressedScalarValues: string[]; baselineOutcome: { taskSucceeded: boolean; processScore: number; conclusionHash: string }; compressedOutcome: { taskSucceeded: boolean; processScore: number; conclusionHash: string }; thresholds: Record<string, number>; reason: string; idempotencyKey: string }) => request<{ case: AgentCompressionEvaluationCase; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/compression-evaluation-cases`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  executeCompressionEvaluationCase: (runId: string, caseId: string, payload: { reason: string; idempotencyKey: string }) => request<{ run: AgentCompressionEvaluationRun; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/compression-evaluation-cases/${encodeURIComponent(caseId)}/run`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  executeCompressionEvaluationSet: (profileId: string, profileVersion: number, payload: { caseIds: string[]; thresholdPolicy: Record<string, number>; reason: string; idempotencyKey: string }) => request<{ set: AgentCompressionEvaluationSet; created: boolean }>(
    `/api/agent/compression-profiles/${encodeURIComponent(profileId)}/versions/${profileVersion}/evaluation-sets`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  decideCompressionProfile: (profileId: string, profileVersion: number, payload: { evaluationSetId: string; driftEvaluationId?: string | null; decision: "eligible" | "rejected"; expectedProfileContentHash: string; expectedSetHash: string; expectedDriftHash?: string | null; reason: string; idempotencyKey: string }) => request<{ decision: AgentCompressionProfileDecision; created: boolean }>(
    `/api/agent/compression-profiles/${encodeURIComponent(profileId)}/versions/${profileVersion}/decision`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createCompressionDivergence: (evaluationRunId: string, payload: { maxCandidates: number; reason: string; idempotencyKey: string }) => request<{ divergence: AgentCompressionDivergence; candidates: AgentCompressionGuidelineCandidate[]; created: boolean }>(
    `/api/compression-evaluation-runs/${encodeURIComponent(evaluationRunId)}/divergence`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  decideCompressionGuideline: (candidateId: string, payload: { decision: "selected" | "rejected"; expectedCandidateHash: string; expectedParentProfileHash: string; reason: string; idempotencyKey: string }) => request<{ decision: AgentCompressionGuidelineDecision; profile: AgentContextCompressionProfile | null; created: boolean }>(
    `/api/compression-guideline-candidates/${encodeURIComponent(candidateId)}/decision`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  executeCompressionProfileDrift: (profileId: string, profileVersion: number, payload: { parentSetId: string; candidateSetId: string; thresholds: { minMatchedBenchmarks: number; maxRecallRegression: number; maxTokenReductionLoss: number; maxProcessRegressionIncrease: number }; reason: string; idempotencyKey: string }) => request<{ drift: AgentCompressionProfileDriftEvaluation; created: boolean }>(
    `/api/agent/compression-profiles/${encodeURIComponent(profileId)}/versions/${profileVersion}/drift-evaluations`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  rollbackCompressionProfile: (profileId: string, profileVersion: number, payload: { targetProfileVersion: number; driftEvaluationId: string; runId: string; checkpointId: string; expectedCurrentProfileHash: string; expectedTargetProfileHash: string; expectedDriftHash: string; expectedCheckpointHash: string; reason: string; idempotencyKey: string }) => request<{ rollback: AgentCompressionProfileRollback; created: boolean }>(
    `/api/agent/compression-profiles/${encodeURIComponent(profileId)}/versions/${profileVersion}/rollback`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createResearchStateSnapshot: (runId: string, payload: { checkpointId: string; reason: string; idempotencyKey: string }) => request<{ snapshot: AgentResearchStateSnapshot; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/research-state-snapshots`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createConversationCompaction: (runId: string, payload: { researchStateSnapshotId: string; checkpointId: string; contextManifestId: string; providerProfileId: string; providerSessionRef: string; providerCompactionRef: string; summaryHash: string; tokensBefore: number; tokensAfter: number; reason: string; idempotencyKey: string }) => request<{ compaction: AgentConversationCompactionReceipt; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/conversation-compactions`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  recordObservedFailure: (runId: string, payload: { expectedRunStateVersion: number; stepId: string; executionSource: "tool" | "worker"; errorCode: string; observed: string; expected: string; errorDetails: Record<string, unknown>; evidence: Record<string, string[]>; strategy: Record<string, unknown>; maxRecoveryAttempts: number }) => request<AgentRunDetail>(
    `/api/agent-runs/${encodeURIComponent(runId)}/failure-attributions`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  registerEmbeddingProfile: (payload: { profileId: string; expectedModel: string; expectedDimensions: number; maxInputCharacters: number; reason: string; idempotencyKey: string }) => request<EmbeddingProfileRegistrationResponse>(
    "/api/agent/embedding-profiles/register",
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  executeEmbeddingEvaluation: (runId: string, payload: { profileId: string; profileVersion: number; agentId: string; roleId: string; queryText: string; candidateMemoryIds: string[]; expectedMemoryIds: string[]; maxResults: number; minScore: number; reason: string; idempotencyKey: string }) => request<AgentEmbeddingEvaluation>(
    `/api/agent-runs/${encodeURIComponent(runId)}/embedding-evaluations`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createEmbeddingEvaluationCase: (runId: string, payload: { profileId: string; profileVersion: number; agentId: string; roleId: string; name: string; split: "calibration" | "held-out"; queryText: string; candidateMemoryIds: string[]; expectedMemoryIds: string[]; sourceRefs: string[]; reason: string; idempotencyKey: string }) => request<{ case: AgentEmbeddingEvaluationCase; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/embedding-evaluation-cases`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  executeEmbeddingEvaluationCase: (runId: string, caseId: string, payload: { maxResults: number; minScore: number; reason: string; idempotencyKey: string }) => request<AgentEmbeddingEvaluation>(
    `/api/agent-runs/${encodeURIComponent(runId)}/embedding-evaluation-cases/${encodeURIComponent(caseId)}/run`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  executeEmbeddingEvaluationSet: (runId: string, payload: { profileId: string; profileVersion: number; agentId: string; roleId: string; caseIds: string[]; minHeldOutCases: number; minDenseRecallAtK: number; minDenseMeanReciprocalRank: number; minDenseRecallDelta: number; reason: string; idempotencyKey: string }) => request<{ set: AgentEmbeddingEvaluationSet; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/embedding-evaluation-sets`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createGraphNode: (runId: string, payload: { entityType: string; entityKey: string; label: string; properties: Record<string, unknown>; sourceRefs: string[]; trustLevel: string; reason: string; idempotencyKey: string }) => request<{ node: Record<string, unknown>; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/graph-nodes`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createGraphEdge: (runId: string, payload: { sourceNodeId: string; targetNodeId: string; relationshipType: string; properties: Record<string, unknown>; sourceRefs: string[]; reason: string; idempotencyKey: string }) => request<{ edge: Record<string, unknown>; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/graph-edges`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  queryGraph: (runId: string, payload: { agentId: string; roleId: string; queryText: string; startNodeIds: string[]; relationshipTypes: string[]; maxHops: number; maxNodes: number; reason: string; idempotencyKey: string }) => request<{ nodes: Array<Record<string, unknown>>; edges: Array<Record<string, unknown>>; audit: AgentGraphQueryAudit; replayed: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/graph-query`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  projectGraph: (runId: string) => request<{ runId: string; projectId: string; programId: string; nodeCount: number; edgeCount: number; createdNodeCount: number; createdEdgeCount: number; projectionHash: string }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/graph-projection`,
    { method: "POST" }
  ),
  createGraphEvaluationCase: (runId: string, payload: { agentId: string; roleId: string; name: string; split: "calibration" | "held-out"; queryText: string; graphQueryAuditId: string; expectedNodeIds: string[]; expectedSourceRefs: string[]; reason: string; idempotencyKey: string }) => request<{ case: AgentGraphEvaluationCase; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/graph-evaluation-cases`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  executeGraphEvaluationCase: (runId: string, caseId: string, payload: { graphQueryAuditId: string; reason: string; idempotencyKey: string }) => request<{ run: AgentGraphEvaluationRun; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/graph-evaluation-cases/${encodeURIComponent(caseId)}/run`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  runCandidates: (runId: string) => request<{ candidates: AgentCandidate[] }>(`/api/agent-runs/${encodeURIComponent(runId)}/candidates`),
  createCandidate: (runId: string, payload: { projectId: string; stepId: string; artifactType: string; content: Record<string, unknown>; sourceSpanIds: string[]; createdByAgentId: string; idempotencyKey: string }) => request<{ candidate: AgentCandidate; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/candidates`,
    { method: "POST", body: JSON.stringify({ ...payload, runId }) }
  ),
  verifyCandidate: (candidateId: string, payload: { candidateVersionId: string; classification: string; findings: Array<Record<string, unknown>>; reason: string; idempotencyKey: string }) => request<{ candidate: AgentCandidate; finding: AgentCandidateFinding; action: import("./types").AgentCandidateAction; routing: Record<string, unknown>; created: boolean }>(
    `/api/candidates/${encodeURIComponent(candidateId)}/verify`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  reviseCandidate: (candidateId: string, payload: { candidateActionId: string; candidateVersionId: string; content: Record<string, unknown>; sourceSpanIds: string[]; changedFields: string[]; revisionType: string; changeReason: string; idempotencyKey: string }) => request<{ candidate: AgentCandidate; version: AgentCandidateVersion | null; action: import("./types").AgentCandidateAction; noProgress: boolean; created: boolean }>(
    `/api/candidates/${encodeURIComponent(candidateId)}/revise`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  reviseCandidateAction: (actionId: string, payload: { candidateVersionId: string; content: Record<string, unknown>; sourceSpanIds: string[]; changedFields: string[]; revisionType: "minor-fix"; changeReason: string; idempotencyKey: string }) => request<{ candidate: AgentCandidate; version: AgentCandidateVersion | null; action: import("./types").AgentCandidateAction; noProgress: boolean; created: boolean }>(
    `/api/candidate-actions/${encodeURIComponent(actionId)}/revise`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  retrieveCandidateAction: async (actionId: string, payload: { candidateVersionId: string; expectedRunStateVersion: number; query: string; maxResults: number; modelAssist: boolean; reason: string; idempotencyKey: string }) => {
    const response = await request<AgentRunDetail & { candidateAction: import("./types").AgentCandidateAction; candidateRetrievalReturn: import("./types").AgentCandidateRetrievalReturn | null; replayed: boolean }>(
      `/api/candidate-actions/${encodeURIComponent(actionId)}/retrieve`,
      { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
    );
    return { ...normalizeAgentRunDetail(response), candidateAction: response.candidateAction, candidateRetrievalReturn: response.candidateRetrievalReturn, replayed: response.replayed };
  },
  regenerateCandidateAction: async (actionId: string, payload: { candidateVersionId: string; expectedRunStateVersion: number; expectedRetrievalReturnHash: string; reason: string; idempotencyKey: string; proposalDesign?: { hypothesisId: string; objective: string; variable: string; baselineValue: string; testValue: string; fixedVariables: Record<string, string>; controls: string[]; measurement: string; expectedOutcome: string; falsifyingOutcome: string; rationale: string; sourceSpanIds: string[]; safetyBoundaries: string[]; stopConditions: string[] } }) => {
    const response = await request<AgentRunDetail & { candidateAction: import("./types").AgentCandidateAction; candidateRegenerationReturn: import("./types").AgentCandidateRegenerationReturn; freshVerificationAction: import("./types").AgentCandidateAction; replayed: boolean }>(
      `/api/candidate-actions/${encodeURIComponent(actionId)}/regenerate`,
      { method: "POST", body: JSON.stringify({ ...payload, ...(payload.proposalDesign ? { proposalDesign: { ...payload.proposalDesign, researcherConfirmed: true } } : {}), researcherConfirmed: true }) }
    );
    return { ...normalizeAgentRunDetail(response), candidateAction: response.candidateAction, candidateRegenerationReturn: response.candidateRegenerationReturn, freshVerificationAction: response.freshVerificationAction, replayed: response.replayed };
  },
  replanCandidateAction: async (actionId: string, payload: { candidateVersionId: string; expectedRunStateVersion: number; reason: string; idempotencyKey: string }) => {
    const response = await request<AgentRunDetail & { candidateAction: import("./types").AgentCandidateAction; candidateReplanReturn: import("./types").AgentCandidateReplanReturn; replayed: boolean }>(
      `/api/candidate-actions/${encodeURIComponent(actionId)}/replan`,
      { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
    );
    return { ...normalizeAgentRunDetail(response), candidateAction: response.candidateAction, candidateReplanReturn: response.candidateReplanReturn, replayed: response.replayed };
  },
  decideCandidateReplan: async (actionId: string, payload: { replanReturnId: string; decision: "approved" | "rejected"; expectedPlanHash: string; expectedVerificationHash: string; reason: string; idempotencyKey: string }) => {
    const response = await request<AgentRunDetail & { candidateAction: import("./types").AgentCandidateAction; candidateReplanReturn: import("./types").AgentCandidateReplanReturn; candidateReplanDecision: import("./types").AgentCandidateReplanDecision }>(
      `/api/candidate-actions/${encodeURIComponent(actionId)}/replan-decision`,
      { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
    );
    return { ...normalizeAgentRunDetail(response), candidateAction: response.candidateAction, candidateReplanReturn: response.candidateReplanReturn, candidateReplanDecision: response.candidateReplanDecision };
  },
  generateCandidateFromReplan: async (actionId: string, payload: { candidateVersionId: string; expectedRunStateVersion: number; replanReturnId: string; replanDecisionId: string; expectedReplanReturnHash: string; expectedReplanDecisionHash: string; reason: string; idempotencyKey: string; proposalDesign?: { hypothesisId: string; objective: string; variable: string; baselineValue: string; testValue: string; fixedVariables: Record<string, string>; controls: string[]; measurement: string; expectedOutcome: string; falsifyingOutcome: string; rationale: string; sourceSpanIds: string[]; safetyBoundaries: string[]; stopConditions: string[] } }) => {
    const response = await request<AgentRunDetail & { candidateAction: import("./types").AgentCandidateAction; candidateReplanGenerationReturn: import("./types").AgentCandidateReplanGenerationReturn; freshVerificationAction: import("./types").AgentCandidateAction; replayed: boolean }>(
      `/api/candidate-actions/${encodeURIComponent(actionId)}/generate-replacement`,
      { method: "POST", body: JSON.stringify({ ...payload, ...(payload.proposalDesign ? { proposalDesign: { ...payload.proposalDesign, researcherConfirmed: true } } : {}), researcherConfirmed: true }) }
    );
    return { ...normalizeAgentRunDetail(response), candidateAction: response.candidateAction, candidateReplanGenerationReturn: response.candidateReplanGenerationReturn, freshVerificationAction: response.freshVerificationAction, replayed: response.replayed };
  },
  generateCriticalCandidateReplacement: async (actionId: string, payload: { candidateVersionId: string; expectedRunStateVersion: number; reason: string; idempotencyKey: string; proposalDesign?: { hypothesisId: string; objective: string; variable: string; baselineValue: string; testValue: string; fixedVariables: Record<string, string>; controls: string[]; measurement: string; expectedOutcome: string; falsifyingOutcome: string; rationale: string; sourceSpanIds: string[]; safetyBoundaries: string[]; stopConditions: string[] } }) => {
    const response = await request<AgentRunDetail & { candidateAction: import("./types").AgentCandidateAction; candidateCriticalGenerationReturn: import("./types").AgentCandidateCriticalGenerationReturn; freshVerificationAction: import("./types").AgentCandidateAction; replayed: boolean }>(
      `/api/candidate-actions/${encodeURIComponent(actionId)}/generate-critical-replacement`,
      { method: "POST", body: JSON.stringify({ ...payload, ...(payload.proposalDesign ? { proposalDesign: { ...payload.proposalDesign, researcherConfirmed: true } } : {}), researcherConfirmed: true }) }
    );
    return { ...normalizeAgentRunDetail(response), candidateAction: response.candidateAction, candidateCriticalGenerationReturn: response.candidateCriticalGenerationReturn, freshVerificationAction: response.freshVerificationAction, replayed: response.replayed };
  },
  closeCandidateFinding: (findingId: string, payload: { candidateVersionId: string; reason: string; idempotencyKey: string }) => request<{ candidate: AgentCandidate; action?: import("./types").AgentCandidateAction; created: boolean }>(
    `/api/candidate-findings/${encodeURIComponent(findingId)}/close`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createEntropyAudit: (runId: string, payload: { resources: Array<Record<string, unknown>>; baseline?: Record<string, number>; reason?: string; idempotencyKey: string }) => request<{ audit: AgentEntropyAudit; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/entropy-audits`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  recordHumanIntervention: (runId: string, payload: { stepId?: string; interventionType: string; reason: string; avoidable: boolean; burdenLevel: number; burdenMinutes: number; harnessGap?: string; changedResourceIds?: string[]; idempotencyKey: string }) => request<{ intervention: AgentHumanIntervention; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/interventions`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  recordCompletion: (runId: string, payload: { resourceState?: Record<string, number>; researcherAcceptedLimited?: boolean; outcomeRecordHash?: string; environment?: Record<string, unknown>; traceCounts?: Record<string, number>; reason?: string; idempotencyKey: string }) => request<{ completion: AgentCompletionRecord; episode: AgentEpisodePackage; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/completion`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createContextBranch: (runId: string, payload: { parentContextManifestId: string; branchItemId: string; objective: string; inputRefs: string[]; allowedSourceSpanIds: string[]; allowedArtifactIds: string[]; allowedMemoryIds: string[]; maxTokens: number; maxToolCalls: number; maxDurationSeconds: number; idempotencyKey: string }) => request<{ branch: AgentContextBranch; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/context-branches`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  returnContextBranch: (branchId: string, payload: { status: "completed" | "limited" | "failed"; summary: string; sourceSpanIds: string[]; artifactIds: string[]; memoryIds: string[]; findings: Array<Record<string, unknown>>; unknowns: string[]; conflicts: string[]; tokensUsed: number }) => request<{ branch: AgentContextBranch; returnRecord: Record<string, unknown> }>(
    `/api/context-branches/${encodeURIComponent(branchId)}/return`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  foldContextBranch: (branchId: string) => request<{ branch: AgentContextBranch; fold: Record<string, unknown> }>(
    `/api/context-branches/${encodeURIComponent(branchId)}/fold`,
    { method: "POST", body: JSON.stringify({ researcherConfirmed: true }) }
  ),
  createContextCheckpoint: (runId: string, payload: { contextManifestId: string; nextGoal: string; idempotencyKey: string }) => request<{ checkpoint: AgentContextCheckpoint; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/context-checkpoints`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  resumeContextCheckpoint: (checkpointId: string, payload: { reason: string; idempotencyKey: string }) => request<{ resume: AgentContextResumeEvent; created: boolean }>(
    `/api/context-checkpoints/${encodeURIComponent(checkpointId)}/resume`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createContextProcessEvaluationCase: (runId: string, payload: { name: string; baselineContextManifestId: string; evaluatedContextManifestId: string; checkpointId: string; expectedRequiredIds: string[]; expectedSourceRefs: string[]; allowedContextIds: string[]; allowedSourceRefs: string[]; expectedFoldIds: string[]; thresholds: { minRequiredIdRecall: number; minSourceRecall: number; minTokenReductionRatio: number }; requireMaskingEvidence: boolean; reason: string; idempotencyKey: string }) => request<{ case: AgentContextProcessEvaluationCase; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/context-process-evaluation-cases`,
    { method: "POST", body: JSON.stringify({ ...payload, split: "held-out", researcherConfirmed: true }) }
  ),
  executeContextProcessEvaluationCase: (runId: string, caseId: string, payload: { reason: string; idempotencyKey: string }) => request<{ run: AgentContextProcessEvaluationRun; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/context-process-evaluation-cases/${encodeURIComponent(caseId)}/run`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  proposeContextDelta: (payload: { targetScopeType: string; targetScopeId: string; operation?: string; targetPlaybookItemId?: string | null; lesson: { category: string; content: string; evidence?: Record<string, unknown>; applicability?: Record<string, unknown>; nonApplicability?: string[] }; expectedBenefit: string; risk: string; createdByReflectorId: string; confidence?: number; idempotencyKey: string }) => request<{ delta: AgentContextDelta; created: boolean }>(
    "/api/context-deltas",
    { method: "POST", body: JSON.stringify(payload) }
  ),
  applyContextDelta: (deltaId: string, payload: { reason: string; idempotencyKey: string }) => request<{ delta: AgentContextDelta }>(
    `/api/context-deltas/${encodeURIComponent(deltaId)}/apply`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  evaluateContextDeltaConflict: (deltaId: string) => request<Record<string, unknown>>(`/api/context-deltas/${encodeURIComponent(deltaId)}/conflict-evaluation`, { method: "POST" }),
  createContextDeltaEvaluationCase: (deltaId: string, payload: { runId: string; name: string; expectedEffect: "helpful"|"no-change"|"harmful"; baselineOutcome: Record<string, number|boolean>; candidateOutcome: Record<string, number|boolean>; reason: string; idempotencyKey: string }) => request<{case: import("./types").AgentContextDeltaEvaluationAudit["cases"][number];created:boolean}>(`/api/context-deltas/${encodeURIComponent(deltaId)}/evaluation-cases`,{method:"POST",body:JSON.stringify({...payload,split:"held-out",researcherConfirmed:true})}),
  runContextDeltaEvaluationCase: (deltaId:string,caseId:string,payload:{reason:string;idempotencyKey:string})=>request<{run:import("./types").AgentContextDeltaEvaluationAudit["runs"][number];created:boolean}>(`/api/context-deltas/${encodeURIComponent(deltaId)}/evaluation-cases/${encodeURIComponent(caseId)}/run`,{method:"POST",body:JSON.stringify({...payload,researcherConfirmed:true})}),
  createContextDeltaEvaluationSet:(deltaId:string,payload:{evaluationRunIds:string[];reason:string;idempotencyKey:string})=>request<{set:import("./types").AgentContextDeltaEvaluationAudit["sets"][number];created:boolean}>(`/api/context-deltas/${encodeURIComponent(deltaId)}/evaluation-sets`,{method:"POST",body:JSON.stringify({...payload,researcherConfirmed:true})}),
  rollbackContextDelta:(deltaId:string,payload:{playbookItemId:string;evaluationSetId:string;expectedDeltaHash:string;expectedSetHash:string;reason:string;idempotencyKey:string})=>request<{rollback:import("./types").AgentContextDeltaEvaluationAudit["rollbacks"][number];created:boolean}>(`/api/context-deltas/${encodeURIComponent(deltaId)}/rollback`,{method:"POST",body:JSON.stringify({...payload,researcherConfirmed:true})}),
  triggerContextReflection:(runId:string)=>request<Record<string,unknown>>(`/api/agent-runs/${encodeURIComponent(runId)}/context-reflection`,{method:"POST"}),
  runAutomaticEntropyAudit:(runId:string)=>request<Record<string,unknown>>(`/api/agent-runs/${encodeURIComponent(runId)}/entropy-audits/automatic`,{method:"POST"}),
  cleanupEntropy: (
    runId: string,
    payload: {
      auditId: string;
      resourceId: string;
      category: string;
      action: string;
      reason: string;
      idempotencyKey: string;
    }
  ) => request<Record<string, unknown>>(
    `/api/agent-runs/${encodeURIComponent(runId)}/entropy-cleanup`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createEpisodeExport: (
    episodeId: string,
    payload: { reason: string; idempotencyKey: string }
  ) => request<{ exportRecord: import("./types").AgentEpisodeFileExport; created: boolean }>(
    `/api/episode-packages/${encodeURIComponent(episodeId)}/exports`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  getEpisodeExports: (episodeId: string) => request<{
    exports: import("./types").AgentEpisodeFileExport[];
  }>(`/api/episode-packages/${encodeURIComponent(episodeId)}/exports`),
  getChemistryModelRuntime: () => request<import("./types").ChemistryModelRuntimeStatus>(
    "/api/agent/chemistry-model"
  ),
  getRunChemistryModelAudit: (runId: string) => request<import("./types").ChemistryModelRunAudit>(
    `/api/agent-runs/${encodeURIComponent(runId)}/chemistry-model`
  ),
  createChemistryModelPrediction: (
    runId: string,
    payload: { profileId: string; profileVersion: number; reactants: string[]; reagents: string[]; topK: number; reason: string; idempotencyKey: string }
  ) => request<{ prediction: import("./types").ChemistryModelPrediction; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/chemistry-model/predictions`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createChemistryModelEvaluationCase: (
    runId: string,
    payload: { profileId: string; profileVersion: number; split: "calibration" | "held-out"; reactants: string[]; reagents: string[]; expectedProductSmiles: string[]; reason: string; idempotencyKey: string }
  ) => request<{ case: import("./types").ChemistryModelEvaluationCase; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/chemistry-model/evaluation-cases`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  runChemistryModelEvaluationCase: (
    runId: string,
    caseId: string,
    payload: { topK: number; reason: string; idempotencyKey: string }
  ) => request<{ run: import("./types").ChemistryModelEvaluationRun; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/chemistry-model/evaluation-cases/${encodeURIComponent(caseId)}/run`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createChemistryModelEvaluationSet: (
    payload: { evaluationRunIds: string[]; minHeldOutCases: number; minTop1Accuracy: number; minTopKAccuracy: number; reason: string; idempotencyKey: string }
  ) => request<{ set: import("./types").ChemistryModelEvaluationSet; created: boolean; upgradedProfile: import("./types").ModelProviderProfile | null }>(
    "/api/agent/chemistry-model/evaluation-sets",
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  getWorkflowAdvanceAudit: (runId: string) => request<{ events: import("./types").WorkflowAdvanceEvent[] }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/advance`
  ),
  advanceWorkflow: (
    runId: string,
    payload: { query?: string; maxResults?: number; reason: string; idempotencyKey: string }
  ) => request<{ detail: AgentRunDetail; event: import("./types").WorkflowAdvanceEvent; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/advance`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  advanceWorkflowUntilGate: (runId: string, payload: { query?: string; maxResults?: number; maxActions?: number; reason: string; idempotencyKey: string }) => request<{ detail: AgentRunDetail; events: import("./types").WorkflowAdvanceEvent[]; stop: Record<string, unknown>; exhausted: boolean }>(`/api/agent-runs/${encodeURIComponent(runId)}/advance-until-gate`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  getResearchModeEvaluations: () => request<import("./types").ResearchModeEvaluationAudit>(
    "/api/research-mode-evaluations"
  ),
  getModelProviderAdapterEvaluations: () => request<{
    evaluations: import("./types").ModelProviderAdapterEvaluation[];
  }>("/api/agent/model-provider-evaluations"),
  evaluateModelProviderAdapter: (
    profileId: string,
    profileVersion: number,
    payload: { reason: string; idempotencyKey: string }
  ) => request<{
    evaluation: import("./types").ModelProviderAdapterEvaluation;
    created: boolean;
    upgradedProfile: import("./types").ModelProviderProfile | null;
  }>(
    `/api/agent/model-providers/${encodeURIComponent(profileId)}/versions/${profileVersion}/evaluate-adapter`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  experimentDesignRuntime: () => request<import("./types").ExperimentDesignRuntime>("/api/agent/experiment-design"),
  createExperimentDesignEvaluationCase: (payload: { name: string; researchMode: import("./types").ResearchMode; split: "calibration" | "held-out"; definition: import("./types").ExperimentDesignEvaluationCase["definition"]; reason: string; idempotencyKey: string }) => request<{ evaluationCase: import("./types").ExperimentDesignEvaluationCase; created: boolean }>("/api/agent/experiment-design/evaluation-cases", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  registerCanonicalExperimentDesignEvaluationCases: (payload: { reason: string; idempotencyKey: string }) => request<{ cases: Array<{ evaluationCase: import("./types").ExperimentDesignEvaluationCase; created: boolean }> }>("/api/agent/experiment-design/canonical-evaluation-cases", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  runExperimentDesignEvaluationCase: (caseId: string, payload: { profileId: string; profileVersion: number; reason: string; idempotencyKey: string }) => request<{ evaluationRun: import("./types").ExperimentDesignEvaluationRun; created: boolean }>(`/api/agent/experiment-design/evaluation-cases/${encodeURIComponent(caseId)}/run`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  createExperimentDesignEvaluationSet: (payload: { profileId: string; profileVersion: number; profileHash: string; evaluationRunIds: string[]; reason: string; idempotencyKey: string }) => request<{ evaluationSet: import("./types").ExperimentDesignEvaluationSet; created: boolean }>("/api/agent/experiment-design/evaluation-sets", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  decideExperimentDesignDeployment: (payload: { profileId: string; profileVersion: number; expectedProfileHash: string; evaluationSetId: string; expectedSetHash: string; action: "activate" | "deactivate" | "reject"; reason: string; idempotencyKey: string }) => request<{ decision: Record<string, unknown>; created: boolean }>("/api/agent/experiment-design/deployment", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  createResearchModeEvaluationCase: (
    payload: { researchMode: import("./types").ResearchMode; scenario: "plan-boundary" | "experiment-boundary"; split: "calibration" | "held-out"; reason: string; idempotencyKey: string }
  ) => request<{ case: import("./types").ResearchModeEvaluationCase; created: boolean }>(
    "/api/research-mode-evaluations/cases",
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  runResearchModeEvaluationCase: (
    caseId: string,
    payload: { idempotencyKey: string }
  ) => request<{ run: import("./types").ResearchModeEvaluationRun; created: boolean }>(
    `/api/research-mode-evaluations/cases/${encodeURIComponent(caseId)}/run`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createResearchModeEvaluationSet: (
    payload: { evaluationRunIds: string[]; minCasesPerMode: number; reason: string; idempotencyKey: string }
  ) => request<{ set: import("./types").ResearchModeEvaluationSet; created: boolean }>(
    "/api/research-mode-evaluations/sets",
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createTeamPlan: (runId: string, payload: { supervisorAgentId: string; objective: string; workers: Array<Record<string, unknown>>; maxWorkers: number; sharedMemoryIds: string[]; idempotencyKey: string }) => request<{ plan: AgentTeamPlan; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/team-plans`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  createTeamHandoff: (planId: string, payload: { taskKey: string; sourceArtifactIds?: string[]; sourceSpanIds?: string[]; memoryIds?: string[]; knownUnknowns?: string[]; conflicts?: string[]; returnArtifact: { type: string; schemaVersion: string }; idempotencyKey: string }) => request<{ handoff: Record<string, unknown>; created: boolean }>(
    `/api/team-plans/${encodeURIComponent(planId)}/handoffs`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  createTeamReturn: (planId: string, payload: { taskKey: string; status: string; returnArtifact: { type: string; schemaVersion: string }; sourceArtifactIds?: string[]; sourceSpanIds?: string[]; claims?: Array<Record<string, unknown>>; unknowns?: string[]; conflicts?: string[]; idempotencyKey: string }) => request<{ returnRecord: Record<string, unknown>; created: boolean }>(
    `/api/team-plans/${encodeURIComponent(planId)}/returns`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  executeTeamPlan: (planId: string, payload: { idempotencyKey: string }) => request<{ plan: AgentTeamPlan; merge: Record<string, unknown>; verification: AgentTeamPlan["mergeVerifications"][number]; replayed: boolean }>(`/api/team-plans/${encodeURIComponent(planId)}/execute`, { method: "POST", body: JSON.stringify(payload) }),
  cancelTeamPlan: (planId: string, payload: { reason: string; idempotencyKey: string }) => request<{ plan: AgentTeamPlan; replayed: boolean }>(`/api/team-plans/${encodeURIComponent(planId)}/cancel`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  retryTeamTask: (planId: string, taskKey: string, payload: { changedStrategy: string; revisedObjective: string | null; reason: string; idempotencyKey: string }) => request<{ plan: AgentTeamPlan; merge: Record<string, unknown>; verification: AgentTeamPlan["mergeVerifications"][number]; replayed: boolean }>(`/api/team-plans/${encodeURIComponent(planId)}/tasks/${encodeURIComponent(taskKey)}/retry`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  generateExperimentDesign: (runId: string, payload: { hypothesisId: string; reason: string; idempotencyKey: string }) => requestAgentRunDetail(`/api/agent-runs/${encodeURIComponent(runId)}/experiment-design`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  createExperimentProposal: (runId: string, payload: { hypothesisId: string; stepId: string; objective: string; variable: string; baselineValue: string; testValue: string; fixedVariables: Record<string, unknown>; controls: string[]; measurement: string; expectedOutcome: string; falsifyingOutcome: string; rationale: string; sourceSpanIds: string[]; safetyBoundaries: string[]; stopConditions: string[]; idempotencyKey: string }) => request<{ candidate: AgentCandidate; approval: ScientificCandidateApproval; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/experiment-proposals`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  scientificLoopInputs: (runId: string) => request<ScientificLoopInputs>(
    `/api/agent-runs/${encodeURIComponent(runId)}/scientific-loop-inputs`
  ),
  submitProposalExperimentResult: (runId: string, proposalCandidateId: string, payload: V2ExperimentResultPayload) => request<{ link: Record<string, unknown>; experimentResult: Record<string, unknown>; metrics: Record<string, number>; analysisCandidate: AgentCandidate | null; analysisError: { code: string; message: string } | null }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/proposals/${encodeURIComponent(proposalCandidateId)}/result`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  createNextRunFromAnalysis: (sourceRunId: string, analysisCandidateId: string, payload: { researcherInstruction: string; reason: string; idempotencyKey: string }) => request<{ handoff: Record<string, unknown>; targetRun: AgentRunDetail; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(sourceRunId)}/analyses/${encodeURIComponent(analysisCandidateId)}/next-run`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createResultAnalysis: (runId: string, payload: { proposalCandidateId: string; experimentResultId: string; observedValue?: number | null; expectedValue?: number | null; tolerance?: number | null; limitations: string[]; stepId: string; idempotencyKey: string }) => request<{ candidate: AgentCandidate; approval: ScientificCandidateApproval; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/result-analyses`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  decideScientificCandidateApproval: (approvalId: string, decision: "approved" | "rejected", reason: string) => requestAgentRunDetail(
    `/api/scientific-candidate-approvals/${encodeURIComponent(approvalId)}/decision`,
    { method: "POST", body: JSON.stringify({ decision, reason, researcherConfirmed: true }) }
  ),
  planAgenticRetrieval: (runId: string, payload: { agentId: string; roleId: string; queryText: string; researchMode: string; maxWorkers: number; maxToolCalls: number; maxTokens: number; maxDurationSeconds: number; maxRounds: number; evidenceCoverageTarget: number; allowedChannels: string[]; reason: string; idempotencyKey: string }) => request<{ plan: AgenticRetrievalPlan; created: boolean }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/agentic-retrieval/plans`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  decideEmbeddingProfile: (profileId: string, profileVersion: number, payload: { evaluationId: string; decision: "approved" | "rejected"; expectedProfileContentHash: string; expectedEvaluationHash: string; modelDigest: string; reason: string; idempotencyKey: string }) => request<AgentEmbeddingRuntimeStatus["approvals"][number]>(
    `/api/embedding-profiles/${encodeURIComponent(profileId)}/versions/${profileVersion}/decision`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  agentPythonWorker: () => request<AgentPythonWorkerStatus>("/api/agent/python-worker"),
  providerHealth: () => request<ProviderHealthStatus>("/api/agent/provider-health"),
  recoveryScheduler: (projectId: string) => request<RecoverySchedulerStatus>(
    `/api/projects/${encodeURIComponent(projectId)}/recovery-scheduler`
  ),
  cancelRecoveryJob: (projectId: string, jobId: string, reason: string) => request<RecoverySchedulerStatus>(
    `/api/projects/${encodeURIComponent(projectId)}/recovery-jobs/${encodeURIComponent(jobId)}/cancel`,
    { method: "POST", body: JSON.stringify({ reason, researcherConfirmed: true }) }
  ),
  requeueRecoveryJob: (projectId: string, jobId: string, payload: { checkpointId: string; expectedRunStateVersion: number; reason: string }) => request<RecoverySchedulerStatus>(
    `/api/projects/${encodeURIComponent(projectId)}/recovery-jobs/${encodeURIComponent(jobId)}/requeue`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  retrievalEvaluations: (projectId: string) => request<RetrievalEvaluationsResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/retrieval-evaluations`
  ),
  episodeEvaluations: (projectId: string) => request<EpisodeEvaluationsResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/episode-evaluations`
  ),
  createEpisodeEvaluationCase: (projectId: string, payload: { name: string; episodePackageIds: string[]; reason: string; idempotencyKey: string; researcherConfirmed: true }) =>
    request<{ case: EpisodeEvaluationsResponse["cases"][number]; created: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/episode-evaluation-cases`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  runEpisodeEvaluationCase: (caseId: string, payload: { reason: string; idempotencyKey: string; researcherConfirmed: true }) =>
    request<{ run: EpisodeEvaluationsResponse["runs"][number]; created: boolean }>(
      `/api/episode-evaluation-cases/${encodeURIComponent(caseId)}/run`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  createEpisodeEvaluationSet: (projectId: string, payload: { caseIds: string[]; minCases: number; reason: string; idempotencyKey: string; researcherConfirmed: true }) =>
    request<{ set: EpisodeEvaluationsResponse["sets"][number]; created: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/episode-evaluation-sets`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  createRetrievalEvaluation: (projectId: string, payload: RetrievalEvaluationPayload) => request<RetrievalEvaluationsResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/retrieval-evaluations`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  rerunRetrievalEvaluation: (caseId: string) => request<RetrievalEvaluationsResponse>(
    `/api/retrieval-evaluation-cases/${encodeURIComponent(caseId)}/run`,
    { method: "POST" }
  ),
  agentRuns: (projectId: string) => request<{ runs: AgentRun[] }>(
    `/api/projects/${encodeURIComponent(projectId)}/agent-runs`
  ),
  createAgentRun: (projectId: string, payload: AgentRunPayload) => requestAgentRunDetail(
    `/api/projects/${encodeURIComponent(projectId)}/agent-runs`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  agentRun: (runId: string) => requestAgentRunDetail(
    `/api/agent-runs/${encodeURIComponent(runId)}`
  ),
  agentRunSecurity: (runId: string) => request<AgentRunSecurityStatus>(
    `/api/agent-runs/${encodeURIComponent(runId)}/security`
  ),
  planAgentRun: (runId: string) => requestAgentRunDetail(
    `/api/agent-runs/${encodeURIComponent(runId)}/plan`,
    { method: "POST" }
  ),
  executeAgentRun: (runId: string) => requestAgentRunDetail(
    `/api/agent-runs/${encodeURIComponent(runId)}/execute`,
    { method: "POST" }
  ),
  retrieveAgentRunLiterature: (runId: string, payload: AgentLiteratureRetrievalPayload) => requestAgentRunDetail(
    `/api/agent-runs/${encodeURIComponent(runId)}/retrieve`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  auditAgentRunReactionInput: (runId: string, payload: AgentReactionInputAuditPayload) => requestAgentRunDetail(
    `/api/agent-runs/${encodeURIComponent(runId)}/reaction-input-audit`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  recoverAgentRun: (runId: string, payload: AgentRecoveryPayload) => requestAgentRunDetail(
    `/api/agent-runs/${encodeURIComponent(runId)}/recovery`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  createAgentMemoryCandidate: (runId: string, payload: { scopeType: "agent-private" | "run-shared" | "project"; scopeId: string; memoryType: "working" | "episodic" | "semantic" | "procedural" | "preference"; content: Record<string, unknown>; sourceRefs: string[]; confidence: number; importance: number; informationCutoff: string | null; ownerAgentId: string | null; createdInStepId: string | null }) => request<AgentMemoryItem>(`/api/agent-runs/${encodeURIComponent(runId)}/memory-candidates`, { method: "POST", body: JSON.stringify(payload) }),
  verifyAgentMemory: (memoryId: string, payload: { reason: string; idempotencyKey: string }) => request<AgentMemoryVerification>(`/api/agent-memories/${encodeURIComponent(memoryId)}/verify`, { method: "POST", body: JSON.stringify(payload) }),
  promoteAgentMemory: (memoryId: string, payload: { verificationId: string; expectedCandidateHash: string; expectedVerificationHash: string; targetScopeType: "project" | "program"; targetScopeId: string; projectId: string | null; programId: string | null; verifiedBy: string; reason: string; idempotencyKey: string }) => request<AgentMemoryItem>(`/api/agent-memories/${encodeURIComponent(memoryId)}/promote`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  userPreferences: () => request<UserPreferenceMemoryResponse>("/api/agent/user-preferences"),
  rememberUserPreference: (payload: { key: string; value: string; applicability: string[]; reason: string; idempotencyKey: string }) => request<{ memory: AgentMemoryItem; created: boolean }>("/api/agent/user-preferences", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  reviseUserPreference: (memoryId: string, payload: { key: string; value: string; applicability: string[]; reason: string; idempotencyKey: string }) => request<{ memory: AgentMemoryItem; created: boolean }>(`/api/agent/user-preferences/${encodeURIComponent(memoryId)}/revise`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  forgetUserPreference: (memoryId: string, payload: { reason: string; idempotencyKey: string }) => request<{ memory: AgentMemoryItem; created: boolean }>(`/api/agent/user-preferences/${encodeURIComponent(memoryId)}/forget`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  transitionAgentMemory: (memoryId: string, payload: { action: "expire" | "archive" | "revoke"; reason: string; idempotencyKey: string }) => request<AgentMemoryItem>(
    `/api/agent-memories/${encodeURIComponent(memoryId)}/lifecycle`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createAgentMemoryRelation: (runId: string, payload: { sourceMemoryId: string; targetMemoryId: string; relationshipType: "supersedes" | "supports" | "contradicts" | "derived-from"; rationale: string; sourceRefs: string[]; idempotencyKey: string }) => request<AgentMemoryRelation>(
    `/api/agent-runs/${encodeURIComponent(runId)}/memory-relations`,
    { method: "POST", body: JSON.stringify({ ...payload, createdBy: "researcher", researcherConfirmed: true }) }
  ),
  createAgentMemoryManifest: (runId: string, payload: { agentId: string; roleId: string; purpose: string; queryText?: string; softTokenBudget: number; hardTokenLimit: number; maxItems: number; relationshipTokenBudget: number; idempotencyKey: string }) => request<AgentMemoryManifest>(
    `/api/agent-runs/${encodeURIComponent(runId)}/memory-manifests`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  decideAgentMemoryManifest: (manifestId: string, payload: { action: "use-bounded" | "increase-budget" | "include-selected" | "cancel"; requestedMemoryIds: string[]; requestedSoftTokenBudget: number | null; reason: string; idempotencyKey: string }) => request<AgentMemoryManifest>(
    `/api/memory-manifests/${encodeURIComponent(manifestId)}/decision`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  createAgentEvidenceDraft: (runId: string) => requestAgentRunDetail(
    `/api/agent-runs/${encodeURIComponent(runId)}/evidence-draft`,
    { method: "POST" }
  ),
  createAgentResearchDrafts: (runId: string) => requestAgentRunDetail(
    `/api/agent-runs/${encodeURIComponent(runId)}/research-drafts`,
    { method: "POST" }
  ),
  confirmAgentResearcherReactionStructure: (runId: string, payload: { artifactId: string; expectedArtifactVersion: number; expectedRunStateVersion: number; reactants: Array<{ name: string; smiles: string }>; products: Array<{ name: string; smiles: string }>; reason: string }) => requestAgentRunDetail(
    `/api/agent-runs/${encodeURIComponent(runId)}/researcher-reaction-structure`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  promoteAgentResearchDrafts: (runId: string, payload: AgentDraftPromotionPayload) => request<AgentDraftPromotionResponse>(
    `/api/agent-runs/${encodeURIComponent(runId)}/promote-records`,
    { method: "POST", body: JSON.stringify(payload) }
  ),
  cancelAgentRun: (runId: string, reason: string) => requestAgentRunDetail(
    `/api/agent-runs/${encodeURIComponent(runId)}/cancel`,
    { method: "POST", body: JSON.stringify({ reason, researcherConfirmed: true }) }
  ),
  killAgentRun: (runId: string, reason: string) => request<AgentRunSecurityStatus>(
    `/api/agent-runs/${encodeURIComponent(runId)}/kill-switch`,
    { method: "POST", body: JSON.stringify({ reason, researcherConfirmed: true }) }
  ),
  decideApproval: (
    approvalRequestId: string,
    decision: "approved" | "rejected",
    reason: string
  ) => requestAgentRunDetail(
    `/api/approval-requests/${encodeURIComponent(approvalRequestId)}/decision`,
    { method: "POST", body: JSON.stringify({ decision, reason, researcherConfirmed: true }) }
  ),
  decideRequirement: (runId: string, requirementId: string, payload: { expectedCurrentStatus: "pending" | "limited" | "failed"; status: "verified" | "limited" | "failed"; reason: string; evidenceArtifactIds: string[]; evidenceCandidateVersionIds: string[] }) => request<{ requirements: AgentRunDetail["requirements"]; events: AgentRunDetail["requirementReviewEvents"] }>(
    `/api/agent-runs/${encodeURIComponent(runId)}/requirements/${encodeURIComponent(requirementId)}/decision`,
    { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }
  ),
  researchBrief: (projectId: string) => request<ResearchBriefResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/research-brief`
  ),
  saveResearchBrief: (projectId: string, payload: ResearchBriefPayload) =>
    request<ResearchBriefResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/research-brief`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  projectConversation: (projectId: string) => request<ProjectConversationState>(`/api/projects/${encodeURIComponent(projectId)}/conversation`),
  literatureDenseRuntime: (projectId: string) => request<import("./types").LiteratureDenseRuntime>(`/api/projects/${encodeURIComponent(projectId)}/literature-dense`),
  registerLiteratureDenseProfile: (projectId: string, reason: string) => request<Record<string, unknown>>(`/api/projects/${encodeURIComponent(projectId)}/literature-dense/profiles/register`, { method: "POST", body: JSON.stringify({ reason, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  buildLiteratureEmbeddings: (projectId: string, payload: { profileId: string; profileVersion: number; informationCutoff: string; reason: string }) => request<Record<string, unknown>>(`/api/projects/${encodeURIComponent(projectId)}/literature-dense/embeddings/build`, { method: "POST", body: JSON.stringify({ ...payload, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  createLiteratureDenseCase: (projectId: string, payload: { profileId: string; profileVersion: number; name: string; queryText: string; expectedSourceRefs: string[]; informationCutoff: string; maxResults: number; reason: string }) => request<Record<string, unknown>>(`/api/projects/${encodeURIComponent(projectId)}/literature-dense/cases`, { method: "POST", body: JSON.stringify({ ...payload, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  runLiteratureDenseCase: (caseId: string) => request<Record<string, unknown>>(`/api/literature-dense/cases/${encodeURIComponent(caseId)}/run`, { method: "POST", body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  createLiteratureDenseSet: (projectId: string, runIds: string[], reason: string) => request<Record<string, unknown>>(`/api/projects/${encodeURIComponent(projectId)}/literature-dense/sets`, { method: "POST", body: JSON.stringify({ runIds, reason, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  buildLiteratureDenseIndex: (projectId: string, evaluationSetId: string, reason: string) => request<Record<string, unknown>>(`/api/projects/${encodeURIComponent(projectId)}/literature-dense/index-builds`, { method: "POST", body: JSON.stringify({ evaluationSetId, reason, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  evaluateLiteratureDenseParity: (buildId: string, reason: string) => request<Record<string, unknown>>(`/api/literature-dense/index-builds/${encodeURIComponent(buildId)}/parity`, { method: "POST", body: JSON.stringify({ reason, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  decideLiteratureDenseDeployment: (projectId: string, payload: Record<string, unknown>) => request<Record<string, unknown>>(`/api/projects/${encodeURIComponent(projectId)}/literature-dense/deployment`, { method: "POST", body: JSON.stringify({ ...payload, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  webResearchRuntime: () => request<import("./types").WebResearchRuntime>("/api/agent/web-research"),
  registerWebResearchProfile: (reason: string) => request<Record<string, unknown>>("/api/agent/web-research/profiles", { method: "POST", body: JSON.stringify({ reason, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  createWebResearchCase: (payload: Record<string, unknown>) => request<Record<string, unknown>>("/api/agent/web-research/cases", { method: "POST", body: JSON.stringify({ ...payload, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  runWebResearchCase: (caseId: string) => request<Record<string, unknown>>(`/api/agent/web-research/cases/${encodeURIComponent(caseId)}/run`, { method: "POST", body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  createWebResearchSet: (runIds: string[], reason: string) => request<Record<string, unknown>>("/api/agent/web-research/sets", { method: "POST", body: JSON.stringify({ runIds, reason, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  decideWebResearchDeployment: (payload: Record<string, unknown>) => request<Record<string, unknown>>("/api/agent/web-research/deployment", { method: "POST", body: JSON.stringify({ ...payload, idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }) }),
  conversationSupervisorRuntime: () => request<import("./types").ConversationSupervisorRuntime>("/api/agent/conversation-supervisor"),
  decideConversationSupervisorDeployment: (payload: { profileId: string; profileVersion: number; expectedProfileHash: string; evaluationSetId: string; expectedSetHash: string; action: "activate" | "deactivate" | "reject"; reason: string; idempotencyKey: string }) => request<{ deployment: Record<string, unknown>; created: boolean }>("/api/agent/conversation-supervisor/deployment", { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  sendConversationMessage: (projectId: string, payload: { message: string; conversationLanguage: "auto" | "zh" | "en"; idempotencyKey: string }) => request<ProjectConversationState>(`/api/projects/${encodeURIComponent(projectId)}/conversation/messages`, { method: "POST", body: JSON.stringify(payload) }),
  submitConversationRequest: (projectId: string, payload: { message: string; privacy: "private-local" | "public-safe"; idempotencyKey: string }) => request<ProjectConversationState>(`/api/projects/${encodeURIComponent(projectId)}/conversation/requests`, { method: "POST", body: JSON.stringify(payload) }),
  approveConversationBrief: (intakeId: string, payload: { brief: ResearchBriefPayload; runInstruction: string; harnessLevel: "H0" | "H1" | "H2" | "H3" | "H4"; budget: { maxTokens: number; maxToolCalls: number; maxDurationSeconds: number; maxSteps: number }; reason: string; idempotencyKey: string }) => request<ProjectConversationState>(`/api/conversation-intakes/${encodeURIComponent(intakeId)}/approve-brief`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  decideConversationPlanDiscovery: (intakeId: string, payload: { decision: "approved" | "rejected"; startDiscovery: boolean; publicQuery: string; publicQueryConfirmed: boolean; providers: string[]; queryVariants?: Array<{ purpose: string; query: string }>; maxResults: number; reason: string; idempotencyKey: string }) => request<ProjectConversationState>(`/api/conversation-intakes/${encodeURIComponent(intakeId)}/plan-discovery`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  continueConversationLocalRetrieval: (intakeId: string, payload: { query: string; maxResults: number; modelAssist: boolean; retrievalMode: "lexical" | "agentic"; allowedChannels: Array<"lexical" | "dense" | "graph" | "structure">; maxRounds: number; reason: string; idempotencyKey: string }) => request<ProjectConversationState>(`/api/conversation-intakes/${encodeURIComponent(intakeId)}/local-retrieval`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  advanceConversationWorkflow: (intakeId: string, payload: { query?: string; maxResults: number; maxActions?: number; reason: string; idempotencyKey: string }) => request<ProjectConversationState>(`/api/conversation-intakes/${encodeURIComponent(intakeId)}/advance`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) }),
  resumeConversationAutopilot: (intakeId: string, payload: { maxResults: number; reason: string; idempotencyKey: string }) => request<ProjectConversationState>(`/api/conversation-intakes/${encodeURIComponent(intakeId)}/autopilot-resume`, { method: "POST", body: JSON.stringify({ ...payload, researcherConfirmed: true }) })
};

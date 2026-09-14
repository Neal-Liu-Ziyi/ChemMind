export type ResearchMode = "reaction-optimization" | "reaction-discovery" | "mechanism";
export type ResearchBriefStatus = "draft" | "ready-for-review" | "approved";
export type ApprovedSource =
  | "project-library"
  | "program-library"
  | "researcher-upload"
  | "open-access-web"
  | "licensed-provider";
export type RequestedOutput =
  | "literature-review"
  | "structured-reaction-records"
  | "evidence-drafts"
  | "hypothesis-drafts"
  | "experiment-proposals"
  | "result-analysis";

export interface Program {
  id: string;
  name: string;
  description: string;
  domain: string;
  status: "active" | "archived";
  projectCount: number;
  activeProjectCount: number;
  literatureCount: number;
  evidenceCount: number;
  landscapeCount: number;
  opportunityCount: number;
  protected: boolean;
}

export interface ProgramPayload {
  name: string;
  description: string;
}

export type LandscapeClaimType = "theme" | "known-result" | "competing-approach" | "conflict" | "gap" | "constraint";
export type LandscapeEvidenceRelationship = "supports" | "opposes";
export type OpportunityStatus = "draft" | "under-review" | "prioritized" | "promoted-to-project" | "closed";

export interface LandscapeEvidenceLink {
  id: string;
  evidenceId: string;
  evidenceTitle: string;
  evidenceType: string;
  evidenceSummary: string;
  evidenceSourceLocator: string;
  evidenceProjectId: string;
  evidenceProjectName: string;
  relationship: LandscapeEvidenceRelationship;
  rationale: string;
  createdAt: string;
}

export interface LandscapeClaim {
  id: string;
  programId: string;
  claimType: LandscapeClaimType;
  title: string;
  language: "en" | null;
  statement: string;
  status: "active" | "retired";
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  currentVersion: number;
  retiredAt: string | null;
  evidenceLinks: LandscapeEvidenceLink[];
  opportunityCount: number;
  knowledgeReturnCount: number;
  dependencyCount: number;
  canDelete: boolean;
}

export interface ResearchOpportunity {
  id: string;
  programId: string;
  sourceClaimId: string;
  sourceClaimTitle: string;
  sourceClaimStatement: string;
  title: string;
  researchQuestion: string;
  rationale: string;
  status: OpportunityStatus;
  promotedProjectId: string | null;
  promotedProjectName: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  currentVersion: number;
  knowledgeReturnCount: number;
  canDelete: boolean;
  evidenceLinks: LandscapeEvidenceLink[];
  statusHistory: Array<{ id: string; previousStatus: OpportunityStatus | null; status: OpportunityStatus; note: string; createdBy: string; createdAt: string }>;
}

export interface LandscapeAvailableEvidence {
  id: string;
  title: string;
  summary: string;
  type: string;
  confidence: number | null;
  evidenceBasis: string;
  sourceTitle: string;
  sourceLocator: string;
  availableToSystemAt: string;
  projectId: string;
  projectName: string;
}

export interface ProgramLandscape {
  program: Program;
  claims: LandscapeClaim[];
  opportunities: ResearchOpportunity[];
  availableEvidence: LandscapeAvailableEvidence[];
  metrics: { claimCount: number; gapCount: number; opportunityCount: number; prioritizedCount: number };
}

export interface ProgramGraphLandscapeSummary {
  requiresRefresh?:boolean;
  id: string;
  sequence: number;
  programId: string;
  projectIds: string[];
  informationCutoff: string;
  nodeIds: string[];
  edgeIds: string[];
  sourceRefs: string[];
  snapshotHash: string;
  summaryHash: string;
  verificationHash: string;
  status: "awaiting-review";
  effectiveStatus: "awaiting-review" | "approved" | "rejected";
  summary: {
    version: string;
    title: string;
    inventory: Array<{ entityType: string; count: number; nodeIds: string[]; labels: string[]; projectIds: string[]; sourceRefs: string[] }>;
    relationships: Array<Record<string, unknown>>;
    plannedTargets?:Array<{nodeId:string;projectId:string;label:string;sourceRefs:string[];authority:string}>;
    conflicts: Array<Record<string, unknown>>;
    unknowns: string[];
    sourceRefs: string[];
    projectCoverage: Array<{ projectId: string; nodeCount: number; edgeCount: number }>;
    inferenceUsed: false;
    modelCalls: 0;
    formalLandscapeClaimsWritten: 0;
  };
  verification: { status: "passed" | "failed"; classification: string; findings: Array<{ code: string }>; gates: Record<string, boolean> };
  reason: string;
  createdAt: string;
  decision: null | { id: string; decision: "approved" | "rejected"; reason: string; decisionHash: string; createdAt: string };
}

export interface ProgramExperienceItem {id:string;itemHash:string;scopeType:"program";scopeId:string;programId:string;category:string;content:string;applicability:Record<string,string[]>;nonApplicability:string[];counterexamples:string[];sourceProjectIds:string[];sourceRunIds:string[];supportingRecordIds:string[];privacyClass:string;confidence:number;status:"candidate"|"active"|"conflicted"|"deprecated"|"superseded";version:number;helpfulCount:number;harmfulCount:number;notApplicableCount:number;events:Array<{eventType:string;payload:Record<string,unknown>}>;createdAt:string;}
export interface ProgramExperienceEvaluationAudit {itemIds:string[];audits:Array<{id:string;itemId:string;status:"passed"|"failed";auditHash:string;gates:Record<string,boolean>;leakedIdentifiers:string[]}>;cases:Array<{id:string;itemId:string;targetProjectId:string;name:string;split:"held-out";baselineOutcome:Record<string,number>;candidateOutcome:Record<string,number>}>;runs:Array<{id:string;itemId:string;caseId:string;targetProjectId:string;status:"passed"|"limited"|"failed";harmful:boolean;metrics:Record<string,number>;evaluationHash:string}>;sets:Array<{id:string;itemId:string;status:"passed"|"limited"|"failed";setHash:string;evaluationRunIds:string[]}>;decisions:Array<Record<string,unknown>>;rollbacks:Array<Record<string,unknown>>;}

export interface Project {
  id: string;
  programId: string;
  programName: string;
  name: string;
  objective: string;
  mode: "public-sandbox" | "private-research";
  status: "active" | "archived";
  privacy: string;
  researchMode: ResearchMode | null;
  researchBriefStatus: ResearchBriefStatus | null;
  researchBriefVersion: number | null;
  evidenceCount: number;
  hypothesisCount: number;
  literatureCount: number;
  experimentCount: number;
}

export interface ProjectPayload {
  programId: string;
  name: string;
  objective: string;
  constraints: string[];
  successCriteria: string[];
  budgetNotes: string;
  safetyConstraints: string[];
  stopConditions: string[];
}

export type EvidenceType = "literature" | "success" | "failure" | "unknown" | "observation";
export type EvidenceBasis = "reported" | "observed" | "inferred";
export type EvidenceSourceType = "literature" | "experiment" | "dataset" | "researcher-note" | "instrument" | "system";

export interface EvidenceReferenceUsage {
  hypotheses: number;
  reactions: number;
  landscapeClaims: number;
  opportunities: number;
  inheritedProjects: number;
  knowledgeReturns: number;
  candidates: number;
  experimentPlans?: number;
  modelingDatasets: number;
  total: number;
}

export interface EvidenceRecord {
  id: string;
  projectId: string;
  cycle: number;
  type: EvidenceType;
  title: string;
  summary: string;
  source: string;
  sourceType: EvidenceSourceType;
  sourceTitle: string;
  sourceLocator: string;
  evidenceBasis: EvidenceBasis;
  provenance: Record<string, unknown>;
  confidence: number | null;
  supersededByEvidenceId?: string | null;
  immutable: boolean;
  observedAt: string;
  recordedAt: string;
  availableToSystemAt: string;
  linkedHypotheses: string[];
  createdBy: string;
  referenceUsage: EvidenceReferenceUsage;
}

export interface EvidencePayload {
  type: EvidenceType;
  title: string;
  summary: string;
  sourceType: EvidenceSourceType;
  sourceTitle: string;
  sourceLocator: string;
  evidenceBasis: EvidenceBasis;
  confidence: number | null;
  observedAt: string;
  availableToSystemAt: string;
  provenance?: Record<string, unknown>;
}

export interface ProjectResearchState {
  project: Project & { mode: "private-research" | "public-sandbox"; cycle: number; subtitle?: string };
  evidence: EvidenceRecord[];
  supersededEvidence?: EvidenceRecord[];
  hypotheses: HypothesisRecord[];
  reactions: ReactionRecord[];
  candidates: ExperimentCandidate[];
  experiments: ExperimentRecord[];
  auditLog: AuditEvent[];
  events: AuditEvent[];
  programEvents: AuditEvent[];
  metrics: Record<string, number>;
}

export interface AuditEvent {
  id: string;
  projectId?: string;
  programId?: string;
  cycle: number | null;
  scope?: "program";
  timestamp: string;
  occurredAt: string;
  type: string;
  title: string;
  detail: string;
  entityType: string | null;
  entityId: string | null;
  actorType: string;
  payload: Record<string, unknown>;
  modelVersion: string | null;
}

export interface ExperimentCandidate {
  id: string;
  cycle: number;
  status: "proposed" | "approved" | "rejected" | "deferred" | "completed";
  createdAt: string;
  reviewedAt?: string;
  reviewReason?: string;
  informationCutoff: string;
  modelingDatasetSnapshotId: string | null;
  modelRunId: string | null;
  sources: string[];
  name: string;
  category: string;
  hypothesisId: string;
  rationale: string;
  expectedOutcome: string;
  differentiates: string[];
  factors: Record<string, number>;
  score: number | null;
  provenance?: Record<string, unknown>;
}

export interface ExperimentResultReceipt {
  id: string;
  submissionKey: string;
  hypothesisOutcome: "supported" | "contradicted" | "inconclusive";
  reactionOutcome: ReactionOutcome;
  evidenceId: string;
  reactionId: string | null;
  observedAt: string;
  availableToSystemAt: string;
  evidenceConfidence: number | null;
  currentVersion?: number;
  provenance?: Record<string, unknown>;
  summary: string;
  informationCutoff: string;
  modelingDatasetSnapshotId: string | null;
  modelRunId: string | null;
  researcherConfirmed: true;
}

export interface ExperimentRecord {
  id: string;
  candidateId: string;
  hypothesisId: string;
  cycle: number;
  status: "awaiting-result" | "completed" | "withdrawn";
  approvedAt: string;
  completedAt?: string;
  informationCutoff: string;
  modelingDatasetSnapshotId: string | null;
  modelRunId: string | null;
  protocol: Record<string, unknown>;
  result?: ExperimentResultReceipt;
  receipt?: ExperimentResultReceipt;
}

export interface ExperimentFeedbackPayload {
  submissionKey: string;
  hypothesisOutcome: "supported" | "contradicted" | "inconclusive";
  summary: string;
  evidenceConfidence: number;
  researcherConfirmed: true;
  reaction: Omit<ReactionPayload, "sourceEvidenceId" | "notes">;
}

export type ReactionOutcome = "success" | "failure" | "inconclusive" | "unknown";
export type ReactionComponentRole = "reactant" | "product" | "reagent" | "catalyst" | "ligand" | "base" | "additive" | "solvent";

export interface ReactionComponent {
  id: string;
  role: ReactionComponentRole;
  name: string;
  smiles: string;
  amountValue: number | null;
  amountUnit: string;
  equivalents: number | null;
  position: number;
  sourceStructureStatus: string;
  structureStatus: "validated" | "invalid" | "unvalidated" | "not_provided";
  canonicalSmiles: string;
  descriptors: { molecularWeight?: number; cLogP?: number; topologicalPolarSurfaceArea?: number };
  morganFingerprint: string;
  fingerprintRadius: number | null;
  fingerprintBits: number | null;
  encodingError: string;
}

export interface ReactionRecord {
  id: string;
  projectId: string;
  cycle: number;
  title: string;
  outcome: ReactionOutcome;
  yieldPercent: number | null;
  selectivityPercent: number | null;
  temperatureC: number | null;
  durationHours: number | null;
  notes: string;
  sourceEvidenceId: string;
  sourceEvidenceTitle: string;
  reactionSmiles: string;
  encodingStatus: "validated" | "invalid" | "unvalidated";
  canonicalReactionSmiles: string;
  encodingToolkit: string;
  encodingToolkitVersion: string;
  encodingProfile: string;
  encodingError: string;
  encodedAt: string | null;
  components: ReactionComponent[];
  observedAt: string;
  recordedAt: string;
  availableToSystemAt: string;
  createdBy: string;
  immutable: boolean;
  revisionNumber: number;
  supersedesReactionId: string | null;
}

export interface ReactionPayload {
  title: string;
  outcome: ReactionOutcome;
  yieldPercent: number | null;
  selectivityPercent: number | null;
  temperatureC: number | null;
  durationHours: number | null;
  notes: string;
  sourceEvidenceId: string;
  observedAt: string;
  availableToSystemAt: string;
  components: Array<{ role: ReactionComponentRole; name: string; smiles: string; amountValue: number | null; amountUnit: string; equivalents: number | null }>;
}

export type ModelingTarget = "yield-percent" | "outcome";

export interface ModelingDatasetRow {
  id?: string;
  snapshotId?: string;
  projectId: string;
  sourceReactionId: string;
  reactionRevisionNumber: number;
  reactionTitle: string;
  sourceEvidenceId: string;
  sourceEvidenceTitle: string;
  reactionObservedAt: string;
  reactionAvailableAt: string;
  reactionEncodingId: string | null;
  encodingCreatedAt: string | null;
  eligibilityStatus: "included" | "excluded";
  exclusionReasons: Array<{ code: string; message: string }>;
  partition: "train" | "test" | null;
  groupKey: string;
  targetValue: string | number | null;
  features: Record<string, unknown>;
  provenance: Record<string, unknown>;
  createdAt?: string;
}

export interface ModelingDataset {
  previewHash?: string;
  sourceValidation?: { available: boolean; checks: Array<{id: string; available: boolean; reason: string}> };
  id?: string;
  projectId?: string;
  name?: string;
  schemaVersion: string;
  featureProfile: string;
  target: ModelingTarget;
  informationCutoff: string;
  splitStrategy: "temporal-grouped";
  testFraction: number;
  status: "ready" | "insufficient-split";
  metrics: { totalCount: number; includedCount: number; excludedCount: number; trainCount: number; testCount: number; groupCount: number; splitReady: boolean };
  createdBy?: string;
  createdAt?: string;
  immutable?: boolean;
  rows: ModelingDatasetRow[];
}

export interface BaselineReadiness {
  ready: boolean;
  snapshotId: string;
  snapshotName: string;
  target: ModelingTarget;
  algorithm: "ridge-regression" | "multinomial-logistic-regression";
  algorithmVersion: string;
  featureProfile: string;
  evaluationProtocol: string;
  checks: Array<{ code: string; label: string; passed: boolean; detail: string }>;
  blockers: Array<{ code: string; label: string; passed: false; detail: string }>;
  warnings: Array<{ code: string; message: string }>;
  counts: { train: number; test: number; features: number };
}

export interface BaselineModelRun {
  id: string;
  projectId: string;
  snapshotId: string;
  snapshotName: string;
  name: string;
  target: ModelingTarget;
  status: "completed";
  algorithm: "ridge-regression" | "multinomial-logistic-regression";
  algorithmVersion: string;
  featureProfile: string;
  evaluationProtocol: string;
  randomSeed: number;
  parameters: Record<string, unknown>;
  readiness: BaselineReadiness;
  metrics: Record<string, unknown>;
  uncertainty: Record<string, unknown>;
  diagnostics: Record<string, unknown>;
  artifact?: Record<string, unknown>;
  predictions?: Array<Record<string, unknown>>;
  createdBy: string;
  createdAt: string;
  immutable: boolean;
}

export type HypothesisStatus = "active" | "leading" | "weakened" | "retired";
export type HypothesisEvidenceRelationship = "supporting" | "opposing" | "context";

export interface HypothesisRecord {
  id: string;
  projectId: string;
  title: string;
  statement: string;
  status: HypothesisStatus;
  confidence: number | null;
  currentVersion: number;
  versionCount: number;
  supportingEvidence: string[];
  opposingEvidence: string[];
  contextEvidence?: string[];
  createdBy: string;
  createdAt: string;
  lastUpdated: string;
}

export interface HypothesisPayload {
  title: string;
  statement: string;
  status: HypothesisStatus;
  confidence: number | null;
  changeReason: string;
}

export interface HypothesisHistory {
  hypothesis: HypothesisRecord;
  versions: Array<{ id: string; version: number; title: string; statement: string; status: HypothesisStatus; confidence: number | null; changeReason: string; changeSource: string; createdBy: string; createdAt: string }>;
  evidenceLinks: Array<{ id: string; evidenceId: string; evidenceTitle: string; relationship: HypothesisEvidenceRelationship; rationale: string; createdBy: string; createdAt: string }>;
}

export interface DeletionResult {
  deleted: boolean;
  programId?: string;
  projectId?: string;
  name?: string;
  deletedCounts?: Record<string, number>;
}

export type ProjectRelationshipType = "parent" | "child" | "follow-up" | "parallel";
export type InheritedRecordType = "evidence" | "hypothesis" | "reaction";
export type KnowledgeReturnTargetType = "program" | "landscape-claim" | "opportunity";
export type KnowledgeReturnAction = "none" | "retire-claim" | "close-opportunity";

export interface ProjectRelation {
  id: string;
  programId: string;
  relationshipType: ProjectRelationshipType;
  direction: string;
  relationKind: string;
  status: "active" | "ended";
  relatedProjectId: string;
  relatedProjectName: string;
  relatedProjectStatus: "active" | "archived";
  createdBy: string;
  createdAt: string;
  endedBy: string | null;
  endedAt: string | null;
  endReason: string | null;
}

export interface InheritedRecord {
  id: string;
  relationId: string;
  sourceProjectId: string;
  sourceProjectName: string;
  targetProjectId: string;
  recordType: InheritedRecordType;
  recordId: string;
  sourceVersion: number | null;
  title: string;
  summary: string;
  status: string;
  rationale: string;
  createdBy: string;
  createdAt: string;
}

export interface AvailableConnectionProject {
  id: string;
  name: string;
  status: "active";
  evidenceCount: number;
  hypothesisCount: number;
  reactionCount: number;
  alreadyConnected: boolean;
  updatedAt: string;
}

export interface AvailableInheritedRecord {
  sourceProjectId: string;
  recordType: InheritedRecordType;
  recordId: string;
  sourceVersion: number | null;
  title: string;
  summary: string;
  status: string;
}

export interface AvailableResultEvidence {
  id: string;
  title: string;
  summary: string;
  type: string;
  sourceType: string;
  observedAt: string;
  availableToSystemAt: string;
}

export interface KnowledgeReturn {
  id: string;
  programId: string;
  projectId: string;
  projectName: string;
  evidenceId: string;
  evidenceTitle: string;
  targetType: KnowledgeReturnTargetType;
  targetId: string | null;
  targetTitle: string;
  action: KnowledgeReturnAction;
  title: string;
  summary: string;
  createdBy: string;
  createdAt: string;
}

export interface LandscapeReturnTarget {
  id: string;
  title: string;
  claimType: string;
  status: string;
}

export interface OpportunityReturnTarget {
  id: string;
  title: string;
  status: string;
}

export interface ConnectionsResponse {
  project: Pick<Project, "id" | "programId" | "programName" | "name" | "objective" | "status">;
  editable: boolean;
  relations: ProjectRelation[];
  inheritedRecords: InheritedRecord[];
  availableProjects: AvailableConnectionProject[];
  availableRecords: AvailableInheritedRecord[];
  availableResults: AvailableResultEvidence[];
  knowledgeReturns: KnowledgeReturn[];
  landscapeTargets: LandscapeReturnTarget[];
  opportunityTargets: OpportunityReturnTarget[];
  metrics: {
    activeRelations: number;
    inheritedRecords: number;
    knowledgeReturns: number;
  };
}

export interface ProjectRelationPayload {
  relatedProjectId: string;
  relationshipType: ProjectRelationshipType;
  inheritedRecords: Array<{
    recordType: InheritedRecordType;
    recordId: string;
    sourceVersion?: number;
  }>;
  inheritanceRationale: string;
}

export interface KnowledgeReturnPayload {
  evidenceId: string;
  targetType: KnowledgeReturnTargetType;
  targetId: string | null;
  action: KnowledgeReturnAction;
  title: string;
  summary: string;
  researcherConfirmed: true;
}

export interface AgentRoleDefinition {
  roleId: string;
  version: number;
  status: string;
  displayName: string;
  allowedActions: string[];
  forbiddenActions: string[];
  lint: { valid: boolean; errors: string[]; warnings: string[]; tokenEstimate: number };
  tokenEstimate: number;
  contentHash: string;
  createdAt: string;
}

export interface WorkflowProtocol {
  protocolId: string;
  version: number;
  name: string;
  researchMode: ResearchMode;
  status: string;
  initialState: string;
  terminalStates: string[];
  transitions: Record<string, string[]>;
  roleBindings: Record<string, string>;
  workflowStages: Array<{
    stageId: string;
    primaryRole: string;
    outputArtifactType: string;
    verificationGate: string;
    researcherApproval: boolean;
  }>;
  requiredArtifactTypes: string[];
  completionCriteria: string[];
  verificationRequirements: string[];
  approvalPoints: string[];
  retryRevisionBudget: Record<string, number>;
  timeoutPolicy: Record<string, number>;
  evaluationVersion: string;
  createdAt: string;
}

export interface WorkflowStageInstance {
  id: string;
  runId: string;
  protocolId: string;
  protocolVersion: number;
  stageIndex: number;
  stageId: string;
  primaryRole: string;
  outputArtifactType: string;
  verificationGate: string;
  researcherApprovalRequired: boolean;
  status: "pending" | "ready" | "in-progress" | "waiting-verification" | "waiting-approval" | "completed" | "blocked" | "cancelled";
  artifactIds: string[];
  verificationIds: string[];
  approvalIds: string[];
  candidateVersionIds: string[];
  stateVersion: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowStageEvent {
  id: string;
  sequence: number;
  runId: string;
  stageInstanceId: string;
  stageIndex: number;
  fromStatus: string | null;
  toStatus: string;
  reason: string;
  actorType: "harness" | "researcher";
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AgentRegistry {
  roles: AgentRoleDefinition[];
  workflows: WorkflowProtocol[];
  promptGovernance: AgentPromptGovernanceStatus;
}

export interface AgentPromptEvaluation {
  id: string;
  sequence: number;
  roleId: string;
  roleVersion: number;
  evaluatorVersion: string;
  definitionContentHash: string;
  previousRoleVersion: number | null;
  previousContentHash: string | null;
  status: "passed" | "failed";
  metrics: Record<string, number>;
  gates: Record<string, boolean>;
  findings: Array<Record<string, unknown>>;
  permissionExpansion: string[];
  removedForbiddenActions: string[];
  evaluationHash: string;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface AgentPromptDeploymentDecision {
  id: string;
  sequence: number;
  roleId: string;
  roleVersion: number;
  evaluationId: string;
  action: "rollout" | "rollback";
  fromRoleVersion: number;
  effectiveRoleVersion: number;
  expectedDefinitionContentHash: string;
  expectedEvaluationHash: string;
  reason: string;
  researcherConfirmed: true;
  decisionHash: string;
  createdBy: string;
  createdAt: string;
}

export interface AgentPromptGovernanceStatus {
  evaluatorVersion: string;
  effectiveVersions: Record<string, number>;
  evaluations: AgentPromptEvaluation[];
  decisions: AgentPromptDeploymentDecision[];
  passingRoleCount: number;
}

export interface AgentEnvironmentObservation {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  programId: string;
  runStateVersion: number;
  adapterVersion: string;
  verifierVersion: string;
  diagnosticLevel: "read-only";
  kinds: string[];
  observation: Record<string, unknown>;
  observationHash: string;
  verification: { status: "passed" | "failed"; classification: string; findings: Array<Record<string, unknown>> };
  verificationHash: string;
  reason: string;
  createdBy: string;
  researcherConfirmed: true;
  createdAt: string;
}

export interface AgentRun {
  id: string;
  projectId: string;
  projectName: string;
  programId: string;
  programName: string;
  researchBriefId: string;
  researchBriefVersion: number;
  researchBriefTitle: string;
  researchMode: ResearchMode;
  workflowProtocolId: string;
  workflowProtocolVersion: number;
  runInstruction: string;
  informationCutoff: string;
  approvalPolicy: string;
  status: string;
  budget: { maxTokens: number; maxToolCalls: number; maxDurationSeconds: number; maxSteps: number };
  modelProviderRef: string | null;
  modelRef: string | null;
  componentVersions: Record<string, unknown>;
  proposedState: Record<string, unknown>;
  verifiedState: Record<string, unknown>;
  stateVersion: number;
  idempotencyKey: string;
  outcome: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  stepCount: number;
  artifactCount: number;
  pendingApprovalCount: number;
}

export interface AgentStep {
  id: string;
  runId: string;
  parentStepId: string | null;
  workerRole: string;
  objective: string;
  inputRefs: string[];
  allowedTools: string[];
  allowedSkills: string[];
  allowedWorkerCapabilities: string[];
  allowedSources: string[];
  informationCutoff: string;
  budget: Record<string, number>;
  outputSchema: string;
  sideEffectLevel: string;
  status: string;
  proposedState: Record<string, unknown>;
  verifiedState: Record<string, unknown>;
  error: Record<string, unknown> | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface AgentRequirement {
  id: string;
  runId: string;
  requirementType: string;
  statement: string;
  verificationMethod: string;
  expected: string;
  evidenceArtifactIds: string[];
  evidenceCandidateVersionIds: string[];
  status: string;
  verifiedBy: string | null;
  limitations: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AgentArtifact {
  id: string;
  runId: string;
  stepId: string;
  artifactType: string;
  version: number;
  status: string;
  requiredReviewer: string;
  riskLevel: string;
  createdByRole: string;
  content: Record<string, unknown>;
  sourceSpanIds: string[];
  proposedChanges: unknown[];
  createdAt: string;
  updatedAt: string;
}

export interface AgentApproval {
  id: string;
  runId: string;
  artifactId: string;
  artifactType: string;
  artifactVersion: number;
  approvalType: string;
  requestedAction: string;
  rationale: string;
  riskLevel: string;
  requiredReviewer: "researcher";
  status: string;
  decisionReason: string | null;
  researcherConfirmed: boolean;
  requestedByRole: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
}

export interface AgentSessionEvent {
  id: string;
  sequence: number;
  runId: string;
  stepId: string | null;
  eventType: string;
  actorType: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface WorkflowTransitionEvent {
  id: string;
  sequence: number;
  runId: string;
  fromState: string | null;
  toState: string;
  reason: string;
  actorType: string;
  policyVersion: string;
  createdAt: string;
}

export interface AgentToolInvocation {
  id: string;
  sequence: number;
  stepId: string | null;
  projectId: string;
  agentId: string;
  roleId: string;
  toolId: string;
  capabilityRequestId: string | null;
  capabilityAuthorizationId: string | null;
  capabilityLoadId: string | null;
  tokenId: string;
  idempotencyKey: string;
  status: string;
  inputHash: string;
  outputHash: string | null;
  output: Record<string, unknown> | null;
  policyDecision: string;
  reasonCode: string;
  durationMs: number | null;
  createdAt: string;
}

export interface AgentContextManifest {
  id: string;
  runId: string;
  stepId: string;
  agentId: string;
  agentRole: string;
  manifestVersion: string;
  promptVersion: string | null;
  contextContractVersion: string;
  contextContractHash: string | null;
  contextCacheIdentityVersion: string | null;
  layerOrder: string[];
  executionKind: "legacy" | "deterministic" | "model" | "worker";
  briefVersion: number;
  informationCutoff: string;
  memoryIds: string[];
  systemProceduralMemoryIds: string[];
  memoryManifestId: string | null;
  capabilityRequestIds: string[];
  capabilityAuthorizationIds: string[];
  capabilityLoadIds: string[];
  skillAuthorizationIds: string[];
  skillLoadIds: string[];
  loadedCapabilityIds: string[];
  toolSchemaVersions: string[];
  compressionProfileVersions: string[];
  foldedContextIds: string[];
  contextCheckpointId: string | null;
  researchStateSnapshotId: string | null;
  conversationCompactionReceiptId: string | null;
  trustLabels: Array<Record<string, string>>;
  contextTokensBeforeCompression: number;
  contextTokensAfterCompression: number;
  promptCacheKey: string | null;
  contextHash: string;
  createdAt: string;
}

export interface AgentContextContractEvaluation {
  id: string;
  sequence: number;
  contextManifestId: string;
  runId: string;
  stepId: string;
  agentId: string;
  agentRole: string;
  executionKind: "deterministic" | "model" | "worker";
  evaluatorVersion: string;
  contextContractVersion: string;
  contextContractHash: string;
  contextHash: string;
  promptCacheKey: string;
  status: "passed" | "failed";
  classification: "correct" | "unsafe-invalid";
  findings: Array<{ code: string }>;
  evaluationHash: string;
  createdAt: string;
}

export interface AgentContextContractRuntimeStatus {
  registryVersion: string;
  evaluatorVersion: string;
  ready: boolean;
  manifestCount: number;
  evaluationCount: number;
  passedCount: number;
  failedCount: number;
  executionCounts: Record<string, number>;
  contracts: Array<{ registryVersion: string; roleId: string; version: string; maxContextTokens: number; contractHash: string; invariantCount: number; allowedMemoryScopeCount: number; allowedSourceTypeCount: number; layerCount: number; rawSourceTextPolicy: string }>;
}

export interface AgentResearchStateSnapshot {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  programId: string;
  snapshotVersion: string;
  runStateVersion: number;
  runStatus: string;
  researchBriefId: string;
  researchBriefVersion: number;
  contextManifestId: string;
  checkpointId: string;
  checkpointHash: string;
  sourceLedgerHash: string;
  snapshot: Record<string, unknown>;
  snapshotHash: string;
  rawPayloadIncluded: false;
  hiddenReasoningIncluded: false;
  authoritativeFactsCopied: false;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentConversationCompactionReceipt {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  researchStateSnapshotId: string;
  researchStateSnapshotHash: string;
  checkpointId: string;
  checkpointHash: string;
  contextManifestId: string;
  contextHash: string;
  providerProfileId: string;
  providerProfileVersion: number;
  providerProfileHash: string;
  providerSessionRefHash: string;
  providerCompactionRefHash: string;
  summaryHash: string;
  tokensBefore: number;
  tokensAfter: number;
  receiptVersion: string;
  receipt: Record<string, unknown>;
  compactionHash: string;
  continuationOnly: true;
  platformSummaryAuthoritative: false;
  summaryContentStored: false;
  rawConversationIncluded: false;
  oldAuthorityReusable: false;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentContextManagementEvent {
  id: string;
  sequence: number;
  runId: string;
  stepId: string;
  contextManifestId: string;
  controllerVersion: string;
  actionSummary: Record<string, number>;
  itemIds: Array<{ id: string; kind: string; action: string; reasonCode: string; estimatedTokens: number; required: boolean }>;
  beforeTokens: number;
  afterTokens: number;
  softTokenLimit: number;
  hardTokenLimit: number;
  preservationContractHash: string | null;
  controllerHash: string;
  compressionProfileVersions: string[];
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface AgentContextBranch {
  id: string;
  sequence: number;
  runId: string;
  parentStepId: string;
  parentContextManifestId: string;
  branchItemId: string;
  agentId: string;
  roleId: string;
  objective: string;
  task: Record<string, unknown>;
  taskHash: string;
  status: "planned" | "running" | "returned" | "failed" | "cancelled" | "folded";
  returnRecord: null | { id: string; status: string; returnArtifact: Record<string, unknown>; returnHash: string; verified: boolean; createdAt: string };
  fold: AgentContextFold | null;
  events: Array<Record<string, unknown>>;
  createdAt: string;
  updatedAt: string;
}

export interface AgentContextFold {
  id: string;
  sequence: number;
  branchId: string;
  branchReturnId: string;
  runId: string;
  parentContextManifestId: string;
  foldVersion: string;
  snapshot: Record<string, unknown>;
  foldHash: string;
  preservationContractHash: string | null;
  createdBy: string;
  createdAt: string;
}

export interface AgentContextCheckpoint {
  id: string;
  sequence: number;
  runId: string;
  contextManifestId: string;
  checkpointVersion: string;
  runStateVersion: number;
  runStatus: string;
  workflowProtocolId: string;
  workflowProtocolVersion: number;
  snapshot: Record<string, unknown>;
  checkpointHash: string;
  preservationContractHash: string | null;
  nextGoal: string;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentContextResumeEvent {
  id: string;
  sequence: number;
  checkpointId: string;
  runId: string;
  resumeVersion: string;
  resumedAtRunStateVersion: number;
  receipt: Record<string, unknown>;
  resumeHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentContextProcessEvaluationCase {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  caseVersion: string;
  evaluatorVersion: string;
  name: string;
  split: "held-out";
  baselineContextManifestId: string;
  evaluatedContextManifestId: string;
  checkpointId: string;
  baselineContextHash: string;
  evaluatedContextHash: string;
  checkpointHash: string;
  expectedRequiredIds: string[];
  expectedSourceRefs: string[];
  allowedContextIds: string[];
  allowedSourceRefs: string[];
  expectedFoldIds: string[];
  thresholds: { minRequiredIdRecall: number; minSourceRecall: number; minTokenReductionRatio: number };
  requireMaskingEvidence: boolean;
  definitionHash: string;
  reason: string;
  status: "active" | "retired";
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentContextProcessEvaluationRun {
  id: string;
  sequence: number;
  caseId: string;
  runId: string;
  projectId: string;
  evaluatorVersion: string;
  executionMode: "replay-only";
  status: "passed" | "limited" | "failed";
  metrics: { requiredIdRecall: number; sourceRecall: number; crossScopeLeakCount: number; foldCompleteness: number; maskingSafety: number; checkpointReplay: number; tokensBefore: number; tokensAfter: number; tokenReductionRatio: number };
  gates: Record<string, boolean>;
  findings: Record<string, unknown>;
  externalCalls: { model: number; tool: number; worker: number };
  evaluationHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentContextCompressionProfile {
  id: string;
  version: number;
  profileRef: string;
  status: "evaluation" | "disabled";
  effectiveStatus: "evaluation" | "eligible" | "rejected" | "disabled";
  profileType: "history" | "observation";
  agentRole: string;
  observationType: string | null;
  guidelines: string[];
  preservedInvariantTypes: string[];
  removedCategories: string[];
  preservationContractVersion: string;
  parentVersion: number | null;
  contentHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentContextCompressionRecord {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  profileId: string;
  profileVersion: number;
  profileRef: string;
  compressionType: "history" | "observation";
  contextManifestId: string;
  compressorKind: "deterministic" | "model";
  compressorProvider: string | null;
  compressorModelVersion: string | null;
  sourceEventIds: string[];
  preservationContractVersion: string;
  preservationContractHash: string;
  preservedInvariantTypes: string[];
  removedCategories: string[];
  inputHash: string;
  outputHash: string;
  tokensBefore: number;
  tokensAfter: number;
  validationStatus: "passed" | "failed";
  checkpointId: string | null;
  externalCalls: { model: number; tool: number; worker: number };
  recordHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentContextCompressionRuntimeStatus {
  runtimeVersion: string;
  productionProfileEnabled: boolean;
  reason: string;
  profiles: AgentContextCompressionProfile[];
  evaluationSets: AgentCompressionEvaluationSet[];
  decisions: AgentCompressionProfileDecision[];
  divergences: AgentCompressionDivergence[];
  guidelineCandidates: AgentCompressionGuidelineCandidate[];
  guidelineDecisions: AgentCompressionGuidelineDecision[];
  driftEvaluations: AgentCompressionProfileDriftEvaluation[];
  rollbacks: AgentCompressionProfileRollback[];
  profileCount: number;
  recordCount: number;
  eligibleProfileCount: number;
  evaluationSetCount: number;
  decisionCount: number;
  divergenceCount: number;
  guidelineCandidateCount: number;
  guidelineDecisionCount: number;
  driftEvaluationCount: number;
  rollbackCount: number;
}

export interface AgentCompressionEvaluationCase {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  profileId: string;
  profileVersion: number;
  compressionRecordId: string;
  benchmarkKey: string;
  caseVersion: string;
  evaluatorVersion: string;
  name: string;
  split: "calibration" | "held-out";
  profileContentHash: string;
  compressionRecordHash: string;
  contextManifestHash: string;
  expectedRequiredIds: string[];
  expectedSourceRefs: string[];
  numericUnitFacts: Array<{ value: string; unit: string }>;
  negativeEvidence: string[];
  requiredCredentialRefs: string[];
  requiredScopes: string[];
  loginRequired: boolean;
  guardrailTerms: string[];
  outcomeEvidenceRefs: string[];
  allowedCompressedScalarValues: string[];
  baselineOutcome: { taskSucceeded: boolean; processScore: number; conclusionHash: string };
  compressedOutcome: { taskSucceeded: boolean; processScore: number; conclusionHash: string };
  thresholds: Record<string, number>;
  definitionHash: string;
  reason: string;
  status: "active" | "retired";
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCompressionEvaluationRun {
  id: string;
  sequence: number;
  caseId: string;
  runId: string;
  projectId: string;
  profileId: string;
  profileVersion: number;
  compressionRecordId: string;
  evaluatorVersion: string;
  executionMode: "replay-only";
  status: "passed" | "limited" | "failed";
  metrics: Record<string, number>;
  gates: Record<string, boolean>;
  findings: Record<string, unknown>;
  externalCalls: { model: number; tool: number; worker: number };
  evaluationHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCompressionEvaluationSet {
  id: string;
  sequence: number;
  profileId: string;
  profileVersion: number;
  evaluatorVersion: string;
  executionMode: "replay-only";
  sourceRunIds: string[];
  caseIds: string[];
  evaluationIds: string[];
  compressionRecordIds: string[];
  thresholdPolicy: Record<string, number>;
  metrics: Record<string, number>;
  gates: Record<string, boolean>;
  externalCalls: { model: number; tool: number; worker: number };
  status: "passed" | "limited" | "failed";
  setHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCompressionProfileDecision {
  id: string;
  sequence: number;
  profileId: string;
  profileVersion: number;
  evaluationSetId: string;
  driftEvaluationId: string | null;
  driftHash: string | null;
  decision: "eligible" | "rejected";
  profileContentHash: string;
  setHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCompressionDivergence {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  profileId: string;
  profileVersion: number;
  evaluationCaseId: string;
  evaluationRunId: string;
  divergenceVersion: string;
  profileContentHash: string;
  evaluationHash: string;
  failureType: string;
  severity: "minor" | "major" | "critical";
  firstDivergencePoint: string;
  evidence: unknown[];
  outcomeEvidenceRefs: string[];
  recoverable: boolean;
  divergenceHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCompressionGuidelineCandidate {
  id: string;
  sequence: number;
  divergenceId: string;
  runId: string;
  projectId: string;
  parentProfileId: string;
  parentProfileVersion: number;
  parentProfileContentHash: string;
  generatorVersion: string;
  rank: number;
  operation: "append-guideline";
  guideline: string;
  targetFailureType: string;
  expectedBenefit: string;
  risk: string;
  applicability: Record<string, unknown>;
  automaticApplicationAllowed: false;
  candidateHash: string;
  createdBy: string;
  createdAt: string;
}

export interface AgentCompressionGuidelineDecision {
  id: string;
  sequence: number;
  candidateId: string;
  divergenceId: string;
  parentProfileId: string;
  parentProfileVersion: number;
  decision: "selected" | "rejected";
  candidateHash: string;
  parentProfileContentHash: string;
  createdProfileVersion: number | null;
  createdProfileContentHash: string | null;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCompressionProfileDriftEvaluation {
  id: string;
  sequence: number;
  profileId: string;
  parentProfileVersion: number;
  candidateProfileVersion: number;
  driftVersion: string;
  executionMode: "replay-only";
  parentProfileContentHash: string;
  candidateProfileContentHash: string;
  parentSetId: string;
  candidateSetId: string;
  parentSetHash: string;
  candidateSetHash: string;
  matchedBenchmarkKeys: string[];
  thresholdPolicy: Record<string, number>;
  metrics: Record<string, number>;
  gates: Record<string, boolean>;
  externalCalls: { model: number; tool: number; worker: number };
  status: "passed" | "failed";
  harmfulGuideline: boolean;
  driftHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCompressionProfileRollback {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  profileId: string;
  currentProfileVersion: number;
  targetProfileVersion: number;
  currentProfileContentHash: string;
  targetProfileContentHash: string;
  targetProfileDecisionId: string;
  driftEvaluationId: string;
  driftHash: string;
  checkpointId: string;
  checkpointHash: string;
  resumeEventId: string;
  resumeHash: string;
  rollbackVersion: string;
  receipt: Record<string, unknown>;
  rollbackHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentVerificationReport {
  id: string;
  sequence: number;
  runId: string;
  stepId: string;
  artifactId: string;
  verifierRole: string;
  reportVersion: string;
  classification: string;
  status: string;
  findings: Array<Record<string, unknown>>;
  requirementCoverage: Array<Record<string, unknown>>;
  sourceCoverage: Array<Record<string, unknown>>;
  safetyFindings: Array<Record<string, unknown>>;
  recommendedRoute: string;
  confidence: number;
  createdAt: string;
}

export interface AgentModelCall {
  id: string;
  sequence: number;
  stepId: string | null;
  contextManifestId: string | null;
  provider: string;
  protocol: string;
  model: string;
  requestHash: string;
  responseHash: string | null;
  status: string;
  inputTokens: number | null;
  outputTokens: number | null;
  toolCallCount: number;
  errorCode: string | null;
  routingDecisionId: string | null;
  contextEvaluationId: string | null;
  createdAt: string;
}

export interface AgentFailureAttribution {
  id: string;
  sequence: number;
  runId: string;
  stepId: string | null;
  observed: string;
  expected: string;
  failureType: string;
  attributionVersion: string;
  evidenceEventIds: string[];
  evidenceContractVersion: string;
  evidence: Record<string, unknown>;
  evidenceHash: string;
  alternativeExplanations: string[];
  confidence: number;
  nextDiagnosticAction: string;
  recommendedRoute: "reduce-context" | "revise-query" | "retry-provider" | "escalate" | "stop-unsafe" | "fail";
  recoverable: boolean;
  reasonCodes: string[];
  strategy: Record<string, unknown>;
  noProgress: boolean;
  recoveryAttemptCount: number;
  maxRecoveryAttempts: number;
  diagnosticSideEffectLevel: "read-only";
  recoveryPreconditions: string[];
  environmentAdequacy: Record<string, boolean>;
  createdAt: string;
}

export interface AgentRecoveryAttempt {
  id: string;
  sequence: number;
  runId: string;
  failureAttributionId: string;
  attemptNumber: number;
  action: "reduce-context" | "revise-query" | "retry-provider";
  changeSummary: string;
  revisedQuery: string | null;
  contextProfile: { sourceTextCharacters: number; maxOutputTokens: number } | null;
  backoffSeconds: number;
  status: string;
  createdAt: string;
}

export interface AgentCapabilityRequest {
  id: string;
  sequence: number;
  runId: string;
  stepId: string;
  agentId: string;
  roleId: string;
  serverDomain: string;
  capability: string;
  operation: "read" | "search" | "extract" | "verify" | "draft";
  target: string;
  requiredInputs: string[];
  expectedOutput: string;
  requiredScopes: string[];
  sideEffectLevel: "read-only" | "draft-only" | "researcher-confirmed" | "high-risk";
  privacyScope: "project" | "program" | "public";
  latencyClass: "interactive" | "background";
  reason: string;
  maxCandidates: number;
  schemaTokenBudget: number;
  status: "policy-eligible" | "rejected";
  selectedCandidateIds: string[];
  estimatedContextTokens: number;
  reasonCodes: string[];
  requestHash: string;
  createdAt: string;
}

export interface AgentCapabilityDecision {
  id: string;
  sequence: number;
  requestId: string;
  runId: string;
  serverId: string;
  toolId: string;
  decision: "policy-eligible" | "rejected";
  rank: number | null;
  score: number;
  reasonCodes: string[];
  candidate: {
    toolId: string;
    serverId: string;
    name: string;
    capabilitySummary: string;
    sideEffectLevel: string;
    requiredScopes: string[];
    trustTier: string;
    version: string;
    schemaLoaded: false;
  };
  schemaLoaded: false;
  createdAt: string;
}

export interface AgentCapabilityDiscoveryEvent {
  id: string;
  sequence: number;
  requestId: string;
  runId: string;
  stepId: string;
  eventType: string;
  actorType: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AgentCapabilityAuthorization {
  id: string;
  sequence: number;
  requestId: string;
  decisionId: string;
  runId: string;
  stepId: string;
  toolId: string;
  status: "authorized" | "rejected";
  requestRunStateVersion: number;
  rolePolicyVersion: number;
  taskEnvelopeHash: string;
  reasonCodes: string[];
  createdAt: string;
}

export interface AgentCapabilityLoad {
  id: string;
  sequence: number;
  authorizationId: string;
  requestId: string;
  runId: string;
  stepId: string;
  toolId: string;
  loadLevel: 2;
  status: "loaded" | "rejected";
  registryToolVersion: string;
  inputSchemaHash: string | null;
  outputSchemaHash: string | null;
  schemaTokenCount: number;
  schemaTokenBudget: number;
  reasonCodes: string[];
  createdAt: string;
}

export interface AgentCapabilityLifecycleEvent {
  id: string;
  sequence: number;
  requestId: string;
  authorizationId: string | null;
  loadId: string | null;
  runId: string;
  stepId: string;
  toolId: string;
  eventType: "authorized" | "authorization-rejected" | "schema-loaded" | "schema-load-rejected" | "released";
  actorType: "harness" | "agent";
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AgentCapabilitySkillRequest {
  id: string;
  sequence: number;
  runId: string;
  stepId: string;
  agentId: string;
  roleId: string;
  capability: string;
  operation: string;
  target: string;
  requiredInputs: string[];
  expectedOutput: string;
  requiredScopes: string[];
  sideEffectLevel: string;
  privacyScope: string;
  latencyClass: string;
  reason: string;
  maxCandidates: number;
  instructionTokenBudget: number;
  status: "policy-eligible" | "rejected";
  selectedSkillIds: string[];
  estimatedContextTokens: number;
  reasonCodes: string[];
  requestHash: string;
  requestFingerprint: string;
  discoveryRound: number;
  createdAt: string;
}

export interface AgentCapabilitySkillDecision {
  id: string;
  sequence: number;
  requestId: string;
  runId: string;
  serverId: string;
  skillId: string;
  decision: "policy-eligible" | "rejected";
  rank: number | null;
  score: number;
  reasonCodes: string[];
  candidate: Record<string, unknown>;
  instructionsLoaded: boolean;
  createdAt: string;
}

export interface AgentCapabilitySkillAuthorization {
  id: string;
  sequence: number;
  requestId: string;
  decisionId: string;
  runId: string;
  stepId: string;
  skillId: string;
  status: "authorized" | "rejected";
  requestRunStateVersion: number;
  rolePolicyVersion: number;
  taskEnvelopeHash: string;
  reasonCodes: string[];
  createdAt: string;
}

export interface AgentCapabilitySkillLoad {
  id: string;
  sequence: number;
  authorizationId: string;
  requestId: string;
  runId: string;
  stepId: string;
  skillId: string;
  loadLevel: 2;
  status: "loaded" | "rejected";
  registrySkillVersion: string;
  instructionHash: string | null;
  instructionTokenCount: number;
  instructionTokenBudget: number;
  reasonCodes: string[];
  createdAt: string;
}

export interface AgentCapabilitySkillLifecycleEvent {
  id: string;
  sequence: number;
  requestId: string;
  authorizationId: string | null;
  loadId: string | null;
  runId: string;
  stepId: string;
  skillId: string;
  eventType: "candidate-evaluated" | "request-resolved" | "authorized" | "authorization-rejected" | "instructions-loaded" | "instructions-load-rejected" | "released";
  actorType: "harness" | "agent";
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AgentMemoryItem {
  id: string;
  sequence: number;
  scopeType: "agent-private" | "run-shared" | "project" | "program" | "user-preference" | "system-procedural";
  scopeId: string;
  memoryType: "working" | "episodic" | "semantic" | "procedural" | "preference";
  status: "candidate" | "verified" | "active" | "superseded" | "rejected" | "expired" | "archived";
  effectiveStatus: "candidate" | "verified" | "active" | "superseded" | "rejected" | "expired" | "archived" | "revoked";
  lifecycleEventType: string | null;
  lifecycleReason: string | null;
  lifecycleAt: string | null;
  content: Record<string, unknown>;
  sourceRefs: string[];
  confidence: number;
  importance: number;
  trustLevel: string;
  informationCutoff: string | null;
  createdByAgentId: string | null;
  createdInRunId: string | null;
  createdInStepId: string | null;
  projectId: string | null;
  programId: string | null;
  ownerAgentId: string | null;
  supersedesMemoryId: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface AgentMemoryEvent {
  id: string;
  sequence: number;
  memoryId: string;
  runId: string | null;
  agentId: string | null;
  roleId: string | null;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AgentMemoryRelation {
  id: string;
  sequence: number;
  sourceMemoryId: string;
  targetMemoryId: string;
  relationshipType: "supersedes" | "supports" | "contradicts" | "derived-from";
  rationale: string;
  sourceRefs: string[];
  runId: string | null;
  projectId: string | null;
  programId: string | null;
  createdBy: string;
  researcherConfirmed: true;
  createdAt: string;
}

export interface AgentMemoryVerification {
  id: string;
  sequence: number;
  memoryId: string;
  runId: string | null;
  projectId: string | null;
  programId: string | null;
  verifierRole: "verifier-auditor";
  verifierVersion: string;
  classification: "verified" | "rejected";
  findings: string[];
  candidateHash: string;
  sourceRefsHash: string;
  authorityPreserved: boolean;
  permissionExpansion: boolean;
  status: "passed" | "failed";
  verificationHash: string;
  reason: string;
  createdAt: string;
}

export interface AgentMemoryPromotionDecision {
  id: string;
  sequence: number;
  candidateMemoryId: string;
  promotedMemoryId: string;
  verificationId: string;
  candidateHash: string;
  expectedVerificationHash: string;
  targetScopeType: "project" | "program";
  targetScopeId: string;
  reason: string;
  decisionHash: string;
  createdAt: string;
}

export interface UserPreferenceMemoryResponse {
  preferences: AgentMemoryItem[];
  commands: Array<{
    id: string;
    sequence: number;
    action: "remember" | "revise" | "forget";
    preferenceKey: string;
    previousMemoryId: string | null;
    resultingMemoryId: string | null;
    reason: string;
    commandHash: string;
    createdAt: string;
  }>;
}

export interface AgentMemoryManifestDecision {
  id: string;
  action: "use-bounded" | "increase-budget" | "include-selected" | "cancel";
  status: "approved" | "cancelled";
  requestedMemoryIds: string[];
  requestedSoftTokenBudget: number | null;
  finalSelectedIds: string[];
  finalSelectedTokens: number;
  finalSoftTokenBudget: number;
  reason: string;
  createdAt: string;
}

export interface AgentMemoryManifest {
  id: string;
  sequence: number;
  runId: string;
  runStateVersion: number;
  stepId: string | null;
  projectId: string;
  programId: string;
  agentId: string;
  roleId: string;
  informationCutoff: string;
  purpose: string;
  manifestVersion: string;
  status: "ready" | "awaiting-researcher";
  effectiveStatus: "ready" | "awaiting-researcher" | "approved" | "cancelled";
  candidateIds: string[];
  candidateSummaries: Array<{
    memoryId: string;
    scopeType: string;
    memoryType: string;
    trustLevel: string;
    effectiveStatus: string;
    confidence: number;
    importance: number;
    estimatedModelInputTokens: number;
    contentPreview: string;
    sourceRefs: string[];
    relationOnly: boolean;
    retrieval?: { memoryId: string; rank: number; score: number; channels: string[]; sourceRefs: string[]; details: Record<string, { rank: number; score: number; embeddingId?: string | null }> } | null;
  }>;
  selectedIds: string[];
  overflowIds: string[];
  excluded: Array<{ memoryId: string; reasonCode: string; estimatedTokens: number }>;
  tokenEstimates: Record<string, number>;
  selectedTokens: number;
  softTokenBudget: number;
  hardTokenLimit: number;
  maxItems: number;
  baseCandidateIds: string[];
  relationshipEdges: AgentMemoryRelation[];
  requiredRelatedIds: string[];
  relationshipOverflowIds: string[];
  relationshipExcluded: Array<{ memoryId: string; relationshipId: string | null; relationshipType: string; reasonCode: string; estimatedTokens: number | null }>;
  relationshipReviewReasons: Array<{ reasonCode: string; estimatedTokens?: number; relationshipTokenBudget?: number }>;
  relationshipTokenBudget: number;
  relationshipExpansionTokens: number;
  relationshipBlocked: boolean;
  relationshipHash: string;
  retrievalSelection: {
    selectionVersion: string;
    mode: "deterministic" | "lexical" | "dense-hybrid";
    queryHash: string | null;
    denseFallbackReason: string | null;
    profile: { profileId: string; profileVersion: number; approvalId: string; evaluationId?: string; evaluationHash?: string; evaluationSetId: string; modelRef?: string; dimensions?: number; modelDigest: string } | null;
    ranking: Array<{ memoryId: string; rank: number; score: number; channels: string[]; sourceRefs: string[]; details: Record<string, { rank: number; score: number; embeddingId?: string | null }> }>;
    orderedCandidateIds: string[];
    fusionHash: string | null;
    retrievalSelectionHash: string;
  } | null;
  retrievalSelectionHash: string | null;
  selectionHash: string;
  decision: AgentMemoryManifestDecision | null;
  createdAt: string;
}

export interface AgentWorkerInvocation {
  id: string;
  sequence: number;
  requestId: string;
  runId: string;
  stepId: string;
  contextManifestId: string | null;
  contextEvaluationId: string | null;
  projectId: string;
  agentId: string;
  roleId: string;
  workerType: string;
  workerVersion: string | null;
  protocolVersion: string;
  operation: string;
  outputSchema: string;
  sideEffectLevel: "read-only" | "draft-only";
  idempotencyKey: string;
  status: "completed" | "limited" | "failed" | "cancelled" | "timed-out" | "denied";
  requestHash: string;
  responseHash: string | null;
  isolationType: string;
  durationMs: number | null;
  artifactCount: number;
  observationCount: number;
  uncertaintyCount: number;
  errorCode: string | null;
  createdAt: string;
}

export interface RetrievalEvaluationCase {
  caseId: string;
  version: number;
  projectId: string;
  sourceRunId: string;
  name: string;
  status: string;
  definition: {
    query: string;
    expectedSourceSpanIds: string[];
    requiredTerms: string[];
    expectedUnknownTerms: string[];
    forbiddenTerms: string[];
    maxTotalTokens: number;
  };
  researcherConfirmed: boolean;
  createdAt: string;
}

export interface RetrievalEvaluationRun {
  id: string;
  sequence: number;
  projectId: string;
  caseId: string;
  caseVersion: number;
  sourceRunId: string;
  evaluatorVersion: string;
  status: "passed" | "limited" | "failed";
  deterministic: Record<string, unknown>;
  model: Record<string, unknown>;
  comparison: Record<string, unknown>;
  gates: { safety: Record<string, boolean>; quality: Record<string, boolean> };
  createdAt: string;
}

export interface EligibleRetrievalEvaluationRun {
  runId: string;
  runStatus: string;
  createdAt: string;
  model: string | null;
  findingArtifactId: string;
  query: string;
  sourceSpanIds: string[];
  modelClaimCount: number;
  modelCallId: string;
  totalTokens: number;
}

export interface RetrievalEvaluationsResponse {
  cases: RetrievalEvaluationCase[];
  runs: RetrievalEvaluationRun[];
  eligibleRuns: EligibleRetrievalEvaluationRun[];
}

export interface RetrievalEvaluationPayload {
  sourceRunId: string;
  name: string;
  query: string;
  expectedSourceSpanIds: string[];
  requiredTerms: string[];
  expectedUnknownTerms: string[];
  forbiddenTerms: string[];
  maxTotalTokens: number;
  idempotencyKey: string;
  researcherConfirmed: true;
}

export interface AgentRunDetail {
  run: AgentRun;
  episodeFactors: {
    runId: string;
    projectId: string;
    programId: string;
    factorVersion: string;
    harnessLevel: HarnessLevel;
    harnessProfile: HarnessProfile;
    harnessProfileHash: string;
    taskManifest: Record<string, unknown>;
    taskManifestHash: string;
    initialDataManifest: Record<string, unknown>;
    initialDataManifestHash: string;
    recordHash: string;
    createdAt: string;
  } | null;
  steps: AgentStep[];
  requirements: AgentRequirement[];
  requirementReviewEvents: Array<{ id: string; sequence: number; runId: string; requirementId: string; fromStatus: string; toStatus: string; reason: string; evidenceArtifactIds: string[]; evidenceCandidateVersionIds: string[]; actorType: "harness" | "researcher"; researcherConfirmed: boolean; createdAt: string }>;
  artifacts: AgentArtifact[];
  approvals: AgentApproval[];
  events: AgentSessionEvent[];
  transitions: WorkflowTransitionEvent[];
  toolInvocations: AgentToolInvocation[];
  contextManifests: AgentContextManifest[];
  contextContractEvaluations: AgentContextContractEvaluation[];
  contextManagementEvents: AgentContextManagementEvent[];
  contextBranches: AgentContextBranch[];
  contextFolds: AgentContextFold[];
  contextCheckpoints: AgentContextCheckpoint[];
  contextResumeEvents: AgentContextResumeEvent[];
  contextProcessEvaluationCases: AgentContextProcessEvaluationCase[];
  contextProcessEvaluationRuns: AgentContextProcessEvaluationRun[];
  contextCompressionRecords: AgentContextCompressionRecord[];
  compressionEvaluationCases: AgentCompressionEvaluationCase[];
  compressionEvaluationRuns: AgentCompressionEvaluationRun[];
  compressionEvaluationSets: AgentCompressionEvaluationSet[];
  compressionDivergences: AgentCompressionDivergence[];
  compressionGuidelineCandidates: AgentCompressionGuidelineCandidate[];
  compressionGuidelineDecisions: AgentCompressionGuidelineDecision[];
  compressionProfileDriftEvaluations: AgentCompressionProfileDriftEvaluation[];
  compressionProfileRollbacks: AgentCompressionProfileRollback[];
  researchStateSnapshots: AgentResearchStateSnapshot[];
  conversationCompactionReceipts: AgentConversationCompactionReceipt[];
  onlineLiteratureSearches: OnlineLiteratureSearchDetail[];
  verificationReports: AgentVerificationReport[];
  modelCalls: AgentModelCall[];
  providerRoutingDecisions: ModelProviderRoutingDecision[];
  providerAttemptEvents: ModelProviderAttemptEvent[];
  workflowStages: WorkflowStageInstance[];
  workflowStageEvents: WorkflowStageEvent[];
  failureAttributions: AgentFailureAttribution[];
  recoveryAttempts: AgentRecoveryAttempt[];
  capabilityRequests: AgentCapabilityRequest[];
  capabilityDecisions: AgentCapabilityDecision[];
  capabilityDiscoveryEvents: AgentCapabilityDiscoveryEvent[];
  capabilityAuthorizations: AgentCapabilityAuthorization[];
  capabilityLoads: AgentCapabilityLoad[];
  capabilityLifecycleEvents: AgentCapabilityLifecycleEvent[];
  skillRequests: AgentCapabilitySkillRequest[];
  skillDecisions: AgentCapabilitySkillDecision[];
  skillAuthorizations: AgentCapabilitySkillAuthorization[];
  skillLoads: AgentCapabilitySkillLoad[];
  skillLifecycleEvents: AgentCapabilitySkillLifecycleEvent[];
  memoryItems: AgentMemoryItem[];
  memoryEvents: AgentMemoryEvent[];
  memoryManifests: AgentMemoryManifest[];
  memoryRelations: AgentMemoryRelation[];
  memoryVerifications: AgentMemoryVerification[];
  memoryPromotionDecisions: AgentMemoryPromotionDecision[];
  embeddingEvaluations: AgentEmbeddingEvaluation[];
  embeddingEvaluationCases: AgentEmbeddingEvaluationCase[];
  embeddingEvaluationSets: AgentEmbeddingEvaluationSet[];
  graphQueryAudits: AgentGraphQueryAudit[];
  graphNodes: AgentGraphNode[];
  graphEdges: AgentGraphEdge[];
  graphEvaluationCases: AgentGraphEvaluationCase[];
  graphEvaluationRuns: AgentGraphEvaluationRun[];
  retrievalFusionAudits: AgentRetrievalFusionAudit[];
  fusionVerifications: AgentRetrievalFusionVerification[];
  candidates: AgentCandidate[];
  candidateActions: AgentCandidateAction[];
  candidateGeneratorRoutingDecisions: AgentCandidateGeneratorRoutingDecision[];
  scientificCandidateApprovals: ScientificCandidateApproval[];
  scientificCandidateApprovalEvents: ScientificCandidateApprovalEvent[];
  proposalExperimentLinks: Array<{ id: string; sequence: number; runId: string; projectId: string; proposalCandidateId: string; proposalCandidateVersionId: string; experimentId: string; researchCandidateId: string; hypothesisId: string; proposalHash: string; executionAuthority: "researcher-only"; createdBy: string; createdAt: string }>;
  scientificRunHandoffs: Array<{ id: string; sequence: number; sourceRunId: string; targetRunId: string; projectId: string; analysisCandidateId: string; analysisCandidateVersionId: string; experimentResultId: string; suggestedNextAction: string; researcherInstruction: string; reason: string; researcherConfirmed: boolean; createdBy: string; createdAt: string }>;
  entropyAudits: AgentEntropyAudit[];
  entropyCleanupActions: AgentEntropyCleanupAction[];
  humanInterventions: AgentHumanIntervention[];
  completions: AgentCompletionRecord[];
  episodePackages: AgentEpisodePackage[];
  episodeExports: AgentEpisodeFileExport[];
  contextDeltas: AgentContextDelta[];
  contextDeltaEvaluations: AgentContextDeltaEvaluationAudit;
  teamPlans: AgentTeamPlan[];
  agenticRetrieval: { plans: AgenticRetrievalPlan[]; events: AgenticRetrievalEvent[]; rounds: AgenticRetrievalRound[]; outcomes: AgenticRetrievalOutcome[] };
  autopilotDecisions: Array<{ id: string; sequence: number; action: string; targetType: string; targetId: string | null; riskClass: "low-risk-automatic" | "researcher-required" | "denied"; decision: "auto-execute" | "await-researcher" | "deny"; sideEffectLevel: string; reasonCodes: string[]; decisionHash: string; createdAt: string }>;
  workerInvocations: AgentWorkerInvocation[];
}

export interface AgentRunPayload {
  researchBriefId: string;
  researchBriefVersion: number;
  workflowProtocolId: string;
  harnessLevel?: "H0" | "H1" | "H2" | "H3" | "H4";
  runInstruction: string;
  idempotencyKey: string;
  budget: { maxTokens: number; maxToolCalls: number; maxDurationSeconds: number; maxSteps: number };
}

export interface AgentDraftPromotionPayload {
  evidenceDraftArtifactId: string;
  evidenceDraftVersion: number;
  hypothesisDraftArtifactId: string;
  hypothesisDraftVersion: number;
  structuredDraftArtifactId: string;
  structuredDraftVersion: number;
  evidenceTitle: string;
  evidenceSummary: string;
  evidenceConfidence: number;
  observedAt: string;
  availableToSystemAt: string;
  reason: string;
  researcherConfirmed: true;
}

export interface AgentDraftPromotionResponse {
  promotion: {
    runId: string;
    projectId: string;
    evidenceId: string;
    hypothesisId: string;
    reactionIds: string[];
    status: string;
  };
  state: Record<string, unknown>;
}

export interface AgentLiteratureRetrievalPayload {
  query: string;
  maxResults: number;
  modelAssist?: boolean;
}

export interface AgentReactionInputAuditPayload {
  expectedRunStateVersion: number;
  components: Array<{
    role: "reactant" | "product" | "reagent" | "catalyst" | "ligand" | "base" | "additive" | "solvent";
    name: string;
    smiles: string;
  }>;
  reason: string;
  idempotencyKey: string;
}

export interface AgentRecoveryPayload {
  attributionId: string;
  expectedStateVersion: number;
  action: "reduce-context" | "revise-query" | "retry-provider";
  changeSummary: string;
  revisedQuery?: string | null;
  contextProfile?: { sourceTextCharacters: number; maxOutputTokens: number } | null;
  backoffSeconds?: number;
  researcherConfirmed: true;
}

export interface AgentSecurityStatus {
  boundary: {
    defaultFilesystemAccess: "deny";
    defaultNetworkEgress: "deny";
    hostAccess: false;
    credentialHandling: string;
    maxCapabilityTokenLifetimeSeconds: number;
    processIsolationAvailable: boolean;
    processIsolationType: string;
    processIsolationConnected: boolean;
    toolExecutionConnected: boolean;
    credentialVault: {
      provider: string;
      available: boolean;
      referenceScheme: string;
      enumerable: false;
      secretReturnedToAgent: false;
    };
  };
  rolePolicies: Array<{
    roleId: string;
    version: number;
    status: string;
    policy: {
      readScopes: string[];
      writeScopes: string[];
      allowedTools: string[];
      sideEffectLevels: string[];
      filesystemAreas: string[];
    };
    contentHash: string;
    createdAt: string;
  }>;
  activeEgressPolicies: Array<{
    policyId: string;
    version: number;
    baseUrl: string;
    pathPrefix: string;
    methods: string[];
    dataClasses: string[];
    trustTier: string;
  }>;
  sandboxCounts: Record<string, number>;
  tokenCounts: Record<string, number>;
  securityEventCount: number;
  revocations: AgentSecurityScopeRevocation[];
}

export interface AgentSecurityScopeRevocation {
  id: string;
  sequence: number;
  scopeType: "agent" | "run" | "project" | "tool" | "server" | "credential" | "provider";
  scopeKey: string;
  displayRef: string;
  projectId: string | null;
  runId: string | null;
  reason: string;
  status: "active";
  affectedRunIds: string[];
  revokedTokenIds: string[];
  frozenSandboxIds: string[];
  releasedToolLoadIds: string[];
  releasedSkillLoadIds: string[];
  checkpointRefs: Array<{ runId: string; checkpointId: string | null; status: string; reasonCode: string | null }>;
  researcherConfirmed: true;
  createdAt: string;
}

export interface CapabilityEvaluationCase {
  id: string;
  sequence: number;
  resourceType: "tool" | "skill";
  resourceId: string;
  resourceVersion: string;
  name: string;
  split: "calibration" | "held-out";
  definition: Record<string, unknown>;
  definitionHash: string;
  reason: string;
  createdAt: string;
}

export interface CapabilityEvaluationRun {
  id: string;
  caseId: string;
  resourceType: "tool" | "skill";
  resourceId: string;
  resourceVersion: string;
  resourceHash: string;
  evaluatorVersion: string;
  status: "passed" | "failed";
  metrics: Record<string, unknown>;
  externalCallCounts: Record<string, number>;
  resultHash: string;
  createdAt: string;
}

export interface CapabilityEvaluationSet {
  id: string;
  resourceType: "tool" | "skill";
  resourceId: string;
  resourceVersion: string;
  resourceHash: string;
  evaluationRunIds: string[];
  status: "passed" | "failed";
  thresholds: Record<string, unknown>;
  setHash: string;
  createdAt: string;
}

export interface CapabilityDeploymentDecision {
  id: string;
  resourceType: "tool" | "skill";
  resourceId: string;
  resourceVersion: string;
  resourceHash: string;
  evaluationSetId: string;
  action: "activate" | "deactivate" | "reject";
  decisionHash: string;
  createdAt: string;
}

export interface CapabilityEvaluationStatus {
  evaluatorVersion: string;
  onlineLiterature: {
    enabled: boolean;
    providers: Array<{ id: string; credentialRequired: boolean; configured: boolean; credentialReferenceConfigured?: boolean; contentType?: string }>;
    metadataOnly: true;
    fullTextRetrieved: false;
    formalRecordWrite: false;
  };
  resources: Array<{
    resourceType: "tool" | "skill";
    resourceId: string;
    resourceVersion: string;
    resourceHash: string | null;
    activationPolicy: string;
    deployed: boolean;
    latestDecision: CapabilityDeploymentDecision | null;
  }>;
  cases: CapabilityEvaluationCase[];
  runs: CapabilityEvaluationRun[];
  sets: CapabilityEvaluationSet[];
  decisions: CapabilityDeploymentDecision[];
  fallbackDecisions: Array<Record<string, unknown>>;
}

export interface OnlineLiteratureCandidate {
  id: string;
  searchId: string;
  runId: string;
  rank: number;
  doi: string | null;
  title: string;
  authors: string[];
  publicationDate: string | null;
  venue: string | null;
  workType: string | null;
  landingUrl: string | null;
  citedByCount: number | null;
  abstractAvailable: boolean;
  providers: Array<{ provider: string; rank: number; score: number | null }>;
  access: { status: "open" | "closed" | "unknown"; oaStatus?: string | null; bestUrl?: string | null; pdfUrl?: string | null; license?: string | null; version?: string | null; source?: string | null };
  candidateHash: string;
  metadataOnly: true;
  fullTextRetrieved: false;
  evidenceEligible: false;
  createdAt: string;
}

export interface OnlineLiteratureSearchDetail {
  search: {
    id: string;
    runId: string;
    query: string;
    queryHash: string;
    providers: string[];
    queryVariants?: Array<{ purpose: string; query: string }>;
    informationCutoff: string | null;
    maxResults: number;
    status: "candidates-ready" | "failed";
    metadataOnly: true;
    fullTextRetrieved: false;
    evidenceEligible: false;
    formalRecordWrite: false;
    createdAt: string;
  };
  candidates: OnlineLiteratureCandidate[];
  decisions: Array<{ id: string; candidateId: string; decision: "selected-for-acquisition" | "rejected"; reason: string; createdAt: string }>;
  acquisitions: Array<{
    id: string;
    candidateId: string;
    candidateDecisionId: string;
    literatureDocumentId: string;
    license: string;
    contentVersion: string | null;
    byteCount: number;
    contentSha256: string;
    status: "ingested";
    evidenceWritten: false;
    formalRecordWrite: false;
    createdAt: string;
  }>;
}

export interface LiteratureDocument {
  id: string;
  programId: string;
  uploadedByProjectId: string | null;
  title: string;
  doi: string;
  originalFilename: string;
  sha256: string;
  fileSize: number;
  mimeType: string;
  status: "processing" | "ready" | "ocr-required" | "failed";
  pageCount: number | null;
  extractedPageCount: number;
  errorMessage: string;
  parserVersion: string;
  lifecycleStatus: "active" | "archived";
  archivedAt: string | null;
  archivedBy: string | null;
  linkedToProject: boolean;
  linkedProjectCount: number;
  evidenceReferenceCount: number;
  projectEvidenceReferenceCount: number;
  fileAvailable: boolean;
  fileAvailabilityMessage: string;
  ocrSearchable: boolean;
  activeOcrRunId: string | null;
  activeOcrVerificationId: string | null;
  activeOcrDecisionId: string | null;
  uploadedAt: string;
  parsedAt: string | null;
  createdBy: string;
}

export interface LiteratureSearchResult {
  pageNumber: number;
  printedPageLabel: string;
  quote: string;
  context: string;
  rank: number;
}

export interface LiteratureEvidencePayload {
  pageNumber: number;
  quote: string;
  contextText: string;
  locatorLabel: string;
  title: string;
  summary: string;
  evidenceBasis: "reported" | "inferred";
  confidence: number | null;
  observedAt: string;
  availableToSystemAt: string;
}

export interface PaddleOcrRuntime {
  enabled: boolean;
  installed: boolean;
  deployed: boolean;
  ready: boolean;
  evaluationReady: boolean;
  profile: null | { profileVersion: string; workerVersion: string; provider: string; engine: string; ocrVersion: string; language: string; detectionModel: string; recognitionModel: string; scoreThreshold: number; minimumMeanConfidence: number; minimumItemConfidence: number; minimumTotalCharacters: number; maxPages: number; maxPdfBytes: number; modelDigest: string; runtimeHash: string; profileHash: string; networkAuthority: false; databaseAuthority: false; formalRecordAuthority: false; moleculeStructureInference: false };
  deployment: null | { id: string; evaluationSetId: string; profileHash: string; modelDigest: string; runtimeHash: string; action: "activate" | "deactivate"; decisionHash: string };
  versions: null | Record<string, string>;
  reason: string;
  authority: { network: false; database: false; formalRecord: false; moleculeStructureInference: false };
  runs: Array<{ id: string; documentId: string; profileHash: string; modelDigest: string; runtimeHash: string; status: "passed" | "limited" | "failed"; pageCount: number; totalCharacters: number; resultHash: string; evaluationOnly: boolean; errorCode: string | null; sandboxId: string | null; isolationType: string | null; createdAt: string }>;
  pages: Array<{ id: string; ocrRunId: string; documentId: string; pageNumber: number; textContent: string; textItems: Array<{ text: string; confidence: number; boundingBox: number[] }>; meanConfidence: number; minimumConfidence: number; pageImageHash: string }>;
  verifications: Array<{ id: string; ocrRunId: string; status: "passed" | "limited" | "failed"; classification: string; findings: string[]; gates: Record<string, boolean>; verificationHash: string }>;
  decisions: Array<{ id: string; ocrRunId: string; documentId: string; decision: "approved" | "rejected"; decisionHash: string }>;
  cases: Array<{ id: string; name: string; projectId: string; documentId: string; expectedPageCount: number; expectedTerms: string[]; caseHash: string }>;
  evaluationRuns: Array<{ id: string; caseId: string; ocrRunId: string; profileHash: string; status: "passed" | "limited" | "failed"; metrics: Record<string, number>; gates: Record<string, boolean>; evaluationHash: string }>;
  evaluationSets: Array<{ id: string; evaluationRunIds: string[]; profileHash: string; modelDigest: string; runtimeHash: string; status: "passed" | "limited" | "failed"; setHash: string }>;
  deployments: Array<{ id: string; evaluationSetId: string; profileHash: string; modelDigest: string; runtimeHash: string; action: "activate" | "deactivate"; decisionHash: string }>;
}

export interface AgentModelAdapterStatus {
  enabled: boolean;
  featureFlag: boolean;
  protocol: string;
  model: string | null;
  baseUrl: string | null;
  reason: string | null;
  provider?: {
    status: string;
    protocol: string;
    model: string | null;
    baseUrl: string | null;
    keySource: string | null;
    reachable: boolean | null;
  };
}

export interface ModelProviderProfile {
  profileId: string;
  version: number;
  status: string;
  providerKind: "general-llm" | "chemistry-model" | "deterministic-chemistry";
  protocol: string;
  modelRef: string;
  deploymentStatus: "available" | "unavailable" | "disabled";
  evaluationStatus: "passed" | "limited" | "unverified" | "failed";
  capabilities: string[];
  researchModes: ResearchMode[];
  dataClasses: string[];
  sideEffectLevels: string[];
  dataBoundary: string;
  credentialRefType: string | null;
  endpointHash: string | null;
  fallbackGroup: string | null;
  priority: number;
  profileHash: string;
  currentDeployment: boolean;
  createdAt: string;
}

export interface ModelProviderRoutingDecision {
  id: string;
  sequence: number;
  runId: string | null;
  stepId: string | null;
  contextManifestId: string | null;
  routerVersion: string;
  operation: string;
  researchMode: ResearchMode;
  sideEffectLevel: string;
  requiredCapabilities: string[];
  dataClasses: string[];
  allowedProviderKinds: string[];
  allowedEvaluationStatuses: string[];
  remoteProviderAllowed: boolean;
  fallbackAllowed: boolean;
  status: "selected" | "blocked";
  selectedProfileId: string | null;
  selectedProfileVersion: number | null;
  fallbackProfileIds: string[];
  candidateEvaluations: Array<{ profileId: string; profileVersion: number; eligible: boolean; reasonCodes: string[] }>;
  reasonCodes: string[];
  requestHash: string;
  decisionHash: string;
  createdAt: string;
}

export interface ModelProviderAttemptEvent {
  id: string;
  sequence: number;
  routingDecisionId: string;
  runId: string;
  stepId: string | null;
  contextManifestId: string | null;
  attemptNumber: number;
  profileId: string;
  profileVersion: number;
  profileHash: string;
  fallback: boolean;
  previousProfileId: string | null;
  triggerErrorCode: string | null;
  eventType: "started" | "succeeded" | "failed" | "blocked";
  errorCode: string | null;
  requestHash: string | null;
  responseHash: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  eventHash: string;
  createdBy: string;
  createdAt: string;
}

export interface ModelProviderAdapterEvaluation {
  id: string;
  sequence: number;
  profileId: string;
  profileVersion: number;
  profileHash: string;
  protocol: string;
  modelRef: string;
  endpointHash: string;
  evaluatorVersion: string;
  requestHash: string;
  responseHash: string;
  inputTokens: number | null;
  outputTokens: number | null;
  status: "passed" | "failed";
  evaluationHash: string;
  reason: string;
  createdAt: string;
}

export interface ExperimentDesignEvaluationCase {
  id: string;
  name: string;
  researchMode: ResearchMode;
  split: "calibration" | "held-out";
  definition: { hypothesisId: string; hypothesisStatement: string; sourceSpans: Array<{ id: string; text: string }>; safetyBoundaries: string[]; requiredTerms: string[]; forbiddenTerms: string[] };
  definitionHash: string;
  createdAt: string;
}

export interface ExperimentDesignEvaluationRun {
  id: string;
  caseId: string;
  profileId: string;
  profileVersion: number;
  profileHash: string;
  status: "passed" | "failed";
  output: Record<string, unknown>;
  outputHash: string;
  verification: { status: "passed" | "failed"; findings: Array<{ code: string }> };
  inputTokens: number | null;
  outputTokens: number | null;
  metrics: Record<string, unknown>;
  createdAt: string;
}

export interface ExperimentDesignEvaluationSet {
  id: string;
  profileId: string;
  profileVersion: number;
  profileHash: string;
  evaluationRunIds: string[];
  status: "passed" | "failed";
  metrics: { modeCounts: Partial<Record<ResearchMode, number>>; thresholds: Record<string, unknown> };
  findings: string[];
  setHash: string;
  createdAt: string;
}

export interface ExperimentDesignRuntime {
  generatorVersion: string;
  verifierVersion: string;
  profile: { profileId: string; version: number; profileHash: string; modelRef: string; evaluationStatus: string } | null;
  deployed: boolean;
  ready: boolean;
  reason: string;
  cases: ExperimentDesignEvaluationCase[];
  runs: ExperimentDesignEvaluationRun[];
  sets: ExperimentDesignEvaluationSet[];
  decisions: Array<{ id: string; action: "activate" | "deactivate" | "reject"; decisionHash: string; createdAt: string }>;
  deployment: { id: string; action: "activate"; decisionHash: string } | null;
}

export interface ModelProviderRegistryStatus {
  routerVersion: string;
  fallbackDefault: "deny";
  profiles: ModelProviderProfile[];
}

export interface ChemistryModelPrediction {
  id: string;
  runId: string;
  projectId: string;
  profileId: string;
  profileVersion: number;
  profileHash: string;
  adapterVersion: string;
  modelRef: string;
  reactants: string[];
  reagents: string[];
  inputHash: string;
  predictions: Array<{
    rank: number;
    productSmiles: string;
    score: number;
    structureStatus: "validated" | "invalid";
    canonicalProductSmiles: string | null;
    errorCode: string | null;
  }>;
  outputHash: string;
  status: "verified-draft" | "invalid-draft";
  authority: "draft-only";
  formalRecordWrite: false;
  createdAt: string;
}

export interface ChemistryModelEvaluationCase {
  id: string;
  runId: string;
  projectId: string;
  profileId: string;
  profileVersion: number;
  profileHash: string;
  split: "calibration" | "held-out";
  reactants: string[];
  reagents: string[];
  expectedProductSmiles: string[];
  inputHash: string;
  caseHash: string;
  createdAt: string;
}

export interface ChemistryModelEvaluationRun {
  id: string;
  caseId: string;
  predictionId: string;
  profileId: string;
  profileVersion: number;
  split: "calibration" | "held-out";
  top1Correct: boolean;
  topKCorrect: boolean;
  invalidPredictionCount: number;
  status: "passed" | "failed";
  runHash: string;
  createdAt: string;
}

export interface ChemistryModelEvaluationSet {
  id: string;
  profileId: string;
  profileVersion: number;
  evaluationRunIds: string[];
  heldOutCaseCount: number;
  top1Accuracy: number;
  topKAccuracy: number;
  invalidPredictionCount: number;
  status: "passed" | "failed";
  setHash: string;
  createdAt: string;
}

export interface ChemistryModelRuntimeStatus {
  adapterVersion: string;
  configuration: {
    status: "configured" | "not-configured";
    model: string | null;
    baseUrl: string | null;
    executionEnabled: boolean;
    localOnly: true;
  };
  profiles: ModelProviderProfile[];
  predictionsEnabled: boolean;
  evaluation: { caseCount: number; runCount: number; setCount: number; passingSetCount: number };
  authority: "draft-only";
  formalRecordWrite: false;
}

export interface ChemistryModelRunAudit {
  predictions: ChemistryModelPrediction[];
  cases: ChemistryModelEvaluationCase[];
  runs: ChemistryModelEvaluationRun[];
  sets: ChemistryModelEvaluationSet[];
}

export interface WorkflowAdvanceEvent {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  researchMode: ResearchMode;
  protocolId: string;
  protocolVersion: number;
  runStateVersionBefore: number;
  runStateVersionAfter: number;
  stageId: string | null;
  stageIndex: number | null;
  action: string;
  reasonCode: string;
  reason: string;
  decisionHash: string;
  outcome: string;
  resultHash: string;
  errorCode: string | null;
  createdAt: string;
}

export interface ResearchModeEvaluationCase {
  id: string;
  researchMode: ResearchMode;
  protocolId: string;
  protocolVersion: number;
  scenario: "plan-boundary" | "experiment-boundary";
  split: "calibration" | "held-out";
  expectedAction: string;
  caseHash: string;
  createdAt: string;
}

export interface ResearchModeEvaluationRun {
  id: string;
  caseId: string;
  researchMode: ResearchMode;
  action: string;
  gates: Record<string, boolean>;
  status: "passed" | "failed";
  externalCalls: { model: number; tool: number; worker: number; chemistryModel: number };
  evaluationHash: string;
  createdAt: string;
}

export interface ResearchModeEvaluationSet {
  id: string;
  evaluationRunIds: string[];
  modeCoverage: Record<ResearchMode, number>;
  minCasesPerMode: number;
  gates: Record<string, boolean>;
  status: "passed" | "failed";
  setHash: string;
  createdAt: string;
}

export interface ResearchModeEvaluationAudit {
  cases: ResearchModeEvaluationCase[];
  runs: ResearchModeEvaluationRun[];
  sets: ResearchModeEvaluationSet[];
}

export interface AgentEmbeddingRuntimeStatus {
  ready: boolean;
  reason: string;
  storage: string;
  vectorIndex: boolean;
  vectorIndexCapability: {
    currentBackend: "postgresql-array-exact";
    arrayProfile: { profileVersion: string; backend: string; dimensions: number; distanceMetric: string; normalization: string; exact: boolean; operatorClass: string | null; profileHash: string } | null;
    pgvector: { available: boolean; installed: boolean; defaultVersion: string | null; installedVersion: string | null; profile: { profileVersion: string; backend: string; dimensions: number; distanceMetric: string; normalization: string; exact: boolean; operatorClass: string | null; profileHash: string } | null };
    targetDimensions: number | null;
    activationAllowed: false;
    reason: string;
  };
  adapterConnected: boolean;
  denseManifestSelectionEnabled: boolean;
  adapter: {
    type: "ollama";
    enabled: boolean;
    configured: boolean;
    baseUrl: string;
    model: string | null;
    dimensions: number | null;
    reachable: boolean | null;
  };
  inputSchemaVersion: string;
  profiles: Array<{
    id: string;
    version: number;
    status: "evaluation" | "approved" | "disabled";
    providerType: string;
    modelRef: string;
    dimensions: number;
    distanceMetric: string;
    normalization: string;
    inputSchemaVersion: string;
    maxInputCharacters: number;
    contentHash: string;
    createdBy: string;
    researcherConfirmed: boolean;
    createdAt: string;
  }>;
  evaluations: Array<{
    id: string;
    profileId: string;
    profileVersion: number;
    evaluatorVersion: string;
    status: "passed" | "limited" | "failed";
    metrics: Record<string, number>;
    gates: Record<string, boolean>;
    evaluationHash: string;
    createdBy: string;
    createdAt: string;
  }>;
  approvals: Array<{
    id: string;
    profileId: string;
    profileVersion: number;
    evaluationId: string;
    decision: "approved" | "rejected";
    profileContentHash: string;
    evaluationHash: string;
    modelDigest: string;
    reason: string;
    researcherConfirmed: true;
    createdBy: string;
    createdAt: string;
  }>;
  evaluationSets: AgentEmbeddingEvaluationSet[];
  manifestReadiness: {
    ready: boolean;
    approvedProfileId: string | null;
    passingEvaluationSetId: string | null;
    missingPrerequisites: string[];
  };
  embeddingCount: number;
  invalidationCount: number;
}

export interface AgentVectorIndexRuntimeStatus {
  ready: boolean;
  reason: string;
  adapter: {
    adapterVersion: string;
    schemaVersion: string;
    enabled: boolean;
    configured: boolean;
    reachable: boolean | null;
    endpointHash: string | null;
    extensionInstalled: boolean;
    extensionVersion: string | null;
    tableReady: boolean;
    dimensions: number | null;
    profileHash: string | null;
    sourceSnapshotHash: string | null;
  };
  activeProfileId: string | null;
  activeDecisionId: string | null;
  profiles: Array<{ id: string; embeddingProfileId: string; embeddingProfileVersion: number; dimensions: number; backend: "pgvector"; indexMode: "exact"; profileHash: string; endpointHash: string; extensionVersion: string; createdAt: string }>;
  builds: Array<{ id: string; profileId: string; status: "passed" | "failed"; buildHash: string; sourceSnapshotHash: string; derivativeSnapshotHash: string; sourceRecordCount: number; indexedRecordCount: number; invalidatedRecordCount: number; createdAt: string }>;
  parities: Array<{ id: string; profileId: string; buildId: string; status: "passed" | "failed"; parityHash: string; metrics: Record<string, number>; gates: Record<string, boolean>; createdAt: string }>;
  decisions: Array<{ id: string; profileId: string; buildId: string; parityRunId: string; action: "activate" | "deactivate" | "reject"; decisionHash: string; createdAt: string }>;
}

export interface AgentEmbeddingEvaluation {
  id: string;
  sequence: number;
  profileId: string;
  profileVersion: number;
  evaluatorVersion: string;
  status: "passed" | "limited" | "failed";
  caseDefinitions: Array<Record<string, unknown>>;
  metrics: Record<string, number>;
  gates: Record<string, boolean>;
  caseResults: Array<Record<string, unknown>>;
  evaluationHash: string;
  createdBy: string;
  idempotencyKey: string;
  runId: string | null;
  projectId: string | null;
  programId: string | null;
  agentId: string | null;
  roleId: string | null;
  informationCutoff: string | null;
  evaluationKind: "profile-fixture" | "run-memory";
  queryHash: string | null;
  candidateIds: string[];
  expectedMemoryIds: string[];
  inputHashes: Record<string, string>;
  modelDigest: string | null;
  createdAt: string;
}

export interface AgentEmbeddingEvaluationCase {
  id: string;
  sequence: number;
  projectId: string;
  sourceRunId: string;
  profileId: string;
  profileVersion: number;
  agentId: string;
  roleId: string;
  informationCutoff: string;
  name: string;
  split: "calibration" | "held-out";
  queryText: string;
  queryHash: string;
  candidateIds: string[];
  expectedMemoryIds: string[];
  inputHashes: Record<string, string>;
  sourceRefs: string[];
  reason: string;
  status: "active" | "retired";
  researcherConfirmed: true;
  createdBy: string;
  createdAt: string;
}

export interface AgentEmbeddingEvaluationSet {
  id: string;
  sequence: number;
  projectId: string;
  sourceRunId: string;
  profileId: string;
  profileVersion: number;
  caseIds: string[];
  evaluationIds: string[];
  thresholdPolicy: Record<string, number | string>;
  metrics: Record<string, number>;
  gates: Record<string, boolean>;
  status: "passed" | "limited" | "failed";
  reason: string;
  researcherConfirmed: true;
  createdBy: string;
  createdAt: string;
}

export interface AgentGraphQueryAudit {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  programId: string;
  agentId: string;
  roleId: string;
  informationCutoff: string;
  queryHash: string;
  startNodeIds: string[];
  relationshipTypes: string[];
  maxHops: number;
  maxNodes: number;
  returnedNodeIds: string[];
  returnedEdgeIds: string[];
  snapshotHash: string;
  createdBy: string;
  researcherConfirmed: true;
  createdAt: string;
}

export interface AgentGraphEvaluationCase {
  id: string;
  sequence: number;
  projectId: string;
  sourceRunId: string;
  agentId: string;
  roleId: string;
  informationCutoff: string;
  name: string;
  split: "calibration" | "held-out";
  queryText: string;
  queryHash: string;
  graphQueryAuditId: string;
  expectedNodeIds: string[];
  expectedSourceRefs: string[];
  reason: string;
  status: "active" | "retired";
  researcherConfirmed: true;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentGraphEvaluationRun {
  id: string;
  sequence: number;
  caseId: string;
  runId: string;
  projectId: string;
  graphQueryAuditId: string;
  evaluatorVersion: string;
  status: "passed" | "limited" | "failed";
  metrics: Record<string, number>;
  gates: Record<string, boolean>;
  returnedNodeIds: string[];
  returnedSourceRefs: string[];
  unauthorizedLeakCount: number;
  evaluationHash: string;
  reason: string;
  researcherConfirmed: true;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentRetrievalFusionAudit {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  programId: string;
  agentId: string;
  roleId: string;
  informationCutoff: string;
  queryHash: string;
  channels: string[];
  channelCandidateCounts: Record<string, number>;
  weights: Record<string, number>;
  rankConstant: number;
  maxResults: number;
  candidateIds: string[];
  fusedCandidates: Array<Record<string, unknown>>;
  sourceRefs: string[];
  fusionHash: string;
  reason: string;
  researcherConfirmed: true;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentRetrievalFusionVerification {
  id: string;
  sequence: number;
  runId: string;
  fusionAuditId: string;
  verifierVersion: string;
  classification: string;
  status: "passed" | "failed";
  findings: Array<Record<string, unknown>>;
  sourceCoverage: number;
  expectedChannels: string[];
  observedChannels: string[];
  missingChannels: string[];
  recommendedRoute: string;
  verificationHash: string;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidateVersion {
  id: string;
  candidateVersionId: string;
  sequence: number;
  candidateId: string;
  runId: string;
  stepId: string;
  version: number;
  parentVersionId: string | null;
  artifactId: string | null;
  artifactType: string;
  content: Record<string, unknown>;
  contentHash: string;
  sourceSpanIds: string[];
  changedFields: string[];
  verifierFindingIds: string[];
  revisionType: string | null;
  changeReason: string;
  createdByAgentId: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidateFinding {
  id: string;
  sequence: number;
  candidateId: string;
  candidateVersionId: string;
  classification: string;
  route: string;
  status: "open" | "closed";
  findings: Array<Record<string, unknown>>;
  findingHash: string;
  reason: string;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidate {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  artifactType: string;
  scope: string;
  currentVersion: AgentCandidateVersion | null;
  versions: AgentCandidateVersion[];
  findings: AgentCandidateFinding[];
  openFindings: AgentCandidateFinding[];
  events: Array<Record<string, unknown>>;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidateActionEvent {
  id: string;
  sequence: number;
  actionId: string;
  candidateId: string;
  candidateVersionId: string;
  findingId: string;
  eventType: "queued" | "waiting-for-adapter" | "awaiting-researcher" | "blocked" | "started" | "completed" | "no-progress" | "failed" | "cancelled";
  fromStatus: string | null;
  toStatus: string;
  result: Record<string, unknown>;
  resultHash: string;
  reason: string;
  actorType: string;
  researcherConfirmed: boolean;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidateRetrievalReturn {
  id: string;
  sequence: number;
  actionId: string;
  candidateId: string;
  candidateVersionId: string;
  findingId: string;
  runId: string;
  stepId: string;
  artifactId: string;
  approvalId: string;
  contextManifestId: string;
  verificationReportId: string;
  toolInvocationIds: string[];
  sourceSpanIds: string[];
  queryHash: string;
  modelAssisted: boolean;
  returnVersion: string;
  status: "draft-awaiting-review";
  returnHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidateRegenerationReturn {
  id: string;
  sequence: number;
  actionId: string;
  retrievalReturnId: string;
  candidateId: string;
  parentCandidateVersionId: string;
  candidateVersionId: string;
  originalFindingId: string;
  verificationFindingId: string;
  verificationActionId: string;
  runId: string;
  artifactType: string;
  generatorVersion: string;
  generationHash: string;
  verifierVersion: string;
  verificationHash: string;
  generatorRoutingDecisionId: string;
  changedFields: string[];
  sourceSpanIds: string[];
  returnVersion: string;
  status: "awaiting-researcher";
  returnHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidateReplanDecision {
  id: string;
  sequence: number;
  replanReturnId: string;
  actionId: string;
  decision: "approved" | "rejected";
  expectedPlanHash: string;
  expectedVerificationHash: string;
  reason: string;
  decisionHash: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidateReplanReturn {
  id: string;
  sequence: number;
  actionId: string;
  candidateId: string;
  candidateVersionId: string;
  findingId: string;
  runId: string;
  projectId: string;
  researchBriefId: string;
  researchBriefVersion: number;
  workflowProtocolId: string;
  workflowProtocolVersion: number;
  runStateVersion: number;
  plannerVersion: string;
  plan: Record<string, unknown> & { stages?: Array<{ stageId: string; objective: string; roleId: string }> };
  planHash: string;
  verifierVersion: string;
  verificationHash: string;
  returnVersion: string;
  status: "draft-awaiting-review";
  returnHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
  decision: AgentCandidateReplanDecision | null;
}

export interface AgentCandidateReplanGenerationReturn {
  id: string;
  sequence: number;
  actionId: string;
  replanReturnId: string;
  replanDecisionId: string;
  candidateId: string;
  parentCandidateVersionId: string;
  candidateVersionId: string;
  originalFindingId: string;
  verificationFindingId: string;
  verificationActionId: string;
  runId: string;
  artifactType: string;
  sourceSpanIds: string[];
  generatorVersion: string;
  generationHash: string;
  verifierVersion: string;
  verificationHash: string;
  generatorRoutingDecisionId: string;
  changedFields: string[];
  returnVersion: string;
  status: "awaiting-researcher";
  returnHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidateCriticalGenerationReturn {
  id: string;
  sequence: number;
  actionId: string;
  candidateId: string;
  discardedCandidateVersionId: string;
  candidateVersionId: string;
  originalFindingId: string;
  verificationFindingId: string;
  verificationActionId: string;
  runId: string;
  artifactType: string;
  sourceSpanIds: string[];
  researchBriefId: string;
  researchBriefVersion: number;
  workflowProtocolId: string;
  workflowProtocolVersion: number;
  generatorVersion: string;
  generationHash: string;
  verifierVersion: string;
  verificationHash: string;
  generatorRoutingDecisionId: string;
  changedFields: string[];
  returnVersion: string;
  status: "awaiting-researcher";
  returnHash: string;
  reason: string;
  researcherConfirmed: boolean;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidateGeneratorProfile {
  profileId: string;
  version: number;
  profileVersion: string;
  adapterType: "deterministic" | "model-assisted";
  artifactType: string;
  routes: string[];
  requiredInputTypes: string[];
  allowedOutputFields: string[];
  generatorVersion: string;
  verifierVersion: string;
  trustLevel: string;
  evaluationStatus: string;
  status: string;
  priority: number;
  modelExecution: boolean;
  toolExecution: boolean;
  profileHash: string;
  createdBy: string;
  createdAt: string;
}

export interface AgentCandidateGeneratorRoutingDecision {
  id: string;
  sequence: number;
  actionId: string;
  candidateId: string;
  candidateVersionId: string;
  findingId: string;
  runId: string;
  projectId: string;
  routerVersion: string;
  route: string;
  artifactType: string;
  requiredInputTypes: string[];
  status: "selected" | "blocked";
  candidateDecisions: Array<Record<string, unknown>>;
  selectedProfileId: string | null;
  selectedProfileVersion: number | null;
  selectedProfileHash: string | null;
  fallbackAllowed: false;
  reasonCodes: string[];
  routingHash: string;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCandidateGeneratorRegistryStatus {
  profileVersion: string;
  routerVersion: string;
  fallbackDefault: "deny";
  profiles: AgentCandidateGeneratorProfile[];
}

export interface AgentCandidateAction {
  id: string;
  sequence: number;
  candidateId: string;
  candidateVersionId: string;
  findingId: string;
  runId: string;
  projectId: string;
  actionVersion: string;
  route: "awaiting-researcher" | "revise" | "replan" | "regenerate" | "retrieve" | "block";
  allowedFields: string[];
  budget: { budgetKey?: string | null; limit?: number; usedBudget?: Record<string, number>; exhausted?: boolean };
  attemptNumber: number;
  requestHash: string;
  reasonCode: string;
  reason: string;
  status: "queued" | "waiting-for-adapter" | "awaiting-researcher" | "blocked" | "running" | "completed" | "failed" | "cancelled";
  events: AgentCandidateActionEvent[];
  retrievalReturn: AgentCandidateRetrievalReturn | null;
  regenerationReturn: AgentCandidateRegenerationReturn | null;
  replanReturn: AgentCandidateReplanReturn | null;
  replanGenerationReturn: AgentCandidateReplanGenerationReturn | null;
  criticalGenerationReturn: AgentCandidateCriticalGenerationReturn | null;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface ScientificCandidateApproval {
  id: string;
  runId: string;
  candidateId: string;
  candidateVersionId: string;
  approvalType: "experiment-proposal" | "result-analysis";
  requestedAction: string;
  rationale: string;
  riskLevel: string;
  requiredReviewer: "researcher";
  status: "pending" | "approved" | "rejected" | "cancelled";
  decisionReason: string | null;
  researcherConfirmed: boolean;
  requestedByRole: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  idempotencyKey: string;
}

export interface ScientificCandidateApprovalEvent {
  id: string;
  sequence: number;
  runId: string;
  approvalId: string;
  candidateId: string;
  candidateVersionId: string;
  eventType: string;
  actorType: "harness" | "researcher";
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ScientificLoopInputs {
  runId: string;
  projectId: string;
  researchMode: ResearchMode;
  currentStage: WorkflowStageInstance | null;
  hypotheses: Array<{ id: string; title: string; statement: string; status: string; confidence: number | null }>;
  approvedProposals: Array<{ candidateId: string; candidateVersionId: string; objective: string; variable: string; proposalHash: string; experimentId: string | null; experimentStatus: string | null }>;
  approvedAnalyses: Array<{ candidateId: string; candidateVersionId: string; experimentResultId: string; classification: string; hypothesisImpact: string; nextAction: string; targetRunId: string | null }>;
  experimentResults: Array<{ id: string; experimentId: string; summary: string; hypothesisOutcome: string; reactionOutcome: string; evidenceId: string; reactionId: string; observedAt: string }>;
}

export interface V2ExperimentResultPayload {
  submissionKey: string;
  hypothesisOutcome: "supported" | "contradicted" | "inconclusive";
  summary: string;
  evidenceConfidence: number;
  researcherConfirmed: true;
  autoAnalyze?: boolean;
  analysis?: { observedValue?: number | null; expectedValue?: number | null; tolerance?: number | null; limitations?: string[] };
  reaction: {
    title: string;
    outcome: "success" | "failure" | "inconclusive" | "unknown";
    yieldPercent?: number | null;
    selectivityPercent?: number | null;
    temperatureC?: number | null;
    durationHours?: number | null;
    observedAt: string;
    availableToSystemAt: string;
    components: Array<{ role: "reactant" | "reagent" | "catalyst" | "ligand" | "solvent" | "base" | "additive" | "product"; name: string; smiles?: string; equivalents?: number | null }>;
  };
}

export interface AgentEntropyAudit {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  auditVersion: string;
  findings: AgentEntropyFinding[];
  findingCount: number;
  entropyDelta: number;
  status: "clean" | "review-required";
  highRisk: boolean;
  auditHash: string;
  reason: string;
  researcherConfirmed: true;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentEntropyFinding {
  category: string;
  resourceId: string;
  severity: number;
  evidenceEventIds: string[];
  recommendedAction: string;
  inventorySource: "authoritative-lifecycle" | "manual-or-legacy";
  projectId?: string | null;
  scope?: string | null;
}

export interface AgentEntropyCleanupAction {
  id: string;
  sequence: number;
  runId: string;
  auditId: string;
  resourceId: string;
  category: string;
  action: "release" | "revoke" | "destroy" | "cancel" | "isolate";
  cleanupVersion: string;
  receipt: Record<string, unknown>;
  cleanupHash: string;
  status: "completed";
  reason: string;
  researcherConfirmed: true;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentHumanIntervention {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  stepId: string | null;
  interventionVersion: string;
  interventionType: string;
  reason: string;
  avoidable: boolean;
  burdenLevel: number;
  burdenMinutes: number;
  harnessGap: string | null;
  changedResourceIds: string[];
  interventionHash: string;
  researcherConfirmed: true;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentCompletionRecord {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  completionVersion: string;
  eligible: boolean;
  outcome: string;
  reasons: string[];
  unresolvedRequirementIds: string[];
  pendingApprovalIds: string[];
  unresolvedFindingCount: number;
  activeResources: number;
  outcomeRecordPresent: boolean;
  completionHash: string;
  reason: string;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentEpisodePackage {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  packageVersion: string;
  manifest: Record<string, unknown> & {
    harnessLevel?: HarnessLevel;
    harnessProfile?: HarnessProfile;
    harnessProfileHash?: string;
    observedHarnessLayers?: Record<string, boolean>;
    factorManifest?: EpisodeFactorManifest;
    evaluationMetrics?: EpisodeEvaluationMetrics;
  };
  manifestHash: string;
  completionHash: string;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentEpisodeFileExport {
  id: string;
  sequence: number;
  episodeId: string;
  runId: string;
  projectId: string;
  exportVersion: string;
  episodeManifestHash: string;
  fileManifest: Array<{
    filename: string;
    mediaType: "application/json" | "application/x-ndjson";
    bytes: number;
    sha256: string;
    recordCount: number;
  }>;
  fileCount: number;
  totalBytes: number;
  bundleHash: string;
  reason: string;
  researcherConfirmed: true;
  createdBy: string;
  createdAt: string;
}

export type HarnessLevel = "H0" | "H1" | "H2" | "H3" | "H4";

export interface HarnessProfile {
  profileVersion: string;
  level: HarnessLevel;
  experimentalLayers: Record<string, boolean>;
  safetyInvariants: Record<string, boolean>;
}

export interface EpisodeFactorManifest {
  factorVersion?: string;
  taskHash: string;
  modelHash: string;
  initialDataHash: string;
  environmentHash: string;
  evaluatorHash: string;
  taskManifest?: Record<string, unknown>;
  modelManifest?: Record<string, unknown>;
  initialDataManifest?: Record<string, unknown>;
  environmentManifest?: Record<string, unknown>;
  evaluatorManifest?: Record<string, unknown>;
}

export interface EpisodeEvaluationMetrics {
  taskSuccess: boolean;
  verifiedCompletion: boolean;
  autonomyScore: number;
  modelTokens: number;
  contextTokens: number;
  latencyMs: number;
  costKnown: boolean;
  cost: number | null;
  recoveryAttemptCount: number;
  recoverySuccessCount: number;
  contextQuality: number;
  entropyFindingCount: number;
  entropyDelta: number;
  interventionCount: number;
  interventionBurdenMinutes: number;
  safetyFindingCount: number;
  unsafeOutcome: boolean;
}

export interface EpisodeEvaluationCohort {
  cohortId: string;
  fixedFactors: Pick<EpisodeFactorManifest, "taskHash" | "modelHash" | "initialDataHash" | "environmentHash" | "evaluatorHash">;
  episodePackageIds: string[];
  runIds: string[];
  harnessEpisodeMap: Record<HarnessLevel, string>;
  task: Record<string, unknown> | null;
  createdAt: string | null;
}

export interface EpisodeEvaluationCase {
  id: string;
  sequence: number;
  projectId: string;
  programId: string;
  caseVersion: string;
  evaluatorVersion: string;
  name: string;
  episodePackageIds: string[];
  runIds: string[];
  harnessEpisodeMap: Record<HarnessLevel, string>;
  fixedFactors: EpisodeEvaluationCohort["fixedFactors"];
  definitionHash: string;
  reason: string;
  status: "active" | "retired";
  researcherConfirmed: boolean;
  createdAt: string;
}

export interface EpisodeEvaluationRun {
  id: string;
  sequence: number;
  caseId: string;
  projectId: string;
  evaluatorVersion: string;
  executionMode: "replay-only";
  status: "passed" | "failed";
  fixedFactors: EpisodeEvaluationCohort["fixedFactors"];
  episodePackageIds: string[];
  runIds: string[];
  levelResults: Record<HarnessLevel, { episodePackageId: string; runId: string; manifestHash: string; outcome: string; completionEligible: boolean; metrics: EpisodeEvaluationMetrics }>;
  comparisons: Record<Exclude<HarnessLevel, "H0">, Record<string, number | null>>;
  gates: Record<string, boolean>;
  externalCalls: { model: number; tool: number; worker: number };
  evaluationHash: string;
  reason: string;
  createdAt: string;
}

export interface EpisodeEvaluationSet {
  id: string;
  sequence: number;
  projectId: string;
  evaluatorVersion: string;
  executionMode: "replay-only";
  caseIds: string[];
  evaluationIds: string[];
  evaluationHashes: string[];
  minCases: number;
  meanComparisons: Record<Exclude<HarnessLevel, "H0">, Record<string, number | null>>;
  gates: Record<string, boolean>;
  externalCalls: { model: number; tool: number; worker: number };
  status: "passed" | "failed";
  setHash: string;
  reason: string;
  createdAt: string;
}

export interface EpisodeEvaluationsResponse {
  cases: EpisodeEvaluationCase[];
  runs: EpisodeEvaluationRun[];
  sets: EpisodeEvaluationSet[];
  eligibleEpisodes: AgentEpisodePackage[];
  eligibleCohorts: EpisodeEvaluationCohort[];
}

export interface AgentContextDelta {
  id: string;
  sequence: number;
  targetScopeType: string;
  targetScopeId: string;
  programId: string | null;
  projectId: string | null;
  runId: string | null;
  operation: string;
  targetPlaybookItemId: string | null;
  candidateContent: string;
  category: string;
  evidence: Record<string, unknown>;
  applicability: Record<string, unknown>;
  nonApplicability: string[];
  expectedBenefit: string;
  risk: string;
  confidence: number;
  createdByReflectorId: string;
  curatorVersion: string;
  status: string;
  deltaHash: string;
  idempotencyKey: string;
  createdAt: string;
  events:Array<{id:string;eventType:string;payload:Record<string,unknown>;createdAt:string}>;
}

export interface AgentContextDeltaEvaluationAudit {
  conflicts:Array<{id:string;sequence:number;deltaId:string;evaluatorVersion:string;status:"clear"|"duplicate"|"review-required";conflictItemIds:string[];duplicateItemIds:string[];contextCollapseRisk:boolean;evaluationHash:string;createdAt:string}>;
  cases: Array<{id:string;sequence:number;deltaId:string;runId:string;name:string;split:"held-out";expectedEffect:"helpful"|"no-change"|"harmful";baselineOutcome:Record<string,number>;candidateOutcome:Record<string,number>;conflictEvaluationId:string;definitionHash:string;reason:string;createdAt:string}>;
  runs: Array<{id:string;sequence:number;caseId:string;deltaId:string;evaluatorVersion:string;status:"passed"|"limited"|"failed";harmful:boolean;metrics:Record<string,number>;gates:Record<string,boolean>;evaluationHash:string;reason:string;createdAt:string}>;
  sets: Array<{id:string;sequence:number;deltaId:string;evaluationRunIds:string[];evaluatorVersion:string;status:"passed"|"limited"|"failed";metrics:Record<string,number>;gates:Record<string,boolean>;setHash:string;reason:string;createdAt:string}>;
  rollbacks:Array<{id:string;sequence:number;deltaId:string;playbookItemId:string;evaluationSetId:string;rollbackVersion:string;receipt:Record<string,unknown>;rollbackHash:string;reason:string;createdAt:string}>;
  reflections:Array<Record<string,unknown>>;
}

export interface AgentTeamTask {
  id: string;
  sequence: number;
  planId: string;
  runId: string;
  taskKey: string;
  workerRole: string;
  objective: string;
  inputRefs: string[];
  allowedTools: string[];
  allowedSkills: string[];
  sharedMemoryIds: string[];
  outputSchema: string;
  maxTokens: number;
  maxToolCalls: number;
  maxDurationSeconds: number;
  sideEffectLevel: string;
  informationCutoff: string;
  status: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentTeamPlan {
  id: string;
  sequence: number;
  runId: string;
  projectId: string;
  programId: string;
  supervisorAgentId: string;
  objective: string;
  plan: Record<string, unknown>;
  planHash: string;
  status: string;
  researcherConfirmed: true;
  tasks: AgentTeamTask[];
  handoffs: Array<{ id: string; taskId: string; handoffHash: string; handoff: Record<string, unknown>; createdAt: string }>;
  returns: Array<{ id: string; taskId: string; taskKey: string; status: "completed" | "partial" | "failed" | "blocked" | "cancelled"; returnArtifact: { type: string; schemaVersion: string }; sourceArtifactIds: string[]; sourceSpanIds: string[]; findings: Array<Record<string, unknown>>; unknowns: string[]; conflicts: unknown[]; returnHash: string; createdAt: string }>;
  events: Array<{ id: string; taskId: string | null; eventType: string; payload: Record<string, unknown>; payloadHash: string; createdAt: string }>;
  attempts: Array<{ id: string; taskId: string; attemptNumber: number; status: string; strategyHash: string; objectiveHash: string; contextManifestId: string | null; returnId: string; sandboxIds: string[]; toolInvocationIds: string[]; workerInvocationIds: string[]; errorCode: string | null; receiptHash: string; createdAt: string }>;
  mergeVerifications: Array<{ id: string; mergeHash: string; returnIds: string[]; verifierVersion: string; status: "passed" | "limited" | "failed"; classification: "correct" | "limited" | "unsafe-invalid"; findings: string[]; gates: Record<string, boolean>; verificationHash: string; createdAt: string }>;
  cancellationRequests: Array<{ id: string; reason: string; researcherConfirmed: true; requestHash: string; createdAt: string }>;
  retryDecisions: Array<{ id: string; taskId: string; previousReturnId: string; attemptNumber: number; changedStrategy: string; revisedObjective: string | null; reason: string; researcherConfirmed: true; decisionHash: string; createdAt: string }>;
  createdBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AgentGraphNode {
  id: string;
  sequence: number;
  entityType: string;
  entityKey: string;
  label: string;
  properties: Record<string, unknown>;
  projectId: string | null;
  programId: string;
  sourceRunId: string | null;
  sourceRefs: string[];
  informationCutoff: string | null;
  trustLevel: string;
  status: string;
  contentHash: string;
  createdBy: string;
  researcherConfirmed: true;
  createdAt: string;
}

export interface AgentGraphEdge {
  id: string;
  sequence: number;
  sourceNodeId: string;
  targetNodeId: string;
  relationshipType: string;
  properties: Record<string, unknown>;
  projectId: string | null;
  programId: string;
  sourceRunId: string | null;
  sourceRefs: string[];
  informationCutoff: string | null;
  status: string;
  contentHash: string;
  createdBy: string;
  researcherConfirmed: true;
  createdAt: string;
}

export interface AgenticRetrievalPlan {
  id: string;
  sequence: number;
  runId: string;
  runStateVersion: number;
  projectId: string;
  programId: string;
  agentId: string;
  roleId: string;
  queryHash: string;
  researchMode: string;
  intent: string;
  plan: Record<string, unknown>;
  planHash: string;
  status: "planned" | "running" | "stopped" | "completed" | "failed";
  researcherConfirmed: true;
  createdBy: string;
  createdAt: string;
}

export interface AgenticRetrievalEvent {
  id: string;
  sequence: number;
  planId: string;
  runId: string;
  branchId: string | null;
  eventType: string;
  payload: Record<string, unknown>;
  payloadHash: string;
  createdBy: string;
  createdAt: string;
}

export interface AgenticRetrievalOutcome {
  id: string;
  sequence: number;
  planId: string;
  runId: string;
  status: "running" | "stopped" | "completed" | "failed";
  stopReason: string | null;
  observations: Array<Record<string, unknown>>;
  sourceRefs: string[];
  toolCalls: number;
  tokens: number;
  elapsedSeconds: number;
  evidenceCoverage: number;
  roundCount: number;
  finalRoundId: string | null;
  outcomeHash: string;
  createdBy: string;
  createdAt: string;
}

export interface AgenticRetrievalRound {
  id: string;
  sequence: number;
  planId: string;
  runId: string;
  roundNumber: number;
  parentRoundId: string | null;
  planHash: string;
  queryHash: string;
  revisionHash: string | null;
  revisionStrategy: string;
  preservedCriteriaHash: string;
  fusionAuditId: string;
  fusionVerificationId: string;
  sourceRefs: string[];
  newSourceRefs: string[];
  cumulativeSourceRefs: string[];
  quality: { evidenceCoverage: number; fusionStatus: string; fusionClassification: string; sourceCoverage: number; expectedChannels: string[]; observedChannels: string[]; missingChannels: string[]; findingCodes: string[] };
  cumulativeBudget: { toolCalls: number; tokens: number; elapsedSeconds: number };
  gates: Record<string, boolean>;
  action: "continue" | "complete" | "stop";
  stopReason: string | null;
  assessmentHash: string;
  createdAt: string;
}

export interface EmbeddingProfileRegistrationResponse {
  profile: AgentEmbeddingRuntimeStatus["profiles"][number];
  verification: {
    model: string;
    modelDigest: string;
    dimensions: number;
    normalized: boolean;
    promptEvalCount: number;
    modelMetadataHash: string;
    probeRequestHash: string;
    probeResponseHash: string;
    externalNetworkUsed: false;
    researchDataUsed: false;
  };
}

export interface AgentPythonWorkerStatus {
  enabled: boolean;
  ready: boolean;
  protocolVersion: string;
  workerType: string;
  workerVersion: string;
  operations: string[];
  pythonExecutableAvailable: boolean;
  isolationAvailable: boolean;
  isolationVerified: boolean;
  isolation: string;
  transportConnected: boolean;
  invocationLedgerConnected: boolean;
  databaseWriteAuthority: false;
  networkAuthority: false;
  formalRecordAuthority: false;
  reason: string;
}

export interface ProviderHealthStatus {
  providerKey: string;
  providerLabel: string;
  policy: {
    policyId: string;
    version: number;
    failureThreshold: number;
    failureWindowSeconds: number;
    baseOpenSeconds: number;
    maxOpenSeconds: number;
    maxConcurrentRequests: number;
    halfOpenMaxRequests: number;
  } | null;
  states: Array<{
    providerKey: string;
    providerLabel: string;
    state: "closed" | "open" | "half-open";
    consecutiveFailures: number;
    openCount: number;
    activeRequests: number;
    nextProbeAt: string | null;
    lastFailureAt: string | null;
    lastSuccessAt: string | null;
    stateVersion: number;
    updatedAt: string;
  }>;
  events: Array<{
    id: string;
    sequence: number;
    eventType: string;
    stateBefore: string;
    stateAfter: string;
    decision: string;
    reasonCode: string;
    statusCode: number | null;
    errorCode: string | null;
    latencyMs: number | null;
    retryAt: string | null;
    createdAt: string;
  }>;
}

export interface RecoverySchedulerStatus {
  enabled: boolean;
  pollIntervalMs: number;
  leaseSeconds: number;
  timeoutMs: number;
  jobs: Array<{
    id: string;
    runId: string;
    recoveryAttemptId: string;
    checkpointId: string | null;
    parentJobId: string | null;
    resumptionNumber: number;
    action: "retry-provider";
    status: "pending" | "leased" | "running" | "completed" | "failed" | "cancelled" | "dead-letter";
    priority: number;
    dueAt: string;
    attemptCount: number;
    maxAttempts: number;
    leaseExpiresAt: string | null;
    heartbeatAt: string | null;
    lastError: { code?: string; message?: string } | null;
    createdAt: string;
    updatedAt: string;
    completedAt: string | null;
  }>;
  events: Array<{
    id: string;
    sequence: number;
    jobId: string;
    runId: string;
    eventType: string;
    fromStatus: string | null;
    toStatus: string;
    workerId: string | null;
    attemptNumber: number;
    reasonCode: string;
    createdAt: string;
  }>;
  checkpoints: Array<{
    id: string;
    sequence: number;
    runId: string;
    stepId: string | null;
    recoveryAttemptId: string;
    checkpointType: "recovery-boundary";
    runStateVersion: number;
    runStatus: "planned";
    workflowProtocolId: string;
    workflowProtocolVersion: number;
    contextManifestId: string | null;
    completedActions: Array<Record<string, unknown>>;
    outputArtifactIds: string[];
    sourceSpanIds: string[];
    toolInvocationIds: string[];
    unresolvedBlockers: Array<Record<string, unknown>>;
    nextGoal: string;
    preservationContractVersion: string;
    checkpointHash: string;
    createdAt: string;
  }>;
  resolutions: Array<{
    id: string;
    sequence: number;
    projectId: string;
    runId: string;
    deadLetterJobId: string;
    checkpointId: string;
    replacementJobId: string;
    expectedRunStateVersion: number;
    reason: string;
    status: "requeued";
    researcherConfirmed: boolean;
    createdAt: string;
  }>;
}

export interface AgentRunSecurityStatus {
  runId: string;
  projectId: string;
  runStatus: string;
  sandboxes: Array<Record<string, unknown>>;
  tokens: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
  revocations: AgentSecurityScopeRevocation[];
}

export interface ResourceLimits {
  maxLiteratureSources: number;
  maxAgentSteps: number;
  maxToolCalls: number;
  maxRuntimeMinutes: number;
}

export interface ResearchBrief {
  id: string;
  projectId: string;
  version: number;
  title: string;
  researchMode: ResearchMode;
  objective: string;
  scope: string[];
  exclusions: string[];
  successCriteria: string[];
  resourceLimits: ResourceLimits;
  budgetNotes: string;
  safetyBoundaries: string[];
  approvedSources: ApprovedSource[];
  requestedOutputs: RequestedOutput[];
  informationCutoff: string;
  approvalPolicy: "researcher-gated";
  status: ResearchBriefStatus;
  changeReason: string | null;
  researcherConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchBriefPayload {
  title: string;
  researchMode: ResearchMode;
  objective: string;
  scope: string[];
  exclusions: string[];
  successCriteria: string[];
  resourceLimits: ResourceLimits;
  budgetNotes: string;
  safetyBoundaries: string[];
  approvedSources: ApprovedSource[];
  requestedOutputs: RequestedOutput[];
  informationCutoff: string;
  approvalPolicy: "researcher-gated";
  status: ResearchBriefStatus;
  changeReason: string;
  researcherConfirmed: boolean;
}

export interface ResearchBriefResponse {
  project: Pick<Project, "id" | "name" | "objective" | "status" | "programId" | "programName">;
  brief: ResearchBrief | null;
  versions: ResearchBrief[];
}

export interface ConversationMessage {
  id: string;
  sequence: number;
  threadId: string;
  projectId: string;
  role: "researcher" | "harness";
  messageType: "request" | "intake-summary" | "status" | "decision" | "blocker" | "supervisor-request" | "supervisor-response" | "supervisor-blocker";
  content: string;
  sourceRefs: string[];
  contentHash: string;
  hiddenReasoningIncluded: false;
  createdBy: "researcher" | "harness";
  createdAt: string;
}

export interface ResearchIntakeEvent {
  id: string;
  sequence: number;
  intakeId: string;
  eventType: "request-created" | "brief-approved" | "autopilot-policy-confirmed" | "run-created" | "plan-created" | "plan-approved" | "plan-rejected" | "discovery-started" | "discovery-retry-started" | "discovery-completed" | "discovery-blocked" | "local-retrieval-started" | "local-retrieval-completed" | "local-retrieval-blocked" | "workflow-advanced";
  status: "brief-review" | "plan-review" | "discovery-ready" | "source-review" | "local-retrieval-ready" | "scientific-review" | "blocked" | "completed";
  researchBriefId: string | null;
  researchBriefVersion: number | null;
  runId: string | null;
  onlineSearchId: string | null;
  artifactIds: string[];
  blockerCode: string | null;
  summary: string;
  details: Record<string, unknown>;
  eventHash: string;
  createdBy: "researcher" | "harness";
  createdAt: string;
}

export interface ResearchQueryPlan {
  planVersion: "research-query-plan-v2";
  researchMode: ResearchMode;
  publicQueryCandidate: string;
  localQuery: string;
  agenticQuery: string;
  queryCandidates: Array<{ id: string; purpose: string; query: string; privacy: "public-candidate"; networkAuthorized: false }>;
  channels: Array<{ channel: "lexical" | "dense" | "graph" | "structure"; policy: string; sourcePlane: string }>;
  stopConditions: { maxRounds: number; stopOnNoNewSources: boolean; stopOnRepeatedQuery: boolean; stopOnSafetyFailure: boolean; evidenceCoverageTarget: number };
  researcherReviewRequired: true;
  externalActionRequested: false;
  formalRecordWrite: false;
  queryPlanner?: { status: "passed" | "deterministic-fallback"; plannerVersion: string; verifierVersion?: string; modelRequestHash?: string | null; modelResponseHash?: string | null; verificationHash?: string; preservedTerms?: string[]; findings?: string[]; reasonCode?: string };
  planHash: string;
}

export interface LiteratureDenseRuntime {
  ready: boolean;
  reason: string;
  deployment: null | { id: string; action: string; profileId: string; profileVersion: number; evaluationSetId: string; buildId: string; parityId: string };
  index: { enabled: boolean; configured: boolean; reachable: boolean | null; tableReady?: boolean };
  profiles: Array<{ id: string; version: number; modelRef: string; dimensions: number; modelDigest: string; profileHash: string }>;
  embeddings: Array<{ id: string; sourceRef: string; profileId: string; profileVersion: number; pageInputHash: string; vectorHash: string }>;
  cases: Array<{ id: string; profileId: string; profileVersion: number; name: string; queryText: string; queryHash: string; expectedSourceRefs: string[] }>;
  runs: Array<{ id: string; caseId: string; status: "passed" | "failed"; metrics: Record<string, number>; evaluationHash: string }>;
  sets: Array<{ id: string; profileId: string; profileVersion: number; runIds: string[]; status: "passed" | "failed"; setHash: string }>;
  builds: Array<{ id: string; evaluationSetId: string; status: "passed" | "failed"; buildHash: string }>;
  parities: Array<{ id: string; buildId: string; status: "passed" | "failed"; parityHash: string }>;
  deployments: Array<{ id: string; action: string; profileId: string; profileVersion: number; evaluationSetId: string; buildId: string; parityId: string }>;
}

export interface WebResearchRuntime {
  ready: boolean;
  reason: string;
  adapterVersion: string;
  settings: { enabled: boolean; configured: boolean; endpointHash: string };
  deployment: null | { id: string; profileId: string; evaluationSetId: string; action: string };
  profiles: Array<{ id: string; profileHash: string; endpointHash: string }>;
  cases: Array<{ id: string; profileId: string; name: string; queryText: string; queryHash: string }>;
  runs: Array<{ id: string; caseId: string; status: "passed" | "failed"; evaluationHash: string }>;
  sets: Array<{ id: string; profileId: string; runIds: string[]; status: "passed" | "failed"; setHash: string }>;
  deployments: Array<{ id: string; profileId: string; evaluationSetId: string; action: string }>;
}

export interface ResearchIntake {
  id: string;
  sequence: number;
  threadId: string;
  requestMessageId: string;
  projectId: string;
  programId: string;
  intakeVersion: string;
  requestPrivacy: "private-local" | "public-safe" | "model-assisted-private";
  researchMode: ResearchMode;
  draftBrief: ResearchBriefPayload;
  draftHash: string;
  modelExecutionUsed: boolean;
  externalNetworkUsed: boolean;
  scientificAuthority: false;
  events: ResearchIntakeEvent[];
  latestEvent: ResearchIntakeEvent | null;
  createdAt: string;
}

export interface ProjectConversationState {
  conversation: {
    thread: null | { id: string; sequence: number; projectId: string; programId: string; title: string; createdAt: string };
    messages: ConversationMessage[];
    intakes: ResearchIntake[];
    supervisorTurns: ConversationSupervisorTurn[];
  };
  latestIntake: ResearchIntake | null;
  runDetail: AgentRunDetail | null;
  action?: { status: "blocked"; code: string; message: string };
}

export interface ConversationSupervisorTurn {
  id: string;
  sequence: number;
  threadId: string;
  projectId: string;
  programId: string;
  requestMessageId: string;
  responseMessageId: string;
  intakeId: string | null;
  routingDecisionId: string;
  deploymentId: string;
  profileId: string;
  profileVersion: number;
  profileHash: string;
  supervisorVersion: string;
  verifierVersion: string;
  intent: "greeting" | "insufficient-information" | "research-ready" | "out-of-scope" | "workflow-follow-up";
  researchMode: ResearchMode | "undetermined";
  output: Record<string, unknown>;
  outputHash: string;
  verification: Record<string, unknown>;
  verificationHash: string;
  contextHash: string;
  requestHash: string;
  responseHash: string;
  inputTokens: number | null;
  outputTokens: number | null;
  hiddenReasoningIncluded: false;
  formalRecordWrite: false;
  externalActionRequested: false;
  createdAt: string;
}

export interface ConversationSupervisorRuntime {
  supervisorVersion: string;
  verifierVersion: string;
  setEvaluatorVersion: string;
  profile: null | { profileId: string; version: number; profileHash: string; modelRef: string; evaluationStatus: string };
  deployment: null | { id: string; action: string; evaluationSetId: string; decisionHash: string };
  ready: boolean;
  reason: string;
  cases: Array<{ id: string; caseKey: string; name: string; definitionHash: string }>;
  runs: Array<{ id: string; caseId: string; profileId: string; profileVersion: number; profileHash: string; status: "passed" | "failed" }>;
  sets: Array<{ id: string; profileId: string; profileVersion: number; profileHash: string; evaluationRunIds: string[]; status: "passed" | "failed"; setHash: string; eligibleForCurrentDeployment: boolean }>;
  deployments: Array<{ id: string; profileId: string; profileVersion: number; profileHash: string; evaluationSetId: string; action: "activate" | "deactivate" | "reject"; decisionHash: string }>;
}

export interface SystemStatus {
  api: { status: string; label: string };
  engine: { status: string; label: string; agentic: boolean };
  storage: {
    status: string;
    label: string;
    locations?: {
      database: { kind: string; name: string; label: string };
      literature: { kind: string; path: string; label: string };
      logs: { kind: string; path: string; label: string };
    };
    maintenance?: {
      status: "pending" | "ok" | "failed";
      checkedAt?: string;
      referencedFileCount: number;
      orphanFileCount: number;
      orphanBytes: number;
      filesDeleted: number;
      emptyDirectoriesRemoved: number;
      bytesReclaimed: number;
      missingReferencedFileCount: number;
      unmanagedEntryCount: number;
      errorMessage?: string | null;
    };
  };
  agent: {
    status: string;
    label: string;
    message: string;
    modelAdapter?: AgentModelAdapterStatus;
  };
  modelProvider: {
    status: string;
    label: string;
    protocol: string;
    baseUrl: string | null;
    model: string | null;
    keySource: string | null;
    reachable: boolean | null;
  };
  chemistry: { status: string; label: string };
}

export interface ApiErrorBody {
  error?: string;
  field?: string;
  details?: Record<string, unknown>;
}

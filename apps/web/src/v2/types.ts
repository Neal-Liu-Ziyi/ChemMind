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

export interface Project {
  id: string;
  programId: string;
  programName: string;
  name: string;
  objective: string;
  status: "active" | "archived";
  privacy: string;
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

export interface SystemStatus {
  api: { status: string; label: string };
  engine: { status: string; label: string; agentic: boolean };
  storage: { status: string; label: string };
  agent: { status: string; label: string; message: string };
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
}

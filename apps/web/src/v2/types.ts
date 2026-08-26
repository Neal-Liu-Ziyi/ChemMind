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

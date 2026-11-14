export interface ChatFile {
  id: string;
  projectId: string;
  filename: string;
  mediaType: string;
  bytes: number;
  kind: "literature" | "image" | "data";
  status: string;
  archived: boolean;
  documentId: string | null;
  url: string;
  previewUrl: string;
  createdAt: string;
}
export interface ChatCitation {
  id: string;
  title: string;
  kind: string;
  url: string;
  pageNumber?: number;
  text?: string;
  doi?: string;
  documentId?:string;
  resultId?:string;
  resultVersion?:number;
  score?:number;matchType?:string;exactCanonicalMatch?:boolean;
  structureOrigin?:string;
}
export interface CitationGroup {id:string;title:string;documentId:string|null;doi:string|null;pages:number[];citations:ChatCitation[]}
export interface AcquisitionRecord {title:string;doi:string|null;url:string|null;fullTextUrl?:string|null;fullTextVersion?:string|null;screeningReason?:string;relevance?:string;documentId:string|null;status:string;reasonCode:string;events:Array<{round:number;status:string;reasonCode:string}>}
export interface ProjectResearchSummary {scope:string;mode:string;newCandidates:number;knownCandidates:number;screenedNew:number;screenedReused:number;coverage:Array<{dimension:string;status:string;note:string}>;lastReview:string|null}
export interface ResearchActivity {
  timingScope?:'all-attempts';lastExecutionMs?:number;
  id:string;sequence:number;projectId:string;sessionId:string;message:string;state:ChatJob['state'];phase:string;purpose:string;kind:string;partial:boolean;cancelRequested:boolean;
  createdAt:string;startedAt:string|null;endedAt:string|null;elapsedMs:number;timingEstimated:boolean;attempt:number;modelCallCount:number;
  statistics:{mode?:string;candidates:number|null;acquired:number|null;pages:number|null;queries:number|null};stopReason:string|null;error:string|null;
}
export interface ActivityList {activities:ResearchActivity[];counts:Record<string,number>;legacyRunCount:number;nextCursor:string|null}
export interface ActivityDetail {
  activity:ResearchActivity;historyAvailable:boolean;modelHistoryComplete:boolean;warnings:string[];
  events:Array<{sequence:number;attempt:number;type:string;phase:string|null;createdAt:string;details:{callId?:string;round?:number;candidates?:number;acquired?:number;pages?:number;queries?:string[]|number;queryCount?:number;model?:string;schema?:string;inputTokens?:number;outputTokens?:number;durationMs?:number;reasonCode?:string}}>;
  modelCalls:Array<{callId:string;attempt?:number;model:string|null;schema:string|null;status:string;startedAt:string|null;endedAt:string|null;durationMs:number|null;inputTokens:number|null;cachedTokens?:number|null;outputTokens:number|null;reasonCode?:string|null}>;
  citationGroups:CitationGroup[];citationSummary:{papers:number;pageReferences:number;otherReferences:number;resultReferences?:number;structureReferences?:number};
}
export interface LiteratureReport {
  job:null|{id:string;sessionId:string;message:string;state:string;statistics:{candidates?:number;acquired?:number;pages?:number}};
  jobs:Array<{id:string;message:string;state:string;createdAt:string}>;
  documents:Array<{documentId:string;cited:boolean;pages:number[];acquiredForAnswer:boolean;status:string;acquisitionStatus:string|null;reasonCode:string|null}>;
  acquisition:AcquisitionRecord[];historyAvailable:boolean;
  citationGroups?:CitationGroup[];citationSummary?:{papers:number;pageReferences:number;otherReferences:number;resultReferences?:number;structureReferences?:number};
}
export interface SearchExecution {
  status:'not-requested'|'disabled'|'unavailable'|'failed'|'running'|'completed';
  onlineAttempts:number;onlineCompleted:number;localAttempts:number;localCompleted:number;pagesRead:number;
  queries:string[];providers:string[];
}
export interface ChatJob {
  cycleId?:string|null;
  id: string;
  sequence: number;
  projectId: string;
  sessionId: string;
  purpose?: 'auto'|'question'|'intake'|'research';
  message: string;
  attachmentIds: string[];
  selectedSubstrateId?:string|null;
  language: string;
  onlineAllowed: boolean;
  sourceMode?:'imported'|null;
  state: "queued" | "running" | "completed" | "failed" | "cancelled" | "awaiting-budget";
  budget?:{perCallTokens:number;totalTokens:number;modelCalls:number;accounting?:string;continueAutomatically?:boolean};
  budgetRequest?:{id:string;reason:string;kind?:'context'|'usage'|'calls';rawTokens?:number;uncertainTokens?:number;cachedTokens?:number|null;nextAction?:string|null;limits:{perCallTokens:number;totalTokens:number;modelCalls:number;accounting?:string};usedTokens:number|null;usedCalls:number|null;requiredCallTokens:number;suggested:{perCallTokens:number;totalTokens:number;modelCalls:number;accounting?:string};canIncrease:boolean;canContinue?:boolean;resumeAvailable:boolean;canOptimize?:boolean}|null;
  phase: string;
  cancelRequested: boolean;
  progress: {
    activeBatches?:number;batchConcurrency?:number;completedBatches?:number;totalBatches?:number;
    finishRequested?:boolean;
    researchSummary?:ProjectResearchSummary;
    round?: number;
    candidates?: number;
    pages?: number;
    acquired?: number;
    queries?: string[];
    literatureAcquisition?:AcquisitionRecord[];
  };
  result?: {
    substrateExplorationId?:string;
    researchSchemeId?:string;
    mcpTaskId?:string;
    schemeFeedbackDraft?:import('./SchemeFeedbackPanel').FeedbackDraft|null;
    paperScope?:{mode:string;documentIds:string[];excludeDocumentIds:string[];scopeQuote:string;documents:Array<{id:string;title:string}>}|null;
    researchSummary?:ProjectResearchSummary;
    budgetUsage?:{tokens:number;chargedTokens?:number;usageKnown?:boolean;cachedTokens?:number|null;uncertainTokens?:number;mode?:string;limits:{totalTokens:number};exceeded:boolean};
    contextManagement?:{version:string;historyTokens:number;selectedTokens:number;olderEntries:number;recentMessages:number;protectedStatements:number;summaryEntries:number;pendingRequests?:number;omittedPendingRequests?:number};
    partial?: boolean;
    stopReason?:string;
    closingMode?:string;
    answer: string;
    researchNotes: string;
    kind: string;
    citations: ChatCitation[];
    reactionCandidates?:import('./ReactionCandidateCards').ReactionCandidate[];
    candidateCollection?:{anchorId:string;total:number;occurrenceCount:number;scope?:'project'|'conversation';purpose?:'scheme-selection';requestMessage?:string};
    researchProposal?:import('./ResearchProposalCard').ResearchProposal;
    researchDecision?:import('./ResearchDecisionCard').ResearchDecision;
    projectResultCoverage?:import('./ProjectResultCoverage').ResultCoverage;
    structureSearch?:import('./StructureSearchSummary').StructureSearchTrace|null;
    structureMatches?:ChatCitation[];
    imageStructureLeads?:import('./ImageStructureLeads').ImageStructureLead[];
    projectRecordGraph?:{used:boolean;nodes:number;edges:number;selectedResultIds:string[];snapshotId?:string;graphHash?:string;version?:string}|null;
    citationGroups?:CitationGroup[];
    citationSummary?:{papers:number;pageReferences:number;otherReferences:number;resultReferences?:number;structureReferences?:number};
    literatureAcquisition?:AcquisitionRecord[];
    warnings: string[];
    memoryContext?: {items:number;history:number;programExperiences:number;rejectedUpdates:number};
    memoryWrite?: {written:number;conflicts:number};
    intakeWrite?: {updated:boolean;conflict?:boolean;syncNotice?:string;changedFields?:string[];nextStage?:string};
    statistics?: { candidates: number; pages: number;acquired?:number;queries?:number };
    searchExecution?: SearchExecution;
    chunkRetrieval?:Array<{agentic?:import('./AgenticRetrievalTrace').AgenticTrace;used:boolean;partial?:boolean;fallbackReason?:string;model?:string;indexed?:number;eligible?:number;embeddingTokens?:number;reranker?:{status:string;applied:boolean;model?:string;candidates?:number;durationMs?:number;mode?:string;reason?:string};fusion?:{method:string;channels:Record<string,{status:string;returned:number;filtered:number;duplicates:number;reason?:string;durationMs:number}>}}>;
  };
  error?: string;
  createdAt: string;
  updatedAt: string;
}
export interface ChatState {
  intake: ProjectIntake;
  sessionId: string | null;
  sessions: ChatSession[];
  jobs: ChatJob[];
  files: ChatFile[];
  researchNotes: string;
  documents: Array<{
    id: string;
    title: string;
    filename: string;
    status: string;
    pageCount: number;
    ocrSearchable?:boolean;
    doi: string;
    url: string;
  }>;
  legacyMessages: Array<{ id: string; role: string; content: string }>;
}
export interface BriefField {
  value:string; basis:'user-stated'|'source-backed'|'suggested'|'unknown';
  sourceRefs:Array<{kind:string;id:string;quote:string;url?:string}>;
}
export interface ProjectIntake {
  projectId:string;version:number;mode:'offered'|'guided'|'paused'|'started';
  fields:Record<string,BriefField>;questions:string[];briefVersion:number|null;syncNotice:string|null;canStart:boolean;
  guidance?:{stageId:string;step:number;title:[string,string];stages:Array<{id:string;title:[string,string];complete:boolean;hasUnknown:boolean;missingFields:string[]}>;missingFields:string[];questions:Array<[string,string]>;ready:boolean;addressedFields:string[]};
}
export interface ChatSession {
  id: string;
  projectId: string;
  title: string;
  includesLegacy: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface ProjectMemoryItem {
  id: string; memoryId: string; projectId: string; version: number;
  category: string; evidenceType: string; status: string; content: string;
  sourceRefs: Array<{kind:string;id:string;quote:string;url?:string;title?:string;pageNumber?:number}>;
  reuse?: {summary:string;applicability:string[];nonApplicability:string[];counterexamples:string[]} | null;
  createdBy: string; reason: string; createdAt: string;
}
export interface ProjectMemoryState {
  items: ProjectMemoryItem[];
  experiences: Array<{id:string;summary:string;applicability:string[];nonApplicability:string[];counterexamples:string[];evidenceType:string;available?:boolean;sourceStatus?:{available:boolean;reasons:string[];authority:string}}>;
}
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body = await response.json();
  if (!response.ok)
    throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}
const base = (id: string) => `/api/projects/${encodeURIComponent(id)}/chat`;
export const researchChatApi = {
  finish:(id:string,jobId:string,requestId?:string)=>request<ChatJob>(`${base(id)}/jobs/${encodeURIComponent(jobId)}/finish`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId})}),
  activities:(id:string,before?:string)=>request<ActivityList>(`/api/projects/${encodeURIComponent(id)}/activities${before?`?before=${encodeURIComponent(before)}`:''}`),
  activity:(id:string,jobId:string)=>request<ActivityDetail>(`/api/projects/${encodeURIComponent(id)}/activities/${encodeURIComponent(jobId)}`),
  literatureReport:(id:string,jobId?:string)=>request<LiteratureReport>(`${base(id)}/literature-report${jobId?`?jobId=${encodeURIComponent(jobId)}`:''}`),
  brief: (id:string)=>request<ProjectIntake>(`${base(id)}/brief`),
  briefHistory: (id:string)=>request<{versions:Array<{version:number;fields:Record<string,BriefField>;reason:string;created_at:string}>}>(`${base(id)}/brief/history`),
  changeBrief: (id:string,payload:Record<string,unknown>)=>request<ProjectIntake>(`${base(id)}/brief`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),
  memory: (id:string)=>request<ProjectMemoryState>(`${base(id)}/memory`),
  memoryHistory: (id:string,memoryId:string)=>request<{versions:ProjectMemoryItem[]}>(`${base(id)}/memory/${encodeURIComponent(memoryId)}`),
  reviseMemory: (id:string,memoryId:string,payload:Record<string,unknown>)=>request<ProjectMemoryItem>(`${base(id)}/memory/${encodeURIComponent(memoryId)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),
  state: (id: string, sessionId?: string, jobId?:string) =>
    request<ChatState>(
      `${base(id)}?${new URLSearchParams({...(sessionId?{sessionId}:{}),...(jobId?{jobId}:{})})}`,
    ),
  sessions: (id: string) =>
    request<{ sessions: ChatSession[] }>(`${base(id)}/sessions`),
  createSession: (id: string) =>
    request<{ id: string; projectId: string }>(`${base(id)}/sessions`, {
      method: "POST",
    }),
  send: (
    id: string,
    payload: {
      message: string;
      attachmentIds: string[];
      selectedSubstrateId?:string;
      language: string;
      onlineAllowed: boolean;
      sourceMode?:'imported';
      requestKey: string;
      sessionId?: string | null;
      purpose?: 'auto'|'question'|'intake'|'research';
    },
  ) =>
    request<ChatJob>(base(id), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  control: (id: string, jobId: string, action: "cancel" | "retry") =>
    request<ChatJob>(
      `${base(id)}/jobs/${encodeURIComponent(jobId)}/${action}`,
      { method: "POST" },
    ),
  increaseBudget:(id:string,jobId:string,payload:{requestId:string;budget:NonNullable<ChatJob['budget']>})=>request<ChatJob>(`${base(id)}/jobs/${encodeURIComponent(jobId)}/budget`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),
  continueAutomatically:(id:string,jobId:string,requestId:string)=>request<ChatJob>(`${base(id)}/jobs/${encodeURIComponent(jobId)}/budget`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId,continueAutomatically:true})}),
  resumeOptimized:(id:string,jobId:string,requestId:string)=>request<ChatJob>(`${base(id)}/jobs/${encodeURIComponent(jobId)}/budget`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId,optimize:true})}),
  upload: (id: string, file: File) =>
    request<ChatFile>(
      `${base(id)}/files?${new URLSearchParams({ filename: file.name })}`,
      {
        method: "POST",
        headers: {
          "Content-Type":
            file.type ||
            {
              ".md": "text/plain",
              ".csv": "text/csv",
              ".tsv": "text/plain",
              ".txt": "text/plain",
            }[file.name.slice(file.name.lastIndexOf(".")).toLowerCase()] ||
            "application/octet-stream",
        },
        body: file,
      },
    ),
  archive: (id: string, fileId: string) =>
    request<{ archived: boolean }>(
      `${base(id)}/files/${encodeURIComponent(fileId)}/archive`,
      { method: "POST" },
    ),
};

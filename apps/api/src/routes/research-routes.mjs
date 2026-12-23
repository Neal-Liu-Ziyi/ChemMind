import {handleResearchAutomationRoutes} from './research-automation-routes.mjs';
import {handleRecommendationRoutes} from './recommendation-routes.mjs';
import {
  addProjectEvidence,
  addResearchProjectRelation,
  addProjectReaction,
  addResearchLandscapeClaim,
  addResearchOpportunity,
  addHypothesisEvidenceLink,
  addProjectBaselineModelRun,
  addProjectHypothesis,
  archiveResearchProject,
  archiveResearchProgram,
  approveExperimentCandidate,
  checkLiteratureStorage,
  createResearchProgram,
  createResearchProject,
  deferExperimentCandidate,
  endResearchProjectRelation,
  encodeExistingProjectReactions,
  exportProjectModelingDataset,
  exportProjectReactions,
  generateExperimentCandidates,
  getProjectAuditEvents,
  getProjectHypothesisHistory,
  getProjectBaselineModelReadiness,
  getProjectBaselineModelRun,
  getProjectBaselineModelRuns,
  getProjectModelingDatasetSnapshot,
  getProjectModelingDatasetSnapshots,
  getResearchPrograms,
  getResearchProgramLandscape,
  getResearchProjectConnections,
  getResearchProjects,
  getResearchState,
  getSystemStatus,
  getProjectResearchBrief,
  openLocalStorageFolder,
  permanentlyDeleteProjectEvidence,
  permanentlyDeleteResearchLandscapeClaim,
  permanentlyDeleteResearchOpportunity,
  permanentlyDeleteResearchProject,
  permanentlyDeleteResearchProgram,
  previewProjectModelingDataset,
  promoteOpportunityToProject,
  resetResearchState,
  retireResearchLandscapeClaim,
  returnProjectKnowledgeToProgram,
  restoreResearchProject,
  restoreResearchProgram,
  addProjectModelingDatasetSnapshot,
  reviseProjectReaction,
  reviseProjectHypothesis,
  saveProjectResearchBrief,
  updateResearchLandscapeClaim,
  updateResearchOpportunity,
  updateResearchOpportunityStatus
} from "../services/research-service.mjs";
import { getChatState, submitChatMessage } from '../services/research-chat-service.mjs';
import { getProjectMemory, getMemoryHistory, reviseProjectMemory } from '../repositories/research-project-memory-repository.mjs';
import { getProjectIntake,getProjectIntakeHistory,changeProjectIntake } from '../repositories/project-intake-repository.mjs';
import { listRecycleBin,moveToRecycleBin,restoreFromRecycleBin } from '../repositories/recycle-bin-repository.mjs';
import {getChatLiteratureReport} from '../services/chat-literature-report.mjs';
import {listDocumentStructures,queueDocumentStructure,queueDocumentStructures,getDocumentStructure,cancelDocumentStructures} from '../repositories/literature-structure-repository.mjs';
import {documentParserSettings,readStructureAsset,abortDocumentParsers} from '../services/literature-structure-service.mjs';
import {prepareLiteratureChunks,getLiteratureChunks,getChunkSource} from '../repositories/literature-chunk-repository.mjs';
import {listLiteratureAcquisitions,recoverLiteratureAcquisitions,controlLiteratureAcquisition,importLiteratureAcquisition,exportLiteratureAcquisitions,importDownloadedLiterature} from '../services/literature-acquisition-service.mjs';
import {researchActivityList,researchActivityDetail} from '../services/research-activity-service.mjs';
import { archiveChatFile, controlChatJob, createChatSession, listChatSessions, increaseChatBudget,requestChatResearchFinish } from '../repositories/research-chat-repository.mjs';
import {requestDirectionReview,directionStatus,decideDirection} from '../repositories/research-direction-repository.mjs';
import {getChatCitationEvidence} from '../services/chat-citation-service.mjs';
import { CHAT_FILE_MAX_BYTES, readChatFile, uploadChatFile } from '../services/research-chat-files-service.mjs';
import { ContractValidationError } from "../../../../packages/contracts/src/research-contracts.mjs";
import { AgentContractValidationError } from "@auto-r/contracts/agent";
import { WorkerContractValidationError } from "@auto-r/contracts/worker";
import {
  acceptAgentRunRecovery,
  auditAgentRunReactionComponents,
  cancelProjectAgentRun,
  createProjectAgentRun,
  createAgentEvidenceDraft,
  createAgentResearchDrafts,
  confirmAgentResearcherReactionStructure,
  decideAgentApproval,
  decideAgentRunRequirement,
  executeAgentRun,
  getAgentRunDetail,
  getAgentRunMemory,
  getAgentEmbeddingRuntime,
  decideAgentEmbeddingProfile,
  registerAgentEmbeddingProfile,
  executeAgentEmbeddingEvaluation,
  createAgentEmbeddingEvaluationCase,
  executeAgentEmbeddingEvaluationCase,
  executeAgentEmbeddingEvaluationSet,
  createAgentGraphNode,
  createAgentGraphEdge,
  queryAgentGraph,
  projectAgentGraph,
  createAgentGraphEvaluationCase,
  executeAgentGraphEvaluationCase,
  planAgenticRetrieval,
  executeAgenticRetrieval,
  evaluateAgentPrompt,
  decideAgentPromptDeployment,
  getAgentPromptGovernance,
  getAgentRuntimeRegistry,
  getProjectAgentRuns,
  createAgentRunMemoryCandidate,
  createAgentRunMemoryManifest,
  createAgentRunMemoryRelation,
  forgetUserPreferenceMemory,
  getUserPreferenceMemory,
  decideAgentRunMemoryManifest,
  grantAgentRunMemoryAccess,
  planProjectAgentRun,
  promoteAgentResearchDrafts,
  promoteAgentMemory,
  rememberUserPreferenceMemory,
  reviseUserPreferenceMemory,
  transitionAgentMemory,
  verifyAgentMemory,
  retrieveAgentRunLiterature
} from "../services/agent-runtime-service.mjs";
import {
  activateAgentRunKillSwitch,
  activateSecurityScopeRevocation,
  getAgentRunSecurityBoundary,
  getAgentSecurityBoundary
} from "../services/agent-security-service.mjs";
import {
  evaluateModelProviderAdapter,
  getAgentModelAdapterStatus,
  getAgentProviderHealthStatus,
  getModelProviderAdapterEvaluationAudit
} from "../services/model-adapter-service.mjs";
import { getModelProviderRegistryStatus } from "../services/model-provider-registry-service.mjs";
import { aggregateExperimentDesignEvaluationSet, decideExperimentDesignDeployment, executeExperimentDesignEvaluationCase, getExperimentDesignRuntime, registerCanonicalExperimentDesignEvaluationCases, registerExperimentDesignEvaluationCase } from "../services/experiment-design-evaluation-service.mjs";
import {
  createCapabilityEvaluationCase,
  createCapabilityEvaluationSet,
  decideCapabilityDeployment,
  decideCapabilityFallback,
  evaluateAndActivateEnhancedScholarlySearch,
  executeCapabilityEvaluationCase,
  getCapabilityEvaluationStatus
} from "../services/capability-evaluation-service.mjs";
import {
  acquireOnlineLiteratureCandidate,
  decideOnlineLiteratureSearchCandidate,
  executeOnlineLiteratureSearch,
  getOnlineLiteratureSearchDetail,
  getOnlineLiteratureStatus
} from "../services/online-literature-service.mjs";
import {
  approveConversationBrief,
  advanceConversationWorkflow,
  continueConversationLocalRetrieval,
  decideConversationPlanAndDiscovery,
  getProjectConversationState,
  resumeConversationAutopilot,
  submitProjectConversationRequest
} from "../services/conversation-orchestration-service.mjs";
import {
  aggregateConversationSupervisorSet,
  decideConversationSupervisorDeployment,
  executeConversationSupervisorCase,
  getConversationSupervisorRuntime,
  registerCanonicalConversationSupervisorCases,
  submitConversationSupervisorMessage
} from "../services/conversation-supervisor-service.mjs";
import { getPythonWorkerStatus } from "../services/python-worker-service.mjs";
import { buildLiteratureDenseIndex, buildProjectLiteratureEmbeddings, createProjectLiteratureDenseCase, createProjectLiteratureDenseSet, decideLiteratureDenseDeployment, evaluateLiteratureDenseIndexParity, getLiteratureDenseRuntime, registerConfiguredLiteratureEmbeddingProfile, runLiteratureDenseCase } from "../services/literature-dense-service.mjs";
import { createWebResearchEvaluationCase, createWebResearchEvaluationSet, decideWebResearchDeployment, getWebResearchRuntime, registerWebResearchProfile, runWebResearchEvaluationCase } from "../services/web-research-service.mjs";
import { createPaddleOcrEvaluationCase, createPaddleOcrEvaluationSet, decidePaddleOcrDeployment, decidePaddleOcrSource, executePaddleOcr, executePaddleOcrEvaluationCase, getPaddleOcrRuntime } from "../services/paddle-ocr-service.mjs";
import { getAgentRunEnvironmentObservations, observeAgentRunEnvironment } from "../services/environment-adapter-service.mjs";
import { buildAgentVectorIndex, decideAgentVectorIndexProfile, evaluateAgentVectorIndexBuildParity, getAgentVectorIndexRuntime, prepareAgentVectorIndexProfile } from "../services/vector-index-service.mjs";
import { createProgramGraphLandscape, decideProgramGraphLandscape, getProgramGraphLandscape } from "../services/program-graph-landscape-service.mjs";
import { getAgentContextContractRuntime } from "../services/context-contract-service.mjs";
import { auditProgramExperiencePrivacy,createProgramExperienceEvaluationCase,createProgramExperienceEvaluationSet,rollbackProgramExperience,runProgramExperienceCase } from "../services/program-experience-evaluation-service.mjs";
import {
  createProjectRetrievalEvaluation,
  getProjectRetrievalEvaluations,
  rerunRetrievalEvaluation
} from "../services/retrieval-evaluation-service.mjs";
import {
  cancelRecoverySchedulerJob,
  getRecoverySchedulerStatus,
  requeueRecoverySchedulerJob
} from "../services/recovery-scheduler-service.mjs";
import {
  activateProgramExperience,
  createPlaybookCandidate,
  createProgramExperienceCandidate,
  listProgramExperience,
  recordPlaybookFeedback
} from "../services/playbook-service.mjs";
import {
  closeRunCandidateFinding,
  createRunCandidate,
  decideRunCandidateReplanAction,
  executeRunCandidateRegenerationAction,
  executeRunCandidateCriticalGeneration,
  executeRunCandidateReplanAction,
  executeRunCandidateReplanGeneration,
  getCandidateGeneratorStatus,
  executeRunCandidateRetrievalAction,
  executeRunCandidateRevisionAction,
  listRunCandidates,
  reviseRunCandidate,
  verifyRunCandidate
} from "../services/candidate-service.mjs";
import {
  cleanupRunEntropy,
  recordRunEntropyAudit,
  recordRunHumanIntervention,
  runAutomaticEntropyAudit
} from "../services/operations-audit-service.mjs";
import { recordRunCompletion } from "../services/completion-service.mjs";
import { applyContextDelta, getContextDeltaList, proposeContextDelta } from "../services/context-delta-service.mjs";
import { createDeltaEvaluationCase,createDeltaEvaluationSet,evaluateContextDeltaConflict,getRunContextDeltaEvaluationAudit,rollbackDelta,runDeltaEvaluationCase,triggerRunContextReflection } from "../services/context-delta-evaluation-service.mjs";
import { createRunTeamPlan, createTeamHandoff, createTeamReturn } from "../services/agent-team-service.mjs";
import { createNextRunFromAnalysis, createRunExperimentProposal, createRunResultAnalysis, decideRunScientificCandidateApproval, getRunScientificLoopInputs, submitExperimentResultWithAgentBridge, submitRunProposalExperimentResult } from "../services/scientific-loop-service.mjs";
import { generateRunExperimentDesign } from "../services/experiment-design-service.mjs";
import { cancelAgentTeamPlan, executeAgentTeamPlan, retryAgentTeamTask } from "../services/agent-team-execution-service.mjs";
import { createRunContextBranch, foldRunContextBranch, returnRunContextBranch } from "../services/context-branch-service.mjs";
import { createRunContextCheckpoint, resumeRunContextCheckpoint } from "../services/context-checkpoint-service.mjs";
import { createRunContextProcessEvaluationCase, executeRunContextProcessEvaluationCase } from "../services/context-process-evaluation-service.mjs";
import { getContextCompressionRuntimeStatus, recordRunContextCompression, registerContextCompressionProfile } from "../services/context-compression-service.mjs";
import { createRunCompressionEvaluationCase, decideCompressionProfile, executeCompressionEvaluationSet, executeRunCompressionEvaluationCase } from "../services/compression-profile-evaluation-service.mjs";
import { createCompressionDivergence, decideCompressionGuidelineCandidate } from "../services/compression-guideline-service.mjs";
import { executeCompressionProfileDrift, rollbackCompressionProfile } from "../services/compression-profile-drift-service.mjs";
import { createRunConversationCompactionReceipt, createRunResearchStateSnapshot } from "../services/research-state-snapshot-service.mjs";
import { recordObservedRunFailure } from "../services/observed-failure-service.mjs";
import {
  createProjectEpisodeEvaluationCase,
  executeEpisodeEvaluationCase,
  executeProjectEpisodeEvaluationSet,
  getProjectEpisodeEvaluations
} from "../services/episode-evaluation-service.mjs";
import {
  createEpisodeFileExport,
  getEpisodeFileExportList,
  readEpisodeExportFile
} from "../services/episode-export-service.mjs";
import {
  createChemistryModelHeldOutSet,
  createRunChemistryModelEvaluationCase,
  createRunChemistryModelPrediction,
  executeRunChemistryModelEvaluationCase,
  getChemistryModelRuntimeStatus,
  getRunChemistryModelAudit
} from "../services/chemistry-model-service.mjs";
import {
  advanceAgentWorkflow,
  advanceAgentWorkflowUntilGate,
  createModeEvaluationCase,
  createModeEvaluationSet,
  executeModeEvaluationCase,
  getModeEvaluationAudit,
  getRunWorkflowAdvanceAudit
} from "../services/workflow-advance-service.mjs";
import {
  MAX_PDF_SIZE,
  archiveProjectLiteratureDocument,
  createProjectLiteratureEvidence,
  getProjectLiterature,
  getProjectLiteratureDocument,
  getProjectLiteratureFile,
  getProjectLiteraturePage,
  ingestLiteratureDocument,
  linkProgramLiteratureToProject,
  permanentlyDeleteProjectLiteratureDocument,
  reprocessProjectLiteratureDocument,
  restoreProjectLiteratureDocument,
  searchProjectLiterature,
  unlinkProgramLiteratureFromProject
} from "../services/literature-service.mjs";

function json(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(value));
}

function csv(res, filename, value) {
  res.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store"
  });
  res.end(value);
}

function attachment(res, filename, mediaType, contents) {
  const safeFilename = String(filename).replace(/[^a-zA-Z0-9._-]/g, "_");
  res.writeHead(200, {
    "Content-Type": mediaType,
    "Content-Length": contents.length,
    "Content-Disposition": `attachment; filename="${safeFilename}"`,
    "Cache-Control": "private, no-store"
  });
  res.end(contents);
}

function pdf(res, document, contents) {
  const filename = document.originalFilename.replace(/[^a-zA-Z0-9._-]/g, "_");
  res.writeHead(200, {
    "Content-Type": "application/pdf",
    "Content-Length": contents.length,
    "Content-Disposition": `inline; filename="${filename}"`,
    "Cache-Control": "private, no-store"
  });
  res.end(contents);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function readBinaryBody(req, maxBytes) {
  const declaredLength = Number(req.headers["content-length"] || 0);
  if (declaredLength > maxBytes) throw new Error("Request body is too large");
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error("Request body is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function handleApiRequest(req, res, url) {
  if(await handleResearchAutomationRoutes(req,res,url,{json,readBinaryBody}))return;
  const pathname = url.pathname;
  const selectedProjectId = () => url.searchParams.get("projectId") || undefined;
  try {
    const literatureNetwork=pathname.match(/^\/api\/projects\/([^/]+)\/literature-network$/);
    if(literatureNetwork&&req.method==='POST'){
      const {generateLiteratureNetwork}=await import('../services/literature-network-service.mjs');
      const input=JSON.parse((await readBinaryBody(req,4096)).toString('utf8')||'{}');
      return json(res,200,await generateLiteratureNetwork(decodeURIComponent(literatureNetwork[1]),input));
    }
    if (/^\/api\/(?:procurement-settings$|projects\/[^/]+\/(?:procurement-settings|procurement|recommendations|recommendation-collections|recommendation-assemblies)(?:\/|$))/.test(url.pathname)) {
      return await handleRecommendationRoutes(req,res,url,{json,readBody,readBinaryBody});
    }
    if(req.method==='GET'&&pathname==='/api/research-computation/runtime'){const {computationContainerStatus}=await import('../services/research-computation-container.mjs');return json(res,200,await computationContainerStatus());}
    const computationDraft=pathname.match(/^\/api\/projects\/([^/]+)\/computation-drafts(?:\/([^/]+)\/use)?$/);
    if(req.method==='GET'&&computationDraft&&!computationDraft[2]){const {getLatestComputationDraft}=await import('../services/research-computation-draft-service.mjs');return json(res,200,await getLatestComputationDraft(decodeURIComponent(computationDraft[1])));}
    if(req.method==='POST'&&computationDraft){let origin;try{origin=new URL(req.headers.origin).host;}catch{}if(origin!==req.headers.host||!req.headers['content-type']?.startsWith('application/json'))return json(res,403,{error:'请从本工作台生成计算草稿。'});const {generateComputationDraft,restoreComputationDraft}=await import('../services/research-computation-draft-service.mjs');const controller=new AbortController();const closed=()=>{if(!res.writableFinished)controller.abort();};res.on('close',closed);try{const payload=JSON.parse((await readBinaryBody(req,90000)).toString('utf8'));const result=computationDraft[2]?await restoreComputationDraft(decodeURIComponent(computationDraft[1]),decodeURIComponent(computationDraft[2]),payload):await generateComputationDraft(decodeURIComponent(computationDraft[1]),payload,{signal:controller.signal});if(!res.destroyed)return json(res,200,result);return;}finally{res.off('close',closed);}}
    const paperQualityMatch=pathname.match(/^\/api\/projects\/([^/]+)\/paper-quality$/);
    if(paperQualityMatch){const projectId=decodeURIComponent(paperQualityMatch[1]);const {getPaperQuality,runPaperQuality}=await import('../repositories/paper-quality-repository.mjs');if(req.method==='GET')return json(res,200,await getPaperQuality(projectId));if(req.method==='POST')return json(res,200,await runPaperQuality(projectId,(await readBody(req)).inputHash));}
    const researchProgressMatch=pathname.match(/^\/api\/projects\/([^/]+)\/research-progress(?:\/(history))?$/);
    const sourceReview=pathname.match(/^\/api\/projects\/([^/]+)\/experiment-source-reviews\/([^/]+)$/);
    if(sourceReview){const {getExperimentSourceReview,confirmExperimentSourceReview}=await import('../repositories/experiment-source-review-repository.mjs');const projectId=decodeURIComponent(sourceReview[1]),versionId=decodeURIComponent(sourceReview[2]);if(req.method==='GET')return json(res,200,await getExperimentSourceReview(projectId,versionId));if(req.method==='POST')return json(res,200,await confirmExperimentSourceReview(projectId,versionId,JSON.parse((await readBinaryBody(req,12000)).toString('utf8'))));}
    const workspaceRecordGraph=pathname.match(/^\/api\/projects\/([^/]+)\/record-graph$/);
    const roleEntry=pathname.match(/^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/semantic-roles\/([^/]+)\/roles\/([^/]+)\/entry-association$/);
    if(roleEntry){const service=await import('../services/semantic-role-entry-service.mjs'),args=roleEntry.slice(1).map(decodeURIComponent);if(req.method==='GET')return json(res,200,await service.getRoleEntryState(...args));if(req.method==='POST')return json(res,200,await service.saveRoleEntryAssociation(...args,JSON.parse((await readBinaryBody(req,12000)).toString('utf8'))));}
    const semanticRoles=pathname.match(/^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/semantic-roles(?:\/([^/]+)\/(cancel|review))?$/);
    if(semanticRoles){const service=await import('../services/semantic-role-service.mjs'),projectId=decodeURIComponent(semanticRoles[1]),documentId=decodeURIComponent(semanticRoles[2]);
      if(req.method==='GET'&&!semanticRoles[3])return json(res,200,await service.getSemanticRoleDraft(projectId,documentId,{draftId:url.searchParams.get('draft')}));
      if(req.method==='POST'){const payload=JSON.parse((await readBinaryBody(req,12000)).toString('utf8'));
        if(!semanticRoles[3])return json(res,200,await service.generateSemanticRoleDraft(projectId,documentId,payload));
        if(semanticRoles[4]==='cancel')return json(res,200,await service.cancelSemanticRoleDraft(projectId,documentId,decodeURIComponent(semanticRoles[3])));
        const {roleId,...review}=payload;return json(res,200,await service.reviewSemanticRoleDraft(projectId,documentId,decodeURIComponent(semanticRoles[3]),roleId,review));
      }
    }
    if(req.method==='GET'&&workspaceRecordGraph){
      const {getWorkspaceRecordGraph}=await import('../repositories/workspace-record-graph-repository.mjs'),params=url.searchParams,controller=new AbortController();
      const stop=()=>controller.abort(),closed=()=>{if(!res.writableEnded)stop();};req.once?.('aborted',stop);res.once?.('close',closed);if(req.aborted||res.destroyed)stop();
      try{return json(res,200,await getWorkspaceRecordGraph(decodeURIComponent(workspaceRecordGraph[1]),{queryText:params.get('q')||'',snapshotId:params.get('snapshot'),signal:controller.signal}));}
      catch(error){if(controller.signal.aborted)return true;throw error;}
      finally{req.removeListener?.('aborted',stop);res.removeListener?.('close',closed);}
    }
    const researchAcceptance=pathname.match(/^\/api\/projects\/([^/]+)\/research-acceptance(?:\/(verify|review))?$/);
    if(researchAcceptance){const {getResearchAcceptance,verifyResearchRecovery,reviewResearchAcceptance}=await import('../repositories/research-acceptance-repository.mjs');const projectId=decodeURIComponent(researchAcceptance[1]);if(req.method==='GET'&&!researchAcceptance[2])return json(res,200,await getResearchAcceptance(projectId));if(req.method==='POST'&&researchAcceptance[2]){const payload=JSON.parse((await readBinaryBody(req,48000)).toString('utf8'));return json(res,200,await(researchAcceptance[2]==='verify'?verifyResearchRecovery:reviewResearchAcceptance)(projectId,payload));}}
    const cycleRoute=pathname.match(/^\/api\/projects\/([^/]+)\/research-cycles(?:\/([^/]+)\/(stop))?$/);
    if(cycleRoute){const p=decodeURIComponent(cycleRoute[1]),{listResearchCycles,startResearchCycle,stopResearchCycle}=await import('../repositories/research-cycle-repository.mjs');if(req.method==='GET'&&!cycleRoute[2])return json(res,200,await listResearchCycles(p));if(req.method==='POST')return json(res,200,cycleRoute[2]?await stopResearchCycle(p,decodeURIComponent(cycleRoute[2])):await startResearchCycle(p,await readBody(req)));}
    const recordPlanning=pathname.match(/^\/api\/projects\/([^/]+)\/record-driven-plans$/);
    if(recordPlanning){const p=decodeURIComponent(recordPlanning[1]),{getResearchRecordSelection,prepareRecordDrivenPlan}=await import('../repositories/research-record-selection-repository.mjs');if(req.method==='GET')return json(res,200,await getResearchRecordSelection(p));if(req.method==='POST')return json(res,200,await prepareRecordDrivenPlan(p,await readBody(req)));}
    const batches=pathname.match(/^\/api\/projects\/([^/]+)\/research-experiment-batches(?:\/([^/]+)(?:\/(records))?)?$/);
    if(batches){const p=decodeURIComponent(batches[1]),{listExperimentBatches,getExperimentBatch,controlExperimentRecords}=await import('../repositories/experiment-batch-repository.mjs');if(req.method==='GET')return json(res,200,batches[2]?await getExperimentBatch(p,decodeURIComponent(batches[2])):{batches:await listExperimentBatches(p,url.searchParams.get('planId'))});if(req.method==='POST'&&batches[2]&&batches[3])return json(res,200,await controlExperimentRecords(p,decodeURIComponent(batches[2]),await readBody(req)));}
    const rawResults=pathname.match(/^\/api\/projects\/([^/]+)\/experiment-raw-files(?:\/([^/]+)(?:\/(preview))?)?$/);
    if(rawResults){const p=decodeURIComponent(rawResults[1]),{uploadExperimentRawFile,readExperimentRawFile,listExperimentRawFiles,RAW_RESULT_MAX_BYTES}=await import('../services/experiment-raw-files.mjs');
      if(req.method==='POST'&&!rawResults[2])return json(res,201,await uploadExperimentRawFile(p,url.searchParams.get('filename'),await readBinaryBody(req,RAW_RESULT_MAX_BYTES)));
      if(req.method==='GET'&&!rawResults[2])return json(res,200,{files:await listExperimentRawFiles(p)});
      if(req.method==='GET'&&rawResults[2]){const file=await readExperimentRawFile(p,decodeURIComponent(rawResults[2]));if(rawResults[3]){const {previewMeasurementFile}=await import('../services/measurement-file-preview.mjs'),state=await getResearchState(p);return json(res,200,await previewMeasurementFile(file,state.experiments,{sheet:url.searchParams.has('sheet')?url.searchParams.get('sheet'):undefined}));}
        res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':file.contents.length,'Content-Disposition':`attachment; filename="${file.filename.replace(/[^a-zA-Z0-9._-]/g,'_')}"`,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});return res.end(file.contents);}
    }
    const measurementDraft=pathname.match(/^\/api\/projects\/([^/]+)\/measurement-drafts\/([^/]+)$/);
    if(measurementDraft){const p=decodeURIComponent(measurementDraft[1]),key=decodeURIComponent(measurementDraft[2]),{getMeasurementDraft,saveMeasurementDraft}=await import('../repositories/measurement-draft-repository.mjs');if(req.method==='GET')return json(res,200,await getMeasurementDraft(p,key));if(req.method==='POST')return json(res,200,await saveMeasurementDraft(p,key,JSON.parse((await readBinaryBody(req,8*1024*1024)).toString('utf8'))));}
    const measurementBatch=pathname.match(/^\/api\/projects\/([^/]+)\/measurement-result-batches(?:\/(template))?$/);
    if(measurementBatch&&req.method==='GET'&&measurementBatch[2]){const state=await getResearchState(decodeURIComponent(measurementBatch[1])),{measurementTemplate}=await import('../services/measurement-csv.mjs');res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="batch-results.csv"','Cache-Control':'private, no-store'});return res.end(measurementTemplate(state.experiments.filter(e=>e.protocol?.designRun&&e.status!=='withdrawn')));}
    if(measurementBatch&&req.method==='POST'&&!measurementBatch[2]){const {saveMeasurementBatch}=await import('../repositories/measurement-result-repository.mjs');return json(res,200,await saveMeasurementBatch(decodeURIComponent(measurementBatch[1]),JSON.parse((await readBinaryBody(req,8*1024*1024)).toString('utf8'))));}
    const measurements=pathname.match(/^\/api\/projects\/([^/]+)\/measurement-results\/([^/]+)(?:\/(template))?$/);
    if(measurements){const p=decodeURIComponent(measurements[1]),e=decodeURIComponent(measurements[2]),{getMeasurementResult,saveMeasurementResult}=await import('../repositories/measurement-result-repository.mjs');
      if(req.method==='GET'&&measurements[3]){const c=await getMeasurementResult(p,e),{measurementTemplate}=await import('../services/measurement-csv.mjs'),csv=measurementTemplate([c.experiment]);res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="experiment-results.csv"','Cache-Control':'private, no-store'});return res.end(csv);}
      if(req.method==='GET')return json(res,200,await getMeasurementResult(p,e));
      if(req.method==='POST'&&!measurements[3])return json(res,200,await saveMeasurementResult(p,e,await readBody(req)));
    }
    const autofill=pathname.match(/^\/api\/projects\/([^/]+)\/research-experiment-plans\/([^/]+)\/autofill(?:\/(apply))?$/);
    if(autofill){const p=decodeURIComponent(autofill[1]),r=decodeURIComponent(autofill[2]);const {getExperimentAutofill,generateExperimentAutofill,applyExperimentAutofill}=await import('../services/experiment-autofill-service.mjs');
      if(req.method==='GET'&&!autofill[3])return json(res,200,await getExperimentAutofill(p,r));
      if(req.method==='POST')return json(res,200,await(autofill[3]?applyExperimentAutofill:generateExperimentAutofill)(p,r,await readBody(req)));
    }
    const experimentPlan=pathname.match(/^\/api\/projects\/([^/]+)\/research-experiment-plans\/([^/]+)(?:\/(approve))?$/);
    if(experimentPlan){
      const p=decodeURIComponent(experimentPlan[1]),r=decodeURIComponent(experimentPlan[2]);
      const {getWorkspaceExperimentPlan,saveWorkspaceExperimentDraft,approveWorkspaceExperimentPlan}=await import('../repositories/workspace-experiment-repository.mjs');
      if(req.method==='GET'&&!experimentPlan[3])return json(res,200,await getWorkspaceExperimentPlan(p,r));
      if(req.method==='POST')return json(res,200,await (experimentPlan[3]?approveWorkspaceExperimentPlan:saveWorkspaceExperimentDraft)(p,r,await readBody(req)));
    }
    const reactionReview=pathname.match(/^\/api\/projects\/([^/]+)\/reaction-candidates\/([^/]+)\/([^/]+)\/review$/);
    if(reactionReview){
      const p=decodeURIComponent(reactionReview[1]),j=decodeURIComponent(reactionReview[2]),c=decodeURIComponent(reactionReview[3]);
      const {getReactionCandidateReview,acceptReactionCandidate}=await import('../repositories/reaction-candidate-review-repository.mjs');
      if(req.method==='GET')return json(res,200,await getReactionCandidateReview(p,j,c));
      if(req.method==='POST')return json(res,200,await acceptReactionCandidate(p,j,c,await readBody(req)));
    }
    const proposalReview=pathname.match(/^\/api\/projects\/([^/]+)\/research-proposals\/([^/]+)\/review$/);
    if(proposalReview){
      const p=decodeURIComponent(proposalReview[1]),j=decodeURIComponent(proposalReview[2]);
      const {getResearchProposalReview,acceptResearchProposal}=await import('../repositories/research-proposal-review-repository.mjs');
      if(req.method==='GET')return json(res,200,await getResearchProposalReview(p,j));
      if(req.method==='POST')return json(res,200,await acceptResearchProposal(p,j,await readBody(req)));
    }
    const researchActions=pathname.match(/^\/api\/projects\/([^/]+)\/research-actions(?:\/([^/]+)\/(cancel))?$/);
    if(researchActions){
      const p=decodeURIComponent(researchActions[1]),{listResearchActions,queueResearchAction,cancelResearchAction}=await import('../repositories/research-action-repository.mjs');
      if(req.method==='GET'&&!researchActions[2])return json(res,200,{actions:await listResearchActions(p)});
      if(req.method==='POST'&&researchActions[2])return json(res,200,await cancelResearchAction(p,decodeURIComponent(researchActions[2])));
      if(req.method==='POST')return json(res,202,await queueResearchAction(p,await readBody(req)));
    }
    if(researchProgressMatch){
      const projectId=decodeURIComponent(researchProgressMatch[1]);
      const {getResearchProgress,getResearchProgressHistory,saveResearchProgress}=await import('../repositories/research-progress-repository.mjs');
      if(req.method==='GET')return json(res,200,researchProgressMatch[2]?await getResearchProgressHistory(projectId):await getResearchProgress(projectId));
      if(req.method==='POST'&&!researchProgressMatch[2])return json(res,200,await saveResearchProgress(projectId,await readBody(req)));
    }
    const citationMatch=pathname.match(/^\/api\/projects\/([^/]+)\/chat\/jobs\/([^/]+)\/citations\/(S\d+)$/);
    if(citationMatch&&req.method==='GET')return json(res,200,await getChatCitationEvidence(decodeURIComponent(citationMatch[1]),decodeURIComponent(citationMatch[2]),citationMatch[3]));
    const chunksMatch=pathname.match(/^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/structure\/([^/]+)\/chunks(?:\/sources\/([^/]+))?$/);
    if(chunksMatch){
      const [,p,d,e,r]=chunksMatch,projectId=decodeURIComponent(p),documentId=decodeURIComponent(d),extractionId=decodeURIComponent(e);
      if(req.method==='GET')return json(res,200,r?await getChunkSource(projectId,documentId,extractionId,decodeURIComponent(r)):await getLiteratureChunks(projectId,documentId,extractionId));
      if(req.method==='POST'&&!r)return json(res,200,await prepareLiteratureChunks(projectId,documentId,extractionId));
    }
    const structureList=pathname.match(/^\/api\/projects\/([^/]+)\/document-structures$/);
    const structureCancel=pathname.match(/^\/api\/projects\/([^/]+)\/document-structures\/cancel$/);
    if(structureCancel&&req.method==='POST'){
      const input=await readBody(req);const result=await cancelDocumentStructures(decodeURIComponent(structureCancel[1]),input.documentIds??null);
      abortDocumentParsers(result.cancelled.map(row=>row.id));return json(res,200,result);
    }
    if(structureList&&req.method==='GET')return json(res,200,{enabled:documentParserSettings().enabled,documents:await listDocumentStructures(decodeURIComponent(structureList[1]))});
    if(structureList&&req.method==='POST'){
      if(!documentParserSettings().enabled)throw new Error('Document structure processing is disabled');
      const input=await readBody(req);return json(res,202,await queueDocumentStructures(decodeURIComponent(structureList[1]),input.documentIds));
    }
    const enrichmentMatch=pathname.match(/^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/structure\/([^/]+)\/(enrich|formula)(?:\/([^/]+))?$/);
    if(enrichmentMatch&&req.method==='POST'){
      const [,p,d,e,action,b]=enrichmentMatch;
      const {enrichDocumentContent,transcribeFormulaRegion}=await import('../services/document-enrichment-service.mjs');
      return json(res,200,action==='enrich'?await enrichDocumentContent(decodeURIComponent(p),decodeURIComponent(d),decodeURIComponent(e)):await transcribeFormulaRegion(decodeURIComponent(p),decodeURIComponent(d),decodeURIComponent(e),decodeURIComponent(b||'')));
    }
    const cardsMatch=pathname.match(/^\/api\/projects\/([^/]+)\/knowledge-cards$/);
    const molecularReviewRoute=pathname.match(/^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/molecular-candidate-review$/);
    if(molecularReviewRoute&&req.method==='POST'){const {reviewMolecularCandidate}=await import('../repositories/molecular-candidate-review-repository.mjs');return json(res,200,await reviewMolecularCandidate(decodeURIComponent(molecularReviewRoute[1]),decodeURIComponent(molecularReviewRoute[2]),await readBody(req)));}
    const moleculeImageRoute=pathname.match(/^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/molecular-images$/);
    if(moleculeImageRoute&&req.method==='POST'){const {controlMolecularImages}=await import('../repositories/molecular-image-repository.mjs');return json(res,200,await controlMolecularImages(decodeURIComponent(moleculeImageRoute[1]),decodeURIComponent(moleculeImageRoute[2]),(await readBody(req)).action));}
    const experimentReviewMatch=pathname.match(/^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/experiment-review$/);
    if(experimentReviewMatch&&req.method==='POST'){
      const {reviewLiteratureExperiment}=await import('../repositories/literature-experiment-review-repository.mjs');
      return json(res,200,await reviewLiteratureExperiment(decodeURIComponent(experimentReviewMatch[1]),decodeURIComponent(experimentReviewMatch[2]),await readBody(req)));
    }
    if(cardsMatch&&req.method==='GET'){
      const {getProjectKnowledgeCards}=await import('../repositories/literature-card-repository.mjs');
      const result=await getProjectKnowledgeCards(decodeURIComponent(cardsMatch[1]),url.searchParams.get('documentId')?[url.searchParams.get('documentId')]:[]);
      const {molecularImageStatus}=await import('../services/molecular-image-service.mjs');
      return json(res,200,{imageRecognition:await molecularImageStatus(),pending:result.pending,cards:result.cards.map(({excerpts,...card})=>({...card,excerptCount:excerpts.length}))});
    }
    const structureMatch=pathname.match(/^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/structure(?:\/([^/]+))?(?:\/assets\/(asset-\d+\.png))?$/);
    if(structureMatch){
      const [,p,d,e,asset]=structureMatch,projectId=decodeURIComponent(p),documentId=decodeURIComponent(d);
      if(!e&&req.method==='POST'){if(!documentParserSettings().enabled)throw new Error('Document structure processing is disabled');return json(res,202,await queueDocumentStructure(projectId,documentId));}
      if(e&&req.method==='GET'){
        if(asset){const bytes=await readStructureAsset(projectId,documentId,e,asset);res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return res.end(bytes);}
        const {storage_path,...structure}=await getDocumentStructure(projectId,documentId,e);return json(res,200,structure);
      }
    }
    const acquisitionMatch=pathname.match(/^\/api\/projects\/([^/]+)\/literature-acquisitions(?:\/([^/]+))?(?:\/(browser|manual|upload))?$/);
    if(acquisitionMatch){
      const projectId=decodeURIComponent(acquisitionMatch[1]),id=acquisitionMatch[2]&&decodeURIComponent(acquisitionMatch[2]),action=acquisitionMatch[3];
      if(!id&&req.method==='GET')return json(res,200,await listLiteratureAcquisitions(projectId));
      if(id==='download-inbox'&&req.method==='POST')return json(res,200,await importDownloadedLiterature(projectId,url.searchParams.get('filename'),await readBinaryBody(req,CHAT_FILE_MAX_BYTES),{taskId:url.searchParams.get('taskId'),standalone:url.searchParams.get('standalone')==='true'}));
      if(id==='recover'&&req.method==='POST')return json(res,200,await recoverLiteratureAcquisitions(projectId));
      if(id==='export'&&req.method==='GET'){
        const csv=await exportLiteratureAcquisitions(projectId);res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="literature-download-list.csv"','Cache-Control':'private, no-store'});return res.end(csv);
      }
      if(id&&action==='upload'&&req.method==='POST')return json(res,201,await importLiteratureAcquisition(projectId,id,url.searchParams.get('filename'),await readBinaryBody(req,CHAT_FILE_MAX_BYTES),{confirmed:url.searchParams.get('confirmed')==='true'}));
      if(id&&['browser','manual'].includes(action)&&req.method==='POST')return json(res,200,await controlLiteratureAcquisition(projectId,id,action));
    }
    if(pathname==='/api/recycle-bin'&&req.method==='GET')return json(res,200,await listRecycleBin());
    const trashMatch=pathname.match(/^\/api\/(projects|programs)\/([^/]+)\/trash(\/restore)?$/);
    if(trashMatch&&req.method==='POST')return json(res,200,trashMatch[3]?await restoreFromRecycleBin(trashMatch[1]==='projects'?'project':'program',decodeURIComponent(trashMatch[2])):await moveToRecycleBin(trashMatch[1]==='projects'?'project':'program',decodeURIComponent(trashMatch[2]),await readBody(req)));
    const chatMatch = pathname.match(/^\/api\/projects\/([^/]+)\/chat$/);
    const researchReport=pathname.match(/^\/api\/projects\/([^/]+)\/research-report$/);
    if(researchReport&&req.method==='GET'){
      const {getProjectResearchReport}=await import('../services/project-research-report.mjs');
      return json(res,200,await getProjectResearchReport(decodeURIComponent(researchReport[1]),url.searchParams.get('language'),url.origin));
    }
    const schemeOutputs=pathname.match(/^\/api\/projects\/([^/]+)\/research-schemes$/);
    if(schemeOutputs&&req.method==='GET'){
      const {researchSchemeOutput}=await import('../repositories/research-scheme-repository.mjs');
      return json(res,200,{scheme:await researchSchemeOutput(decodeURIComponent(schemeOutputs[1]))});
    }
    const schemeRoute=pathname.match(/^\/api\/projects\/([^/]+)\/research-schemes\/([^/]+)(?:\/(control|revise|report|workbook|feedback|feedback-history|feedback-options|feedback-share|import-feedback))?$/);
    if(schemeRoute){
      const [projectId,schemeId]=schemeRoute.slice(1,3).map(decodeURIComponent),operation=schemeRoute[3];
      const repository=await import('../repositories/research-scheme-repository.mjs');
      const run=await repository.getResearchScheme(projectId,schemeId);
      if(req.method==='GET'&&!operation)return json(res,200,run);
      if(operation?.startsWith('feedback')||operation==='import-feedback'){
        const feedback=await import('../repositories/scheme-feedback-repository.mjs');
        if(req.method==='GET'&&operation==='feedback-history')return json(res,200,await feedback.schemeFeedbackHistory(projectId,url.searchParams.get('rootId')));
        if(req.method==='GET'&&operation==='feedback-options')return json(res,200,{targets:await feedback.feedbackSharingTargets(projectId),lessons:await feedback.availableSharedFeedback(projectId)});
        if(req.method==='POST'){
          const payload=await readBody(req);
          if(operation==='feedback')return json(res,201,await feedback.saveSchemeFeedback(projectId,schemeId,payload));
          if(operation==='feedback-share')return json(res,200,await feedback.shareSchemeFeedback(projectId,payload.feedbackId,payload));
          if(operation==='import-feedback')return json(res,201,await feedback.importSharedFeedback(projectId,schemeId,payload));
        }
      }
      if(req.method==='GET'&&operation==='report'){
        const {schemeReport,schemeReportHtml}=await import('../services/research-scheme-report.mjs');
        return json(res,200,{markdown:schemeReport(run),html:schemeReportHtml(run)});
      }
      if(req.method==='GET'&&operation==='workbook'){
        const {researchSchemeWorkbook}=await import('../services/research-scheme-workbook.mjs');
        const {schemeWorkbookProcurement}=await import('../repositories/recommendation-repository.mjs');
        const procurement=await schemeWorkbookProcurement(projectId,schemeId);
        const bytes=await researchSchemeWorkbook(run,{procurement});
        res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="experiment-plan-v${run.version}.xlsx"`,'Content-Length':bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        res.end(bytes);return true;
      }
      if(req.method==='POST'&&operation==='control')return json(res,200,await repository.controlResearchScheme(projectId,schemeId,await readBody(req)));
      if(req.method==='POST'&&operation==='revise'){
        const payload=await readBody(req);
        if(payload.expectedVersion!==run.version||typeof payload.requestKey!=='string'||!payload.requestKey||payload.requestKey.length>120)throw new Error('方案版本或请求编号无效。');
        const {normalizeSchemeRequest,schemeContext}=await import('../services/research-scheme-policy.mjs');
        const {getSubstrateExploration}=await import('../repositories/substrate-exploration-repository.mjs');
        const exploration=run.explorationId?await getSubstrateExploration(projectId,run.explorationId):null;
        const focus=typeof payload.focus==='string'?payload.focus.trim().slice(0,1000):'';
        if(!focus)throw new Error('请说明本次修订的目标。');
        const request=normalizeSchemeRequest({action:'revise',intentQuote:focus,mode:run.request.mode,screeningCount:payload.screeningCount??run.request.screeningCount,candidateRefs:[],hypothesisRef:payload.hypothesisRef||'',branchAction:payload.branchAction||'none',focus,missingEssentials:[]},{message:focus,context:schemeContext(run,exploration),language:run.request.language,userContext:run.request.userContext});
        if(run.request.selectionMode==='all-selected')Object.assign(request,{selectionMode:'all-selected',recommendationAssemblyId:run.request.recommendationAssemblyId,selectedIds:run.request.selectedIds,screeningCount:run.request.selectedIds.length,conditionsPerSubstrate:Math.max(1,Math.min(24,Number.isInteger(payload.conditionsPerSubstrate)?payload.conditionsPerSubstrate:run.request.conditionsPerSubstrate||6)),outputFormat:'xlsx'});
        request.selectedIds=run.request.selectedIds;request.localOnly=run.request.localOnly;request.outputFormat=run.request.outputFormat;request.tableColumns=run.request.tableColumns||[];
        return json(res,201,await repository.createResearchScheme(projectId,{explorationId:run.explorationId,originJobId:run.originJobId,requestKey:`edit:${payload.requestKey}`,request,parentId:run.id}));
      }
    }
    const substrateRoute=pathname.match(/^\/api\/projects\/([^/]+)\/substrate-explorations\/([^/]+)(?:\/(control|revise|report|scheme))?$/);
    if(substrateRoute){
      const [projectId,runId]=substrateRoute.slice(1,3).map(decodeURIComponent),operation=substrateRoute[3];
      const repository=await import('../repositories/substrate-exploration-repository.mjs');
      const run=await repository.getSubstrateExploration(projectId,runId);
      if(req.method==='GET'&&!operation)return json(res,200,run);
      if(req.method==='GET'&&operation==='report'){const {substrateReport}=await import('../services/substrate-exploration-service.mjs');return json(res,200,{markdown:substrateReport(run)});}
      if(req.method==='POST'&&operation==='control')return json(res,200,await repository.controlSubstrateExploration(projectId,runId,await readBody(req)));
      if(req.method==='POST'&&operation==='scheme'){
        const payload=await readBody(req);
        if(payload.expectedVersion!==run.version||typeof payload.requestKey!=='string'||!payload.requestKey||payload.requestKey.length>120)throw new Error('任务版本或请求编号无效。');
        const schemes=await import('../repositories/research-scheme-repository.mjs');
        const {normalizeSchemeRequest,schemeContext}=await import('../services/research-scheme-policy.mjs');
        const previous=await schemes.latestResearchScheme(projectId);
        const request=normalizeSchemeRequest({action:'start',intentQuote:'生成研究方案',mode:'full',screeningCount:payload.screeningCount??12,candidateRefs:payload.candidateId?[payload.candidateId]:[],hypothesisRef:'',branchAction:'none',focus:'形成假设、可能产物、多因素初筛条件矩阵、对照和完整简报',missingEssentials:[]},{message:'生成研究方案',context:schemeContext(previous,run),selectedId:payload.candidateId,language:run.contract.language||'zh'});
        return json(res,201,await schemes.createResearchScheme(projectId,{explorationId:run.id,originJobId:run.originJobId,requestKey:`card:${payload.requestKey}`,request,parentId:previous?.id||null}));
      }
      if(req.method==='POST'&&operation==='revise'){
        const payload=await readBody(req);
        if(payload.expectedVersion!==run.version||!payload.requestKey||typeof payload.requestKey!=='string'||payload.requestKey.length>120)throw new Error('任务版本或请求编号无效，请刷新重试。');
        const {normalizeExplorationRequest}=await import('../services/substrate-exploration-policy.mjs');
        const normalized=normalizeExplorationRequest({...run.contract,...payload.contract,action:'refine',intentQuote:'edit',affectedCategories:payload.affectedCategories||[]},{message:'edit',previous:run,onlineAllowed:run.contract.sourceScope==='online',documentIds:run.contract.documentIds});
        const next=await repository.createSubstrateExploration(projectId,{originJobId:run.originJobId,requestKey:`edit:${payload.requestKey}`,parentId:run.id,contract:{...normalized.contract,language:run.contract.language},affectedCategories:normalized.affectedCategories});
        return json(res,200,next);
      }
    }
    const activityMatch=pathname.match(/^\/api\/projects\/([^/]+)\/activities(?:\/([^/]+))?$/);
    if(activityMatch&&req.method==='GET')return json(res,200,activityMatch[2]?await researchActivityDetail(decodeURIComponent(activityMatch[1]),decodeURIComponent(activityMatch[2])):await researchActivityList(decodeURIComponent(activityMatch[1]),{before:url.searchParams.get('before')}));
    const reportMatch=pathname.match(/^\/api\/projects\/([^/]+)\/chat\/literature-report$/);
    if(reportMatch&&req.method==='GET')return json(res,200,await getChatLiteratureReport(decodeURIComponent(reportMatch[1]),url.searchParams.get('jobId')));
    const intakeMatch=pathname.match(/^\/api\/projects\/([^/]+)\/chat\/brief(\/history)?$/);
    if(intakeMatch&&req.method==='GET')return json(res,200,intakeMatch[2]?await getProjectIntakeHistory(decodeURIComponent(intakeMatch[1])):await getProjectIntake(decodeURIComponent(intakeMatch[1])));
    if(intakeMatch&&!intakeMatch[2]&&req.method==='POST')return json(res,200,await changeProjectIntake(decodeURIComponent(intakeMatch[1]),await readBody(req)));
    const memoryMatch = pathname.match(/^\/api\/projects\/([^/]+)\/chat\/memory(?:\/([^/]+))?$/);
    if(memoryMatch&&req.method==='GET')return json(res,200,memoryMatch[2]?await getMemoryHistory(decodeURIComponent(memoryMatch[1]),decodeURIComponent(memoryMatch[2])):await getProjectMemory(decodeURIComponent(memoryMatch[1])));
    if(memoryMatch?.[2]&&req.method==='POST')return json(res,200,await reviseProjectMemory(decodeURIComponent(memoryMatch[1]),decodeURIComponent(memoryMatch[2]),await readBody(req)));
    if (chatMatch && req.method === 'GET') return json(res,200,await getChatState(decodeURIComponent(chatMatch[1]),url.searchParams.get('sessionId'),url.searchParams.get('jobId')));
    if (chatMatch && req.method === 'POST') return json(res,202,await submitChatMessage(decodeURIComponent(chatMatch[1]),await readBody(req)));
    const directions=pathname.match(/^\/api\/projects\/([^/]+)\/research-directions$/);
    if(directions&&req.method==='GET')return json(res,200,await directionStatus(decodeURIComponent(directions[1])));
    if(directions&&req.method==='POST'){await readBody(req);return json(res,202,await requestDirectionReview(decodeURIComponent(directions[1])));}
    const directionDecision=pathname.match(/^\/api\/projects\/([^/]+)\/research-directions\/([^/]+)\/decision$/);
    if(directionDecision&&req.method==='POST')return json(res,200,await decideDirection(decodeURIComponent(directionDecision[1]),decodeURIComponent(directionDecision[2]),await readBody(req)));
    const chatSessions=pathname.match(/^\/api\/projects\/([^/]+)\/chat\/sessions$/);
    if(chatSessions&&req.method==='GET')return json(res,200,{sessions:await listChatSessions(decodeURIComponent(chatSessions[1]))});
    if(chatSessions&&req.method==='POST')return json(res,201,await createChatSession(decodeURIComponent(chatSessions[1])));
    const chatFileUpload = pathname.match(/^\/api\/projects\/([^/]+)\/chat\/files$/);
    if (chatFileUpload && req.method === 'POST') return json(res,201,await uploadChatFile(
      decodeURIComponent(chatFileUpload[1]),url.searchParams.get('filename'),String(req.headers['content-type']||'').split(';')[0],await readBinaryBody(req,CHAT_FILE_MAX_BYTES)));
    const chatFileMatch = pathname.match(/^\/api\/projects\/([^/]+)\/chat\/files\/([^/]+)\/(content|preview|archive)$/);
    if (chatFileMatch && req.method === 'POST' && chatFileMatch[3] === 'archive') return json(res,200,await archiveChatFile(decodeURIComponent(chatFileMatch[1]),decodeURIComponent(chatFileMatch[2])));
    if (chatFileMatch && req.method === 'GET' && chatFileMatch[3] !== 'archive') {
      const file=await readChatFile(decodeURIComponent(chatFileMatch[1]),decodeURIComponent(chatFileMatch[2]),chatFileMatch[3]==='preview');
      res.writeHead(200,{'Content-Type':file.mediaType,'Content-Length':file.contents.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
        'Content-Disposition':`inline; filename="${file.filename.replace(/[^a-zA-Z0-9._-]/g,'_')}"`});
      return res.end(file.contents);
    }
    const chatControl = pathname.match(/^\/api\/projects\/([^/]+)\/chat\/jobs\/([^/]+)\/(cancel|retry)$/);
    if (chatControl && req.method==='POST') return json(res,200,await controlChatJob(decodeURIComponent(chatControl[1]),decodeURIComponent(chatControl[2]),chatControl[3]));
    const chatBudget=pathname.match(/^\/api\/projects\/([^/]+)\/chat\/jobs\/([^/]+)\/budget$/);
    const chatFinish=pathname.match(/^\/api\/projects\/([^/]+)\/chat\/jobs\/([^/]+)\/finish$/);
    if(chatFinish&&req.method==='POST')return json(res,202,await requestChatResearchFinish(decodeURIComponent(chatFinish[1]),decodeURIComponent(chatFinish[2]),await readBody(req)));
    if(chatBudget&&req.method==='POST')return json(res,200,await increaseChatBudget(decodeURIComponent(chatBudget[1]),decodeURIComponent(chatBudget[2]),await readBody(req)));
    if (req.method === "GET" && pathname === "/api/state") {
      return json(res, 200, await getResearchState(selectedProjectId()));
    }

    if (req.method === "GET" && pathname === "/api/system/status") {
      return json(res, 200, await getSystemStatus());
    }

    if (req.method === "GET" && pathname === "/api/agent/registry") {
      return json(res, 200, await getAgentRuntimeRegistry());
    }
    if (req.method === "GET" && pathname === "/api/agent/prompt-governance") {
      return json(res, 200, await getAgentPromptGovernance());
    }
    const promptEvaluationMatch = pathname.match(/^\/api\/agent\/roles\/([^/]+)\/versions\/(\d+)\/evaluate$/);
    if (req.method === "POST" && promptEvaluationMatch) {
      return json(res, 201, await evaluateAgentPrompt(decodeURIComponent(promptEvaluationMatch[1]), Number(promptEvaluationMatch[2]), await readBody(req)));
    }
    const promptDeploymentMatch = pathname.match(/^\/api\/agent\/roles\/([^/]+)\/versions\/(\d+)\/deployment$/);
    if (req.method === "POST" && promptDeploymentMatch) {
      return json(res, 201, await decideAgentPromptDeployment(decodeURIComponent(promptDeploymentMatch[1]), Number(promptDeploymentMatch[2]), await readBody(req)));
    }
    const environmentObservationMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/environment-observations$/);
    if (req.method === "GET" && environmentObservationMatch) {
      return json(res, 200, await getAgentRunEnvironmentObservations(decodeURIComponent(environmentObservationMatch[1])));
    }
    if (req.method === "POST" && environmentObservationMatch) {
      return json(res, 201, await observeAgentRunEnvironment(decodeURIComponent(environmentObservationMatch[1]), await readBody(req)));
    }

    if (req.method === "GET" && pathname === "/api/agent/security") {
      return json(res, 200, await getAgentSecurityBoundary());
    }
    if (req.method === "POST" && pathname === "/api/agent/security/revocations") {
      return json(res, 201, await activateSecurityScopeRevocation(await readBody(req)));
    }
    if (req.method === "GET" && pathname === "/api/agent/capability-evaluations") {
      return json(res, 200, await getCapabilityEvaluationStatus());
    }
    if (req.method === "POST" && pathname === "/api/agent/capabilities/enhanced-scholarly-search/activate") {
      return json(res, 200, await evaluateAndActivateEnhancedScholarlySearch(await readBody(req)));
    }
    if (req.method === "POST" && pathname === "/api/agent/capability-evaluation-cases") {
      return json(res, 201, await createCapabilityEvaluationCase(await readBody(req)));
    }
    const capabilityEvaluationRunMatch = pathname.match(/^\/api\/agent\/capability-evaluation-cases\/([^/]+)\/run$/);
    if (req.method === "POST" && capabilityEvaluationRunMatch) {
      return json(res, 201, await executeCapabilityEvaluationCase(decodeURIComponent(capabilityEvaluationRunMatch[1]), await readBody(req)));
    }
    if (req.method === "POST" && pathname === "/api/agent/capability-evaluation-sets") {
      return json(res, 201, await createCapabilityEvaluationSet(await readBody(req)));
    }
    const capabilityDeploymentMatch = pathname.match(/^\/api\/agent\/capabilities\/(tool|skill)\/([^/]+)\/versions\/([^/]+)\/deployment$/);
    if (req.method === "POST" && capabilityDeploymentMatch) {
      return json(res, 201, await decideCapabilityDeployment(capabilityDeploymentMatch[1], decodeURIComponent(capabilityDeploymentMatch[2]), decodeURIComponent(capabilityDeploymentMatch[3]), await readBody(req)));
    }
    const capabilityFallbackMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/capability-fallback-decisions$/);
    if (req.method === "POST" && capabilityFallbackMatch) {
      return json(res, 201, await decideCapabilityFallback(decodeURIComponent(capabilityFallbackMatch[1]), await readBody(req)));
    }
    if (req.method === "GET" && pathname === "/api/agent/online-literature") {
      return json(res, 200, await getOnlineLiteratureStatus());
    }
    const onlineLiteratureRunMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/online-literature-searches$/);
    if (req.method === "POST" && onlineLiteratureRunMatch) {
      return json(res, 201, await executeOnlineLiteratureSearch(decodeURIComponent(onlineLiteratureRunMatch[1]), await readBody(req)));
    }
    const onlineLiteratureSearchMatch = pathname.match(/^\/api\/online-literature-searches\/([^/]+)$/);
    if (req.method === "GET" && onlineLiteratureSearchMatch) {
      return json(res, 200, await getOnlineLiteratureSearchDetail(decodeURIComponent(onlineLiteratureSearchMatch[1])));
    }
    const onlineLiteratureCandidateDecisionMatch = pathname.match(/^\/api\/online-literature-candidates\/([^/]+)\/decision$/);
    if (req.method === "POST" && onlineLiteratureCandidateDecisionMatch) {
      return json(res, 201, await decideOnlineLiteratureSearchCandidate(decodeURIComponent(onlineLiteratureCandidateDecisionMatch[1]), await readBody(req)));
    }
    const onlineLiteratureCandidateAcquisitionMatch = pathname.match(/^\/api\/online-literature-candidates\/([^/]+)\/acquire$/);
    if (req.method === "POST" && onlineLiteratureCandidateAcquisitionMatch) {
      return json(res, 201, await acquireOnlineLiteratureCandidate(decodeURIComponent(onlineLiteratureCandidateAcquisitionMatch[1]), await readBody(req)));
    }

    if (req.method === "GET" && pathname === "/api/agent/model-adapter") {
      return json(res, 200, await getAgentModelAdapterStatus());
    }
    if (req.method === "GET" && pathname === "/api/agent/model-providers") {
      return json(res, 200, await getModelProviderRegistryStatus());
    }
    if (req.method === "GET" && pathname === "/api/agent/experiment-design") {
      return json(res, 200, await getExperimentDesignRuntime());
    }
    if (req.method === "POST" && pathname === "/api/agent/experiment-design/evaluation-cases") {
      return json(res, 201, await registerExperimentDesignEvaluationCase(await readBody(req)));
    }
    if (req.method === "POST" && pathname === "/api/agent/experiment-design/canonical-evaluation-cases") {
      return json(res, 201, { cases: await registerCanonicalExperimentDesignEvaluationCases(await readBody(req)) });
    }
    const experimentDesignRunMatch = pathname.match(/^\/api\/agent\/experiment-design\/evaluation-cases\/([^/]+)\/run$/);
    if (req.method === "POST" && experimentDesignRunMatch) {
      return json(res, 201, await executeExperimentDesignEvaluationCase(decodeURIComponent(experimentDesignRunMatch[1]), await readBody(req)));
    }
    if (req.method === "POST" && pathname === "/api/agent/experiment-design/evaluation-sets") {
      return json(res, 201, await aggregateExperimentDesignEvaluationSet(await readBody(req)));
    }
    if (req.method === "POST" && pathname === "/api/agent/experiment-design/deployment") {
      return json(res, 201, await decideExperimentDesignDeployment(await readBody(req)));
    }
    if (req.method === "GET" && pathname === "/api/agent/model-provider-evaluations") {
      return json(res, 200, await getModelProviderAdapterEvaluationAudit());
    }
    const modelProviderAdapterEvaluationMatch = pathname.match(
      /^\/api\/agent\/model-providers\/([^/]+)\/versions\/(\d+)\/evaluate-adapter$/
    );
    if (req.method === "POST" && modelProviderAdapterEvaluationMatch) {
      return json(res, 201, await evaluateModelProviderAdapter(
        decodeURIComponent(modelProviderAdapterEvaluationMatch[1]),
        Number(modelProviderAdapterEvaluationMatch[2]),
        await readBody(req)
      ));
    }
    if (req.method === "GET" && pathname === "/api/agent/candidate-generators") {
      return json(res, 200, await getCandidateGeneratorStatus());
    }
    if (req.method === "GET" && pathname === "/api/agent/embedding-runtime") {
      return json(res, 200, await getAgentEmbeddingRuntime());
    }
    if (req.method === "GET" && pathname === "/api/agent/vector-index") {
      return json(res, 200, await getAgentVectorIndexRuntime());
    }
    if (req.method === "GET" && pathname === "/api/agent/context-contracts") {
      return json(res, 200, await getAgentContextContractRuntime());
    }
    if (req.method === "POST" && pathname === "/api/agent/vector-index/profiles") {
      return json(res, 201, await prepareAgentVectorIndexProfile(await readBody(req)));
    }
    const vectorIndexBuildMatch = pathname.match(/^\/api\/agent\/vector-index\/profiles\/([^/]+)\/builds$/);
    if (req.method === "POST" && vectorIndexBuildMatch) {
      return json(res, 201, await buildAgentVectorIndex(decodeURIComponent(vectorIndexBuildMatch[1]), await readBody(req)));
    }
    const vectorIndexParityMatch = pathname.match(/^\/api\/agent\/vector-index\/builds\/([^/]+)\/parity-runs$/);
    if (req.method === "POST" && vectorIndexParityMatch) {
      return json(res, 201, await evaluateAgentVectorIndexBuildParity(decodeURIComponent(vectorIndexParityMatch[1]), await readBody(req)));
    }
    const vectorIndexDecisionMatch = pathname.match(/^\/api\/agent\/vector-index\/profiles\/([^/]+)\/decisions$/);
    if (req.method === "POST" && vectorIndexDecisionMatch) {
      return json(res, 201, await decideAgentVectorIndexProfile(decodeURIComponent(vectorIndexDecisionMatch[1]), await readBody(req)));
    }
    if (req.method === "POST" && pathname === "/api/agent/embedding-profiles/register") {
      return json(res, 201, await registerAgentEmbeddingProfile(await readBody(req)));
    }
    const agentRunEmbeddingEvaluationMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/embedding-evaluations$/);
    if (req.method === "POST" && agentRunEmbeddingEvaluationMatch) {
      return json(
        res,
        201,
        await executeAgentEmbeddingEvaluation(
          decodeURIComponent(agentRunEmbeddingEvaluationMatch[1]),
          await readBody(req)
        )
      );
    }
    const agentRunEmbeddingEvaluationCaseMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/embedding-evaluation-cases$/);
    if (req.method === "POST" && agentRunEmbeddingEvaluationCaseMatch) {
      return json(res, 201, await createAgentEmbeddingEvaluationCase(decodeURIComponent(agentRunEmbeddingEvaluationCaseMatch[1]), await readBody(req)));
    }
    const agentRunEmbeddingEvaluationCaseRunMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/embedding-evaluation-cases\/([^/]+)\/run$/);
    if (req.method === "POST" && agentRunEmbeddingEvaluationCaseRunMatch) {
      return json(res, 201, await executeAgentEmbeddingEvaluationCase(
        decodeURIComponent(agentRunEmbeddingEvaluationCaseRunMatch[1]),
        decodeURIComponent(agentRunEmbeddingEvaluationCaseRunMatch[2]),
        await readBody(req)
      ));
    }
    const agentRunEmbeddingEvaluationSetMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/embedding-evaluation-sets$/);
    if (req.method === "POST" && agentRunEmbeddingEvaluationSetMatch) {
      return json(res, 201, await executeAgentEmbeddingEvaluationSet(
        decodeURIComponent(agentRunEmbeddingEvaluationSetMatch[1]),
        await readBody(req)
      ));
    }
    const agentRunGraphNodesMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/graph-nodes$/);
    if (req.method === "POST" && agentRunGraphNodesMatch) {
      return json(res, 201, await createAgentGraphNode(decodeURIComponent(agentRunGraphNodesMatch[1]), await readBody(req)));
    }
    const agentRunGraphEdgesMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/graph-edges$/);
    if (req.method === "POST" && agentRunGraphEdgesMatch) {
      return json(res, 201, await createAgentGraphEdge(decodeURIComponent(agentRunGraphEdgesMatch[1]), await readBody(req)));
    }
    const agentRunGraphQueryMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/graph-query$/);
    if (req.method === "POST" && agentRunGraphQueryMatch) {
      return json(res, 200, await queryAgentGraph(decodeURIComponent(agentRunGraphQueryMatch[1]), await readBody(req)));
    }
    const agentRunGraphProjectionMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/graph-projection$/);
    if (req.method === "POST" && agentRunGraphProjectionMatch) {
      return json(res, 200, await projectAgentGraph(decodeURIComponent(agentRunGraphProjectionMatch[1])));
    }
    const agentRunGraphEvaluationCaseMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/graph-evaluation-cases$/);
    if (req.method === "POST" && agentRunGraphEvaluationCaseMatch) {
      return json(res, 201, await createAgentGraphEvaluationCase(decodeURIComponent(agentRunGraphEvaluationCaseMatch[1]), await readBody(req)));
    }
    const agentRunGraphEvaluationRunMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/graph-evaluation-cases\/([^/]+)\/run$/);
    if (req.method === "POST" && agentRunGraphEvaluationRunMatch) {
      return json(res, 201, await executeAgentGraphEvaluationCase(
        decodeURIComponent(agentRunGraphEvaluationRunMatch[1]),
        decodeURIComponent(agentRunGraphEvaluationRunMatch[2]),
        await readBody(req)
      ));
    }
    const agentRunCandidatesMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/candidates$/);
    if (req.method === "GET" && agentRunCandidatesMatch) {
      return json(res, 200, await listRunCandidates(decodeURIComponent(agentRunCandidatesMatch[1])));
    }
    if (req.method === "POST" && agentRunCandidatesMatch) {
      const body = await readBody(req);
      return json(res, 201, await createRunCandidate({ ...body, runId: decodeURIComponent(agentRunCandidatesMatch[1]) }));
    }
    const candidateVerifyMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/verify$/);
    if (req.method === "POST" && candidateVerifyMatch) {
      return json(res, 200, await verifyRunCandidate(decodeURIComponent(candidateVerifyMatch[1]), await readBody(req)));
    }
    const candidateRevisionMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/revise$/);
    if (req.method === "POST" && candidateRevisionMatch) {
      return json(res, 201, await reviseRunCandidate(decodeURIComponent(candidateRevisionMatch[1]), await readBody(req)));
    }
    const candidateActionRevisionMatch = pathname.match(/^\/api\/candidate-actions\/([^/]+)\/revise$/);
    if (req.method === "POST" && candidateActionRevisionMatch) {
      return json(res, 201, await executeRunCandidateRevisionAction(
        decodeURIComponent(candidateActionRevisionMatch[1]),
        await readBody(req)
      ));
    }
    const candidateActionRetrievalMatch = pathname.match(/^\/api\/candidate-actions\/([^/]+)\/retrieve$/);
    if (req.method === "POST" && candidateActionRetrievalMatch) {
      return json(res, 200, await executeRunCandidateRetrievalAction(
        decodeURIComponent(candidateActionRetrievalMatch[1]),
        await readBody(req)
      ));
    }
    const candidateActionRegenerationMatch = pathname.match(/^\/api\/candidate-actions\/([^/]+)\/regenerate$/);
    if (req.method === "POST" && candidateActionRegenerationMatch) {
      return json(res, 201, await executeRunCandidateRegenerationAction(
        decodeURIComponent(candidateActionRegenerationMatch[1]),
        await readBody(req)
      ));
    }
    const candidateActionReplanMatch = pathname.match(/^\/api\/candidate-actions\/([^/]+)\/replan$/);
    if (req.method === "POST" && candidateActionReplanMatch) {
      return json(res, 201, await executeRunCandidateReplanAction(
        decodeURIComponent(candidateActionReplanMatch[1]),
        await readBody(req)
      ));
    }
    const candidateActionReplanDecisionMatch = pathname.match(/^\/api\/candidate-actions\/([^/]+)\/replan-decision$/);
    if (req.method === "POST" && candidateActionReplanDecisionMatch) {
      return json(res, 200, await decideRunCandidateReplanAction(
        decodeURIComponent(candidateActionReplanDecisionMatch[1]),
        await readBody(req)
      ));
    }
    const candidateActionReplanGenerationMatch = pathname.match(/^\/api\/candidate-actions\/([^/]+)\/generate-replacement$/);
    if (req.method === "POST" && candidateActionReplanGenerationMatch) {
      return json(res, 201, await executeRunCandidateReplanGeneration(
        decodeURIComponent(candidateActionReplanGenerationMatch[1]),
        await readBody(req)
      ));
    }
    const candidateActionCriticalGenerationMatch = pathname.match(/^\/api\/candidate-actions\/([^/]+)\/generate-critical-replacement$/);
    if (req.method === "POST" && candidateActionCriticalGenerationMatch) {
      return json(res, 201, await executeRunCandidateCriticalGeneration(
        decodeURIComponent(candidateActionCriticalGenerationMatch[1]),
        await readBody(req)
      ));
    }
    const candidateFindingCloseMatch = pathname.match(/^\/api\/candidate-findings\/([^/]+)\/close$/);
    if (req.method === "POST" && candidateFindingCloseMatch) {
      return json(res, 200, await closeRunCandidateFinding(decodeURIComponent(candidateFindingCloseMatch[1]), await readBody(req)));
    }
    const agentRunEntropyAuditMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/entropy-audits$/);
    const runWorkflowAdvanceMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/advance$/);
    const runWorkflowAutoAdvanceMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/advance-until-gate$/);
    if (req.method === "GET" && runWorkflowAdvanceMatch) {
      return json(res, 200, await getRunWorkflowAdvanceAudit(
        decodeURIComponent(runWorkflowAdvanceMatch[1])
      ));
    }
    if (req.method === "POST" && runWorkflowAdvanceMatch) {
      return json(res, 200, await advanceAgentWorkflow(
        decodeURIComponent(runWorkflowAdvanceMatch[1]),
        await readBody(req)
      ));
    }
    if (req.method === "POST" && runWorkflowAutoAdvanceMatch) {
      return json(res, 200, await advanceAgentWorkflowUntilGate(
        decodeURIComponent(runWorkflowAutoAdvanceMatch[1]),
        await readBody(req)
      ));
    }
    if (req.method === "GET" && pathname === "/api/research-mode-evaluations") {
      return json(res, 200, await getModeEvaluationAudit());
    }
    if (req.method === "POST" && pathname === "/api/research-mode-evaluations/cases") {
      return json(res, 201, await createModeEvaluationCase(await readBody(req)));
    }
    const modeEvaluationCaseRunMatch = pathname.match(
      /^\/api\/research-mode-evaluations\/cases\/([^/]+)\/run$/
    );
    if (req.method === "POST" && modeEvaluationCaseRunMatch) {
      return json(res, 201, await executeModeEvaluationCase(
        decodeURIComponent(modeEvaluationCaseRunMatch[1]),
        await readBody(req)
      ));
    }
    if (req.method === "POST" && pathname === "/api/research-mode-evaluations/sets") {
      return json(res, 201, await createModeEvaluationSet(await readBody(req)));
    }
    if (req.method === "GET" && pathname === "/api/agent/chemistry-model") {
      return json(res, 200, await getChemistryModelRuntimeStatus());
    }
    const runChemistryModelMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/chemistry-model$/);
    if (req.method === "GET" && runChemistryModelMatch) {
      return json(res, 200, await getRunChemistryModelAudit(
        decodeURIComponent(runChemistryModelMatch[1])
      ));
    }
    const runChemistryPredictionMatch = pathname.match(
      /^\/api\/agent-runs\/([^/]+)\/chemistry-model\/predictions$/
    );
    if (req.method === "POST" && runChemistryPredictionMatch) {
      return json(res, 201, await createRunChemistryModelPrediction(
        decodeURIComponent(runChemistryPredictionMatch[1]),
        await readBody(req)
      ));
    }
    const runChemistryCaseMatch = pathname.match(
      /^\/api\/agent-runs\/([^/]+)\/chemistry-model\/evaluation-cases$/
    );
    if (req.method === "POST" && runChemistryCaseMatch) {
      return json(res, 201, await createRunChemistryModelEvaluationCase(
        decodeURIComponent(runChemistryCaseMatch[1]),
        await readBody(req)
      ));
    }
    const runChemistryCaseExecutionMatch = pathname.match(
      /^\/api\/agent-runs\/([^/]+)\/chemistry-model\/evaluation-cases\/([^/]+)\/run$/
    );
    if (req.method === "POST" && runChemistryCaseExecutionMatch) {
      return json(res, 201, await executeRunChemistryModelEvaluationCase(
        decodeURIComponent(runChemistryCaseExecutionMatch[1]),
        decodeURIComponent(runChemistryCaseExecutionMatch[2]),
        await readBody(req)
      ));
    }
    if (req.method === "POST" && pathname === "/api/agent/chemistry-model/evaluation-sets") {
      return json(res, 201, await createChemistryModelHeldOutSet(await readBody(req)));
    }
    const episodeExportsMatch = pathname.match(/^\/api\/episode-packages\/([^/]+)\/exports$/);
    if (episodeExportsMatch && req.method === "GET") {
      return json(res, 200, await getEpisodeFileExportList(
        decodeURIComponent(episodeExportsMatch[1])
      ));
    }
    if (episodeExportsMatch && req.method === "POST") {
      return json(res, 201, await createEpisodeFileExport(
        decodeURIComponent(episodeExportsMatch[1]),
        await readBody(req)
      ));
    }
    const episodeExportFileMatch = pathname.match(
      /^\/api\/episode-exports\/([^/]+)\/files\/([^/]+)$/
    );
    if (episodeExportFileMatch && req.method === "GET") {
      const file = await readEpisodeExportFile(
        decodeURIComponent(episodeExportFileMatch[1]),
        decodeURIComponent(episodeExportFileMatch[2])
      );
      return attachment(res, file.filename, file.mediaType, file.contents);
    }
    if (req.method === "GET" && pathname === "/api/agent/compression-runtime") {
      return json(res, 200, await getContextCompressionRuntimeStatus());
    }
    const agentRunAutomaticEntropyMatch = pathname.match(
      /^\/api\/agent-runs\/([^/]+)\/entropy-audits\/automatic$/
    );
    if (req.method === "POST" && agentRunAutomaticEntropyMatch) {
      return json(res, 201, await runAutomaticEntropyAudit(
        decodeURIComponent(agentRunAutomaticEntropyMatch[1])
      ));
    }
    const agentRunEntropyCleanupMatch = pathname.match(
      /^\/api\/agent-runs\/([^/]+)\/entropy-cleanup$/
    );
    if (req.method === "POST" && agentRunEntropyCleanupMatch) {
      return json(res, 201, await cleanupRunEntropy(
        decodeURIComponent(agentRunEntropyCleanupMatch[1]),
        await readBody(req)
      ));
    }
    if (req.method === "POST" && pathname === "/api/agent/compression-profiles") {
      return json(res, 201, await registerContextCompressionProfile(await readBody(req)));
    }
    const agentRunContextCompressionMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/context-compressions$/);
    if (req.method === "POST" && agentRunContextCompressionMatch) {
      return json(res, 201, await recordRunContextCompression(
        decodeURIComponent(agentRunContextCompressionMatch[1]),
        await readBody(req)
      ));
    }
    const agentRunCompressionEvaluationCaseMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/compression-evaluation-cases$/);
    const agentRunCompressionEvaluationRunMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/compression-evaluation-cases\/([^/]+)\/run$/);
    if (req.method === "POST" && agentRunCompressionEvaluationRunMatch) {
      return json(res, 201, await executeRunCompressionEvaluationCase(
        decodeURIComponent(agentRunCompressionEvaluationRunMatch[1]),
        decodeURIComponent(agentRunCompressionEvaluationRunMatch[2]),
        await readBody(req)
      ));
    }
    if (req.method === "POST" && agentRunCompressionEvaluationCaseMatch) {
      return json(res, 201, await createRunCompressionEvaluationCase(
        decodeURIComponent(agentRunCompressionEvaluationCaseMatch[1]),
        await readBody(req)
      ));
    }
    const compressionEvaluationSetMatch = pathname.match(/^\/api\/agent\/compression-profiles\/([^/]+)\/versions\/(\d+)\/evaluation-sets$/);
    if (req.method === "POST" && compressionEvaluationSetMatch) {
      return json(res, 201, await executeCompressionEvaluationSet({
        ...(await readBody(req)),
        profileId: decodeURIComponent(compressionEvaluationSetMatch[1]),
        profileVersion: Number(compressionEvaluationSetMatch[2])
      }));
    }
    const compressionProfileDecisionMatch = pathname.match(/^\/api\/agent\/compression-profiles\/([^/]+)\/versions\/(\d+)\/decision$/);
    if (req.method === "POST" && compressionProfileDecisionMatch) {
      return json(res, 201, await decideCompressionProfile(
        decodeURIComponent(compressionProfileDecisionMatch[1]),
        Number(compressionProfileDecisionMatch[2]),
        await readBody(req)
      ));
    }
    const compressionDivergenceMatch = pathname.match(/^\/api\/compression-evaluation-runs\/([^/]+)\/divergence$/);
    if (req.method === "POST" && compressionDivergenceMatch) {
      return json(res, 201, await createCompressionDivergence(
        decodeURIComponent(compressionDivergenceMatch[1]),
        await readBody(req)
      ));
    }
    const compressionGuidelineDecisionMatch = pathname.match(/^\/api\/compression-guideline-candidates\/([^/]+)\/decision$/);
    if (req.method === "POST" && compressionGuidelineDecisionMatch) {
      return json(res, 201, await decideCompressionGuidelineCandidate(
        decodeURIComponent(compressionGuidelineDecisionMatch[1]),
        await readBody(req)
      ));
    }
    const compressionProfileDriftMatch = pathname.match(/^\/api\/agent\/compression-profiles\/([^/]+)\/versions\/(\d+)\/drift-evaluations$/);
    if (req.method === "POST" && compressionProfileDriftMatch) {
      return json(res, 201, await executeCompressionProfileDrift(
        decodeURIComponent(compressionProfileDriftMatch[1]),
        Number(compressionProfileDriftMatch[2]),
        await readBody(req)
      ));
    }
    const compressionProfileRollbackMatch = pathname.match(/^\/api\/agent\/compression-profiles\/([^/]+)\/versions\/(\d+)\/rollback$/);
    if (req.method === "POST" && compressionProfileRollbackMatch) {
      return json(res, 201, await rollbackCompressionProfile(
        decodeURIComponent(compressionProfileRollbackMatch[1]),
        Number(compressionProfileRollbackMatch[2]),
        await readBody(req)
      ));
    }
    const researchStateSnapshotMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/research-state-snapshots$/);
    if (req.method === "POST" && researchStateSnapshotMatch) {
      return json(res, 201, await createRunResearchStateSnapshot(
        decodeURIComponent(researchStateSnapshotMatch[1]),
        await readBody(req)
      ));
    }
    const conversationCompactionMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/conversation-compactions$/);
    if (req.method === "POST" && conversationCompactionMatch) {
      return json(res, 201, await createRunConversationCompactionReceipt(
        decodeURIComponent(conversationCompactionMatch[1]),
        await readBody(req)
      ));
    }
    const observedFailureMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/failure-attributions$/);
    if (req.method === "POST" && observedFailureMatch) {
      return json(res, 201, await recordObservedRunFailure(
        decodeURIComponent(observedFailureMatch[1]),
        await readBody(req)
      ));
    }
    const agentRunContextBranchMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/context-branches$/);
    const agentRunContextCheckpointMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/context-checkpoints$/);
    const agentRunContextProcessEvaluationCaseMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/context-process-evaluation-cases$/);
    const agentRunContextProcessEvaluationRunMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/context-process-evaluation-cases\/([^/]+)\/run$/);
    if (req.method === "POST" && agentRunContextProcessEvaluationRunMatch) {
      return json(res, 201, await executeRunContextProcessEvaluationCase(
        decodeURIComponent(agentRunContextProcessEvaluationRunMatch[1]),
        decodeURIComponent(agentRunContextProcessEvaluationRunMatch[2]),
        await readBody(req)
      ));
    }
    if (req.method === "POST" && agentRunContextProcessEvaluationCaseMatch) {
      return json(res, 201, await createRunContextProcessEvaluationCase(
        decodeURIComponent(agentRunContextProcessEvaluationCaseMatch[1]),
        await readBody(req)
      ));
    }
    if (req.method === "POST" && agentRunContextCheckpointMatch) {
      return json(res, 201, await createRunContextCheckpoint(
        decodeURIComponent(agentRunContextCheckpointMatch[1]),
        await readBody(req)
      ));
    }
    const contextCheckpointResumeMatch = pathname.match(/^\/api\/context-checkpoints\/([^/]+)\/resume$/);
    if (req.method === "POST" && contextCheckpointResumeMatch) {
      return json(res, 200, await resumeRunContextCheckpoint(
        decodeURIComponent(contextCheckpointResumeMatch[1]),
        await readBody(req)
      ));
    }
    if (req.method === "POST" && agentRunContextBranchMatch) {
      return json(res, 201, await createRunContextBranch(
        decodeURIComponent(agentRunContextBranchMatch[1]),
        await readBody(req)
      ));
    }
    const contextBranchReturnMatch = pathname.match(/^\/api\/context-branches\/([^/]+)\/return$/);
    if (req.method === "POST" && contextBranchReturnMatch) {
      return json(res, 200, await returnRunContextBranch(
        decodeURIComponent(contextBranchReturnMatch[1]),
        await readBody(req)
      ));
    }
    const contextBranchFoldMatch = pathname.match(/^\/api\/context-branches\/([^/]+)\/fold$/);
    if (req.method === "POST" && contextBranchFoldMatch) {
      return json(res, 200, await foldRunContextBranch(
        decodeURIComponent(contextBranchFoldMatch[1]),
        await readBody(req)
      ));
    }
    if (req.method === "POST" && agentRunEntropyAuditMatch) {
      const body = await readBody(req);
      return json(res, 201, await recordRunEntropyAudit(decodeURIComponent(agentRunEntropyAuditMatch[1]), body));
    }
    const agentRunInterventionMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/interventions$/);
    if (req.method === "POST" && agentRunInterventionMatch) {
      const body = await readBody(req);
      return json(res, 201, await recordRunHumanIntervention(decodeURIComponent(agentRunInterventionMatch[1]), body));
    }
    const agentRunCompletionMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/completion$/);
    if (req.method === "POST" && agentRunCompletionMatch) {
      const body = await readBody(req);
      return json(res, 200, await recordRunCompletion(decodeURIComponent(agentRunCompletionMatch[1]), body));
    }
    if (req.method === "POST" && pathname === "/api/context-deltas") {
      return json(res, 201, await proposeContextDelta(await readBody(req)));
    }
    const contextDeltasScopeMatch = pathname.match(/^\/api\/context-deltas\/scope\/([^/]+)\/([^/]+)$/);
    if (req.method === "GET" && contextDeltasScopeMatch) {
      return json(res, 200, await getContextDeltaList({ targetScopeType: decodeURIComponent(contextDeltasScopeMatch[1]), targetScopeId: decodeURIComponent(contextDeltasScopeMatch[2]) }));
    }
    const contextDeltaApplyMatch = pathname.match(/^\/api\/context-deltas\/([^/]+)\/apply$/);
    if (req.method === "POST" && contextDeltaApplyMatch) {
      return json(res, 200, await applyContextDelta(decodeURIComponent(contextDeltaApplyMatch[1]), await readBody(req)));
    }
    const contextDeltaConflictMatch=pathname.match(/^\/api\/context-deltas\/([^/]+)\/conflict-evaluation$/);
    if(req.method==="POST"&&contextDeltaConflictMatch)return json(res,201,await evaluateContextDeltaConflict(decodeURIComponent(contextDeltaConflictMatch[1])));
    const contextDeltaCasesMatch=pathname.match(/^\/api\/context-deltas\/([^/]+)\/evaluation-cases$/);
    if(req.method==="POST"&&contextDeltaCasesMatch)return json(res,201,await createDeltaEvaluationCase(decodeURIComponent(contextDeltaCasesMatch[1]),await readBody(req)));
    const contextDeltaCaseRunMatch=pathname.match(/^\/api\/context-deltas\/([^/]+)\/evaluation-cases\/([^/]+)\/run$/);
    if(req.method==="POST"&&contextDeltaCaseRunMatch)return json(res,201,await runDeltaEvaluationCase(decodeURIComponent(contextDeltaCaseRunMatch[1]),decodeURIComponent(contextDeltaCaseRunMatch[2]),await readBody(req)));
    const contextDeltaSetMatch=pathname.match(/^\/api\/context-deltas\/([^/]+)\/evaluation-sets$/);
    if(req.method==="POST"&&contextDeltaSetMatch)return json(res,201,await createDeltaEvaluationSet(decodeURIComponent(contextDeltaSetMatch[1]),await readBody(req)));
    const contextDeltaRollbackMatch=pathname.match(/^\/api\/context-deltas\/([^/]+)\/rollback$/);
    if(req.method==="POST"&&contextDeltaRollbackMatch)return json(res,201,await rollbackDelta(decodeURIComponent(contextDeltaRollbackMatch[1]),await readBody(req)));
    const runContextDeltaEvaluationMatch=pathname.match(/^\/api\/agent-runs\/([^/]+)\/context-delta-evaluations$/);
    if(req.method==="GET"&&runContextDeltaEvaluationMatch)return json(res,200,await getRunContextDeltaEvaluationAudit(decodeURIComponent(runContextDeltaEvaluationMatch[1])));
    const runContextReflectionMatch=pathname.match(/^\/api\/agent-runs\/([^/]+)\/context-reflection$/);
    if(req.method==="POST"&&runContextReflectionMatch)return json(res,201,await triggerRunContextReflection(decodeURIComponent(runContextReflectionMatch[1])));
    const agentRunTeamPlanMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/team-plans$/);
    if (req.method === "POST" && agentRunTeamPlanMatch) {
      return json(res, 201, await createRunTeamPlan(decodeURIComponent(agentRunTeamPlanMatch[1]), await readBody(req)));
    }
    const teamPlanHandoffMatch = pathname.match(/^\/api\/team-plans\/([^/]+)\/handoffs$/);
    if (req.method === "POST" && teamPlanHandoffMatch) {
      return json(res, 201, await createTeamHandoff(decodeURIComponent(teamPlanHandoffMatch[1]), await readBody(req)));
    }
    const teamPlanReturnMatch = pathname.match(/^\/api\/team-plans\/([^/]+)\/returns$/);
    if (req.method === "POST" && teamPlanReturnMatch) {
      return json(res, 201, await createTeamReturn(decodeURIComponent(teamPlanReturnMatch[1]), await readBody(req)));
    }
    const teamPlanExecutionMatch = pathname.match(/^\/api\/team-plans\/([^/]+)\/execute$/);
    if (req.method === "POST" && teamPlanExecutionMatch) {
      return json(res, 200, await executeAgentTeamPlan(decodeURIComponent(teamPlanExecutionMatch[1]), await readBody(req)));
    }
    const teamPlanCancellationMatch = pathname.match(/^\/api\/team-plans\/([^/]+)\/cancel$/);
    if (req.method === "POST" && teamPlanCancellationMatch) {
      return json(res, 200, await cancelAgentTeamPlan(decodeURIComponent(teamPlanCancellationMatch[1]), await readBody(req)));
    }
    const teamTaskRetryMatch = pathname.match(/^\/api\/team-plans\/([^/]+)\/tasks\/([^/]+)\/retry$/);
    if (req.method === "POST" && teamTaskRetryMatch) {
      return json(res, 200, await retryAgentTeamTask(decodeURIComponent(teamTaskRetryMatch[1]), { ...(await readBody(req)), taskKey: decodeURIComponent(teamTaskRetryMatch[2]) }));
    }
    const agentRunExperimentProposalMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/experiment-proposals$/);
    const agentRunExperimentDesignMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/experiment-design$/);
    const agentRunScientificLoopInputsMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/scientific-loop-inputs$/);
    if (req.method === "GET" && agentRunScientificLoopInputsMatch) {
      return json(res, 200, await getRunScientificLoopInputs(decodeURIComponent(agentRunScientificLoopInputsMatch[1])));
    }
    if (req.method === "POST" && agentRunExperimentProposalMatch) {
      return json(res, 201, await createRunExperimentProposal(decodeURIComponent(agentRunExperimentProposalMatch[1]), await readBody(req)));
    }
    if (req.method === "POST" && agentRunExperimentDesignMatch) {
      return json(res, 201, await generateRunExperimentDesign(decodeURIComponent(agentRunExperimentDesignMatch[1]), await readBody(req)));
    }
    const agentRunResultAnalysisMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/result-analyses$/);
    if (req.method === "POST" && agentRunResultAnalysisMatch) {
      return json(res, 201, await createRunResultAnalysis(decodeURIComponent(agentRunResultAnalysisMatch[1]), await readBody(req)));
    }
    const scientificCandidateApprovalMatch = pathname.match(/^\/api\/scientific-candidate-approvals\/([^/]+)\/decision$/);
    if (req.method === "POST" && scientificCandidateApprovalMatch) {
      return json(res, 200, await decideRunScientificCandidateApproval(
        decodeURIComponent(scientificCandidateApprovalMatch[1]),
        await readBody(req)
      ));
    }
    const proposalExperimentResultMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/proposals\/([^/]+)\/result$/);
    if (req.method === "POST" && proposalExperimentResultMatch) {
      return json(res, 200, await submitRunProposalExperimentResult(
        decodeURIComponent(proposalExperimentResultMatch[1]),
        decodeURIComponent(proposalExperimentResultMatch[2]),
        await readBody(req)
      ));
    }
    const analysisNextRunMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/analyses\/([^/]+)\/next-run$/);
    if (req.method === "POST" && analysisNextRunMatch) {
      return json(res, 201, await createNextRunFromAnalysis(
        decodeURIComponent(analysisNextRunMatch[1]),
        decodeURIComponent(analysisNextRunMatch[2]),
        await readBody(req)
      ));
    }
    const agentRunAgenticRetrievalPlanMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/agentic-retrieval\/plans$/);
    if (req.method === "POST" && agentRunAgenticRetrievalPlanMatch) {
      return json(res, 201, await planAgenticRetrieval(decodeURIComponent(agentRunAgenticRetrievalPlanMatch[1]), await readBody(req)));
    }
    const agenticRetrievalPlanExecutionMatch = pathname.match(/^\/api\/agentic-retrieval-plans\/([^/]+)\/execute$/);
    if (req.method === "POST" && agenticRetrievalPlanExecutionMatch) {
      return json(res, 200, await executeAgenticRetrieval(decodeURIComponent(agenticRetrievalPlanExecutionMatch[1]), await readBody(req)));
    }
    const embeddingProfileDecisionMatch = pathname.match(/^\/api\/embedding-profiles\/([^/]+)\/versions\/(\d+)\/decision$/);
    if (req.method === "POST" && embeddingProfileDecisionMatch) {
      return json(
        res,
        200,
        await decideAgentEmbeddingProfile(
          decodeURIComponent(embeddingProfileDecisionMatch[1]),
          Number(embeddingProfileDecisionMatch[2]),
          await readBody(req)
        )
      );
    }

    if (req.method === "GET" && pathname === "/api/agent/provider-health") {
      return json(res, 200, await getAgentProviderHealthStatus());
    }
    if (req.method === "GET" && pathname === "/api/agent/python-worker") {
      return json(res, 200, await getPythonWorkerStatus());
    }
    if (req.method === "GET" && pathname === "/api/agent/paddle-ocr") {
      return json(res, 200, await getPaddleOcrRuntime());
    }
    if (req.method === "POST" && pathname === "/api/agent/paddle-ocr/evaluation-cases") {
      return json(res, 201, await createPaddleOcrEvaluationCase(await readBody(req)));
    }
    const paddleOcrEvaluationRunMatch = pathname.match(/^\/api\/agent\/paddle-ocr\/evaluation-cases\/([^/]+)\/run$/);
    if (req.method === "POST" && paddleOcrEvaluationRunMatch) {
      return json(res, 201, await executePaddleOcrEvaluationCase(decodeURIComponent(paddleOcrEvaluationRunMatch[1]), await readBody(req)));
    }
    if (req.method === "POST" && pathname === "/api/agent/paddle-ocr/evaluation-sets") {
      return json(res, 201, await createPaddleOcrEvaluationSet(await readBody(req)));
    }
    if (req.method === "POST" && pathname === "/api/agent/paddle-ocr/deployment-decisions") {
      return json(res, 201, await decidePaddleOcrDeployment(await readBody(req)));
    }
    const paddleOcrDocumentMatch = pathname.match(/^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/ocr$/);
    if (req.method === "POST" && paddleOcrDocumentMatch) {
      return json(res, 201, await executePaddleOcr(decodeURIComponent(paddleOcrDocumentMatch[1]), decodeURIComponent(paddleOcrDocumentMatch[2]), await readBody(req)));
    }
    const paddleOcrDecisionMatch = pathname.match(/^\/api\/agent\/paddle-ocr\/runs\/([^/]+)\/source-decision$/);
    if (req.method === "POST" && paddleOcrDecisionMatch) {
      return json(res, 201, await decidePaddleOcrSource(decodeURIComponent(paddleOcrDecisionMatch[1]), await readBody(req)));
    }

    const projectRecoverySchedulerMatch = pathname.match(/^\/api\/projects\/([^/]+)\/recovery-scheduler$/);
    if (req.method === "GET" && projectRecoverySchedulerMatch) {
      return json(res, 200, await getRecoverySchedulerStatus(decodeURIComponent(projectRecoverySchedulerMatch[1])));
    }

    const recoveryJobCancelMatch = pathname.match(/^\/api\/projects\/([^/]+)\/recovery-jobs\/([^/]+)\/cancel$/);
    if (req.method === "POST" && recoveryJobCancelMatch) {
      return json(res, 200, await cancelRecoverySchedulerJob(
        decodeURIComponent(recoveryJobCancelMatch[1]),
        decodeURIComponent(recoveryJobCancelMatch[2]),
        await readBody(req)
      ));
    }

    const recoveryJobRequeueMatch = pathname.match(/^\/api\/projects\/([^/]+)\/recovery-jobs\/([^/]+)\/requeue$/);
    if (req.method === "POST" && recoveryJobRequeueMatch) {
      return json(res, 200, await requeueRecoverySchedulerJob(
        decodeURIComponent(recoveryJobRequeueMatch[1]),
        decodeURIComponent(recoveryJobRequeueMatch[2]),
        await readBody(req)
      ));
    }

    const projectRetrievalEvaluationsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/retrieval-evaluations$/);
    if (req.method === "GET" && projectRetrievalEvaluationsMatch) {
      return json(res, 200, await getProjectRetrievalEvaluations(decodeURIComponent(projectRetrievalEvaluationsMatch[1])));
    }
    if (req.method === "POST" && projectRetrievalEvaluationsMatch) {
      return json(res, 201, await createProjectRetrievalEvaluation(
        decodeURIComponent(projectRetrievalEvaluationsMatch[1]),
        await readBody(req)
      ));
    }

    const projectEpisodeEvaluationsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/episode-evaluations$/);
    if (req.method === "GET" && projectEpisodeEvaluationsMatch) {
      return json(res, 200, await getProjectEpisodeEvaluations(
        decodeURIComponent(projectEpisodeEvaluationsMatch[1])
      ));
    }
    const projectEpisodeEvaluationCasesMatch = pathname.match(/^\/api\/projects\/([^/]+)\/episode-evaluation-cases$/);
    if (req.method === "POST" && projectEpisodeEvaluationCasesMatch) {
      return json(res, 201, await createProjectEpisodeEvaluationCase(
        decodeURIComponent(projectEpisodeEvaluationCasesMatch[1]),
        await readBody(req)
      ));
    }
    const episodeEvaluationCaseRunMatch = pathname.match(/^\/api\/episode-evaluation-cases\/([^/]+)\/run$/);
    if (req.method === "POST" && episodeEvaluationCaseRunMatch) {
      return json(res, 201, await executeEpisodeEvaluationCase(
        decodeURIComponent(episodeEvaluationCaseRunMatch[1]),
        await readBody(req)
      ));
    }
    const projectEpisodeEvaluationSetsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/episode-evaluation-sets$/);
    if (req.method === "POST" && projectEpisodeEvaluationSetsMatch) {
      return json(res, 201, await executeProjectEpisodeEvaluationSet(
        decodeURIComponent(projectEpisodeEvaluationSetsMatch[1]),
        await readBody(req)
      ));
    }

    const retrievalEvaluationRunMatch = pathname.match(/^\/api\/retrieval-evaluation-cases\/([^/]+)\/run$/);
    if (req.method === "POST" && retrievalEvaluationRunMatch) {
      return json(res, 200, await rerunRetrievalEvaluation(decodeURIComponent(retrievalEvaluationRunMatch[1])));
    }

    const projectAgentRunsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/agent-runs$/);
    if (req.method === "GET" && projectAgentRunsMatch) {
      return json(
        res,
        200,
        await getProjectAgentRuns(decodeURIComponent(projectAgentRunsMatch[1]))
      );
    }
    if (req.method === "POST" && projectAgentRunsMatch) {
      return json(
        res,
        201,
        await createProjectAgentRun(
          decodeURIComponent(projectAgentRunsMatch[1]),
          await readBody(req)
        )
      );
    }

    const agentRunPlanMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/plan$/);
    const agentRunRequirementDecisionMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/requirements\/([^/]+)\/decision$/);
    if (req.method === "POST" && agentRunRequirementDecisionMatch) {
      return json(res, 200, await decideAgentRunRequirement(
        decodeURIComponent(agentRunRequirementDecisionMatch[1]),
        decodeURIComponent(agentRunRequirementDecisionMatch[2]),
        await readBody(req)
      ));
    }
    if (req.method === "POST" && agentRunPlanMatch) {
      return json(
        res,
        200,
        await planProjectAgentRun(decodeURIComponent(agentRunPlanMatch[1]))
      );
    }

    const agentRunExecuteMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/execute$/);
    if (req.method === "POST" && agentRunExecuteMatch) {
      return json(
        res,
        200,
        await executeAgentRun(decodeURIComponent(agentRunExecuteMatch[1]))
      );
    }

    const agentRunRetrieveMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/retrieve$/);
    if (req.method === "POST" && agentRunRetrieveMatch) {
      return json(
        res,
        200,
        await retrieveAgentRunLiterature(
          decodeURIComponent(agentRunRetrieveMatch[1]),
          await readBody(req)
        )
      );
    }

    const agentRunReactionAuditMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/reaction-input-audit$/);
    if (req.method === "POST" && agentRunReactionAuditMatch) {
      return json(
        res,
        200,
        await auditAgentRunReactionComponents(
          decodeURIComponent(agentRunReactionAuditMatch[1]),
          await readBody(req)
        )
      );
    }

    const agentRunRecoveryMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/recovery$/);
    if (req.method === "POST" && agentRunRecoveryMatch) {
      return json(
        res,
        200,
        await acceptAgentRunRecovery(
          decodeURIComponent(agentRunRecoveryMatch[1]),
          await readBody(req)
        )
      );
    }

    const agentRunEvidenceDraftMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/evidence-draft$/);
    if (req.method === "POST" && agentRunEvidenceDraftMatch) {
      return json(
        res,
        200,
        await createAgentEvidenceDraft(decodeURIComponent(agentRunEvidenceDraftMatch[1]))
      );
    }

    const agentRunResearchDraftsMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/research-drafts$/);
    if (req.method === "POST" && agentRunResearchDraftsMatch) {
      return json(
        res,
        200,
        await createAgentResearchDrafts(decodeURIComponent(agentRunResearchDraftsMatch[1]))
      );
    }

    const agentRunPromotionMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/promote-records$/);
    if (req.method === "POST" && agentRunPromotionMatch) {
      return json(
        res,
        200,
        await promoteAgentResearchDrafts(
          decodeURIComponent(agentRunPromotionMatch[1]),
          await readBody(req)
        )
      );
    }

    const agentRunResearcherStructureMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/researcher-reaction-structure$/);
    if (req.method === "POST" && agentRunResearcherStructureMatch) {
      return json(
        res,
        200,
        await confirmAgentResearcherReactionStructure(
          decodeURIComponent(agentRunResearcherStructureMatch[1]),
          await readBody(req)
        )
      );
    }

    const agentRunSecurityMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/security$/);
    if (req.method === "GET" && agentRunSecurityMatch) {
      return json(
        res,
        200,
        await getAgentRunSecurityBoundary(decodeURIComponent(agentRunSecurityMatch[1]))
      );
    }

    const agentRunMemoryMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/memory$/);
    if (req.method === "GET" && agentRunMemoryMatch) {
      return json(
        res,
        200,
        await getAgentRunMemory(decodeURIComponent(agentRunMemoryMatch[1]), {
          agentId: url.searchParams.get("agentId") || null,
          roleId: url.searchParams.get("roleId") || null,
          informationCutoff: url.searchParams.get("informationCutoff") || null,
          limit: url.searchParams.get("limit") || null
        })
      );
    }
    const agentRunMemoryCandidateMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/memory-candidates$/);
    if (req.method === "POST" && agentRunMemoryCandidateMatch) {
      return json(
        res,
        201,
        await createAgentRunMemoryCandidate(decodeURIComponent(agentRunMemoryCandidateMatch[1]), await readBody(req))
      );
    }
    const agentRunMemoryManifestsMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/memory-manifests$/);
    if (req.method === "POST" && agentRunMemoryManifestsMatch) {
      return json(
        res,
        201,
        await createAgentRunMemoryManifest(decodeURIComponent(agentRunMemoryManifestsMatch[1]), await readBody(req))
      );
    }
    const agentRunMemoryRelationsMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/memory-relations$/);
    if (req.method === "POST" && agentRunMemoryRelationsMatch) {
      return json(
        res,
        201,
        await createAgentRunMemoryRelation(decodeURIComponent(agentRunMemoryRelationsMatch[1]), await readBody(req))
      );
    }
    const agentMemoryManifestDecisionMatch = pathname.match(/^\/api\/memory-manifests\/([^/]+)\/decision$/);
    if (req.method === "POST" && agentMemoryManifestDecisionMatch) {
      return json(
        res,
        200,
        await decideAgentRunMemoryManifest(decodeURIComponent(agentMemoryManifestDecisionMatch[1]), await readBody(req))
      );
    }
    const agentRunMemoryGrantMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/memory-grants$/);
    if (req.method === "POST" && agentRunMemoryGrantMatch) {
      return json(
        res,
        201,
        await grantAgentRunMemoryAccess(decodeURIComponent(agentRunMemoryGrantMatch[1]), await readBody(req))
      );
    }
    const agentMemoryPromotionMatch = pathname.match(/^\/api\/agent-memories\/([^/]+)\/promote$/);
    if (req.method === "POST" && agentMemoryPromotionMatch) {
      return json(
        res,
        201,
        await promoteAgentMemory(decodeURIComponent(agentMemoryPromotionMatch[1]), await readBody(req))
      );
    }
    const agentMemoryVerificationMatch = pathname.match(/^\/api\/agent-memories\/([^/]+)\/verify$/);
    if (req.method === "POST" && agentMemoryVerificationMatch) {
      return json(res, 201, await verifyAgentMemory(decodeURIComponent(agentMemoryVerificationMatch[1]), await readBody(req)));
    }
    const agentMemoryLifecycleMatch = pathname.match(/^\/api\/agent-memories\/([^/]+)\/lifecycle$/);
    if (req.method === "POST" && agentMemoryLifecycleMatch) {
      return json(
        res,
        200,
        await transitionAgentMemory(decodeURIComponent(agentMemoryLifecycleMatch[1]), await readBody(req))
      );
    }
    if (req.method === "GET" && pathname === "/api/agent/user-preferences") {
      return json(res, 200, await getUserPreferenceMemory());
    }
    if (req.method === "POST" && pathname === "/api/agent/user-preferences") {
      return json(res, 201, await rememberUserPreferenceMemory(await readBody(req)));
    }
    const userPreferenceRevisionMatch = pathname.match(/^\/api\/agent\/user-preferences\/([^/]+)\/revise$/);
    if (req.method === "POST" && userPreferenceRevisionMatch) {
      return json(res, 201, await reviseUserPreferenceMemory(decodeURIComponent(userPreferenceRevisionMatch[1]), await readBody(req)));
    }
    const userPreferenceForgetMatch = pathname.match(/^\/api\/agent\/user-preferences\/([^/]+)\/forget$/);
    if (req.method === "POST" && userPreferenceForgetMatch) {
      return json(res, 201, await forgetUserPreferenceMemory(decodeURIComponent(userPreferenceForgetMatch[1]), await readBody(req)));
    }

    const agentRunCancelMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/cancel$/);
    if (req.method === "POST" && agentRunCancelMatch) {
      return json(
        res,
        200,
        await cancelProjectAgentRun(
          decodeURIComponent(agentRunCancelMatch[1]),
          await readBody(req)
        )
      );
    }

    const agentRunKillSwitchMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)\/kill-switch$/);
    if (req.method === "POST" && agentRunKillSwitchMatch) {
      return json(
        res,
        200,
        await activateAgentRunKillSwitch(
          decodeURIComponent(agentRunKillSwitchMatch[1]),
          await readBody(req)
        )
      );
    }

    const agentRunMatch = pathname.match(/^\/api\/agent-runs\/([^/]+)$/);
    if (req.method === "GET" && agentRunMatch) {
      return json(
        res,
        200,
        await getAgentRunDetail(decodeURIComponent(agentRunMatch[1]))
      );
    }

    const approvalDecisionMatch = pathname.match(
      /^\/api\/approval-requests\/([^/]+)\/decision$/
    );
    if (req.method === "POST" && approvalDecisionMatch) {
      return json(
        res,
        200,
        await decideAgentApproval(
          decodeURIComponent(approvalDecisionMatch[1]),
          await readBody(req)
        )
      );
    }

    if (req.method === "POST" && pathname === "/api/system/storage/open") {
      return json(res, 200, await openLocalStorageFolder(await readBody(req)));
    }

    if (req.method === "POST" && pathname === "/api/system/storage/check") {
      return json(res, 200, await checkLiteratureStorage());
    }

    if (req.method === "GET" && pathname === "/api/projects") {
      return json(res, 200, await getResearchProjects());
    }

    if (req.method === "GET" && pathname === "/api/programs") {
      return json(res, 200, await getResearchPrograms());
    }

    if (req.method === "POST" && pathname === "/api/programs") {
      return json(res, 201, await createResearchProgram(await readBody(req)));
    }

    const programLandscapeMatch = pathname.match(/^\/api\/programs\/([^/]+)\/landscape$/);
    if (req.method === "GET" && programLandscapeMatch) {
      return json(
        res,
        200,
        await getResearchProgramLandscape(decodeURIComponent(programLandscapeMatch[1]))
      );
    }

    const programGraphLandscapeMatch = pathname.match(/^\/api\/programs\/([^/]+)\/graph-landscape-summaries$/);
    if (req.method === "GET" && programGraphLandscapeMatch) {
      return json(res, 200, await getProgramGraphLandscape(decodeURIComponent(programGraphLandscapeMatch[1])));
    }
    if (req.method === "POST" && programGraphLandscapeMatch) {
      return json(res, 201, await createProgramGraphLandscape(decodeURIComponent(programGraphLandscapeMatch[1]), await readBody(req)));
    }
    const programGraphLandscapeDecisionMatch = pathname.match(/^\/api\/program-graph-landscape-summaries\/([^/]+)\/decision$/);
    if (req.method === "POST" && programGraphLandscapeDecisionMatch) {
      return json(res, 200, await decideProgramGraphLandscape(decodeURIComponent(programGraphLandscapeDecisionMatch[1]), await readBody(req)));
    }

    const programExperienceMatch = pathname.match(/^\/api\/programs\/([^/]+)\/experience$/);
    if (req.method === "GET" && programExperienceMatch) {
      return json(res, 200, await listProgramExperience(decodeURIComponent(programExperienceMatch[1])));
    }
    const programExperienceCandidateMatch = pathname.match(/^\/api\/programs\/([^/]+)\/experience\/candidates$/);
    if (req.method === "POST" && programExperienceCandidateMatch) {
      const body = await readBody(req);
      return json(res, 201, await createProgramExperienceCandidate({ ...body, programId: decodeURIComponent(programExperienceCandidateMatch[1]) }));
    }
    const programExperienceActivationMatch = pathname.match(/^\/api\/program-experience\/([^/]+)\/activate$/);
    if (req.method === "POST" && programExperienceActivationMatch) {
      return json(res, 200, await activateProgramExperience(decodeURIComponent(programExperienceActivationMatch[1]), await readBody(req)));
    }
    const programExperiencePrivacyMatch=pathname.match(/^\/api\/program-experience\/([^/]+)\/privacy-audit$/);if(req.method==="POST"&&programExperiencePrivacyMatch)return json(res,201,await auditProgramExperiencePrivacy(decodeURIComponent(programExperiencePrivacyMatch[1])));
    const programExperienceCasesMatch=pathname.match(/^\/api\/program-experience\/([^/]+)\/evaluation-cases$/);if(req.method==="POST"&&programExperienceCasesMatch)return json(res,201,await createProgramExperienceEvaluationCase(decodeURIComponent(programExperienceCasesMatch[1]),await readBody(req)));
    const programExperienceCaseRunMatch=pathname.match(/^\/api\/program-experience\/([^/]+)\/evaluation-cases\/([^/]+)\/run$/);if(req.method==="POST"&&programExperienceCaseRunMatch)return json(res,201,await runProgramExperienceCase(decodeURIComponent(programExperienceCaseRunMatch[1]),decodeURIComponent(programExperienceCaseRunMatch[2]),await readBody(req)));
    const programExperienceSetMatch=pathname.match(/^\/api\/program-experience\/([^/]+)\/evaluation-sets$/);if(req.method==="POST"&&programExperienceSetMatch)return json(res,201,await createProgramExperienceEvaluationSet(decodeURIComponent(programExperienceSetMatch[1]),await readBody(req)));
    const programExperienceRollbackMatch=pathname.match(/^\/api\/program-experience\/([^/]+)\/rollback$/);if(req.method==="POST"&&programExperienceRollbackMatch)return json(res,201,await rollbackProgramExperience(decodeURIComponent(programExperienceRollbackMatch[1]),await readBody(req)));
    const playbookCandidateMatch = pathname.match(/^\/api\/playbook-items\/candidates$/);
    if (req.method === "POST" && playbookCandidateMatch) {
      return json(res, 201, await createPlaybookCandidate(await readBody(req)));
    }
    const playbookEventMatch = pathname.match(/^\/api\/playbook-items\/([^/]+)\/events$/);
    if (req.method === "POST" && playbookEventMatch) {
      return json(res, 200, await recordPlaybookFeedback(decodeURIComponent(playbookEventMatch[1]), await readBody(req)));
    }

    const programLandscapeClaimsMatch = pathname.match(
      /^\/api\/programs\/([^/]+)\/landscape\/claims$/
    );
    if (req.method === "POST" && programLandscapeClaimsMatch) {
      return json(
        res,
        201,
        await addResearchLandscapeClaim(
          decodeURIComponent(programLandscapeClaimsMatch[1]),
          await readBody(req)
        )
      );
    }

    const programLandscapeClaimRetireMatch = pathname.match(
      /^\/api\/programs\/([^/]+)\/landscape\/claims\/([^/]+)\/retire$/
    );
    if (req.method === "POST" && programLandscapeClaimRetireMatch) {
      return json(
        res,
        200,
        await retireResearchLandscapeClaim(
          decodeURIComponent(programLandscapeClaimRetireMatch[1]),
          decodeURIComponent(programLandscapeClaimRetireMatch[2])
        )
      );
    }

    const programLandscapeClaimMatch = pathname.match(
      /^\/api\/programs\/([^/]+)\/landscape\/claims\/([^/]+)$/
    );
    if (req.method === "PATCH" && programLandscapeClaimMatch) {
      return json(
        res,
        200,
        await updateResearchLandscapeClaim(
          decodeURIComponent(programLandscapeClaimMatch[1]),
          decodeURIComponent(programLandscapeClaimMatch[2]),
          await readBody(req)
        )
      );
    }
    if (req.method === "DELETE" && programLandscapeClaimMatch) {
      return json(
        res,
        200,
        await permanentlyDeleteResearchLandscapeClaim(
          decodeURIComponent(programLandscapeClaimMatch[1]),
          decodeURIComponent(programLandscapeClaimMatch[2])
        )
      );
    }

    const programOpportunitiesMatch = pathname.match(
      /^\/api\/programs\/([^/]+)\/opportunities$/
    );
    if (req.method === "POST" && programOpportunitiesMatch) {
      return json(
        res,
        201,
        await addResearchOpportunity(
          decodeURIComponent(programOpportunitiesMatch[1]),
          await readBody(req)
        )
      );
    }

    const opportunityMatch = pathname.match(
      /^\/api\/programs\/([^/]+)\/opportunities\/([^/]+)$/
    );
    if (req.method === "PATCH" && opportunityMatch) {
      return json(
        res,
        200,
        await updateResearchOpportunity(
          decodeURIComponent(opportunityMatch[1]),
          decodeURIComponent(opportunityMatch[2]),
          await readBody(req)
        )
      );
    }
    if (req.method === "DELETE" && opportunityMatch) {
      return json(
        res,
        200,
        await permanentlyDeleteResearchOpportunity(
          decodeURIComponent(opportunityMatch[1]),
          decodeURIComponent(opportunityMatch[2])
        )
      );
    }

    const opportunityStatusMatch = pathname.match(
      /^\/api\/programs\/([^/]+)\/opportunities\/([^/]+)\/status$/
    );
    if (req.method === "POST" && opportunityStatusMatch) {
      return json(
        res,
        200,
        await updateResearchOpportunityStatus(
          decodeURIComponent(opportunityStatusMatch[1]),
          decodeURIComponent(opportunityStatusMatch[2]),
          await readBody(req)
        )
      );
    }

    const opportunityPromotionMatch = pathname.match(
      /^\/api\/programs\/([^/]+)\/opportunities\/([^/]+)\/promote$/
    );
    if (req.method === "POST" && opportunityPromotionMatch) {
      return json(
        res,
        201,
        await promoteOpportunityToProject(
          decodeURIComponent(opportunityPromotionMatch[1]),
          decodeURIComponent(opportunityPromotionMatch[2]),
          await readBody(req)
        )
      );
    }

    const programArchiveMatch = pathname.match(/^\/api\/programs\/([^/]+)\/archive$/);
    if (req.method === "POST" && programArchiveMatch) {
      return json(
        res,
        200,
        await archiveResearchProgram(decodeURIComponent(programArchiveMatch[1]))
      );
    }

    const programRestoreMatch = pathname.match(/^\/api\/programs\/([^/]+)\/restore$/);
    if (req.method === "POST" && programRestoreMatch) {
      return json(
        res,
        200,
        await restoreResearchProgram(decodeURIComponent(programRestoreMatch[1]))
      );
    }

    const programMatch = pathname.match(/^\/api\/programs\/([^/]+)$/);
    if (req.method === "DELETE" && programMatch) {
      return json(
        res,
        200,
        await permanentlyDeleteResearchProgram(
          decodeURIComponent(programMatch[1]),
          await readBody(req)
        )
      );
    }

    if (req.method === "POST" && pathname === "/api/projects") {
      return json(res, 201, await createResearchProject(await readBody(req)));
    }

    const projectConversationMatch = pathname.match(/^\/api\/projects\/([^/]+)\/conversation$/);
    if (req.method === "GET" && projectConversationMatch) {
      return json(res, 200, await getProjectConversationState(decodeURIComponent(projectConversationMatch[1])));
    }
    const projectConversationRequestMatch = pathname.match(/^\/api\/projects\/([^/]+)\/conversation\/requests$/);
    if (req.method === "POST" && projectConversationRequestMatch) {
      return json(res, 201, await submitProjectConversationRequest(decodeURIComponent(projectConversationRequestMatch[1]), await readBody(req)));
    }
    const projectConversationMessageMatch = pathname.match(/^\/api\/projects\/([^/]+)\/conversation\/messages$/);
    if (req.method === "POST" && projectConversationMessageMatch) {
      return json(res, 201, await submitConversationSupervisorMessage(decodeURIComponent(projectConversationMessageMatch[1]), await readBody(req)));
    }
    if (req.method === "GET" && pathname === "/api/agent/conversation-supervisor") {
      return json(res, 200, await getConversationSupervisorRuntime());
    }
    if (req.method === "POST" && pathname === "/api/agent/conversation-supervisor/cases/register") {
      return json(res, 201, { cases: await registerCanonicalConversationSupervisorCases(await readBody(req)) });
    }
    const conversationSupervisorCaseRunMatch = pathname.match(/^\/api\/agent\/conversation-supervisor\/cases\/([^/]+)\/run$/);
    if (req.method === "POST" && conversationSupervisorCaseRunMatch) {
      return json(res, 201, await executeConversationSupervisorCase(decodeURIComponent(conversationSupervisorCaseRunMatch[1]), await readBody(req)));
    }
    if (req.method === "POST" && pathname === "/api/agent/conversation-supervisor/sets") {
      return json(res, 201, await aggregateConversationSupervisorSet(await readBody(req)));
    }
    if (req.method === "POST" && pathname === "/api/agent/conversation-supervisor/deployment") {
      return json(res, 201, await decideConversationSupervisorDeployment(await readBody(req)));
    }
    const conversationBriefApprovalMatch = pathname.match(/^\/api\/conversation-intakes\/([^/]+)\/approve-brief$/);
    if (req.method === "POST" && conversationBriefApprovalMatch) {
      return json(res, 201, await approveConversationBrief(decodeURIComponent(conversationBriefApprovalMatch[1]), await readBody(req)));
    }
    const conversationPlanDiscoveryMatch = pathname.match(/^\/api\/conversation-intakes\/([^/]+)\/plan-discovery$/);
    if (req.method === "POST" && conversationPlanDiscoveryMatch) {
      return json(res, 200, await decideConversationPlanAndDiscovery(decodeURIComponent(conversationPlanDiscoveryMatch[1]), await readBody(req)));
    }
    const conversationLocalRetrievalMatch = pathname.match(/^\/api\/conversation-intakes\/([^/]+)\/local-retrieval$/);
    if (req.method === "POST" && conversationLocalRetrievalMatch) {
      return json(res, 200, await continueConversationLocalRetrieval(decodeURIComponent(conversationLocalRetrievalMatch[1]), await readBody(req)));
    }
    const conversationWorkflowAdvanceMatch = pathname.match(/^\/api\/conversation-intakes\/([^/]+)\/advance$/);
    if (req.method === "POST" && conversationWorkflowAdvanceMatch) {
      return json(res, 200, await advanceConversationWorkflow(decodeURIComponent(conversationWorkflowAdvanceMatch[1]), await readBody(req)));
    }
    const conversationAutopilotResumeMatch = pathname.match(/^\/api\/conversation-intakes\/([^/]+)\/autopilot-resume$/);
    if (req.method === "POST" && conversationAutopilotResumeMatch) return json(res, 200, await resumeConversationAutopilot(decodeURIComponent(conversationAutopilotResumeMatch[1]), await readBody(req)));

    const literatureDenseRuntimeMatch = pathname.match(/^\/api\/projects\/([^/]+)\/literature-dense$/);
    if (req.method === "GET" && literatureDenseRuntimeMatch) return json(res, 200, await getLiteratureDenseRuntime(decodeURIComponent(literatureDenseRuntimeMatch[1])));
    const literatureDenseProfileMatch = pathname.match(/^\/api\/projects\/([^/]+)\/literature-dense\/profiles\/register$/);
    if (req.method === "POST" && literatureDenseProfileMatch) return json(res, 201, await registerConfiguredLiteratureEmbeddingProfile(await readBody(req)));
    const literatureDenseBuildMatch = pathname.match(/^\/api\/projects\/([^/]+)\/literature-dense\/embeddings\/build$/);
    if (req.method === "POST" && literatureDenseBuildMatch) return json(res, 201, await buildProjectLiteratureEmbeddings(decodeURIComponent(literatureDenseBuildMatch[1]), await readBody(req)));
    const literatureDenseCaseMatch = pathname.match(/^\/api\/projects\/([^/]+)\/literature-dense\/cases$/);
    if (req.method === "POST" && literatureDenseCaseMatch) return json(res, 201, await createProjectLiteratureDenseCase(decodeURIComponent(literatureDenseCaseMatch[1]), await readBody(req)));
    const literatureDenseCaseRunMatch = pathname.match(/^\/api\/literature-dense\/cases\/([^/]+)\/run$/);
    if (req.method === "POST" && literatureDenseCaseRunMatch) return json(res, 201, await runLiteratureDenseCase(decodeURIComponent(literatureDenseCaseRunMatch[1]), await readBody(req)));
    const literatureDenseSetMatch = pathname.match(/^\/api\/projects\/([^/]+)\/literature-dense\/sets$/);
    if (req.method === "POST" && literatureDenseSetMatch) return json(res, 201, await createProjectLiteratureDenseSet(decodeURIComponent(literatureDenseSetMatch[1]), await readBody(req)));
    const literatureDenseIndexBuildMatch = pathname.match(/^\/api\/projects\/([^/]+)\/literature-dense\/index-builds$/);
    if (req.method === "POST" && literatureDenseIndexBuildMatch) return json(res, 201, await buildLiteratureDenseIndex(decodeURIComponent(literatureDenseIndexBuildMatch[1]), await readBody(req)));
    const literatureDenseParityMatch = pathname.match(/^\/api\/literature-dense\/index-builds\/([^/]+)\/parity$/);
    if (req.method === "POST" && literatureDenseParityMatch) return json(res, 201, await evaluateLiteratureDenseIndexParity(decodeURIComponent(literatureDenseParityMatch[1]), await readBody(req)));
    const literatureDenseDeploymentMatch = pathname.match(/^\/api\/projects\/([^/]+)\/literature-dense\/deployment$/);
    if (req.method === "POST" && literatureDenseDeploymentMatch) return json(res, 201, await decideLiteratureDenseDeployment(decodeURIComponent(literatureDenseDeploymentMatch[1]), await readBody(req)));
    if (req.method === "GET" && pathname === "/api/agent/web-research") return json(res, 200, await getWebResearchRuntime());
    if (req.method === "POST" && pathname === "/api/agent/web-research/profiles") return json(res, 201, await registerWebResearchProfile(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/agent/web-research/cases") return json(res, 201, await createWebResearchEvaluationCase(await readBody(req)));
    const webResearchCaseRunMatch = pathname.match(/^\/api\/agent\/web-research\/cases\/([^/]+)\/run$/);
    if (req.method === "POST" && webResearchCaseRunMatch) return json(res, 201, await runWebResearchEvaluationCase(decodeURIComponent(webResearchCaseRunMatch[1]), await readBody(req)));
    if (req.method === "POST" && pathname === "/api/agent/web-research/sets") return json(res, 201, await createWebResearchEvaluationSet(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/agent/web-research/deployment") return json(res, 201, await decideWebResearchDeployment(await readBody(req)));

    const researchBriefMatch = pathname.match(/^\/api\/projects\/([^/]+)\/research-brief$/);
    if (req.method === "GET" && researchBriefMatch) {
      return json(
        res,
        200,
        await getProjectResearchBrief(decodeURIComponent(researchBriefMatch[1]))
      );
    }
    if (req.method === "POST" && researchBriefMatch) {
      return json(
        res,
        201,
        await saveProjectResearchBrief(
          decodeURIComponent(researchBriefMatch[1]),
          await readBody(req)
        )
      );
    }

    const projectConnectionsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/connections$/);
    if (req.method === "GET" && projectConnectionsMatch) {
      return json(
        res,
        200,
        await getResearchProjectConnections(decodeURIComponent(projectConnectionsMatch[1]))
      );
    }
    if (req.method === "POST" && projectConnectionsMatch) {
      return json(
        res,
        201,
        await addResearchProjectRelation(
          decodeURIComponent(projectConnectionsMatch[1]),
          await readBody(req)
        )
      );
    }

    const projectRelationEndMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/connections\/([^/]+)\/end$/
    );
    if (req.method === "POST" && projectRelationEndMatch) {
      return json(
        res,
        200,
        await endResearchProjectRelation(
          decodeURIComponent(projectRelationEndMatch[1]),
          decodeURIComponent(projectRelationEndMatch[2]),
          await readBody(req)
        )
      );
    }

    const projectKnowledgeReturnsMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/knowledge-returns$/
    );
    if (req.method === "POST" && projectKnowledgeReturnsMatch) {
      return json(
        res,
        201,
        await returnProjectKnowledgeToProgram(
          decodeURIComponent(projectKnowledgeReturnsMatch[1]),
          await readBody(req)
        )
      );
    }

    const archiveMatch = pathname.match(/^\/api\/projects\/([^/]+)\/archive$/);
    if (req.method === "POST" && archiveMatch) {
      return json(
        res,
        200,
        await archiveResearchProject(decodeURIComponent(archiveMatch[1]))
      );
    }

    const restoreMatch = pathname.match(/^\/api\/projects\/([^/]+)\/restore$/);
    if (req.method === "POST" && restoreMatch) {
      return json(
        res,
        200,
        await restoreResearchProject(decodeURIComponent(restoreMatch[1]))
      );
    }

    const projectMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
    if (req.method === "DELETE" && projectMatch) {
      return json(
        res,
        200,
        await permanentlyDeleteResearchProject(
          decodeURIComponent(projectMatch[1]),
          await readBody(req)
        )
      );
    }

    if (req.method === "POST" && pathname === "/api/reset") {
      return json(res, 200, await resetResearchState(selectedProjectId()));
    }

    if (req.method === "POST" && pathname === "/api/candidates/generate") {
      return json(res, 200, await generateExperimentCandidates(selectedProjectId()));
    }

    const evidenceMatch = pathname.match(/^\/api\/projects\/([^/]+)\/evidence$/);
    if (req.method === "POST" && evidenceMatch) {
      return json(
        res,
        201,
        await addProjectEvidence(
          decodeURIComponent(evidenceMatch[1]),
          await readBody(req)
        )
      );
    }

    const evidenceRecordMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/evidence\/([^/]+)$/
    );
    if (req.method === "DELETE" && evidenceRecordMatch) {
      return json(
        res,
        200,
        await permanentlyDeleteProjectEvidence(
          decodeURIComponent(evidenceRecordMatch[1]),
          decodeURIComponent(evidenceRecordMatch[2]),
          await readBody(req)
        )
      );
    }

    const literatureCollectionMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/literature$/
    );
    if (req.method === "GET" && literatureCollectionMatch) {
      return json(
        res,
        200,
        await getProjectLiterature(decodeURIComponent(literatureCollectionMatch[1]))
      );
    }
    if (req.method === "POST" && literatureCollectionMatch) {
      const contentType = String(req.headers["content-type"] || "").split(";", 1)[0];
      if (contentType !== "application/pdf") {
        throw new ContractValidationError("contentType must be application/pdf", "contentType");
      }
      return json(
        res,
        201,
        await ingestLiteratureDocument(
          decodeURIComponent(literatureCollectionMatch[1]),
          {
            title: url.searchParams.get("title"),
            doi: url.searchParams.get("doi"),
            originalFilename: url.searchParams.get("filename")
          },
          await readBinaryBody(req, MAX_PDF_SIZE)
        )
      );
    }

    const literatureFileMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/file$/
    );
    if (req.method === "GET" && literatureFileMatch) {
      const file = await getProjectLiteratureFile(
        decodeURIComponent(literatureFileMatch[1]),
        decodeURIComponent(literatureFileMatch[2])
      );
      return pdf(res, file.document, file.contents);
    }

    const literaturePageMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/pages\/(\d+)$/
    );
    if (req.method === "GET" && literaturePageMatch) {
      return json(
        res,
        200,
        await getProjectLiteraturePage(
          decodeURIComponent(literaturePageMatch[1]),
          decodeURIComponent(literaturePageMatch[2]),
          Number(literaturePageMatch[3])
        )
      );
    }

    const literatureSearchMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/search$/
    );
    if (req.method === "GET" && literatureSearchMatch) {
      return json(
        res,
        200,
        await searchProjectLiterature(
          decodeURIComponent(literatureSearchMatch[1]),
          decodeURIComponent(literatureSearchMatch[2]),
          url.searchParams.get("q")
        )
      );
    }

    const literatureEvidenceMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/evidence$/
    );
    if (req.method === "POST" && literatureEvidenceMatch) {
      return json(
        res,
        201,
        await createProjectLiteratureEvidence(
          decodeURIComponent(literatureEvidenceMatch[1]),
          decodeURIComponent(literatureEvidenceMatch[2]),
          await readBody(req)
        )
      );
    }

    const literatureLinkMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/link$/
    );
    if (req.method === "POST" && literatureLinkMatch) {
      return json(
        res,
        200,
        await linkProgramLiteratureToProject(
          decodeURIComponent(literatureLinkMatch[1]),
          decodeURIComponent(literatureLinkMatch[2])
        )
      );
    }
    if (req.method === "DELETE" && literatureLinkMatch) {
      return json(
        res,
        200,
        await unlinkProgramLiteratureFromProject(
          decodeURIComponent(literatureLinkMatch[1]),
          decodeURIComponent(literatureLinkMatch[2])
        )
      );
    }

    const literatureArchiveMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/archive$/
    );
    if (req.method === "POST" && literatureArchiveMatch) {
      return json(
        res,
        200,
        await archiveProjectLiteratureDocument(
          decodeURIComponent(literatureArchiveMatch[1]),
          decodeURIComponent(literatureArchiveMatch[2])
        )
      );
    }

    const literatureRestoreMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/restore$/
    );
    if (req.method === "POST" && literatureRestoreMatch) {
      return json(
        res,
        200,
        await restoreProjectLiteratureDocument(
          decodeURIComponent(literatureRestoreMatch[1]),
          decodeURIComponent(literatureRestoreMatch[2])
        )
      );
    }

    const literatureReprocessMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/reprocess$/
    );
    if (req.method === "POST" && literatureReprocessMatch) {
      return json(
        res,
        200,
        await reprocessProjectLiteratureDocument(
          decodeURIComponent(literatureReprocessMatch[1]),
          decodeURIComponent(literatureReprocessMatch[2])
        )
      );
    }

    const literatureDocumentMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/literature\/([^/]+)$/
    );
    if (req.method === "DELETE" && literatureDocumentMatch) {
      return json(
        res,
        200,
        await permanentlyDeleteProjectLiteratureDocument(
          decodeURIComponent(literatureDocumentMatch[1]),
          decodeURIComponent(literatureDocumentMatch[2]),
          await readBody(req)
        )
      );
    }
    if (req.method === "GET" && literatureDocumentMatch) {
      return json(
        res,
        200,
        await getProjectLiteratureDocument(
          decodeURIComponent(literatureDocumentMatch[1]),
          decodeURIComponent(literatureDocumentMatch[2])
        )
      );
    }

    const reactionExportMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/reactions\/export\.csv$/
    );
    if (req.method === "GET" && reactionExportMatch) {
      const exported = await exportProjectReactions(
        decodeURIComponent(reactionExportMatch[1])
      );
      return csv(res, exported.filename, exported.csv);
    }

    const modelingDatasetExportMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/modeling-datasets\/([^/]+)\/export\.csv$/
    );
    if (req.method === "GET" && modelingDatasetExportMatch) {
      const exported = await exportProjectModelingDataset(
        decodeURIComponent(modelingDatasetExportMatch[1]),
        decodeURIComponent(modelingDatasetExportMatch[2])
      );
      return csv(res, exported.filename, exported.csv);
    }

    const modelingDatasetPreviewMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/modeling-datasets\/preview$/
    );
    if (req.method === "POST" && modelingDatasetPreviewMatch) {
      return json(
        res,
        200,
        await previewProjectModelingDataset(
          decodeURIComponent(modelingDatasetPreviewMatch[1]),
          await readBody(req)
        )
      );
    }

    const modelingDatasetsMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/modeling-datasets$/
    );
    if (req.method === "GET" && modelingDatasetsMatch) {
      return json(
        res,
        200,
        await getProjectModelingDatasetSnapshots(
          decodeURIComponent(modelingDatasetsMatch[1])
        )
      );
    }
    if (req.method === "POST" && modelingDatasetsMatch) {
      return json(
        res,
        201,
        await addProjectModelingDatasetSnapshot(
          decodeURIComponent(modelingDatasetsMatch[1]),
          await readBody(req)
        )
      );
    }

    const modelingDatasetMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/modeling-datasets\/([^/]+)$/
    );
    if (req.method === "GET" && modelingDatasetMatch) {
      return json(
        res,
        200,
        await getProjectModelingDatasetSnapshot(
          decodeURIComponent(modelingDatasetMatch[1]),
          decodeURIComponent(modelingDatasetMatch[2])
        )
      );
    }

    const reactionsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/reactions$/);
    if (req.method === "POST" && reactionsMatch) {
      return json(
        res,
        201,
        await addProjectReaction(
          decodeURIComponent(reactionsMatch[1]),
          await readBody(req)
        )
      );
    }

    const reactionMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/reactions\/([^/]+)$/
    );
    if (req.method === "PATCH" && reactionMatch) {
      return json(
        res,
        200,
        await reviseProjectReaction(
          decodeURIComponent(reactionMatch[1]),
          decodeURIComponent(reactionMatch[2]),
          await readBody(req)
        )
      );
    }

    const reactionEncodingMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/reactions\/encode$/
    );
    if (req.method === "POST" && reactionEncodingMatch) {
      return json(
        res,
        200,
        await encodeExistingProjectReactions(
          decodeURIComponent(reactionEncodingMatch[1])
        )
      );
    }

    const hypothesesMatch = pathname.match(/^\/api\/projects\/([^/]+)\/hypotheses$/);
    if (req.method === "POST" && hypothesesMatch) {
      return json(
        res,
        201,
        await addProjectHypothesis(
          decodeURIComponent(hypothesesMatch[1]),
          await readBody(req)
        )
      );
    }

    const baselineReadinessMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/modeling-datasets\/([^/]+)\/baseline-readiness$/
    );
    if (req.method === "GET" && baselineReadinessMatch) {
      return json(
        res,
        200,
        await getProjectBaselineModelReadiness(
          decodeURIComponent(baselineReadinessMatch[1]),
          decodeURIComponent(baselineReadinessMatch[2])
        )
      );
    }

    const baselineModelRunsMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/baseline-model-runs$/
    );
    if (req.method === "GET" && baselineModelRunsMatch) {
      return json(
        res,
        200,
        await getProjectBaselineModelRuns(
          decodeURIComponent(baselineModelRunsMatch[1])
        )
      );
    }
    if (req.method === "POST" && baselineModelRunsMatch) {
      return json(
        res,
        201,
        await addProjectBaselineModelRun(
          decodeURIComponent(baselineModelRunsMatch[1]),
          await readBody(req)
        )
      );
    }

    const baselineModelRunMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/baseline-model-runs\/([^/]+)$/
    );
    if (req.method === "GET" && baselineModelRunMatch) {
      return json(
        res,
        200,
        await getProjectBaselineModelRun(
          decodeURIComponent(baselineModelRunMatch[1]),
          decodeURIComponent(baselineModelRunMatch[2])
        )
      );
    }

    const hypothesisHistoryMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/hypotheses\/([^/]+)\/history$/
    );
    if (req.method === "GET" && hypothesisHistoryMatch) {
      return json(
        res,
        200,
        await getProjectHypothesisHistory(
          decodeURIComponent(hypothesisHistoryMatch[1]),
          decodeURIComponent(hypothesisHistoryMatch[2])
        )
      );
    }

    const hypothesisEvidenceMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/hypotheses\/([^/]+)\/evidence$/
    );
    if (req.method === "POST" && hypothesisEvidenceMatch) {
      return json(
        res,
        201,
        await addHypothesisEvidenceLink(
          decodeURIComponent(hypothesisEvidenceMatch[1]),
          decodeURIComponent(hypothesisEvidenceMatch[2]),
          await readBody(req)
        )
      );
    }

    const hypothesisMatch = pathname.match(
      /^\/api\/projects\/([^/]+)\/hypotheses\/([^/]+)$/
    );
    if (req.method === "PATCH" && hypothesisMatch) {
      return json(
        res,
        200,
        await reviseProjectHypothesis(
          decodeURIComponent(hypothesisMatch[1]),
          decodeURIComponent(hypothesisMatch[2]),
          await readBody(req)
        )
      );
    }

    const auditMatch = pathname.match(/^\/api\/projects\/([^/]+)\/audit$/);
    if (req.method === "GET" && auditMatch) {
      return json(
        res,
        200,
        await getProjectAuditEvents(decodeURIComponent(auditMatch[1]))
      );
    }

    const approveMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/approve$/);
    if (req.method === "POST" && approveMatch) {
      return json(
        res,
        200,
        await approveExperimentCandidate(
          selectedProjectId(),
          decodeURIComponent(approveMatch[1])
        )
      );
    }

    const rejectMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/reject$/);
    if (req.method === "POST" && rejectMatch) {
      const payload = await readBody(req);
      return json(
        res,
        200,
        await deferExperimentCandidate(
          selectedProjectId(),
          decodeURIComponent(rejectMatch[1]),
          payload.reason
        )
      );
    }

    const resultMatch = pathname.match(/^\/api\/experiments\/([^/]+)\/result$/);
    if (req.method === "POST" && resultMatch) {
      return json(
        res,
        200,
        await submitExperimentResultWithAgentBridge(
          selectedProjectId(),
          decodeURIComponent(resultMatch[1]),
          await readBody(req)
        )
      );
    }

    return json(res, 404, { error: "API endpoint not found" });
  } catch (error) {
    const status = error instanceof ContractValidationError
      || error instanceof AgentContractValidationError
      || error instanceof WorkerContractValidationError
      ? 422
      : [
          "EVIDENCE_REFERENCED",
          "LANDSCAPE_CLAIM_REFERENCED",
          "OPPORTUNITY_REFERENCED",
          "MODELING_DATASET_EMPTY",
          "BASELINE_ML_NOT_READY",
          "EXPERIMENT_RESULT_CONFLICT",
          "AGENT_RUN_CONFLICT",
          "ILLEGAL_WORKFLOW_TRANSITION",
          "MODEL_ADAPTER_DISABLED",
          "MEMORY_SECRET_LIKE_CONTENT",
          "SKILL_DISCOVERY_LOOP_DETECTED",
          "PYTHON_WORKER_NOT_READY",
          "PYTHON_WORKER_DISABLED",
          "PYTHON_WORKER_ISOLATION_UNVERIFIED",
          "WORKER_INVOCATION_DUPLICATE",
          "MEMORY_LIFECYCLE_TERMINAL",
          "MEMORY_MANIFEST_DECIDED",
          "MEMORY_MANIFEST_DECISION_REQUIRED",
          "MEMORY_MANIFEST_CANCELLED",
          "MEMORY_MANIFEST_STALE",
          "MEMORY_RELATIONSHIP_HARD_LIMIT",
          "MEMORY_RELATIONSHIP_REQUIRED",
          "EMBEDDING_PROFILE_DECIDED",
          "EMBEDDING_PROFILE_IDEMPOTENCY_CONFLICT",
          "EMBEDDING_PROFILE_STALE",
          "EMBEDDING_PROFILE_EVALUATION_REQUIRED",
          "EMBEDDING_PROFILE_NOT_APPROVED",
          "EMBEDDING_EVALUATION_DISABLED",
          "EMBEDDING_EVALUATION_RUN_NOT_READY",
          "EMBEDDING_EVALUATION_PROFILE_INVALID",
          "EMBEDDING_EVALUATION_PROVIDER_INVALID",
          "EMBEDDING_EVALUATION_IDEMPOTENCY_CONFLICT",
          "EMBEDDING_EVALUATION_CASE_SCOPE_MISMATCH",
          "EMBEDDING_EVALUATION_CASE_RETIRED",
          "GRAPH_RUN_NOT_READY",
          "Graph node provenance confirmation is incomplete",
          "Graph edge provenance confirmation is incomplete",
          "AGENTIC_RETRIEVAL_RUN_NOT_READY",
          "AGENTIC_RETRIEVAL_PLAN_STALE",
          "AGENTIC_RETRIEVAL_IDEMPOTENCY_CONFLICT",
          "AGENTIC_RETRIEVAL_EXECUTION_ADAPTER_NOT_CONNECTED",
          "AGENTIC_CHANNEL_ADAPTER_NOT_CONNECTED",
          "AGENTIC_RETRIEVAL_SECRET_BLOCKED",
          "PLAYBOOK_SECRET_LIKE_CONTENT",
          "PROGRAM_EXPERIENCE_PRIVACY_BLOCKED",
          "PROGRAM_EXPERIENCE_RESEARCHER_CONFIRMATION_REQUIRED",
          "CANDIDATE_SECRET_LIKE_CONTENT",
          "CANDIDATE_REVISION_FIELD_FORBIDDEN",
          "CANDIDATE_FINDING_CONFIRMATION_REQUIRED",
          "ENTROPY_AUDIT_IDEMPOTENCY_CONFLICT",
          "HUMAN_INTERVENTION_IDEMPOTENCY_CONFLICT",
          "CONTEXT_DELTA_RESEARCHER_CONFIRMATION_REQUIRED",
          "TEAM_RUN_NOT_READY"
        ].includes(error.code)
        ? 409
      : error.code === "LITERATURE_SOURCE_MISSING"
        ? 410
      : [
          "Research project not found",
          "Research Brief not found",
          "Research program not found",
          "Hypothesis not found",
          "Landscape claim not found",
          "Research opportunity not found",
          "Project relationship not found",
          "Related project not found",
          "Evidence record not found",
          "Modeling dataset snapshot not found",
          "Baseline model run not found",
          "Literature document not found",
          "Literature page not found",
          "Agent Run not found",
          "Approval Request not found",
          "Approved Research Brief version not found",
          "Retrieval Evaluation Case not found",
          "Failure Attribution not found",
          "Memory item not found",
          "Embedding Profile not found",
          "Embedding Profile Evaluation not found",
          "Embedding Evaluation Case not found",
          "Agentic Retrieval Plan not found",
          "Graph start Node is not visible in the current scope",
          "Graph edge endpoint not found"
        ].includes(error.message)
        ? 404
        : error.message === "Request body is too large"
          ? 413
        : 400;
    return json(res, status, {
      error: error.message,
      field: error.field,
      details: error.details
    });
  }
}

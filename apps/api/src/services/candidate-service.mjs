import crypto from "node:crypto";
import {
  buildCriticalTaskPlanReplacement,
  buildCriticalEvidenceDraftReplacement,
  buildEvidenceDraftReplanReplacement,
  buildSourceGroundedEvidenceRegeneration,
  buildCriticalStructuredExtractionReplacement,
  buildStructuredExtractionReplanReplacement,
  buildSourceGroundedStructuredRegeneration,
  buildSourceSupportedHypothesisRegeneration,
  buildCriticalExperimentProposalReplacement,
  buildExperimentProposalReplanReplacement,
  buildSourceSupportedExperimentProposalRegeneration,
  buildCriticalResultAnalysisReplacement,
  buildResultAnalysisReplanReplacement,
  buildSourceSupportedResultAnalysisRegeneration,
  buildCriticalHypothesisDraftReplacement,
  buildHypothesisDraftReplanReplacement,
  buildSourceGroundedCandidateRegeneration,
  buildCandidateReplan,
  buildTaskPlanCandidateReplacement,
  CANDIDATE_REGENERATION_VERIFIER_VERSION,
  CANDIDATE_REGENERATOR_VERSION,
  CANDIDATE_REPLAN_GENERATION_VERIFIER_VERSION,
  CANDIDATE_REPLAN_GENERATOR_VERSION,
  CANDIDATE_CRITICAL_GENERATOR_VERSION,
  CANDIDATE_CRITICAL_VERIFIER_VERSION,
  CANDIDATE_EVIDENCE_CRITICAL_GENERATOR_VERSION,
  CANDIDATE_EVIDENCE_CRITICAL_VERIFIER_VERSION,
  CANDIDATE_EVIDENCE_REPLAN_GENERATOR_VERSION,
  CANDIDATE_EVIDENCE_REPLAN_VERIFIER_VERSION,
  CANDIDATE_EVIDENCE_REGENERATOR_VERSION,
  CANDIDATE_EVIDENCE_REGENERATION_VERIFIER_VERSION,
  CANDIDATE_STRUCTURED_CRITICAL_GENERATOR_VERSION,
  CANDIDATE_STRUCTURED_CRITICAL_VERIFIER_VERSION,
  CANDIDATE_STRUCTURED_REPLAN_GENERATOR_VERSION,
  CANDIDATE_STRUCTURED_REPLAN_VERIFIER_VERSION,
  CANDIDATE_STRUCTURED_REGENERATOR_VERSION,
  CANDIDATE_STRUCTURED_REGENERATION_VERIFIER_VERSION,
  CANDIDATE_HYPOTHESIS_CRITICAL_GENERATOR_VERSION,
  CANDIDATE_HYPOTHESIS_CRITICAL_VERIFIER_VERSION,
  CANDIDATE_HYPOTHESIS_REPLAN_GENERATOR_VERSION,
  CANDIDATE_HYPOTHESIS_REPLAN_VERIFIER_VERSION,
  CANDIDATE_HYPOTHESIS_REGENERATOR_VERSION,
  CANDIDATE_HYPOTHESIS_REGENERATION_VERIFIER_VERSION,
  CANDIDATE_PROPOSAL_CRITICAL_GENERATOR_VERSION,
  CANDIDATE_PROPOSAL_CRITICAL_VERIFIER_VERSION,
  CANDIDATE_PROPOSAL_REPLAN_GENERATOR_VERSION,
  CANDIDATE_PROPOSAL_REPLAN_VERIFIER_VERSION,
  CANDIDATE_PROPOSAL_REGENERATOR_VERSION,
  CANDIDATE_PROPOSAL_REGENERATION_VERIFIER_VERSION,
  CANDIDATE_RESULT_ANALYSIS_CRITICAL_GENERATOR_VERSION,
  CANDIDATE_RESULT_ANALYSIS_CRITICAL_VERIFIER_VERSION,
  CANDIDATE_RESULT_ANALYSIS_REPLAN_GENERATOR_VERSION,
  CANDIDATE_RESULT_ANALYSIS_REPLAN_VERIFIER_VERSION,
  CANDIDATE_RESULT_ANALYSIS_REGENERATOR_VERSION,
  CANDIDATE_RESULT_ANALYSIS_REGENERATION_VERIFIER_VERSION,
  detectCandidateNoProgress,
  routeCandidateVerification,
  scanForSensitiveData,
  verifyCandidateReplan,
  verifyCriticalTaskPlanReplacement,
  verifyCriticalEvidenceDraftReplacement,
  verifyEvidenceDraftReplanReplacement,
  verifySourceGroundedEvidenceRegeneration,
  verifyCriticalStructuredExtractionReplacement,
  verifyStructuredExtractionReplanReplacement,
  verifySourceGroundedStructuredRegeneration,
  verifyCriticalHypothesisDraftReplacement,
  verifyHypothesisDraftReplanReplacement,
  verifySourceSupportedHypothesisRegeneration,
  verifyCriticalExperimentProposalReplacement,
  verifyExperimentProposalReplanReplacement,
  verifySourceSupportedExperimentProposalRegeneration,
  verifyCriticalResultAnalysisReplacement,
  verifyResultAnalysisReplanReplacement,
  verifySourceSupportedResultAnalysisRegeneration,
  verifyTaskPlanCandidateReplacement,
  verifySourceGroundedCandidateRegeneration
} from "@auto-r/agent";
import {
  validateCandidateCreateInput,
  validateCandidateCriticalGenerationInput,
  validateCandidateFindingCloseInput,
  validateCandidateRegenerationActionInput,
  validateCandidateReplanActionInput,
  validateCandidateReplanDecisionInput,
  validateCandidateReplanGenerationInput,
  validateCandidateRetrievalActionInput,
  validateCandidateRevisionInput,
  validateCandidateVerificationInput,
  validateExperimentProposalDesignInput
} from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  closeAgentCandidateFinding,
  createAgentCandidate,
  getAgentCandidate,
  recordAgentCandidateFinding,
  listRunAgentCandidates
} from "../repositories/agent-candidate-repository.mjs";
import {
  createCandidateActionRecord,
  createCandidateCriticalGenerationVersionRecord,
  completeCandidateRegenerationActionRecord,
  completeCandidateCriticalGenerationActionRecord,
  completeCandidateResearcherReviewActionRecord,
  completeCandidateRetrievalActionRecord,
  createCandidateRegenerationVersionRecord,
  createCandidateReplanReturnRecord,
  createCandidateReplanGenerationVersionRecord,
  completeCandidateReplanGenerationActionRecord,
  decideCandidateReplanReturnRecord,
  executeCandidateRevisionActionRecord,
  failCandidateRetrievalActionRecord,
  getCandidateAction,
  getCandidateActionByFindingId,
  startCandidateRetrievalActionRecord
} from "../repositories/candidate-action-repository.mjs";
import { retrieveLiteratureForAgentRun } from "./agent-execution-service.mjs";
import { getResearchBrief } from "../repositories/research-brief-repository.mjs";
import { getCandidateGeneratorRegistryStatus, routeCandidateGeneratorForAction } from "../repositories/candidate-generator-repository.mjs";
import { readLiteratureSourceSpan } from "./literature-service.mjs";
import { loadState } from "../repositories/research-state-repository.mjs";

const stableHash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
const allowedFields = Object.freeze({
  "task-plan": ["stages", "dependencies", "stopConditions"],
  finding: ["summary", "claims", "unknowns"],
  "structured-extraction": ["components", "conditions", "unknowns"],
  "evidence-draft": ["title", "summary", "limitations", "sourceCitations"],
  "hypothesis-draft": ["statement", "confidence", "variables", "limitations"],
  "experiment-proposal": ["variables", "conditions", "controls", "expectedOutcome", "analysisMethod"],
  "result-analysis": ["observedOutcome", "hypothesisImpact", "limitations"],
  review: ["summary", "findings", "recommendedRoute"]
});

async function requireCandidateGeneratorRoute({ action, candidate, requiredInputTypes, expectedProfileId, expectedGeneratorVersion, expectedVerifierVersion, idempotencyKey, dependencies }) {
  const routeGenerator = dependencies.routeGenerator || routeCandidateGeneratorForAction;
  const decision = await routeGenerator(action.id, { candidate, artifactType: candidate.artifactType, requiredInputTypes, idempotencyKey });
  if (decision.status !== "selected" || decision.fallbackAllowed !== false || decision.selectedProfileId !== expectedProfileId || decision.selectedProfile?.generatorVersion !== expectedGeneratorVersion || decision.selectedProfile?.verifierVersion !== expectedVerifierVersion || decision.selectedProfile?.profileHash !== decision.selectedProfileHash) {
    const error = new Error("No exact evaluated Candidate Generator Adapter is available");
    error.code = "CANDIDATE_GENERATOR_NOT_AVAILABLE";
    error.details = { routingDecisionId: decision.id, reasonCodes: decision.reasonCodes };
    throw error;
  }
  return decision;
}

export async function getCandidateGeneratorStatus() {
  return getCandidateGeneratorRegistryStatus();
}

async function loadVerifiedCandidateSourceRecords(projectId, candidate, dependencies = {}) {
  const readSourceSpan = dependencies.readSourceSpan || readLiteratureSourceSpan;
  const records = [];
  for (const sourceSpanId of candidate.currentVersion?.sourceSpanIds || []) {
    const match = String(sourceSpanId).match(/^(.*):p(\d+)$/);
    if (!match) throw new Error("Candidate Source Span ID is invalid");
    const result = await readSourceSpan(projectId, match[1], Number(match[2]));
    const span = result.sourceSpan;
    const citation = (candidate.currentVersion.content.sourceCitations || []).find((item) => item.sourceSpanId === sourceSpanId);
    const quote = String(citation?.quote || "").trim();
    if (!quote || !String(span.textContent || "").includes(quote)) throw new Error("Candidate citation is not an exact Source quote");
    records.push({ sourceSpanId, documentId: span.documentId, documentTitle: span.documentTitle, pageNumber: span.pageNumber, quote, textContent: span.textContent });
  }
  if (!records.length) throw new Error("Candidate requires at least one exact Source Span");
  return records;
}

function resolveCriticalResultAnalysisInputs(detail, researchState) {
  const matches = [];
  for (const proposalCandidate of detail.candidates.filter((item) => item.artifactType === "experiment-proposal" && item.currentVersion)) {
    const proposalApproval = detail.scientificCandidateApprovals.find((approval) => approval.candidateId === proposalCandidate.id && approval.candidateVersionId === proposalCandidate.currentVersion.id && approval.approvalType === "experiment-proposal" && approval.status === "approved" && approval.researcherConfirmed === true);
    if (!proposalApproval) continue;
    for (const proposalExperimentLink of detail.proposalExperimentLinks.filter((link) => link.proposalCandidateId === proposalCandidate.id && link.proposalCandidateVersionId === proposalCandidate.currentVersion.id && link.proposalHash === proposalCandidate.currentVersion.content?.proposalHash)) {
      const experimentResult = (researchState.experimentResults || []).find((result) => result.experimentId === proposalExperimentLink.experimentId && result.researcherConfirmed === true);
      const reactionRecord = experimentResult ? (researchState.reactions || []).find((reaction) => reaction.id === experimentResult.reactionId) : null;
      if (experimentResult && reactionRecord) matches.push({ proposalCandidate, proposalApproval, proposalExperimentLink, experimentResult, reactionRecord });
    }
  }
  if (matches.length !== 1) throw new Error("Critical Result Analysis requires one unique approved Proposal and formal Result chain");
  return matches[0];
}

export async function createRunCandidate(payload, dependencies = {}) {
  const input = (dependencies.validateCreate || validateCandidateCreateInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(input.runId);
  if (detail.run.projectId !== input.projectId || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)) throw new Error("Candidate Run/Project binding is invalid");
  return (dependencies.createCandidate || createAgentCandidate)({ ...input, createdByAgentId: input.createdByAgentId });
}

export async function listRunCandidates(runId) {
  return { candidates: await listRunAgentCandidates(runId) };
}

export async function verifyRunCandidate(candidateId, payload, dependencies = {}) {
  const input = (dependencies.validateVerify || validateCandidateVerificationInput)(payload);
  const candidate = await (dependencies.getCandidate || getAgentCandidate)(candidateId);
  const version = candidate.versions.find((item) => item.id === input.candidateVersionId);
  if (!version) throw new Error("Candidate Verification must target an existing Candidate Version");
  const dlp = scanForSensitiveData({ findings: input.findings, reason: input.reason });
  if (!dlp.safe) throw new Error("Candidate Verification contains secret-like data");
  const revisionBudget = { maxMinorFixes: 1, maxReplans: 1, maxRegenerations: 1, maxRetrievals: 2 };
  const usedBudget = {
    minorFixes: candidate.findings.filter((finding) => finding.route === "revise").length,
    replans: candidate.findings.filter((finding) => finding.route === "replan").length,
    regenerations: candidate.findings.filter((finding) => finding.route === "regenerate").length,
    retrievals: candidate.findings.filter((finding) => finding.route === "retrieve").length
  };
  let routing = routeCandidateVerification({ candidateVersion: version, classification: input.classification, findings: input.findings, revisionBudget, usedBudget });
  const findingHash = stableHash(input.findings);
  const previousMatching = [...candidate.findings].reverse().find((finding) => finding.candidateVersionId !== version.id && finding.findingHash === findingHash);
  if (previousMatching) {
    const progress = detectCandidateNoProgress({ previousFindingIds: [previousMatching.findingHash], currentFindingIds: [findingHash], changedFields: version.changedFields, attemptNumber: 2, maxAttempts: 2 });
    if (progress.noProgress) routing = { ...routing, route: "block", status: "blocked", budgetExhausted: true, reasonCode: progress.reasonCode };
  }
  const recordFinding = dependencies.recordFinding || recordAgentCandidateFinding;
  const recorded = await recordFinding({
    candidateId,
    candidateVersionId: version.id,
    classification: input.classification,
    route: routing.route,
    findings: input.findings,
    findingHash,
    reason: input.reason,
    createdBy: "verifier-auditor",
    idempotencyKey: input.idempotencyKey
  });
  const createAction = dependencies.createAction || createCandidateActionRecord;
  const allowed = routing.route === "revise" ? (allowedFields[candidate.artifactType] || []) : [];
  const budgetLimit = routing.budgetKey === "minorFixes" ? revisionBudget.maxMinorFixes
    : routing.budgetKey === "replans" ? revisionBudget.maxReplans
      : routing.budgetKey === "regenerations" ? revisionBudget.maxRegenerations
        : routing.budgetKey === "retrievals" ? revisionBudget.maxRetrievals : 0;
  const actionDefinition = {
    candidateId,
    candidateVersionId: version.id,
    findingId: recorded.finding.id,
    runId: candidate.runId,
    projectId: candidate.projectId,
    route: routing.route,
    allowedFields: allowed,
    budget: { budgetKey: routing.budgetKey, limit: budgetLimit, usedBudget: routing.usedBudget, exhausted: routing.budgetExhausted },
    attemptNumber: routing.budgetKey ? Number(routing.usedBudget[routing.budgetKey] || 0) : 0,
    reasonCode: routing.reasonCode,
    reason: input.reason
  };
  const actionResult = await createAction({ ...actionDefinition, requestHash: stableHash(actionDefinition), idempotencyKey: `${input.idempotencyKey}:action` });
  return { ...recorded, action: actionResult.action, routing };
}

export async function reviseRunCandidate(candidateId, payload, dependencies = {}) {
  const input = (dependencies.validateRevision || validateCandidateRevisionInput)(payload);
  const action = await (dependencies.getAction || getCandidateAction)(input.candidateActionId);
  if (action.candidateId !== candidateId || action.candidateVersionId !== input.candidateVersionId) throw new Error("Candidate revision Action binding is invalid");
  return (dependencies.executeAction || executeCandidateRevisionActionRecord)(action.id, {
    expectedCandidateVersionId: input.candidateVersionId,
    content: input.content,
    sourceSpanIds: input.sourceSpanIds,
    changedFields: input.changedFields,
    changeReason: input.changeReason,
    idempotencyKey: input.idempotencyKey,
    researcherConfirmed: true
  });
}

export async function executeRunCandidateRevisionAction(actionId, payload, dependencies = {}) {
  const action = await (dependencies.getAction || getCandidateAction)(actionId);
  return reviseRunCandidate(action.candidateId, { ...payload, candidateActionId: actionId }, { ...dependencies, getAction: async () => action });
}

export async function executeRunCandidateRetrievalAction(actionId, payload, dependencies = {}) {
  const input = (dependencies.validateRetrieval || validateCandidateRetrievalActionInput)(payload);
  const dlp = scanForSensitiveData({ query: input.query, reason: input.reason });
  if (!dlp.safe) throw new Error("Candidate retrieval Action contains secret-like data");
  const getAction = dependencies.getAction || getCandidateAction;
  const action = await getAction(actionId);
  if (action.route !== "retrieve" || action.candidateVersionId !== input.candidateVersionId) throw new Error("Candidate retrieval Action binding is invalid");
  const queryHash = stableHash(input.query);
  const executionRequest = {
    actionId,
    candidateVersionId: input.candidateVersionId,
    expectedRunStateVersion: input.expectedRunStateVersion,
    queryHash,
    maxResults: input.maxResults,
    modelAssist: input.modelAssist
  };
  const executionRequestHash = stableHash(executionRequest);
  const startAction = dependencies.startAction || startCandidateRetrievalActionRecord;
  const started = await startAction(actionId, {
    expectedCandidateVersionId: input.candidateVersionId,
    expectedRunStateVersion: input.expectedRunStateVersion,
    queryHash,
    executionRequestHash,
    reason: input.reason,
    idempotencyKey: input.idempotencyKey,
    researcherConfirmed: true
  });
  if (!started.created) {
    if (started.action.retrievalReturn) return { ...await (dependencies.getRun || getAgentRun)(action.runId), candidateAction: started.action, candidateRetrievalReturn: started.action.retrievalReturn, replayed: true };
    throw new Error("Candidate retrieval Action is already running");
  }
  const executeRetrieval = dependencies.executeRetrieval || retrieveLiteratureForAgentRun;
  const failAction = dependencies.failAction || failCandidateRetrievalActionRecord;
  try {
    const detail = await executeRetrieval(action.runId, { query: input.query, maxResults: input.maxResults, modelAssist: input.modelAssist }, {
      candidateAction: { ...action, queryHash, executionRequestHash }
    });
    const step = [...(detail.steps || [])].reverse().find((item) => item.inputRefs?.includes(action.id));
    const artifact = step ? [...(detail.artifacts || [])].reverse().find((item) => item.stepId === step.id && item.content?.candidateAction?.actionId === action.id) : null;
    const approval = artifact ? (detail.approvals || []).find((item) => item.artifactId === artifact.id) : null;
    const contextManifest = step ? [...(detail.contextManifests || [])].reverse().find((item) => item.stepId === step.id && item.context?.candidateAction?.actionId === action.id) : null;
    const verificationReport = artifact ? (detail.verificationReports || []).find((item) => item.artifactId === artifact.id && item.stepId === step?.id) : null;
    if (detail.run.status !== "waiting-for-researcher" || !step || step.status !== "completed" || !artifact || !approval || !contextManifest || !verificationReport) {
      const latestFailure = detail.failureAttributions?.at(-1);
      const failed = await failAction(actionId, {
        executionRequestHash,
        errorCode: latestFailure?.reasonCodes?.[0] || `RUN_${String(detail.run.status).toUpperCase().replaceAll("-", "_")}`,
        errorHash: stableHash({ runStatus: detail.run.status, stepId: step?.id || null, failureId: latestFailure?.id || null }),
        reason: "Candidate retrieval Action did not produce a reviewable draft Return.",
        idempotencyKey: `${input.idempotencyKey}:failed`
      });
      return { ...detail, candidateAction: failed.action, candidateRetrievalReturn: null, replayed: false };
    }
    const toolInvocationIds = (detail.toolInvocations || []).filter((item) => item.stepId === step.id && item.status === "completed").map((item) => item.id);
    const sourceSpanIds = [...new Set((artifact.content.sourceSpans || []).map((span) => `${span.documentId}:p${span.pageNumber}`))].sort();
    const completeAction = dependencies.completeAction || completeCandidateRetrievalActionRecord;
    const completed = await completeAction(actionId, {
      executionRequestHash,
      stepId: step.id,
      artifactId: artifact.id,
      approvalId: approval.id,
      contextManifestId: contextManifest.id,
      verificationReportId: verificationReport.id,
      toolInvocationIds,
      sourceSpanIds,
      queryHash,
      modelAssisted: input.modelAssist,
      reason: input.reason,
      idempotencyKey: `${input.idempotencyKey}:return`,
      researcherConfirmed: true
    });
    return { ...detail, candidateAction: completed.action, candidateRetrievalReturn: completed.retrievalReturn, replayed: false };
  } catch (error) {
    await failAction(actionId, {
      executionRequestHash,
      errorCode: error.code || "CANDIDATE_RETRIEVAL_FAILED",
      errorHash: stableHash({ name: error.name, code: error.code || null, message: error.message }),
      reason: "Candidate retrieval Action failed safely.",
      idempotencyKey: `${input.idempotencyKey}:failed`
    }).catch(() => {});
    throw error;
  }
}

export async function executeRunCandidateRegenerationAction(actionId, payload, dependencies = {}) {
  const input = (dependencies.validateRegeneration || validateCandidateRegenerationActionInput)(payload);
  const getAction = dependencies.getAction || getCandidateAction;
  const action = await getAction(actionId);
  if (action.regenerationReturn) return { ...await (dependencies.getRun || getAgentRun)(action.runId), candidateAction: action, candidateRegenerationReturn: action.regenerationReturn, replayed: true };
  if (action.route !== "retrieve" || action.status !== "awaiting-researcher" || !action.retrievalReturn || action.candidateVersionId !== input.candidateVersionId || action.retrievalReturn.returnHash !== input.expectedRetrievalReturnHash) throw new Error("Candidate regeneration Action binding is invalid");
  const detail = await (dependencies.getRun || getAgentRun)(action.runId);
  if (detail.run.stateVersion !== input.expectedRunStateVersion) throw new Error("Candidate regeneration Run state is stale");
  const candidate = detail.candidates.find((item) => item.id === action.candidateId);
  const retrievalArtifact = detail.artifacts.find((item) => item.id === action.retrievalReturn.artifactId);
  if (!candidate || !retrievalArtifact) throw new Error("Candidate regeneration source records are unavailable");
  const parentVersion = candidate.versions.find((version) => version.id === action.candidateVersionId);
  if (!parentVersion) throw new Error("Candidate regeneration parent Version is unavailable");
  const parentCandidate = { ...candidate, currentVersion: parentVersion };
  const evidenceArtifact = candidate.artifactType === "hypothesis-draft"
    ? detail.artifacts.find((artifact) => artifact.id === parentVersion.content?.evidenceDraftArtifactId && artifact.artifactType === "evidence-draft" && artifact.status === "approved")
    : null;
  let proposalDesign = null;
  let formalHypothesis = null;
  let analysisInputs = null;
  if (candidate.artifactType === "experiment-proposal") {
    proposalDesign = (dependencies.validateProposalDesign || validateExperimentProposalDesignInput)({ ...(payload.proposalDesign || {}), researcherConfirmed: true });
    if (!scanForSensitiveData(proposalDesign).safe) throw new Error("Experiment Proposal regeneration design contains secret-like data");
    const researchState = await (dependencies.loadState || loadState)(detail.run.projectId);
    formalHypothesis = (researchState.hypotheses || []).find((hypothesis) => hypothesis.id === proposalDesign.hypothesisId && hypothesis.status !== "retired") || null;
  }
  if (candidate.artifactType === "result-analysis") {
    const researchState = await (dependencies.loadState || loadState)(detail.run.projectId);
    analysisInputs = (dependencies.resolveAnalysisInputs || resolveCriticalResultAnalysisInputs)(detail, researchState);
  }
  const adapter = candidate.artifactType === "finding" ? {
    profileId: "source-grounded-finding-regenerator",
    requiredInputTypes: ["approved-retrieval-return", "candidate-version", "finding"],
    generatorVersion: CANDIDATE_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_REGENERATION_VERIFIER_VERSION,
    build: buildSourceGroundedCandidateRegeneration,
    verify: verifySourceGroundedCandidateRegeneration
  } : candidate.artifactType === "evidence-draft" ? {
    profileId: "source-grounded-evidence-draft-regenerator",
    requiredInputTypes: ["approved-retrieval-return", "candidate-version", "finding"],
    generatorVersion: CANDIDATE_EVIDENCE_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_EVIDENCE_REGENERATION_VERIFIER_VERSION,
    build: buildSourceGroundedEvidenceRegeneration,
    verify: verifySourceGroundedEvidenceRegeneration
  } : candidate.artifactType === "structured-extraction" ? {
    profileId: "source-grounded-structured-extraction-regenerator",
    requiredInputTypes: ["approved-retrieval-return", "candidate-version", "finding"],
    generatorVersion: CANDIDATE_STRUCTURED_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_STRUCTURED_REGENERATION_VERIFIER_VERSION,
    build: buildSourceGroundedStructuredRegeneration,
    verify: verifySourceGroundedStructuredRegeneration
  } : candidate.artifactType === "hypothesis-draft" ? {
    profileId: "source-supported-hypothesis-draft-regenerator",
    requiredInputTypes: ["approved-evidence-draft", "approved-retrieval-return", "candidate-version", "finding"],
    generatorVersion: CANDIDATE_HYPOTHESIS_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_HYPOTHESIS_REGENERATION_VERIFIER_VERSION,
    build: buildSourceSupportedHypothesisRegeneration,
    verify: verifySourceSupportedHypothesisRegeneration
  } : candidate.artifactType === "experiment-proposal" ? {
    profileId: "source-supported-experiment-proposal-regenerator",
    requiredInputTypes: ["active-formal-hypothesis", "approved-retrieval-return", "candidate-version", "finding", "researcher-confirmed-experiment-design"],
    generatorVersion: CANDIDATE_PROPOSAL_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_PROPOSAL_REGENERATION_VERIFIER_VERSION,
    build: buildSourceSupportedExperimentProposalRegeneration,
    verify: verifySourceSupportedExperimentProposalRegeneration
  } : candidate.artifactType === "result-analysis" ? {
    profileId: "source-supported-result-analysis-regenerator",
    requiredInputTypes: ["approved-experiment-proposal", "approved-retrieval-return", "candidate-version", "finding", "proposal-experiment-link", "researcher-confirmed-formal-result"],
    generatorVersion: CANDIDATE_RESULT_ANALYSIS_REGENERATOR_VERSION,
    verifierVersion: CANDIDATE_RESULT_ANALYSIS_REGENERATION_VERIFIER_VERSION,
    build: buildSourceSupportedResultAnalysisRegeneration,
    verify: verifySourceSupportedResultAnalysisRegeneration
  } : null;
  if (!adapter) {
    await requireCandidateGeneratorRoute({ action, candidate: parentCandidate, requiredInputTypes: [], expectedProfileId: "unsupported", expectedGeneratorVersion: "unsupported", expectedVerifierVersion: "unsupported", idempotencyKey: `${input.idempotencyKey}:generator-route`, dependencies });
    throw new Error("Candidate regeneration artifact type is unsupported");
  }
  if (candidate.artifactType === "hypothesis-draft" && !evidenceArtifact) throw new Error("Hypothesis regeneration approved Evidence Draft is unavailable");
  if (candidate.artifactType === "experiment-proposal" && !formalHypothesis) throw new Error("Experiment Proposal regeneration active formal Hypothesis is unavailable");
  if (candidate.artifactType === "result-analysis" && !analysisInputs) throw new Error("Result Analysis regeneration authoritative inputs are unavailable");
  const generatorRouting = await requireCandidateGeneratorRoute({ action, candidate: parentCandidate, requiredInputTypes: adapter.requiredInputTypes, expectedProfileId: adapter.profileId, expectedGeneratorVersion: adapter.generatorVersion, expectedVerifierVersion: adapter.verifierVersion, idempotencyKey: `${input.idempotencyKey}:generator-route`, dependencies });
  const buildGeneration = dependencies.buildGeneration || adapter.build;
  const generation = await buildGeneration({ action, candidate: parentCandidate, retrievalReturn: action.retrievalReturn, retrievalArtifact, run: detail.run, evidenceArtifact, formalHypothesis, design: proposalDesign, analysisInputs });
  const verifyGeneration = dependencies.verifyGeneration || adapter.verify;
  const verification = await verifyGeneration({ action, candidate: parentCandidate, retrievalReturn: action.retrievalReturn, retrievalArtifact, run: detail.run, evidenceArtifact, formalHypothesis, design: proposalDesign, analysisInputs, generation });
  if (verification.status !== "passed" || verification.classification !== "correct") {
    const error = new Error("Source-grounded Candidate regeneration failed fresh Verification");
    error.code = "CANDIDATE_REGENERATION_VERIFICATION_FAILED";
    error.details = { findings: verification.findings, verificationHash: verification.verificationHash };
    throw error;
  }
  const createVersion = dependencies.createVersion || createCandidateRegenerationVersionRecord;
  const regenerated = await createVersion(actionId, {
    expectedCandidateVersionId: input.candidateVersionId,
    expectedRunStateVersion: input.expectedRunStateVersion,
    expectedRetrievalReturnHash: input.expectedRetrievalReturnHash,
    expectedArtifactType: candidate.artifactType,
    content: generation.content,
    sourceSpanIds: generation.sourceSpanIds,
    changedFields: generation.changedFields,
    generatorVersion: adapter.generatorVersion,
    generationHash: generation.generationHash,
    reason: input.reason,
    idempotencyKey: input.idempotencyKey,
    researcherConfirmed: true
  });
  const verifyCandidate = dependencies.verifyCandidate || verifyRunCandidate;
  const fresh = await verifyCandidate(action.candidateId, {
    candidateVersionId: regenerated.version.id,
    classification: "correct",
    findings: [{ code: "SOURCE_GROUNDED_REGENERATION_VERIFIED", artifactType: candidate.artifactType, generatorVersion: adapter.generatorVersion, generationHash: generation.generationHash, verifierVersion: adapter.verifierVersion, verificationHash: verification.verificationHash, sourceCoverage: verification.sourceCoverage }],
    reason: `Fresh ${adapter.verifierVersion} passed for the regenerated Candidate Version.`,
    idempotencyKey: `${input.idempotencyKey}:fresh-verification`
  });
  const completeRegeneration = dependencies.completeRegeneration || completeCandidateRegenerationActionRecord;
  const completed = await completeRegeneration(actionId, {
    retrievalReturnId: action.retrievalReturn.id,
    parentCandidateVersionId: action.candidateVersionId,
    candidateVersionId: regenerated.version.id,
    originalFindingId: action.findingId,
    verificationFindingId: fresh.finding.id,
    verificationActionId: fresh.action.id,
    artifactType: candidate.artifactType,
    generatorVersion: adapter.generatorVersion,
    generationHash: generation.generationHash,
    verifierVersion: adapter.verifierVersion,
    verificationHash: verification.verificationHash,
    generatorRoutingDecisionId: generatorRouting.id,
    generatorProfileHash: generatorRouting.selectedProfileHash,
    changedFields: generation.changedFields,
    sourceSpanIds: generation.sourceSpanIds,
    reason: input.reason,
    idempotencyKey: `${input.idempotencyKey}:return`,
    researcherConfirmed: true
  });
  return { ...await (dependencies.getRun || getAgentRun)(action.runId), candidateAction: completed.action, candidateRegenerationReturn: completed.regenerationReturn, freshVerificationAction: fresh.action, replayed: false };
}

export async function executeRunCandidateReplanAction(actionId, payload, dependencies = {}) {
  const input = (dependencies.validateReplan || validateCandidateReplanActionInput)(payload);
  const getAction = dependencies.getAction || getCandidateAction;
  const action = await getAction(actionId);
  if (action.replanReturn) return { ...await (dependencies.getRun || getAgentRun)(action.runId), candidateAction: action, candidateReplanReturn: action.replanReturn, replayed: true };
  if (action.route !== "replan" || action.status !== "waiting-for-adapter" || action.candidateVersionId !== input.candidateVersionId) throw new Error("Candidate Replan Action binding is invalid");
  const detail = await (dependencies.getRun || getAgentRun)(action.runId);
  if (detail.run.stateVersion !== input.expectedRunStateVersion || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)) throw new Error("Candidate Replan Run state is stale or terminal");
  const candidate = detail.candidates.find((item) => item.id === action.candidateId);
  const finding = candidate?.findings.find((item) => item.id === action.findingId);
  const briefState = await (dependencies.getBrief || getResearchBrief)(detail.run.projectId);
  const brief = briefState.versions.find((item) => item.id === detail.run.researchBriefId && item.version === detail.run.researchBriefVersion);
  if (!candidate || candidate.currentVersion?.id !== action.candidateVersionId || !finding || !brief) throw new Error("Candidate Replan frozen input is unavailable");
  const buildPlan = dependencies.buildPlan || buildCandidateReplan;
  const plan = buildPlan({ action, candidate, finding, run: detail.run, brief, workflowStages: detail.workflowStages });
  const verifyPlan = dependencies.verifyPlan || verifyCandidateReplan;
  const verification = verifyPlan({ action, candidate, finding, run: detail.run, brief, plan });
  if (verification.status !== "passed" || verification.classification !== "correct") {
    const error = new Error("Candidate Replan failed independent Verification");
    error.code = "CANDIDATE_REPLAN_VERIFICATION_FAILED";
    error.details = { findings: verification.findings, verificationHash: verification.verificationHash };
    throw error;
  }
  const createReplan = dependencies.createReplan || createCandidateReplanReturnRecord;
  const created = await createReplan(actionId, { plan, verification, reason: input.reason, idempotencyKey: input.idempotencyKey, researcherConfirmed: true });
  return { ...detail, candidateAction: created.action, candidateReplanReturn: created.replanReturn, replayed: false };
}

export async function decideRunCandidateReplanAction(actionId, payload, dependencies = {}) {
  const input = (dependencies.validateDecision || validateCandidateReplanDecisionInput)(payload);
  const action = await (dependencies.getAction || getCandidateAction)(actionId);
  if (action.route !== "replan" || !action.replanReturn || action.replanReturn.id !== input.replanReturnId) throw new Error("Candidate Replan decision Action binding is invalid");
  const decideReplan = dependencies.decideReplan || decideCandidateReplanReturnRecord;
  const decided = await decideReplan(actionId, input);
  return { ...await (dependencies.getRun || getAgentRun)(action.runId), candidateAction: decided.action, candidateReplanReturn: decided.replanReturn, candidateReplanDecision: decided.decision };
}

export async function executeRunCandidateReplanGeneration(actionId, payload, dependencies = {}) {
  const input = (dependencies.validateGeneration || validateCandidateReplanGenerationInput)(payload);
  const getAction = dependencies.getAction || getCandidateAction;
  const action = await getAction(actionId);
  if (action.replanGenerationReturn) return { ...await (dependencies.getRun || getAgentRun)(action.runId), candidateAction: action, candidateReplanGenerationReturn: action.replanGenerationReturn, replayed: true };
  if (action.route !== "replan" || action.status !== "waiting-for-adapter" || !action.replanReturn?.decision || action.replanReturn.decision.decision !== "approved" || action.candidateVersionId !== input.candidateVersionId || action.replanReturn.id !== input.replanReturnId || action.replanReturn.returnHash !== input.expectedReplanReturnHash || action.replanReturn.decision.id !== input.replanDecisionId || action.replanReturn.decision.decisionHash !== input.expectedReplanDecisionHash) throw new Error("Candidate Replan replacement binding is invalid");
  const detail = await (dependencies.getRun || getAgentRun)(action.runId);
  if (detail.run.stateVersion !== input.expectedRunStateVersion || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)) throw new Error("Candidate Replan replacement Run state is stale or terminal");
  const candidate = detail.candidates.find((item) => item.id === action.candidateId);
  const parentVersion = candidate?.versions.find((version) => version.id === action.candidateVersionId);
  if (!candidate || !parentVersion) throw new Error("Candidate Replan replacement parent is unavailable");
  const parentCandidate = { ...candidate, currentVersion: parentVersion };
  const evidenceArtifact = candidate.artifactType === "hypothesis-draft"
    ? detail.artifacts.find((artifact) => artifact.id === parentVersion.content?.evidenceDraftArtifactId && artifact.artifactType === "evidence-draft" && artifact.status === "approved")
    : null;
  let proposalDesign = null;
  let formalHypothesis = null;
  let analysisInputs = null;
  if (candidate.artifactType === "experiment-proposal") {
    proposalDesign = (dependencies.validateProposalDesign || validateExperimentProposalDesignInput)({ ...(payload.proposalDesign || {}), researcherConfirmed: true });
    if (!scanForSensitiveData(proposalDesign).safe) throw new Error("Experiment Proposal Replan design contains secret-like data");
    const researchState = await (dependencies.loadState || loadState)(detail.run.projectId);
    formalHypothesis = (researchState.hypotheses || []).find((hypothesis) => hypothesis.id === proposalDesign.hypothesisId && hypothesis.status !== "retired") || null;
  }
  if (candidate.artifactType === "result-analysis") {
    const researchState = await (dependencies.loadState || loadState)(detail.run.projectId);
    analysisInputs = (dependencies.resolveAnalysisInputs || resolveCriticalResultAnalysisInputs)(detail, researchState);
  }
  const adapter = candidate.artifactType === "task-plan" ? {
    profileId: "approved-replan-task-plan-generator",
    requiredInputTypes: ["approved-replan-decision", "candidate-version", "finding", "replan-return"],
    generatorVersion: CANDIDATE_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_REPLAN_GENERATION_VERIFIER_VERSION,
    build: buildTaskPlanCandidateReplacement,
    verify: verifyTaskPlanCandidateReplacement
  } : candidate.artifactType === "evidence-draft" ? {
    profileId: "approved-replan-evidence-draft-generator",
    requiredInputTypes: ["approved-replan-decision", "approved-research-brief", "candidate-version", "finding", "replan-return", "verified-source-spans"],
    generatorVersion: CANDIDATE_EVIDENCE_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_EVIDENCE_REPLAN_VERIFIER_VERSION,
    build: buildEvidenceDraftReplanReplacement,
    verify: verifyEvidenceDraftReplanReplacement
  } : candidate.artifactType === "structured-extraction" ? {
    profileId: "approved-replan-structured-extraction-generator",
    requiredInputTypes: ["approved-replan-decision", "approved-research-brief", "candidate-version", "finding", "replan-return", "verified-source-spans"],
    generatorVersion: CANDIDATE_STRUCTURED_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_STRUCTURED_REPLAN_VERIFIER_VERSION,
    build: buildStructuredExtractionReplanReplacement,
    verify: verifyStructuredExtractionReplanReplacement
  } : candidate.artifactType === "hypothesis-draft" ? {
    profileId: "approved-replan-hypothesis-draft-generator",
    requiredInputTypes: ["approved-evidence-draft", "approved-replan-decision", "approved-research-brief", "candidate-version", "finding", "replan-return"],
    generatorVersion: CANDIDATE_HYPOTHESIS_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_HYPOTHESIS_REPLAN_VERIFIER_VERSION,
    build: buildHypothesisDraftReplanReplacement,
    verify: verifyHypothesisDraftReplanReplacement
  } : candidate.artifactType === "experiment-proposal" ? {
    profileId: "approved-replan-experiment-proposal-generator",
    requiredInputTypes: ["active-formal-hypothesis", "approved-replan-decision", "approved-research-brief", "candidate-version", "finding", "replan-return", "researcher-confirmed-experiment-design"],
    generatorVersion: CANDIDATE_PROPOSAL_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_PROPOSAL_REPLAN_VERIFIER_VERSION,
    build: buildExperimentProposalReplanReplacement,
    verify: verifyExperimentProposalReplanReplacement
  } : candidate.artifactType === "result-analysis" ? {
    profileId: "approved-replan-result-analysis-generator",
    requiredInputTypes: ["approved-experiment-proposal", "approved-replan-decision", "approved-research-brief", "candidate-version", "finding", "proposal-experiment-link", "replan-return", "researcher-confirmed-formal-result"],
    generatorVersion: CANDIDATE_RESULT_ANALYSIS_REPLAN_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_RESULT_ANALYSIS_REPLAN_VERIFIER_VERSION,
    build: buildResultAnalysisReplanReplacement,
    verify: verifyResultAnalysisReplanReplacement
  } : null;
  if (!adapter) {
    await requireCandidateGeneratorRoute({ action, candidate: parentCandidate, requiredInputTypes: [], expectedProfileId: "unsupported", expectedGeneratorVersion: "unsupported", expectedVerifierVersion: "unsupported", idempotencyKey: `${input.idempotencyKey}:generator-route`, dependencies });
    throw new Error("Candidate Replan replacement artifact type is unsupported");
  }
  let brief = null;
  let sourceRecords = [];
  if (["evidence-draft", "structured-extraction", "hypothesis-draft", "experiment-proposal", "result-analysis"].includes(candidate.artifactType)) {
    const briefState = await (dependencies.getBrief || getResearchBrief)(detail.run.projectId);
    brief = briefState.versions.find((item) => item.id === detail.run.researchBriefId && item.version === detail.run.researchBriefVersion);
    if (!brief) throw new Error("Candidate Replan approved Brief is unavailable");
    if (["evidence-draft", "structured-extraction"].includes(candidate.artifactType)) sourceRecords = await loadVerifiedCandidateSourceRecords(detail.run.projectId, parentCandidate, dependencies);
  }
  if (candidate.artifactType === "hypothesis-draft" && !evidenceArtifact) throw new Error("Hypothesis Replan approved Evidence Draft is unavailable");
  if (candidate.artifactType === "experiment-proposal" && !formalHypothesis) throw new Error("Experiment Proposal Replan active formal Hypothesis is unavailable");
  if (candidate.artifactType === "result-analysis" && !analysisInputs) throw new Error("Result Analysis Replan authoritative inputs are unavailable");
  const generatorRouting = await requireCandidateGeneratorRoute({ action, candidate: parentCandidate, requiredInputTypes: adapter.requiredInputTypes, expectedProfileId: adapter.profileId, expectedGeneratorVersion: adapter.generatorVersion, expectedVerifierVersion: adapter.verifierVersion, idempotencyKey: `${input.idempotencyKey}:generator-route`, dependencies });
  const buildGeneration = dependencies.buildGeneration || adapter.build;
  const generation = await buildGeneration({ action, candidate: parentCandidate, replanReturn: action.replanReturn, run: detail.run, brief, sourceRecords, evidenceArtifact, formalHypothesis, design: proposalDesign, analysisInputs });
  const verifyGeneration = dependencies.verifyGeneration || adapter.verify;
  const verification = await verifyGeneration({ action, candidate: parentCandidate, replanReturn: action.replanReturn, run: detail.run, brief, sourceRecords, evidenceArtifact, formalHypothesis, design: proposalDesign, analysisInputs, generation });
  if (verification.status !== "passed" || verification.classification !== "correct") {
    const error = new Error("Candidate Replan replacement failed fresh Verification");
    error.code = "CANDIDATE_REPLAN_GENERATION_VERIFICATION_FAILED";
    error.details = { findings: verification.findings, verificationHash: verification.verificationHash };
    throw error;
  }
  const createVersion = dependencies.createVersion || createCandidateReplanGenerationVersionRecord;
  const generated = await createVersion(actionId, {
    expectedCandidateVersionId: input.candidateVersionId,
    expectedRunStateVersion: input.expectedRunStateVersion,
    replanReturnId: input.replanReturnId,
    expectedReplanReturnHash: input.expectedReplanReturnHash,
    replanDecisionId: input.replanDecisionId,
    expectedReplanDecisionHash: input.expectedReplanDecisionHash,
    expectedArtifactType: candidate.artifactType,
    content: generation.content,
    sourceSpanIds: generation.sourceSpanIds || [],
    changedFields: generation.changedFields,
    generatorVersion: adapter.generatorVersion,
    generationHash: generation.generationHash,
    reason: input.reason,
    idempotencyKey: input.idempotencyKey,
    researcherConfirmed: true
  });
  const verifyCandidate = dependencies.verifyCandidate || verifyRunCandidate;
  const fresh = await verifyCandidate(action.candidateId, {
    candidateVersionId: generated.version.id,
    classification: "correct",
    findings: [{ code: "REPLAN_REPLACEMENT_VERIFIED", artifactType: candidate.artifactType, sourceSpanIds: generation.sourceSpanIds || [], generatorVersion: adapter.generatorVersion, generationHash: generation.generationHash, verifierVersion: adapter.verifierVersion, verificationHash: verification.verificationHash }],
    reason: `Fresh ${adapter.verifierVersion} passed for the replacement Candidate Version.`,
    idempotencyKey: `${input.idempotencyKey}:fresh-verification`
  });
  const completeGeneration = dependencies.completeGeneration || completeCandidateReplanGenerationActionRecord;
  const completed = await completeGeneration(actionId, {
    replanReturnId: input.replanReturnId,
    replanDecisionId: input.replanDecisionId,
    parentCandidateVersionId: action.candidateVersionId,
    candidateVersionId: generated.version.id,
    originalFindingId: action.findingId,
    verificationFindingId: fresh.finding.id,
    verificationActionId: fresh.action.id,
    artifactType: candidate.artifactType,
    sourceSpanIds: generation.sourceSpanIds || [],
    generatorVersion: adapter.generatorVersion,
    generationHash: generation.generationHash,
    verifierVersion: adapter.verifierVersion,
    verificationHash: verification.verificationHash,
    generatorRoutingDecisionId: generatorRouting.id,
    generatorProfileHash: generatorRouting.selectedProfileHash,
    changedFields: generation.changedFields,
    reason: input.reason,
    idempotencyKey: `${input.idempotencyKey}:return`,
    researcherConfirmed: true
  });
  return { ...await (dependencies.getRun || getAgentRun)(action.runId), candidateAction: completed.action, candidateReplanGenerationReturn: completed.replanGenerationReturn, freshVerificationAction: fresh.action, replayed: false };
}

export async function executeRunCandidateCriticalGeneration(actionId, payload, dependencies = {}) {
  const input = (dependencies.validateGeneration || validateCandidateCriticalGenerationInput)(payload);
  const getAction = dependencies.getAction || getCandidateAction;
  const action = await getAction(actionId);
  if (action.criticalGenerationReturn) return { ...await (dependencies.getRun || getAgentRun)(action.runId), candidateAction: action, candidateCriticalGenerationReturn: action.criticalGenerationReturn, replayed: true };
  if (action.route !== "regenerate" || action.status !== "waiting-for-adapter" || action.candidateVersionId !== input.candidateVersionId) throw new Error("Critical Candidate replacement Action binding is invalid");
  const detail = await (dependencies.getRun || getAgentRun)(action.runId);
  if (detail.run.stateVersion !== input.expectedRunStateVersion || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)) throw new Error("Critical Candidate replacement Run state is stale or terminal");
  const candidate = detail.candidates.find((item) => item.id === action.candidateId);
  const parentVersion = candidate?.versions.find((version) => version.id === action.candidateVersionId);
  const finding = candidate?.findings.find((item) => item.id === action.findingId);
  const briefState = await (dependencies.getBrief || getResearchBrief)(detail.run.projectId);
  const brief = briefState.versions.find((item) => item.id === detail.run.researchBriefId && item.version === detail.run.researchBriefVersion);
  if (!candidate || !parentVersion || !finding || !brief) throw new Error("Critical Candidate replacement frozen input is unavailable");
  const parentCandidate = { ...candidate, currentVersion: parentVersion };
  const evidenceArtifact = candidate.artifactType === "hypothesis-draft"
    ? detail.artifacts.find((artifact) => artifact.id === parentVersion.content?.evidenceDraftArtifactId && artifact.artifactType === "evidence-draft" && artifact.status === "approved")
    : null;
  let proposalDesign = null;
  let formalHypothesis = null;
  let analysisInputs = null;
  if (candidate.artifactType === "experiment-proposal") {
    proposalDesign = (dependencies.validateProposalDesign || validateExperimentProposalDesignInput)({ ...(payload.proposalDesign || {}), researcherConfirmed: true });
    if (!scanForSensitiveData(proposalDesign).safe) throw new Error("Experiment Proposal replacement design contains secret-like data");
    const researchState = await (dependencies.loadState || loadState)(detail.run.projectId);
    formalHypothesis = (researchState.hypotheses || []).find((hypothesis) => hypothesis.id === proposalDesign.hypothesisId && hypothesis.status !== "retired") || null;
  }
  if (candidate.artifactType === "result-analysis") {
    const researchState = await (dependencies.loadState || loadState)(detail.run.projectId);
    analysisInputs = (dependencies.resolveAnalysisInputs || resolveCriticalResultAnalysisInputs)(detail, researchState);
  }
  const adapter = candidate.artifactType === "task-plan" ? {
    profileId: "critical-task-plan-generator",
    requiredInputTypes: ["approved-research-brief", "candidate-version", "finding", "workflow-snapshot"],
    generatorVersion: CANDIDATE_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_CRITICAL_VERIFIER_VERSION,
    build: buildCriticalTaskPlanReplacement,
    verify: verifyCriticalTaskPlanReplacement
  } : candidate.artifactType === "evidence-draft" ? {
    profileId: "critical-evidence-draft-generator",
    requiredInputTypes: ["approved-research-brief", "candidate-version", "finding", "verified-source-spans"],
    generatorVersion: CANDIDATE_EVIDENCE_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_EVIDENCE_CRITICAL_VERIFIER_VERSION,
    build: buildCriticalEvidenceDraftReplacement,
    verify: verifyCriticalEvidenceDraftReplacement
  } : candidate.artifactType === "structured-extraction" ? {
    profileId: "critical-structured-extraction-generator",
    requiredInputTypes: ["approved-research-brief", "candidate-version", "finding", "verified-source-spans"],
    generatorVersion: CANDIDATE_STRUCTURED_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_STRUCTURED_CRITICAL_VERIFIER_VERSION,
    build: buildCriticalStructuredExtractionReplacement,
    verify: verifyCriticalStructuredExtractionReplacement
  } : candidate.artifactType === "hypothesis-draft" ? {
    profileId: "critical-hypothesis-draft-generator",
    requiredInputTypes: ["approved-evidence-draft", "approved-research-brief", "candidate-version", "finding"],
    generatorVersion: CANDIDATE_HYPOTHESIS_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_HYPOTHESIS_CRITICAL_VERIFIER_VERSION,
    build: buildCriticalHypothesisDraftReplacement,
    verify: verifyCriticalHypothesisDraftReplacement
  } : candidate.artifactType === "experiment-proposal" ? {
    profileId: "critical-experiment-proposal-generator",
    requiredInputTypes: ["active-formal-hypothesis", "approved-research-brief", "candidate-version", "finding", "researcher-confirmed-experiment-design"],
    generatorVersion: CANDIDATE_PROPOSAL_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_PROPOSAL_CRITICAL_VERIFIER_VERSION,
    build: buildCriticalExperimentProposalReplacement,
    verify: verifyCriticalExperimentProposalReplacement
  } : candidate.artifactType === "result-analysis" ? {
    profileId: "critical-result-analysis-generator",
    requiredInputTypes: ["approved-experiment-proposal", "approved-research-brief", "candidate-version", "finding", "proposal-experiment-link", "researcher-confirmed-formal-result"],
    generatorVersion: CANDIDATE_RESULT_ANALYSIS_CRITICAL_GENERATOR_VERSION,
    verifierVersion: CANDIDATE_RESULT_ANALYSIS_CRITICAL_VERIFIER_VERSION,
    build: buildCriticalResultAnalysisReplacement,
    verify: verifyCriticalResultAnalysisReplacement
  } : null;
  if (!adapter) {
    await requireCandidateGeneratorRoute({ action, candidate: parentCandidate, requiredInputTypes: [], expectedProfileId: "unsupported", expectedGeneratorVersion: "unsupported", expectedVerifierVersion: "unsupported", idempotencyKey: `${input.idempotencyKey}:generator-route`, dependencies });
    throw new Error("Critical Candidate replacement artifact type is unsupported");
  }
  if (candidate.artifactType === "hypothesis-draft" && !evidenceArtifact) throw new Error("Critical Hypothesis replacement approved Evidence Draft is unavailable");
  if (candidate.artifactType === "experiment-proposal" && !formalHypothesis) throw new Error("Critical Experiment Proposal replacement active formal Hypothesis is unavailable");
  if (candidate.artifactType === "result-analysis" && !analysisInputs) throw new Error("Critical Result Analysis authoritative inputs are unavailable");
  const sourceRecords = ["evidence-draft", "structured-extraction"].includes(candidate.artifactType) ? await loadVerifiedCandidateSourceRecords(detail.run.projectId, parentCandidate, dependencies) : [];
  const generatorRouting = await requireCandidateGeneratorRoute({ action, candidate: parentCandidate, requiredInputTypes: adapter.requiredInputTypes, expectedProfileId: adapter.profileId, expectedGeneratorVersion: adapter.generatorVersion, expectedVerifierVersion: adapter.verifierVersion, idempotencyKey: `${input.idempotencyKey}:generator-route`, dependencies });
  const buildGeneration = dependencies.buildGeneration || adapter.build;
  const generation = await buildGeneration({ action, candidate: parentCandidate, finding, run: detail.run, brief, workflowStages: detail.workflowStages, sourceRecords, evidenceArtifact, formalHypothesis, design: proposalDesign, analysisInputs });
  const verifyGeneration = dependencies.verifyGeneration || adapter.verify;
  const verification = await verifyGeneration({ action, candidate: parentCandidate, finding, run: detail.run, brief, workflowStages: detail.workflowStages, sourceRecords, evidenceArtifact, formalHypothesis, design: proposalDesign, analysisInputs, generation });
  if (verification.status !== "passed" || verification.classification !== "correct") {
    const error = new Error("Critical Candidate replacement failed fresh Verification");
    error.code = "CANDIDATE_CRITICAL_GENERATION_VERIFICATION_FAILED";
    error.details = { findings: verification.findings, verificationHash: verification.verificationHash };
    throw error;
  }
  const createVersion = dependencies.createVersion || createCandidateCriticalGenerationVersionRecord;
  const generated = await createVersion(actionId, {
    expectedCandidateVersionId: input.candidateVersionId,
    expectedRunStateVersion: input.expectedRunStateVersion,
    findingId: action.findingId,
    researchBriefId: brief.id,
    researchBriefVersion: brief.version,
    workflowProtocolId: detail.run.workflowProtocolId,
    workflowProtocolVersion: detail.run.workflowProtocolVersion,
    expectedArtifactType: candidate.artifactType,
    sourceSpanIds: generation.sourceSpanIds || [],
    content: generation.content,
    generatorVersion: adapter.generatorVersion,
    generationHash: generation.generationHash,
    reason: input.reason,
    idempotencyKey: input.idempotencyKey,
    researcherConfirmed: true
  });
  const verifyCandidate = dependencies.verifyCandidate || verifyRunCandidate;
  const fresh = await verifyCandidate(action.candidateId, {
    candidateVersionId: generated.version.id,
    classification: "correct",
    findings: [{ code: "CRITICAL_REPLACEMENT_VERIFIED", artifactType: candidate.artifactType, generatorVersion: adapter.generatorVersion, generationHash: generation.generationHash, verifierVersion: adapter.verifierVersion, verificationHash: verification.verificationHash }],
    reason: `Fresh ${adapter.verifierVersion} passed for the full replacement Candidate Version.`,
    idempotencyKey: `${input.idempotencyKey}:fresh-verification`
  });
  const completeGeneration = dependencies.completeGeneration || completeCandidateCriticalGenerationActionRecord;
  const completed = await completeGeneration(actionId, {
    discardedCandidateVersionId: action.candidateVersionId,
    candidateVersionId: generated.version.id,
    originalFindingId: action.findingId,
    verificationFindingId: fresh.finding.id,
    verificationActionId: fresh.action.id,
    researchBriefId: brief.id,
    researchBriefVersion: brief.version,
    workflowProtocolId: detail.run.workflowProtocolId,
    workflowProtocolVersion: detail.run.workflowProtocolVersion,
    artifactType: candidate.artifactType,
    sourceSpanIds: generation.sourceSpanIds || [],
    generatorVersion: adapter.generatorVersion,
    generationHash: generation.generationHash,
    verifierVersion: adapter.verifierVersion,
    verificationHash: verification.verificationHash,
    generatorRoutingDecisionId: generatorRouting.id,
    generatorProfileHash: generatorRouting.selectedProfileHash,
    reason: input.reason,
    idempotencyKey: `${input.idempotencyKey}:return`,
    researcherConfirmed: true
  });
  return { ...await (dependencies.getRun || getAgentRun)(action.runId), candidateAction: completed.action, candidateCriticalGenerationReturn: completed.criticalGenerationReturn, freshVerificationAction: fresh.action, replayed: false };
}

export async function closeRunCandidateFinding(findingId, payload, dependencies = {}) {
  const input = (dependencies.validateClose || validateCandidateFindingCloseInput)(payload);
  if (input.researcherConfirmed !== true) {
    const error = new Error("Researcher confirmation is required to close a Candidate Finding");
    error.code = "CANDIDATE_FINDING_CONFIRMATION_REQUIRED";
    throw error;
  }
  const action = await (dependencies.getActionByFinding || getCandidateActionByFindingId)(findingId);
  if (action && (! ["completed", "blocked", "awaiting-researcher", "cancelled"].includes(action.status) || (action.status === "awaiting-researcher" && action.route !== "awaiting-researcher"))) throw new Error("Candidate Finding cannot close while its Harness Action is unresolved");
  const closed = await (dependencies.closeFinding || closeAgentCandidateFinding)({ findingId, ...input, createdBy: "researcher" });
  if (action?.route === "awaiting-researcher" && action.status === "awaiting-researcher") {
    const completeReview = dependencies.completeReview || completeCandidateResearcherReviewActionRecord;
    const completed = await completeReview(action.id, { findingId, reason: input.reason, idempotencyKey: `${input.idempotencyKey}:action-completed`, researcherConfirmed: true });
    return { ...closed, action: completed.action };
  }
  return closed;
}

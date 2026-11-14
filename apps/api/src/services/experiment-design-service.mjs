import crypto from "node:crypto";
import { buildProposalFromGeneratedDesign, compileContextManifest, experimentDesignOutputSchema, getWorkflowProtocol, routeFailure, verifyGeneratedExperimentDesign } from "@auto-r/agent";
import { validateTaskEnvelope } from "@auto-r/contracts/agent";
import { PostgresAgentSessionStore, getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { persistContextManifest } from "../repositories/agent-context-repository.mjs";
import { getApprovedBriefForRun } from "../repositories/agent-tool-repository.mjs";
import { createVerifiedScientificCandidate } from "../repositories/scientific-candidate-approval-repository.mjs";
import { getAutopilotDecision } from "../repositories/autopilot-repository.mjs";
import { loadState } from "../repositories/research-state-repository.mjs";
import { generateWithAgentModel } from "./model-adapter-service.mjs";
import { getExperimentDesignRuntime } from "./experiment-design-evaluation-service.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
function required(value, field, max = 2000) { const text = String(value || "").trim(); if (!text || text.length > max) throw new Error(`${field} is invalid`); return text; }
function researcherOutputLanguage(...values) {
  const chinese = /[\u3400-\u9fff]/u.test(values.flat(Infinity).map((value) => String(value || "")).join(" "));
  return chinese
    ? { code: "zh-CN", instruction: "Write every researcher-facing prose field in concise Simplified Chinese. Preserve chemical names, formulae, SMILES, units, DOI values and Source Span IDs exactly." }
    : { code: "en", instruction: "Write every researcher-facing prose field in concise English." };
}

function boundedValue(value, maxCharacters) {
  if (typeof value === "string") return value.slice(0, maxCharacters);
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => boundedValue(item, maxCharacters));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).slice(0, 30).map(([key, child]) => [key, boundedValue(child, maxCharacters)]));
  return value;
}

function boundedArtifact(artifact, maxCharacters = 900) {
  const content = artifact.content || {};
  const reactionRecords = (content.reactionRecords || []).filter((record) => record?.completeness === "complete" && record?.encodingStatus === "validated").slice(-2).map((record) => ({
    completeness: record.completeness,
    encodingStatus: record.encodingStatus,
    components: Object.fromEntries(["substrates", "products"].map((group) => [group, (record.components?.[group] || []).slice(0, 8).map((component) => ({ name: String(component.name || "").slice(0, 240), canonicalSmiles: String(component.encoding?.canonicalSmiles || component.rawSmiles || "").slice(0, 1000) }))])),
    conditions: record.conditions || {},
    structureEvidence: record.structureEvidence ? { kind: record.structureEvidence.kind, literatureClaim: record.structureEvidence.literatureClaim, researcherConfirmed: record.structureEvidence.researcherConfirmed } : null,
    unknowns: (record.unknowns || []).slice(0, 20)
  }));
  const boundedContent = artifact.artifactType === "finding"
    ? { modelFinding: content.modelFinding || null }
    : artifact.artifactType === "evidence-draft"
      ? { title: content.title, summary: content.summary, limitations: content.limitations }
      : artifact.artifactType === "hypothesis-draft"
        ? { title: content.title, statement: content.statement, variables: content.variables, confidence: content.confidence, limitations: content.limitations }
        : artifact.artifactType === "structured-extraction"
          ? { reactionRecords, mechanism: content.mechanism, limitations: content.limitations }
          : {};
  return {
    id: artifact.id,
    artifactType: artifact.artifactType,
    sourceSpanIds: artifact.sourceSpanIds,
    content: boundedValue(Object.fromEntries(Object.entries(boundedContent).filter(([, value]) => value != null)), maxCharacters)
  };
}

export async function generateRunExperimentDesign(runId, payload, dependencies = {}) {
  if (payload?.researcherConfirmed !== true && !payload?.autopilotDecisionId) throw new Error("Researcher confirmation or an exact Autopilot Decision is required for remote Experiment Design generation");
  const reason = required(payload.reason, "reason");
  const idempotencyKey = required(payload.idempotencyKey, "idempotencyKey", 240);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  const replay = detail.scientificCandidateApprovals.find((approval) => approval.idempotencyKey === `${idempotencyKey}:approval`);
  if (replay) return detail;
  const settledReviewResume = detail.run.status === "waiting-for-researcher";
  if (!["planned", "waiting-for-researcher"].includes(detail.run.status) || detail.run.verifiedState.planApproved !== true || detail.workflowStages?.[4]?.status !== "ready") throw new Error("Experiment Design requires an approved active Run at Workflow Stage 5");
  if (detail.approvals.some((approval) => approval.status === "pending") || detail.scientificCandidateApprovals.some((approval) => approval.status === "pending")) throw new Error("Experiment Design cannot start while another researcher decision is pending");
  const runtime = await (dependencies.getRuntime || getExperimentDesignRuntime)();
  if (!runtime.ready || !runtime.profile || !runtime.deployment) throw new Error(`Experiment Design Generator is not ready: ${runtime.reason}`);
  const recoveryContext = detail.run.proposedState?.recoveryStrategy?.action === "reduce-context" ? detail.run.proposedState.recoveryStrategy.contextProfile : null;
  const sourceTextCharacters = Math.min(1200, Math.max(100, Number(recoveryContext?.sourceTextCharacters || 900)));
  const maxOutputTokens = Math.min(1400, Math.max(100, Number(recoveryContext?.maxOutputTokens || 1400)));
  const state = await (dependencies.loadState || loadState)(detail.run.projectId);
  const hypothesisId = required(payload.hypothesisId, "hypothesisId", 240);
  const hypothesis = (state.hypotheses || []).find((item) => item.id === hypothesisId && item.status !== "retired");
  if (!hypothesis) throw new Error("Experiment Design requires an active formal Hypothesis in the current Project");
  let autopilotDecision = null;
  if (payload.autopilotDecisionId) {
    autopilotDecision = await (dependencies.getAutopilotDecision || getAutopilotDecision)(payload.autopilotDecisionId);
    if (autopilotDecision.runId !== runId || autopilotDecision.action !== "experiment-design-generation"
      || autopilotDecision.targetType !== "hypothesis" || autopilotDecision.targetId !== hypothesisId
      || autopilotDecision.decision !== "auto-execute") throw new Error("Experiment Design Autopilot Decision binding mismatch");
  }
  const approvedArtifacts = detail.artifacts.filter((artifact) => artifact.status === "approved" && artifact.sourceSpanIds?.length).slice(-6);
  const sourceSpanIds = [...new Set(approvedArtifacts.flatMap((artifact) => artifact.sourceSpanIds))].sort();
  if (!sourceSpanIds.length || sourceSpanIds.length > 12) throw new Error("Experiment Design requires between one and twelve approved Source Spans");
  const brief = await (dependencies.getBrief || getApprovedBriefForRun)(runId);
  const responseLanguage = researcherOutputLanguage(brief.objective, brief.scope, brief.successCriteria, hypothesis.title, hypothesis.statement);
  const stepId = makeId("STEP");
  const agentId = `experiment-designer-${String(detail.candidates.filter((candidate) => candidate.artifactType === "experiment-proposal").length + 1).padStart(3, "0")}`;
  const task = validateTaskEnvelope({ runId, parentStepId: null, workerRole: "research-supervisor", objective: responseLanguage.code === "zh-CN" ? "生成一个由来源支撑的实验方案候选稿，明确说明要做什么以及为什么。" : "Generate one source-grounded Experiment Proposal Candidate that states exactly what to run and why.", inputRefs: [hypothesis.id, ...approvedArtifacts.map((artifact) => artifact.id), ...sourceSpanIds], allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: sourceSpanIds, informationCutoff: brief.informationCutoff, budget: { maxToolCalls: 0, maxTokens: Math.min(12000, detail.run.budget.maxTokens), maxDurationSeconds: Math.min(300, detail.run.budget.maxDurationSeconds) }, outputSchema: "experiment-proposal-v1", sideEffectLevel: "draft-only" });
  const sessionStore = dependencies.sessionStore || new PostgresAgentSessionStore();
  const started = await sessionStore.startDeterministicExecution(runId, detail.run.stateVersion, { ...task, stepId, toolId: "model-experiment-design-generator-v1", workflowStageIndex: 4, settledCandidateResume: settledReviewResume, idempotencyKey });
  let modelResult;
  let contextManifest;
  try {
    contextManifest = await (dependencies.persistContext || persistContextManifest)(compileContextManifest({
      run: { ...detail.run, status: started.status, stateVersion: started.stateVersion },
      brief: { id: brief.briefId, version: brief.briefVersion, researchMode: brief.researchMode, objective: brief.objective, scope: brief.scope, successCriteria: brief.successCriteria, safetyBoundaries: brief.safetyBoundaries, informationCutoff: brief.informationCutoff },
      step: { ...task, id: stepId },
      roleId: "research-supervisor",
      agentId,
      artifactIds: approvedArtifacts.map((artifact) => artifact.id),
      sourceSpanIds,
      executionKind: "model",
      additionalContext: { experimentDesign: { hypothesis: boundedValue({ id: hypothesis.id, title: hypothesis.title, statement: hypothesis.statement, confidence: hypothesis.confidence }, sourceTextCharacters), approvedArtifacts: approvedArtifacts.map((artifact) => boundedArtifact(artifact, sourceTextCharacters)), responseLanguage, constraints: { oneVariable: true, researcherExecutionOnly: true, noStructureInference: true, reason } } }
    }));
    modelResult = await (dependencies.generate || generateWithAgentModel)({ runId, stepId, contextManifestId: contextManifest.id, researchMode: detail.run.researchMode, operation: "experiment-design", requiredCapabilities: ["structured-generation"], context: contextManifest.context, outputSchema: experimentDesignOutputSchema({ researchMode: detail.run.researchMode, hypothesisId: hypothesis.id, sourceSpanIds }), maxOutputTokens, maxTotalTokens: Math.min(12000, detail.run.budget.maxTokens), reasoningEffort: "medium", metadata: { experiment: "model-experiment-design-generator-v1", runId } });
    const designVerification = verifyGeneratedExperimentDesign({ output: modelResult.output, researchMode: detail.run.researchMode, hypothesisId: hypothesis.id, sourceSpanIds });
    const built = buildProposalFromGeneratedDesign({ runId, hypothesisStatement: hypothesis.statement, output: modelResult.output, verification: designVerification });
    const scientific = await (dependencies.createCandidate || createVerifiedScientificCandidate)({ runId, projectId: detail.run.projectId, artifactType: "experiment-proposal", stepId, content: built.proposal, sourceSpanIds: built.proposal.sourceSpanIds, createdByAgentId: agentId, idempotencyKey, verification: built.proposalVerification, approvalType: "experiment-proposal", requestedAction: "approve-experiment-proposal", rationale: "Confirm the exact model-generated, source-grounded experiment and why it should be run. Approval never grants ChemMind execution authority.", riskLevel: "researcher-execution-only" });
    return await sessionStore.completeCandidateGenerationExecution(runId, started.stateVersion, { stepId, candidateId: scientific.candidate.id, candidateVersionId: scientific.candidate.currentVersion.id, approvalId: scientific.approval.id, modelCallId: modelResult.ledger?.id || null, contextManifestId: contextManifest.id, verificationHash: designVerification.verificationHash });
  } catch (error) {
    const workflow = getWorkflowProtocol(detail.run.workflowProtocolId, detail.run.workflowProtocolVersion);
    const failureRouting = routeFailure({
      error,
      expected: "A source-grounded, single-variable Experiment Proposal passes the current Verifier and remains researcher-executed",
      strategy: { sourceTextCharacters, maxOutputTokens, hypothesisId, recoveryAction: recoveryContext ? "reduce-context" : null },
      evidence: { contextManifestIds: contextManifest?.id ? [contextManifest.id] : [], sourceSpanIds, modelCallIds: [modelResult?.ledger?.id || error.details?.modelCallId].filter(Boolean) },
      previousAttributions: detail.failureAttributions || [],
      recoveryAttemptCount: detail.recoveryAttempts?.length || 0,
      maxRecoveryAttempts: workflow?.retryRevisionBudget?.maxRetriesPerStep ?? 0
    });
    await sessionStore.failDeterministicExecution(runId, started.stateVersion, stepId, error, { modelExecutionStarted: Boolean(modelResult) || error.details?.modelExecutionStarted === true, contextManifestId: contextManifest?.id || null, modelCallId: modelResult?.ledger?.id || error.details?.modelCallId || null, failureRouting }).catch(() => {});
    throw error;
  }
}

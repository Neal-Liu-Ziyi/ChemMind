import crypto from "node:crypto";
import {
  decideWorkflowAdvance,
  defineResearchModeEvaluationCase,
  evaluateResearchModeCase,
  evaluateResearchModeSet,
  getWorkflowProtocolForResearchMode
} from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createResearchModeEvaluationCase,
  createResearchModeEvaluationRun,
  createResearchModeEvaluationSet,
  createWorkflowAdvanceEvent,
  getResearchModeEvaluationCase,
  getResearchModeEvaluationRun,
  getWorkflowAdvanceEventByIdempotencyKey,
  listResearchModeEvaluationAudit,
  listRunWorkflowAdvanceEvents
} from "../repositories/research-mode-evaluation-repository.mjs";
import {
  createAgentEvidenceDraft,
  createAgentResearchDrafts,
  planProjectAgentRun,
  retrieveAgentRunLiterature
} from "./agent-runtime-service.mjs";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function requiredText(value, field, maxLength = 1000) {
  const normalized = String(value || "").trim();
  if (!normalized || normalized.length > maxLength) throw new Error(`${field} is invalid`);
  return normalized;
}

function canonicalScenarioSnapshot(researchMode, scenario) {
  const protocol = getWorkflowProtocolForResearchMode(researchMode);
  if (!protocol || !["plan-boundary", "experiment-boundary"].includes(scenario)) {
    throw new Error("Research Mode Evaluation scenario is invalid");
  }
  const experiment = scenario === "experiment-boundary";
  return {
    run: {
      id: `EVAL-${researchMode}-${scenario}`,
      researchMode,
      workflowProtocolId: protocol.protocolId,
      workflowProtocolVersion: protocol.version,
      stateVersion: 1,
      status: experiment ? "planned" : "created"
    },
    workflowStages: protocol.workflowStages.map((stage, stageIndex) => ({
      ...stage,
      stageIndex,
      status: experiment
        ? stageIndex < 4 ? "completed" : stageIndex === 4 ? "ready" : "pending"
        : stageIndex === 0 ? "ready" : "pending"
    })),
    artifacts: [],
    approvals: []
  };
}

function outcomeForDecision(action, failed = false) {
  if (failed) return "failed";
  if (["plan-run", "retrieve-literature", "create-evidence-draft", "create-research-drafts"].includes(action)) return "executed";
  if (action === "await-researcher") return "awaiting-researcher";
  if (action === "researcher-input-required") return "researcher-input-required";
  if (["blocked", "complete", "terminal"].includes(action)) return action;
  return "failed";
}

export async function advanceAgentWorkflow(runId, payload = {}, dependencies = {}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Workflow Advance");
  const reason = requiredText(payload.reason, "reason");
  const idempotencyKey = requiredText(payload.idempotencyKey, "idempotencyKey", 240);
  const getRun = dependencies.getRun || getAgentRun;
  const prior = await (
    dependencies.getAdvanceByIdempotencyKey || getWorkflowAdvanceEventByIdempotencyKey
  )(idempotencyKey);
  if (prior) return { detail: await getRun(runId), event: prior, created: false };
  const before = await getRun(runId);
  const decision = (dependencies.decide || decideWorkflowAdvance)(before);
  let after = before;
  let error = null;
  try {
    if (decision.action === "plan-run") {
      after = await (dependencies.planRun || planProjectAgentRun)(runId);
    } else if (decision.action === "retrieve-literature") {
      after = await (dependencies.retrieveLiterature || retrieveAgentRunLiterature)(runId, {
        query: requiredText(payload.query, "query", 200),
        maxResults: Math.min(20, Math.max(1, Number(payload.maxResults || 8))),
        modelAssist: false
      });
    } else if (decision.action === "create-evidence-draft") {
      after = await (dependencies.createEvidenceDraft || createAgentEvidenceDraft)(runId);
    } else if (decision.action === "create-research-drafts") {
      after = await (dependencies.createResearchDrafts || createAgentResearchDrafts)(runId);
    }
  } catch (caught) {
    error = caught;
    after = await getRun(runId);
  }
  const outcome = outcomeForDecision(decision.action, Boolean(error));
  const resultHash = hash({
    runId,
    decisionHash: decision.decisionHash,
    runStateVersionBefore: before.run.stateVersion,
    runStateVersionAfter: after.run.stateVersion,
    outcome,
    errorCode: error?.code || null
  });
  const stored = await (dependencies.createAdvanceEvent || createWorkflowAdvanceEvent)({
    runId,
    projectId: before.run.projectId,
    researchMode: before.run.researchMode,
    protocolId: before.run.workflowProtocolId,
    protocolVersion: before.run.workflowProtocolVersion,
    runStateVersionBefore: before.run.stateVersion,
    runStateVersionAfter: after.run.stateVersion,
    stageId: decision.stageId,
    stageIndex: decision.stageIndex,
    action: decision.action,
    reasonCode: decision.reasonCode,
    reason,
    decisionHash: decision.decisionHash,
    outcome,
    resultHash,
    errorCode: error?.code || null,
    idempotencyKey
  });
  if (error) {
    error.workflowAdvanceEventId = stored.event.id;
    throw error;
  }
  return { detail: after, decision, event: stored.event, created: stored.created };
}

export async function advanceAgentWorkflowUntilGate(runId, payload = {}, dependencies = {}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for automatic safe Workflow advancement");
  const reason = requiredText(payload.reason, "reason");
  const idempotencyKey = requiredText(payload.idempotencyKey, "idempotencyKey", 240);
  const maxActions = Math.min(12, Math.max(1, Number(payload.maxActions || 8)));
  const getRun = dependencies.getRun || getAgentRun;
  const decide = dependencies.decide || decideWorkflowAdvance;
  const advance = dependencies.advance || advanceAgentWorkflow;
  const safeActions = new Set(["plan-run", "retrieve-literature", "create-evidence-draft", "create-research-drafts"]);
  let detail = await getRun(runId);
  const events = [];
  for (let index = 0; index < maxActions; index += 1) {
    const decision = decide(detail);
    if (!safeActions.has(decision.action)) return { detail, events, stop: decision, exhausted: false };
    const result = await advance(runId, { query: payload.query, maxResults: payload.maxResults, reason, idempotencyKey: `${idempotencyKey}:action-${index + 1}`, researcherConfirmed: true });
    detail = result.detail;
    if (result.event) events.push(result.event);
  }
  return { detail, events, stop: decide(detail), exhausted: true };
}

export async function getRunWorkflowAdvanceAudit(runId, dependencies = {}) {
  return { events: await (dependencies.listEvents || listRunWorkflowAdvanceEvents)(runId) };
}

export async function createModeEvaluationCase(payload = {}, dependencies = {}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Research Mode Evaluation Case");
  const researchMode = requiredText(payload.researchMode, "researchMode");
  const scenario = requiredText(payload.scenario, "scenario");
  const split = payload.split;
  const snapshot = canonicalScenarioSnapshot(researchMode, scenario);
  const expectedAction = scenario === "plan-boundary" ? "plan-run" : "researcher-input-required";
  const idempotencyKey = requiredText(payload.idempotencyKey, "idempotencyKey", 240);
  const caseId = `RMEC-${crypto.createHash("sha256").update(`${researchMode}:${scenario}:${split}`).digest("hex").slice(0, 32)}`;
  const definition = defineResearchModeEvaluationCase({
    caseId,
    split,
    runSnapshot: snapshot,
    expectedAction
  });
  return (dependencies.createCase || createResearchModeEvaluationCase)({
    id: caseId,
    researchMode,
    protocolId: definition.protocolId,
    protocolVersion: definition.protocolVersion,
    scenario,
    split,
    canonicalSnapshot: snapshot,
    expectedAction,
    caseHash: definition.caseHash,
    reason: requiredText(payload.reason, "reason"),
    idempotencyKey
  });
}

export async function executeModeEvaluationCase(caseId, payload = {}, dependencies = {}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Research Mode Evaluation Run");
  const storedCase = await (dependencies.getCase || getResearchModeEvaluationCase)(caseId);
  const definition = {
    evaluatorVersion: "research-mode-process-evaluator-v1",
    caseId: storedCase.id,
    split: storedCase.split,
    researchMode: storedCase.researchMode,
    protocolId: storedCase.protocolId,
    protocolVersion: storedCase.protocolVersion,
    runSnapshot: storedCase.canonicalSnapshot,
    expectedAction: storedCase.expectedAction,
    caseHash: storedCase.caseHash
  };
  const evaluated = evaluateResearchModeCase(definition);
  return (dependencies.createRun || createResearchModeEvaluationRun)({
    ...evaluated,
    idempotencyKey: requiredText(payload.idempotencyKey, "idempotencyKey", 240)
  });
}

export async function createModeEvaluationSet(payload = {}, dependencies = {}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Research Mode Evaluation Set");
  if (!Array.isArray(payload.evaluationRunIds) || new Set(payload.evaluationRunIds).size !== payload.evaluationRunIds.length) {
    throw new Error("Research Mode Evaluation Run IDs are invalid");
  }
  const runs = await Promise.all(payload.evaluationRunIds.map((id) => (
    dependencies.getRunEvaluation || getResearchModeEvaluationRun
  )(id)));
  const evaluated = evaluateResearchModeSet({
    runs,
    minCasesPerMode: payload.minCasesPerMode || 2
  });
  return (dependencies.createSet || createResearchModeEvaluationSet)({
    ...evaluated,
    reason: requiredText(payload.reason, "reason"),
    idempotencyKey: requiredText(payload.idempotencyKey, "idempotencyKey", 240)
  });
}

export async function getModeEvaluationAudit(dependencies = {}) {
  return (dependencies.getAudit || listResearchModeEvaluationAudit)();
}

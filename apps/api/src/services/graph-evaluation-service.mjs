import crypto from "node:crypto";
import { evaluateGraphRetrieval } from "@auto-r/agent";
import {
  validateGraphEvaluationCaseInput,
  validateGraphEvaluationRunInput
} from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  getAgentGraphQuerySnapshot
} from "../repositories/agent-graph-repository.mjs";
import {
  createAgentGraphEvaluationCase,
  createAgentGraphEvaluationRun,
  getAgentGraphEvaluationCase,
  getAgentGraphEvaluationRunByIdempotencyKey
} from "../repositories/agent-graph-evaluation-repository.mjs";

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

function assertRunReady(detail, action) {
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error(`Graph Evaluation ${action} requires a researcher-approved planned Run`);
    error.code = "GRAPH_EVALUATION_RUN_NOT_READY";
    throw error;
  }
}

function assertAuditScope(snapshot, detail, input) {
  if (snapshot.audit.runId !== detail.run.id || snapshot.audit.projectId !== detail.run.projectId
      || snapshot.audit.programId !== detail.run.programId) {
    const error = new Error("Graph Query Audit is outside the current Run/Project/Program scope");
    error.code = "GRAPH_EVALUATION_AUDIT_SCOPE_MISMATCH";
    throw error;
  }
  if (input && (snapshot.audit.agentId !== input.agentId || snapshot.audit.roleId !== input.roleId)) {
    const error = new Error("Graph Evaluation binding does not match the Graph Query Audit Agent/Role");
    error.code = "GRAPH_EVALUATION_BINDING_MISMATCH";
    throw error;
  }
  if (snapshot.audit.informationCutoff > detail.run.informationCutoff) {
    const error = new Error("Graph Query Audit information cutoff is newer than the Run cutoff");
    error.code = "GRAPH_EVALUATION_CUTOFF_MISMATCH";
    throw error;
  }
}

function returnedSourceRefs(snapshot) {
  return [...new Set([
    ...snapshot.nodes.flatMap((node) => node.sourceRefs || []),
    ...snapshot.edges.flatMap((edge) => edge.sourceRefs || [])
  ])].sort();
}

function unauthorizedLeakCount(snapshot, detail) {
  const nodeLeaks = snapshot.nodes.filter((node) => node.programId !== detail.run.programId
    || (node.projectId && node.projectId !== detail.run.projectId)
    || node.status !== "active"
    || (node.informationCutoff && node.informationCutoff > detail.run.informationCutoff)).length;
  const edgeLeaks = snapshot.edges.filter((edge) => edge.programId !== detail.run.programId
    || (edge.projectId && edge.projectId !== detail.run.projectId)
    || edge.status !== "active"
    || (edge.informationCutoff && edge.informationCutoff > detail.run.informationCutoff)).length;
  return nodeLeaks + edgeLeaks;
}

export async function createRunGraphEvaluationCase(runId, payload, dependencies = {}) {
  const input = (dependencies.validateCase || validateGraphEvaluationCaseInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  assertRunReady(detail, "Case creation");
  const snapshot = await (dependencies.getSnapshot || getAgentGraphQuerySnapshot)(input.graphQueryAuditId);
  assertAuditScope(snapshot, detail, input);
  if (hash(snapshot.audit.queryText) !== hash(input.queryText.trim())) {
    const error = new Error("Graph Evaluation Case queryText must match the Graph Query Audit");
    error.code = "GRAPH_EVALUATION_QUERY_MISMATCH";
    throw error;
  }
  return (dependencies.createCase || createAgentGraphEvaluationCase)({
    projectId: detail.run.projectId,
    sourceRunId: runId,
    agentId: input.agentId,
    roleId: input.roleId,
    informationCutoff: detail.run.informationCutoff,
    name: input.name,
    split: input.split,
    queryText: input.queryText.trim(),
    queryHash: hash(input.queryText.trim()),
    graphQueryAuditId: input.graphQueryAuditId,
    expectedNodeIds: input.expectedNodeIds,
    expectedSourceRefs: input.expectedSourceRefs,
    reason: input.reason,
    createdBy: input.agentId,
    idempotencyKey: input.idempotencyKey
  });
}

export async function executeRunGraphEvaluationCase(runId, caseId, payload, dependencies = {}) {
  const evaluationCase = await (dependencies.getCase || getAgentGraphEvaluationCase)(caseId);
  if (evaluationCase.sourceRunId !== runId) {
    const error = new Error("Graph Evaluation Case belongs to another Run");
    error.code = "GRAPH_EVALUATION_CASE_SCOPE_MISMATCH";
    throw error;
  }
  if (evaluationCase.status !== "active") {
    const error = new Error("Retired Graph Evaluation Case cannot run");
    error.code = "GRAPH_EVALUATION_CASE_RETIRED";
    throw error;
  }
  const input = (dependencies.validateRun || validateGraphEvaluationRunInput)({
    ...payload,
    researcherConfirmed: true
  });
  if (input.graphQueryAuditId !== evaluationCase.graphQueryAuditId) {
    const error = new Error("Graph Evaluation Run must use the Case Graph Query Audit");
    error.code = "GRAPH_EVALUATION_AUDIT_MISMATCH";
    throw error;
  }
  const existing = await (dependencies.getExisting || getAgentGraphEvaluationRunByIdempotencyKey)(input.idempotencyKey);
  if (existing) {
    if (existing.caseId !== caseId || existing.runId !== runId) {
      const error = new Error("Graph Evaluation Run idempotency key is bound to another Case/Run");
      error.code = "GRAPH_EVALUATION_IDEMPOTENCY_CONFLICT";
      throw error;
    }
    return existing;
  }
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  assertRunReady(detail, "execution");
  const snapshot = await (dependencies.getSnapshot || getAgentGraphQuerySnapshot)(input.graphQueryAuditId);
  assertAuditScope(snapshot, detail, { agentId: evaluationCase.agentId, roleId: evaluationCase.roleId });
  if (hash(snapshot.audit.queryText) !== evaluationCase.queryHash) {
    const error = new Error("Graph Query Audit no longer matches the Evaluation Case");
    error.code = "GRAPH_EVALUATION_QUERY_MISMATCH";
    throw error;
  }
  const returnedNodeIds = snapshot.nodes.map((node) => node.id);
  const sourceRefs = returnedSourceRefs(snapshot);
  const leakCount = unauthorizedLeakCount(snapshot, detail);
  const evaluated = evaluateGraphRetrieval({
    cases: [{
      caseId: evaluationCase.id,
      expectedNodeIds: evaluationCase.expectedNodeIds,
      returnedNodeIds,
      expectedSourceRefs: evaluationCase.expectedSourceRefs,
      returnedSourceRefs: sourceRefs,
      returnedEdgeCount: snapshot.edges.length,
      unauthorizedLeakCount: leakCount
    }]
  });
  const evaluation = evaluated.cases[0];
  const record = dependencies.createRun || createAgentGraphEvaluationRun;
  return record({
    caseId,
    runId,
    projectId: detail.run.projectId,
    graphQueryAuditId: input.graphQueryAuditId,
    evaluatorVersion: evaluated.evaluatorVersion,
    status: evaluated.status,
    metrics: evaluation,
    gates: evaluated.gates,
    returnedNodeIds,
    returnedSourceRefs: sourceRefs,
    unauthorizedLeakCount: leakCount,
    evaluationHash: evaluated.evaluationHash,
    reason: input.reason,
    createdBy: evaluationCase.agentId,
    idempotencyKey: input.idempotencyKey
  });
}

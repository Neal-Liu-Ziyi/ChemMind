import { AgentContractValidationError, validateGraphEdgeInput, validateGraphNodeInput, validateGraphQueryInput } from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { createAgentGraphEdge, createAgentGraphNode, queryAgentKnowledgeGraph } from "../repositories/agent-graph-repository.mjs";

function assertRunReady(detail, action) {
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error(`Graph ${action} requires a researcher-approved planned Run`);
    error.code = "GRAPH_RUN_NOT_READY";
    throw error;
  }
}

export async function createRunGraphNode(runId, payload) {
  const detail = await getAgentRun(runId);
  assertRunReady(detail, "node creation");
  return createAgentGraphNode({ runId, projectId: detail.run.projectId, programId: detail.run.programId, informationCutoff: detail.run.informationCutoff, input: validateGraphNodeInput(payload) });
}

export async function createRunGraphEdge(runId, payload) {
  const detail = await getAgentRun(runId);
  assertRunReady(detail, "edge creation");
  return createAgentGraphEdge({ runId, projectId: detail.run.projectId, programId: detail.run.programId, informationCutoff: detail.run.informationCutoff, input: validateGraphEdgeInput(payload) });
}

export async function queryRunGraph(runId, payload) {
  const detail = await getAgentRun(runId);
  assertRunReady(detail, "query");
  const input = validateGraphQueryInput(payload);
  return queryAgentKnowledgeGraph({ runId, projectId: detail.run.projectId, programId: detail.run.programId, informationCutoff: detail.run.informationCutoff, ...input });
}

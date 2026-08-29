import { queryAgentKnowledgeGraph } from "../repositories/agent-graph-repository.mjs";

function estimateTokens(value) {
  return Math.max(1, Math.ceil(JSON.stringify(value).length / 4));
}

function sourceRefs(result) {
  return [...new Set([
    ...(result.nodes || []).flatMap((node) => node.sourceRefs || []),
    ...(result.edges || []).flatMap((edge) => edge.sourceRefs || [])
  ])].filter(Boolean).sort();
}

export async function executeAgenticGraphBranch({ plan, planRecord, branch, run, signal = null, queryGraph = queryAgentKnowledgeGraph }) {
  if (branch.channel !== "graph") {
    const error = new Error(`Agentic channel ${branch.channel} adapter is not connected`);
    error.code = "AGENTIC_CHANNEL_ADAPTER_NOT_CONNECTED";
    error.details = { channel: branch.channel };
    throw error;
  }
  if (signal?.aborted) {
    const error = new Error("Agentic Graph branch was cancelled");
    error.code = "AGENTIC_GRAPH_BRANCH_ABORTED";
    throw error;
  }
  const result = await queryGraph({
    runId: run.id,
    projectId: run.projectId,
    programId: run.programId,
    agentId: planRecord?.agentId || "retrieval-worker",
    roleId: branch.workerRole,
    informationCutoff: run.informationCutoff,
    queryText: branch.queryText,
    startNodeIds: [],
    relationshipTypes: [],
    maxHops: 2,
    maxNodes: 100,
    createdBy: planRecord?.agentId || "retrieval-worker",
    idempotencyKey: `agentic-graph-query:${planRecord?.id || plan.planHash}:${branch.branchId}`
  });
  const refs = sourceRefs(result);
  const nodes = result.nodes || [];
  const edges = result.edges || [];
  const grounded = nodes.length > 0 && nodes.every((node) => Array.isArray(node.sourceRefs) && node.sourceRefs.length > 0)
    && edges.every((edge) => Array.isArray(edge.sourceRefs) && edge.sourceRefs.length > 0);
  return {
    observations: [{
      sourceRefs: refs,
      coverage: grounded ? 1 : 0,
      safetyPassed: true,
      permissionPassed: true,
      toolCalls: 1,
      tokens: estimateTokens({ nodeIds: nodes.map((node) => node.id), edgeIds: edges.map((edge) => edge.id), sourceRefs: refs }),
      returnArtifact: { type: "graph-retrieval-return-v1" }
    }],
    toolCalls: 1,
    tokens: estimateTokens({ nodeCount: nodes.length, edgeCount: edges.length, sourceRefs: refs }),
    returnArtifact: { type: "graph-retrieval-return-v1" }
  };
}

export async function executeAgenticRetrievalBranch(args) {
  return executeAgenticGraphBranch(args);
}

import crypto from "node:crypto";
import { loadState } from "../repositories/research-state-repository.mjs";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { createAgentGraphEdge, createAgentGraphNode } from "../repositories/agent-graph-repository.mjs";

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

function sourceRefs(...values) {
  return [...new Set(values.flat().filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))].slice(0, 50);
}

function nodeInput(entityType, entityKey, label, properties, refs, index) {
  return {
    entityType,
    entityKey,
    label,
    properties,
    sourceRefs: sourceRefs(refs),
    trustLevel: entityType === 'hypothesis' ? 'researcher-confirmed' : 'verified',
    reason: `Deterministic Graph Projection v1 from source-grounded record ${entityKey}.`,
    idempotencyKey: `graph-projection-node:${index}:${entityType}:${entityKey}:${hash({ label, properties, refs: sourceRefs(refs) })}`,
    researcherConfirmed: true
  };
}

export async function projectAgentRunKnowledgeGraph(runId) {
  const detail = await getAgentRun(runId);
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error("Graph Projection requires a researcher-approved planned Run");
    error.code = "GRAPH_RUN_NOT_READY";
    throw error;
  }
  const state = await loadState(detail.run.projectId);
  const nodeInputs = [];
  const edges = [];
  for (const evidence of state.evidence.filter((item) => item.immutable !== false)) {
    nodeInputs.push(nodeInput("evidence", `evidence:${evidence.id}`, evidence.title, {
      title: evidence.title,
      summary: evidence.summary,
      type: evidence.type,
      evidenceBasis: evidence.evidenceBasis,
      measurementChecks: evidence.provenance?.measurementChecks || null,
      recordingMode: evidence.provenance?.recordingMode || null,
      confidence: evidence.confidence,
      sourceType: evidence.sourceType,
      sourceLocator: evidence.sourceLocator
    }, [evidence.id, evidence.sourceLocator, evidence.sourceTitle], `run:${runId}`));
  }
  for (const hypothesis of state.hypotheses.filter((item) => item.status !== "retired")) {
    const refs = sourceRefs(`hypothesis:${hypothesis.id}`, hypothesis.supportingEvidence, hypothesis.opposingEvidence, hypothesis.contextEvidence);
    nodeInputs.push(nodeInput("hypothesis", `hypothesis:${hypothesis.id}`, hypothesis.title, {
      title: hypothesis.title,
      statement: hypothesis.statement,
      confidence: hypothesis.confidence,
      claimStatus: 'testable-hypothesis-not-established',
      status: hypothesis.status,
      currentVersion: hypothesis.currentVersion
    }, refs, `run:${runId}`));
    for (const evidenceId of hypothesis.supportingEvidence || []) edges.push({ source: `hypothesis:${hypothesis.id}`, target: `evidence:${evidenceId}`, type: "supports", refs: [evidenceId] });
    for (const evidenceId of hypothesis.opposingEvidence || []) edges.push({ source: `hypothesis:${hypothesis.id}`, target: `evidence:${evidenceId}`, type: "contradicts", refs: [evidenceId] });
  }
  for (const reaction of state.reactions) {
    nodeInputs.push(nodeInput("reaction", `reaction:${reaction.id}`, reaction.title, {
      title: reaction.title,
      reactionSmiles: reaction.reactionSmiles,
      canonicalReactionSmiles: reaction.canonicalReactionSmiles,
      outcome: reaction.outcome,
      yieldPercent: reaction.yieldPercent,
      temperatureC: reaction.temperatureC,
      durationHours: reaction.durationHours,
      encodingStatus: reaction.encodingStatus
    }, [reaction.sourceEvidenceId], `run:${runId}`));
    if (reaction.sourceEvidenceId) edges.push({ source: `reaction:${reaction.id}`, target: `evidence:${reaction.sourceEvidenceId}`, type: "derived-from", refs: [reaction.sourceEvidenceId] });
    for (const component of reaction.components || []) {
      const componentKey = `${component.role}:${component.canonicalSmiles || component.smiles || component.id}`;
      const componentId = hash(componentKey).slice(0, 32);
      nodeInputs.push(nodeInput("molecule", `molecule:${componentId}`, component.name || component.role, {
        role: component.role,
        smiles: component.smiles || null,
        canonicalSmiles: component.canonicalSmiles || null,
        structureStatus: component.structureStatus
      }, [reaction.sourceEvidenceId], `run:${runId}`));
      edges.push({ source: `reaction:${reaction.id}`, target: `molecule:${componentId}`, type: "uses", refs: sourceRefs(reaction.sourceEvidenceId, component.id) });
    }
  }
  for (const result of state.experimentResults) {
    nodeInputs.push(nodeInput("experiment", `experiment:${result.id}`, result.summary || `Experiment result ${result.id}`, {
      reactionOutcome: result.reactionOutcome,
      hypothesisOutcome: result.hypothesisOutcome,
      evidenceConfidence: result.evidenceConfidence,
      resultVersion: result.currentVersion || 1,
      measurementChecks: result.provenance?.measurementAnalysis?.checks || null,
      recordingMode: result.provenance?.recordingMode || null,
      observedAt: result.observedAt,
      availableToSystemAt: result.availableToSystemAt
    }, [result.evidenceId, result.reactionId, result.hypothesisId], `run:${runId}`));
    if (result.reactionId) edges.push({ source: `experiment:${result.id}`, target: `reaction:${result.reactionId}`, type: "tested-by", refs: [result.evidenceId, result.reactionId] });
    if (result.hypothesisId) edges.push({ source: `experiment:${result.id}`, target: `hypothesis:${result.hypothesisId}`, type: "supports", refs: [result.evidenceId, result.hypothesisId] });
  }
  for (const memory of detail.memoryItems.filter((item) => !["rejected", "expired", "archived", "revoked"].includes(item.effectiveStatus) && item.sourceRefs.length > 0)) {
    nodeInputs.push(nodeInput("memory", `memory:${memory.id}`, `${memory.memoryType} Memory`, {
      memoryType: memory.memoryType,
      effectiveStatus: memory.effectiveStatus,
      trustLevel: memory.trustLevel,
      confidence: memory.confidence,
      importance: memory.importance,
      ownerAgentId: memory.ownerAgentId
    }, memory.sourceRefs, `run:${runId}`));
  }
  const nodeByKey = new Map();
  let createdNodeCount = 0;
  for (const input of nodeInputs) {
    if (!input.sourceRefs.length) continue;
    const result = await createAgentGraphNode({ runId, projectId: detail.run.projectId, programId: detail.run.programId, informationCutoff: detail.run.informationCutoff, input });
    nodeByKey.set(input.entityKey, result.node);
    if (result.created) createdNodeCount += 1;
  }
  for (const relation of detail.memoryRelations) {
    edges.push({ source: `memory:${relation.sourceMemoryId}`, target: `memory:${relation.targetMemoryId}`, type: relation.relationshipType, refs: relation.sourceRefs });
  }
  let createdEdgeCount = 0;
  const edgeResults = [];
  for (const edge of edges) {
    if (!nodeByKey.has(edge.source) || !nodeByKey.has(edge.target)) continue;
    const result = await createAgentGraphEdge({
      runId,
      projectId: detail.run.projectId,
      programId: detail.run.programId,
      informationCutoff: detail.run.informationCutoff,
      input: {
        sourceNodeId: nodeByKey.get(edge.source).id,
        targetNodeId: nodeByKey.get(edge.target).id,
        relationshipType: edge.type,
        properties: { projection: "scientific-record-v1" },
        sourceRefs: sourceRefs(edge.refs),
        reason: `Deterministic Graph Projection relationship ${edge.source} ${edge.type} ${edge.target}.`,
        idempotencyKey: `graph-projection-edge:${runId}:${edge.source}:${edge.type}:${edge.target}:${hash(sourceRefs(edge.refs))}`,
        researcherConfirmed: true
      }
    });
    edgeResults.push(result.edge);
    if (result.created) createdEdgeCount += 1;
  }
  return {
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    nodeCount: nodeByKey.size,
    edgeCount: edgeResults.length,
    createdNodeCount,
    createdEdgeCount,
    nodeIds: [...nodeByKey.values()].map((node) => node.id),
    edgeIds: edgeResults.map((edge) => edge.id),
    projectionHash: hash({ nodeIds: [...nodeByKey.values()].map((node) => node.id), edgeIds: edgeResults.map((edge) => edge.id) })
  };
}

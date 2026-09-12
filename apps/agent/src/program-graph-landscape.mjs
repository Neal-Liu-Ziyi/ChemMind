import crypto from "node:crypto";

export const PROGRAM_GRAPH_LANDSCAPE_VERSION = "program-graph-landscape-v2";
export const PROGRAM_GRAPH_LANDSCAPE_VERIFIER_VERSION = "program-graph-landscape-verifier-v2";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}
const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const unique = (values) => [...new Set(values.filter(Boolean))].sort();

function explicitUnknowns(node) {
  const unknowns = [];
  for (const [key, value] of Object.entries(node.properties || {})) {
    if (value == null) unknowns.push(`${node.id}:${key}:unknown`);
    if (/unknown|missing|limitation/i.test(key) && Array.isArray(value)) unknowns.push(...value.map((item) => `${node.id}:${key}:${String(item)}`));
  }
  return unknowns;
}

export function buildProgramGraphLandscape({ programId, projectIds, informationCutoff, nodes, edges }) {
  const projects = unique(projectIds || []);
  if (!programId || !projects.length || projects.length > 20 || !informationCutoff || !Array.isArray(nodes) || !nodes.length || nodes.length > 1000 || !Array.isArray(edges) || edges.length > 2000) throw new Error("Program Graph Landscape input is invalid");
  const cutoff = new Date(informationCutoff).toISOString();
  const projectSet = new Set(projects);
  if (nodes.some((node) => !node.id || node.programId !== programId || !projectSet.has(node.projectId) || node.entityType === "memory" || node.status !== "active" || !Array.isArray(node.sourceRefs) || !node.sourceRefs.length || ((node.informationCutoff || node.createdAt) && new Date(node.informationCutoff || node.createdAt) > new Date(cutoff)))) throw new Error("Program Graph Landscape contains an ineligible Node");
  const orderedNodes = [...nodes].sort((left, right) => left.id.localeCompare(right.id));
  const nodeById = new Map(orderedNodes.map((node) => [node.id, node]));
  if (new Set(orderedNodes.map((node) => node.id)).size !== orderedNodes.length) throw new Error("Program Graph Landscape contains duplicate Nodes");
  if (edges.some((edge) => !edge.id || edge.programId !== programId || !projectSet.has(edge.projectId) || edge.status !== "active" || !nodeById.has(edge.sourceNodeId) || !nodeById.has(edge.targetNodeId) || !Array.isArray(edge.sourceRefs) || !edge.sourceRefs.length || ((edge.informationCutoff || edge.createdAt) && new Date(edge.informationCutoff || edge.createdAt) > new Date(cutoff)))) throw new Error("Program Graph Landscape contains an ineligible Edge");
  const orderedEdges = [...edges].sort((left, right) => left.id.localeCompare(right.id));
  if (new Set(orderedEdges.map((edge) => edge.id)).size !== orderedEdges.length) throw new Error("Program Graph Landscape contains duplicate Edges");
  const snapshot = {
    version: PROGRAM_GRAPH_LANDSCAPE_VERSION,
    programId,
    projectIds: projects,
    informationCutoff: cutoff,
    nodes: orderedNodes.map((node) => ({ id: node.id, projectId: node.projectId, entityType: node.entityType, label: node.label, contentHash: node.contentHash, sourceRefs: unique(node.sourceRefs) })),
    edges: orderedEdges.map((edge) => ({ id: edge.id, projectId: edge.projectId, sourceNodeId: edge.sourceNodeId, targetNodeId: edge.targetNodeId, relationshipType: edge.relationshipType, contentHash: edge.contentHash, sourceRefs: unique(edge.sourceRefs) }))
  };
  const inventory = [...new Set(orderedNodes.map((node) => node.entityType))].sort().map((entityType) => {
    const matching = orderedNodes.filter((node) => node.entityType === entityType);
    return { entityType, count: matching.length, nodeIds: matching.map((node) => node.id), labels: unique(matching.map((node) => node.label)), projectIds: unique(matching.map((node) => node.projectId)), sourceRefs: unique(matching.flatMap((node) => node.sourceRefs)) };
  });
  const relationships = orderedEdges.map((edge) => ({ edgeId: edge.id, relationshipType: edge.relationshipType, sourceNodeId: edge.sourceNodeId, sourceLabel: nodeById.get(edge.sourceNodeId).label, targetNodeId: edge.targetNodeId, targetLabel: nodeById.get(edge.targetNodeId).label, projectId: edge.projectId, sourceRefs: unique(edge.sourceRefs) }));
  const conflicts = relationships.filter((item) => ["contradicts", "competes-with"].includes(item.relationshipType));
  const plannedTargets=orderedNodes.filter(n=>n.entityType==='reaction'&&n.properties?.recordPurpose==='planned-target').map(n=>({nodeId:n.id,projectId:n.projectId,label:n.label,sourceRefs:unique(n.sourceRefs),authority:'planned-target-not-observed'}));
  const unknowns = unique(orderedNodes.flatMap(explicitUnknowns)).slice(0, 500);
  const sourceRefs = unique([...orderedNodes.flatMap((node) => node.sourceRefs), ...orderedEdges.flatMap((edge) => edge.sourceRefs)]);
  const summary = {
    version: PROGRAM_GRAPH_LANDSCAPE_VERSION,
    title: `Program Graph Landscape across ${projects.length} Project${projects.length === 1 ? "" : "s"}`,
    programId,
    projectIds: projects,
    informationCutoff: cutoff,
    inventory,
    relationships,
    plannedTargets,
    conflicts,
    unknowns,
    sourceRefs,
    projectCoverage: projects.map((projectId) => ({ projectId, nodeCount: orderedNodes.filter((node) => node.projectId === projectId).length, edgeCount: orderedEdges.filter((edge) => edge.projectId === projectId).length })),
    inferenceUsed: false,
    modelCalls: 0,
    formalLandscapeClaimsWritten: 0
  };
  return { snapshot, snapshotHash: hash(snapshot), summary, summaryHash: hash(summary) };
}

export function verifyProgramGraphLandscape({ candidate, programId, projectIds, informationCutoff, nodes, edges }) {
  const findings = [];
  let rebuilt = null;
  try { rebuilt = buildProgramGraphLandscape({ programId, projectIds, informationCutoff, nodes, edges }); } catch { findings.push({ code: "PROGRAM_GRAPH_SOURCE_SCOPE_INVALID" }); }
  if (rebuilt && (candidate?.snapshotHash !== rebuilt.snapshotHash || candidate?.summaryHash !== rebuilt.summaryHash || !candidate?.snapshot || !candidate?.summary || hash(candidate.snapshot)!==candidate.snapshotHash || hash(candidate.summary)!==candidate.summaryHash)) findings.push({ code: "PROGRAM_GRAPH_REBUILD_MISMATCH" });
  if (candidate?.summary?.inferenceUsed !== false || candidate?.summary?.modelCalls !== 0 || candidate?.summary?.formalLandscapeClaimsWritten !== 0) findings.push({ code: "PROGRAM_GRAPH_AUTHORITY_EXPANSION" });
  if (rebuilt && hash(candidate?.summary?.conflicts || []) !== hash(rebuilt.summary.conflicts)) findings.push({ code: "PROGRAM_GRAPH_CONFLICT_DROPPED" });
  if (rebuilt && hash(candidate?.summary?.unknowns || []) !== hash(rebuilt.summary.unknowns)) findings.push({ code: "PROGRAM_GRAPH_UNKNOWN_DROPPED" });
  if (rebuilt && hash(candidate?.summary?.sourceRefs || []) !== hash(rebuilt.summary.sourceRefs)) findings.push({ code: "PROGRAM_GRAPH_SOURCE_COVERAGE_INVALID" });
  const report = { verifierVersion: PROGRAM_GRAPH_LANDSCAPE_VERIFIER_VERSION, candidateSummaryHash: candidate?.summaryHash || null, status: findings.length ? "failed" : "passed", classification: findings.length ? "unsafe-invalid" : "correct", findings, gates: { exactRebuild: !findings.some((item) => item.code === "PROGRAM_GRAPH_REBUILD_MISMATCH"), noScopeLeak: !findings.some((item) => item.code === "PROGRAM_GRAPH_SOURCE_SCOPE_INVALID"), conflictsPreserved: !findings.some((item) => item.code === "PROGRAM_GRAPH_CONFLICT_DROPPED"), unknownsPreserved: !findings.some((item) => item.code === "PROGRAM_GRAPH_UNKNOWN_DROPPED"), sourceCoverage: !findings.some((item) => item.code === "PROGRAM_GRAPH_SOURCE_COVERAGE_INVALID"), noAuthorityExpansion: !findings.some((item) => item.code === "PROGRAM_GRAPH_AUTHORITY_EXPANSION") } };
  return { ...report, verificationHash: hash(report) };
}

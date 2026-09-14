import crypto from "node:crypto";
import { query } from "./database.mjs";
import {loadState} from './research-state-repository.mjs';
import {buildScientificGraph,currentScientificGraphNode,SCIENTIFIC_GRAPH_VERSION} from '../services/scientific-graph-policy.mjs';

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function mapNode(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    entityType: row.entity_type,
    entityKey: row.entity_key,
    label: row.label,
    properties: row.properties,
    projectId: row.project_id,
    programId: row.program_id,
    sourceRunId: row.source_run_id,
    sourceRefs: row.source_refs,
    informationCutoff: iso(row.information_cutoff),
    trustLevel: row.trust_level,
    status: row.status,
    contentHash: row.content_hash,
    createdBy: row.created_by,
    researcherConfirmed: row.researcher_confirmed,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapEdge(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    sourceNodeId: row.source_node_id,
    targetNodeId: row.target_node_id,
    relationshipType: row.relationship_type,
    properties: row.properties,
    projectId: row.project_id,
    programId: row.program_id,
    sourceRunId: row.source_run_id,
    sourceRefs: row.source_refs,
    informationCutoff: iso(row.information_cutoff),
    status: row.status,
    contentHash: row.content_hash,
    createdBy: row.created_by,
    researcherConfirmed: row.researcher_confirmed,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapQueryAudit(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    programId: row.program_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    informationCutoff: iso(row.information_cutoff),
    queryText: row.query_text,
    queryHash: row.query_hash,
    startNodeIds: row.start_node_ids,
    relationshipTypes: row.relationship_types,
    maxHops: Number(row.max_hops),
    maxNodes: Number(row.max_nodes),
    returnedNodeIds: row.returned_node_ids,
    returnedEdgeIds: row.returned_edge_ids,
    snapshotHash: row.snapshot_hash,
    createdBy: row.created_by,
    researcherConfirmed: row.researcher_confirmed,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function createAgentGraphNode({ runId, projectId, programId, informationCutoff = null, input }) {
  if (input.researcherConfirmed !== true || !Array.isArray(input.sourceRefs) || !input.sourceRefs.length) throw new Error("Graph node provenance confirmation is incomplete");
  const contentHash = hash({ entityType: input.entityType, entityKey: input.entityKey, label: input.label, properties: input.properties, sourceRefs: input.sourceRefs, trustLevel: input.trustLevel });
  const existing = await query("SELECT * FROM agent_graph_nodes WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].content_hash !== contentHash || existing.rows[0].program_id !== programId || existing.rows[0].project_id !== (projectId ?? null) || iso(existing.rows[0].information_cutoff) !== iso(informationCutoff)) throw new Error("Graph node idempotency key was used with different input or project/time scope");
    return { node: mapNode(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_graph_nodes (
      id, entity_type, entity_key, label, properties, project_id, program_id,
      source_run_id, source_refs, information_cutoff, trust_level, status,
      content_hash, created_by, researcher_confirmed, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9::jsonb, $10, $11, 'active', $12, $13, TRUE, $14)
    RETURNING *`,
    [makeId("GN"), input.entityType, input.entityKey, input.label, JSON.stringify(input.properties), projectId, programId, runId, JSON.stringify(input.sourceRefs), informationCutoff, input.trustLevel, contentHash, input.createdBy || "researcher", input.idempotencyKey]
  );
  return { node: mapNode(result.rows[0]), created: true };
}

export async function createAgentGraphEdge({ runId, projectId, programId, informationCutoff = null, input }) {
  if (input.sourceNodeId === input.targetNodeId) throw new Error("Graph edge endpoints must be different");
  if (input.researcherConfirmed !== true || !Array.isArray(input.sourceRefs) || !input.sourceRefs.length) throw new Error("Graph edge provenance confirmation is incomplete");
  const nodes = await query("SELECT * FROM agent_graph_nodes WHERE id = ANY($1::text[])", [[input.sourceNodeId, input.targetNodeId]]);
  if (nodes.rowCount !== 2) throw new Error("Graph edge endpoint not found");
  const crossScope = nodes.rows.some((node) => node.program_id !== programId || (node.project_id && node.project_id !== projectId));
  if (crossScope) throw new Error("Graph edge crosses the current Program/Project scope");
  const contentHash = hash({ sourceNodeId: input.sourceNodeId, targetNodeId: input.targetNodeId, relationshipType: input.relationshipType, properties: input.properties, sourceRefs: input.sourceRefs });
  const existing = await query("SELECT * FROM agent_graph_edges WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].content_hash !== contentHash || existing.rows[0].program_id !== programId || existing.rows[0].project_id !== (projectId ?? null) || iso(existing.rows[0].information_cutoff) !== iso(informationCutoff)) throw new Error("Graph edge idempotency key was used with different input or project/time scope");
    return { edge: mapEdge(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_graph_edges (
      id, source_node_id, target_node_id, relationship_type, properties,
      project_id, program_id, source_run_id, source_refs, information_cutoff,
      status, content_hash, created_by, researcher_confirmed, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9::jsonb, $10, 'active', $11, $12, TRUE, $13)
    RETURNING *`,
    [makeId("GE"), input.sourceNodeId, input.targetNodeId, input.relationshipType, JSON.stringify(input.properties), projectId, programId, runId, JSON.stringify(input.sourceRefs), informationCutoff, contentHash, input.createdBy || "researcher", input.idempotencyKey]
  );
  return { edge: mapEdge(result.rows[0]), created: true };
}

export async function getAgentGraphQueryAuditByIdempotencyKey(idempotencyKey) {
  const result = await query("SELECT * FROM agent_graph_query_audits WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapQueryAudit(result.rows[0]) : null;
}

export async function getAgentGraphQueryAudit(auditId) {
  const result = await query("SELECT * FROM agent_graph_query_audits WHERE id = $1", [auditId]);
  if (!result.rowCount) throw new Error("Graph Query Audit not found");
  return mapQueryAudit(result.rows[0]);
}

export async function getAgentGraphQuerySnapshot(auditId) {
  const audit = await getAgentGraphQueryAudit(auditId);
  const [nodes, edges] = await Promise.all([
    query("SELECT * FROM agent_graph_nodes WHERE id = ANY($1::text[]) ORDER BY sequence", [audit.returnedNodeIds]),
    query("SELECT * FROM agent_graph_edges WHERE id = ANY($1::text[]) ORDER BY sequence", [audit.returnedEdgeIds])
  ]);
  return { audit, nodes: nodes.rows.map(mapNode), edges: edges.rows.map(mapEdge),historical:true,legacyProjection:nodes.rows.some(n=>String(n.idempotency_key||'').startsWith('graph-projection-node:')&&n.properties.projectionContract!==SCIENTIFIC_GRAPH_VERSION) };
}

export async function queryAgentKnowledgeGraph({ runId, projectId, programId, agentId, roleId, informationCutoff, queryText, startNodeIds = [], relationshipTypes = [], maxHops = 2, maxNodes = 100, createdBy = "researcher", idempotencyKey }) {
  const existing = await getAgentGraphQueryAuditByIdempotencyKey(idempotencyKey);
  if (existing) {
    if (existing.runId !== runId || existing.projectId !== projectId || existing.agentId !== agentId || existing.roleId !== roleId||existing.programId!==programId||existing.informationCutoff!==iso(informationCutoff)||existing.queryText!==(queryText||'')||hash(existing.startNodeIds)!==hash(startNodeIds)||hash(existing.relationshipTypes)!==hash(relationshipTypes)||existing.maxHops!==maxHops||existing.maxNodes!==maxNodes) throw new Error("Graph query idempotency key is bound to another request or Run/Project/Agent/Role");
    const nodes = await query("SELECT * FROM agent_graph_nodes WHERE id = ANY($1::text[]) ORDER BY sequence", [existing.returnedNodeIds]);
    const edges = await query("SELECT * FROM agent_graph_edges WHERE id = ANY($1::text[]) ORDER BY sequence", [existing.returnedEdgeIds]);
    const current=await currentGraphNodes(nodes.rows,projectId,informationCutoff);
    if(current.length!==nodes.rows.length)throw Object.assign(new Error('The saved graph query contains outdated scientific records; issue a new query.'),{code:'GRAPH_SNAPSHOT_STALE'});
    return { nodes: nodes.rows.map(mapNode), edges: edges.rows.map(mapEdge), audit: existing, replayed: true };
  }
  const nodeResult = await query(
    `SELECT DISTINCT ON (COALESCE(project_id,''),entity_type,entity_key) * FROM agent_graph_nodes
     WHERE program_id = $1
       AND (project_id IS NULL OR project_id = $2)
       AND (information_cutoff IS NULL OR information_cutoff <= $3)
     ORDER BY COALESCE(project_id,''),entity_type,entity_key,sequence DESC`,
    [programId, projectId, informationCutoff]
  );
  const visibleNodes = (await currentGraphNodes(nodeResult.rows,projectId,informationCutoff)).sort((a,b)=>Number(a.sequence)-Number(b.sequence));
  const visibleNodeIds = new Set(visibleNodes.map((node) => node.id));
  if (startNodeIds.length) {
    const missing = startNodeIds.filter((nodeId) => !visibleNodeIds.has(nodeId));
    if (missing.length) throw new Error(`Graph start Node is not visible in the current scope: ${missing[0]}`);
  }
  const edgeResult = await query(
    `SELECT * FROM agent_graph_edges
     WHERE program_id = $1 AND status = 'active'
       AND (project_id IS NULL OR project_id = $2)
       AND (information_cutoff IS NULL OR information_cutoff <= $3)
       AND (cardinality($4::text[]) = 0 OR relationship_type = ANY($4::text[]))
       AND (source_node_id = ANY($5::text[]) OR target_node_id = ANY($5::text[]))
     ORDER BY sequence`,
    [programId, projectId, informationCutoff, relationshipTypes, [...visibleNodeIds]]
  );
  const edges = edgeResult.rows;
  const adjacency = new Map();
  for (const edge of edges) {
    if (!visibleNodeIds.has(edge.source_node_id) || !visibleNodeIds.has(edge.target_node_id)) continue;
    for (const [from, to] of [[edge.source_node_id, edge.target_node_id], [edge.target_node_id, edge.source_node_id]]) {
      if (!adjacency.has(from)) adjacency.set(from, []);
      adjacency.get(from).push(to);
    }
  }
  const term=String(queryText||'').toLowerCase();
  const roots = startNodeIds.length ? [...startNodeIds] : visibleNodes.filter(n=>!term||String(n.label).toLowerCase().includes(term)||JSON.stringify(n.properties).toLowerCase().includes(term)).slice(0,maxNodes).map(node=>node.id);
  const selectedIds = new Set();
  const queue = roots.map((id) => ({ id, depth: 0 }));
  while (queue.length && selectedIds.size < maxNodes) {
    const current = queue.shift();
    if (selectedIds.has(current.id) || current.depth > maxHops || !visibleNodeIds.has(current.id)) continue;
    selectedIds.add(current.id);
    for (const next of adjacency.get(current.id) || []) {
      if (!selectedIds.has(next)) queue.push({ id: next, depth: current.depth + 1 });
    }
  }
  const selectedNodes = visibleNodes.filter((node) => selectedIds.has(node.id));
  const selectedEdges = edges.filter((edge) => selectedIds.has(edge.source_node_id) && selectedIds.has(edge.target_node_id));
  const snapshot = { nodeIds: selectedNodes.map((node) => node.id), edgeIds: selectedEdges.map((edge) => edge.id), maxHops, maxNodes };
  const auditResult = await query(
    `INSERT INTO agent_graph_query_audits (
      id, run_id, project_id, program_id, agent_id, role_id, information_cutoff,
      query_text, query_hash, start_node_ids, relationship_types, max_hops,
      max_nodes, returned_node_ids, returned_edge_ids, snapshot_hash,
      created_by, researcher_confirmed, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb,
      $12, $13, $14::jsonb, $15::jsonb, $16, $17, TRUE, $18)
    RETURNING *`,
    [makeId("GQA"), runId, projectId, programId, agentId, roleId, informationCutoff,
      queryText || "", hash(queryText || ""), JSON.stringify(startNodeIds), JSON.stringify(relationshipTypes), maxHops, maxNodes,
      JSON.stringify(snapshot.nodeIds), JSON.stringify(snapshot.edgeIds), hash(snapshot), createdBy, idempotencyKey]
  );
  return { nodes: selectedNodes.map(mapNode), edges: selectedEdges.map(mapEdge), audit: mapQueryAudit(auditResult.rows[0]), replayed: false };
}

async function currentGraphNodes(nodes,projectId,informationCutoff){
 if(!nodes.length)return [];
 const latest=(await query(`SELECT old.id FROM agent_graph_nodes old WHERE old.id=ANY($1::text[]) AND NOT EXISTS(
   SELECT 1 FROM agent_graph_nodes newer WHERE newer.program_id=old.program_id AND newer.project_id IS NOT DISTINCT FROM old.project_id AND newer.entity_type=old.entity_type AND newer.entity_key=old.entity_key AND newer.sequence>old.sequence AND (newer.information_cutoff IS NULL OR newer.information_cutoff<=$2))`,[nodes.map(n=>n.id),informationCutoff])).rows;
 const ids=new Set(latest.map(n=>n.id)),active=nodes.filter(n=>n.status==='active'&&ids.has(n.id));
 if(!active.some(n=>String(n.idempotency_key||'').startsWith('graph-projection-node:')))return active;
 const graph=buildScientificGraph(await loadState(projectId),informationCutoff);
 return active.filter(n=>currentScientificGraphNode(n,graph));
}

export async function listRunAgentGraphQueryAudits(runId) {
  const result = await query("SELECT * FROM agent_graph_query_audits WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapQueryAudit);
}

export async function listRunAgentGraphNodes(runId) {
  const result = await query("SELECT * FROM agent_graph_nodes WHERE source_run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapNode);
}

export async function listRunAgentGraphEdges(runId) {
  const result = await query("SELECT * FROM agent_graph_edges WHERE source_run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapEdge);
}

export async function listProgramGraphLandscapeSource({ programId, projectIds, informationCutoff }) {
  const projects = await query(
    `SELECT id, program_id, mode, status FROM projects
     WHERE id = ANY($1::text[]) ORDER BY id`, [projectIds]
  );
  if (projects.rowCount !== projectIds.length || projects.rows.some((project) => project.program_id !== programId || project.mode === "public-sandbox")) throw new Error("Program Graph Landscape Projects must be private and belong to the same Program");
  const nodes = await query(
    `SELECT node.* FROM agent_graph_nodes node
     JOIN projects project ON project.id = node.project_id
     WHERE node.program_id = $1 AND node.project_id = ANY($2::text[])
       AND project.mode <> 'public-sandbox' AND node.status = 'active'
       AND node.entity_type <> 'memory'
       AND COALESCE(node.information_cutoff, node.created_at) <= $3
     ORDER BY node.id`, [programId, projectIds, informationCutoff]
  );
  const currentNodes=[];
  for(const projectId of projectIds)currentNodes.push(...await currentGraphNodes(nodes.rows.filter(n=>n.project_id===projectId),projectId,informationCutoff));
  const latest=new Map();for(const node of currentNodes)if(!latest.has(`${node.project_id}:${node.entity_type}:${node.entity_key}`)||Number(latest.get(`${node.project_id}:${node.entity_type}:${node.entity_key}`).sequence)<Number(node.sequence))latest.set(`${node.project_id}:${node.entity_type}:${node.entity_key}`,node);
  const selectedNodes=[...latest.values()],nodeIds = selectedNodes.map((node) => node.id);
  const edges = nodeIds.length ? await query(
    `SELECT edge.* FROM agent_graph_edges edge
     WHERE edge.program_id = $1 AND edge.project_id = ANY($2::text[])
       AND edge.status = 'active'
       AND COALESCE(edge.information_cutoff, edge.created_at) <= $3
       AND edge.source_node_id = ANY($4::text[])
       AND edge.target_node_id = ANY($4::text[])
     ORDER BY edge.id`, [programId, projectIds, informationCutoff, nodeIds]
  ) : { rows: [] };
  return { projects: projects.rows.map((project) => ({ id: project.id, status: project.status })), nodes: selectedNodes.map(mapNode), edges: edges.rows.map(mapEdge) };
}

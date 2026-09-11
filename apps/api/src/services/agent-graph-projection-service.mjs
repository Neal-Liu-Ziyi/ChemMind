import {loadState} from '../repositories/research-state-repository.mjs';
import {getAgentRun} from '../repositories/agent-runtime-repository.mjs';
import {createAgentGraphEdge,createAgentGraphNode} from '../repositories/agent-graph-repository.mjs';
import {buildScientificGraph,scientificGraphHash,SCIENTIFIC_GRAPH_VERSION} from './scientific-graph-policy.mjs';
export async function projectAgentRunKnowledgeGraph(runId,deps={}){
 const detail=await(deps.getRun||getAgentRun)(runId);
 if(detail.run.status!=='planned'||detail.run.verifiedState.planApproved!==true)throw Object.assign(new Error('Graph Projection requires a researcher-approved planned Run'),{code:'GRAPH_RUN_NOT_READY'});
 const state=await(deps.loadState||loadState)(detail.run.projectId),graph=buildScientificGraph(state,detail.run.informationCutoff),nodeByKey=new Map();let createdNodeCount=0,createdEdgeCount=0;const edgeResults=[];
 for(const n of graph.nodes){
  const input={...n,reason:'Project a current recorded scientific object; no new scientific validation.',idempotencyKey:`graph-projection-node:${SCIENTIFIC_GRAPH_VERSION}:${detail.run.projectId}:${scientificGraphHash(n)}`,researcherConfirmed:true};
  const result=await(deps.createNode||createAgentGraphNode)({runId,projectId:detail.run.projectId,programId:detail.run.programId,informationCutoff:n.properties.availableToSystemAt,input});nodeByKey.set(n.entityKey,{...result.node,availableToSystemAt:n.properties.availableToSystemAt});if(result.created)createdNodeCount++;
 }
 for(const e of graph.edges){
  const sourceNodeId=nodeByKey.get(e.source).id,targetNodeId=nodeByKey.get(e.target).id,properties={projection:SCIENTIFIC_GRAPH_VERSION,...e.properties};
  const input={sourceNodeId,targetNodeId,relationshipType:e.type,properties,sourceRefs:e.refs,reason:'Preserve the recorded relationship and its interpretation boundary.',researcherConfirmed:true,idempotencyKey:`graph-projection-edge:${SCIENTIFIC_GRAPH_VERSION}:${scientificGraphHash([sourceNodeId,targetNodeId,e.type,properties,e.refs])}`};
  const availableToSystemAt=new Date(Math.max(Date.parse(nodeByKey.get(e.source).availableToSystemAt),Date.parse(nodeByKey.get(e.target).availableToSystemAt))).toISOString();
  const result=await(deps.createEdge||createAgentGraphEdge)({runId,projectId:detail.run.projectId,programId:detail.run.programId,informationCutoff:availableToSystemAt,input});edgeResults.push(result.edge);if(result.created)createdEdgeCount++;
 }
 const finalGraph=buildScientificGraph(await(deps.loadState||loadState)(detail.run.projectId),detail.run.informationCutoff);if(scientificGraphHash(finalGraph)!==scientificGraphHash(graph))throw Object.assign(new Error('Scientific records changed during graph projection; project again from current records.'),{code:'GRAPH_SOURCE_CHANGED'});
 return {runId,projectId:detail.run.projectId,programId:detail.run.programId,nodeCount:nodeByKey.size,edgeCount:edgeResults.length,createdNodeCount,createdEdgeCount,nodeIds:[...nodeByKey.values()].map(n=>n.id),edgeIds:edgeResults.map(e=>e.id),projectionHash:scientificGraphHash({version:SCIENTIFIC_GRAPH_VERSION,nodes:[...nodeByKey.values()].map(n=>n.id),edges:edgeResults.map(e=>e.id)}),projectionVersion:SCIENTIFIC_GRAPH_VERSION,scientificValidation:'not-performed'};
}

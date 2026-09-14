import {randomUUID} from 'node:crypto';
import {query} from './database.mjs';
import {loadState} from './research-state-repository.mjs';
import {currentRecordSources} from './current-record-sources.mjs';
import {buildScientificGraph,scientificGraphHash,traverseScientificGraph} from '../services/scientific-graph-policy.mjs';

async function capture(projectId,signal){
 signal?.throwIfAborted();const state=await loadState(projectId);signal?.throwIfAborted();
 if(state.project.id!==projectId||state.project.mode==='public-sandbox')throw new Error('Select a private research project for its record graph.');
 const cutoff=new Date().toISOString(),records=(state.evidence||[]).filter(e=>e.projectId===projectId&&!e.supersededByEvidenceId&&Date.parse(e.availableToSystemAt)<=Date.parse(cutoff));
 if(records.length>2000)throw new Error('Record graph source verification limit exceeded.');
 const proof=await currentRecordSources({query},projectId,records.map(e=>e.id),{signal}),available=new Set(proof.checks.filter(c=>c.sourceAvailable).map(c=>c.id));signal?.throwIfAborted();
 const scope={...state,evidence:records,hypotheses:state.hypotheses.filter(h=>h.projectId===projectId),reactions:state.reactions.filter(r=>r.projectId===projectId),experimentResults:state.experimentResults.filter(r=>r.projectId===projectId)};
 const recordStateHash=scientificGraphHash(buildScientificGraph(scope,cutoff)),graph=buildScientificGraph({...scope,evidence:records.filter(e=>available.has(e.id))},cutoff);
 if(graph.nodes.length>5000||graph.edges.length>10000)throw new Error('Record graph size limit exceeded.');
 const sources=proof.checks.map(c=>({id:c.id,label:c.label||c.id,sourceAvailable:c.sourceAvailable,reason:c.reason,sourceFingerprint:c.sourceFingerprint})).sort((a,b)=>a.id.localeCompare(b.id));
 const payload={version:'workspace-record-graph-v2',projectId,recordStateHash,graph,sources,authority:'Automatically derived from current formal records; no new scientific approval or experimental result.'};
 return {payload,hash:scientificGraphHash(payload),checkedAt:cutoff};
}

export async function getWorkspaceRecordGraph(projectId,{queryText='',snapshotId=null,expectedRecordHash=null,signal}={}){
 signal?.throwIfAborted();
 if(typeof queryText!=='string'||queryText.length>2000||snapshotId!==null&&(typeof snapshotId!=='string'||snapshotId.length>100))throw new Error('Invalid record graph request.');
 const first=await capture(projectId,signal);signal?.throwIfAborted();
 if(expectedRecordHash!==null&&expectedRecordHash!==first.payload.recordStateHash)throw Object.assign(new Error('Formal records changed since the retained chat input; start a fresh analysis.'),{code:'GRAPH_SOURCE_CHANGED'});
 let row;
 if(snapshotId){row=(await query('SELECT * FROM workspace_record_graph_snapshots WHERE project_id=$1 AND id=$2',[projectId,snapshotId])).rows[0];if(!row)throw new Error('Record graph snapshot not found in this project.');}
 else{
  row=(await query('INSERT INTO workspace_record_graph_snapshots(id,project_id,snapshot_hash,projection_version,payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT(project_id,snapshot_hash) DO NOTHING RETURNING *',[`WRG-${randomUUID()}`,projectId,first.hash,first.payload.graph.version,first.payload])).rows[0];
  if(!row)row=(await query('SELECT * FROM workspace_record_graph_snapshots WHERE project_id=$1 AND snapshot_hash=$2',[projectId,first.hash])).rows[0];
 }
 if(!row||row.payload.projectId!==projectId||scientificGraphHash(row.payload)!==row.snapshot_hash)throw new Error('Record graph snapshot integrity check failed.');
 // A graph saved just before an intervening source change remains historical;
 // it must never be returned as a verified current graph.
 const latest=await capture(projectId,signal);
 if(first.hash!==latest.hash)throw Object.assign(new Error('Research records or original sources changed; refresh the record graph.'),{code:'GRAPH_SOURCE_CHANGED'});
 const graph=row.payload.graph,selection=queryText.trim()?traverseScientificGraph(graph,{queryText,maxHops:2,maxNodes:80}):{nodes:graph.nodes.slice(0,80),paths:[]};
 const keys=new Set(selection.nodes.map(n=>n.entityKey)),edges=graph.edges.filter(e=>keys.has(e.source)&&keys.has(e.target)).slice(0,160);
 const history=(await query('SELECT id,snapshot_hash,created_at FROM workspace_record_graph_snapshots WHERE project_id=$1 ORDER BY created_at DESC,id DESC LIMIT 10',[projectId])).rows;
 signal?.throwIfAborted();
 return {snapshot:{id:row.id,hash:row.snapshot_hash,createdAt:row.created_at,current:row.snapshot_hash===latest.hash},recordStateHash:row.payload.recordStateHash||null,checkedAt:latest.checkedAt,version:row.payload.version,authority:row.payload.authority,counts:{nodes:graph.nodes.length,edges:graph.edges.length},nodes:selection.nodes,edges,paths:selection.paths,limited:selection.nodes.length<graph.nodes.length||edges.length<graph.edges.length,unavailableSources:row.payload.sources.filter(s=>!s.sourceAvailable),history:history.map(h=>({id:h.id,createdAt:h.created_at,current:h.snapshot_hash===latest.hash}))};
}

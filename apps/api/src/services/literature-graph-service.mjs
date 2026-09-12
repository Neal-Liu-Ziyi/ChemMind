import {currentProjectChunks} from '../repositories/chunk-dense-repository.mjs';
import {getProjectKnowledgeCards} from '../repositories/literature-card-repository.mjs';
import {canonicalHybridRows} from './hybrid-chunk-policy.mjs';
import {buildLiteratureSourceGraph,traverseLiteratureSourceGraph} from './literature-graph-policy.mjs';

// Evaluation adapter only. Default workspace retrieval does not select this
// candidate graph before relation/retrieval quality acceptance.
export async function retrieveLiteratureGraphChunks(projectId,request,deps={}){
 const {documentIds=null,excludeIds=[],queryText,maxResults=40,maxHops=3,signal}=request;
 if(typeof queryText!=='string'||!queryText.trim()||queryText.length>2000||!Number.isInteger(maxHops)||maxHops<1||maxHops>3)throw new Error('Invalid literature graph query');
 if(documentIds!==null&&(!Array.isArray(documentIds)||documentIds.length>200||documentIds.some(id=>typeof id!=='string'))||!Array.isArray(excludeIds)||excludeIds.some(id=>typeof id!=='string')||excludeIds.length>5000||!Number.isInteger(maxResults)||maxResults<1||maxResults>100)throw new Error('Invalid literature graph scope');
 const scope={documentIds,excludeIds};
 const load=async()=>{signal?.throwIfAborted();const rows=canonicalHybridRows(await(deps.rows||currentProjectChunks)(projectId,scope),scope);const ids=[...new Set(rows.map(r=>r.document_id))];const library=ids.length?await(deps.cards||getProjectKnowledgeCards)(projectId,ids):{cards:[]};signal?.throwIfAborted();return {rows,graph:buildLiteratureSourceGraph(library.cards.filter(c=>ids.includes(c.documentId)),rows)};};
 const first=await load(),traversal=traverseLiteratureSourceGraph(first.graph,{queryText,maxHops,maxNodes:200,maxSeeds:6}),selected=traversal.sourceIds.slice(0,maxResults),current=await load();
 if(first.graph.hash!==current.graph.hash)throw Object.assign(new Error('文献来源或条目已变化，请重新构建当前来源关系图。'),{code:'PAPER_SOURCE_CHANGED'});
 return {rows:selected.map((id,i)=>({...current.rows.find(r=>r.id===id),graphRank:i+1,graphPath:traversal.paths.find(p=>p.id===`chunk:${id}`)})),trace:{version:first.graph.version,graphHash:first.graph.hash,nodes:first.graph.nodes.length,edges:first.graph.edges.length,issues:first.graph.issues,seeds:traversal.seeds,paths:traversal.paths.filter(p=>selected.includes(p.id.replace(/^chunk:/,''))),limited:traversal.limited||traversal.sourceIds.length>maxResults,scope:first.graph.scope,scientificRelationValidation:'not-performed',defaultRetrievalEnabled:false}};
}

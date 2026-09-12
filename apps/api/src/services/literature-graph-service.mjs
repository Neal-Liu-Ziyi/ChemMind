import {currentProjectChunks} from '../repositories/chunk-dense-repository.mjs';
import {getProjectKnowledgeCards} from '../repositories/literature-card-repository.mjs';
import {canonicalHybridRows} from './hybrid-chunk-policy.mjs';
import {buildLiteratureSourceGraph,traverseLiteratureSourceGraph} from './literature-graph-policy.mjs';
import {query,withTransaction} from '../repositories/database.mjs';
import {applyExperimentReviews} from './literature-experiment-policy.mjs';
import {linkedEntryContextRows,checkEntryContextBindings} from './literature-entry-context.mjs';

async function currentEntryGraph(projectId,documentIds,rows,client={query}){
 const current=canonicalHybridRows(rows||await currentProjectChunks(projectId,{documentIds},client),{documentIds});
 if(!current.length)return {rows:[],graph:buildLiteratureSourceGraph([],[])};
 const saved=(await client.query('SELECT card FROM literature_knowledge_cards WHERE chunk_set_id=ANY($1::text[])',[[...new Set(current.map(r=>r.chunk_set_id||r.set_id))]])).rows;
 const reviews=(await client.query('SELECT * FROM literature_experiment_reviews WHERE project_id=$1 AND document_id=ANY($2::text[]) ORDER BY version',[projectId,documentIds])).rows;
 const cards=saved.map(r=>applyExperimentReviews(r.card,reviews.filter(v=>v.document_id===r.card.documentId)));
 return {rows:current,graph:buildLiteratureSourceGraph(cards,current)};
}
export async function expandLiteratureEntryContext(projectId,anchors,rows){
 const documentIds=[...new Set(anchors.map(r=>r.document_id))];if(!documentIds.length)return {rows:[],omitted:0};
 const current=await currentEntryGraph(projectId,documentIds,rows);return linkedEntryContextRows(current.graph,anchors,current.rows);
}
export async function verifyLiteratureEntryContext(projectId,sources,client){
 const selected=sources.filter(s=>(s.evidenceUnits||[s]).some(u=>u.graphContext));if(!selected.length)return;
 if(!client)return withTransaction(c=>verifyLiteratureEntryContext(projectId,sources,c));
 try{await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`literature-review:${projectId}`]);const current=await currentEntryGraph(projectId,[...new Set(selected.map(s=>s.documentId))],undefined,client);checkEntryContextBindings(current.graph,selected);}
 catch(error){throw Object.assign(new Error('关联的文献条目或来源说明已变化，请重新核查。'),{code:'PAPER_SOURCE_CHANGED',cause:error});}
}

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

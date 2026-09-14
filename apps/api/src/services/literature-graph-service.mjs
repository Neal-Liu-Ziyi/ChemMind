import {currentProjectChunks} from '../repositories/chunk-dense-repository.mjs';
import {getProjectKnowledgeCards} from '../repositories/literature-card-repository.mjs';
import {canonicalHybridRows} from './hybrid-chunk-policy.mjs';
import {buildLiteratureSourceGraph,traverseLiteratureSourceGraph} from './literature-graph-policy.mjs';
import {query,withTransaction} from '../repositories/database.mjs';
import {applyExperimentReviews} from './literature-experiment-policy.mjs';
import {linkedEntryContextRows,checkEntryContextBindings} from './literature-entry-context.mjs';
import {scientificGraphHash} from './scientific-graph-policy.mjs';
import {currentReviewedSemanticRoles} from './semantic-role-service.mjs';
import {attachCurrentRoleEntryBindings} from './semantic-role-entry-service.mjs';
import {SEMANTIC_ROLE_VERSION} from './semantic-role-drafts.mjs';
export const workspaceSourceGraphEnabled=()=>process.env.AUTO_R_ENABLE_WORKSPACE_SOURCE_GRAPH==='true';
export async function workspaceSourceGraphMode(projectId,documentIds=null,client={query}){
 if(workspaceSourceGraphEnabled())return 'all';
 if(process.env.AUTO_R_ENABLE_WORKSPACE_SOURCE_GRAPH==='false'||Array.isArray(documentIds)&&!documentIds.length)return 'disabled';
 const found=(await client.query(`SELECT 1 FROM literature_role_entry_reviews b
 JOIN literature_role_drafts d ON d.id=b.draft_id AND d.project_id=b.project_id
 JOIN literature_role_reviews r ON r.id=b.binding->'role'->>'reviewId' AND r.draft_id=d.id AND r.role_id=b.role_id AND r.project_id=b.project_id
 JOIN projects p ON p.id=b.project_id JOIN research_programs g ON g.id=p.program_id
 JOIN project_literature_links l ON l.project_id=p.id AND l.document_id=d.document_id
 JOIN literature_documents doc ON doc.id=l.document_id AND doc.program_id=p.program_id
 WHERE b.project_id=$1 AND ($2::text[] IS NULL OR doc.id=ANY($2)) AND b.binding IS NOT NULL
 AND d.state='completed' AND r.decision='accepted' AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND doc.lifecycle_status='active'
 AND d.input->'context'->>'version'=$3
 AND b.binding->>'setId'=(SELECT s.id FROM literature_chunk_sets s WHERE s.extraction_id=(SELECT e.id FROM literature_extractions e WHERE e.document_id=doc.id AND e.source_sha256=doc.sha256 AND e.state='completed' ORDER BY e.created_at DESC,e.id DESC LIMIT 1) ORDER BY s.created_at DESC,s.id DESC LIMIT 1)
 AND NOT EXISTS(SELECT 1 FROM literature_role_entry_reviews n WHERE n.project_id=b.project_id AND n.draft_id=b.draft_id AND n.role_id=b.role_id AND n.version>b.version)
 AND NOT EXISTS(SELECT 1 FROM literature_role_reviews n WHERE n.project_id=r.project_id AND n.draft_id=r.draft_id AND n.role_id=r.role_id AND n.version>r.version)
 LIMIT 1`,[projectId,documentIds,SEMANTIC_ROLE_VERSION])).rowCount;
 return found?'reviewed':'disabled';
}

async function currentEntryGraph(projectId,documentIds,rows,client={query}){
 const current=canonicalHybridRows(rows||await currentProjectChunks(projectId,{documentIds},client),{documentIds});
 if(!current.length)return {rows:[],graph:buildLiteratureSourceGraph([],[])};
 const saved=(await client.query('SELECT card FROM literature_knowledge_cards WHERE chunk_set_id=ANY($1::text[])',[[...new Set(current.map(r=>r.chunk_set_id||r.set_id))]])).rows;
 const reviews=(await client.query('SELECT * FROM literature_experiment_reviews WHERE project_id=$1 AND document_id=ANY($2::text[]) ORDER BY version',[projectId,documentIds])).rows;
 const cards=saved.map(r=>applyExperimentReviews(r.card,reviews.filter(v=>v.document_id===r.card.documentId)));
 const roles=await attachCurrentRoleEntryBindings(projectId,await currentReviewedSemanticRoles(projectId,[...new Set(current.map(r=>r.document_id))],{client}),cards,current,client);
 return {rows:current,graph:buildLiteratureSourceGraph(cards,current,roles)};
}
export async function expandLiteratureEntryContext(projectId,anchors,rows){
 const documentIds=[...new Set(anchors.map(r=>r.document_id))];if(!documentIds.length)return {rows:[],omitted:0};
 const current=await currentEntryGraph(projectId,documentIds,rows);return linkedEntryContextRows(current.graph,anchors,current.rows);
}
export async function verifyLiteratureEntryContext(projectId,sources,client){
 const selected=sources.filter(s=>(s.evidenceUnits||[s]).some(u=>u.graphContext));if(!selected.length)return;
 if(!client)return withTransaction(c=>verifyLiteratureEntryContext(projectId,sources,c));
 try{await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`literature-review:${projectId}`]);await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`semantic-role:${projectId}`]);const current=await currentEntryGraph(projectId,[...new Set(selected.map(s=>s.documentId))],undefined,client);checkEntryContextBindings(current.graph,selected);}
 catch(error){throw Object.assign(new Error('关联的文献条目或来源说明已变化，请重新核查。'),{code:'PAPER_SOURCE_CHANGED',cause:error});}
}

// The workspace opt-in uses source provenance, never inferred reaction edges.
export async function retrieveLiteratureGraphChunks(projectId,request,deps={}){
 const {documentIds=null,excludeIds=[],queryText,maxResults=40,maxHops=3,signal}=request;
 if(typeof queryText!=='string'||!queryText.trim()||queryText.length>2000||!Number.isInteger(maxHops)||maxHops<1||maxHops>3)throw new Error('Invalid literature graph query');
 if(documentIds!==null&&(!Array.isArray(documentIds)||documentIds.length>200||documentIds.some(id=>typeof id!=='string'))||!Array.isArray(excludeIds)||excludeIds.some(id=>typeof id!=='string')||excludeIds.length>5000||!Number.isInteger(maxResults)||maxResults<1||maxResults>100)throw new Error('Invalid literature graph scope');
 // Previously returned anchors remain traversable. Exclusions affect output,
 // not the provenance graph needed to reach a new linked note in a later round.
 const scope={documentIds};
 const load=async()=>{signal?.throwIfAborted();const rows=canonicalHybridRows(await(deps.rows||currentProjectChunks)(projectId,scope),scope);const ids=[...new Set(rows.map(r=>r.document_id))];const library=ids.length?await(deps.cards||getProjectKnowledgeCards)(projectId,ids):{cards:[]};const roles=library.reviewedRoles??(deps.cards?[]:await attachCurrentRoleEntryBindings(projectId,await currentReviewedSemanticRoles(projectId,ids,{signal}),library.cards,rows));signal?.throwIfAborted();return {rows,graph:buildLiteratureSourceGraph(library.cards.filter(c=>ids.includes(c.documentId)),rows,roles)};};
 const reviewedOnly=request.reviewedOnly===true,provenanceOnly=request.provenanceOnly===true||reviewedOnly;
 const first=await load(),traversal=traverseLiteratureSourceGraph(first.graph,{queryText,maxHops,maxNodes:200,maxSeeds:6,provenanceOnly,reviewedOnly}),eligible=traversal.sourceIds.filter(id=>!excludeIds.includes(id)&&(!provenanceOnly||traversal.paths.some(p=>p.id===`chunk:${id}`&&p.entryId))),selected=eligible.slice(0,maxResults),current=await load();
 if(first.graph.hash!==current.graph.hash)throw Object.assign(new Error('文献来源或条目已变化，请重新构建当前来源关系图。'),{code:'PAPER_SOURCE_CHANGED'});
 const ids=[...new Set(current.rows.map(r=>r.document_id))].sort();
 return {rows:selected.map((id,i)=>{const path=traversal.paths.find(p=>p.id===`chunk:${id}`),sourceQuote=graphPathQuote(first.graph,path,id);return {...current.rows.find(r=>r.id===id),graphRank:i+1,...(sourceQuote?{graphQuote:sourceQuote}:{}),graphBinding:{version:first.graph.version,graphHash:first.graph.hash,documentIds:ids,queryText,maxHops,provenanceOnly,reviewedOnly,path,sourceQuote,roleScope:graphRoleScope(first.graph,id,path),entryScope:graphEntryScope(first.graph,path),anchorChunkIds:graphPathAnchors(first.graph,path,id)}};}),trace:{version:first.graph.version,graphHash:first.graph.hash,nodes:first.graph.nodes.length,edges:first.graph.edges.length,issues:first.graph.issues,seeds:traversal.seeds,paths:traversal.paths.filter(p=>selected.includes(p.id.replace(/^chunk:/,''))),limited:traversal.limited||eligible.length>maxResults,scope:first.graph.scope,contribution:reviewedOnly?'reviewed-role-entry-context':provenanceOnly?'linked-entry-source-context':'bounded-source-walk',scientificRelationValidation:'not-performed',defaultRetrievalEnabled:workspaceSourceGraphEnabled()||reviewedOnly}};
}
const graphPathAnchors=(graph,path,chunkId)=>[...new Set(path.path.map(id=>graph.edges.find(e=>e.id===id)?.evidence.chunkId).filter(id=>id&&id!==chunkId))].sort();
const graphRoleScope=(graph,chunkId,path)=>{
 const ids=new Set(graph.edges.filter(e=>e.relationship==='has-role-source'&&e.target===`chunk:${chunkId}`).map(e=>e.source));
 for(const edge of graph.edges)if(path.path.includes(edge.id)){ids.add(edge.source);ids.add(edge.target);}
 const nodes=graph.nodes.filter(n=>n.kind==='stated-role'&&ids.has(n.id)&&(!path.entryId||!n.properties.entryAssociation||`entry:${n.properties.documentId}:${n.properties.entryAssociation.entryId}`===path.entryId));
 return {claims:nodes.slice(0,32).map(({id,properties:p})=>({id,subjectText:p.subjectText,statedRole:p.statedRole,usageContext:p.usageContext,assertion:p.assertion||'affirmed',origin:p.origin||'unclear',reviewStatus:p.reviewStatus,...(p.review?{reviewId:p.review.id,reviewVersion:p.review.version}:{}),...(p.entryAssociation?{entryAssociation:p.entryAssociation}:{}),evidence:graph.edges.find(e=>e.source===id&&e.relationship==='has-role-source')?.evidence,identityStatus:'unresolved',experimentAssignment:p.experimentAssignment})),omitted:Math.max(0,nodes.length-32)};
};
const graphPathQuote=(graph,path,chunkId)=>{const edge=graph.edges.find(e=>e.id===path.path.at(-1));return ['has-source','has-role-source'].includes(edge?.relationship)&&edge.evidence.chunkId===chunkId?edge.evidence.quote:null;};
const graphEntryScope=(graph,path)=>{const entry=graph.nodes.find(n=>n.id===path.entryId);return entry?{entryId:entry.properties.entryId,rowScopes:entry.properties.rowScopes,origin:entry.properties.origin,reviewStatus:entry.properties.reviewStatus}:null;};

export async function verifyLiteratureGraphBindings(projectId,rows,client,deps={}){
 const selected=rows.filter(r=>r.graphBinding);if(!selected.length)return;
 if(!client&&!deps.load)return withTransaction(c=>verifyLiteratureGraphBindings(projectId,rows,c,deps));
 try{
  if(client){await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`literature-review:${projectId}`]);await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`semantic-role:${projectId}`]);}
  const loaded=new Map(),walks=new Map();
  for(const row of selected){
   const binding=row.graphBinding,documentId=row.document_id||row.documentId,chunkId=row.chunkId||row.id||row.unitId;
   if(!Array.isArray(binding.documentIds)||!binding.documentIds.length||binding.documentIds.length>200||!binding.documentIds.includes(documentId))throw new Error('Invalid graph binding scope');
   const key=JSON.stringify([...binding.documentIds].sort());
   if(!loaded.has(key))loaded.set(key,await(deps.load||currentEntryGraph)(projectId,binding.documentIds,undefined,client));
   const {graph}=loaded.get(key);
   if(graph.version!==binding.version||graph.hash!==binding.graphHash)throw new Error('Graph source version changed');
   const walkKey=scientificGraphHash([key,binding.queryText,binding.maxHops,binding.provenanceOnly,binding.reviewedOnly]);
   if(!walks.has(walkKey))walks.set(walkKey,traverseLiteratureSourceGraph(graph,{queryText:binding.queryText,maxHops:binding.maxHops,maxNodes:200,maxSeeds:6,provenanceOnly:binding.provenanceOnly===true,reviewedOnly:binding.reviewedOnly===true}));
   const path=walks.get(walkKey).paths.find(p=>p.id===`chunk:${chunkId}`);
   if(!path||scientificGraphHash(path)!==scientificGraphHash(binding.path)||scientificGraphHash(binding.anchorChunkIds)!==scientificGraphHash(graphPathAnchors(graph,path,chunkId)))throw new Error('Graph source path changed');
   if(binding.sourceQuote!==graphPathQuote(graph,path,chunkId)||scientificGraphHash(binding.entryScope)!==scientificGraphHash(graphEntryScope(graph,path)))throw new Error('Graph source scope changed');
   if(scientificGraphHash(binding.roleScope)!==scientificGraphHash(graphRoleScope(graph,chunkId,path)))throw new Error('Graph role interpretation changed');
  }
 }catch(error){throw Object.assign(new Error('文献来源关系或条目版本已变化，请重新检索。'),{code:'PAPER_SOURCE_CHANGED',cause:error});}
}

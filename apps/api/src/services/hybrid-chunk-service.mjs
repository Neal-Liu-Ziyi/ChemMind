import {currentProjectChunks} from '../repositories/chunk-dense-repository.mjs';
import {retrieveProjectChunks} from '../repositories/literature-chunk-repository.mjs';
import {rankProjectChunks} from './chunk-dense-service.mjs';
import {canonicalHybridRows,entityChunkCandidates,fuseChunkChannels} from './hybrid-chunk-policy.mjs';
import {retrieveStructureChunks} from './structure-chunk-service.mjs';
import {retrieveLiteratureGraphChunks,verifyLiteratureGraphBindings,workspaceSourceGraphEnabled,workspaceSourceGraphMode} from './literature-graph-service.mjs';
export async function retrieveHybridChunks(projectId,request,deps={}){
 const {signal=null,documentIds=null,excludeIds=[],entities,maxResults=200}=request,queries=request.queries||[request.queryText],queryText=request.queryText||queries.join(' ');
 if(typeof queryText!=='string'||!queryText.trim()||queryText.length>2000||!Array.isArray(queries)||queries.length>20||queries.some(q=>typeof q!=='string')||documentIds!==null&&(!Array.isArray(documentIds)||documentIds.length>200||documentIds.some(id=>typeof id!=='string'))||!Array.isArray(excludeIds)||excludeIds.length>5000||excludeIds.some(id=>typeof id!=='string')||!Number.isInteger(maxResults)||maxResults<1||maxResults>200)throw new Error('Invalid hybrid retrieval request');
 signal?.throwIfAborted();const read=deps.currentRows||currentProjectChunks;
 const initial=canonicalHybridRows(await read(projectId,{documentIds,excludeIds}),{documentIds,excludeIds});
 signal?.throwIfAborted();
 const scopedIds=[...new Set(initial.map(r=>r.document_id))];
 const graphMode=deps.graphMode??(workspaceSourceGraphEnabled()?'all':deps.currentRows?'disabled':await workspaceSourceGraphMode(projectId,scopedIds));
 signal?.throwIfAborted();
 const readers={keyword:channelSignal=> (deps.keyword||retrieveProjectChunks)(projectId,{queries,documentIds:scopedIds,excludeIds,preferSections:request.preferSections,includeDiagnostics:true,perDocumentLimit:32,signal:channelSignal}),dense:channelSignal=> (deps.dense||rankProjectChunks)(projectId,{queryText,documentIds:scopedIds,excludeIds,maxResults:100,signal:channelSignal}),entity:()=> (deps.entity||entityChunkCandidates)(initial,queryText+' '+queries.join(' '),entities)};
 readers.structure=channelSignal=>(deps.structure||retrieveStructureChunks)(projectId,{queryText,rows:initial,signal:channelSignal});
 readers.graph=channelSignal=>(deps.graph||retrieveLiteratureGraphChunks)(projectId,{queryText,documentIds:scopedIds,excludeIds,maxResults:100,provenanceOnly:true,reviewedOnly:graphMode==='reviewed',signal:channelSignal});
 const names=request.channels||['keyword','dense','entity',...(graphMode!=='disabled'?['graph']:[])];
 if(!Array.isArray(names)||!names.length||new Set(names).size!==names.length||names.some(n=>!Object.hasOwn(readers,n)))throw new Error('Invalid hybrid channel selection');
 const timings={};
 const settled=await Promise.allSettled(names.map(async name=>{const start=performance.now(),controller=new AbortController();let timer,onAbort;try{
  if(!initial.length)return {rows:[],reason:'empty-scope'};
  const deadline=new Promise((resolve,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Object.assign(new Error('Channel timed out'),{code:'HYBRID_CHANNEL_TIMEOUT'}));},deps.channelTimeoutMs||15000);onAbort=()=>{controller.abort();reject(signal.reason||new Error('Cancelled'));};signal?.addEventListener('abort',onAbort,{once:true});});
  const result=await Promise.race([Promise.resolve().then(()=>readers[name](controller.signal)),deadline]);if(!result||!Array.isArray(result.rows))throw Object.assign(new Error('Invalid channel output'),{code:'HYBRID_CHANNEL_OUTPUT_INVALID'});return result;
 }finally{clearTimeout(timer);if(onAbort)signal?.removeEventListener('abort',onAbort);timings[name]=performance.now()-start;}}));
 signal?.throwIfAborted();
 const current=canonicalHybridRows(await read(projectId,{documentIds,excludeIds}),{documentIds,excludeIds});
 signal?.throwIfAborted();
 const channels=Object.fromEntries(Object.keys(readers).map(n=>[n,{rows:[],status:'not-selected',reason:'not-selected-by-plan'}]));for(let i=0;i<names.length;i++){const r=settled[i];channels[names[i]]=r.status==='fulfilled'?{...r.value,status:['no-explicit-entities','empty-scope','no-explicit-structure','invalid-structure-query','STRUCTURE_QUERY_AMBIGUOUS','STRUCTURE_QUERY_INVALID'].includes(r.value.reason)?'not-applicable':'completed',durationMs:timings[names[i]]}:{rows:[],status:'unavailable',reason:r.reason?.code||'CHANNEL_UNAVAILABLE',durationMs:timings[names[i]]};}
 const fused=fuseChunkChannels(current,channels,{...deps.fusion,maxResults}),byId=new Map(fused.rows.map(r=>[r.id,r]));
 await(deps.verifyGraphBindings||verifyLiteratureGraphBindings)(projectId,fused.rows);
 // Unmatched body excerpts remain an explicitly separate coverage fallback for
 // whole-library analysis; they never gain a keyword/RRF vote.
 if(request.includeBodyFallback&&channels.keyword.status==='completed')for(const row of channels.keyword.rows||[]){if(!row||row.authorized===false||row.lifecycleEligible===false||row.cutoffEligible===false)continue;const canonical=current.find(c=>c.id===row.id&&c.document_id===row.document_id&&(c.chunk_set_id||c.set_id)===(row.chunk_set_id||row.set_id)&&c.retrieval_text===row.retrieval_text);if(canonical&&!byId.has(row.id))byId.set(row.id,{...canonical,rank:0,retrievalChannel:'body-fallback'});}
 const documents=[...new Set(current.map(r=>r.document_id))].map(documentId=>({documentId,hasStructure:true,hasChunks:true,candidates:current.filter(r=>r.document_id===documentId).length,usable:[...byId.values()].filter(r=>r.document_id===documentId).length,reason:fused.rows.some(r=>r.document_id===documentId)?'hybrid-match':'no-usable-excerpts'}));
 const trace={...channels.dense.trace,channel:'hybrid',graphMode,used:fused.trace.channels.dense.returned>0,completed:names.some(n=>channels[n].status==='completed'),fallbackReason:channels.dense.reason,bodyFallbackChunkIds:[...byId.values()].filter(r=>r.retrievalChannel==='body-fallback').map(r=>r.id),fusion:fused.trace};
 return {rows:[...byId.values()],contextRows:current,documents,allowedSets:[...new Set(current.map(r=>r.chunk_set_id||r.set_id))],retrievalTrace:trace,...(deps.capture?{channelResults:channels,scopeRows:current}:{})};
}
export async function assertCurrentHybridSources(projectId,sources,reader=currentProjectChunks,client){
 if(!sources.length)return;
 const documentIds=[...new Set(sources.map(s=>s.documentId))],rows=canonicalHybridRows(await reader(projectId,{documentIds}),{documentIds});
 for(const s of sources)for(const unit of s.evidenceUnits||[s]){
  const row=rows.find(r=>r.id===(unit.chunkId||s.chunkId)&&r.document_id===s.documentId&&(r.chunk_set_id||r.set_id)===s.setId);
  const pages=row?[...(row.source_objects?.locators||[]),...(row.members||[]).flatMap(m=>m.locators||[]),...(row.context_members||[]).flatMap(m=>m.locators||[])].map(l=>l.pageNumber):[];
  if(!row||typeof unit.text!=='string'||!unit.text.trim()||!row.retrieval_text.includes(unit.text)||!Array.isArray(unit.pages)||!unit.pages.length||!unit.pages.every(p=>Number.isInteger(p)&&p>0&&pages.includes(p)))throw Object.assign(new Error('文献或切片版本已改变，请重新发起查询；此前结果保留。'),{code:'PAPER_SOURCE_CHANGED'});
 }
 if(sources.some(s=>(s.evidenceUnits||[s]).some(u=>u.graphContext))){const {verifyLiteratureEntryContext}=await import('./literature-graph-service.mjs');await verifyLiteratureEntryContext(projectId,sources,client);}
 await verifyLiteratureGraphBindings(projectId,sources.flatMap(s=>(s.evidenceUnits||[s]).map(u=>({...u,documentId:s.documentId}))),client);
}

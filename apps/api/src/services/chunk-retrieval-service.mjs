import {rankProjectChunks} from './chunk-dense-service.mjs';
import {tokenSize} from './literature-analysis-policy.mjs';
import {retrieveHybridChunks} from './hybrid-chunk-service.mjs';
import {retrieveWorkspaceAgenticChunks} from './workspace-agentic-retrieval.mjs';
export async function optionalChunkDense(projectId,request,fn=rankProjectChunks){
 try{return await fn(projectId,request);}catch(error){if(request.signal?.aborted)throw error;return {rows:[],trace:{channel:'chunk-dense',used:false,fallbackReason:error.code||'CHUNK_DENSE_UNAVAILABLE'}};}
}
export async function retrieveProjectEvidenceChunks(projectId,request,deps={}){
 const result=await(request.agentic?retrieveWorkspaceAgenticChunks:retrieveHybridChunks)(projectId,{...request,includeBodyFallback:true},{currentRows:deps.currentRows,keyword:deps.lexical,dense:deps.dense,entity:deps.entity,structure:deps.structure,verifyStructureBindings:deps.verifyStructureBindings,fusion:deps.fusion});
 return request.includeDiagnostics?result:result.rows;
}
export function denseTopicSelection(cards,dense,lexical,maxTokens=5500){
 const denseSources=dense.rows.map(r=>{const card=cards.find(c=>c.documentId===r.document_id&&c.setId===r.chunk_set_id),e=card?.excerpts.find(e=>e.chunkId===r.id);return e?{documentId:card.documentId,title:card.title,setId:card.setId,chunkId:e.chunkId,pages:e.pages,text:e.text,score:r.denseScore,retrievalChannel:'chunk-dense'}:null;}).filter(Boolean);
 const seen=new Set(),sources=[];let tokens=0;
 // Keep exact keyword evidence while adding semantic candidates. This fixed
 // interleave is not an evaluated RRF fusion or a learned reranker.
 const ordered=[];for(let i=0;i<Math.max(denseSources.length,lexical.sources.length);i++){if(lexical.sources[i])ordered.push(lexical.sources[i]);if(denseSources[i])ordered.push(denseSources[i]);}
 for(const source of ordered){if(seen.has(source.documentId))continue;const value={...source,id:`S${sources.length+1}`},cost=tokenSize(value);if(tokens+cost>maxTokens||sources.length>=12)continue;sources.push(value);seen.add(source.documentId);tokens+=cost;}
 const candidates=Math.max(lexical.candidates,new Set(ordered.map(s=>s.documentId)).size);
 return {...lexical,sources,candidates,omitted:Math.max(0,candidates-sources.length),diagnostics:{...lexical.diagnostics,selectedSourceTokens:tokens,dense:{...dense.trace,used:denseSources.length>0}}};
}
export function withChunkRetrievalTrace(result,traces){
 const values=traces.filter(Boolean);if(!values.length)return result;
 const used=values.some(t=>t.used),hybrid=values.some(t=>t.fusion),executed=values.flatMap(t=>Object.entries(t.fusion?.channels||{}).filter(([,c])=>c.status==='completed'&&c.returned>0).map(([name])=>({keyword:'project-chunks-keyword',dense:'chunk-dense',entity:'chemical-entity-aliases',structure:'paper-structure-context'}[name]))),prior=(result.searchExecution?.providers||[]).filter(p=>!hybrid||!['project-chunks-keyword','knowledge-cards-keyword','chemical-entity-aliases','chunk-dense','paper-structure-context'].includes(p)),providers=[...new Set([...prior,...executed,...(used?['chunk-dense']:[])])];
 return {...result,chunkRetrieval:values,searchExecution:{...result.searchExecution,providers,...(hybrid?{localCompleted:Math.min(result.searchExecution?.localCompleted||0,values.filter(t=>t.completed!==false).length)}:{})},warnings:(result.warnings||[]).map(w=>w.includes('尚非向量检索')||w.includes('vector retrieval are not claimed')?(used?(w.includes('vector retrieval')?'Local chunk vectors were queried; citations still refer to selected excerpts, not full-paper reading.':'本轮已调用本地切片向量检索，引用仍来自选定原文片段，不代表通读全文。'):w):w)};
}

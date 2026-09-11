import crypto from 'node:crypto';
import {canonicalHybridRows,hybridCardSelection} from './hybrid-chunk-policy.mjs';
import {compareSourceOrder} from './evidence-context-policy.mjs';
import {localRerankerSettings,getLocalReranker} from './local-reranker-service.mjs';
const fail=code=>Object.assign(new Error(code),{code});
export function validateRerankerScores(output,candidates){
 if(!output||!Array.isArray(output.scores)||!Array.isArray(output.excluded))throw fail('RERANK_OUTPUT_INVALID');
 const ids=new Set(candidates.map(r=>r.id)),seen=new Set();
 for(const item of output.scores){if(!item||!ids.has(item.id)||seen.has(item.id)||!Number.isFinite(item.score)||item.score<0||item.score>1)throw fail('RERANK_OUTPUT_INVALID');seen.add(item.id);}
 for(const id of output.excluded){if(!ids.has(id)||seen.has(id))throw fail('RERANK_OUTPUT_INVALID');seen.add(id);}
 if(seen.size!==ids.size||!Number.isInteger(output.inputTokens)||output.inputTokens<0)throw fail('RERANK_OUTPUT_INCOMPLETE');
 return new Map(output.scores.map(r=>[r.id,r.score]));
}
export async function selectRerankedEvidence(hybrid,request,deps={}){
 const {queryText,terms=[],keywordSources=[],signal,maxTokens=5500}=request;
 signal?.throwIfAborted();
 const rows=canonicalHybridRows(hybrid.rows),options={terms,contextRows:hybrid.contextRows};
 const baseline=()=>hybridCardSelection(rows,maxTokens,keywordSources,options);
 let settings;try{settings=deps.settings||localRerankerSettings();}catch(error){return {...baseline(),rerankTrace:{status:'unavailable',reason:error.code,applied:false}};}
 if(settings.mode==='disabled'||!rows.length)return {...baseline(),rerankTrace:{status:!rows.length?'not-applicable':'disabled',applied:false}};
 const started=performance.now();
 // Include each baseline primary before remaining fused hits, preventing a
 // keyword-supported answer from falling out solely due to a smaller model pool.
 const base=baseline(),pool=[],seen=new Set();
 const ordered=[...base.sources.map(s=>rows.find(r=>r.id===s.chunkId)).filter(Boolean),...rows];
 for(const row of ordered){if(!seen.has(row.id)&&pool.length<settings.candidateLimit){pool.push(row);seen.add(row.id);}}
 const candidates=pool.map(r=>({id:r.id,text:[r.title,(r.section_path||[]).join(' > '),r.retrieval_text].filter(Boolean).join('\n')}));
 const inputHash=crypto.createHash('sha256').update(JSON.stringify([queryText,candidates])).digest('hex');
 try{
  const output=await (deps.score||((q,c,o)=>getLocalReranker(settings).score(q,c,o)))(queryText,candidates,{signal,timeoutMs:settings.timeoutMs});
  signal?.throwIfAborted();const scores=validateRerankerScores(output,candidates);
  // Never compare scored entries with unscored/truncated entries as though the
  // model had assessed all of them. Fall back for incomplete pool coverage.
  if(output.excluded.length)throw fail('RERANK_INPUT_TOO_LONG');
  const ranked=pool.map(r=>({...r,rerankScore:scores.get(r.id)})).sort((a,b)=>b.rerankScore-a.rerankScore||compareSourceOrder(a,b));
  const selection=hybridCardSelection(ranked,maxTokens,keywordSources,{...options,rerank:false,modelReranker:true});
  selection.candidates=base.candidates;selection.omitted=base.candidates-selection.sources.length;
  selection.diagnostics.candidateLimit=settings.candidateLimit;
  const trace={status:'completed',applied:settings.mode==='enabled',mode:settings.mode,model:output.model,revision:output.revision,manifestHash:output.manifestHash,device:output.device,candidates:pool.length,inputTokens:output.inputTokens,inputHash,durationMs:Math.round(performance.now()-started),scores:ranked.map(r=>({chunkId:r.id,score:r.rerankScore})),baselineDocumentIds:base.sources.map(s=>s.documentId),rankedDocumentIds:selection.sources.map(s=>s.documentId)};
  return {...(trace.applied?selection:base),rerankTrace:trace,...(deps.capture?{modelSelection:selection}:{})};
 }catch(error){if(signal?.aborted)throw error;return {...base,rerankTrace:{status:'unavailable',applied:false,mode:settings.mode,reason:error.code||'RERANK_FAILED',candidates:pool.length,inputHash,durationMs:Math.round(performance.now()-started)}};}
}

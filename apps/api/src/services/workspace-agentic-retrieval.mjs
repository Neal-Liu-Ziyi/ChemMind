import {planAgenticRetrieval,classifyRetrievalIntent,buildAgenticQueryRevision,assessAgenticRetrievalRound,buildAgenticHandoff,verifyFusedRetrieval,literatureDenseHash} from '@auto-r/agent';
import {currentProjectChunks} from '../repositories/chunk-dense-repository.mjs';
import {retrieveHybridChunks} from './hybrid-chunk-service.mjs';
import {canonicalHybridRows} from './hybrid-chunk-policy.mjs';
import {knownEntities} from './chemical-entity-policy.mjs';
import {tokenSize} from './literature-analysis-policy.mjs';
import {parseStructureQuery} from './structure-query-policy.mjs';
import {verifyStructureChunkBindings} from './structure-chunk-service.mjs';
import {verifyLiteratureGraphBindings,workspaceSourceGraphEnabled,workspaceSourceGraphMode} from './literature-graph-service.mjs';
const VERSION='workspace-agentic-chunks-v3';
const channelName=n=>n==='lexical'?'keyword':n;
const scopeHash=rows=>literatureDenseHash(rows.map(r=>[r.id,r.document_id,r.chunk_set_id||r.set_id,r.retrieval_text]));
export async function retrieveWorkspaceAgenticChunks(projectId,request,deps={}){
 const queryText=request.queryText||(request.queries||[]).join(' '),scope={documentIds:request.documentIds??null,excludeIds:request.excludeIds||[]};
 const questionQueries=request.questionQueries||null,version=questionQueries?'workspace-agentic-questions-v1':VERSION;
 if(questionQueries&&(!Array.isArray(questionQueries)||questionQueries.length<1||questionQueries.length>10||questionQueries.some(q=>!q||typeof q.queryText!=='string'||!q.queryText.trim()||q.queryText.length>2000)))throw new Error('Invalid question retrieval scope');
 const maxResults=request.maxResults??200;if(!Number.isInteger(maxResults)||maxResults<1||maxResults>200)throw new Error('Invalid agentic result limit');
 const requestHash=literatureDenseHash({projectId,queryText,queries:request.queries||[queryText],scope,maxResults,bodyFallback:request.includeBodyFallback===true,...(questionQueries?{questionQueries}:{})});
 const read=deps.currentRows||currentProjectChunks,signal=request.signal,started=Date.now();signal?.throwIfAborted();
 const current=canonicalHybridRows(await read(projectId,scope),scope),fingerprint=scopeHash(current);
 let structureQuery=null,structureQueryReason='explicit-structure-query-required';try{structureQuery=parseStructureQuery(queryText);}catch(error){structureQueryReason=error.code||'invalid-structure-query';}
 const graphMode=deps.graphMode??(deps.graphEnabled!==undefined?(deps.graphEnabled?'all':'disabled'):workspaceSourceGraphEnabled()?'all':deps.currentRows?'disabled':await workspaceSourceGraphMode(projectId,[...new Set(current.map(r=>r.document_id))])),graphEnabled=graphMode!=='disabled';
 signal?.throwIfAborted();
 const focusTexts=Array.isArray(questionQueries)?questionQueries.map(q=>q.queryText):[queryText];
 const requestedChannels=[...new Set(focusTexts.flatMap(q=>classifyRetrievalIntent(q).channels))];
 const hasStructure=!!structureQuery||focusTexts.some(q=>{try{return !!parseStructureQuery(q);}catch{return false;}});
 const allowedChannels=['lexical','dense',...(focusTexts.some(q=>knownEntities(q).length)?['entity']:[]),...(hasStructure?['structure']:[]),...(graphEnabled?['graph']:[])];
 const maxRounds=Math.max(3,questionQueries?.length||0);
 const plan=planAgenticRetrieval({queryText,questionQueries,allowedChannels,maxWorkers:allowedChannels.length,maxToolCalls:allowedChannels.length*maxRounds,maxTokens:6000,maxRounds,maxDurationSeconds:35});
 const saved=request.agenticState;
 if(saved&&(saved.version!==version||saved.projectId!==projectId||saved.requestHash!==requestHash||saved.plan.planHash!==plan.planHash||saved.scopeHash!==fingerprint||(saved.graphMode||'disabled')!==graphMode))throw Object.assign(new Error('Agentic retrieval inputs or source versions changed.'),{code:'PAPER_SOURCE_CHANGED'});
 const state=saved?structuredClone(saved):{version,projectId,requestHash,scopeHash:fingerprint,graphMode,plan,rounds:[]};
 let lostCalls=0,lostSeconds=0;if(state.inFlight){lostCalls=state.inFlight.toolCalls;lostSeconds=Math.min(plan.stopConditions.maxDurationSeconds,Math.max(1,Math.ceil((Date.now()-state.inFlight.startedAt)/1000)));const focus=questionQueries?.[state.inFlight.round-1];if(focus)state.questionFailures=[...(state.questionFailures||[]),{id:focus.id,status:'interrupted'}];state.inFlight=null;}
 let retained=state.rounds.flatMap(r=>r.rows),toolCalls=(state.rounds.at(-1)?.assessment.cumulativeBudget.toolCalls||0)+(state.unrecordedToolCalls||0)+lostCalls,tokens=state.rounds.at(-1)?.assessment.cumulativeBudget.tokens||0,elapsedPrior=(state.rounds.at(-1)?.assessment.cumulativeBudget.elapsedSeconds||0)+(state.unrecordedSeconds||0)+lostSeconds;
 await(deps.verifyStructureBindings||verifyStructureChunkBindings)(projectId,retained);
 await(deps.verifyGraphBindings||verifyLiteratureGraphBindings)(projectId,retained);
 state.unrecordedToolCalls=(state.unrecordedToolCalls||0)+lostCalls;state.unrecordedSeconds=(state.unrecordedSeconds||0)+lostSeconds;
 let terminal=state.rounds.at(-1)?.assessment||null,previous=state.rounds.map(r=>r.queryHash),sourceRefs=[...new Set(retained.map(r=>r.id))],revision=null;
 let boundary=null;
 for(let round=state.rounds.length+1;round<=plan.stopConditions.maxRounds&&(!terminal||terminal.action==='continue');round++){
  signal?.throwIfAborted();if(elapsedPrior+(Date.now()-started)/1000>=plan.stopConditions.maxDurationSeconds){boundary='duration-limit';break;}
  if(toolCalls+plan.branches.length>plan.stopConditions.maxToolCalls){boundary='tool-call-limit';break;}
  if(retained.length>=maxResults){boundary='candidate-limit';break;}
  if(round>1)revision=buildAgenticQueryRevision({plan,roundNumber:round,parentQueryHash:previous.at(-1)});
  const focus=questionQueries?.[round-1],q=focus?.queryText||revision?.queryText||queryText;if(q.length>2000){boundary='query-length-limit';break;}
  const queryHash=revision?.queryHash||literatureDenseHash(q),remaining=Math.max(1,Math.floor((plan.stopConditions.maxDurationSeconds-elapsedPrior)*1000-(Date.now()-started)));
  const roundSignal=AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(remaining)]);
  state.inFlight={round,toolCalls:plan.branches.length,startedAt:Date.now()};await request.onAgenticCheckpoint?.(structuredClone(state));
  let result;
  try{result=await (deps.hybrid||retrieveHybridChunks)(projectId,{...request,queryText:q,queries:focus?[q]:round===1?(request.queries||[q]):[q],channels:plan.channels.map(channelName),includeBodyFallback:request.includeBodyFallback===true,excludeIds:focus?scope.excludeIds:[...scope.excludeIds,...sourceRefs],signal:roundSignal},{...deps,graphMode,channelTimeoutMs:Math.min(10000,remaining)});}
  catch(error){
   if(signal?.aborted)throw error;
   if(roundSignal.aborted){toolCalls+=plan.branches.length;state.unrecordedToolCalls+=plan.branches.length;state.unrecordedSeconds=Math.max(0,plan.stopConditions.maxDurationSeconds-(state.rounds.at(-1)?.assessment.cumulativeBudget.elapsedSeconds||0));if(focus)state.questionFailures=[...(state.questionFailures||[]),{id:focus.id,status:'timed-out'}];state.inFlight=null;boundary='duration-limit';await request.onAgenticCheckpoint?.(structuredClone(state));break;}
   throw error;
  }
  signal?.throwIfAborted();const verified=canonicalHybridRows(await read(projectId,scope),scope);
  if(scopeHash(verified)!==fingerprint)throw Object.assign(new Error('Sources changed during agentic retrieval.'),{code:'PAPER_SOURCE_CHANGED'});
  const available=new Map(verified.map(r=>[r.id,r])),selected=[];
  const remainingQuestions=Math.max(1,(questionQueries?.length||0)-round+1),roundTokenLimit=tokens+Math.floor((plan.stopConditions.maxTokens-tokens)/remainingQuestions),roundCandidateLimit=Math.min(24,Math.ceil((maxResults-retained.length)/remainingQuestions));
  for(const row of result.rows){if(retained.length+selected.length>=maxResults)break;const canonical=available.get(row.id);if(!canonical||canonical.retrieval_text!==row.retrieval_text||(canonical.chunk_set_id||canonical.set_id)!==(row.chunk_set_id||row.set_id)||sourceRefs.includes(row.id)||selected.some(s=>s.id===row.id))continue;const cost=tokenSize(row.retrieval_text);if(tokens+cost>roundTokenLimit||selected.length>=roundCandidateLimit)continue;tokens+=cost;selected.push(row);}
  await(deps.verifyStructureBindings||verifyStructureChunkBindings)(projectId,selected);
  await(deps.verifyGraphBindings||verifyLiteratureGraphBindings)(projectId,selected);
  toolCalls+=plan.branches.length;
  const candidates=selected.map((r,i)=>({memoryId:r.id,rank:i+1,sourceRefs:[r.id],channels:Object.keys(r.retrievalRanks||{}).map(n=>n==='keyword'?'lexical':n)}));
  const fusion={fusionHash:result.retrievalTrace?.fusion?.fusionHash||literatureDenseHash(candidates),candidates};
  const verification=verifyFusedRetrieval({fusion,expectedChannels:plan.channels,minSourceCoverage:selected.length?1:0});
  const observations=plan.branches.map(b=>({sourceRefs:selected.filter(r=>r.retrievalRanks?.[channelName(b.channel)]).map(r=>r.id),coverage:0,permissionPassed:true,safetyPassed:true}));
  observations.push({sourceRefs:selected.filter(r=>!Object.keys(r.retrievalRanks||{}).length).map(r=>r.id),coverage:0,permissionPassed:true,safetyPassed:true});
  // Exact source provenance is verified here. Semantic question coverage is
  // deliberately unassessed; only the subsequent source-grounded model review
  // can assess the evidence, so no fabricated coverage=1 shortcut is supplied.
  terminal=assessAgenticRetrievalRound({plan,roundNumber:round,queryHash,previousQueryHashes:previous,previousSourceRefs:sourceRefs,previousQuestionAssessments:state.rounds.map(r=>r.assessment),observations,fusionVerification:verification,toolCalls,tokens,elapsedSeconds:elapsedPrior+Math.ceil((Date.now()-started)/1000)});
  const handoffs=plan.branches.map((b,i)=>buildAgenticHandoff({plan,branch:b,observations:[observations[i]],returnArtifact:{type:'current-project-source-chunks',sourceRefs:observations[i].sourceRefs}}));
  state.rounds.push({round,queryHash,revision,...(focus?{questionId:focus.id}:{}),rows:selected,retrievalTrace:result.retrievalTrace,verification,assessment:terminal,handoffs});state.inFlight=null;state.unrecordedToolCalls=0;state.unrecordedSeconds=0;retained.push(...selected);sourceRefs=terminal.cumulativeSourceRefs;previous.push(queryHash);
  await request.onAgenticCheckpoint?.(structuredClone(state));
 }
 signal?.throwIfAborted();const finalRows=canonicalHybridRows(await read(projectId,scope),scope);if(scopeHash(finalRows)!==fingerprint)throw Object.assign(new Error('Retained agentic sources changed.'),{code:'PAPER_SOURCE_CHANGED'});
 await(deps.verifyStructureBindings||verifyStructureChunkBindings)(projectId,retained);
 await(deps.verifyGraphBindings||verifyLiteratureGraphBindings)(projectId,retained);
 const baseTrace=state.rounds[0]?.retrievalTrace||{},stopReason=boundary||terminal?.stopReason||'no-progress';
 const channelSummary=Object.fromEntries(['keyword','dense','entity',...(hasStructure?['structure']:[]),...(graphEnabled?['graph']:[])].map(name=>{const entries=state.rounds.map(r=>r.retrievalTrace?.fusion?.channels?.[name]).filter(Boolean);return [name,{status:entries.some(e=>e.status==='completed')?'completed':entries.some(e=>e.status==='unavailable')?'unavailable':entries[0]?.status||'not-selected',returned:retained.filter(r=>r.retrievalRanks?.[name]).length,filtered:entries.reduce((n,e)=>n+(e.filtered||0),0),duplicates:entries.reduce((n,e)=>n+(e.duplicates||0),0),durationMs:entries.reduce((n,e)=>n+(e.durationMs||0),0)}];}));
 const fusionSummary={...baseTrace.fusion,method:'per-round-weighted-rrf',channels:channelSummary,scopeHash:fingerprint,fusionHash:literatureDenseHash(state.rounds.map(r=>r.verification.verificationHash)),countMeaning:questionQueries?'unique retained chunks using their first retained contribution metadata; per-round candidate counts also include reused chunks':'unique retained chunks with each channel contribution; detailed candidate counts are in rounds'};
 const trace={version,plan,...(questionQueries?{questionAttempts:questionQueries.map(q=>({id:q.id,queryText:q.queryText,attempted:state.rounds.some(r=>r.questionId===q.id)||(state.questionFailures||[]).some(f=>f.id===q.id),completed:state.rounds.some(r=>r.questionId===q.id),status:state.rounds.some(r=>r.questionId===q.id)?'completed':(state.questionFailures||[]).findLast(f=>f.id===q.id)?.status||'not-started',selectedChunks:state.rounds.filter(r=>r.questionId===q.id).reduce((n,r)=>n+r.rows.length,0)}))}:{}),requestedChannels,unavailableChannels:requestedChannels.filter(c=>!allowedChannels.includes(c)).map(channel=>({channel,reason:channel==='structure'?structureQueryReason:'not-connected-to-workspace'})),rounds:state.rounds.map(({rows,...r})=>({...r,selectedChunkIds:rows.map(row=>row.id)})),stopReason,semanticCoverage:'not-assessed',returnedChunks:retained.length,toolCalls,toolCallMeaning:'reserved branch calls; empty scopes may avoid execution',executedChannelAttempts:state.rounds.reduce((n,r)=>n+Object.values(r.retrievalTrace?.fusion?.channels||{}).filter(c=>['completed','unavailable'].includes(c.status)).length,0),tokens,tokenMeaning:'retained source-text tokens; not answer-model usage',resumedRounds:saved?.rounds.length||0};
 return {rows:retained,contextRows:finalRows,allowedSets:[...new Set(finalRows.map(r=>r.chunk_set_id||r.set_id))],documents:[...new Set(finalRows.map(r=>r.document_id))].map(documentId=>({documentId,hasStructure:true,hasChunks:true,usable:retained.filter(r=>r.document_id===documentId).length,reason:retained.some(r=>r.document_id===documentId)?'agentic-source-candidates':'no-usable-excerpts'})),retrievalTrace:{...baseTrace,fusion:fusionSummary,used:state.rounds.some(r=>r.retrievalTrace?.used),agentic:trace}};
}

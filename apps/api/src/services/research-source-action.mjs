import {progressHash} from './research-progress-policy.mjs';
import {retrieveProjectEvidenceChunks} from './chunk-retrieval-service.mjs';
import {assembleEvidenceSources} from './evidence-context-policy.mjs';
import {assertCurrentHybridSources} from './hybrid-chunk-service.mjs';
import {localQueryTerms} from './literature-retrieval-policy.mjs';
import {verifyStructureChunkBindings} from './structure-chunk-service.mjs';
import {expandLiteratureEntryContext} from './literature-graph-service.mjs';
import {augmentEntryContext,ENTRY_CONTEXT_VERSION} from './literature-entry-context.mjs';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const SOURCE_ACTION_VERSION='local-source-reading-v1';
export function sourceQuestionQueries(input){
 if(!Array.isArray(input.questions)||!input.questions.length||input.questions.length>10||input.questions.some(q=>!q||typeof q.id!=='string'||!q.id.trim()||q.id.length>100||typeof q.text!=='string'||!q.text.trim()||q.text.length>1200))throw new Error('Invalid source-reading questions');
 const groups=[];
 for(const q of input.questions){
  const text=q.text.trim(),stage=String(input.stageQuestion||'').trim(),room=Math.max(0,1999-text.length),context=stage===text?'':stage.slice(0,room).replace(/[\uD800-\uDBFF]$/u,''),queryText=context?text+'\n'+context:text;
  const same=groups.find(g=>g.queryText===queryText);if(same){same.questionIds.push(q.id);continue;}
  groups.push({id:q.id,queryText,questionIds:[q.id],stageContextTruncated:stage!==text&&context.length<stage.length});
 }
 return groups;
}
export function sourceReadingChatSources(readings=[]){
 return readings.flatMap(a=>(a.sources||[]).flatMap(s=>(s.evidenceUnits||[]).map(u=>({...s,id:undefined,key:`source-reading:${s.setId}:${u.chunkId}:${progressHash(u.text)}`,readingActionId:a.actionId,chunkId:u.chunkId,pages:u.pages,pageNumber:u.pages[0],text:u.text,...(u.retrievalBasis?{retrievalBasis:u.retrievalBasis}:{}),evidenceUnits:[u],url:s.url.replace(/#.*$/,'')+`#page=${u.pages[0]}`}))));
}
export function sourceReadingInput(state,context){
 const a=state?.nextAction;if(a?.kind!=='read-source'||!['proposed','ready'].includes(a.status)||['stopped','blocked'].includes(state.status)||!context.project?.id)return null;
 const questions=[...new Set(a.questionIds)].map(id=>state.questions.find(q=>q.id===id&&q.status==='open')).filter(Boolean);if(!questions.length)return null;
 const selected=a.sourceIds.map(id=>context.sourceOptions.find(s=>s.id===id));if(!selected.length||selected.some(s=>!s))return null;
 const currentSet=s=>Object.hasOwn(s,'currentSetId')?s.currentSetId:s.setId;
 const sources=selected.filter(s=>s.basis==='literature'&&s.documentId&&currentSet(s));if(!sources.length)return null;
 const input={version:SOURCE_ACTION_VERSION,retrievalPolicy:questions.length>1?'workspace-agentic-questions-v1':'workspace-agentic-chunks-v2',entryContextPolicy:ENTRY_CONTEXT_VERSION,projectId:context.project.id,stageQuestion:state.stageQuestion,questions:questions.map(q=>({id:q.id,text:q.text})),decisionRule:a.decisionRule,requiredInputs:a.requiredInputs,sourceContextHash:context.contextHash,sources:sources.map(s=>({sourceId:s.id,documentId:s.documentId,setId:currentSet(s),label:s.label,quote:s.quote||'',quoteTruncated:!!s.quoteTruncated,pages:s.pages||[]})),omittedSources:selected.length-sources.length,hasMeasurements:context.sourceOptions.some(s=>s.kind==='experiment-result'&&s.analysis),hasMeasurementFields:sources.some(s=>s.kind==='literature-entry'&&s.fields?.some(f=>/yield|conversion|selectivity/.test(f.role)))};
 return {input,inputHash:progressHash(canonical(input))};
}
export async function readResearchSources(input,deps={}){
 if(input.version!==SOURCE_ACTION_VERSION||!input.sources?.length||input.sources.length>20)throw new Error('Invalid source-reading input');
 const questionQueries=sourceQuestionQueries(input),multi=input.questions.length>1;
 const signal=deps.signal||AbortSignal.timeout(40000),documentIds=[...new Set(input.sources.map(s=>s.documentId))],query=[...new Set([input.stageQuestion,input.questions[0].text])].join('\n'),queryText=query.length<=2000?query:input.questions[0].text;
 const retrieved=await(deps.retrieve||retrieveProjectEvidenceChunks)(input.projectId,{queryText:multi?questionQueries[0].queryText:queryText,queries:[queryText],...(multi?{questionQueries:questionQueries.map(({id,queryText})=>({id,queryText}))}:{}),documentIds,maxResults:80,includeDiagnostics:true,signal,agentic:true,agenticState:deps.agenticState,onAgenticCheckpoint:deps.onAgenticCheckpoint});
 const scoped=(retrieved.contextRows||[]).filter(r=>input.sources.some(s=>s.documentId===r.document_id&&s.setId===(r.chunk_set_id||r.set_id)));
 const allowed=new Set(scoped.map(r=>r.id)),ranked=(retrieved.rows||[]).filter(r=>allowed.has(r.id));
 const anchors=input.sources.flatMap(s=>{const r=scoped.find(r=>r.document_id===s.documentId&&s.quote&&r.retrieval_text.includes(s.quote));return r?[{documentId:s.documentId,setId:s.setId,chunkId:r.id,text:s.quoteTruncated?r.retrieval_text:s.quote}]:[];});
 for(const anchor of anchors){const row=scoped.find(r=>r.id===anchor.chunkId);if(!ranked.some(r=>r.id===row.id))ranked.push(row);}
 let assembled=assembleEvidenceSources(ranked,5500,anchors,{terms:localQueryTerms(multi?questionQueries.map(q=>q.queryText):[queryText]),contextRows:scoped,maxUnits:3});
 if(!deps.retrieve||deps.entryContext){
  try{const selected=assembled.sources.map(s=>scoped.find(r=>r.id===s.chunkId)).filter(Boolean),linked=await(deps.entryContext||expandLiteratureEntryContext)(input.projectId,selected,scoped);signal.throwIfAborted();assembled=augmentEntryContext(assembled,linked,{maxTokens:5500,maxUnits:3});}
  catch(error){if(signal.aborted||error.code==='PAPER_SOURCE_CHANGED')throw error;assembled.diagnostics.entryContext={status:'unavailable',reason:error.code||'ENTRY_CONTEXT_UNAVAILABLE'};}
 }
 const sources=assembled.sources.map(s=>({...s,kind:'full-text',key:`action-source:${s.documentId}:${s.setId}:${s.chunkId}`,url:`/api/projects/${encodeURIComponent(input.projectId)}/literature/${encodeURIComponent(s.documentId)}/file#page=${s.pages[0]}`}));
 signal.throwIfAborted();await(deps.verify||assertCurrentHybridSources)(input.projectId,sources);signal.throwIfAborted();
 await(deps.verifyStructureBindings||verifyStructureChunkBindings)(input.projectId,ranked);signal.throwIfAborted();
 const gaps=[];
 const agentic=retrieved.retrievalTrace?.agentic;
 const attempts=agentic?.questionAttempts||(!multi?[{id:input.questions[0].id,completed:!agentic||agentic.rounds.length>0,attempted:!agentic||agentic.toolCalls>0}]:[]),completedQuestionIds=questionQueries.filter(q=>attempts.some(a=>a.id===q.id&&a.completed)).flatMap(q=>q.questionIds),incompleteQuestionIds=input.questions.map(q=>q.id).filter(id=>!completedQuestionIds.includes(id));
 const questionCoverage={requested:input.questions.length,completed:completedQuestionIds.length,completedQuestionIds,incompleteQuestionIds,attemptedQuestionIds:questionQueries.filter(q=>attempts.some(a=>a.id===q.id&&a.attempted)).flatMap(q=>q.questionIds),contextTruncatedFor:multi?questionQueries.filter(q=>q.stageContextTruncated).flatMap(q=>q.questionIds):[],semanticCoverage:'not-assessed'};
  if(incompleteQuestionIds.length)gaps.push({code:'question-reading-incomplete',sourceIds:[],questionIds:incompleteQuestionIds,detail:`本轮停止时还有 ${incompleteQuestionIds.length} 个问题的检索步骤未完成，不能视为已处理。`});
 if(questionCoverage.contextTruncatedFor.length)gaps.push({code:'query-background-shortened',sourceIds:[],questionIds:questionCoverage.contextTruncatedFor,detail:'阶段目标过长，检索保留了问题的完整文字并缩短背景；完整目标仍保留在计划中。'});
 if(assembled.diagnostics.entryContext?.omitted)gaps.push({code:'linked-context-omitted',sourceIds:input.sources.map(s=>s.sourceId),detail:`已定位的关联说明有 ${assembled.diagnostics.entryContext.omitted} 项未放入本轮上下文；保留原证据及既定额度，仍需后续核查。`});
 for(const s of input.sources)if(!sources.some(r=>r.documentId===s.documentId))gaps.push({code:'source-not-selected',sourceIds:[s.sourceId],detail:'该来源未取得符合当前定位与长度要求的片段，不能据此视为已读。'});
 if(input.omittedSources)gaps.push({code:'unversioned-sources',sourceIds:[],detail:`有 ${input.omittedSources} 项输入缺少可用的当前切片版本，未纳入自动补读。`});
 gaps.push({code:'semantic-review-pending',sourceIds:input.sources.map(s=>s.sourceId),detail:'已定位原文及相邻上下文，但尚未据此确认语义关系、同一实验配对或科学结论。'});
 const checks=sources.map(s=>({sourceId:s.id,label:s.title,url:s.url,pages:s.pages,metrics:[],excerpts:s.evidenceUnits}));
 const selectedDocuments=new Set(sources.map(s=>s.documentId)).size;
 const nextAction=incompleteQuestionIds.length?(completedQuestionIds.length?'read-source':'ask-researcher'):sources.length&&input.hasMeasurements?'analyze-data':sources.length&&input.hasMeasurementFields?'measurement-check':'ask-researcher';
 return {version:SOURCE_ACTION_VERSION,sourceContextHash:input.sourceContextHash,checks,gaps,sources,entryContext:assembled.diagnostics.entryContext||null,retrievalTrace:retrieved.retrievalTrace,coverage:{...(questionCoverage?{questions:questionCoverage}:{}),requestedDocuments:documentIds.length,selectedDocuments,selectedUnits:sources.reduce((n,s)=>n+s.evidenceUnits.length,0),tokens:assembled.diagnostics.selectedSourceTokens},decision:input.decision,summary:`${multi?`已完成 ${completedQuestionIds.length}/${input.questions.length} 个问题的检索步骤；`:''}已为当前问题定位 ${selectedDocuments} 篇来源的 ${sources.reduce((n,s)=>n+s.evidenceUnits.length,0)} 个原文片段；保留页码与版本，不代表通读全文或完成科学核验。`,nextAction,requiredInputs:'结合当前原句、相邻上下文与项目约束，核查其对竞争解释的支持和限制；缺失材料继续保留。',authority:'local source retrieval and context assembly; semantic interpretation not performed',scientificConclusion:null,formalRecordsWritten:false,answerModelCalls:0};
}

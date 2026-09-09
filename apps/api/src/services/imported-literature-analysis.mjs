import crypto from 'node:crypto';
import {generateWithConversationSupervisorModel} from './model-adapter-service.mjs';
import {retrieveProjectChunks} from '../repositories/literature-chunk-repository.mjs';
import {recordChatModelActivity} from '../repositories/research-activity-repository.mjs';
import {updateChatProgress} from '../repositories/research-chat-repository.mjs';
import {decorateChatResult} from './chat-literature-report.mjs';
import {isChatBudgetError} from './chat-budget-policy.mjs';
import {ANALYSIS_VERSION,ANALYSIS_RULES,analysisPlanSchema,evidenceBatchSchema,evidenceReviewSchema,evidenceAnswerSchema,conciseBrief,tokenSize,chooseAnalysisChunks,chunkSource,sourceForModel,validateEvidenceBatch,renderLiteratureReview,selectEvidenceFacts,compactEvidenceFact} from './literature-analysis-policy.mjs';

export async function runImportedLiteratureAnalysis(job,dependencies,signal,budget){
  const generate=dependencies.generate||generateWithConversationSupervisorModel;
  const progress=dependencies.progress||((phase,details)=>updateChatProgress(job,phase,details));
  const activity=dependencies.modelActivity||(job.leaseToken?((type,details)=>recordChatModelActivity(job,type,details)):async()=>{});
  const retrieve=dependencies.retrieveChunks||retrieveProjectChunks;
  // Account every retained result once, including a previous legacy planning call.
  for(const saved of Object.values(budget.snapshot.calls||{}))if(saved.result)budget.account(saved.result);
  budget.snapshot.workflow=ANALYSIS_VERSION;
  const chat=await dependencies.getChatState(job.projectId,job.sessionId);
  const selectedIds=budget.snapshot.analysisRoute?.documentIds||[];
  const documents=(chat.documents||[]).filter(d=>d.linkedToProject!==false&&d.lifecycleStatus!=='archived'&&(!selectedIds.length||selectedIds.includes(d.id)));
  const memo=(key,work)=>{signal?.throwIfAborted();return budget.memo(`analysis:${key}`,work);};
  const brief=await memo('brief',()=>Promise.resolve(conciseBrief(chat.intake?.fields)));
  const stablePrefix={rules:ANALYSIS_RULES,project:job.projectId,brief,language:job.language==='en'?'en':'zh'};
  const calls=[],sources=[],facts=[],limitations=[];let rejected=0,localSearches=0;
  const metrics=()=>({mode:'imported',inspectedPapers:new Set(sources.map(s=>s.documentId)).size,chunks:sources.length,candidates:documents.length,acquired:0,pages:new Set(sources.flatMap(s=>s.pages.map(p=>`${s.documentId}:${p}`))).size});
  const notebook=()=>({version:ANALYSIS_VERSION,scope:ANALYSIS_VERSION,papers:documents.map(d=>({documentId:d.id,title:d.title,doi:d.doi,readSources:sources.filter(s=>s.documentId===d.id).map(({members,...s})=>s)})),coverage:[],notes:facts.map(f=>({reason:`${f.claim} [${f.sourceId}]`,sourceId:f.sourceId,quote:f.quote}))});
  const reportProgress=phase=>progress(phase,{...metrics(),analysisStage:phase,evidenceCount:facts.length,researchState:notebook(),literatureAcquisition:documents.map(d=>({documentId:d.id,title:d.title,doi:d.doi,status:'reused',reasonCode:'already-in-project'}))});
  const call=async(label,schema,dynamic,maxOutputTokens,reserve=14000)=>{
    signal?.throwIfAborted();budget.snapshot.nextAction=label==='plan'?'plan':label==='answer'?'report':label==='review'?'review':'screen';
    const key=`${ANALYSIS_VERSION}:${label}`,saved=budget.snapshot.calls[key];
    if(saved){calls.push(saved.metadata);return structuredClone(saved.result.output);}
    budget.markLive();budget.assertAvailable();
    const context={stablePrefix,...dynamic},estimate=tokenSize({context,schema})+maxOutputTokens+4500;
    const maxTotalTokens=Math.min(14000,budget.limits.perCallTokens,budget.remainingTokens-reserve);
    if(estimate>maxTotalTokens||budget.usedCalls>=budget.limits.modelCalls-(label==='answer'?0:1))throw budget.pause({code:'CHAT_BUDGET_REQUIRED',details:{estimatedInputTokens:estimate-maxOutputTokens,maxOutputTokens,reserveTokens:reserve}});
    const callId=`${job.activityAttempt||1}:${key}`,startedAt=Date.now();await activity('model-started',{callId,schema:schema.name});let result;
    try{result=await generate({projectId:job.projectId,operation:'research-chat',context,outputSchema:schema,maxOutputTokens,maxTotalTokens,reasoningEffort:'low',signal,retainOverBudgetResult:true,promptCache:{key:`auto-r:${crypto.createHash('sha256').update(job.projectId+schema.name+JSON.stringify(stablePrefix)).digest('hex').slice(0,48)}`},metadata:{chatJobId:job.id,analysisStage:label}});}
    catch(error){if(error.completedResult)result=error.completedResult;else{await activity('model-failed',{callId,schema:schema.name,reasonCode:error.code||'MODEL_CALL_FAILED',durationMs:Date.now()-startedAt});if(isChatBudgetError(error))throw budget.pause(error);throw error;}}
    const usage=result.usage||{},cached=usage.input_tokens_details?.cached_tokens??usage.cache_read_input_tokens??null;
    const metadata={schema:schema.name,model:result.model||result.modelRef,usage,durationMs:Date.now()-startedAt,requestHash:result.requestHash,responseHash:result.responseHash};
    budget.snapshot.calls[key]={schema:schema.name,result:structuredClone(result),metadata};budget.account(result);calls.push(metadata);
    await activity('model-completed',{callId,schema:schema.name,model:metadata.model,inputTokens:usage.input_tokens,outputTokens:usage.output_tokens,cachedTokens:cached,durationMs:metadata.durationMs});
    return result.output;
  };
  await reportProgress('understanding');
  const legacyPlan=Object.values(budget.snapshot.calls||{}).find(c=>c.schema==='research_chat_plan_v2')?.result?.output;
  const plan=legacyPlan?{dimensions:legacyPlan.researchDimensions?.length?legacyPlan.researchDimensions:['project relevance','supporting and contrary evidence','methods and limitations'],queries:legacyPlan.queries||[]}:await call('plan',analysisPlanSchema,{task:'Make a small analysis plan, not a report. Return up to six evidence dimensions and short English keyword queries for local chunk retrieval. Do not request new papers.',question:job.message.slice(0,1800),papers:documents.slice(0,100).map(d=>({id:d.id,title:String(d.title).slice(0,160)}))},1000);
  const dimensions=[...new Set((plan.dimensions||[]).map(s=>String(s).slice(0,160)))].slice(0,6);
  if(!dimensions.length)dimensions.push('Relevant evidence and limitations');
  const queries=(plan.queries||[]).slice(0,6).map(q=>String(q).slice(0,160));
  const selection=await memo('initial-chunks',async()=>{
    const rows=await retrieve(job.projectId,{queries,documentIds:documents.map(d=>d.id)});
    const allowance=Math.max(1000,Math.min(15000,Math.floor((budget.remainingTokens-22000)*.3)));
    return chooseAnalysisChunks(rows,{maxTokens:allowance,maxChunks:42});
  });localSearches++;
  const allSources=selection.map((row,i)=>chunkSource(row,job.projectId,`S${i+1}`)).filter(Boolean);
  if(allSources.some(s=>!documents.some(d=>d.id===s.documentId)))throw new Error('A retained paper is no longer available in this project');
  const batches=[];let batch=[];
  for(const source of allSources){if(batch.length&&(tokenSize([...batch,source].map(sourceForModel))>4100||batch.length>=18)){batches.push(batch);batch=[];}batch.push(source);}if(batch.length)batches.push(batch);
  const readBatch=async(batch,label)=>{
    await reportProgress('reading');
    const output=await call(label,evidenceBatchSchema,{task:'Extract only evidence relevant to the question and dimensions. Classify supporting, contrary or contextual evidence. Quote verbatim, include supplied conditions and distinguish exact-system from analogous studies. Use contrary only for a reported result opposing a specific claim; missing tests belong in limitations, not contrary evidence. Omit unrelated chunks. State missing context as a limitation.',question:job.message.slice(0,1400),dimensions,sources:batch.map(sourceForModel)},2000);
    sources.push(...batch);const checked=validateEvidenceBatch(output,batch,dimensions);facts.push(...checked.facts);rejected+=checked.rejected;limitations.push(...checked.limitations);
    await reportProgress('reviewing');
  };
  // Deterministic batches replay their saved outputs without another model request.
  for(let i=0;i<batches.length;i++)await readBatch(batches[i],`batch-${i}`);
  const compactFacts=()=>selectEvidenceFacts(facts).map(compactEvidenceFact);
  let review={gaps:dimensions.filter(d=>!facts.some(f=>f.dimension===d)),queries:[],sufficient:false};
  const reviewEnabled=await memo('review-enabled',()=>Promise.resolve(facts.length>0&&budget.remainingTokens>=28000&&budget.usedCalls<budget.limits.modelCalls-1));
  if(reviewEnabled){
    review=await call('review',evidenceReviewSchema,{task:'Check coverage using this evidence notebook only. Do not request the previous bulk context or write the final report. Return a few specific gaps and up to four short local search queries. Sufficient refers only to this limited selection.',question:job.message.slice(0,1400),dimensions,evidence:compactFacts(),limitations:limitations.slice(0,8)},900);
    const extra=await memo('gap-chunks',async()=>{
      if(review.sufficient||!review.queries?.length||budget.usedCalls>=budget.limits.modelCalls-2||budget.remainingTokens<22000)return [];
      const rows=await retrieve(job.projectId,{queries:review.queries,documentIds:documents.map(d=>d.id),excludeIds:sources.map(s=>s.chunkId)});return chooseAnalysisChunks(rows,{maxTokens:2500,maxChunks:6});
    });
    if(extra.length){localSearches++;await readBatch(extra.map((row,i)=>chunkSource(row,job.projectId,`S${allSources.length+i+1}`)).filter(Boolean),'gap-batch');}
  }else if(facts.length)limitations.push('A separate model coverage pass was omitted to preserve the final report allowance. The final synthesis must assess remaining gaps from the retained evidence.');
  await reportProgress('writing');
  const allowedIds=new Set(compactFacts().map(f=>f.sourceId)),allowed=sources.filter(s=>allowedIds.has(s.id)).map(s=>{const fact=facts.find(f=>f.sourceId===s.id);return {...s,pageNumber:fact.pages[0],pages:fact.pages,url:s.url.replace(/#page=\d+$/,`#page=${fact.pages[0]}`)};});
  let output;
  if(facts.length){const assessment=await call('answer',evidenceAnswerSchema,{task:'Produce a literature-review record, not a project conclusion or catalyst recommendation. Judge relevance only for papers supported by supplied source IDs. Explain exact versus analogous systems. Phrase gaps as questions not yet checked in selected excerpts, never as claims that entire papers lack evidence. Suggest precise sections to read next. Keep each paper reason under 80 Chinese characters or 50 English words.',question:job.message.slice(0,1800),evidence:compactFacts(),documents:documents.filter(d=>allowed.some(s=>s.documentId===d.id)).map(d=>({id:d.id,title:d.title})),gaps:review.gaps,limitations:limitations.slice(0,10)},2600,0);output=renderLiteratureReview({output:assessment,documents,sources,facts:selectEvidenceFacts(facts),gaps:review.gaps,language:job.language});}
  else output={answer:job.language==='en'?'No source-backed findings were extracted. Some papers may still need structure parsing/chunking, or relevant passages were not retrieved. No scientific conclusion is inferred.':'本轮未提取到可核对的研究结论。部分文献可能尚未完成解析与切片，或相关段落未被检索到；不能据此判断文献中不存在相关证据。',citationIds:[],researchNotes:''};
  const verified=dependencies.verify(output,allowed);
  const missing=documents.filter(d=>!sources.some(s=>s.documentId===d.id)).map(d=>({id:d.id,title:d.title}));
  return decorateChatResult({...verified,kind:'research',partial:missing.length>0||!review.sufficient,stopReason:review.sufficient?'coverage-sufficient':'evidence-gaps-remain',researchState:notebook(),analysisNotebook:{version:ANALYSIS_VERSION,facts,limitations,gaps:review.gaps,unreadPapers:missing,rejectedClaims:rejected},modelCalls:calls,statistics:metrics(),literatureAcquisition:documents.map(d=>({documentId:d.id,title:d.title,doi:d.doi,status:'reused',reasonCode:'already-in-project'})),warnings:[job.language==='en'?'Analysis uses selected source chunks; full-paper reading and vector retrieval are not claimed.':'本轮按问题检索并分析选定切片，不代表逐篇全文阅读；当前使用关键词检索，尚非向量检索。',...(rejected?[job.language==='en'?`${rejected} claims without an exact supporting quote were excluded.`:`已排除 ${rejected} 条无法与原文摘录对应的提取结论。`]:[])],projectMemoryUpdates:[],budgetUsage:{tokens:budget.usedTokens,...budget.accounting,limits:budget.limits,exceeded:budget.chargedTokens>budget.limits.totalTokens},searchExecution:{status:'disabled',onlineAttempts:0,onlineCompleted:0,localAttempts:localSearches,localCompleted:localSearches,queries,providers:['project-chunks-keyword'],pagesRead:metrics().pages}},documents);
}

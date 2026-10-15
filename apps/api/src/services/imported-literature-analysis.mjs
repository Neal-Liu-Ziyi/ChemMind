import crypto from 'node:crypto';
import {resolveResponseLanguage} from './response-language.mjs';
import {generateWithConversationSupervisorModel} from './model-adapter-service.mjs';
import {recordChatModelActivity} from '../repositories/research-activity-repository.mjs';
import {updateChatProgress,checkpointChatExecution} from '../repositories/research-chat-repository.mjs';
import {literatureBatchConcurrency} from './provider-concurrency-service.mjs';
import {setTimeout as waitForRetry} from 'node:timers/promises';
import {decorateChatResult as decorateLiteratureResult} from './chat-literature-report.mjs';
import {isChatBudgetError} from './chat-budget-policy.mjs';
import {ANALYSIS_VERSION,ANALYSIS_RULES,analysisPlanSchema,evidenceBatchSchema,evidenceAnswerSchema,conciseBrief,tokenSize,chooseAnalysisChunks,chunkSource,sourceForModel,validateEvidenceBatch,renderLiteratureReview,selectEvidenceFacts,compactEvidenceFact,validatePaperReviews,paperAnalysisStates} from './literature-analysis-policy.mjs';
import {validLocalQueries,classifyResearchChunk} from './literature-retrieval-policy.mjs';
import {buildChatContextMemory,loadChatContextMemory} from './chat-context-memory.mjs';
import {retrieveProjectEvidenceChunks,withChunkRetrievalTrace} from './chunk-retrieval-service.mjs';
import {assertCurrentHybridSources} from './hybrid-chunk-service.mjs';
import {retainedSourceTextTokens} from './evidence-context-policy.mjs';
import {PAPER_SCOPE_INSTRUCTIONS,paperScopeInventory,paperScopeModel,withPaperScopeInventory,resolvePaperScope,currentPaperDocuments,validateSavedPaperScope,emptyPaperScopeResult} from './paper-scope-policy.mjs';
import {RESEARCH_PROPOSAL_INSTRUCTIONS} from './research-proposal-policy.mjs';
import {parseStructureQuery} from './structure-query-policy.mjs';
import {verifyStructureChunkBindings} from './structure-chunk-service.mjs';
import {getResearchProgress} from '../repositories/research-progress-repository.mjs';
import {progressHash} from './research-progress-policy.mjs';
import {RESEARCH_DECISION_INSTRUCTIONS,researchDecisionRecordHash,researchDecisionQuestionHash} from './research-decision-policy.mjs';
import {paperProjectConstraints} from './paper-project-constraints.mjs';

export async function runImportedLiteratureAnalysis(job,dependencies,signal,budget){
  job={...job,language:resolveResponseLanguage(job.language,job.message)};
  if(Object.keys(budget.snapshot.inFlight||{}).some(key=>!budget.snapshot.calls[key]))throw new Error('上次部分模型请求的结果尚未确认；已完成批次已保留，请重试未完成部分。');
  budget.snapshot.inFlight={};
  const generate=dependencies.generate||generateWithConversationSupervisorModel;
  const progress=dependencies.progress||((phase,details)=>updateChatProgress(job,phase,details));
  const activity=dependencies.modelActivity||(job.leaseToken?((type,details)=>recordChatModelActivity(job,type,details)):async()=>{});
  const retrieve=dependencies.retrieveChunks||((projectId,request)=>retrieveProjectEvidenceChunks(projectId,{...request,signal}));
  // Account every retained result once, including a previous legacy planning call.
  for(const saved of Object.values(budget.snapshot.calls||{}))if(saved.result)budget.account(saved.result);
  budget.snapshot.workflow=ANALYSIS_VERSION;
  const chat=await dependencies.getChatState(job.projectId,job.sessionId);
  const savedConstraints=await paperProjectConstraints(job,dependencies,budget);
  const prior=(chat.jobs||[]).filter(j=>j.sequence<job.sequence);
  const conversationMemory=budget.snapshot.observations?.['conversation-context-v2:0']?.value||await budget.memo('conversation-context-v2',()=>dependencies.contextMemory?dependencies.contextMemory(job,prior):job.leaseToken?loadChatContextMemory(job,prior):Promise.resolve(buildChatContextMemory(prior,job.message)));
  const attachedDocumentIds=(chat.files||[]).filter(f=>(job.attachmentIds||[]).includes(f.id)&&f.documentId).map(f=>f.documentId);
  const selectedIds=budget.snapshot.analysisRoute?.documentIds?.length?budget.snapshot.analysisRoute.documentIds:attachedDocumentIds;
  const inventoryDocuments=currentPaperDocuments(chat.documents);
  let documents=budget.snapshot.paperScope?validateSavedPaperScope(budget.snapshot.paperScope,job.projectId,job.message,inventoryDocuments):inventoryDocuments.filter(d=>!selectedIds.length||selectedIds.includes(d.id));
  if(budget.snapshot.paperScope&&!documents.length)return emptyPaperScopeResult(job,budget,budget.snapshot.paperScope);
  const memo=(key,work)=>{signal?.throwIfAborted();return budget.memo(`analysis:${key}`,work);};
  const brief=await memo('brief',()=>Promise.resolve({...conciseBrief(chat.intake?.fields),...Object.fromEntries(['question','objective','objects','constraints','successCriteria'].filter(key=>chat.intake?.fields?.[key]!=null).map(key=>[key,chat.intake.fields[key]]))}));
  const proposalBinding=await memo('proposal-context-binding',async()=>{const p=dependencies.getResearchProgress?await dependencies.getResearchProgress(job.projectId):job.leaseToken?await getResearchProgress(job.projectId):null;return {briefHash:p?.context?.brief?progressHash(p.context.brief):null,planGoal:p?.state?.stageQuestion||null,recordContextHash:p?researchDecisionRecordHash(p.context):null,questionHashes:Object.fromEntries((p?.state?.questions||[]).filter(q=>q.status==='open').map(q=>[q.id,researchDecisionQuestionHash(q)])),questions:p?.state?.questions.filter(q=>q.status==='open').slice(0,6).map(q=>({id:q.id,text:q.text}))||[]};});
  const recentContext=conversationMemory.context.recentMessages.slice(-4).map(m=>({role:m.role,text:String(m.content).slice(0,700).replace(/\[S\d+\]/g,'[historical citation omitted]'),truncated:String(m.content).length>700}));
  const priorPaperRefs=[...prior].reverse().find(j=>j.state==='completed'&&j.result?.citations?.length)?.result.citations||[];
  const followUpContext={authority:'Navigation only. Current user corrections supersede old topics. Historical assistant statements are not evidence; never reuse historical citation labels.',recentMessages:recentContext,previouslyCitedPapers:[...new Map(priorPaperRefs.filter(c=>documents.some(d=>d.id===c.documentId)).map(c=>[c.documentId,{documentId:c.documentId,title:String(c.title||'').slice(0,200)}])).values()].slice(0,12)};
  const stablePrefix={rules:ANALYSIS_RULES,project:job.projectId,brief,...savedConstraints.context,userConstraints:conversationMemory.context.protectedStatements,constraintScope:conversationMemory.context.authority,followUpContext,language:job.language==='en'?'en':'zh'};
  let explicitStructure=null;try{explicitStructure=parseStructureQuery(job.message);}catch{}
  const structureQueryText=/\b(?:SMILES|SMARTS)\s*[:=：]/i.test(job.message)&&job.message.length<=2000?job.message:explicitStructure?`${explicitStructure.type.toUpperCase()}: \`${explicitStructure.value}\``:undefined;
  const calls=[],sources=[],facts=[],limitations=[],paperReviews=[],workflowLimitations=[];let rejected=0,localSearches=0,queries=[],retrievalDiagnostics=[],selectedDocumentIds=[];
  const completedBatches=new Map();let activeBatches=0,totalBatches=0,concurrency=dependencies.batchConcurrency??literatureBatchConcurrency(),checkpointQueue=Promise.resolve(),progressQueue=Promise.resolve();
  concurrency=Math.max(1,Math.min(16,concurrency));
  const saveExecution=()=>{const snapshot=structuredClone(budget.snapshot);const save=dependencies.checkpointExecution||(job.leaseToken?(s=>checkpointChatExecution(job,s)):async()=>{});checkpointQueue=checkpointQueue.then(()=>save(snapshot));return checkpointQueue;};
  const rebuild=()=>{const ordered=[...completedBatches.entries()].sort(([a],[b])=>a-b).map(([,v])=>v);sources.splice(0,sources.length,...ordered.flatMap(v=>v.batch));facts.splice(0,facts.length,...ordered.flatMap(v=>v.checked.facts));paperReviews.splice(0,paperReviews.length,...ordered.flatMap(v=>v.reviews));limitations.splice(0,limitations.length,...workflowLimitations,...ordered.flatMap(v=>v.checked.limitations));rejected=ordered.reduce((sum,v)=>sum+v.checked.rejected,0);};
  const addLimitation=text=>{workflowLimitations.push(text);rebuild();};
  const paperStates=()=>paperAnalysisStates(documents,sources,facts,paperReviews,retrievalDiagnostics,selectedDocumentIds);
  const metrics=()=>({mode:'imported',inspectedPapers:new Set(sources.map(s=>s.documentId)).size,chunks:sources.length,sourceTokens:retainedSourceTextTokens(sources),candidates:documents.length,acquired:0,pages:new Set(sources.flatMap(s=>s.pages.map(p=>`${s.documentId}:${p}`))).size});
  const notebook=()=>{const states=new Map(paperStates().map(s=>[s.documentId,s]));return {version:ANALYSIS_VERSION,scope:ANALYSIS_VERSION,papers:documents.map(d=>({documentId:d.id,title:d.title,doi:d.doi,analysisState:states.get(d.id),readSources:sources.filter(s=>s.documentId===d.id).map(({members,...s})=>s)})),facts:structuredClone(facts),coverage:[],notes:facts.map(f=>({reason:`${f.claim} [${f.sourceId}]`,sourceId:f.sourceId,quote:f.quote}))};};
  const reportProgress=phase=>{const value={...metrics(),queries,activeBatches,batchConcurrency:concurrency,totalBatches,completedBatches:completedBatches.size,analysisStage:phase,evidenceCount:facts.length,researchState:notebook(),literatureAcquisition:documents.map(d=>({documentId:d.id,title:d.title,doi:d.doi,status:'reused',reasonCode:'already-in-project'}))};progressQueue=progressQueue.then(()=>progress(phase,value));return progressQueue;};
  const call=async(label,schema,dynamic,maxOutputTokens,reserve=14000,defer=false,timeoutMs=0)=>{
    const isReport=schema.name.includes('answer');signal?.throwIfAborted();budget.snapshot.nextAction=schema.name.includes('plan')?'plan':isReport?'report':schema.name.includes('coverage')?'review':'screen';
    const key=`${ANALYSIS_VERSION}:${label}`,saved=budget.snapshot.calls[key];
    if(saved){calls.push(saved.metadata);return structuredClone(saved.result.output);}
    await savedConstraints.verify();
    const context={stablePrefix,...dynamic},estimate=tokenSize({context,schema})+maxOutputTokens+4500;
    if(estimate>budget.limits.perCallTokens)throw budget.pause({code:'MODEL_CONTEXT_BUDGET_EXCEEDED',details:{estimatedInputTokens:estimate-maxOutputTokens,maxOutputTokens}});
    if(!budget.reserve(key,estimate,{keepTokens:reserve,keepCalls:isReport?0:1})){if(defer)return null;throw budget.pause({details:{estimatedInputTokens:estimate-maxOutputTokens,maxOutputTokens,reserveTokens:reserve}});}
    budget.markLive();let launched=false,settled=false;
    const callId=`${job.activityAttempt||1}:${key}`,startedAt=Date.now();
    budget.snapshot.inFlight[key]={callId,reservedTokens:estimate};
    try{
      await saveExecution();
      let result;
      const requestSignal=timeoutMs?AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(timeoutMs)]):signal;
      for(let retry=0;retry<3;retry++){
        const attemptId=retry?`${callId}:retry-${retry}`:callId;
        await activity('model-started',{callId:attemptId,schema:schema.name});
        try{launched=true;result=await paperScopeModel(generate,inventoryDocuments)({projectId:job.projectId,operation:'research-chat',context,outputSchema:schema,maxOutputTokens,maxTotalTokens:estimate,reasoningEffort:'low',signal:requestSignal,onProviderWait:details=>activity('phase',{callId:attemptId,schema:schema.name,...details}),retainOverBudgetResult:true,promptCache:{key:`auto-r:${crypto.createHash('sha256').update(job.projectId+schema.name+JSON.stringify(stablePrefix)).digest('hex').slice(0,48)}`},metadata:{chatJobId:job.id,analysisStage:label}});}
        catch(error){
          if(error.completedResult)result=error.completedResult;
          else{
            await activity('model-failed',{callId:attemptId,schema:schema.name,reasonCode:error.code||'MODEL_CALL_FAILED',durationMs:Date.now()-startedAt});
            if(error.details?.status===429&&error.details?.modelExecutionStarted===false&&!error.details?.retryExhausted&&retry<2){
              concurrency=Math.max(1,Math.floor(concurrency/2));
              const delay=Number.isFinite(error.details.retryAfterMs)?Math.max(0,error.details.retryAfterMs):2000;
              if(delay>60000)throw error;
              if(dependencies.waitForRetry)await dependencies.waitForRetry(delay,requestSignal);else await waitForRetry(delay,undefined,{signal:requestSignal});
              continue;
            }
            throw error;
          }
        }
        const usage=result.usage||{},cached=usage.input_tokens_details?.cached_tokens??usage.cache_read_input_tokens??null;
        const metadata={schema:schema.name,model:result.model||result.modelRef,usage,durationMs:Date.now()-startedAt,requestHash:result.requestHash,responseHash:result.responseHash};
        budget.snapshot.calls[key]={schema:schema.name,result:structuredClone(result),metadata};budget.account(result);calls.push(metadata);settled=true;
        delete budget.snapshot.inFlight[key];budget.release(key);await saveExecution();
        await activity('model-completed',{callId:attemptId,schema:schema.name,model:metadata.model,inputTokens:usage.input_tokens,outputTokens:usage.output_tokens,cachedTokens:cached,durationMs:metadata.durationMs});
        return result.output;
      }
    }catch(error){
      if(!settled){
        const unknown=launched&&!isChatBudgetError(error)&&error.details?.modelExecutionStarted!==false;
        if(unknown)budget.markUncertain(callId,estimate);else delete budget.snapshot.inFlight[key];
        budget.release(key);await saveExecution().catch(()=>{});
      }
      if(isChatBudgetError(error))throw error.budgetRequest?error:budget.pause(error);
      throw error;
    }finally{budget.release(key);}
  };
  await reportProgress('understanding');
  const legacyPlan=Object.values(budget.snapshot.calls||{}).find(c=>c.schema==='research_chat_plan_v2')?.result?.output;
  const plan=legacyPlan?{dimensions:legacyPlan.researchDimensions?.length?legacyPlan.researchDimensions:['project relevance','supporting and contrary evidence','methods and limitations'],queries:legacyPlan.queries||[],paperScope:legacyPlan.paperScope}:await call('plan',withPaperScopeInventory(analysisPlanSchema,inventoryDocuments),{task:'Make a small analysis plan, not a report. Return up to six evidence dimensions and short English keyword queries for local chunk retrieval. Do not request new papers. '+PAPER_SCOPE_INSTRUCTIONS+' When the request is about attached papers only, select attachmentDocumentIds; do not choose the entire library.',question:job.message.slice(0,1800),papers:documents.slice(0,100).map(d=>({id:d.id,title:String(d.title).slice(0,160)})),paperScopeInventory:paperScopeInventory(inventoryDocuments,prior,attachedDocumentIds)},1400);
  if(!budget.snapshot.paperScope){
    const scoped=await resolvePaperScope({projectId:job.projectId,message:job.message,selection:plan.paperScope,documents:inventoryDocuments,prior,attachmentDocumentIds:selectedIds,signal,
      resolve:(stage,schema,context)=>call(stage==='resolve'?'paper-scope':'paper-scope-repair-v1',schema,context,4000)});
    if(scoped.unresolved)return {...emptyPaperScopeResult(job,budget,null),kind:'answer',answer:job.language==='en'?'Please identify the papers by title or reference; the scope has not been expanded.':'请明确要看的论文标题或对应引用；当前未扩大文献范围。',stopReason:'paper-scope-unresolved',scopeClarification:true};
    budget.snapshot.paperScope=scoped;documents=validateSavedPaperScope(scoped,job.projectId,job.message,inventoryDocuments);await saveExecution();
  }
  if(!documents.length)return emptyPaperScopeResult(job,budget,budget.snapshot.paperScope);
  const dimensions=[...new Set((plan.dimensions||[]).map(s=>String(s).slice(0,160)))].slice(0,6);
  if(!dimensions.length)dimensions.push('Relevant evidence and limitations');
  queries=validLocalQueries(plan.queries);
  if(!queries.length){
    const repaired=await call('local-query-repair-v2',analysisPlanSchema,{task:'The retained plan has no usable local keywords. Generate short English keyword queries from the research question and project objects. This is local PDF retrieval, not online search: a ban on web search does not prohibit local keywords. Return at least one meaningful chemistry/topic query, not generic words such as project or papers.',question:job.message.slice(0,1800),dimensions},1000);
    queries=validLocalQueries(repaired.queries);
    if(!queries.length)throw Object.assign(new Error('未生成有效的本地文献检索词；已停止，未把文档开头当作检索结果。'),{code:'LOCAL_QUERY_REQUIRED'});
  }
  const normalizeRetrieval=result=>Array.isArray(result)?{rows:result,documents:documents.map(d=>{const rows=result.filter(r=>r.document_id===d.id),usable=rows.filter(r=>classifyResearchChunk(r).role==='research').length;return {documentId:d.id,usable,filtered:rows.length-usable,reason:usable?'keyword-match':'no-usable-excerpts'};})}:result;
  const selectionState=await memo('quality-selection-v2',async()=>{
    const retrieved=normalizeRetrieval(await retrieve(job.projectId,{queries,queryText:structureQueryText,documentIds:documents.map(d=>d.id),includeDiagnostics:true,agentic:true,agenticState:budget.snapshot.agenticInitial,onAgenticCheckpoint:async snapshot=>{budget.snapshot.agenticInitial=snapshot;await saveExecution();}}));
    const allowance=Math.max(1000,Math.min(15000,Math.floor((budget.remainingTokens-22000)*.3)));
    return {rows:chooseAnalysisChunks(retrieved.rows.filter(r=>documents.some(d=>d.id===r.document_id)),{maxTokens:allowance,maxChunks:42}),diagnostics:retrieved.documents.filter(d=>documents.some(doc=>doc.id===d.documentId)),retrievalTrace:retrieved.retrievalTrace};
  });localSearches++;
  retrievalDiagnostics=selectionState.diagnostics;const selection=selectionState.rows;selectedDocumentIds=[...new Set(selection.map(r=>r.document_id))];
  if(selection.some(r=>!documents.some(d=>d.id===r.document_id)))throw Object.assign(new Error('已保存的阅读片段不属于本次文献范围。'),{code:'PAPER_SOURCE_CHANGED'});
  await(dependencies.verifyStructureBindings||verifyStructureChunkBindings)(job.projectId,selection);
  const allSources=selection.map((row,i)=>chunkSource(row,job.projectId,`S${i+1}`)).filter(Boolean);
  if(job.leaseToken)await assertCurrentHybridSources(job.projectId,allSources.map(s=>({...s,setId:selection.find(r=>r.id===s.chunkId)?.chunk_set_id})),dependencies.hybridCurrentRows);
  if(allSources.some(s=>!documents.some(d=>d.id===s.documentId)))throw new Error('A retained paper is no longer available in this project');
  const batchTask='Return a paperReviews entry for EVERY documentId before optional second facts. Reuse exact fact quotes in reviews. Use undetermined for insufficient excerpts. Extract at most two short observations per paper. Prefer measured results and limitations to background. Supporting/contrary evidence must name its proposition and origin (study result, cited work, background). Report source findings, not new experimental advice. nextSections names reading locations only. Preserve chemicals and conditions; finish sentences.';
  const batchInput=batch=>({task:batchTask,question:job.message.slice(0,1400),dimensions,sources:batch.map(sourceForModel)});
  const outputAllowance=batch=>Math.min(2800,500+new Set(batch.map(s=>s.documentId)).size*360);
  const legacyLayout=Object.keys(budget.snapshot.calls).some(k=>k.includes(':quality-batch-'))&&!budget.snapshot.observations?.['analysis:batch-layout-v3:0'];
  const batches=await memo('batch-layout-v3',async()=>{
    const groups=[];let group=[];
    for(const source of allSources){const next=[...group,source],estimate=tokenSize({context:{stablePrefix,...batchInput(next)},schema:evidenceBatchSchema})+outputAllowance(next)+4500;
      if(group.length&&(tokenSize(next.map(sourceForModel))>4100||new Set(next.map(s=>s.documentId)).size>6||next.length>12||!legacyLayout&&estimate>Math.min(14000,budget.limits.perCallTokens))){groups.push(group);group=[];}group.push(source);
    }if(group.length)groups.push(group);return groups;
  });
  totalBatches=batches.length;
  const readBatch=async(batch,label,order=batches.length,defer=false)=>{
    activeBatches++;await reportProgress('reading');
    try{
      const output=await call(label,evidenceBatchSchema,batchInput(batch),outputAllowance(batch),14000,defer);
      if(!output)return false;
      const checked=validateEvidenceBatch(output,batch,dimensions);
      completedBatches.set(order,{batch,checked,reviews:validatePaperReviews(output,batch,checked.facts)});rebuild();return true;
    }finally{activeBatches--;await reportProgress(activeBatches?'reading':'reviewing');}
  };
  let pending=batches.map((_,i)=>i);
  while(pending.length){
    signal?.throwIfAborted();
    const wave=pending.slice(0,concurrency);
    const results=await Promise.allSettled(wave.map(i=>readBatch(batches[i],`quality-batch-${i}`,i,true)));
    await checkpointQueue;
    let advanced=false,failed;
    for(const [position,result] of results.entries()){
      if(result.status==='fulfilled'&&result.value){pending=pending.filter(i=>i!==wave[position]);advanced=true;}
      if(result.status==='rejected')failed||=result.reason;
    }
    if(failed){
      if(isChatBudgetError(failed))throw failed.budgetRequest?failed:budget.pause(failed);
      throw failed;
    }
    if(!advanced){addLimitation('本轮剩余额度或调用次数用于保留报告，未完成的文献已单独标记。');break;}
  }
  const compactFacts=()=>selectEvidenceFacts(facts).map(compactEvidenceFact);
  // Reuse legacy coverage results, but combine new gap review with the final
  // assessment instead of making another serial model request.
  const review=budget.snapshot.calls[`${ANALYSIS_VERSION}:quality-review`]?.result?.output||{gaps:dimensions.filter(d=>!facts.some(f=>f.dimension===d)),queries:[],sufficient:false};
  const extraState=await memo('quality-followup-v2',async()=>{
    const needing=paperStates().filter(p=>['needs-more','review-omitted','no-body-excerpts'].includes(p.status)).map(p=>p.documentId);
    if(budget.usedCalls>=budget.limits.modelCalls-1||budget.remainingTokens<28000||!needing.length&&(review.sufficient||!review.gaps.length||!facts.length))return {rows:[],diagnostics:[]};
    const followQueries=validLocalQueries(review.queries);const requestQueries=followQueries.length?followQueries:[...queries.slice(0,5),'experimental methods results'];
    const retrieved=normalizeRetrieval(await retrieve(job.projectId,{queries:requestQueries,queryText:structureQueryText,...(structureQueryText?{channels:['keyword','dense','entity','structure']}:{}),documentIds:needing.length?needing:documents.map(d=>d.id),excludeIds:sources.map(s=>s.chunkId),includeDiagnostics:true,preferSections:true}));
    return {rows:chooseAnalysisChunks(retrieved.rows.filter(row=>(needing.length?needing:documents.map(d=>d.id)).includes(row.document_id)&&!sources.some(s=>s.chunkId===row.id)),{maxTokens:2500,maxChunks:6}),diagnostics:retrieved.documents.filter(d=>documents.some(doc=>doc.id===d.documentId)),queries:requestQueries,retrievalTrace:retrieved.retrievalTrace};
  });
  if(extraState.queries){localSearches++;queries=[...new Set([...queries,...extraState.queries])];retrievalDiagnostics=retrievalDiagnostics.map(d=>{const next=extraState.diagnostics.find(n=>n.documentId===d.documentId);return next?{...d,usable:Math.max(d.usable,next.usable),followupAttempted:true,followup:next}:d;});}
  if(extraState.rows.some(r=>!documents.some(d=>d.id===r.document_id)))throw Object.assign(new Error('补充阅读片段超出已保存的文献范围。'),{code:'PAPER_SOURCE_CHANGED'});
  if(extraState.rows.length){const extraSources=extraState.rows.map((row,i)=>chunkSource(row,job.projectId,`S${allSources.length+i+1}`)).filter(Boolean);if(job.leaseToken)await assertCurrentHybridSources(job.projectId,extraSources.map(s=>({...s,setId:extraState.rows.find(r=>r.id===s.chunkId)?.chunk_set_id})),dependencies.hybridCurrentRows);totalBatches++;await readBatch(extraSources,'quality-followup-batch');}
  await reportProgress('writing');
  const states=paperStates();const allowedIds=new Set([...compactFacts().map(f=>f.sourceId),...states.flatMap(p=>p.review?[p.review.sourceId]:[])]),allowed=sources.filter(s=>allowedIds.has(s.id)).map(s=>{const fact=facts.find(f=>f.sourceId===s.id)||paperReviews.find(f=>f.sourceId===s.id);return {...s,pageNumber:fact.pages[0],pages:fact.pages,url:s.url.replace(/#page=\d+$/,`#page=${fact.pages[0]}`)};});
  let output;
  if(facts.length){
    let assessment={};
    // Production uses the adaptive per-request provider deadline after queueing.
    // An explicit caller/test deadline remains available.
    const summaryTimeoutMs=dependencies.summaryTimeoutMs??0;
    try{assessment=await call('quality-answer-v6',evidenceAnswerSchema,{task:'Check evidence coverage and return remaining questions and precise next sections to read. Per-paper facts and quotations are already retained. Never claim entire papers lack evidence. '+RESEARCH_PROPOSAL_INSTRUCTIONS+' '+RESEARCH_DECISION_INSTRUCTIONS,researchProgress:{questions:proposalBinding.questions},question:job.message.slice(0,1800),evidence:compactFacts(),documents:documents.filter(d=>allowed.some(s=>s.documentId===d.id)).map(d=>({id:d.id,title:d.title})),gaps:review.gaps,limitations:limitations.slice(0,8)},3200,0,false,summaryTimeoutMs);}
    catch(error){
      const unavailable=['MODEL_PROVIDER_REQUEST_FAILED','MODEL_REQUEST_ABORTED','MODEL_PROVIDER_CIRCUIT_OPEN','MODEL_PROVIDER_CAPACITY_TIMEOUT','MODEL_PROVIDER_WAIT_CANCELLED'].includes(error.code)||error.name==='AbortError'||error.code==='MODEL_PROVIDER_REJECTED'&&(error.details?.status===429||error.details?.status>=500);
      if(signal?.aborted||!unavailable)throw error;
      const notice=job.language==='en'?'Final gap assessment was unavailable; saved paper assessments and verified evidence are shown below. Gap review remains incomplete.':'最后的缺口检查未完成；以下直接整理已保存的逐篇判断和可核对证据，缺口仍需检查。';
      review.sufficient=false;addLimitation(notice);assessment={gaps:[...review.gaps.slice(0,5),notice]};
    }
    output=renderLiteratureReview({output:assessment,documents,sources,facts:selectEvidenceFacts(facts),gaps:review.gaps,language:job.language,paperStates:states});
    output.researchProposal=assessment.researchProposal;
    output.researchDecision=assessment.researchDecision;
  }
  else {output=renderLiteratureReview({output:{},documents,sources,facts:[],gaps:review.gaps,language:job.language,paperStates:states});output.answer=(job.language==='en'?'No source-backed findings were extracted.':'本轮未提取到可核对的研究结论。')+'\n\n'+output.answer;}
  const verified=dependencies.verify(output,allowed);
  if(verified.researchDecision)verified.researchDecision={...verified.researchDecision,planGoal:proposalBinding.planGoal,recordContextHash:proposalBinding.recordContextHash||null,questionHash:proposalBinding.questionHashes?.[verified.researchDecision.questionId]||null};
  if(verified.researchProposal){verified.researchProposal={...verified.researchProposal,briefHash:proposalBinding.briefHash,planGoal:proposalBinding.planGoal};verified.answer=job.language==='en'?'The candidate below compares competing explanations and proposes observations that could distinguish them. It remains a planning draft; source relationships and experimental suitability require review.':'下面的候选稿比较竞争解释，并提出可区分它们的观察。它仍是计划草稿，证据关系和实验适用性尚待核查。';}
  const missing=documents.filter(d=>!sources.some(s=>s.documentId===d.id)).map(d=>({id:d.id,title:d.title}));
  await(dependencies.verifyStructureBindings||verifyStructureChunkBindings)(job.projectId,[...selection,...extraState.rows]);
  const decorateChatResult=(value,docs)=>withChunkRetrievalTrace(decorateLiteratureResult(value,docs),[selectionState.retrievalTrace,extraState.retrievalTrace]);
  validateSavedPaperScope(budget.snapshot.paperScope,job.projectId,job.message,(await dependencies.getChatState(job.projectId,job.sessionId)).documents);
  verified.paperScope=budget.snapshot.paperScope;
  await savedConstraints.verify();
  return decorateChatResult({...verified,kind:'research',partial:states.some(p=>p.status!=='reviewed')||!review.sufficient,stopReason:review.sufficient?'coverage-sufficient':'evidence-gaps-remain',researchState:notebook(),analysisNotebook:{version:ANALYSIS_VERSION,retrievalProfile:'body-selection-v2',paperStates:states,paperReviews,retrievalDiagnostics,facts,limitations,gaps:review.gaps,unreadPapers:missing,rejectedClaims:rejected},modelCalls:calls,statistics:metrics(),literatureAcquisition:documents.map(d=>({documentId:d.id,title:d.title,doi:d.doi,status:'reused',reasonCode:'already-in-project'})),warnings:[job.language==='en'?'Analysis uses selected source chunks; full-paper reading and vector retrieval are not claimed.':'本轮按问题检索并分析选定切片，不代表逐篇全文阅读；当前使用关键词检索，尚非向量检索。',...(rejected?[job.language==='en'?`${rejected} claims without an exact supporting quote were excluded.`:`已排除 ${rejected} 条无法与原文摘录对应的提取结论。`]:[])],projectMemoryUpdates:[],budgetUsage:{tokens:budget.usedTokens,...budget.accounting,limits:budget.limits,exceeded:budget.chargedTokens>budget.limits.totalTokens},searchExecution:{status:'disabled',onlineAttempts:0,onlineCompleted:0,localAttempts:localSearches,localCompleted:localSearches,queries,providers:['project-chunks-keyword'],pagesRead:metrics().pages}},documents);
}

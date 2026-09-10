import crypto from 'node:crypto';
import {generateWithConversationSupervisorModel} from './model-adapter-service.mjs';
import {getProjectKnowledgeCards,readCardAssessments,saveCardAssessment} from '../repositories/literature-card-repository.mjs';
import {paperLookupPlan,paperMatchSchema,selectCardEvidence,validateCardMatches} from './paper-query-policy.mjs';
import {tokenSize} from './literature-analysis-policy.mjs';
import {decorateChatResult} from './chat-literature-report.mjs';
import {checkpointChatExecution,updateChatProgress} from '../repositories/research-chat-repository.mjs';
import {recordChatModelActivity} from '../repositories/research-activity-repository.mjs';
import {runReactionCatalogQuery} from './reaction-catalog-query.mjs';
const clean=s=>String(s||'').replace(/[\r\n]+/g,' ').replace(/\[S\d+\]/g,'').trim();
export async function runPaperCatalogQuery(job,deps,signal,budget,mode){
  if(Object.keys(budget.snapshot.inFlight||{}).some(key=>!budget.snapshot.calls[key]))throw new Error('上次部分模型请求结果尚未确认；请通过重试入口继续，已完成结果保留。');
  const generate=deps.generate||generateWithConversationSupervisorModel;
  const progress=deps.progress||(job.leaseToken?((phase,p)=>updateChatProgress(job,phase,p)):async()=>{});
  const activity=deps.modelActivity||(job.leaseToken?((type,p)=>recordChatModelActivity(job,type,p)):async()=>{});
  const save=()=>deps.checkpointExecution?deps.checkpointExecution(structuredClone(budget.snapshot)):job.leaseToken?checkpointChatExecution(job,budget.snapshot):Promise.resolve();
  const call=async(key,schema,context,maxOutputTokens,timeoutMs=0)=>{
    signal?.throwIfAborted();const saved=budget.snapshot.calls[key];if(saved)return saved.result.output;
    if(budget.snapshot.inFlight?.[key])throw new Error('上次请求结果尚未确认；请使用重试入口继续。');
    const estimate=tokenSize({context,schema})+maxOutputTokens+4500;budget.snapshot.nextAction=key.includes('plan')?'plan':'screen';
    if(estimate>budget.limits.perCallTokens||!budget.reserve(key,estimate))throw budget.pause({code:estimate>budget.limits.perCallTokens?'MODEL_CONTEXT_BUDGET_EXCEEDED':'CHAT_BUDGET_REQUIRED',details:{estimatedInputTokens:estimate-maxOutputTokens,maxOutputTokens,reserveTokens:0}});
    budget.snapshot.inFlight||={};budget.snapshot.inFlight[key]={callId:key,reservedTokens:estimate};
    const start=Date.now();let launched=false,settled=false;
    try{
      await save();await activity('model-started',{callId:key,schema:schema.name});launched=true;
      const requestSignal=timeoutMs?AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(timeoutMs)]):signal;
      const result=await generate({projectId:job.projectId,operation:'research-chat',context,outputSchema:schema,maxOutputTokens,maxTotalTokens:estimate,retainOverBudgetResult:true,reasoningEffort:'low',signal:requestSignal,metadata:{chatJobId:job.id}}).catch(error=>{if(error.completedResult)return error.completedResult;throw error;});
      budget.account(result);budget.snapshot.calls[key]={schema:schema.name,result};delete budget.snapshot.inFlight[key];settled=true;await save();
      await activity('model-completed',{callId:key,schema:schema.name,model:result.model||result.modelRef,durationMs:Date.now()-start,inputTokens:result.usage?.input_tokens,outputTokens:result.usage?.output_tokens});return result.output;
    }catch(error){
      if(!settled){if(!launched||error.details?.modelExecutionStarted===false)delete budget.snapshot.inFlight[key];else budget.markUncertain(key,estimate);}
      await save().catch(()=>{});await activity('model-failed',{callId:key,schema:schema.name,reasonCode:error.code||'MODEL_CALL_FAILED',durationMs:Date.now()-start}).catch(()=>{});throw error;
    }finally{budget.release(key);}
  };
  for(const c of Object.values(budget.snapshot.calls||{}))if(c.result)budget.account(c.result);
  budget.snapshot.workflow=`paper-catalog-${mode}-v1`;
  await progress('understanding',{mode:'imported',queryMode:mode});
  const library=await (deps.getKnowledgeCards||getProjectKnowledgeCards)(job.projectId,[]);
  if(mode==='lookup')return runReactionCatalogQuery({job,deps,signal,budget,library,call,progress});
  const plan=mode==='lookup'?await call('catalog-plan',paperLookupPlan,{task:'Translate only the current question into up to four precise English search terms or chemical names. Do not expand into project-wide goals, methods, stability or unrelated topics. Source scope is already local.',question:job.message},400):{terms:[]};
  const selected=await budget.memo('catalog-selection',()=>Promise.resolve(selectCardEvidence(library.cards,plan.terms,mode)));
  if(selected.sources.some(s=>!library.cards.some(c=>c.setId===s.setId)))throw new Error('文献版本已改变，请重新发起查询，避免复用过期证据。');
  const queryHash=crypto.createHash('sha256').update(JSON.stringify({version:1,mode,question:job.message.trim().toLowerCase(),terms:plan.terms})).digest('hex');
  const saved=deps.readCardAssessments?await deps.readCardAssessments(selected.sources.map(s=>s.setId),queryHash):job.leaseToken?await readCardAssessments(selected.sources.map(s=>s.setId),queryHash):[];
  const reused=new Map(saved.filter(r=>selected.sources.some(s=>s.setId===r.chunk_set_id&&s.chunkId===r.result.chunkId&&s.text.includes(r.result.quote))).map(r=>[r.chunk_set_id,r.result]));
  const missing=selected.sources.filter(s=>!reused.has(s.setId));
  let validated=[];
  if(missing.length){
    const output=await call('catalog-confirm',paperMatchSchema,{task:mode==='lookup'?'Answer ONLY the current paper-identification question. For each source decide confirmed, not-direct, or needs-review. Confirm only if this study itself addresses the requested objects/relation; a cited prior study or mere mention is insufficient. Quote the exact supplied text. Do not assess project equipment, propose experiments, discuss catalyst reuse, or add unrelated criteria. Leave uncertain matches pending.':'Give one concise source-grounded research topic per supplied paper. confirmed means its topic is supported by the excerpt, not a recommendation. Do not infer missing results. Quote one short exact clause from supplied text.',question:job.message,terms:plan.terms,sources:missing.map(({setId,score,...s})=>s)},mode==='lookup'?2200:5000);
    validated=validateCardMatches(output,missing);
    for(const m of validated)if(m.quote){const value={status:m.status,quote:m.quote,explanation:m.explanation,chunkId:m.source.chunkId};if(deps.saveCardAssessment)await deps.saveCardAssessment(m.source.setId,queryHash,value);else if(job.leaseToken)await saveCardAssessment(m.source.setId,queryHash,value);}
  }
  const matches=[...selected.sources.filter(s=>reused.has(s.setId)).map(s=>({...reused.get(s.setId),source:s})),...validated];
  const confirmed=matches.filter(m=>m.status==='confirmed'),pending=matches.filter(m=>m.status==='needs-review');
  const zh=job.language!=='en',t=(en,cn)=>zh?cn:en;
  const lines=[mode==='lookup'?t('## Papers matching your question','## 与本问题匹配的论文'):t('## Project literature overview','## 项目文献概览'),t(`Checked the current library of ${library.cards.length+library.pending.length} papers using source-linked cards.`,`已检查当前文献库的 ${library.cards.length+library.pending.length} 篇文献目录与可用知识卡。`)];
  if(!confirmed.length)lines.push(t('No direct match was confirmed from the selected excerpts. This does not establish that no such paper exists.','当前选定原文尚未确认直接匹配的论文；不能据此认定库中不存在。'));
  for(const m of confirmed)lines.push(`- **${clean(m.source.title)}**：${clean(m.explanation)} [${m.source.id}]\n\n  ${t('Original','原文')}：${clean(m.quote)}`);
  if(pending.length||library.pending.length||selected.omitted){lines.push(t('### Candidates needing verification','### 尚待核查的候选'));for(const m of pending)lines.push(`- **${clean(m.source.title)}**：${clean(m.explanation)}${m.quote?` [${m.source.id}]`:''}`);for(const p of library.pending)lines.push(`- ${clean(p.title)}：${t('Source card not ready','知识卡尚未就绪')}`);if(selected.omitted)lines.push(t(`${selected.omitted} additional matching candidates were outside this reading allowance.`, `另有 ${selected.omitted} 个命中候选未纳入本次原文确认范围。`));}
  const rejected=matches.filter(m=>m.status==='not-direct');if(rejected.length)lines.push(t(`${rejected.length} inspected candidates were not direct matches and are omitted from the main answer.`,`${rejected.length} 篇已核查候选不直接匹配，本次不展开无关内容。`));
  const cited=matches.filter(m=>m.quote&&m.status!=='not-direct').map(m=>({...m.source,key:m.source.chunkId,pageNumber:m.source.pages[0],kind:'full-text',text:library.cards.find(c=>c.documentId===m.source.documentId).excerpts.find(e=>e.chunkId===m.source.chunkId).text,url:`/api/projects/${job.projectId}/literature/${m.source.documentId}/file#page=${m.source.pages[0]}`}));
  const statistics={mode:'imported',queryMode:mode,candidates:library.cards.length+library.pending.length,inspectedPapers:matches.length,chunks:matches.length,pages:new Set(matches.flatMap(m=>m.source.pages.map(p=>m.source.documentId+':'+p))).size,acquired:0};
  const facts=matches.filter(m=>m.quote).map(m=>({sourceId:m.source.id,documentId:m.source.documentId,chunkId:m.source.chunkId,title:m.source.title,pages:m.source.pages,quote:m.quote,claim:m.explanation,stance:'context'}));
  await progress('writing',statistics);
  return decorateChatResult({kind:'research',answer:lines.join('\n\n'),citations:cited,statistics,partial:pending.length>0||library.pending.length>0||selected.omitted>0,stopReason:'catalog-query-completed',analysisNotebook:{version:'source-card-v1',facts,paperStates:[],paperReviews:[],gaps:[],unreadPapers:[]},budgetUsage:{tokens:budget.usedTokens,...budget.accounting,limits:budget.limits,exceeded:false},searchExecution:{status:'disabled',onlineAttempts:0,onlineCompleted:0,localAttempts:1,localCompleted:1,queries:plan.terms,providers:['knowledge-cards-keyword'],pagesRead:statistics.pages},projectMemoryUpdates:[],warnings:[],knowledgeCards:{reusedAssessments:reused.size,available:library.cards.length}},library.cards.map(c=>({id:c.documentId,title:c.title})));
}

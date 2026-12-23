import * as store from '../repositories/research-direction-repository.mjs';
import {generateWithConversationSupervisorModel} from './model-adapter-service.mjs';
import {retrieveSubstrateSources} from './substrate-exploration-service.mjs';
import {validateSubstrateSources} from './substrate-evidence-service.mjs';
import {tokenSize} from './literature-analysis-policy.mjs';
import {scanForSensitiveData,estimateModelInputTokens} from '@auto-r/agent';
import {DIRECTION_INSTRUCTIONS,directionQuerySchema,directionSchema,prepareDirections} from './research-direction-policy.mjs';

export async function executeDirectionReview(claim,deps={},signal){
 const repository=deps.repository||store,generate=deps.generate||generateWithConversationSupervisorModel;
 const snapshot=await repository.loadDirectionSnapshot(claim.projectId);
 let task=claim;
 try{
  if(!snapshot.ready||snapshot.hash===claim.lastHash){await repository.finishDirectionReview(claim,snapshot);return null;}
  task=await repository.openDirectionRun(claim,snapshot);
  if(!task){await repository.finishDirectionReview(claim,snapshot);return null;}
  const checkpoint=structuredClone(task.checkpoint),input=snapshot.input,previous=await repository.previousDirections(task.projectId);
  const context={instructions:DIRECTION_INSTRUCTIONS+' Use previousRef=P1/P2/etc when a branch restates a previous direction, including paraphrases; otherwise use an empty string.',language:input.language,goal:input.goal,brief:Object.fromEntries(Object.entries(input.brief).map(([key,field])=>[key,{value:field.value,basis:field.basis}])),
   constraints:input.constraints,projectConstraints:input.projectConstraints,formalBrief:input.formalBrief,contract:input.contract,results:input.results,hypotheses:input.hypotheses,
   scheme:input.scheme,research:input.research,continuousResearch:input.automation?.summaries||null,
   previousDirections:previous.slice(0,12).map((b,i)=>({id:`P${i+1}`,title:b.title,kind:b.kind,hypothesis:b.hypothesis,decision:b.decision,comparison:b.comparison})),
   scope:input.automation?.settings.onlineAllowed?'Current project sources and authorized online literature; links only. Prior generated summaries are planning context, never evidence.': 'Only current project literature. Prior generated summaries are planning context, never source evidence. Results are researcher-reported, not independently validated.'};
  const verify=async()=>{
   signal?.throwIfAborted();
   const current=await repository.loadDirectionSnapshot(task.projectId);
   if(!current.active||current.hash!==snapshot.hash)throw Object.assign(new Error('Research context changed'),{code:'DIRECTION_SOURCE_CHANGED'});
  };
  const call=async(key,schema,extra,maxOutputTokens)=>{
   await verify();
   if(checkpoint[key])return checkpoint[key];
   const payload=structuredClone({...context,...extra});
   if(!scanForSensitiveData(JSON.stringify(payload)).safe)throw Object.assign(new Error('Sensitive data in research context'),{code:'DIRECTION_SENSITIVE_CONTEXT'});
   // Reduce older planning context before touching current constraints or source
   // quotations. A large library is retrieved selectively, never pasted wholesale.
   const over=()=>Math.max(tokenSize({payload,schema}),estimateModelInputTokens({context:payload,outputSchema:schema,providerInputOverheadTokens:1500}))+maxOutputTokens>23500;
   for(const field of ['research','previousDirections','hypotheses'])while(over()&&payload[field]?.length)payload[field].pop();
   if(over())payload.scheme=null;
   while(over()&&payload.sources?.length>1)payload.sources.pop();
   if(over())throw Object.assign(new Error('Current context exceeds the bounded automatic review'),{code:'DIRECTION_CONTEXT_LIMIT'});
   await repository.saveDirectionCheckpoint(task,checkpoint,{reserve:true});
   const result=await generate({projectId:task.projectId,operation:'research-chat',context:payload,outputSchema:schema,maxOutputTokens,maxTotalTokens:24000,reasoningEffort:'low',signal,metadata:{researchDirectionId:task.id,stage:key}});
   checkpoint[key]=result.output;
   checkpoint.calls=[...(checkpoint.calls||[]),{stage:key,model:result.model||result.modelRef,usage:result.usage}];
   await repository.saveDirectionCheckpoint(task,checkpoint);
   return result.output;
  };
  const plan=await call('queries',directionQuerySchema,{task:'Plan up to three targeted English searches to compare promising directions with the current route. Seek a mechanistic bridge, condition compatibility, and counterexamples. Do not force multicomponent chemistry. Return zero queries if no useful investigation is justified.'},700);
  const queries=(plan.queries||[]).filter(q=>typeof q==='string'&&q.trim()&&!/\p{Script=Han}/u.test(q)).slice(0,3).map(q=>q.slice(0,350));
  if(!checkpoint.retrieval){
   checkpoint.retrieval=queries.length&&(input.documentIds.length||input.automation?.settings.onlineAllowed)?await(deps.retrieve||retrieveSubstrateSources)({run:{projectId:task.projectId,contract:input.automation?{sourceScope:input.automation.settings.onlineAllowed?'online':'project',documentIds:input.documentIds,language:input.language,acquisitionMode:'links-only'}:{sourceScope:'project',documentIds:input.documentIds}}},queries,signal):{sources:[],errors:[],execution:{local:'not-run',online:'not-requested'}};
   await repository.saveDirectionCheckpoint(task,checkpoint);
  }
  const retainedSources=(input.automation?.sources||[]).filter(s=>!s.documentId||input.documentIds.includes(s.documentId));
  const paperSources=[...new Map([...checkpoint.retrieval.sources.filter(s=>input.documentIds.includes(s.documentId)||!s.documentId&&input.automation?.settings.onlineAllowed),...retainedSources].map(s=>[s.key||s.url||s.title,s])).values()];
  await(deps.verifySources||validateSubstrateSources)(task.projectId,paperSources);
  const sources=[...paperSources,...input.results.slice(0,6).map(r=>({key:`result:${r.id}:v${r.version}`,title:input.language==='en'?'Recorded project observation':'项目已记录观察',kind:'project-result',text:r.summary,resultId:r.id,resultVersion:r.version}))].map((s,i)=>({...s,id:`S${i+1}`}));
  const output=await call('comparison',directionSchema,{task:'Compare evidence-grounded new branches with continuing the baseline. Recommend only a useful, specific opportunity with a testable next step. If no improvement is justified return zero branches and explain why. New results can challenge a hypothesis, but measurement problems cannot establish chemical failure.',sources:sources.map(({id,title,kind,text})=>({id,title,kind,text})),retrieval:checkpoint.retrieval.execution},4200);
  const prepared=prepareDirections(output,sources,previous);
  const result={...prepared,retrieval:checkpoint.retrieval.execution,modelCalls:checkpoint.calls,gaps:[...prepared.gaps,...(checkpoint.retrieval.errors||[]).slice(0,3).map(e=>String(e).slice(0,300))]};
  result.visible=result.branches.some(b=>b.recommendation!=='defer'&&b.evidence.length>0);
  await verify();await(deps.verifySources||validateSubstrateSources)(task.projectId,paperSources);
  await repository.finishDirectionReview(task,snapshot,result);
  return result;
 }catch(error){
  // Retain failed stages. The queue retries transient failures at most twice,
  // within the same four-call ceiling; crashes resume checkpoints under a lease.
  try{await repository.finishDirectionReview(task||claim,snapshot,null,error);}catch{}
  if(deps.throwErrors)throw error;
  return null;
 }
}

export function startResearchDirectionLoop(){
 let pending=null,stopped=false;const controller=new AbortController();
 const tick=async()=>{
  if(stopped||pending)return;
  pending=(async()=>{const task=await store.claimDirectionReview();if(!task)return;
   const local=new AbortController(),signal=AbortSignal.any([local.signal,controller.signal]);let checking=false;
   const timer=setInterval(async()=>{if(checking)return;checking=true;try{if(!await store.heartbeatDirection(task))local.abort();}catch{local.abort();}finally{checking=false;}},20000);timer.unref();
   try{await executeDirectionReview(task,{},signal);}finally{clearInterval(timer);}
  })();
  try{await pending;}catch(e){console.error('Research direction review deferred:',e.code||e.name);}finally{pending=null;}
 };
 const timer=setInterval(tick,10000);timer.unref();
 return async()=>{stopped=true;clearInterval(timer);controller.abort();await pending;};
}

import * as store from '../repositories/recommendation-repository.mjs';
import {generateWithConversationSupervisorModel} from './model-adapter-service.mjs';
import {retrieveSubstrateSources} from './substrate-exploration-service.mjs';
import {validateSubstrateSources} from './substrate-evidence-service.mjs';
import * as legacyPriority from './recommendation-policy.mjs';
import {selectPriorityPortfolio,priorityHash} from './recommendation-policy.mjs';
import {CONTINUOUS_VERSION,CONTINUOUS_DIMENSIONS,CONTINUOUS_INSTRUCTIONS,continuousSchema,normalizeContinuousAssessment} from './recommendation-continuous.mjs';
import {molarPriceSummaries,molarCostDimension} from './procurement-molar.mjs';
import {pricePortfolio,costDimension} from './procurement-policy.mjs';
import {discoverSupplierOffers} from './procurement-online.mjs';
import {procurementTargets,procurementLookupKey} from './procurement-identity.mjs';
import {createQuoteModelExtractor} from './procurement-model.mjs';
import {tokenSize} from './literature-analysis-policy.mjs';
import {prepareCostRequirements,procurementNextSteps,estimateReactionCosts,estimatedCostDimension} from './recommendation-cost.mjs';
import {candidateSafetyAlerts,safetyQueries,discoverSafetySources} from './recommendation-safety.mjs';
import {followupTargets,mergeFollowup,compactSearchAttempts} from './recommendation-followup.mjs';

export function boundPriorityContext(context,maxTokens=7000,{allowEvidencePruning=true}={}){
 const c=structuredClone(context);
 const text=(v,n=400)=>typeof v==='string'?v.slice(0,n):v;
 const molecule=m=>({name:m.name,smiles:m.canonicalSmiles||m.smiles||'',status:m.status});
 // Depictions, fingerprints, repair logs and repeated chat prose are not model
 // evidence. Preserve molecular identities, all conditions and user constraints.
 const history=new Map();
 c.candidates=(c.candidates||[]).map(candidate=>{
  const {recommendationHistory,...item}=candidate;
  const historyRefs=(context.round>0?[]:(recommendationHistory||[]).slice(-1)).map(h=>{
   const compact={request:text(h.request),rationale:text(h.rationale),basis:h.basis,uncertainties:(h.uncertainties||[]).map(v=>text(v,500))};
   const key=JSON.stringify(compact);if(!history.has(key))history.set(key,{id:`H${history.size+1}`,...compact});return history.get(key).id;
  });
  return {...item,rationale:text(item.rationale),uncertainty:(item.uncertainty||[]).map(v=>text(v,500)),reactants:item.reactants?.map(molecule),products:item.products?.map(molecule),
   scoringTarget:item.scoringTarget?{status:item.scoringTarget.status,basis:item.scoringTarget.basis,reactantIndex:item.scoringTarget.reactantIndex,contextKey:item.scoringTarget.contextKey,backgroundVerified:item.scoringTarget.backgroundVerified,fixedReactants:item.scoringTarget.fixedReactants?.map(molecule),reason:item.scoringTarget.reason}:undefined,historyRefs:[...new Set(historyRefs)]};
 });
 c.sharedRecommendationHistory=[...history.values()];
 // The retrieval layer keeps the full document allow-list. Opaque IDs add no chemistry to a model prompt.
 if(c.contract?.documentIds){c.contract.documentCount=c.contract.documentIds.length;delete c.contract.documentIds;}
 // Preserve every condition value while factoring out repetition within each candidate's screenings.
 c.sharedPlannedConditions=[];
 for(const id of new Set((c.plannedConditions||[]).map(s=>s.candidateId))){
  const rows=c.plannedConditions.filter(s=>s.candidateId===id);if(rows.length<2)continue;
  const common=Object.fromEntries(Object.entries(rows[0].parameters||{}).filter(([k,v])=>rows.every(s=>JSON.stringify(s.parameters?.[k])===JSON.stringify(v))));
  if(Object.keys(common).length){c.sharedPlannedConditions.push({candidateId:id,parameters:common});for(const row of rows)for(const k of Object.keys(common))delete row.parameters[k];}
 }
 c.searchAttempts=compactSearchAttempts(c.searchAttempts);
 // Select evidence before the size guard: filling a large token budget is not a goal.
 // Round-robin candidate coverage retains opposing evidence ahead of neutral hits.
 const cited=new Set((context.previous?.assessments||[]).flatMap(a=>(a.dimensions||[]).flatMap(d=>d.sourceIds||[])));
 const safetyOnly=context.followupTargets?.length&&context.followupTargets.every(t=>t.dimensions.every(k=>k==='safety'));
 const rank=s=>(/against|contradict|negative/i.test(s.relation||'')?8:0)+(cited.has(s.id)?4:0)+(s.kind==='safety-excerpt'?(safetyOnly?12:3):0)+(s.candidateId?2:0);
 const groups=new Map();
 for(const s of [...c.sources].sort((a,b)=>rank(b)-rank(a))){const key=s.candidateId||'common';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s);}
 const chosen=[],seen=new Set(),budget=context.round>0?8:12;
 while(chosen.length<budget&&[...groups.values()].some(g=>g.length))for(const group of groups.values()){
  const s=group.shift();if(!s||chosen.length>=budget)continue;const key=priorityHash([s.key||s.title,s.text]);if(seen.has(key))continue;seen.add(key);chosen.push(s);
 }
 c.sources=chosen.map(s=>({id:s.id,title:text(s.title,180),kind:s.kind,candidateId:s.candidateId,relation:s.relation,text:s.text?.slice(0,900)}));
 c.comparisonSet=c.comparisonSet.slice(0,200);
 if(context.followupTargets?.length){
  if(!context.followupTargets.some(t=>t.dimensions.includes('novelty')))c.comparisonSet=[];
  if(!context.followupTargets.some(t=>t.dimensions.includes('information')))c.hypotheses=[];
 }
 if(c.previous)c.previous={assessments:c.previous.assessments?.map(a=>({candidateId:a.candidateId,dimensions:a.dimensions.filter(d=>!c.followupTargets||c.followupTargets.some(t=>t.candidateId===a.candidateId&&t.dimensions.includes(d.key))).map(d=>({key:d.key,score:d.score,missing:[...new Set(d.missing||[])].slice(0,2).map(v=>String(v).slice(0,100))}))}))};
 c.contextCoverage={sourceCount:context.sources.length,includedSourceCount:c.sources.length,comparisonCount:context.comparisonSet.length,includedComparisonCount:c.comparisonSet.length,documentCount:context.contract?.documentIds?.length||0,conditionsFactored:true,previousMissingItemsAreSummaries:true,historicalNarrativesAreExcerpts:true};
 while(allowEvidencePruning&&tokenSize(c)>maxTokens&&c.sources.length>1){c.sources.shift();c.contextCoverage.includedSourceCount=c.sources.length;}
 while(allowEvidencePruning&&tokenSize(c)>maxTokens&&c.comparisonSet.length){c.comparisonSet.pop();c.contextCoverage.includedComparisonCount=c.comparisonSet.length;}
 if(tokenSize(c)>maxTokens)throw Object.assign(new Error('单个底物的必要评分上下文仍超出容量；已保存其他底物的进度，请核对该项过长的条件或研究约束。'),{code:'PRIORITY_CONTEXT_TOO_LARGE',tokens:tokenSize(c),maxTokens});
 c.contextCoverage.includedSourceCount=c.sources.length;c.contextCoverage.includedComparisonCount=c.comparisonSet.length;return c;
}

export async function executeRecommendation(task,deps={},signal){
 const repository=deps.repository||store,generate=deps.generate||generateWithConversationSupervisorModel,retrieve=deps.retrieve||retrieveSubstrateSources;
 const checkpoint=structuredClone(task.checkpoint||{}),input=task.input,{candidates,contract,settings,weights,quotes}=input;
 const continuous=input.scoringVersion===CONTINUOUS_VERSION;
 if(input.scoringVersion&&!continuous)throw new Error('无法识别此评分规则版本，未修改保存的结果。');
 const PRIORITY_DIMENSIONS=continuous?CONTINUOUS_DIMENSIONS:legacyPriority.PRIORITY_DIMENSIONS,PRIORITY_VERSION=continuous?CONTINUOUS_VERSION:legacyPriority.PRIORITY_VERSION;
 const PRIORITY_INSTRUCTIONS=continuous?CONTINUOUS_INSTRUCTIONS:legacyPriority.PRIORITY_INSTRUCTIONS,SAFETY_ASSESSMENT_INSTRUCTIONS=continuous?'':legacyPriority.SAFETY_ASSESSMENT_INSTRUCTIONS;
 const prioritySchema=continuous?continuousSchema:legacyPriority.prioritySchema,normalizeAssessment=continuous?normalizeContinuousAssessment:legacyPriority.normalizeAssessment;
 const concurrency=Math.max(1,Math.min(4,Number(deps.concurrency??process.env.AUTO_R_PRIORITY_CONCURRENCY)||4)),runningKeys=new Set();
 let writes=Promise.resolve();
 const updateProgress=()=>{
  const plan=checkpoint.batchPlan||[],processed=plan.reduce((n,p)=>n+(checkpoint.batches[p.key]?.completed?p.candidateIds.length:0),0);
  const active=plan.filter(p=>runningKeys.has(p.key)&&!checkpoint.batches[p.key]?.completed);
  const activeBatches=active.map(p=>({key:p.key,names:p.candidateIds.map(id=>candidates.find(c=>c.id===id)?.name),round:(checkpoint.batches[p.key]?.round||0)+1,stage:checkpoint.batches[p.key]?.stage||'preparing'}));
  checkpoint.progress={total:candidates.length,processed,batches:plan.length,completedBatches:plan.filter(p=>checkpoint.batches[p.key]?.completed).length,splits:checkpoint.splits||0,currentNames:activeBatches.flatMap(b=>b.names),round:activeBatches[0]?.round||0,activeBatches,concurrency,stage:checkpoint.stage||'scoring',pricesProcessed:checkpoint.online?.length||0,pricesTotal:checkpoint.priceTotal||0};
 };
 // Serialize immutable snapshots: concurrent completions must never overwrite
 // newer sibling progress with an older in-flight database write.
 const save=(options={})=>{updateProgress();const snapshot=structuredClone(checkpoint);const pending=writes.then(()=>repository.recommendationCheckpoint(task,snapshot,options));writes=pending.catch(()=>{});return pending;};
 checkpoint.batches||={};checkpoint.attempts||=[];
 // Stable, persisted membership also understands pre-upgrade offset batches.
 checkpoint.batchPlan??=Array.from({length:Math.ceil(candidates.length/4)},(_,i)=>({key:String(i*4),candidateIds:candidates.slice(i*4,i*4+4).map(c=>c.id)}));
 const plannedIds=checkpoint.batchPlan.flatMap(p=>p.candidateIds);
 if(plannedIds.length!==candidates.length||new Set(plannedIds).size!==candidates.length||plannedIds.some(id=>!candidates.some(c=>c.id===id)))throw new Error('评分批次未完整覆盖原始所选底物，请核对保存的任务。');
 if(!checkpoint.requirements){checkpoint.requirements=await prepareCostRequirements(input);await save();}
 const requirements=checkpoint.requirements;
 const costs=candidates.map(c=>pricePortfolio([c.id],requirements,quotes,settings));
 const sameGroup=(a,b)=>(a.scoringTarget?.contextKey||null)===(b.scoringTarget?.contextKey||null);
 const peerCosts=c=>costs.filter((_,i)=>sameGroup(c,candidates[i]));
 checkpoint.sharedSafety||={};const safetyPending=new Map(),retrievalPending=new Map();
 const sharedRetrieve=async queries=>{
  const key=priorityHash(queries);if(!retrievalPending.has(key))retrievalPending.set(key,retrieve({run:{projectId:task.project_id,contract}},queries,signal));
  return retrievalPending.get(key);
 };
 const lookupSafety=async molecule=>{
  const key=priorityHash([molecule.canonicalSmiles||molecule.smiles||molecule.name,contract.sourceScope]);
  if(checkpoint.sharedSafety[key])return checkpoint.sharedSafety[key];
  if(!safetyPending.has(key))safetyPending.set(key,(async()=>{
   const single={...molecule,reactants:[molecule]};
   const result=deps.safetySearch?await deps.safetySearch([single],contract,{signal}):contract.sourceScope==='online'?await discoverSafetySources([single],contract,{signal}):await sharedRetrieve(safetyQueries([single]));
   checkpoint.sharedSafety[key]={...result,molecule: {name:molecule.name,smiles:molecule.canonicalSmiles||molecule.smiles},checkedAt:new Date().toISOString()};await save();return checkpoint.sharedSafety[key];
  })());return safetyPending.get(key);
 };
 const processBatch=async({key,candidateIds})=>{
  const offset=key,batch=candidateIds.map(id=>candidates.find(c=>c.id===id));
  if(batch.some(c=>!c))throw new Error('评分批次与保存的底物范围不一致，请重新读取原始方案。');
  const refs=new Map(batch.map((c,i)=>[c.id,`K${i+1}`]));let b=checkpoint.batches[key];
  checkpoint.activeBatch=key;
  if(!b){
   const evidence=batch.flatMap(c=>(c.evidence||[]).filter(e=>e.source?.available!==false).map(e=>({...e.source,text:e.quote,candidateId:c.id,relation:e.relation})));
   b=checkpoint.batches[key]={sources:evidence.map((s,i)=>({...s,id:`B${offset}S${i+1}`})),round:0,attempts:[],outputs:[]};await save();
  }
  if(!b.safetyAlerts){b.safetyAlerts={};for(const c of batch){const alert=await candidateSafetyAlerts(c);if(alert){b.safetyAlerts[c.id]=alert;b.sources.push({...alert.source,id:`B${offset}S${b.sources.length+1}`});}}await save();}
  if(b.completed)return;
  if(batch.every(c=>c.scoringTarget?.status==='unresolved')){
   b.assessments=batch.map(c=>normalizeAssessment(c,{},[],{weights}));b.completed=true;await save();return;
  }
  for(;b.round<3;b.round++){
   signal?.throwIfAborted();
   if(!b.outputs[b.round]){
    if(b.round>0){
     if(!b.retrieval?.[b.round]){
      b.stage='retrieving';await save();
      const previous=b.outputs[b.round-1],targets=followupTargets(b.assessments),safetyMissing=targets.some(t=>t.dimensions.includes('safety')),otherMissing=targets.some(t=>t.dimensions.some(k=>k!=='safety')),queries=[...new Set((previous?.assessments||[]).filter(a=>targets.some(t=>t.candidateId===a.candidateId&&t.dimensions.some(k=>k!=='safety'))).flatMap(a=>a.followupQueries||[]))].filter(q=>typeof q==='string'&&q.trim()).slice(0,3);
      // A missing model query does not let an unknown assessment skip searching.
      if(otherMissing&&!queries.length)queries.push(`${batch.map(c=>c.name).join(' ')} ${contract.transformation||contract.goal} reactivity compatibility evidence`.slice(0,350));
      let retrieved;try{retrieved=otherMissing?await sharedRetrieve(queries):{sources:[],execution:{local:'not-needed'}};}catch(e){if(signal?.aborted)throw e;retrieved={sources:[],errors:[e.message],execution:{local:'failed'}};}
      b.retrieval||={};b.retrieval[b.round]=retrieved;b.attempts.push({round:b.round,queries,execution:retrieved.execution,errors:retrieved.errors||[]});
      const existing=new Set(b.sources.map(s=>priorityHash([s.key,s.text]))),add=s=>{const hash=priorityHash([s.key,s.text]);if(!existing.has(hash)){existing.add(hash);b.sources.push({...s,id:`B${offset}S${b.sources.length+1}`});}};
      for(const s of retrieved.sources||[])add(s);
      if(safetyMissing&&!b.safetyLookup){
       const molecules=[...new Map(batch.flatMap(c=>c.reactants?.length?c.reactants:[c]).map(m=>[m.canonicalSmiles||m.smiles||m.name,m])).values()],results=[];
       for(const m of molecules){signal?.throwIfAborted();results.push(await lookupSafety(m));}
       b.safetyLookup={sources:results.flatMap(r=>r.sources||[]),attempts:results.flatMap(r=>r.attempts||[])};for(const s of b.safetyLookup.sources)add(s);
      }
      await save();
     }
    }
    const targets=b.round>0?followupTargets(b.assessments):[];
    if(b.round>0&&targets.length&&targets.every(t=>t.dimensions.every(k=>k==='safety'))&&!(b.safetyLookup?.sources||[]).length){
     // No new hazard evidence: preserve the explicit structural estimate and
     // its remaining checks, rather than asking the model to repeat it.
     b.completed=true;await save();return;
    }
    await (deps.verifySources||((sources)=>validateSubstrateSources(task.project_id,sources)))(b.sources.filter(s=>s.documentId));
    const context={instructions:PRIORITY_INSTRUCTIONS+'\n'+SAFETY_ASSESSMENT_INSTRUCTIONS,contract,rubric:PRIORITY_DIMENSIONS,settings:{country:settings.country,budget:settings.budget,currency:settings.currency},candidates:batch.map(c=>({id:c.id,name:c.name,smiles:c.canonicalSmiles,reactants:c.reactants,rationale:c.rationale,uncertainty:c.uncertainty,disposition:c.disposition,scaffold:c.scaffold?.key,category:c.categoryId})),comparisonSet:candidates.map(c=>({id:c.id,smiles:c.canonicalSmiles,scaffold:c.scaffold?.key,contextKey:c.scoringTarget?.contextKey})),sources:b.sources.slice(-32).map(s=>({...s,text:s.text?.slice(0,1600)})),previous:b.outputs[b.round-1]||null,searchAttempts:b.attempts,round:b.round,mode:input.mode};
    context.sources=b.sources.filter(s=>!s.candidateId||refs.has(s.candidateId)).slice(-32).map(s=>({...s,text:s.text?.slice(0,1600)}));
    context.instructions+=' Score each named VARIABLE SUBSTRATE in its supplied fixed reaction background and proposed product context. Never score a common fixed reactant as if it were that substrate. Unresolved targets must remain unscored. Safety includes the whole planned reaction. Different fixed backgrounds are context-specific priorities, not controlled head-to-head comparisons. Historical recommendation rationales are unverified hypotheses, not evidence. sharedRecommendationHistory contains excerpts of repeated historical prose, linked by historyRefs; it is not evidence. sharedPlannedConditions contains exact common parameters; combine these with each row delta.';
    context.candidates=context.candidates.map((c,i)=>({...c,scoringTarget:batch[i].scoringTarget,products:batch[i].products,recommendationHistory:batch[i].origins?.map(o=>({request:o.message,rationale:o.rationale,basis:o.basis,uncertainties:o.uncertainties})).slice(-6)}));
    context.comparisonInstructions='Use each candidate scoringTarget.fixedReactants as its exact background, overriding generic contract component labels. Compare substrates only within the same contextKey. Shared baseline entries are different scoring views of one reaction, not independent experiments or evidence. Same fixed reactants do not establish equal reaction conditions.';
    context.previousObservations=(input.previousObservations||[]).filter(o=>batch.some(c=>c.id===o.candidate_id)).slice(0,12);context.feedback=(input.feedback||[]).slice(0,8);
    context.hypotheses=(input.hypotheses||[]).slice(0,6).map(h=>({statement:h.statement,alternative:h.alternative,discriminatingObservation:h.discriminatingObservation}));
    context.plannedConditions=(input.screenings||[]).filter(s=>batch.some(c=>c.id===s.candidateId)).map(s=>({candidateId:s.candidateId,label:s.label,parameters:Object.fromEntries(Object.entries(s.parameters||{}).map(([k,p])=>[k,{value:p.value,unit:p.unit,basis:p.basis}]))}));
    // The model only copies short batch-local references, never persistent UUIDs.
    context.candidates=context.candidates.map(c=>({...c,id:refs.get(c.id)}));
    context.sources=context.sources.map(s=>({...s,candidateId:refs.get(s.candidateId)}));
    context.comparisonSet=context.comparisonSet.map(({id,...c},i)=>({...c,id:`G${i+1}`}));
    if(context.previous)context.previous={assessments:context.previous.assessments?.map(a=>({...a,candidateId:refs.get(a.candidateId)}))};
    context.previousObservations=context.previousObservations.map(o=>({candidateId:refs.get(o.candidate_id),observation:{...o.observation,candidateId:refs.get(o.candidate_id)}}));
    context.plannedConditions=context.plannedConditions.map(s=>({...s,candidateId:refs.get(s.candidateId)}));
    if(b.round>0){
     context.followupTargets=targets.map(t=>({...t,candidateId:refs.get(t.candidateId)}));
     context.instructions=context.instructions.replace('Assess all five dimensions;','Assess ONLY followupTargets dimensions;')+' Return only requested missing dimensions. Supported previous scores are retained server-side. Keep reasons concise (one or two sentences); do not repeat input narratives.';
     context.rubric=PRIORITY_DIMENSIONS.filter(d=>targets.some(t=>t.dimensions.includes(d.key)));
    }else context.instructions+=' Keep each reason to one or two sentences. Do not repeat input narratives.';
    let bounded;
    try{bounded=boundPriorityContext(context,deps.maxContextTokens??(b.round>0?7000:10000),{allowEvidencePruning:batch.length===1});}
    catch(error){
     if(error.code!=='PRIORITY_CONTEXT_TOO_LARGE')throw error;
     if(batch.length===1){
      // Long genuine conditions may exceed the soft target. Never shorten the
      // protocol or constraints merely to hit it; retain the previous hard cap.
      bounded=boundPriorityContext(context,deps.maxContextTokens??14000);
     }else{
     const middle=Math.ceil(batch.length/2),parts=[candidateIds.slice(0,middle),candidateIds.slice(middle)];
     const children=parts.map((ids,i)=>({key:`${key}.${i}`,candidateIds:ids}));
     // Preserve earlier rounds and evidence IDs. Archived parents retain call
     // provenance, while only leaf assessments contribute to final results.
     for(const child of children){const next=structuredClone(b);delete next.splitInto;delete next.modelCalls;
      next.outputs=next.outputs.map(o=>({...o,assessments:(o.assessments||[]).filter(a=>child.candidateIds.includes(a.candidateId))}));
      next.assessments=next.assessments?.filter(a=>child.candidateIds.includes(a.candidateId));
      checkpoint.batches[child.key]=next;
     }
     b.splitInto=children.map(c=>c.key);checkpoint.batchPlan.splice(checkpoint.batchPlan.findIndex(p=>p.key===key),1,...children);
     checkpoint.splits=(checkpoint.splits||0)+1;
     checkpoint.activeBatch=children[0].key;updateProgress();
     await save({additionalCalls:3});
     return;
     }
    }
    b.visibleSources||={};b.visibleSources[b.round]=bounded.sources.map(s=>s.id);
    b.contextTokens||={};b.contextTokens[b.round]=tokenSize(bounded);
    updateProgress();
    b.stage='scoring';await save({reserve:true});
    const schema=structuredClone(prioritySchema);
    if(b.round>0)schema.schema.properties.assessments.items.properties.dimensions.items.properties.key.enum=[...new Set(targets.flatMap(t=>t.dimensions))];
    const dimensionCount=b.round>0?targets.reduce((n,t)=>n+t.dimensions.length,0):batch.length*5;
    const maxOutputTokens=Math.min(continuous?14000:6500,Math.max(1800,dimensionCount*(continuous?600:260)));
    // Total budget includes provider/schema framing, not just our context JSON.
    const maxTotalTokens=Math.max(16000,tokenSize(bounded)+maxOutputTokens+4000);
    const result=await generate({projectId:task.project_id,operation:'research-chat',context:bounded,outputSchema:schema,maxOutputTokens,maxTotalTokens,reasoningEffort:'low',signal,onProviderWait:async()=>{b.stage='waiting-capacity';await save();},onProviderStart:async()=>{b.stage='scoring';await save();},metadata:{recommendationRunId:task.id,round:b.round,batch:offset}});
    const output={...result.output,assessments:(result.output?.assessments||[]).flatMap(a=>{const candidate=batch.find(c=>refs.get(c.id)===a.candidateId);return candidate?[{...a,candidateId:candidate.id,dimensions:(a.dimensions||[]).map(d=>({...d,sourceIds:(d.sourceIds||[]).filter(id=>b.visibleSources[b.round].includes(id))}))}]:[];})};
    b.outputs[b.round]=b.round>0?mergeFollowup(b.outputs[b.round-1],output,targets):output;
    if(b.round>0)b.visibleSources[b.round]=[...new Set([...b.visibleSources[b.round],...b.visibleSources[b.round-1]||[]])];
    b.modelCalls||=[];b.modelCalls.push({model:result.model||result.modelRef||null,usage:result.usage||null,round:b.round,time:new Date().toISOString(),contextTokens:tokenSize(bounded),contextSections:Object.fromEntries(Object.entries(bounded).filter(([,v])=>v!==undefined).map(([k,v])=>[k,tokenSize(v)]))});await save();
   }
   const raw=b.outputs[b.round],assessments=batch.map(c=>{const matching=(raw.assessments||[]).filter(a=>a.candidateId===c.id);return normalizeAssessment(c,matching.length===1?matching[0]:undefined,b.sources.filter(s=>b.visibleSources?.[b.round]?.includes(s.id)),{weights,attempts:b.attempts,safetyFallback:b.safetyAlerts[c.id],cost:costDimension(costs[candidates.findIndex(x=>x.id===c.id)],settings.budget,{peerCosts:peerCosts(c)})});});
   b.assessments=assessments;
   const missing=assessments.filter(a=>batch.find(c=>c.id===a.candidateId)?.scoringTarget?.status!=='unresolved').flatMap(a=>a.dimensions.filter(d=>d.key!=='cost'&&d.score===null));
   const safetyOnly=missing.every(d=>d.key==='safety');
   if((!missing.length&&!assessments.some(a=>a.dimensions.some(d=>d.key==='safety'&&d.basis==='rule')))||b.round>=1&&safetyOnly){b.completed=true;await save();break;}
  }
  b.completed=true;await save();
 };
 // Claim distinct leaves synchronously, allow a split to enqueue children, and
 // drain all started work before propagating an error. Successful siblings save.
 const started=new Set(),pending=new Set();let failure=null;
 do{
  while(!failure&&pending.size<concurrency){
   const next=checkpoint.batchPlan.find(p=>!started.has(p.key)&&!checkpoint.batches[p.key]?.completed);if(!next)break;
   started.add(next.key);runningKeys.add(next.key);
   const work=(async()=>{try{signal?.throwIfAborted();await processBatch(next);}catch(error){failure||=error;}finally{runningKeys.delete(next.key);}})();
   pending.add(work);void work.finally(()=>pending.delete(work));
  }
  if(pending.size)await Promise.race(pending);
 }while(pending.size||!failure&&checkpoint.batchPlan.some(p=>!started.has(p.key)&&!checkpoint.batches[p.key]?.completed));
 if(failure)throw failure;
 if(settings.onlineQuotes){
  checkpoint.stage='prices';
  checkpoint.online||=[];
  const targets=procurementTargets(requirements,candidates);
  // A prior name-only lookup gains a CAS/structure after resolution. Rebind its
  // checkpoint key so a refresh does not count the same solvent twice.
  const retained=new Map();
  for(const entry of checkpoint.online){
   const target=targets.find(c=>c.lookupKey===entry.lookupKey||c.lookupKeys?.includes(entry.lookupKey)||entry.identity?.smiles&&(c.canonicalSmiles||c.smiles)===entry.identity.smiles);
   if(target&&!retained.has(target.lookupKey))retained.set(target.lookupKey,{...entry,lookupKey:target.lookupKey,lookupKeys:target.lookupKeys});
  }
  checkpoint.online=[...retained.values()];
  checkpoint.priceTotal=targets.length;await save();
  const extract=createQuoteModelExtractor(task.project_id,{generate,beforeCall:()=>save({reserve:true})});
  const pendingPrices=targets.filter(c=>!checkpoint.online.some(o=>o.lookupKey===c.lookupKey));
  let priceFailure=null;
  const workers=Array.from({length:Math.min(concurrency,pendingPrices.length)},async()=>{
   while(pendingPrices.length&&!priceFailure){
    const c=pendingPrices.shift();
    try{signal?.throwIfAborted();const lookup=await(deps.discover||discoverSupplierOffers)(c,settings,{signal,extract});
     signal?.throwIfAborted();checkpoint.online.push({candidateId:c.id,name:c.name,lookupKey:c.lookupKey,lookupKeys:c.lookupKeys,...lookup});await save();
    }catch(e){priceFailure=e;}
   }
  });
  await Promise.all(workers);if(priceFailure)throw priceFailure;
  // Attach only verified identities to the name-only condition requirements.
  // This lets exporters reuse solvent/additive prices without changing the original experiment.
  for(const r of requirements){
   const identity=checkpoint.online.find(o=>o.lookupKey===procurementLookupKey(r)||o.lookupKeys?.includes(procurementLookupKey(r)))?.identity;
   if(identity&&!r.cas&&!r.smiles){r.cas=identity.cas;r.smiles=identity.smiles;r.source={...r.source,identity};}
  }
 }
 const fx=[...(settings.fx||[])];for(const entry of checkpoint.online||[])for(const rate of entry.fx||[])if(!fx.some(f=>f.from===rate.from&&f.to===rate.to))fx.push(rate);
 const costEstimates=await estimateReactionCosts(candidates,requirements,quotes,checkpoint.online||[],{...settings,fx});
 const molarPrices=await molarPriceSummaries(candidates,quotes,checkpoint.online||[],{...settings,fx});
 // Public quotes can inform a labelled consumption estimate, never the confirmed budget gate.
 const assessments=checkpoint.batchPlan.flatMap(({key})=>{const b=checkpoint.batches[key];return (b.assessments||[]).map(previous=>{
  const candidate=candidates.find(c=>c.id===previous.candidateId),round=b.outputs.length-1;
  const confirmed=costDimension(costs[candidates.indexOf(candidate)],settings.budget,{peerCosts:peerCosts(candidate)});
  const peers=costEstimates.filter(e=>sameGroup(candidate,candidates.find(c=>c.id===e.candidateId)));
  const cost=continuous?molarCostDimension(molarPrices.find(p=>p.candidateId===candidate.id),molarPrices):confirmed.score!==null?confirmed:estimatedCostDimension(costEstimates.find(c=>c.candidateId===candidate.id),peers)||confirmed;
  const raw=b.outputs[round]?.assessments?.filter(a=>a.candidateId===candidate.id)||[];
  const assessment=normalizeAssessment(candidate,raw.length===1?raw[0]:undefined,b.sources.filter(s=>b.visibleSources?.[round]?.includes(s.id)),{weights,attempts:b.attempts,safetyFallback:b.safetyAlerts[candidate.id],cost,now:previous.assessedAt});
  return {...assessment,categoryLabel:candidate.categoryLabel||contract.categories?.find(c=>c.id===assessment.categoryId)?.name||assessment.categoryId};
 });}).sort((a,b)=>candidates.findIndex(c=>c.id===a.candidateId)-candidates.findIndex(c=>c.id===b.candidateId)),portfolio=selectPriorityPortfolio(assessments,{count:settings.selectionCount,budget:settings.budget,costForSelection:selected=>pricePortfolio(selected.map(c=>c.candidateId),requirements,quotes,settings)});
 await (deps.verifySources||((sources)=>validateSubstrateSources(task.project_id,sources)))(Object.values(checkpoint.batches).flatMap(b=>b.sources).filter(s=>s.documentId));
 const result={version:PRIORITY_VERSION,scale:continuous?100:4,aggregation:continuous?'equal-mean-of-six':'legacy-weighted',meaning:'priority-to-investigate; not success probability or predicted yield',assessments,portfolio,requirements,costs,costEstimates,molarPrices,procurementNextSteps:procurementNextSteps(settings,portfolio.cost),safetySearches:Object.values(checkpoint.batches).map(b=>b.safetyLookup).filter(Boolean),online:checkpoint.online||[],modelCalls:Object.values(checkpoint.batches).flatMap(b=>b.modelCalls||[]),rubric:PRIORITY_DIMENSIONS,completedAt:new Date().toISOString(),candidateSetHash:priorityHash(candidates),inputHash:priorityHash(input)};
 if(repository.assertRecommendationCurrent)await repository.assertRecommendationCurrent(task.project_id,{input,result});
 checkpoint.activeBatch=null;checkpoint.stage='completed';await save({result});return result;
}
export function startRecommendationLoop(){
 let stopped=false,active=null,claiming=false,work=Promise.resolve(),pending=Promise.resolve();const tick=async()=>{
  if(stopped||active||claiming)return;claiming=true;
  try{const task=await store.claimRecommendation();if(!task)return;if(stopped){await store.failRecommendation(task,new Error('shutdown'),{release:true});return;}const controller=new AbortController();active=controller;const heartbeat=setInterval(()=>{void store.heartbeatRecommendation(task).then(ok=>{if(!ok)controller.abort();}).catch(()=>controller.abort());},15000);
   work=executeRecommendation(task,{},controller.signal).catch(e=>store.failRecommendation(task,e,{release:stopped}).catch(()=>{})).finally(()=>{clearInterval(heartbeat);active=null;});
  }catch(e){console.error('Recommendation queue:',e.code||'unavailable');}finally{claiming=false;}
 };const launch=()=>{if(!claiming&&!active&&!stopped)pending=tick();};const timer=setInterval(launch,2000);timer.unref();launch();return async()=>{stopped=true;clearInterval(timer);active?.abort();await pending;active?.abort();await work;};
}

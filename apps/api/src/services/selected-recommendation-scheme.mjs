import {schemePresentation} from './scheme-generation-context.mjs';
import {validateSubstrateSources,markSubstrateEvidenceAvailability} from './substrate-evidence-service.mjs';
import {resolveSchemeReactants} from './scheme-structure-resolution.mjs';
import {selectedSchemeRetrieval} from './selected-scheme-retrieval.mjs';
import {assertSelectionLock,assertLockedScreenings} from './recommendation-selection-lock.mjs';
import {recommendationRecordKind,isResearchBranch,branchContext,annotateReactionContexts} from './recommendation-record-context.mjs';

const unique=values=>[...new Set(values.filter(Boolean))];
const fields=['hypotheses','lessons','products','controls','screenings','modelReactions','conditionMatrices','gaps'];

// Each selected reaction uses the normal scientific pipeline with its own short
// labels and checkpoint. No global model selection or representative truncation.
export async function executeSelectedRecommendationScheme(task,input,deps,signal,executeOne){
 const repository=deps.repository,checkpoint=structuredClone(task.checkpoint||{});
 const stop=new AbortController();signal=signal?AbortSignal.any([signal,stop.signal]):stop.signal;
 const requested=Number(deps.selectedConcurrency??process.env.AUTO_R_SELECTED_SCHEME_CONCURRENCY??2);
 const concurrency=Number.isInteger(requested)?Math.max(1,Math.min(4,requested)):2;
 // Serialize *both* mutations and database writes. Otherwise a slower write
 // from one child can erase another child's completed checkpoint or budget.
 let writes=Promise.resolve();
 const serialize=operation=>{const next=writes.then(operation);writes=next.catch(()=>{});return next;};
 checkpoint.selected??={};
 const selectionLock=input.selectionSeed?.selectionLock;
 assertSelectionLock(selectionLock,input.candidates,task.request.selectedIds);
 const classified=input.candidates.map(c=>({...c,title:c.title||c.name,product:c.products?.[0],recordKind:recommendationRecordKind({...c,title:c.title||c.name,product:c.products?.[0]},(c.origins||[]).map(o=>o.message).join(' '))}));
 await annotateReactionContexts({records:classified});
 const retainedBranches=classified.filter(isResearchBranch).map(c=>branchContext({...c,title:c.title||c.name,product:c.products?.[0]}));
 input={...input,candidates:selectionLock?input.candidates:await resolveSchemeReactants(classified.filter(c=>!isResearchBranch(c)),deps.structureResolver)};
 for(const candidate of input.candidates)candidate.relatedBranches=[...new Map([...(candidate.relatedBranches||[]),...retainedBranches.filter(b=>b.contextLink?.status==='linked'&&b.contextLink.targetRecordIds.includes(candidate.id))].map(b=>[b.recordId,b])).values()];
 signal.throwIfAborted();
 const seed=structuredClone(input.selectionSeed);
 if(!seed)throw new Error('所选推荐的原始快照缺失，请重新选择。');
 seed.researchBranches=[...new Map([...(seed.researchBranches||[]),...retainedBranches].map(b=>[b.recordId,b])).values()];
 const verify=deps.verifySources||((sources)=>validateSubstrateSources(task.projectId,sources));
 const availability=deps.markEvidence||markSubstrateEvidenceAvailability;
 const aggregate=()=>{
  const result={...seed,candidates:input.candidates,allCandidates:input.candidates,contract:input.contract,feedback:[],sharedLessons:[],modelCalls:[]};
  for(const field of fields)result[field]=[];
  const items=[];
  for(const candidate of input.candidates){
   const entry=checkpoint.selected[candidate.id],part=entry?.result;
   if(part)for(const field of fields)result[field].push(...(part[field]||[]).map(x=>field==='conditionMatrices'?{...x,id:`${candidate.id}:${x.id}`}:field==='screenings'&&x.matrix?{...x,matrix:{...x.matrix,id:`${candidate.id}:${x.matrix.id}`}}:x));
   result.modelCalls.push(...(entry?.checkpoint?.modelCalls||[]).map(call=>({...call,candidateId:candidate.id})));
   const rows=part?.screenings||[],generated=rows.some(r=>!r.selectionPlaceholder&&Object.values(r.parameters||{}).some(p=>p.value!=null&&p.value!==''&&p.basis!=='unknown'&&p.evidence?.source?.available!==false));
   items.push({candidateId:candidate.id,name:candidate.name,status:entry?.done?(generated?'generated':'needs-review'):entry?.active?'running':entry?.error?'failed':'pending',stage:entry?.stage,stageStartedAt:entry?.stageStartedAt,updatedAt:entry?.updatedAt,rowCount:rows.length,structureRepairs:candidate.structureRepairs||[]});
  }
  result.screenings=result.screenings.map((row,i)=>({...row,label:`R${i+1}`}));
  result.gaps=unique(result.gaps);
  result.selectionProgress={total:items.length,processed:items.filter(i=>['generated','needs-review'].includes(i.status)).length,generated:items.filter(i=>i.status==='generated').length,retainedBranches:seed.researchBranches.length,concurrency,items};
  result.assembly={...seed.assembly,originalSelectedIds:seed.assembly.originalSelectedIds||seed.assembly.selectedIds,selectedIds:input.candidates.map(c=>c.id),selectedCount:input.candidates.length,coveredCount:result.selectionProgress.processed,items:seed.assembly.items.filter(item=>input.candidates.some(c=>c.id===item.candidateId)).map(item=>({...item,rowCount:result.screenings.filter(r=>r.candidateId===item.candidateId).length,missing:result.screenings.filter(r=>r.candidateId===item.candidateId).flatMap(r=>r.prerequisites||[])}))};
  return schemePresentation(result,task.request);
 };
 const save=async(stage)=>repository.saveSchemeProgress(task,{checkpoint:structuredClone(checkpoint),stage,result:aggregate(),input});
 for(const candidate of input.candidates){
  const entry=checkpoint.selected[candidate.id];if(!entry)continue;
  entry.active=false;
  // Refresh retrieval-only checkpoints from before the source quality filter.
  // Completed model chemistry is never silently replaced on a resume.
  if(task.request.conditionDesign==='matrix-v1'&&entry.checkpoint?.retrieval&&entry.checkpoint.retrieval.execution?.qualityPolicy!=='condition-evidence-v2'&&!entry.checkpoint.hypotheses&&!entry.checkpoint.reasoning){
   entry.checkpoint.retrievalBeforeQualityFilter=entry.checkpoint.retrieval;
   delete entry.checkpoint.retrieval;delete entry.checkpoint.sourceBinding;
  }
  // Upgrade old structure-only placeholders without discarding real work.
  if(entry.done&&candidate.structureRepairs?.length&&candidate.reactants.every(m=>m.canonicalSmiles)&&!Object.keys(entry.checkpoint||{}).length&&entry.result?.screenings?.every(r=>r.selectionPlaceholder)){
   entry.done=false;delete entry.result;entry.stage='structures';
  }
 }
 const prepareRetrieval=selectedSchemeRetrieval({task,input,checkpoint,serialize,save,deps,signal});
 // Revalidate completed batches before retaining them during a resumed run.
 for(const [id,entry] of Object.entries(checkpoint.selected))if(entry.done&&input.candidates.some(c=>c.id===id)){
  await verify(entry.checkpoint?.retrieval?.sources||[]);
  const evidence=[...(entry.result.products||[]),...(entry.result.hypotheses||[]),{evidence:entry.result.screenings.flatMap(s=>Object.values(s.parameters).flatMap(p=>p.evidence?[p.evidence]:[]))}];
  await availability(task.projectId,evidence);
 }
 const processCandidate=async(index,candidate)=>{
  signal?.throwIfAborted();
  if(checkpoint.selected[candidate.id]?.done)return;
  const entry=checkpoint.selected[candidate.id]??={checkpoint:{}};
  const stage=value=>{if(entry.stage!==value){entry.stage=value;entry.stageStartedAt=new Date().toISOString();}entry.updatedAt=new Date().toISOString();};
  await serialize(async()=>{entry.active=true;delete entry.error;stage('structures');await save(`selected-${index+1}:structures`);});
  const historicalProducts=seed.products.filter(p=>p.candidateId===candidate.id);
  const mergePart=(part,done=false)=>{
   const products=[...part.products||[]];
   for(const product of historicalProducts)if(!products.some(p=>p.product.canonicalSmiles&&p.product.canonicalSmiles===product.product.canonicalSmiles||p.recordId===product.recordId&&p.recordId))products.push(product);
   const rows=(part.screenings||[]).map(row=>({...row,reactants:candidate.reactants}));
   if(done&&!rows.length){
    const fallback=structuredClone(seed.screenings.find(r=>r.candidateId===candidate.id));
    rows.push({...fallback,id:`SELECTED-MISSING-${candidate.id}`,selectionPlaceholder:true,prerequisites:unique([...(fallback?.prerequisites||[]),...(part.gaps||[]),'本项未形成可用的新实验条件，需核对结构、假设或补充依据。'])});
   }
   assertLockedScreenings(selectionLock,rows);
   const repairs=(candidate.structureRepairs||[]).map(m=>`${m.name}：结构已通过${m.method==='same-project-exact-name'?'本次所选推荐中的同名有效记录补全':'原始 SMILES 重新校验'}；保留原始记录，仍为待验证的研究方案。`);
   if(candidate.backgroundResolution)repairs.push(`${candidate.name}：沿用同一对话此前唯一的固定模型组分（${candidate.scoringTarget.fixedReactants.map(m=>m.name).join(' + ')}），来源 ${candidate.backgroundResolution.donorIds.join('、')}；属于历史模型假设，需科研人员核对。`);
   return {...part,products,screenings:rows,gaps:unique([...(part.gaps||[]),...repairs])};
  };
  if(candidate.backgroundMissing||!candidate.reactants?.length||candidate.reactants.some(m=>!m.canonicalSmiles)){
   const missing=candidate.backgroundMissing?'固定反应组分（没有唯一的先前同会话背景）':candidate.reactants?.filter(m=>!m.canonicalSmiles).map(m=>m.name||'未命名组分').join('、')||'反应物';
   await serialize(async()=>{entry.result=mergePart({gaps:[`${candidate.name}：${missing} 的结构尚未明确，保留所选项目但不猜测条件。`]},true);entry.done=true;entry.active=false;stage('needs-review');await save(`selected-${index+1}`);});return;
  }
  const fixed=candidate.scoringTarget?.fixedReactants||candidate.reactants;
  const previous=input.previous.filter(h=>h.candidateIds?.includes(candidate.id));
  const oneInput={...input,candidates:[candidate],allCandidates:[candidate],selectionSeed:undefined,previous,lessons:input.lessons.filter(l=>l.candidateIds?.includes(candidate.id)),feedback:input.feedback?.filter(f=>f.binding?.candidateId===candidate.id)||[],sharedLessons:[],
   contract:{...input.contract,fixedComponents:fixed.map(m=>m.name),componentCount:candidate.reactants.length,components:candidate.reactants.map(m=>m.name),variableComponent:candidate.name},
   conversationReactions:input.conversationReactions.filter(r=>r.candidateId===candidate.id).map(r=>({...r,reactants:candidate.reactants})),
   previousDesign:{modelReactions:[],products:historicalProducts,controls:[],screenings:(input.previousDesign?.screenings||seed.screenings.filter(r=>r.assemblySource)).filter(r=>r.candidateId===candidate.id)}};
  const selectedHypothesis=input.previous[Number(task.request.hypothesisRef?.slice(1))-1],localHypothesis=previous.findIndex(h=>h.id===selectedHypothesis?.id);
  const childTask={...task,checkpoint:entry.checkpoint,request:{...task.request,userContext:unique([...(task.request.userContext||[]),...(candidate.origins||[]).map(o=>o.message)]),hypothesisRef:localHypothesis>=0?`H${localHypothesis+1}`:'',selectionMode:undefined,selectedIds:[candidate.id],screeningCount:task.request.conditionDesign==='matrix-v1'?Math.max(1,Math.min(24,task.request.conditionsPerSubstrate||6)):1}};
  const childRepository={...repository,
   loadSchemeInput:async()=>oneInput,
   saveSchemeProgress:async(_task,payload)=>{const snapshot=structuredClone(payload);return serialize(async()=>{entry.checkpoint=snapshot.checkpoint;if(snapshot.result)entry.result=mergePart(snapshot.result);stage(snapshot.stage);await save(`selected-${index+1}:${snapshot.stage}`);});},
   reserveSchemeCall:async(_task,cp,key)=>{const snapshot=structuredClone(cp);return serialize(async()=>{signal.throwIfAborted();entry.checkpoint=snapshot;stage(key.startsWith('shared-queries-')?'queries':key);const reserved=await repository.reserveSchemeCall(task,structuredClone(checkpoint),`selected-${index+1}:${entry.stage}`);if(reserved)await save(`selected-${index+1}:${entry.stage}`);return reserved;});},
   finishSchemeCall:async(_task,cp,tokens)=>{const snapshot=structuredClone(cp);return serialize(async()=>{entry.checkpoint=snapshot;entry.updatedAt=new Date().toISOString();return repository.finishSchemeCall(task,structuredClone(checkpoint),tokens);});},
   completeResearchScheme:async(_task,part,cp)=>{const snapshot=structuredClone(cp);return serialize(async()=>{entry.checkpoint=snapshot;entry.result=mergePart(part,true);entry.done=true;entry.active=false;stage('complete');await save(`selected-${index+1}`);});},
  };
  await executeOne(childTask,{...deps,repository:childRepository,prepareSchemeRetrieval:prepareRetrieval(candidate)},signal);
 };
 let cursor=0,firstError;
 const worker=async()=>{
  while(!stop.signal.aborted&&cursor<input.candidates.length){
   const index=cursor++;
   try{await processCandidate(index,input.candidates[index]);}
   catch(error){
    if(!firstError)firstError=error;
    if(signal.aborted||['SCHEME_BUDGET','SCHEME_LEASE_LOST','PAPER_SOURCE_CHANGED'].includes(error.code)){firstError=error;stop.abort(error);continue;}
    // A single provider failure must not discard other in-flight model calls.
    // Save this child's checkpoint, finish other children, then surface failure;
    // resume retries only unfinished children and never claims them complete.
    try{await serialize(async()=>{
     const entry=checkpoint.selected[input.candidates[index].id];
     entry.active=false;entry.error=String(error.message||'Generation failed').slice(0,300);entry.stage='failed';entry.updatedAt=new Date().toISOString();
     await save(`selected-${index+1}:failed`);
    });}catch(fatal){firstError=fatal;stop.abort(fatal);}
   }
  }
 };
 await Promise.all(Array.from({length:Math.min(concurrency,input.candidates.length)},worker));
 await writes;
 if(firstError)throw firstError;
 signal.throwIfAborted();
 const result=aggregate();
 assertSelectionLock(selectionLock,result.candidates,task.request.selectedIds);
 assertLockedScreenings(selectionLock,result.screenings,{complete:true});
 await repository.completeResearchScheme(task,result,checkpoint);
 return result;
}

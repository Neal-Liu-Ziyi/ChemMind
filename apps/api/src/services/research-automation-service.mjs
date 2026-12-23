import {reviewReferenceCandidates} from './research-automation-references.mjs';
import * as store from '../repositories/research-automation-repository.mjs';
import {query} from '../repositories/database.mjs';
import {getProjectIntake} from '../repositories/project-intake-repository.mjs';
import {getProjectMemory} from '../repositories/research-project-memory-repository.mjs';
import {generateWithConversationSupervisorModel} from './model-adapter-service.mjs';
import {retrieveSubstrateSources} from './substrate-exploration-service.mjs';
import {validateSubstrateSources} from './substrate-evidence-service.mjs';
import {categoryAnswerSchema,prepareSubstrateCandidates} from './substrate-exploration-policy.mjs';
import {encodeMolecule} from '@auto-r/chemistry';
import {optimizationCatalogue,prepareOptimization,runPlatformOptimization} from './bayesian-optimization.mjs';
import {automationHash,briefValues,automationOutcome,automationInstructions,automationPlanSchema,automationStageSchema,bindAutomationEvidence,countAutomationCandidates} from './research-automation-policy.mjs';

const substrateSchema=structuredClone(categoryAnswerSchema);
substrateSchema.name='automation_substrates_v1';
const candidateProperties=substrateSchema.schema.properties.candidates.items;
candidateProperties.properties.transfer={type:'array',maxItems:4,items:{type:'object',additionalProperties:false,required:['experienceId','applicability','differences'],properties:{experienceId:{type:'string'},applicability:{type:'string'},differences:{type:'string'}}}};
candidateProperties.required.push('transfer');
const fault=(code,message)=>Object.assign(new Error(message),{code});
async function canonicalSet(smiles,encode=encodeMolecule){
  const structures=[];
  for(const s of smiles){const m=await encode(s);if(m.status!=='validated'||/[*>|]/.test(s))return null;structures.push(m.canonicalSmiles);}
  return structures.sort();
}
export async function loadAutomationContext(run){
  const [brief,memory,datasets,materials,project,origin]=await Promise.all([
    getProjectIntake(run.project_id),getProjectMemory(run.project_id),
    query('SELECT id,name,data,sha256,provenance FROM mcp_datasets WHERE project_id=$1 ORDER BY created_at DESC',[run.project_id]),
    store.automationMaterialVersion(run.project_id),
    query('SELECT constraints,safety_constraints,stop_conditions FROM projects WHERE id=$1',[run.project_id]),
    query('SELECT o.parent_project_id,o.run_id,o.branch_id,o.proposal FROM research_direction_origins o WHERE o.project_id=$1',[run.project_id])
  ]);
  const branch=origin.rows[0];
  const transferred=branch?[{id:`branch:${branch.run_id}:${branch.branch_id}`,originProjectId:branch.parent_project_id,version:1,summary:branch.proposal.hypothesis,applicability:[branch.proposal.constraintReason],nonApplicability:branch.proposal.assumptions,counterexamples:branch.proposal.risks,evidenceType:'research-hypothesis',sourceFingerprint:automationHash(branch.proposal),available:true,sourceRefs:branch.proposal.evidence}]:[];
  return {brief,materials,projectConstraints:project.rows[0],datasets:datasets.rows,memory:memory.items.filter(m=>m.status==='active'),
    experiences:[...transferred,...memory.experiences.filter(e=>e.available&&e.originProjectId!==run.project_id)].slice(0,12),
    previousCandidates:[]};
}

// Dependency injection keeps integration tests independent of external model/search providers.
export async function executeAutomationStage(run,deps={},signal){
  const repository=deps.repository||store,load=deps.loadContext||loadAutomationContext;
  const state=await load(run),checkpoint=structuredClone(run.checkpoint||{}),en=run.settings.language==='en';
  const structureCache=new Map();
  const encode=async smiles=>{if(!structureCache.has(smiles))structureCache.set(smiles,Promise.resolve((deps.encode||encodeMolecule)(smiles)));return structureCache.get(smiles);};
  const t=(a,b)=>en?a:b;
  const contextBinding=s=>automationHash({brief:briefValues(s.brief),materials:s.materials,projectConstraints:s.projectConstraints,memory:s.memory,experiences:s.experiences});
  const binding=contextBinding(state);
  const verify=async()=>{
    signal?.throwIfAborted();
    if(automationHash(briefValues(state.brief))!==automationHash(briefValues(run.brief)))throw fault('BRIEF_CHANGED',t('The brief changed. Restart to use the new scope.','研究简报已变更，请按新范围重新开始。'));
    if(contextBinding(await load(run))!==binding)throw fault('INPUT_CHANGED',t('Research inputs changed. Review and retry this stage.','研究依据已变更，请核对并重新运行本阶段。'));
    if(checkpoint.retrieval)await(deps.verifySources||validateSubstrateSources)(run.project_id,checkpoint.retrieval.sources);
  };
  await verify();
  if(run.stage==='conditions'&&checkpoint.feedbackBase){
    const feedback=[...run.feedback].reverse().find(f=>f.stage==='conditions'&&(f.adoptCondition||f.provisional));
    if(feedback){
      const result={...checkpoint.feedbackBase,materials:state.materials,questions:[],needsFullText:false,waitForResults:false,adoptedCondition:{basis:feedback.adoptCondition?'researcher-confirmed':'provisional-not-optimized',description:feedback.adoptCondition||feedback.text||checkpoint.feedbackBase.conditions?.[0]?.description||t('Conditions remain unspecified.','条件仍未指定。'),feedbackId:feedback.id}};
      await(deps.verifySources||validateSubstrateSources)(run.project_id,result.sources||[]);
      await verify();await repository.finishAutomationStage(run,result,automationOutcome(run.stage,result,run.settings));return result;
    }
  }
  if(checkpoint.binding&&checkpoint.binding!==binding)throw fault('INPUT_CHANGED',t('Saved inputs changed. Submit feedback to refresh this stage.','保存的依据已变更，请提交反馈以刷新本阶段。'));
  checkpoint.binding=binding;
  const catalogues=state.datasets.flatMap(dataset=>{try{return [{dataset,catalogue:optimizationCatalogue(dataset)}];}catch{return [];}});
  const context={referencePanel:run.stage==='substrates'?undefined:(run.settings.requiredCandidates||[]).map(({id,name,smiles,coReactants,role})=>({id,name,smiles,coReactants,role})),instructions:automationInstructions,responseLanguage:run.settings.language,currentStage:run.stage,
    brief:briefValues(run.brief),projectConstraints:state.projectConstraints,feedback:run.feedback,previousStages:run.steps,
    protectedMemory:state.memory.map(({content,category,evidenceType})=>({content,category,evidenceType})),
    sharedExperiences:state.experiences.map(({id,version,summary,applicability,nonApplicability,counterexamples,evidenceType})=>({id,version,summary,applicability,nonApplicability,counterexamples,evidenceType})),
    experimentalCohorts:catalogues.map(({catalogue})=>({dataset:catalogue.dataset,groups:catalogue.groups.map(g=>({...g,rows:g.rows.slice(0,80)}))}))};
  // Carry decisions and identities forward; long prior drafting is not source evidence.
  context.previousStages=Object.fromEntries(Object.entries(run.steps).map(([key,value])=>[key,{
    summary:value.summary?.slice(0,1800),selectedDirection:value.selectedDirection,
    fixedComponents:value.fixedComponents,variableComponent:value.variableComponent,
    excludedElements:value.excludedElements,scopeExclusions:value.scopeExclusions,
    adoptedCondition:value.adoptedCondition,
    directions:value.directions?.map(d=>({id:d.id,name:d.name})),
    optimization:value.optimization?.recommendations?{recommendations:value.optimization.recommendations}:null
  }]));
  const model=async(key,schema,extra,maxOutputTokens=5000)=>{
    await verify();
    if(checkpoint[key])return checkpoint[key];
    checkpoint.inflight=key;
    await repository.reserveAutomationCall(run,checkpoint);
    let answer;
    try{answer=await(deps.generate||generateWithConversationSupervisorModel)({projectId:run.project_id,operation:'research-chat',context:{...context,...extra},outputSchema:schema,maxOutputTokens,maxTotalTokens:24000,reasoningEffort:'low',signal,metadata:{automationRunId:run.id,stage:run.stage,phase:key},retainOverBudgetResult:true});}
    catch(error){if(error.completedResult)answer=error.completedResult;else throw error;}
    checkpoint[key]=answer.output;
    checkpoint.modelCalls=[...(checkpoint.modelCalls||[]),{phase:key,model:answer.modelRef||answer.model,usage:answer.usage,createdAt:new Date().toISOString()}];
    delete checkpoint.inflight;
    await repository.saveAutomationCheckpoint(run,checkpoint);
    return answer.output;
  };
  const plan=checkpoint.referenceReviewBase?{queries:checkpoint.referenceReviewBase.queries}:await model('plan',automationPlanSchema,{task:'Plan up to three English literature queries for the current stage. fixedComponents must be exact SMILES for the complete benchmark reactant set; variableComponent describes the slot to expand. Ask for clarification when identities cannot be resolved.'},600);
  const queries=[...new Set(plan.queries.map(s=>s.trim().slice(0,350)).filter(s=>s&&!/\p{Script=Han}/u.test(s)))].slice(0,3);
  if(!queries.length)throw fault('INVALID_QUERIES',t('No valid literature query was generated. Retry this stage.','未生成有效检索词，请重试本阶段。'));
  const contract={documentIds:state.materials.documents===automationHash([])?[]:null,language:run.settings.language,sourceScope:run.settings.onlineAllowed?'online':'project',acquisitionMode:'links-only'};
  if(checkpoint.referenceReviewBase&&!checkpoint.retrieval)checkpoint.retrieval={sources:checkpoint.referenceReviewBase.sources,errors:[],execution:{...checkpoint.referenceReviewBase.execution,reusedForReferenceReview:true}};
  if(!checkpoint.retrieval){checkpoint.retrieval=await(deps.retrieveSources||retrieveSubstrateSources)({run:{projectId:run.project_id,contract},purpose:run.stage==='conditions'?'experimental-conditions':undefined},queries,signal);await repository.saveAutomationCheckpoint(run,checkpoint);}
  const {sources,errors=[],execution}=checkpoint.retrieval;
  const result={materials:state.materials,sources,queries,execution,limitations:[...errors],questions:[],experienceSources:state.experiences,candidates:[],modelCalls:[]};
  const retrievalFailed=execution.local==='failed'&&(!run.settings.onlineAllowed||execution.online==='failed');
  if(retrievalFailed){result.questions=[t('Evidence retrieval failed. Check the source services, then retry.','依据检索失败，请检查来源服务后重试。')];}
  else if(run.stage!=='substrates'){
    const output=await model('stage',automationStageSchema,{sources,task:'Complete only the current stage. fixedComponents must contain exact SMILES for the complete benchmark reactant set. Copy prior fixedComponents and exclusions unless explicit researcher feedback changes them. Metadata and abstracts are not experimental recipes.'});
    Object.assign(result,output,{limitations:[...result.limitations,...output.limitations],conditions:bindAutomationEvidence(output.conditions,sources).map(c=>({...c,basis:c.basis==='researcher'?'proposal':c.basis})),directions:bindAutomationEvidence(output.directions,sources)});
    if(run.stage==='reaction-types'){
      result.optimization=null;
      result.scopeExclusions=result.excludedElements.filter(v=>!/^([A-Z][a-z]?)$/.test(v));
      result.excludedElements=result.excludedElements.filter(v=>/^([A-Z][a-z]?)$/.test(v));
      result.selectedDirection=result.directions.find(d=>d.id===output.selectedDirection)?.id||'';
      if(!result.variableComponent||!result.fixedComponents.length)result.questions.push(t('Specify the fixed reactants and the component to expand.','请明确固定反应物以及拟扩展的底物位置。'));
    }else{
      const direction=run.steps['reaction-types'];
      result.fixedComponents=direction.fixedComponents;result.variableComponent=direction.variableComponent;result.excludedElements=direction.excludedElements;
      // Only an explicit control action or an exact measured-cohort target can adopt a condition.
      const feedback=[...run.feedback].reverse().find(f=>f.stage==='conditions'&&(f.adoptCondition||f.provisional));
      if(feedback?.adoptCondition){result.adoptedCondition={basis:'researcher-confirmed',description:feedback.adoptCondition,feedbackId:feedback.id};result.questions=[];}
      if(feedback?.provisional){result.adoptedCondition={basis:'provisional-not-optimized',description:feedback.text||result.conditions[0]?.description||t('Conditions remain unspecified.','条件仍未指定。'),feedbackId:feedback.id};result.questions=[];}
      const chosen=[...run.feedback].reverse().find(f=>f.stage==='conditions'&&f.cohortChoice)?.cohortChoice;
      let request={...output.optimization,...chosen};
      const expectedStructures=await canonicalSet(direction.fixedComponents,encode),compatible=[];
      if(expectedStructures)for(const entry of catalogues)for(const g of entry.catalogue.groups){
        const actualStructures=await canonicalSet(g.substrates,encode);
        if(actualStructures&&automationHash(expectedStructures)===automationHash(actualStructures))compatible.push({datasetId:entry.dataset.id,groupId:g.id,label:`${entry.dataset.name} · ${g.label}`,yieldMethod:g.yieldMethod});
      }
      result.cohortOptions=compatible;
      const choiceValid=chosen&&compatible.some(c=>c.datasetId===chosen.datasetId&&c.groupId===chosen.groupId);
      const ambiguous=compatible.length>1&&!choiceValid;
      if(ambiguous&&!result.adoptedCondition)result.questions=[t('Several experimental cohorts match these reactants. Select the batch and measurement method to use.','这些反应物对应多组实验，请选择本轮使用的实验批次和测量方法。')];
      if(!request.datasetId&&compatible.length===1)request={...request,...compatible[0]};
      const selection=catalogues.find(c=>c.dataset.id===request.datasetId),group=selection?.catalogue.groups.find(g=>g.id===request.groupId);
      if(group&&!ambiguous&&!result.adoptedCondition){
        const expected=await canonicalSet(direction.fixedComponents,encode),actual=await canonicalSet(group.substrates,encode);
        if(!expected||!actual||automationHash(expected)!==automationHash(actual))result.limitations.push(t('The selected experimental cohort does not match the complete fixed reactant set; it was not optimized.','选定实验组与完整固定反应物不匹配，未执行优化。'));
        else {
          result.measuredCohort={datasetId:selection.dataset.id,datasetHash:selection.dataset.sha256,...group};
          if(!group.blockers.length&&request.candidates.length){
            try{
              const parameters={groupId:group.id,mode:'recommend',batchSize:3,candidates:request.candidates.map(c=>{
                if(new Set(c.values.map(v=>v.factor)).size!==c.values.length)throw new Error(t('Duplicate condition factor names.','条件变量名称重复。'));
                return {id:c.id,values:Object.fromEntries(c.values.map(v=>{
                  if(!v.value.trim())throw new Error(t('An unspecified condition cannot be encoded as zero or absence.','未指定的条件不能编码为零或不存在。'));
                  return [v.factor,group.factors.find(f=>f.name===v.factor)?.type==='numeric'?Number(v.value):v.value];
                }))};
              })};
              if(!checkpoint.optimization){const prepared=prepareOptimization(selection.dataset,parameters);checkpoint.optimization=await(deps.optimize||runPlatformOptimization)(selection.dataset,parameters,prepared,{signal});await repository.saveAutomationCheckpoint(run,checkpoint);}
              result.optimization=checkpoint.optimization;
            }catch(error){if(signal?.aborted)throw error;result.optimization=null;result.limitations.push(t('Optimization could not run: ','优化未能运行：')+error.message);}
          }else result.optimization=null;
          const best=[...group.rows].sort((a,b)=>b.value-a.value)[0];
          if(!result.adoptedCondition&&run.settings.targetYield!==null&&group.yieldMethod!=='source-unspecified'&&best?.value>=run.settings.targetYield){result.adoptedCondition={basis:'measured-target-met',datasetId:selection.dataset.id,groupId:group.id,record:best,fixedConditions:group.fixedConditions,warnings:group.warnings};result.questions=[];}
        }
      }
      // Never expose a model's unexecuted optimization request as an algorithm result.
      if(result.optimization===output.optimization)result.optimization=null;
      if(!result.adoptedCondition&&!result.questions.length)result.waitForResults=true;
    }
  }else{
    const direction=run.steps['reaction-types'];
    Object.assign(contract,{fixedComponents:direction.fixedComponents,variableComponent:direction.variableComponent,excludedElements:(direction.excludedElements||[]).filter(v=>/^([A-Z][a-z]?)$/.test(v))});
    // Each revised scope is reevaluated; prior candidates remain in the exportable event archive.
    result.candidates=[];
    result.rawDrafts=[];
    if(run.settings.requiredCandidates?.length){
      const reviewed=await reviewReferenceCandidates({references:checkpoint.referenceReviewIds?run.settings.requiredCandidates.filter(r=>checkpoint.referenceReviewIds.includes(r.id)):run.settings.requiredCandidates,model,schema:substrateSchema,sources,contract,prepare:deps.prepareCandidates||prepareSubstrateCandidates,encode,run,save:async partial=>{checkpoint.partialResult={...result,...partial,conditionBasis:run.steps.conditions.adoptedCondition,modelCalls:checkpoint.modelCalls||[]};await repository.saveAutomationCheckpoint(run,checkpoint);}});
      if(checkpoint.referenceReviewBase){
        const retained=checkpoint.referenceReviewBase.candidates.filter(c=>!checkpoint.referenceReviewIds.includes(c.reference?.id));
        reviewed.candidates=[...retained,...reviewed.candidates].sort((a,b)=>run.settings.requiredCandidates.findIndex(r=>r.id===a.reference.id)-run.settings.requiredCandidates.findIndex(r=>r.id===b.reference.id));
        reviewed.referenceCoverage={required:run.settings.requiredCandidates.length,retained:reviewed.candidates.length,reviewed:reviewed.candidates.filter(c=>c.reference?.reviewed).length};
        reviewed.summary=checkpoint.referenceReviewBase.summary+'\n\nReference-specific reassessment: '+reviewed.summary;
      }
      Object.assign(result,reviewed,{limitations:[...result.limitations,...reviewed.limitations]});
      for(const c of result.candidates){c.matches=[];c.transfer=(c.transfer||[]).flatMap(ref=>{const experience=state.experiences.find(e=>e.id===ref.experienceId);return experience?[{...ref,version:experience.version,sourceFingerprint:experience.sourceFingerprint,originProjectId:experience.originProjectId,evidenceType:experience.evidenceType,authority:'proposed applicability; not experimentally validated'}]:[];});}
    }
    for(let batch=0;!run.settings.requiredCandidates?.length&&batch<3&&countAutomationCandidates(result.candidates)<10;batch++){
      const output=await model(`candidates${batch}`,substrateSchema,{sources,requestedSubstrateScope:run.brief.fields.objects?.value,scopePolicy:'The selected direction and benchmark prioritize condition screening; they must not silently replace a broader researcher-requested substrate scope. Cover the original requested partner classes across applicable proposed reaction directions; label evidence strength and alternative mechanisms. Do not include only analogues of the benchmark when the brief asks for diverse classes.',task:'Recommend up to 10 NEW concrete substrates. Preserve the full fixed-component scope. Supply SMILES, rationale, exact evidence or mark hypothesis, uncertainties, and shared-experience IDs with applicability and differences. No duplicates or quota padding. Without shared experience, transfer must be empty.',previousCandidates:result.candidates.map(c=>({name:c.name,smiles:c.canonicalSmiles,disposition:c.disposition})),contract},6500);
      result.summary=output.summary;result.limitations.push(...output.gaps);result.rawDrafts.push(...output.candidates);
      const prepared=await(deps.prepareCandidates||prepareSubstrateCandidates)(output.candidates.map((c,i)=>({...c,name:c.name?.trim()||t(`Unnamed candidate ${i+1}`,`未命名候选 ${i+1}`)})),sources,contract,{id:'automation',name:direction.variableComponent,smarts:''});
      for(const [candidateIndex,c] of prepared.entries()){
        const draft=output.candidates.find(d=>d.name===c.name&&d.smiles===c.rawSmiles);
        c.id=`C-${automationHash({run:run.id,revision:run.revision,batch,candidateIndex,identity:c.identityKey}).slice(0,20)}`;
        c.transfer=(draft?.transfer||[]).flatMap(ref=>{const experience=state.experiences.find(e=>e.id===ref.experienceId);return experience?[{...ref,version:experience.version,sourceFingerprint:experience.sourceFingerprint,originProjectId:experience.originProjectId,evidenceType:experience.evidenceType,authority:'proposed applicability; not experimentally validated'}]:[];});
        c.matches=[];
        for(const {dataset} of catalogues)for(const row of dataset.data){
          for(const slot of [1,2,3])if(row[`substrate${slot}Smiles`]&&c.canonicalSmiles){
            const encoded=await encode(row[`substrate${slot}Smiles`]);
            if(encoded.status==='validated'&&encoded.canonicalSmiles===c.canonicalSmiles)c.matches.push({datasetId:dataset.id,recordId:row.recordId,experimentId:row.experimentId,sourceFile:row.sourceFile,sourceSheet:row.sourceSheet,sourceRow:row.sourceRow,slot,meaning:'structure-overlap-only'});
          }
        }
        const previous=result.candidates.find(p=>p.canonicalSmiles&&p.canonicalSmiles===c.canonicalSmiles&&p.disposition==='candidate');
        if(previous&&c.disposition==='candidate'){c.disposition='duplicate';c.duplicateOf=previous.id;}
        result.candidates.push(c);
      }
      result.eligibleCount=countAutomationCandidates(result.candidates);
      checkpoint.partialResult={...result,conditionBasis:run.steps.conditions.adoptedCondition,modelCalls:checkpoint.modelCalls||[]};
      await repository.saveAutomationCheckpoint(run,checkpoint);
    }
    result.eligibleCount=countAutomationCandidates(result.candidates);
    result.conditionBasis=run.steps.conditions.adoptedCondition;
  }
  result.modelCalls=checkpoint.modelCalls||[];
  await verify();
  await repository.finishAutomationStage(run,result,automationOutcome(run.stage,result,run.settings));
  return result;
}

export function startResearchAutomationLoop(){
  let stopped=false,busy=false,controller=null,pending=Promise.resolve();
  const tick=async()=>{
    if(stopped||busy)return;busy=true;
    try{
      await store.wakeAutomationInputs();
      const run=await store.claimAutomation();if(!run)return;
      controller=new AbortController();
      const heartbeat=setInterval(()=>{store.heartbeatAutomation(run).then(ok=>{if(!ok)controller?.abort();}).catch(()=>controller?.abort());},15000);
      try{await executeAutomationStage(run,{},controller.signal);}
      catch(error){
        if(!controller.signal.aborted)await store.stopAutomation(run,{kind:error.code==='AUTOMATION_BUDGET'?'budget':error.code==='BRIEF_CHANGED'?'brief-changed':error.code==='INPUT_CHANGED'?'inputs-changed':'error',questions:[error.message]},error.code?'awaiting-input':'failed').catch(()=>{});
      }finally{clearInterval(heartbeat);controller=null;}
    }catch(error){console.error('Research automation:',error.code||error.name);}finally{busy=false;}
  };
  const timer=setInterval(()=>{if(!busy)pending=tick();},2500);timer.unref();
  return async()=>{stopped=true;clearInterval(timer);controller?.abort();await pending;};
}

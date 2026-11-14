import {digest} from './substrate-exploration-policy.mjs';
import {retrieveSubstrateSources} from './substrate-exploration-service.mjs';
import {schemeQuerySchema} from './research-scheme-policy.mjs';

const string={type:'string',maxLength:350};
export const selectedSchemeQuerySchema={name:'selected_scheme_queries_v1',schema:{type:'object',additionalProperties:false,required:['queries','targets'],properties:{
 queries:{type:'array',minItems:1,maxItems:2,items:string},
 targets:{type:'array',maxItems:12,items:{type:'object',additionalProperties:false,required:['ref','query'],properties:{ref:{type:'string'},query:string}}}
}}};
const queries=values=>(values||[]).filter(q=>typeof q==='string'&&q.trim()&&!/\p{Script=Han}/u.test(q)).map(q=>q.trim().slice(0,350));

// Share search preparation and raw evidence only, never generated chemistry.
// Each target still receives its own query, evidence checks and condition draft.
export function selectedSchemeRetrieval({task,input,checkpoint,serialize,save,deps,signal}){
 checkpoint.sharedResearch??={plans:{},retrievals:{}};
 const shared=checkpoint.sharedResearch,pendingPlans=new Map(),pendingReads=new Map(),groups=new Map(),membership=new Map();
 const scope={projectId:task.projectId,contract:input.contract,localOnly:!!task.request.localOnly,focus:task.request.focus,userContext:task.request.userContext};
 for(const candidate of input.candidates){
  const fixed=candidate.scoringTarget?.fixedReactants;
  const identity=fixed?.length&&fixed.every(m=>m.canonicalSmiles)?fixed.map(m=>m.canonicalSmiles).sort():[candidate.id];
  const background=digest([scope,identity]),group=groups.get(background)||[];group.push(candidate);groups.set(background,group);
 }
 for(const [background,members] of groups)for(let i=0;i<members.length;i+=12){
  const batch=members.slice(i,i+12),key=digest([background,batch.map(c=>[c.id,c.name,c.canonicalSmiles])]);
  batch.forEach(c=>membership.set(c.id,{key,batch}));
 }
 const read=async(contract,searches)=>{
  const key=digest(['condition-evidence-v2',{projectId:task.projectId,sourceScope:contract.sourceScope,documentIds:contract.documentIds,localOnly:task.request.localOnly},searches]);
  if(shared.retrievals[key])return structuredClone(shared.retrievals[key]);
  if(!pendingReads.has(key))pendingReads.set(key,(async()=>{
   const result=await(deps.retrieveSources||retrieveSubstrateSources)({run:{projectId:task.projectId,contract},purpose:'experimental-conditions'},searches,signal,deps);
   // Failed searches are visible but must not poison the reusable cache.
   if(!result.errors?.length)await serialize(async()=>{shared.retrievals[key]=structuredClone(result);await save('selected-retrieval');});
   return result;
  })());
  try{return structuredClone(await pendingReads.get(key));}finally{pendingReads.delete(key);}
 };
 return candidate=>async({model,contract})=>{
  const {key,batch}=membership.get(candidate.id);
  if(!shared.plans[key]&&!pendingPlans.has(key))pendingPlans.set(key,(async()=>{
   const plan=await model(`shared-queries-${key}`,selectedSchemeQuerySchema,{
    selectedSubstrates:batch.map((c,i)=>({ref:`T${i+1}`,name:c.name,smiles:c.canonicalSmiles})),
    task:'Plan English keyword searches for this fixed reaction background. Return 1-2 shared background queries for experimental procedures/conditions, and EXACTLY ONE target-specific query per supplied T label, retaining every target. Translate names to English; include the target identity plus fixed reactants and conditions. Queries only, no inferred conditions. T labels are search targets, not C reaction labels.'
   },Math.min(2600,400+batch.length*150));
   await serialize(async()=>{shared.plans[key]=structuredClone(plan);await save('selected-retrieval');});
   return plan;
  })());
  const plan=shared.plans[key]||await pendingPlans.get(key),ref=`T${batch.findIndex(c=>c.id===candidate.id)+1}`;
  let targetQueries=queries(plan.targets?.filter(t=>t.ref===ref).map(t=>t.query)).slice(0,1);
  if(!targetQueries.length){
   const fallback=await model('queries',schemeQuerySchema,{task:'The shared search plan omitted this candidate. Return one English keyword query for this exact candidate and its fixed reaction background, experimental conditions and procedure.'},700);
   targetQueries=queries(fallback.queries).slice(0,1);
   if(!targetQueries.length)throw new Error('该底物未得到有效英文检索词，已有成果已保留。');
  }
  const common=queries(plan.queries).length?await read(contract,queries(plan.queries)):{sources:[],errors:[],execution:{status:'no-shared-query'}};
  const target=await read(contract,targetQueries);
  return {sources:[...target.sources,...common.sources],errors:[...new Set([...target.errors||[],...common.errors||[]])],execution:{qualityPolicy:'condition-evidence-v2',sharedBackground:common.execution,target:target.execution,sharedPlanKey:key}};
 };
}

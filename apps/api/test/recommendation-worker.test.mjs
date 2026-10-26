import test from 'node:test';
import assert from 'node:assert/strict';
import {executeRecommendation,boundPriorityContext} from '../src/services/recommendation-service.mjs';
import {PRIORITY_DIMENSIONS,validateWeights} from '../src/services/recommendation-policy.mjs';
import {normalizeLab,normalizeQuote} from '../src/services/procurement-policy.mjs';
import {tokenSize} from '../src/services/literature-analysis-policy.mjs';
import {setTimeout as delay} from 'node:timers/promises';
function fixture(count=1){return {id:'R',project_id:'P',input:{candidates:Array.from({length:count},(_,i)=>({id:`C${i}`,name:`Fixture ${i}`,canonicalSmiles:'CCO',categoryId:'alcohol',evidence:[{quote:'Synthetic source sufficient for software testing only.',source:{key:'source',kind:'full-text'}}]})),contract:{goal:'fixture only',sourceScope:'project',documentIds:['D']},settings:normalizeLab({onlineQuotes:false}),weights:validateWeights(),quotes:[],requirements:[]}};}
const response=context=>({output:{assessments:context.candidates.map(c=>({candidateId:c.id,dimensions:PRIORITY_DIMENSIONS.filter(d=>d.key!=='cost').map(d=>({key:d.key,score:3,basis:'direct',reason:'Synthetic assessment for software checks only.',sourceIds:[context.sources[0]?.id],assumptions:[],missing:[]}))}))},model:'fixture-model',usage:{input_tokens:100,output_tokens:100}});
function store(){const state={reserved:0,additionalCalls:0,checkpoint:null,result:null};return {state,repository:{recommendationCheckpoint:async(task,checkpoint,{reserve=false,result,additionalCalls=0}={})=>{state.checkpoint=structuredClone(checkpoint);state.additionalCalls+=additionalCalls;if(reserve)state.reserved++;if(result)state.result=result;}}};}

test('worker keeps all grouped conditions and computes relative costs within each fixed background',async()=>{
 const task=fixture(4),s=store(),amounts=[1,2,100,200];
 task.input.settings=normalizeLab({country:'CN',onlineQuotes:false});
 task.input.candidates.forEach((c,i)=>c.scoringTarget={status:'resolved',contextKey:i<2?'acid-comparison':'alkene-comparison',fixedReactants:[]});
 const spec={name:'fixture',smiles:'CCO',form:'neat',purity:'99%',concentration:'',unit:'g'};
 task.input.requirements=amounts.map((amount,i)=>({...spec,amount,candidateId:`C${i}`,screeningId:`E${i}`,scopeComplete:true}));
 task.input.quotes=[normalizeQuote({...spec,amount:1,price:1,currency:'USD',country:'CN',shipsTo:'CN',date:new Date().toISOString().slice(0,10),shipping:0,tax:0})];
 task.input.screenings=Array.from({length:12},(_,i)=>({candidateId:`C${i%4}`,label:`E${i}`,parameters:{temperature:{value:String(20+i),unit:'C',basis:'proposed'}}}));
 const result=await executeRecommendation(task,{repository:s.repository,verifySources:async()=>{},generate:async({context})=>{
  assert.equal(context.plannedConditions.length,12);
  assert.deepEqual(context.comparisonSet.map(c=>c.contextKey),['acid-comparison','acid-comparison','alkene-comparison','alkene-comparison']);
  return response(context);
 }});
 assert.deepEqual(result.assessments.map(a=>a.dimensions.find(d=>d.key==='cost').score),[3,2,3,2]);
});

test('worker resumes saved batches instead of regenerating them after a provider failure',async()=>{
 const task=fixture(9),s=store();let calls=0;
 await assert.rejects(executeRecommendation(task,{repository:s.repository,verifySources:async()=>{},generate:async({context})=>{calls++;if(calls===2)throw new Error('fixture provider failed');return response(context);}}),/provider failed/);
 assert.ok(Object.values(s.state.checkpoint.batches).some(b=>b.completed));
 const result=await executeRecommendation({...task,checkpoint:s.state.checkpoint},{repository:s.repository,verifySources:async()=>{},generate:async({context})=>{calls++;return response(context);}});
 assert.equal(calls,4);assert.equal(result.assessments.length,9);assert.equal(result.modelCalls.length,3);assert.equal(result.assessments[0].score,null);assert.equal(result.portfolio.actualCount,8);
});
test('unknown ratings trigger bounded scoped retrieval even if the model supplied no queries',async()=>{
 const task=fixture();task.input.candidates[0].evidence=[];const s=store(),requests=[];let calls=0;
 const result=await executeRecommendation(task,{repository:s.repository,verifySources:async()=>{},retrieve:async(t,queries)=>{requests.push({t,queries});return {sources:[],errors:[],execution:{local:'empty'}};},generate:async()=>{calls++;return {output:{assessments:[]}};}});
 assert.equal(calls,3);assert.equal(requests.length,2);assert.deepEqual(requests[0].t.run.contract.documentIds,['D']);assert.ok(requests.every(r=>r.queries.length>0));assert.deepEqual(result.assessments[0].range,[0,100]);assert.equal(result.assessments[0].attempts.length,2);
});
test('lost source validation prevents publishing a score',async()=>{
 const task=fixture();task.input.candidates[0].evidence[0].source.documentId='D';const s=store();let calls=0;
 await assert.rejects(executeRecommendation(task,{repository:s.repository,verifySources:async()=>{throw new Error('source changed');},generate:async()=>{calls++;}}),/source changed/);assert.equal(calls,0);assert.equal(s.state.result,null);
});
test('bounded prompt keeps provenance IDs and reports omitted context',()=>{
 const context={candidates:[{id:'C'}],sources:Array.from({length:32},(_,i)=>({id:`S${i}`,text:'中文内容 '.repeat(800),svg:'not transmitted'})),comparisonSet:Array.from({length:300},(_,i)=>({id:`C${i}`,smiles:'CCO'}))};
 const bounded=boundPriorityContext(context,4000);assert.ok(tokenSize(bounded)<4100);assert.ok(bounded.sources.length<32);assert.ok(bounded.sources.every(s=>s.id&&!s.svg));assert.equal(bounded.contextCoverage.sourceCount,32);
});
test('large document scopes and repeated screenings compact without changing constraints or condition values',()=>{
 const conditions=Array.from({length:7},(_,i)=>({candidateId:'K1',label:`R${i+1}`,parameters:{temperature:{value:'25',unit:'°C',basis:'proposed'},solvent:{value:'乙腈',unit:'',basis:'direct'},time:{value:String(i+1),unit:'h',basis:'proposed'}}}));
 const context={contract:{goal:'比较候选',documentIds:Array.from({length:100},(_,i)=>`DOCUMENT-${i}`),constraints:['不得增加反应规模','固定光照条件']},candidates:[{id:'K1',smiles:'CCO'}],sources:[{id:'S1',text:'证据原文'}],comparisonSet:[],plannedConditions:conditions};
 const original=structuredClone(context),bounded=boundPriorityContext(context);
 assert.equal(bounded.contract.documentIds,undefined);assert.equal(bounded.contract.documentCount,100);assert.deepEqual(bounded.contract.constraints,context.contract.constraints);assert.deepEqual(context,original);
 const shared=bounded.sharedPlannedConditions[0].parameters;assert.deepEqual(bounded.plannedConditions.map(s=>({...s,parameters:{...shared,...s.parameters}})),conditions);assert.equal(bounded.sources[0].id,'S1');assert.equal(bounded.contextCoverage.documentCount,100);
});
test('preflight context failures do not consume model call reservations',async()=>{
 const task=fixture(),s=store();task.input.contract.constraints=['约束 '.repeat(10000)];let calls=0;
 await assert.rejects(executeRecommendation(task,{repository:s.repository,verifySources:async()=>{},generate:async()=>{calls++;return {output:{assessments:[]}};}}),{code:'PRIORITY_CONTEXT_TOO_LARGE'});
 assert.equal(calls,0);assert.equal(s.state.reserved,0);
});

test('worker performs one safety follow-up and keeps structural preassessment distinct from clearance',async()=>{
 const task=fixture(),s=store();task.input.candidates[0].canonicalSmiles='[N-]=[N+]=NS(=O)(=O)c1ccccc1';let calls=0,lookups=0;
 const result=await executeRecommendation(task,{repository:s.repository,verifySources:async()=>{},retrieve:async()=>({sources:[],execution:{local:'empty'}}),safetySearch:async(_c,contract)=>{lookups++;assert.equal(contract.sourceScope,'project');return {sources:[],attempts:[{status:'project-only'}]};},generate:async({context})=>{calls++;const r=response(context);r.output.assessments[0].dimensions.find(d=>d.key==='safety').score=null;return r;}});
 assert.equal(calls,1);assert.equal(lookups,1);assert.equal(result.assessments[0].dimensions.find(d=>d.key==='safety').score,1);assert.equal(result.assessments[0].executionStatus,'review-required');assert.equal(result.safetySearches[0].attempts[0].status,'project-only');
});

test('large conditions split automatically, preserve every selected substrate and resume saved leaves',async()=>{
 const task=fixture(20),s=store(),names=[],tokens=[];
 task.input.screenings=task.input.candidates.map(c=>({candidateId:c.id,label:c.id,parameters:{workup:{value:`${c.id} `+'具体操作步骤 '.repeat(450),unit:'',basis:'researcher'}}}));
 let fail=true;
 const generate=async({context})=>{
  tokens.push(tokenSize(context));assert.ok(tokenSize(context)<=14000);
  if(fail&&names.length){fail=false;throw new Error('fixture interrupted after one leaf');}
  for(const c of context.candidates){const original=task.input.candidates.find(x=>x.name===c.name);const row=context.plannedConditions.find(s=>s.candidateId===c.id);assert.equal(row.parameters.workup.value,task.input.screenings.find(s=>s.candidateId===original.id).parameters.workup.value);names.push(c.name);}
  return response(context);
 };
 const deps={repository:s.repository,verifySources:async()=>{},generate};
 await assert.rejects(executeRecommendation(task,deps),/fixture interrupted/);
 const saved=structuredClone(s.state.checkpoint),completed=saved.batchPlan.filter(p=>saved.batches[p.key]?.completed).flatMap(p=>p.candidateIds);assert.ok(completed.length>0);assert.ok(saved.splits>0);
 const result=await executeRecommendation({...task,checkpoint:saved},deps);
 assert.equal(new Set(names).size,20);assert.equal(names.length,20);assert.equal(result.assessments.length,20);
 assert.deepEqual(result.assessments.map(a=>a.candidateId),task.input.candidates.map(c=>c.id));
 assert.equal(s.state.additionalCalls,s.state.checkpoint.splits*3);assert.equal(s.state.checkpoint.progress.processed,20);
 assert.equal(result.modelCalls.length,s.state.checkpoint.batchPlan.length);assert.ok(tokens.every(n=>n<=14000));
});

test('long missing-item narratives compact without forcing follow-up singleton batches',async()=>{
 const task=fixture(8),s=store();let first=0,calls=0;
 const result=await executeRecommendation(task,{repository:s.repository,verifySources:async()=>{},retrieve:async()=>({sources:[],execution:{local:'empty'}}),safetySearch:async()=>({sources:[]}),generate:async({context})=>{
  calls++;const r=response(context);
  if(context.round===0){first++;for(const a of r.output.assessments)for(const d of a.dimensions){d.score=null;d.missing=Array(6).fill('需要补查的反应证据与适用边界 '.repeat(30));}}
  else {assert.ok(context.previous.assessments.every(a=>context.candidates.some(c=>c.id===a.candidateId)));}
  return r;
 }});
 assert.equal(first,2);assert.ok(!s.state.checkpoint.splits);assert.equal(result.assessments.length,8);assert.equal(result.modelCalls.length,calls);
 assert.equal(new Set(result.assessments.map(a=>a.candidateId)).size,8);
});

test('prompt compaction removes rendering metadata and factors identical history without mutating inputs',()=>{
 const reactant={name:'乙醇',canonicalSmiles:'CCO',status:'validated',svg:'x'.repeat(30000),fingerprint:[1,0]},history={request:'固定背景推荐',rationale:'研究假设',basis:'hypothesis',uncertainties:['未验证']};
 const context={contract:{constraints:['不得改变温度']},candidates:['K1','K2'].map(id=>({id,reactants:[reactant],products:[reactant],recommendationHistory:[history,history],scoringTarget:{fixedReactants:[reactant]}})),sources:[],comparisonSet:[]};
 const original=structuredClone(context),bounded=boundPriorityContext(context);
 assert.deepEqual(context,original);assert.equal(bounded.sharedRecommendationHistory.length,1);assert.deepEqual(bounded.candidates[0].historyRefs,['H1']);
 assert.equal(bounded.candidates[0].reactants[0].smiles,'CCO');assert.ok(!JSON.stringify(bounded).includes('fingerprint'));assert.ok(!JSON.stringify(bounded).includes('svg'));
 assert.deepEqual(bounded.contract.constraints,context.contract.constraints);
});

test('public quotes affect final cost scores after lookup, but cannot satisfy a procurement budget',async()=>{
 const task=fixture(2),s=store();task.input.settings=normalizeLab({country:'CN',onlineQuotes:true,budget:1000});
 const spec={name:'fixture',smiles:'CCO',form:'neat',purity:'99%',concentration:'',unit:'g'};
 task.input.requirements=[{...spec,candidateId:'C0',amount:1,scopeComplete:false},{...spec,candidateId:'C1',amount:3,scopeComplete:false}];let lookups=0;
 const result=await executeRecommendation(task,{repository:s.repository,verifySources:async()=>{},generate:async({context})=>response(context),discover:async()=>{lookups++;return {rows:[normalizeQuote({...spec,amount:1,price:100,currency:'USD',country:'CN',shipsTo:'CN',date:new Date().toISOString().slice(0,10),shipping:null,tax:null})],attempts:[]};}});
 assert.equal(lookups,1);assert.deepEqual(result.assessments.map(a=>a.dimensions.find(d=>d.key==='cost').score),[4,2]);assert.deepEqual(result.costEstimates.map(e=>e.covered),[1,1]);assert.equal(result.portfolio.actualCount,0);
});

test('four scoring batches overlap while durable snapshots are serialized and all twenty survive',async()=>{
 const task=fixture(20),s=store();let active=0,peak=0,writing=0,arrivals=0,release;
 const gate=new Promise(resolve=>{release=resolve;}),counts=[];
 const result=await executeRecommendation(task,{repository:{recommendationCheckpoint:async(t,c,o)=>{
  assert.equal(writing++,0);try{await delay(c.progress.processed?1:3);await s.repository.recommendationCheckpoint(t,c,o);counts.push(c.progress.processed);}finally{writing--;}
 }},verifySources:async()=>{},generate:async({context,maxOutputTokens,maxTotalTokens})=>{
  assert.ok(maxTotalTokens>=tokenSize(context)+maxOutputTokens+4000);
  active++;peak=Math.max(peak,active);arrivals++;if(arrivals===4)release();
  try{let timer;try{await Promise.race([gate,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('four batches did not overlap')),2000);})]);}finally{clearTimeout(timer);}await delay(5);return response(context);}finally{active--;}
 }});
 assert.equal(peak,4);assert.equal(arrivals,5);assert.equal(result.assessments.length,20);assert.equal(s.state.reserved,5);
 assert.ok(counts.every((n,i)=>!i||n>=counts[i-1]));assert.equal(s.state.checkpoint.progress.processed,20);
});

test('safety follow-ups share fixed reactant lookups and cannot overwrite known scores or their citations',async()=>{
 const task=fixture(8),s=store(),lookups=[];let followups=0;
 task.input.candidates.forEach((c,i)=>{c.canonicalSmiles='C'.repeat(i+1)+'O';c.reactants=[{name:'fixed azide',canonicalSmiles:'[N-]=[N+]=NS(=O)(=O)c1ccccc1'},{name:c.name,canonicalSmiles:c.canonicalSmiles}];});
 const result=await executeRecommendation(task,{repository:s.repository,verifySources:async()=>{},retrieve:async()=>{throw new Error('Safety must not trigger general literature search');},safetySearch:async batch=>{
  const m=batch[0];lookups.push(m.name);await delay(5);return {sources:[{key:`SDS-${m.name}`,title:'Fixture safety evidence',kind:'safety-excerpt',text:'Synthetic chemical-specific hazard and control data, not real chemistry.'}],attempts:[]};
 },generate:async({context,outputSchema})=>{
  const r=response(context);if(context.round===0){for(const a of r.output.assessments)a.dimensions.find(d=>d.key==='safety').score=null;}
  else{followups++;assert.deepEqual(outputSchema.schema.properties.assessments.items.properties.dimensions.items.properties.key.enum,['safety']);assert.ok(context.previous.assessments.every(a=>a.dimensions.every(d=>d.key==='safety')));assert.equal(context.sharedRecommendationHistory.length,0);
   for(const a of r.output.assessments){a.dimensions=a.dimensions.filter(d=>['safety','evidence'].includes(d.key));a.dimensions.find(d=>d.key==='evidence').score=0;a.dimensions.find(d=>d.key==='safety').score=2;}
  }return r;
 }});
 assert.equal(followups,2);assert.equal(lookups.filter(n=>n==='fixed azide').length,1);assert.equal(lookups.length,9);
 assert.ok(result.assessments.every(a=>a.dimensions.find(d=>d.key==='evidence').score===3));
 assert.ok(result.assessments.every(a=>a.dimensions.find(d=>d.key==='evidence').sources.length));
 assert.ok(result.assessments.every(a=>a.dimensions.find(d=>d.key==='safety').score===2));
});

test('provider traces and duplicated unrelated source passages stay outside compact follow-up input',()=>{
 const context={round:1,candidates:[{id:'K1',name:'Methanol',recommendationHistory:Array(6).fill({rationale:'historical narrative '.repeat(500)})}],contract:{constraints:['preserve scale']},sources:Array.from({length:32},(_,i)=>({id:`S${i}`,key:`s${i}`,title:'Source',kind:'abstract',text:'Evidence '.repeat(200)})),comparisonSet:[],searchAttempts:[{round:1,queries:['targeted query'],execution:{local:'completed',providers:Array(100).fill({body:'trace '.repeat(1000)})}}]};
 const bounded=boundPriorityContext(context);assert.ok(tokenSize(bounded)<4000);assert.equal(bounded.sources.length,8);assert.equal(bounded.sharedRecommendationHistory.length,0);assert.ok(!JSON.stringify(bounded).includes('trace '));assert.deepEqual(bounded.contract.constraints,['preserve scale']);
});

test('public prices default on but an explicit project opt-out remains off',()=>{
 assert.equal(normalizeLab({}).onlineQuotes,true);assert.equal(normalizeLab({onlineQuotes:false}).onlineQuotes,false);
});
test('price lookup runs four identities concurrently, saves all completions, and binds condition identities',async()=>{
 const task=fixture(5),s=store();let active=0,peak=0;
 task.input.candidates.forEach((c,i)=>c.canonicalSmiles='C'.repeat(i+1)+'O');
 task.input.requirements=[{candidateId:'C0',name:'MeCN（乙腈）',amount:null,unit:'ml',source:{field:'solvent'}}];
 task.input.settings=normalizeLab({onlineQuotes:true,country:'CN'});
 const result=await executeRecommendation(task,{repository:s.repository,verifySources:async()=>{},generate:async({context})=>response(context),discover:async c=>{
  active++;peak=Math.max(peak,active);await delay(15);active--;
  return {rows:[],attempts:[],...(c.name==='mecn'?{identity:{cas:'75-05-8',smiles:'CC#N'}}:{})};
 }});
 assert.equal(peak,4);assert.equal(result.online.length,6);assert.equal(s.state.checkpoint.progress.pricesProcessed,6);
 assert.equal(result.requirements[0].cas,'75-05-8');assert.equal(result.requirements[0].smiles,'CC#N');
});
test('resolved checkpoint identities survive lookup-key changes without duplicate searches',async()=>{
 const task=fixture(),s=store();task.input.settings=normalizeLab({onlineQuotes:true,country:'CN'});
 task.checkpoint={online:[{lookupKey:'ethanol',identity:{smiles:'CCO',cas:'64-17-5'},rows:[],attempts:[]}]};
 const result=await executeRecommendation(task,{repository:s.repository,verifySources:async()=>{},generate:async({context})=>response(context),discover:async()=>{throw new Error('Already resolved identity must not be searched twice');}});
 assert.equal(result.online.length,1);assert.equal(result.online[0].lookupKey,'CCO');assert.equal(s.state.checkpoint.progress.pricesTotal,1);
});

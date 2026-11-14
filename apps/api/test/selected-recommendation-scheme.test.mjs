import test from 'node:test';
import assert from 'node:assert/strict';
import {executeResearchScheme} from '../src/services/research-scheme-service.mjs';
import {assembleRecommendations} from '../src/services/recommendation-assembly.mjs';
import {schemeWorkbookData} from '../src/services/research-scheme-workbook.mjs';
import {harness,frameOutput,reasoningOutput,screeningRow} from './fixtures/research-scheme-fixtures.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import {createSelectionLock} from '../src/services/recommendation-selection-lock.mjs';
import {matrixFixture} from './fixtures/condition-matrix-fixtures.mjs';

function selectedHarness(n=15){
 const h=harness(),reactants=frameOutput.products[0].reactants.map(m=>({...m,canonicalSmiles:m.smiles,status:'validated'}));
 h.input.candidates=Array.from({length:n},(_,i)=>({...structuredClone(h.input.candidates[0]),id:`CAND-${i}`,name:`软件测试候选${i}`,reactants,scoringTarget:{status:'resolved',reactantIndex:0,fixedReactants:[reactants[1]]},recordIds:[`REC-${i}`]}));
 h.input.allCandidates=h.input.candidates;
 const records=h.input.candidates.map(c=>({id:c.recordIds[0],reactants,product:{name:`历史候选产物-${c.id}`,canonicalSmiles:null},origins:[],structureStatus:'incomplete',uncertainties:[]}));
 h.input.selectionSeed=assembleRecommendations({scope:'project',contract:h.input.contract,scoringCandidates:h.input.candidates,records},h.input.candidates.map(c=>c.id));
 h.input.conversationReactions=h.input.candidates.map(c=>({candidateId:c.id,reactants,selectionReason:'explicit selection'}));
 Object.assign(h.task.request,{selectionMode:'all-selected',selectedIds:h.input.candidates.map(c=>c.id),screeningCount:n});
 h.deps.generate=async args=>{
  assert.equal(args.context.candidates.length,1);assert.equal(args.context.candidates[0].ref,'C1');h.state.calls++;
  const type=args.outputSchema.name;
  const output=type.includes('queries')?{queries:['esterification experimental conditions'],targets:args.context.selectedSubstrates.map(c=>({ref:c.ref,query:`esterification ${c.ref} experimental conditions`}))}:type.includes('hypotheses')?structuredClone(reasoningOutput):type.includes('frame')?structuredClone(frameOutput):{rows:[screeningRow()]};
  return {output,model:'fixture',usage:{input_tokens:10,output_tokens:10}};
 };
 return h;
}
test('selected substrates each retain a full matrix through aggregation, export and resume',async()=>{
 const h=selectedHarness(3),generate=h.deps.generate;
 Object.assign(h.task.request,{conditionDesign:'matrix-v1',conditionsPerSubstrate:6});
 h.deps.generate=async args=>args.outputSchema.name.includes('condition_matrix')?{output:matrixFixture(),usage:{input_tokens:10,output_tokens:10},model:'fixture'}:generate(args);
 const r=await executeResearchScheme(h.task,h.deps);
 assert.equal(r.screenings.length,18);assert.equal(r.conditionMatrices.length,3);assert.equal(new Set(r.conditionMatrices.map(m=>m.id)).size,3);
 assert.ok(r.candidates.every(c=>r.screenings.filter(s=>s.candidateId===c.id).length===6));
 assert.equal(r.conditionCoverage.specified,18);
 assert.equal((await schemeWorkbookData({...h.task,result:r})).rows.length,18);
 const calls=h.state.calls;const resumed=await executeResearchScheme(h.task,h.deps);assert.equal(h.state.calls,calls);assert.equal(resumed.screenings.length,18);
});
test('legacy selection retains mechanism records as notes, without extra model calls or scoring slots',async()=>{
 const h=selectedHarness(2);
 const branch={id:'LEGACY-BRANCH',name:'竞争机理路径',reactants:[{name:'未指定羧酸'},{name:'未指定醇'}],products:[{name:'推定的竞争产物'}],rationale:'机理设想',origins:[]};
 h.input.candidates.push(branch);h.input.selectionSeed.assembly.selectedIds.push(branch.id);
 h.input.selectionSeed.assembly.items.push({candidateId:branch.id,name:branch.name,recordIds:['OLD'],missing:[]});
 h.task.request.selectedIds.push(branch.id);h.task.request.screeningCount=3;
 const r=await executeResearchScheme(h.task,h.deps);
 assert.equal(r.selectionProgress.total,2);assert.equal(r.selectionProgress.retainedBranches,1);
 assert.equal(r.researchBranches[0].recordId,branch.id);assert.equal(r.screenings.length,2);
 assert.equal(r.assembly.originalSelectedIds.length,3);assert.equal(r.assembly.selectedIds.length,2);
 const before=h.state.calls;await executeResearchScheme(h.task,h.deps);assert.equal(h.state.calls,before);
});

test('15 explicitly selected substrates each receive generated conditions, provenance and all historical products',{timeout:60000},async()=>{
 const h=selectedHarness(),r=await executeResearchScheme(h.task,h.deps);
 assert.equal(r.candidates.length,15);assert.equal(r.screenings.length,15);assert.equal(new Set(r.screenings.map(s=>s.candidateId)).size,15);
 assert.equal(r.selectionProgress.processed,15);assert.equal(r.selectionProgress.generated,15);assert.equal(h.state.calls,47);
 assert.ok(r.screenings.every(s=>s.parameters.temperature.value==='60'&&s.parameters.temperature.evidence.quote));
 assert.equal(r.products.filter(p=>p.recordId).length,15);assert.deepEqual(r.screenings.map(s=>s.label),Array.from({length:15},(_,i)=>`R${i+1}`));
 const data=await schemeWorkbookData({...h.task,result:r});assert.equal(data.rows.length,15);assert.equal(data.selectionCoverage.rows.length,15);
 assert.ok(h.task.checkpoint.selected['CAND-14'].done);assert.match(r.summary,/15\/15/);
});
test('interruption retains completed candidates and resumes without regenerating them',async()=>{
 const h=selectedHarness(3),generate=h.deps.generate;h.deps.selectedConcurrency=1;let fail=true;
 h.deps.generate=async args=>{if(fail&&args.context.candidates[0].name==='软件测试候选1'&&args.outputSchema.name.includes('frame')){fail=false;throw new Error('temporary provider interruption');}return generate(args);};
 await assert.rejects(executeResearchScheme(h.task,h.deps),/provider interruption/);
 assert.ok(h.task.checkpoint.selected['CAND-0'].done);assert.equal(h.task.checkpoint.selected['CAND-1'].done,undefined);
 assert.ok(h.task.checkpoint.selected['CAND-2'].done,'Later candidates continue despite the earlier provider error');
 const before=h.state.calls,r=await executeResearchScheme(h.task,h.deps);
 assert.equal(h.state.calls-before,2);assert.equal(r.selectionProgress.processed,3);assert.equal(r.screenings.length,3);
});
test('one provider failure does not abort other in-flight selected candidates',async()=>{
 const h=selectedHarness(3),generate=h.deps.generate;
 h.deps.generate=async args=>{
  if(args.outputSchema.name.includes('frame')){
   if(args.context.candidates[0].name==='软件测试候选0'){await delay(5);throw new Error('Upstream request failed');}
   await delay(30);args.signal.throwIfAborted();
  }
  return generate(args);
 };
 await assert.rejects(executeResearchScheme(h.task,h.deps),/Upstream request failed/);
 assert.equal(h.task.checkpoint.selected['CAND-0'].done,undefined);
 assert.match(h.task.checkpoint.selected['CAND-0'].error,/Upstream/);
 assert.ok(h.task.checkpoint.selected['CAND-1'].done);assert.ok(h.task.checkpoint.selected['CAND-2'].done);
});
test('unresolved structures and paused hypotheses are retained and never claimed as generated conditions',async()=>{
 const h=selectedHarness(2);h.input.candidates[0].reactants=[{name:'unknown',canonicalSmiles:null}];
 const generate=h.deps.generate;h.deps.generate=async args=>{const r=await generate(args);if(args.outputSchema.name.includes('hypotheses'))r.output.hypotheses[0].decision='pause';return r;};
 const r=await executeResearchScheme(h.task,h.deps);
 assert.equal(r.selectionProgress.processed,2);assert.equal(r.selectionProgress.generated,0);assert.equal(r.screenings.length,2);assert.ok(r.screenings.every(s=>s.selectionPlaceholder));
 assert.deepEqual(r.selectionProgress.items.map(i=>i.status),['needs-review','needs-review']);assert.equal(h.state.calls,2);
});

test('an all-unknown generated row remains a review gap, not a completed condition proposal',async()=>{
 const h=selectedHarness(1),generate=h.deps.generate;
 h.deps.generate=async args=>{const r=await generate(args);if(args.outputSchema.name.includes('screening'))r.output.rows[0].parameters.forEach(p=>{p.value='';p.basis='unknown';});return r;};
 const r=await executeResearchScheme(h.task,h.deps);assert.equal(r.screenings.length,1);assert.equal(r.selectionProgress.processed,1);assert.equal(r.selectionProgress.generated,0);assert.equal(r.selectionProgress.items[0].status,'needs-review');
});

test('two candidates run concurrently, writes remain serialized, and background search is shared',async()=>{
 const h=selectedHarness(4),generate=h.deps.generate,read=h.deps.retrieveSources;
 let active=0,maxActive=0,writing=0,maxWriting=0;const searches=[];
 h.deps.generate=async args=>{active++;maxActive=Math.max(active,maxActive);try{await delay(12);return await generate(args);}finally{active--;}};
 h.deps.retrieveSources=async(task,queries,...rest)=>{searches.push(queries);return read(task,queries,...rest);};
 for(const key of ['saveSchemeProgress','reserveSchemeCall','finishSchemeCall','completeResearchScheme']){
  const write=h.repository[key];h.repository[key]=async(...args)=>{writing++;maxWriting=Math.max(writing,maxWriting);try{await delay(2);return await write(...args);}finally{writing--;}};
 }
 const result=await executeResearchScheme(h.task,h.deps);
 assert.equal(maxActive,2);assert.equal(maxWriting,1);assert.equal(result.screenings.length,4);
 assert.equal(h.state.calls,13);assert.equal(searches.filter(q=>q[0]==='esterification experimental conditions').length,1);assert.equal(searches.length,5);
 assert.ok(Object.values(h.task.checkpoint.selected).every(e=>e.done));assert.equal(result.selectionProgress.concurrency,2);
});

test('resume reopens only repaired legacy structure placeholders and keeps generated results',async()=>{
 const h=selectedHarness(2);h.deps.selectedConcurrency=1;
 h.input.candidates[0].reactants=[{name:'乙酸',smiles:'invalid',canonicalSmiles:null},{name:'乙醇',canonicalSmiles:'CCO'}];
 h.task.checkpoint={selected:{'CAND-0':{checkpoint:{},done:true,result:{gaps:['structure missing'],screenings:[{candidateId:'CAND-0',selectionPlaceholder:true,parameters:{}}]}}}};
 const result=await executeResearchScheme(h.task,h.deps);
 assert.equal(result.selectionProgress.generated,2);assert.equal(result.candidates[0].reactants[0].canonicalSmiles,'CC(=O)O');
 assert.equal(result.selectionProgress.items[0].structureRepairs.length,1);
 const before=h.state.calls;await executeResearchScheme(h.task,h.deps);assert.equal(h.state.calls,before);
});

test('abort stops parallel work, settles outstanding writes and resumes saved candidates',async()=>{
 const h=selectedHarness(5),generate=h.deps.generate,controller=new AbortController();
 h.deps.generate=async args=>{if(args.context.candidates[0].name==='软件测试候选2'){controller.abort(new Error('researcher paused'));args.signal.throwIfAborted();}return generate(args);};
 await assert.rejects(executeResearchScheme(h.task,h.deps,controller.signal),/researcher paused/);
 const saved=structuredClone(h.task.checkpoint);await delay(20);assert.deepEqual(h.task.checkpoint,saved);
 const done=Object.entries(saved.selected).filter(([,e])=>e.done).map(([id])=>id);assert.ok(done.length);
 h.deps.generate=async args=>{assert.ok(!done.includes(`CAND-${args.context.candidates[0].name.replace('软件测试候选','')}`));return generate(args);};
 const result=await executeResearchScheme(h.task,h.deps);assert.equal(result.selectionProgress.processed,5);
});

test('omitted grouped target is searched individually instead of silently dropping the substrate',async()=>{
 const h=selectedHarness(2),generate=h.deps.generate;
 h.deps.generate=async args=>{
  if(args.outputSchema.name==='research_scheme_queries_v1'){h.state.calls++;return {output:{queries:['omitted target experimental conditions']},usage:{input_tokens:10,output_tokens:10}};}
  const result=await generate(args);if(args.outputSchema.name==='selected_scheme_queries_v1')result.output.targets.pop();return result;
 };
 const result=await executeResearchScheme(h.task,h.deps);assert.equal(result.selectionProgress.generated,2);assert.equal(h.state.calls,8);
});

 test('confirmed six-substrate snapshot survives conditions, resume and Excel without a new selection',async()=>{
  const h=selectedHarness(6);h.input.selectionSeed.selectionLock=createSelectionLock(h.input.candidates);
  const before=structuredClone(h.input.candidates),r=await executeResearchScheme(h.task,h.deps);
  assert.deepEqual(r.candidates.map(c=>({id:c.id,reactants:c.reactants})),before.map(c=>({id:c.id,reactants:c.reactants})));
  assert.equal(r.selectionLock.hash,h.input.selectionSeed.selectionLock.hash);
  assert.equal((await schemeWorkbookData({...h.task,result:r})).selectionCoverage.rows.length,6);
  const calls=h.state.calls;await executeResearchScheme(h.task,h.deps);assert.equal(h.state.calls,calls);
 });
 test('confirmed selection rejects changed molecule or missing candidate before model calls',async()=>{
  for(const mutation of [h=>{h.input.candidates[0].reactants[0].canonicalSmiles='[C-]#[O+]';},h=>{h.input.candidates.pop();}]){
   const h=selectedHarness(2);h.input.selectionSeed.selectionLock=createSelectionLock(h.input.candidates);mutation(h);
   await assert.rejects(executeResearchScheme(h.task,h.deps),/已确认的底物/);assert.equal(h.state.calls,0);
  }
 });

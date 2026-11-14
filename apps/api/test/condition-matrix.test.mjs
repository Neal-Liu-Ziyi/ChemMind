import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareConditionMatrix,conditionReadiness,compactMatrixRepairInput} from '../src/services/condition-matrix.mjs';
import {executeResearchScheme} from '../src/services/research-scheme-service.mjs';
import {schemeWorkbookData} from '../src/services/research-scheme-workbook.mjs';
import {harness,contract,candidate,request,source,frameOutput} from './fixtures/research-scheme-fixtures.mjs';
import {matrixFixture,parameter} from './fixtures/condition-matrix-fixtures.mjs';
const options=()=>({sources:[source],candidates:[{...candidate,reactants:frameOutput.products[0].reactants}],hypotheses:[{id:'H',state:'active',candidateIds:[candidate.id]}],modelReactions:[{candidateId:candidate.id}],contract,request:{...request,screeningCount:6}});
test('2 x 3 expands exact combinations with provenance, complete parameters and no experimental authority',async()=>{
 const result=prepareConditionMatrix(matrixFixture(),options());
 assert.equal(result.screenings.length,6);assert.equal(new Set(result.screenings.map(r=>r.conditionKey)).size,6);
 assert.deepEqual(result.screenings.map(r=>[r.parameters.solvent.value,r.parameters.temperature.value]),['ethanol','acetonitrile'].flatMap(s=>[40,50,60].map(t=>[s,String(t)])));
 assert.ok(result.screenings.every(r=>r.readiness.status==='specified'&&r.approved===false));
 const data=await schemeWorkbookData({request:{},result:{...result,candidates:[candidate]}});
 assert.equal(data.rows.length,6);assert.ok(data.columns.some(c=>c.id==='matrix'));
 assert.match(JSON.stringify(data),/Synthetic compatibility/);
});
test('exclusions, absent/duplicate compatibility decisions never create executable rows',()=>{
 const plan=matrixFixture(),m=plan.matrices[0];m.combinations[0].compatible=false;m.combinations.splice(1,1);m.combinations.push({...m.combinations[1]});
 const r=prepareConditionMatrix(plan,options());assert.equal(r.screenings.length,3);assert.equal(r.conditionMatrices[0].excluded.length,1);assert.equal(r.conditionMatrices[0].unreviewed.length,2);
});
test('coupled fields cannot overlap across axes and oversized products are not silently truncated',()=>{
 const plan=matrixFixture();plan.matrices[0].axes[1].levels[0].parameters.push(parameter('solvent','water'));
 assert.equal(prepareConditionMatrix(plan,options()).screenings.length,0);
 assert.equal(prepareConditionMatrix(matrixFixture(),{...options(),request:{...request,screeningCount:5}}).screenings.length,0);
});
test('an explicit dark level clears baseline irradiation without requiring irrelevant fields',()=>{
 const plan=matrixFixture(),m=plan.matrices[0];m.baseline.push(parameter('wavelength',450,'nm'));
 m.axes[0]={name:'Light',levels:[{id:'s1',label:'dark',parameters:[parameter('light','dark'),parameter('solvent','ethanol')]},{id:'s2',label:'blue',parameters:[parameter('light','blue LED'),parameter('solvent','ethanol'),parameter('wavelength',450,'nm'),parameter('lightPower',5,'W'),parameter('lightGeometry','5 cm')]}]};
 const r=prepareConditionMatrix(plan,options());assert.equal(r.screenings.length,6);assert.equal(r.screenings[0].parameters.wavelength,undefined);assert.equal(r.screenings[0].readiness.status,'specified');assert.equal(r.screenings[3].parameters.wavelength.value,'450');
});
test('unsupported reported values, hard conflicts and photochemical equipment gaps stay visible',()=>{
 const plan=matrixFixture();plan.matrices[0].baseline[0]={...parameter('amount',0.1,'mmol'),basis:'reported',sourceId:'S1',quote:source.text};
 const r=prepareConditionMatrix(plan,options());assert.equal(r.screenings[0].parameters.amount.basis,'unknown');assert.ok(r.screenings[0].readiness.missing.includes('amount'));
 const conflict=matrixFixture();conflict.matrices[0].axes[1].levels[0].parameters=[parameter('temperature',100,'°C')];
 assert.equal(prepareConditionMatrix(conflict,options()).screenings[0].readiness.status,'conflict');
 const row=prepareConditionMatrix(matrixFixture(),options()).screenings[0];row.requiresLight=true;
 assert.ok(conditionReadiness(row).missing.includes('lightPower'));
 row.parameters.catalyst={value:'acid',basis:'transfer-proposal'};assert.ok(conditionReadiness(row).missing.includes('catalystEquivalents'));
 row.parameters.light={value:'铝箔包覆避光',basis:'transfer-proposal'};
 assert.ok(!conditionReadiness(row).missing.includes('wavelength'),'Explicit dark groups do not require wavelength even in a photochemical matrix');
});
test('condition windows and zero scale are not mistaken for explicit positive setpoints',()=>{
 const row=prepareConditionMatrix(matrixFixture(),options()).screenings[0];
 row.parameters.temperature.value='20–40';row.parameters.time.value='2-24';row.parameters.amount.value='0';
 assert.ok(conditionReadiness(row).missing.includes('temperature'));assert.ok(conditionReadiness(row).missing.includes('time'));assert.ok(conditionReadiness(row).missing.includes('amount'));
 row.parameters.temperature.value='0';assert.ok(!conditionReadiness(row).missing.includes('temperature'),'0 °C is a valid temperature');
});
test('explicit Chinese no-catalyst declarations accept zero loading but active catalysts do not',()=>{
 const row=prepareConditionMatrix(matrixFixture(),options()).screenings[0];
 row.parameters.catalystEquivalents={value:'0',unit:'equiv',basis:'transfer-proposal'};
 for(const value of ['不添加','不添加催化剂','未添加催化剂']){
  row.parameters.catalyst={value,basis:'transfer-proposal'};
  assert.ok(!conditionReadiness(row).missing.includes('catalystEquivalents'));
 }
 row.parameters.catalyst={value:'CuCl',basis:'transfer-proposal'};
 assert.ok(conditionReadiness(row).missing.includes('catalystEquivalents'));
 row.parameters.catalyst={value:'不添加',basis:'unknown'};
 assert.ok(conditionReadiness(row).missing.includes('catalyst'));
});
test('matrix pipeline repairs missing parameters once, exports every row, and resumes without calls',async()=>{
 const h=harness(),generate=h.generate;Object.assign(h.task.request,{conditionDesign:'matrix-v1',screeningCount:6});
 const stages=[];h.deps.generate=async args=>{
  stages.push(args.metadata.stage);
  if(!args.outputSchema.name.includes('condition_matrix'))return generate(args);
  const output=matrixFixture();if(args.metadata.stage==='condition-matrix')output.matrices[0].baseline=output.matrices[0].baseline.filter(p=>p.field!=='time');
  assert.equal(args.context.experimentalFeedback.length,0);
  if(args.metadata.stage==='condition-repair')assert.equal(args.context.previousDesign,undefined);
  else assert.equal(args.context.previousDesign.screenings.length,0);
  return {output,usage:{input_tokens:100,output_tokens:100},model:'fixture'};
 };
 const r=await executeResearchScheme(h.task,h.deps);assert.equal(r.screenings.length,6);assert.equal(r.conditionCoverage.specified,6);assert.equal(stages.filter(s=>s==='condition-repair').length,1);
 const count=stages.length;const resumed=await executeResearchScheme(h.task,{...h.deps,repository:{...h.repository,saveSchemeProgress:async(t,payload)=>{
  if(payload.result)assert.ok(payload.result.screenings.length>=6,'Matrix resume must not blank saved rows');
  return h.repository.saveSchemeProgress(t,payload);
 }}});assert.equal(stages.length,count);assert.equal(resumed.screenings.length,6);
 assert.equal((await schemeWorkbookData({...h.task,result:r})).rows.length,6);
});
test('specified parameters with laboratory prerequisites do not cause futile model repair',async()=>{
 const h=harness(),generate=h.generate;Object.assign(h.task.request,{conditionDesign:'matrix-v1',screeningCount:6});
 const stages=[];h.deps.generate=async args=>{
  stages.push(args.metadata.stage);
  if(!args.outputSchema.name.includes('condition_matrix'))return generate(args);
  const output=matrixFixture();output.matrices[0].prerequisites=['科研人员核对实际设备和试剂纯度'];
  return {output,usage:{input_tokens:10,output_tokens:10}};
 };
 const result=await executeResearchScheme(h.task,h.deps);
 assert.equal(stages.filter(s=>s==='condition-repair').length,0);
 assert.equal(result.screenings.length,6);assert.equal(result.conditionCoverage.needsDetails,0);
 assert.equal(result.conditionCoverage.specified,6);assert.equal(result.conditionCoverage.pendingReview,6);
 assert.ok(result.screenings.every(s=>s.readiness.missing.length===0&&s.prerequisites.includes('科研人员核对实际设备和试剂纯度')));
});
test('repair context removes repeated quotes without losing parameter identity, values or original checkpoint',()=>{
 const plan=matrixFixture();plan.matrices[0].baseline[0].quote='A long repeated source quotation';
 const compact=compactMatrixRepairInput(plan);
 assert.equal(compact.matrices[0].baseline[0].quote,undefined);
 assert.equal(compact.matrices[0].baseline[0].value,plan.matrices[0].baseline[0].value);
 assert.deepEqual(compact.matrices[0].constraints,plan.matrices[0].constraints);
 assert.equal(plan.matrices[0].baseline[0].quote,'A long repeated source quotation');
});
test('an empty repair cannot erase the first saved matrix',async()=>{
 const h=harness(),generate=h.generate;Object.assign(h.task.request,{conditionDesign:'matrix-v1',screeningCount:6});
 h.deps.generate=async args=>{
  if(!args.outputSchema.name.includes('condition_matrix'))return generate(args);
  const output=matrixFixture();output.matrices[0].baseline=output.matrices[0].baseline.filter(p=>p.field!=='time');
  if(args.metadata.stage==='condition-repair')output.matrices=[];
  return {output,usage:{input_tokens:10,output_tokens:10}};
 };
 const r=await executeResearchScheme(h.task,h.deps);assert.equal(r.screenings.length,6);assert.equal(r.conditionCoverage.needsDetails,6);assert.ok(r.gaps.some(g=>g.includes('保留前一版矩阵')));
});
test('multiple model reactions use separate bounded calls and share the total condition budget',async()=>{
 const h=harness(),generate=h.generate;Object.assign(h.task.request,{conditionDesign:'matrix-v1',screeningCount:12});
 h.input.candidates.push({...structuredClone(candidate),id:'M2'});h.input.allCandidates=h.input.candidates;
 const calls=[];h.deps.generate=async args=>{
  if(args.outputSchema.name.includes('condition_matrix')){calls.push(args);const output=matrixFixture();output.matrices[0].candidateRef=args.context.modelReactions[0].candidateRef;return {output,usage:{input_tokens:10,output_tokens:10}};}
  const r=await generate(args);
  if(args.outputSchema.name.includes('hypotheses'))r.output.hypotheses[0].candidateRefs=['C1','C2'];
  if(args.outputSchema.name.includes('frame')){r.output.modelReactions.push({candidateRef:'C2',selectionReason:'Second synthetic model'});r.output.products.push({...structuredClone(frameOutput.products[0]),candidateRef:'C2'});}
  return r;
 };
 const r=await executeResearchScheme(h.task,h.deps);assert.equal(calls.length,2);assert.ok(calls.every(c=>c.context.modelReactions.length===1));assert.equal(r.screenings.length,12);assert.equal(new Set(r.screenings.map(s=>s.label)).size,12);assert.equal(new Set(r.conditionMatrices.map(m=>m.id)).size,2);
});

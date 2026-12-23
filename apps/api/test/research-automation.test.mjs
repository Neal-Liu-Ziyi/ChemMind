import test from 'node:test';
import assert from 'node:assert/strict';
import {automationSettings,automationOutcome,countAutomationCandidates,bindAutomationEvidence} from '../src/services/research-automation-policy.mjs';
import {executeAutomationStage} from '../src/services/research-automation-service.mjs';
import {exportAutomation,automationCandidateArchive} from '../src/services/research-automation-report.mjs';
import {retrieveSubstrateSources} from '../src/services/substrate-exploration-service.mjs';

const source={id:'S1',title:'Fixture source',kind:'abstract',text:'Potential partners require experimental testing.',url:'https://example.org/article'};
const draft=(smiles,i)=>({name:`Candidate ${i}`,smiles,rationale:'An untested structural hypothesis.',scopeFit:'fits',scopeReason:'Potential partner, not validated',reactionSites:[],uncertainty:['Not tested'],evidence:[{sourceId:'S1',quote:source.text,relation:'analogous',useClaim:'Hypothesis only'}],transfer:[]});
const brief={version:1,fields:{objective:{value:'Develop a coupling',basis:'user-stated'},background:{value:'No results',basis:'user-stated'},constraints:{value:'No sulfur',basis:'user-stated'}}};
const stageOutput={summary:'Fixture proposal',questions:[],needsFullText:false,directions:[{id:'D1',name:'Coupling',rationale:'Testable proposal',evidence:[]}],selectedDirection:'D1',fixedComponents:['C=C','CCO'],variableComponent:'Alcohol',excludedElements:['S'],conditions:[{id:'C1',description:'Initial screening, not optimized',rationale:'Proposal',basis:'researcher',evidence:[]}],optimization:{datasetId:'',groupId:'',candidates:[]},limitations:[]};
function fixture(stage='reaction-types',extra={}){
  const run={id:'AUTO-fixture',project_id:'P1',revision:1,status:'running',brief,stage,settings:automationSettings({language:'en'}),steps:{},checkpoint:{},feedback:[],...extra};
  const saves=[],calls=[];let outcome;
  const state={brief,materials:{documents:'d',datasets:'a'},datasets:[],memory:[],experiences:[],previousCandidates:[]};
  const deps={loadContext:async()=>state,verifySources:async()=>{},retrieveSources:async()=>({sources:[source],execution:{local:'completed',online:'not-requested'},errors:[]}),repository:{reserveAutomationCall:async(r,c)=>{saves.push(structuredClone(c));},saveAutomationCheckpoint:async(r,c)=>{saves.push(structuredClone(c));},finishAutomationStage:async(r,result,next)=>{outcome=next;run.steps[r.stage]=result;}},generate:async input=>{calls.push(input);return {output:input.outputSchema.name==='research_automation_queries_v1'?{queries:['coupling alcohol partners']}:{...stageOutput},usage:{input_tokens:100,output_tokens:100},modelRef:'fixture-no-network'};}};
  return {run,deps,state,saves,calls,outcome:()=>outcome};
}

test('automation validates budgets, quotes, and distinct usable structures',()=>{
  assert.throws(()=>automationSettings({targetYield:101}));assert.throws(()=>automationSettings({maxCalls:50}));
  const evidence=bindAutomationEvidence([{basis:'literature',evidence:[{sourceId:'S1',quote:source.text},{sourceId:'fake',quote:source.text}]}],[source]);
  assert.equal(evidence[0].basis,'proposal');assert.equal(evidence[0].evidence.length,1);
  const c={canonicalSmiles:'CCO',disposition:'candidate',verification:{structure:'parsed'}};
  assert.equal(countAutomationCandidates([c,c,{...c,canonicalSmiles:'CCC',disposition:'excluded'}]),1);
  assert.equal(automationOutcome('substrates',{candidates:Array(10).fill(c)},automationSettings()).status,'awaiting-input');
});

test('three stages progress, wait for measurements, resume explicitly and preserve all substrate records',async()=>{
  const f=fixture();
  const first=await executeAutomationStage(f.run,f.deps);assert.equal(f.outcome().stage,'conditions');assert.equal(first.conditions[0].basis,'proposal');
  f.run.stage='conditions';f.run.checkpoint={};
  const second=await executeAutomationStage(f.run,f.deps);assert.equal(second.optimization,null);assert.equal(f.outcome().status,'awaiting-results');assert.equal(second.adoptedCondition,undefined);
  f.run.feedback=[{id:'F1',stage:'conditions',adoptCondition:'Researcher known condition: ethanol, 25 °C',text:''}];f.run.revision++;
  const confirmed=await executeAutomationStage(f.run,f.deps);assert.equal(confirmed.adoptedCondition.basis,'researcher-confirmed');assert.equal(f.outcome().stage,'substrates');
  f.run.stage='substrates';f.run.checkpoint={};
  const originals=['CO','CCO','CCCO','CCCCO','CCCCCO','CCCCCCO','CCCCCCCO','CCCCCCCCO','CCCCCCCCCO','CCCCCCCCCCO'];let batch=0;
  const generate=f.deps.generate;f.deps.generate=async input=>input.outputSchema.name==='automation_substrates_v1'?{output:{summary:'Untested candidates',gaps:[],candidates:(batch++===0?[...originals.slice(0,8),'OCC','SCCO']:originals.slice(8)).map(draft)}}:generate(input);
  const result=await executeAutomationStage(f.run,f.deps);
  assert.equal(result.eligibleCount,10);assert.equal(result.candidates.length,12);assert.ok(result.candidates.some(c=>c.disposition==='duplicate'));assert.ok(result.candidates.some(c=>c.disposition==='excluded'));assert.equal(f.outcome().status,'completed');assert.equal(result.conditionBasis.basis,'researcher-confirmed');
  const inflight=f.saves.find(c=>c.inflight==='stage');assert.ok(inflight);assert.ok(result.modelCalls.length>=1);
  assert.ok(f.calls.every(c=>c.context.responseLanguage==='en'));
});

test('shortfall is retained and capped at three candidate batches; invented transfer IDs discarded',async()=>{
  const f=fixture('substrates',{steps:{'reaction-types':stageOutput,conditions:{adoptedCondition:{basis:'provisional-not-optimized'}}}});
  let batches=0;const gen=f.deps.generate;
  f.deps.generate=async i=>i.outputSchema.name==='automation_substrates_v1'?(batches++,{output:{summary:'One candidate',gaps:[],candidates:[{...draft('CCO',1),transfer:[{experienceId:'invented',applicability:'Claim',differences:'None'}]}]}}):gen(i);
  const output=await executeAutomationStage(f.run,f.deps);assert.equal(batches,3);assert.equal(output.candidates.length,3);assert.equal(output.eligibleCount,1);assert.deepEqual(output.candidates[0].transfer,[]);assert.equal(f.outcome().gate.kind,'candidate-shortfall');
});

test('changed brief/source inputs stop before model calls and cached calls are not repeated',async()=>{
  const f=fixture();f.state.brief={...brief,fields:{objective:{value:'Different goal'}}};
  await assert.rejects(executeAutomationStage(f.run,f.deps),e=>e.code==='BRIEF_CHANGED');assert.equal(f.calls.length,0);
  const g=fixture();await executeAutomationStage(g.run,g.deps);g.run.checkpoint=g.saves.at(-1);const n=g.calls.length;await executeAutomationStage(g.run,g.deps);assert.equal(g.calls.length,n);
  g.state.materials.documents='changed';await assert.rejects(executeAutomationStage(g.run,g.deps),e=>e.code==='INPUT_CHANGED');
});

test('explicit provisional continuation is labelled; output cannot adopt conditions itself',async()=>{
  const f=fixture('conditions',{steps:{'reaction-types':stageOutput},feedback:[{id:'F1',stage:'conditions',provisional:true,text:'Explore as a hypothesis'}]});
  const output=await executeAutomationStage(f.run,f.deps);assert.equal(output.adoptedCondition.basis,'provisional-not-optimized');assert.equal(f.outcome().stage,'substrates');
});

test('reports escape content, neutralize spreadsheet formulas, retain archived/rejected candidates and source references',()=>{
  const run=fixture().run;run.status='completed';run.brief=brief;run.history=[{id:1,event:'stage-revised',detail:{result:{candidates:[{id:'OLD',name:'Old excluded',disposition:'excluded'}]}}}];run.steps.substrates={candidates:[{id:'NEW',name:'=HYPERLINK("bad")',rationale:'<script>alert(1)</script>',canonicalSmiles:'CCO',disposition:'candidate',verification:{structure:'parsed'},evidence:[{source:{title:'Bad link',url:'javascript:alert(1)'},quote:'Quoted text'}]}]};
  assert.equal(automationCandidateArchive(run).length,2);const html=exportAutomation(run,'html').body;assert.ok(!html.includes('<script>'));assert.ok(!html.includes('href="javascript'));assert.match(html,/Old excluded/);assert.match(exportAutomation(run,'csv').body,/'=HYPERLINK/);assert.equal(JSON.parse(exportAutomation(run,'json').body).candidateArchive.length,2);
});

test('links-only online discovery does not acquire or ingest PDFs',async()=>{
  let acquired=false;
  const out=await retrieveSubstrateSources({run:{projectId:'P1',contract:{documentIds:null,language:'en',sourceScope:'online',acquisitionMode:'links-only'}}},['public chemistry query'],null,{
    retrieve:async()=>[],pageFallback:async()=>[],capabilityStatus:async()=>({onlineLiterature:{providers:[{id:'crossref',configured:true}]}}),
    scholarAdapter:{search:async()=>({candidates:[{title:'Open paper',language:'en',doi:'10.1000/fixture',abstractText:'An abstract',access:{status:'open',pdfUrl:'https://example.org/paper.pdf'}}]})},
    acquisitionAdapter:{acquire:async()=>{acquired=true;throw new Error('Must not download');}}
  });assert.equal(acquired,false);assert.equal(out.sources.length,1);assert.equal(out.execution.online,'completed');
});

test('condition stage runs the real optimizer on exact cohorts and adopts only a measured target',async()=>{
  const {digest}=await import('../src/services/mcp-policy.mjs');
  const {optimizationCatalogue}=await import('../src/services/bayesian-optimization.mjs');
  const rows=[20,45,60].map((value,i)=>({schemaVersion:'chemistry-final-v1',recordId:`r${i}`,identity:`fixture:p1:r${i}`,experimentId:`E${i}`,sourceFile:'synthetic.xlsx',sourceHash:'synthetic',sourceSheet:'Conditions',sourceRow:i+2,yieldCell:`B${i+2}`,section:'conditions',plate:'P1',yieldStatus:'recorded',yieldPercent:value,yieldRaw:String(value),yieldMethod:'NMR',substrate1Raw:'C=C',substrate1Smiles:'C=C',substrate2Raw:'CCO',substrate2Smiles:'CCO',solvent:['ethanol','methanol','water'][i],temperature:25}));
  const dataset={id:'DATA-test',name:'Synthetic conditions',data:rows,sha256:digest(rows),provenance:{kind:'experimental-results'}};
  const group=optimizationCatalogue(dataset).groups[0];
  const f=fixture('conditions',{steps:{'reaction-types':stageOutput},settings:automationSettings({language:'en',targetYield:55})});f.state.datasets=[dataset];
  const gen=f.deps.generate;f.deps.generate=async i=>i.outputSchema.name==='research_automation_stage_v1'?{output:{...stageOutput,optimization:{datasetId:dataset.id,groupId:group.id,candidates:[{id:'proposed-acetonitrile',values:[{factor:'solvent',value:'acetonitrile'}]}]}}}:gen(i);
  const result=await executeAutomationStage(f.run,f.deps);
  assert.equal(result.optimization.mode,'recommend');assert.equal(result.optimization.recommendations.length,1);assert.equal(result.optimization.recommendations[0].id,'proposed-acetonitrile');assert.ok(Number.isFinite(result.optimization.recommendations[0].predictedMean));assert.equal(result.adoptedCondition.basis,'measured-target-met');assert.equal(result.adoptedCondition.record.value,60);assert.equal(result.adoptedCondition.record.id,'r2');assert.equal(f.outcome().stage,'substrates');
  const wrong=fixture('conditions',{steps:{'reaction-types':{...stageOutput,fixedComponents:['CC','CO']}},settings:automationSettings({language:'en',targetYield:1})});wrong.state.datasets=[dataset];wrong.deps.generate=f.deps.generate;wrong.deps.optimize=async()=>{assert.fail('Mismatched reactants must never reach optimizer');};
  const blocked=await executeAutomationStage(wrong.run,wrong.deps);assert.equal(blocked.optimization,null);assert.equal(blocked.adoptedCondition,undefined);assert.equal(wrong.outcome().status,'awaiting-results');
  const multi=fixture('conditions',{steps:{'reaction-types':stageOutput},settings:automationSettings({language:'en',targetYield:55})});
  const otherRows=rows.map(r=>({...r,recordId:r.recordId+'b',identity:r.identity+'b',plate:'P2'}));
  const two={...dataset,data:[...rows,...otherRows],sha256:digest([...rows,...otherRows])};multi.state.datasets=[two];multi.deps.generate=f.deps.generate;multi.deps.optimize=async()=>{assert.fail('Ambiguous cohort must be confirmed first');};
  const ambiguous=await executeAutomationStage(multi.run,multi.deps);assert.equal(ambiguous.cohortOptions.length,2);assert.equal(ambiguous.adoptedCondition,undefined);assert.equal(multi.outcome().status,'awaiting-input');
});

test('duplicate drafts in a single batch retain separate record IDs, even when names and structures match',async()=>{
  const f=fixture('substrates',{steps:{'reaction-types':stageOutput,conditions:{adoptedCondition:{basis:'provisional-not-optimized'}}}});const gen=f.deps.generate;
  f.deps.generate=async i=>i.outputSchema.name==='automation_substrates_v1'?{output:{summary:'Duplicates are retained',gaps:[],candidates:[draft('CCO',1),draft('CCO',1)]}}:gen(i);
  const result=await executeAutomationStage(f.run,f.deps);assert.equal(result.candidates.length,6);assert.equal(new Set(result.candidates.map(c=>c.id)).size,6);assert.equal(result.eligibleCount,1);
});

test('an explicitly empty document scope is not a full-text retrieval failure',async()=>{
 const {retrieveSubstrateSources}=await import('../src/services/substrate-exploration-service.mjs');
 const result=await retrieveSubstrateSources({run:{projectId:'P',contract:{documentIds:[],language:'en',sourceScope:'project'}}},['nitrogen transfer'],undefined,{retrieve:async()=>{throw new Error('must not retrieve');}});
 assert.equal(result.execution.local,'no-documents');assert.deepEqual(result.errors,[]);
});

test('supplied reference identities reach reaction selection and empty optimization requests never appear as computed results',async()=>{
 const requiredCandidates=[{id:'R1',name:'Ethanol',smiles:'CCO',source:'Researcher table',coReactants:['C=C']}];
 const f=fixture('reaction-types',{settings:automationSettings({language:'en',requiredCandidates})});
 const result=await executeAutomationStage(f.run,f.deps);
 assert.equal(f.calls[0].context.referencePanel[0].smiles,'CCO');assert.equal(result.optimization,null);
 f.run.steps['reaction-types']={...result,optimization:{datasetId:'',groupId:'',candidates:[]}};
 assert.doesNotMatch(exportAutomation(f.run,'html').body,/Computed optimization recommendations/);
 assert.ok(exportAutomation(f.run,'markdown').body.includes('\n\n'));
});

test('targeted reference reassessment preserves unselected candidates and reviews only the clarified identities',async()=>{
 const references=Array.from({length:14},(_,i)=>({id:`R${i}`,name:`Reference ${i}`,smiles:'C'.repeat(i+1)+'O',source:'Supplied table',coReactants:['C=C']}));
 const old=references.map((r,i)=>({id:`old-${i}`,name:r.name,canonicalSmiles:r.smiles,disposition:'candidate',verification:{structure:'parsed'},reference:{...r,reviewed:true},transfer:[]}));
 const base={candidates:old,summary:'Original review',queries:['alcohol chemistry'],sources:[source],execution:{local:'completed'}};
 const f=fixture('substrates',{settings:automationSettings({language:'en',requiredCandidates:references}),steps:{'reaction-types':stageOutput,conditions:{adoptedCondition:{basis:'researcher-confirmed',description:'Fixture'}}},checkpoint:{referenceReviewBase:base,referenceReviewIds:['R0']}});
 f.deps.generate=async args=>{f.calls.push(args);assert.equal(args.context.requiredCandidates.length,1);return {output:{summary:'Reviewed the clarified context',gaps:[],candidates:[draft('CO',0)]}};};
 const result=await executeAutomationStage(f.run,f.deps);
 assert.equal(f.calls.length,1);assert.equal(result.candidates.length,14);assert.equal(result.referenceCoverage.reviewed,14);assert.equal(result.candidates[1].id,'old-1');assert.notEqual(result.candidates[0].id,'old-0');assert.equal(f.outcome().status,'completed');
});

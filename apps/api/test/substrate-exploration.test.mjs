import test from 'node:test';
import assert from 'node:assert/strict';
import {SUBSTRATE_CATEGORIES,normalizeExplorationRequest,prepareSubstrateCandidates,assessCoverage,categoryInputHash,substrateDiagnosticText,digest} from '../src/services/substrate-exploration-policy.mjs';
import {executeSubstrateTask,handleSubstrateRequest,retrieveSubstrateSources,substrateReport} from '../src/services/substrate-exploration-service.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {moleculeScaffoldSignature} from '@auto-r/chemistry';

const acids=SUBSTRATE_CATEGORIES.find(c=>c.id==='acids');
const request={action:'start',intentQuote:'帮我找第三组分',goal:'探索三组分反应的第三组分',fixedComponents:['已知烯烃 A','固定自由基前体 B'],variableComponent:'第三组分',transformation:'加成后捕获',componentCount:3,categories:[acids],excludedCategories:[],constraints:[],excludedElements:[],sourceScope:'project',output:'具体分子、结构及依据',missingEssentials:[],targetPerCategory:5,repairRounds:2,affectedCategories:[]};
const contract=normalizeExplorationRequest(request,{message:request.intentQuote}).contract;
const source={id:'S1',title:'Fixture paper',kind:'abstract',text:'Acetic acid was considered as a potential reaction partner, without experimental confirmation.',url:'https://example.org/paper'};
const draft=(name,smiles,extra={})=>({name,smiles,rationale:'Hypothesis for the stated reaction',reactionSites:['carboxyl O'],uncertainty:['Not experimentally verified'],scopeFit:'fits',scopeReason:'Potential capture partner',evidence:[{sourceId:'S1',quote:source.text,relation:'analogous',useClaim:'Potential partner only'}],...extra});

test('scope preserves components, project-only restriction and local category changes',()=>{
 const normalized=normalizeExplorationRequest({...request,sourceScope:'online'},{message:request.intentQuote,onlineAllowed:false,documentIds:['D1']});
 assert.equal(normalized.contract.sourceScope,'project');assert.deepEqual(normalized.contract.documentIds,['D1']);
 assert.deepEqual(normalized.contract.fixedComponents,request.fixedComponents);
 assert.ok(normalizeExplorationRequest({...request,fixedComponents:['A']},{message:request.intentQuote}).contract.missingEssentials.length);
 assert.throws(()=>normalizeExplorationRequest(request,{message:'为什么这样选择条件'}),/原话/);
 const refined=normalizeExplorationRequest({...request,action:'refine',categories:[acids],affectedCategories:['acids']},{message:request.intentQuote});
 assert.deepEqual(refined.affectedCategories,['acids']);
 assert.equal(categoryInputHash(contract,acids),categoryInputHash({...contract,categories:[acids],excludedCategories:['sulfur']},acids));
 assert.notEqual(categoryInputHash(contract,acids),categoryInputHash({...contract,fixedComponents:['different']},acids));
});

test('standalone candidates deduplicate identities without losing stereo, exclude wrong classes/elements and reject fabricated quotes',async()=>{
 const records=await prepareSubstrateCandidates([
  draft('Acetic acid','CC(=O)O'),draft('Same acid','OC(C)=O'),draft('Alcohol','CCO'),draft('Sulfur acid','SCCC(=O)O'),
  draft('Lactic acid R','C[C@H](O)C(=O)O'),draft('Lactic acid S','C[C@@H](O)C(=O)O'),
  draft('Unnamed class','*C(=O)O'),draft('Invalid','not a smiles'),draft('Missing structure',''),
  draft('Benzoic acid','O=C(O)c1ccccc1',{evidence:[{sourceId:'S999',quote:source.text,relation:'direct'}]}),
 ],[source],{...contract,excludedElements:['S']},acids);
 assert.equal(records[0].identityKey,records[1].identityKey);assert.notEqual(records[4].identityKey,records[5].identityKey);
 assert.ok(records[0].svg.includes('<svg'));assert.equal(records[0].verification.nameStructure,'known-name-match');assert.equal(records[0].verification.experiment,'not-tested');
 assert.equal(records[2].disposition,'excluded');assert.equal(records[3].disposition,'excluded');
 assert.ok(records.slice(6,9).every(c=>c.verification.structure==='invalid'));assert.equal(records[9].evidence.length,0);
 const coverage=assessCoverage(records,contract);assert.equal(coverage.uniqueMolecules,4);assert.ok(coverage.gaps.some(g=>g.includes('缺少可解析')));
});

test('ring-core grouping ignores substituents while acyclic families remain distinct',async()=>{
 const [phenol,benzoic,cyclohexyl,ethanol,propane]=await Promise.all(['Oc1ccccc1','O=C(O)c1ccccc1','C1CCCCC1','CCO','CCC'].map(moleculeScaffoldSignature));
 assert.deepEqual(phenol.signature,benzoic.signature);assert.notDeepEqual(phenol.signature,cyclohexyl.signature);
 assert.notDeepEqual(ethanol.signature,propane.signature);assert.ok(ethanol.label.includes('无环'));
});
test('known name/structure mismatches are isolated rather than presented as validated molecules',async()=>{
 const [candidate]=await prepareSubstrateCandidates([draft('benzoic acid','CC(=O)O')],[source],contract,acids);
 assert.equal(candidate.verification.nameStructure,'mismatch');assert.equal(candidate.disposition,'excluded');
});
test('element exclusions also cover aromatic sulfur and charged sulfur',async()=>{
 const records=await prepareSubstrateCandidates([draft('Thiophene acid','O=C(O)c1cccs1'),draft('Sulfonium acid','C[S+](C)CCC(=O)O')],[],{...contract,excludedElements:['S']},acids);
 assert.ok(records.every(c=>c.disposition==='excluded'&&c.exclusionReasons.includes('含已排除元素 S')));
});

function taskHarness(){
 const task={id:'T',run_id:'R',lease_token:'L',category:acids,round:0,checkpoint:{},result:{},run:{id:'R',projectId:'P',contract}};
 const state={saved:[],checkpoints:[],reservations:0,completed:[]};
 const repository={taskCandidates:async()=>structuredClone(state.saved),reserveSubstrateCall:async()=>{state.reservations++;return true;},finishSubstrateCall:async(t,c)=>{task.checkpoint=structuredClone(c);},saveSubstrateCheckpoint:async(t,c)=>{task.checkpoint=structuredClone(c);state.checkpoints.push(c);},completeSubstrateRound:async(t,records,result,checkpoint,options)=>{state.saved=records;state.completed.push({records,result,checkpoint,options});}};
 return {task,state,repository};
}
test('category checkpoint resumes without repeating retrieval or successful model calls',async()=>{
 const h=taskHarness();let calls=0,reads=0,breakOnce=true;
 const deps={repository:h.repository,verifySources:async()=>{},retrieveSources:async()=>{reads++;return {sources:[source],errors:[],execution:{local:'completed',online:'not-requested'}};},generate:async({outputSchema})=>{calls++;if(outputSchema.name.includes('queries'))return {output:{queries:['acid capture evidence'],focus:'acids'}};if(breakOnce){breakOnce=false;throw new Error('provider unavailable');}return {output:{summary:'One candidate; more evidence needed.',candidates:[draft('Acetic acid','CC(=O)O')],gaps:[]}};}};
 await assert.rejects(executeSubstrateTask(h.task,deps),/provider unavailable/);
 assert.ok(h.task.checkpoint.plan);assert.ok(h.task.checkpoint.retrieval);
 await executeSubstrateTask(h.task,deps);
 assert.equal(calls,3);assert.equal(reads,1);assert.equal(h.state.completed[0].options.repair,true);
 assert.equal(h.state.completed[0].result.coverage.uniqueMolecules,1);
});
test('tool failure is not no-evidence and budget pause does not fabricate candidates',async()=>{
 const h=taskHarness();
 await executeSubstrateTask(h.task,{repository:h.repository,verifySources:async()=>{},retrieveSources:async()=>({sources:[],errors:['offline'],execution:{local:'failed',online:'failed'}}),generate:async({outputSchema})=>({output:outputSchema.name.includes('queries')?{queries:['acids trapping'],focus:'acids'}:{summary:'No evidence retrieved.',candidates:[],gaps:[]}})});
 assert.equal(h.state.completed[0].result.coverage.status,'tool-failure');assert.equal(h.state.completed[0].options.repair,false);
 const other=taskHarness();await assert.rejects(executeSubstrateTask(other.task,{repository:{...other.repository,reserveSubstrateCall:async()=>false},generate:async()=>assert.fail('No model call allowed')}),e=>e.code==='SUBSTRATE_BUDGET');assert.equal(other.state.completed.length,0);
});
test('local-only category work never calls online services, even with no hits',async()=>{
 const h=taskHarness(),result=await retrieveSubstrateSources(h.task,['carboxylic acids'],null,{retrieve:async(p,input)=>{assert.equal(p,'P');assert.equal(input.documentIds,null);return {rows:[],retrievalTrace:{completed:true}};},pageFallback:async()=>[],capabilityStatus:async()=>assert.fail('No network allowed')});
 assert.equal(result.execution.online,'not-requested');assert.equal(result.sources.length,0);assert.equal(result.execution.local,'completed');
});
test('clarification does not enqueue a guessed fixed component',async()=>{
 const result=await handleSubstrateRequest({id:'J',projectId:'P',message:request.intentQuote},{...request,fixedComponents:[]},{repository:{createSubstrateExploration:async()=>assert.fail('Must clarify first')}});
 assert.equal(result.kind,'answer');assert.match(result.answer,/固定|组分/);
});

const chatJob={id:'J',projectId:'P',sequence:2,sessionId:'S',message:request.intentQuote,attachmentIds:[],purpose:'auto',onlineAllowed:false,language:'zh'};
function chatDeps(extra={}){return {loadState:async()=>({project:{name:'Test'},reactions:[],hypotheses:[],experimentResults:[]}),getChatState:async()=>({jobs:[],files:[],documents:[],legacyMessages:[],intake:{version:1,mode:'paused',fields:{objects:{value:'已知烯烃 A；固定自由基前体 B'},question:{value:'三组分加成捕获'}}}}),fileInputs:async()=>({images:[],documents:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),progress:async()=>{},...extra};}
test('short and detailed exploration requests route to the same concrete contract; focused answers do not start work',async()=>{
 const short=request.intentQuote,long='固定已知烯烃 A 和自由基前体 B，帮我找第三组分，按羧酸类别给出具体分子、结构、依据';
 const received=[];
 for(const message of [short,long]){
  const result=await executeChatWorkflow({...chatJob,message},chatDeps({generate:async({context})=>{assert.ok(context.projectBrief.objects);assert.ok(context.substrateInstructions.includes('focused ordinary answer'));return {output:{intent:'research',intentQuote:message,retrievalScope:'project',substrateExploration:{...request,intentQuote:message},paperScope:{mode:'all',documentIds:[],excludeDocumentIds:[],scopeQuote:''}}};},handleSubstrateRequest:async(job,request,options)=>{received.push(normalizeExplorationRequest(request,{message:job.message,documentIds:options.documentIds}).contract);return {kind:'substrate-exploration',substrateExplorationId:'R',answer:'已安排',citations:[],warnings:[]};}}));assert.equal(result.substrateExplorationId,'R');
 }
 assert.deepEqual(received[0],received[1]);
 const direct=await executeChatWorkflow({...chatJob,message:'为什么这样选择溶剂？'},chatDeps({handleSubstrateRequest:async()=>assert.fail('Ordinary question'),generate:async()=>({output:{intent:'answer',intentQuote:'为什么这样选择溶剂？',retrievalScope:'none',answer:'取决于溶解性和机理，当前依据不足。',queries:[],fileIds:[],researchNotes:'',substrateExploration:null}})}));assert.equal(direct.substrateExplorationId,undefined);
});
test('selected molecule grounds a focused follow-up, while local refinement retains a previous paper subset',async()=>{
 let seen=false;
 await executeChatWorkflow({...chatJob,message:'这个可以吗',selectedSubstrateId:'M'},chatDeps({selectedSubstrate:async(p,id)=>{assert.equal(id,'M');return {id,name:'Acetic acid',smiles:'CC(=O)O',evidence:[],verification:{experiment:'not-tested'}};},generate:async({context})=>{seen=true;assert.equal(context.selectedSubstrate.smiles,'CC(=O)O');return {output:{intent:'answer',intentQuote:'这个可以吗',retrievalScope:'none',answer:'这是待验证的乙酸候选。',queries:[],fileIds:[],researchNotes:'',substrateExploration:null}};}}));assert.equal(seen,true);
 await executeChatWorkflow({...chatJob,message:'羧酸再找一些'},chatDeps({substrateContext:async()=>({id:'R',version:1,contract:{...contract,documentIds:['D1']},tasks:[]}),generate:async()=>({output:{intent:'research',intentQuote:'羧酸再找一些',retrievalScope:'project',substrateExploration:{...request,action:'refine',intentQuote:'羧酸再找一些'},paperScope:{mode:'all',documentIds:[],excludeDocumentIds:[],scopeQuote:''}}}),handleSubstrateRequest:async(j,r,options)=>{assert.deepEqual(options.documentIds,['D1']);return {kind:'substrate-exploration',answer:'Continued',citations:[]};}}));
});
test('an explicit no-search instruction cannot be overridden by a proposed substrate workflow',async()=>{
 const message='先不要查找底物，只讨论原理';
 const result=await executeChatWorkflow({...chatJob,message},chatDeps({generate:async()=>({output:{intent:'research',intentQuote:message,retrievalScope:'project',substrateExploration:{...request,intentQuote:message}}}),handleSubstrateRequest:async()=>assert.fail('Do not enqueue denied research')}));
 assert.equal(result.substrateExplorationId,undefined);assert.match(result.answer,/未启动/);
});

const englishMessage='Using sulfonyl azides and alkenes as the two fixed reaction components, review related reported reactions and identify suitable third-component substrates for potentially new three-component transformations. Provide representative reactants, proposed major product structures, proposed reaction conditions, the chemical rationale and differences from existing literature. Use all imported documents in this project as the literature scope and retrieve relevant evidence without restricting the analysis to one paper. Respond entirely in English.';
const englishRequest={...request,intentQuote:englishMessage,goal:'Identify third components for sulfonyl azide–alkene transformations',fixedComponents:['sulfonyl azides','alkenes'],variableComponent:'third component',transformation:'three-component addition',categories:[],output:''};

test('the original English research request persists English categories before task creation and preserves legacy category hashes',async()=>{
 let saved;
 const response=await handleSubstrateRequest({id:'J-en',projectId:'P-en',message:englishMessage,language:'en'},englishRequest,{documentIds:['D1'],repository:{
  createSubstrateExploration:async(projectId,input)=>{assert.equal(projectId,'P-en');saved=input;return {id:'R-en',contract:input.contract};},
 }});
 assert.equal(response.substrateExplorationId,'R-en');
 assert.equal(saved.contract.language,'en');
 assert.deepEqual(saved.contract.categories.map(c=>c.id),SUBSTRATE_CATEGORIES.slice(0,7).map(c=>c.id));
 assert.deepEqual(saved.contract.fixedComponents,['sulfonyl azides','alkenes']);
 assert.deepEqual(saved.contract.documentIds,['D1']);
 assert.equal(saved.contract.categories.find(c=>c.id==='alcohols').name,'Alcohols and phenols');
 assert.equal(saved.contract.categories.find(c=>c.id==='acids').name,'Carboxylic acids');
 assert.doesNotMatch(JSON.stringify(saved.contract),/\p{Script=Han}/u);
 const {categories,excludedCategories,missingEssentials,output,targetPerCategory,repairRounds,...scope}=saved.contract;
 const englishAcids=saved.contract.categories.find(c=>c.id==='acids');
 assert.equal(categoryInputHash(saved.contract,englishAcids),digest({scope,category:acids}),'Changing a known display label preserves the old stored hash');
 assert.notEqual(categoryInputHash(saved.contract,englishAcids),categoryInputHash({...saved.contract,fixedComponents:['other precursor','alkenes']},englishAcids));
 const zh=normalizeExplorationRequest(request,{message:request.intentQuote,language:'zh'}).contract;
 assert.equal(zh.categories[0].name,'羧酸');
 const revised=normalizeExplorationRequest({...englishRequest,action:'refine',categories:[acids]},{message:englishMessage,previous:{id:'R-en',contract:saved.contract}});
 assert.equal(revised.contract.language,'en','The scope-edit route inherits the saved contract language');
 assert.equal(revised.contract.categories[0].name,'Carboxylic acids');
});

test('English category workers retain uncertain candidates with English diagnostics and export an English report',async()=>{
 const h=taskHarness();
 const englishContract=normalizeExplorationRequest({...englishRequest,categories:[acids]},{message:englishMessage,language:'en'}).contract;
 // Saved English tasks from before the fix can still carry the Chinese category label.
 h.task.run.contract={...englishContract,categories:[acids]};
 h.task.category=acids;
 await executeSubstrateTask(h.task,{repository:h.repository,verifySources:async()=>{},retrieveSources:async()=>({sources:[source],errors:[],execution:{local:'completed',online:'not-requested'}}),generate:async({context,outputSchema})=>{
  assert.equal(context.contract.language,'en');
  assert.equal(context.category.name,'Carboxylic acids');
  assert.equal(context.contract.categories[0].name,'Carboxylic acids');
  return {output:outputSchema.name.includes('queries')?{queries:['sulfonyl azide alkene carboxylic acid trapping'],focus:'carboxylic acids'}:{summary:'One molecule retained for review; applicability remains unresolved.',candidates:[draft('Acetic acid','CC(=O)O',{scopeFit:'uncertain'})],gaps:[]}};
 }});
 const {records,result}=h.state.completed[0];
 assert.equal(records.length,1);
 assert.equal(records[0].verification.structure,'parsed');
 assert.equal(records[0].disposition,'excluded');
 assert.match(records[0].exclusionReasons[0],/Applicability/);
 assert.equal(result.coverage.uniqueMolecules,0,'Language changes must not relax eligibility rules');
 assert.doesNotMatch(JSON.stringify({result,record:records[0]}),/\p{Script=Han}/u);
 const report=substrateReport({version:1,status:'completed',contract:englishContract,tasks:[{id:'T',category:acids,state:'insufficient',result}],candidates:records.map(c=>({...c,id:'M',taskId:'T'}))});
 assert.match(report,/## Carboxylic acids/);
 assert.match(report,/eligible unique candidates: 0/);
 assert.match(report,/Acetic acid.*Excluded/);
 assert.match(report,/Exclusion reasons: Applicability/);
 assert.match(report,/Evidence \(analogous, applicability unreviewed\)/);
 assert.doesNotMatch(report,/\p{Script=Han}/u);
});

test('English clarifications and retrieval failures do not fall back to Chinese',async()=>{
 const response=await handleSubstrateRequest({id:'J-en',projectId:'P-en',message:englishMessage,language:'en'},{...englishRequest,fixedComponents:[]},{repository:{createSubstrateExploration:async()=>assert.fail('Missing components must not enqueue work')}});
 assert.equal(response.scopeClarification,true);assert.match(response.answer,/identify the fixed components/);assert.doesNotMatch(response.answer,/\p{Script=Han}/u);
 assert.throws(()=>normalizeExplorationRequest(englishRequest,{message:'Different message',language:'en'}),/latest message/);
 const h=taskHarness();h.task.run.contract={...contract,language:'en',sourceScope:'online'};
 const retrieval=await retrieveSubstrateSources(h.task,['carboxylic acids'],null,{retrieve:async()=>({rows:[],retrievalTrace:{completed:false}}),capabilityStatus:async()=>({onlineLiterature:{providers:[]}})});
 assert.equal(retrieval.execution.local,'failed');assert.equal(retrieval.execution.online,'failed');
 assert.deepEqual(retrieval.errors,['Project full-text retrieval failed','Online literature retrieval failed']);
 const coverage=assessCoverage([],h.task.run.contract,{toolErrors:retrieval.errors});
 assert.equal(coverage.status,'tool-failure');assert.doesNotMatch(JSON.stringify(coverage),/\p{Script=Han}/u);
 await assert.rejects(executeSubstrateTask(h.task,{repository:{...h.repository,reserveSubstrateCall:async()=>false},generate:async()=>assert.fail('Budget prevents model calls')}),e=>e.code==='SUBSTRATE_BUDGET'&&/Progress is saved/.test(e.message));
});

test('reporting older English runs translates system diagnostics without modifying records or source quotations',()=>{
 const run={version:1,status:'completed',contract:normalizeExplorationRequest(englishRequest,{message:englishMessage,language:'en'}).contract,
  tasks:[{id:'T',category:acids,state:'insufficient',result:{summary:'Applicability remains unresolved.',coverage:{uniqueMolecules:0,scaffoldGroups:0,gaps:['具体有效候选 0/5；数量目标不是凑数配额','已隔离偏离范围或结构类别不符的候选','工具未完成：项目原文检索失败']}}}],
  candidates:[{id:'M',taskId:'T',name:'Acetic acid',canonicalSmiles:'CC(=O)O',disposition:'excluded',rationale:'An untested possibility.',exclusionReasons:['与固定组分或目标的适用关系待核实'],evidence:[{relation:'analogous',quote:'原文引文不得翻译',source:{title:'Source passage'}}]}]};
 const before=structuredClone(run),report=substrateReport(run);
 assert.match(report,/Eligible concrete candidates: 0\/5/);
 assert.match(report,/Exclusion reasons: Applicability/);
 assert.match(report,/Tool did not complete: Project full-text retrieval failed/);
 assert.ok(report.includes('“原文引文不得翻译”'));
 assert.doesNotMatch(report.replace('原文引文不得翻译',''),/\p{Script=Han}/u);
 assert.deepEqual(run,before);
 assert.equal(substrateDiagnosticText('研究者自定义解释','en'),'研究者自定义解释');
});

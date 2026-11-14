import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSchemeRequest,schemeContext,selectSchemeCandidates,prepareSchemeHypotheses,prepareSchemeDesign,prepareScreeningRows,schemeTargetKey,checkSchemeConstraint} from '../src/services/research-scheme-policy.mjs';
import {executeResearchScheme,handleSchemeRequest} from '../src/services/research-scheme-service.mjs';
import {schemeReport,schemeReportHtml} from '../src/services/research-scheme-report.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {executeSubstrateTask} from '../src/services/substrate-exploration-service.mjs';
import {contract,source,candidate,request,hypothesisDraft,reasoningOutput,frameOutput,screeningRow,harness} from './fixtures/research-scheme-fixtures.mjs';

test('candidate selection preserves cross-class evidence, excludes invalids and validates short references',()=>{
 const rows=selectSchemeCandidates([candidate,{...candidate,categoryId:'other'}, {...candidate,id:'M2',disposition:'excluded'}]);
 assert.equal(rows.length,1);assert.deepEqual(rows[0].categoryIds,['acids','other']);
 assert.throws(()=>selectSchemeCandidates(rows,['FOREIGN']),/所选分子/);
 const context=schemeContext(null,{candidates:rows});
 const normalized=normalizeSchemeRequest({...request,candidateRefs:['C1'],intentQuote:'设计方案'},{message:'设计方案',context});
 assert.deepEqual(normalized.selectedIds,['M1']);assert.equal(normalized.screeningCount,7);
 assert.throws(()=>normalizeSchemeRequest({...request,intentQuote:'never said'},{message:'为什么选这个溶剂'}),/原话/);
 assert.notEqual(schemeTargetKey(contract),schemeTargetKey({...contract,fixedComponents:['changed']}));
});
test('hypothesis revision separates facts from interpretation, retains branch history and respects explicit pauses',()=>{
 const first=prepareSchemeHypotheses(reasoningOutput,{sources:[source],candidates:[candidate],request,runId:'R1'});
 const old=first.hypotheses[0];assert.equal(old.experimentalStatus,'not-tested');assert.equal(first.lessons[0].factStatus,'quoted-report; attribution-unreviewed');
 const unsupported=prepareSchemeHypotheses(reasoningOutput,{sources:[],candidates:[candidate],request,runId:'R2'});
 assert.equal(unsupported.lessons[0].fact,'');assert.ok(unsupported.lessons[0].interpretation);assert.equal(unsupported.hypotheses[0].basis,'unsupported-hypothesis');
 const changed=prepareSchemeHypotheses({...reasoningOutput,hypotheses:[{...hypothesisDraft,previousRef:'H1'}]},{sources:[source],candidates:[candidate],previous:[old],request:{...request,hypothesisRef:'H1',branchAction:'pause',focus:'暂缓这个方向'},runId:'R2'});
 assert.equal(changed.hypotheses[0].id,old.id);assert.equal(changed.hypotheses[0].revision,2);assert.equal(changed.hypotheses[0].state,'paused');assert.equal(changed.hypotheses[0].previousRunId,'R1');
 const reopened=prepareSchemeHypotheses({hypotheses:[],lessons:[],gaps:[]},{sources:[],candidates:[candidate],previous:changed.hypotheses,request:{...request,hypothesisRef:'H1',branchAction:'reopen'},runId:'R3'});
 assert.equal(reopened.hypotheses[0].state,'open');assert.equal(reopened.hypotheses[0].decision,'reassess');
});
test('screening provenance requires literal full-text/user values and preserves missing fields and constraints',()=>{
 const hypotheses=prepareSchemeHypotheses(reasoningOutput,{sources:[source],candidates:[candidate],request,runId:'R'}).hypotheses;
 const opts={sources:[source],candidates:[candidate],hypotheses,modelReactions:[{candidateId:'M1'}],contract,request};
 let [row]=prepareScreeningRows({rows:[screeningRow()]},opts);
 assert.equal(row.parameters.temperature.basis,'reported');assert.equal(row.parameters.concentration.basis,'transfer-proposal');assert.equal(row.parameters.time.basis,'unknown');assert.equal(row.approved,false);
 assert.ok(row.prerequisites.includes('明确时间'));assert.equal(row.constraintChecks.length,1);
 [row]=prepareScreeningRows({rows:[screeningRow()]},{...opts,sources:[{...source,kind:'abstract'}]});
 assert.equal(row.parameters.temperature.basis,'unknown');assert.equal(row.parameters.temperature.value,'');
 const forged=screeningRow();forged.parameters.find(p=>p.field==='temperature').value='90';
 [row]=prepareScreeningRows({rows:[forged]},opts);assert.equal(row.parameters.temperature.basis,'unknown');
 const specified=screeningRow();Object.assign(specified.parameters.find(p=>p.field==='temperature'),{value:'25',basis:'researcher',quote:'温度固定为 25 °C'});
 [row]=prepareScreeningRows({rows:[specified]},opts);assert.equal(row.parameters.temperature.basis,'researcher');
 [row]=prepareScreeningRows({rows:[specified]},{...opts,request:{...request,userContext:[]}});assert.equal(row.parameters.temperature.basis,'unknown');
});
test('product structures are checked against the selected molecule and preserve alternative hypotheses',async()=>{
 const hypotheses=prepareSchemeHypotheses(reasoningOutput,{sources:[source],candidates:[candidate],request,runId:'R'}).hypotheses;
 const result=await prepareSchemeDesign({...frameOutput,products:[...frameOutput.products,{...frameOutput.products[0],reactants:[{name:'methane',smiles:'C'}]}]},{candidates:[candidate],hypotheses,sources:[source],contract});
 assert.equal(result.products.length,2);assert.notEqual(result.products[0].id,result.products[1].id);assert.ok(result.products[0].product.svg);
 assert.equal(result.products[1].usable,false);assert.ok(result.products[1].warnings.some(w=>w.includes('未包含')));assert.equal(result.controls.length,1);
 const none=await prepareSchemeDesign(frameOutput,{candidates:[candidate],hypotheses:hypotheses.map(h=>({...h,state:'paused'})),sources:[source],contract});assert.equal(none.controls.length,0);
});
test('numeric temperature boundaries override an incorrect model constraint assessment',()=>{
 const check=checkSchemeConstraint('温度不超过 80 °C',{temperature:{value:'95',unit:'°C',basis:'transfer-proposal'}},{status:'satisfied',reason:'model claimed allowed'});
 assert.equal(check.status,'conflict');assert.equal(check.authority,'numeric-bound-check');
 assert.equal(checkSchemeConstraint('temperature at most 80 °C',{temperature:{value:'room temperature',unit:'',basis:'transfer-proposal'}}).status,'unknown');
});
test('full scheme runs in bounded stages, saves seven rows and resumes without repeating successful model calls',async()=>{
 const h=harness();let fail=true;
 const generate=async args=>{if(args.metadata.stage==='screening-3'&&fail){fail=false;throw new Error('capacity');}return h.generate(args);};
 await assert.rejects(executeResearchScheme(h.task,{...h.deps,generate}),/capacity/);
 assert.ok(h.task.checkpoint['screening-0']);assert.equal(h.state.reads,1);const before=h.state.calls;
 const result=await executeResearchScheme(h.task,{...h.deps,generate});
 assert.equal(h.state.calls-before,2);assert.equal(h.state.reads,1);assert.equal(result.screenings.length,7);assert.equal(result.controls.length,1);assert.equal(result.approved,false);
 assert.equal(new Set(result.screenings.map(s=>s.conditionKey)).size,7);assert.ok(result.gaps.some(g=>g.includes('尚不能直接执行')));
 const run={...h.task,result,status:'completed',stage:'complete',scopeCurrent:true};
 const md=schemeReport(run),html=schemeReportHtml(run);
 assert.match(md,/机理对照/);assert.match(md,/用户指定|文献报道/);assert.ok(!md.includes(request.userContext[0]),'Intermediate question is not replayed in report prose');
 assert.match(html,/data:image\/svg\+xml/);assert.ok(!html.includes('<script'));
});
test('budget, no-candidate and hypothesis-only requests do not generate unrequested chemistry',async()=>{
 const h=harness();await assert.rejects(executeResearchScheme(h.task,{...h.deps,repository:{...h.repository,reserveSchemeCall:async()=>false},generate:async()=>assert.fail('budget')}),e=>e.code==='SCHEME_BUDGET');
 h.input.candidates=[];const empty=await executeResearchScheme(h.task,{...h.deps,generate:async()=>assert.fail('No candidates')});assert.equal(empty.screenings.length,0);
 const other=harness();other.task.request.mode='hypotheses';const result=await executeResearchScheme(other.task,other.deps);assert.equal(result.screenings.length,0);assert.equal(other.state.calls,2);
});
test('source change invalidates cached generated stages before they can be reused',async()=>{
 const h=harness();await executeResearchScheme(h.task,h.deps);
 h.task.checkpoint.retrieval.sources[0].text='Changed source text, not the previous methods.';
 await assert.rejects(executeResearchScheme(h.task,h.deps),e=>e.code==='PAPER_SOURCE_CHANGED');
});
test('a local revision carries prior condition values, references and provenance without replaying chat history',async()=>{
 const first=harness(),saved=await executeResearchScheme(first.task,first.deps),next=harness();next.task.request.focus='调整 R2 溶剂，其他保持';
 next.input.previousDesign={version:1,screenings:saved.screenings};
 let checked=false;
 await executeResearchScheme(next.task,{...next.deps,generate:async args=>{if(args.metadata.stage==='screening-0'){
  const row=args.context.previousDesign.screenings.find(s=>s.label==='R2');assert.equal(row.parameters.temperature.value,'60');assert.equal(row.parameters.temperature.basis,'reported');assert.equal(row.parameters.temperature.sourceCurrent,true);checked=true;
 }return next.generate(args);}});
 assert.equal(checked,true);
});
test('new evidence changes traceable decisions; previous experience enters the next category query plan',async()=>{
 const first=prepareSchemeHypotheses(reasoningOutput,{sources:[],candidates:[candidate],request,runId:'R1'});
 const revised=prepareSchemeHypotheses({...reasoningOutput,hypotheses:[{...hypothesisDraft,previousRef:'H1',decision:'reassess',reason:'出现新的含水量对照依据'}]},{sources:[source],candidates:[candidate],previous:first.hypotheses,request,runId:'R2'});
 assert.equal(revised.hypotheses[0].id,first.hypotheses[0].id);assert.equal(revised.hypotheses[0].decision,'reassess');assert.equal(revised.hypotheses[0].evidence.length,1);
 let seen=false;
 const task={id:'T',run_id:'R',round:0,checkpoint:{},result:{},category:contract.categories[0],run:{projectId:'P',contract:{...contract,targetPerCategory:5,repairRounds:0}}};
 await executeSubstrateTask(task,{repository:{taskCandidates:async()=>[],reserveSubstrateCall:async()=>true,finishSubstrateCall:async()=>{},saveSubstrateCheckpoint:async()=>{},completeSubstrateRound:async(t,c,result)=>assert.equal(result.experienceRefs[0].lessonId,'L')},lessons:async()=>[{...revised.lessons[0],id:'L',sourceSchemeId:'R2',sourceVersion:2}],verifySources:async()=>{},retrieveSources:async(t,queries)=>{assert.match(queries[0],/water/);return {sources:[],errors:[],execution:{local:'completed'}};},generate:async({context,outputSchema})=>{if(outputSchema.name.includes('queries')){assert.match(context.relatedLessons[0].nextAction,/water/);seen=true;return {output:{queries:['water content esterification control']}};}return {output:{summary:'测试',candidates:[],gaps:[]}};}});
 assert.equal(seen,true);
});

const chatJob={id:'J',projectId:'P',sequence:2,sessionId:'S',message:'用这个分子设计条件',attachmentIds:[],purpose:'auto',onlineAllowed:false,language:'zh',selectedSubstrateId:'M1'};
function chatDeps(extra={}){return {loadState:async()=>({project:{name:'Test'},reactions:[],hypotheses:[],experimentResults:[]}),getChatState:async()=>({jobs:[],files:[],documents:[],legacyMessages:[],intake:{version:1,mode:'paused',fields:{objects:{value:'ethanol; acetic acid'},question:{value:contract.goal}}}}),fileInputs:async()=>({images:[],documents:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),progress:async()=>{},selectedSubstrate:async()=>({...candidate,smiles:candidate.canonicalSmiles}),substrateContext:async()=>({id:'R',version:1,contract,candidates:[candidate],tasks:[]}),...extra};}
test('chat routes a selected-molecule design without new forms and preserves ordinary questions',async()=>{
 let called=0;const result=await executeChatWorkflow(chatJob,chatDeps({generate:async({context})=>{assert.ok(context.researchSchemeInstructions.includes('Default screeningCount=12'));return {output:{intent:'research',intentQuote:chatJob.message,retrievalScope:'project',researchScheme:{...request,intentQuote:chatJob.message,candidateRefs:['C1']}}};},handleSchemeRequest:async(j,r,options)=>{called++;assert.equal(j.selectedSubstrateId,'M1');assert.equal(options.localOnly,true);return {kind:'research-scheme',researchSchemeId:'SC',answer:'已安排',citations:[]};}}));
 assert.equal(result.researchSchemeId,'SC');assert.equal(called,1);
 const direct=await executeChatWorkflow({...chatJob,message:'为什么选这个溶剂'},chatDeps({generate:async()=>({output:{intent:'answer',intentQuote:'为什么选这个溶剂',retrievalScope:'none',answer:'溶解性与路径影响尚待比较',queries:[],researchScheme:null}}),handleSchemeRequest:async()=>assert.fail('ordinary question')}));assert.equal(direct.researchSchemeId,undefined);
 const blocked=await executeChatWorkflow({...chatJob,message:'先不要查资料或生成方案，只讨论原理'},chatDeps({generate:async()=>({output:{intent:'research',intentQuote:'先不要查资料或生成方案，只讨论原理',retrievalScope:'project',researchScheme:{...request,intentQuote:'只讨论原理'}}}),handleSchemeRequest:async()=>assert.fail('denied')}));assert.equal(blocked.researchSchemeId,undefined);
});
test('a report request renders saved records without issuing a model call or new research',async()=>{
 const result=await handleSchemeRequest({...chatJob,message:'整理简报'},{...request,action:'summarize',intentQuote:'整理简报'},{previous:{id:'SC',version:1},repository:{getResearchScheme:async()=>({id:'SC',version:1,status:'failed',stage:'design',result:{contract,summary:'已保存结论'},request})}});
 assert.equal(result.researchSchemeId,'SC');assert.match(result.answer,/已保存结论/);
});
test('full exploration-to-scheme request chains without another confirmation or a stale molecule selection',async()=>{
 const message='重新探索底物并给出完整实验方案';let seen=false;
 const result=await executeChatWorkflow({...chatJob,message},chatDeps({generate:async()=>({output:{intent:'research',intentQuote:message,retrievalScope:'project',paperScope:{mode:'all',documentIds:[],excludeDocumentIds:[],scopeQuote:''},substrateExploration:{action:'start',intentQuote:message,sourceScope:'project'},researchScheme:{...request,intentQuote:message}}}),
  handleSubstrateRequest:async()=>({answer:'已安排分类探索',substrateExplorationId:'NEW',citations:[]}),loadSubstrateExploration:async()=>({id:'NEW',contract,candidates:[],tasks:[]}),
  handleSchemeRequest:(job,req,options)=>handleSchemeRequest(job,req,{...options,repository:{createResearchScheme:async(p,body)=>{assert.equal(body.explorationId,'NEW');assert.deepEqual(body.request.selectedIds,[]);seen=true;return {id:'SC'};}}})}));
 assert.equal(seen,true);assert.equal(result.substrateExplorationId,'NEW');assert.equal(result.researchSchemeId,'SC');
});

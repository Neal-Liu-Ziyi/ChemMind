import test from 'node:test';
import assert from 'node:assert/strict';
import {schemeModelContract,schemeModelRequest,compactScreeningHistory,scientificConstraints,schemePresentation,conditionEvidenceScore,usefulSchemeExcerpt} from '../src/services/scheme-generation-context.mjs';
import {executeResearchScheme} from '../src/services/research-scheme-service.mjs';
import {retrieveSubstrateSources} from '../src/services/substrate-exploration-service.mjs';
import {prepareSchemeHypotheses,prepareScreeningRows} from '../src/services/research-scheme-policy.mjs';
import {tokenSize} from '../src/services/literature-analysis-policy.mjs';
import {harness,contract,candidate,source,request,reasoningOutput,screeningRow} from './fixtures/research-scheme-fixtures.mjs';

test('model context omits document UUIDs without weakening source scope or scientific restrictions',()=>{
 const original={...contract,documentIds:Array.from({length:100},(_,i)=>`DOC-${i}-private-identifier`),constraints:['localOnly=true','温度不超过 80 °C','输出为 Excel','不要使用铜催化剂']};
 const compact=schemeModelContract(original);
 assert.equal(compact.documentScope.count,100);assert.ok(!JSON.stringify(compact).includes('private-identifier'));
 assert.deepEqual(compact.constraints,['温度不超过 80 °C','不要使用铜催化剂']);assert.equal(original.documentIds.length,100);
 assert.deepEqual(schemeModelRequest({...request,userContext:['乙酸 3 eq','乙酸 3 eq','保持 25 °C']}).userContext,['乙酸 3 eq','保持 25 °C']);
 assert.ok(scientificConstraints(['输出 Excel，温度不得超过 80 °C']).length,'Mixed scientific instructions must not be discarded');
});

test('compact history preserves all rows and exact parameter changes, including known-to-unknown transitions',()=>{
 const rows=Array.from({length:14},(_,i)=>({label:`R${i+1}`,candidateId:'M1',difference:`gradient ${i}`,parameters:Object.fromEntries(Array.from({length:24},(_,j)=>[`field${j}`,{value:j===0?String(i):'same condition',unit:'eq',basis:'transfer-proposal'}]))}));
 rows[13].parameters.field1={value:'',unit:'',basis:'unknown'};
 const compact=compactScreeningHistory(rows,[candidate]);
 assert.equal(compact.length,14);assert.equal(compact[13].sameAs,'R1');assert.deepEqual(compact[13].changes.field1,['','','unknown']);
 assert.ok(tokenSize(compact)<tokenSize(rows)/3);
});

test('progress and file capability come from saved rows, while scientific gaps remain',()=>{
 const result={summary:'已完成7组。不能生成 xlsx',screenings:[{},{},{}],gaps:['当前没有生成 Excel 的工具','没有证据支持 25 °C','产物结构未知']};
 const presented=schemePresentation(result,{screeningCount:7});
 assert.match(presented.summary,/3\/7/);assert.match(presented.summary,/可下载/);assert.deepEqual(presented.gaps,['没有证据支持 25 °C','产物结构未知']);
 assert.equal(result.gaps.length,3,'Presentation must not alter historical records');
 assert.deepEqual(schemePresentation({gaps:['产物结构未知；当前无法生成 Excel','无法确认 Excel 中的温度']}).gaps,['产物结构未知','无法确认 Excel 中的温度']);
});

test('fixed reactant screening is identified as condition comparison, including saved legacy presentation',()=>{
 const input={contract:{inputKind:'confirmed-fixed-reaction'},selectionProgress:{processed:1,total:1},screenings:[{},{},{}]};
 const shown=schemePresentation(input);
 assert.equal(shown.comparisonMode,'conditions');
 assert.match(shown.summary,/1\/1 套固定底物组合/);
 assert.match(shown.summary,/3 组条件/);
 assert.match(shown.summary,/0 组必需参数齐全/);
 assert.equal(schemePresentation({...input,contract:{}}).comparisonMode,'substrates');
 assert.equal(input.comparisonMode,undefined);
});

test('caption-only retrieval triggers scoped page expansion and prioritizes actual conditions',async()=>{
 const procedure='General procedure: sulfonyl azide (0.1 mmol) was dissolved in acetonitrile (2 mL). The mixture was stirred at 25 °C for 16 h under irradiation.';
 const rows=[{id:'chunk-1',document_id:'DOC-A',title:'Azide chemistry',chunk_set_id:'SET',ordinal:1,retrieval_text:'Scheme 1.',source_objects:{locators:[{pageNumber:3}]}}];
 let expanded=false;
 const result=await retrieveSubstrateSources({purpose:'experimental-conditions',run:{projectId:'P',contract:{...contract,documentIds:['DOC-A']}}},['azide experimental procedure'],null,{
  retrieve:async()=>({rows}),pageFallback:async(projectId,ids,queries,options)=>{expanded=true;assert.deepEqual(ids,['DOC-A']);assert.deepEqual(options.nearby,[{documentId:'DOC-A',pages:[3]}]);return [{key:'page:1',documentId:'DOC-A',kind:'full-text',text:procedure}];}
 });
 assert.ok(expanded);assert.equal(result.sources.length,1);assert.equal(result.sources[0].text,procedure);assert.ok(conditionEvidenceScore(procedure)>=4);
 assert.equal(conditionEvidenceScore('[b] Isolated yield.'),0);
 assert.ok(usefulSchemeExcerpt('Azide 0.1 mmol | MeCN 2 mL | 25 °C | 16 h'),'Short numerical table rows are useful evidence');
});

test('usable procedure excerpts avoid extra page retrieval',async()=>{
 const text='General procedure: acetic acid (0.1 mmol) was added to ethanol (2 mL) and the mixture was heated at 60 °C for 2 h.';
 const result=await retrieveSubstrateSources({purpose:'experimental-conditions',run:{projectId:'P',contract}},['esterification procedure'],null,{
  retrieve:async()=>[{id:'chunk',document_id:'D',title:'Methods',ordinal:1,retrieval_text:text,source_objects:{locators:[{pageNumber:2}]}}],pageFallback:async()=>assert.fail('Already have procedure')
 });
 assert.equal(result.sources[0].text,text);
});

test('component equivalents satisfy ratio representation without a duplicate unknown generic field',()=>{
 const row=screeningRow();
 for(const field of ['substrate1Equivalents','substrate2Equivalents'])Object.assign(row.parameters.find(p=>p.field===field),{value:'1',unit:'eq',basis:'transfer-proposal',rationale:'Initial comparison only'});
 const options={sources:[source],candidates:[candidate],hypotheses:prepareSchemeHypotheses(reasoningOutput,{sources:[source],candidates:[candidate],request,runId:'R'}).hypotheses,modelReactions:[{candidateId:'M1'}],contract,request};
 const [prepared]=prepareScreeningRows({rows:[row]},options);
 assert.equal(prepared.parameters.equivalents,undefined);assert.ok(!prepared.prerequisites.includes('明确当量'));
 row.parameters.find(p=>p.field==='substrate2Equivalents').basis='unknown';
 assert.equal(prepareScreeningRows({rows:[row]},options)[0].parameters.equivalents.basis,'unknown');
});

test('resuming a three-row checkpoint preserves visible results and source bindings, then reaches target',async()=>{
 const h=harness();h.input.contract.documentIds=null;
 await assert.rejects(executeResearchScheme(h.task,{...h.deps,generate:args=>{if(args.metadata.stage==='screening-3')throw new Error('interrupted');return h.generate(args);}}),/interrupted/);
 const first=structuredClone(h.task.checkpoint['screening-0-prepared']),binding=h.task.checkpoint.sourceBinding;
 const calls=[];
 const result=await executeResearchScheme(h.task,{...h.deps,repository:{...h.repository,saveSchemeProgress:async(t,data)=>{if(data.result)assert.ok(data.result.screenings.length>=3,'Resume must not blank out saved rows');return h.repository.saveSchemeProgress(t,data);}},generate:args=>{calls.push(args.metadata.stage);assert.ok(tokenSize({payload:args.context,schema:args.outputSchema})+args.maxOutputTokens<=17500);return h.generate(args);}});
 assert.deepEqual(calls,['screening-3','screening-6']);assert.equal(h.task.checkpoint.sourceBinding,binding);
 assert.deepEqual(result.screenings.slice(0,3).map(s=>s.id),first.map(s=>s.id));assert.equal(result.screenings.length,7);assert.match(result.summary,/7\/7/);
});

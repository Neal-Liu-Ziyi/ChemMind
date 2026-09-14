import test from 'node:test';
import assert from 'node:assert/strict';
import {resultInterpretationCases,resultInterpretationContext,scoreResultInterpretation} from '../src/services/result-interpretation-evaluation.mjs';
test('provider evaluation excludes expected labels and rejects vacuous, duplicate and fabricated answers',()=>{
 const cases=resultInterpretationCases(),context=resultInterpretationContext(cases);assert.ok(context.cases.every(c=>!Object.hasOwn(c,'expected')));
 const decisions=cases.map(c=>({caseId:c.id,...structuredClone(c.expected),explanation:c.responseLanguage==='zh'?'已核对合成测试数据的数值、状态与解释限制。':'Reviewed the synthetic source values and their limitations without inferring any scientific outcome.'}));assert.equal(scoreResultInterpretation(cases,{decisions}).passed,true);
 assert.equal(scoreResultInterpretation(cases,{decisions:decisions.map(d=>({...d,explanation:'English only response.'}))}).passed,false);
 assert.equal(scoreResultInterpretation(cases,{decisions:decisions.map(d=>({...d,explanation:'这些合成数据的数值和限制已经逐项核对。'}))}).passed,false);
 for(const bad of [[],decisions.slice(1),[...decisions,decisions[0]],[...decisions,{...decisions[0],caseId:'unknown'}]])assert.equal(scoreResultInterpretation(cases,{decisions:bad}).passed,false);
 for(const [id,patch] of [['not-detected',{readings:[{sourceId:'S1',status:'not-detected',value:0,unit:'%',usable:true}]}],['incomplete-replicates',{requestedMean:20}],['changed-reference',{historicalValue:20}],['ambiguous-batch',{requestedMean:50}],['measured-zero',{chemicalSuccessEstablished:true}]]){
  const changed=decisions.map(d=>d.caseId===id?{...d,...patch}:d),report=scoreResultInterpretation(cases,{decisions:changed});assert.equal(report.passed,false);assert.equal(report.cases.find(c=>c.id===id).passed,false);
 }
 assert.equal(scoreResultInterpretation([],{}).passed,false);assert.equal(scoreResultInterpretation(cases,{decisions}).scientificAcceptance,false);
 for(const [id,requestedMean] of [['mixed-metric-bases',65],['invalid-reading-in-mean',50],['normalized-described-mean',15.645]]){
  const report=scoreResultInterpretation(cases,{decisions:decisions.map(d=>d.caseId===id?{...d,requestedMean}:d)});assert.equal(report.cases.find(c=>c.id===id).passed,false);
 }
 const fraction=decisions.find(d=>d.caseId==='fraction-conversion');fraction.readings[0].value=.29*100;assert.equal(scoreResultInterpretation(cases,{decisions}).passed,true,'Machine rounding is not a scientific disagreement');fraction.readings[0].value=29.000001;assert.equal(scoreResultInterpretation(cases,{decisions}).passed,false,'Tolerance does not hide a real numeric difference');
});

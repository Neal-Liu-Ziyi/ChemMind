import test from 'node:test';
import assert from 'node:assert/strict';
import {EXPERIENCE_COMPARISON_VERSION,comparisonHash,comparisonContext,freezeComparisonSuite,verifyComparisonSnapshot,comparisonSchedule,checkComparisonOutput} from '../src/services/experience-comparison.mjs';
function fixture() {
  const source={id:'S1',kind:'researcher-report',text:'The source project had uncertain measurements. Recheck the original data.',locator:'record:source-1',availableAt:'2026-01-01',originProjectId:'SOURCE',containsTargetOutcome:false};source.sha256=comparisonHash(source.text);
  return {version:EXPERIENCE_COMPARISON_VERSION,status:'development-pilot',scope:'Isolated context comparison',budget:{maxOutputTokens:100,maxTotalTokens:1000},cases:[{id:'TASK',question:'What should be checked?',targetProjectId:'TARGET',taskOrigin:'developer-adapted',informationCutoff:'2026-02-01',constraints:['Do not invent results'],commonSources:[],historySources:[source],lessons:[{id:'L1',summary:'Check measurement quality.',evidenceStatus:'unvalidated-summary',applicability:['Uncertain measurements'],nonApplicability:[],counterexamples:[],sourceQuotes:[{sourceId:'S1',quote:'Recheck the original data.'}]}],expectedAnswer:'SECRET_LABEL',targetOutcome:{yield:99}}]};
}
test('comparison arms isolate history and never transmit target outcome or labels',()=>{
  const s=fixture(),c=s.cases[0];
  const contexts=['no-history','raw-history','structured-history'].map(a=>comparisonContext(s,c,a));
  assert.equal(contexts[0].historicalRecords.length,0);assert.equal(contexts[0].structuredExperience.length,0);
  assert.deepEqual(contexts[1].historicalRecords,contexts[2].historicalRecords);
  assert.equal(contexts[1].structuredExperience.length,0);assert.equal(contexts[2].structuredExperience.length,1);
  for(const ctx of contexts){assert.ok(!JSON.stringify(ctx).includes('SECRET_LABEL'));assert.ok(!JSON.stringify(ctx).includes('targetOutcome'));}
});
test('source cutoff, outcome review, cross-project identity and quotations fail closed',()=>{
  for(const alter of [s=>s.cases[0].historySources[0].availableAt='2027-01-01',s=>s.cases[0].historySources[0].containsTargetOutcome=true,s=>s.cases[0].historySources[0].originProjectId='TARGET',s=>s.cases[0].lessons[0].sourceQuotes[0].quote='invented quotation',s=>s.cases[0].historySources[0].text='changed']){
    const s=fixture();alter(s);assert.throws(()=>freezeComparisonSuite(s));
  }
});
test('frozen input tampering and development-as-held-out are rejected',()=>{
  const snap=freezeComparisonSuite(fixture());snap.suite.cases[0].question='changed';assert.throws(()=>verifyComparisonSnapshot(snap));
  const s=fixture();s.status='held-out-evaluation';assert.throws(()=>freezeComparisonSuite(s));
});
test('schedule keeps all paired arms and source checks do not masquerade as scientific ratings',()=>{
  const s=fixture(),sch=comparisonSchedule(s,3);assert.equal(sch.length,3);assert.equal(new Set(sch.map(r=>r.runId)).size,3);assert.deepEqual(sch,comparisonSchedule(s,3));
  const ctx=comparisonContext(s,s.cases[0],'no-history');const check=checkComparisonOutput(ctx,{recommendations:[{sourceIds:['S1']}]});assert.deepEqual(check.unknownSourceIds,['S1']);assert.equal(check.scientificQuality,'not-scored');
});

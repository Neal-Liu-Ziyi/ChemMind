import test from 'node:test';
import assert from 'node:assert/strict';
import {researchLiteratureSources} from '../src/services/research-literature-policy.mjs';
import {deriveResearchProgress} from '../src/services/research-progress-automation.mjs';
import {validateResearchProgress,presentResearchProgress} from '../src/services/research-progress-policy.mjs';
const entry=(id='LEX',extra={})=>({id,status:'active',formalExperiment:false,sourceFingerprint:'f'.repeat(64),reviewVersion:0,reviewStatus:'unreviewed',origin:'unclear',fields:[{role:'isolated-yield',raw:'95',header:'Yield (%)'}],evidence:{setId:'S',chunkId:'C',quote:'The isolated yield for benzoic acid and ethanol was 95%.',pages:[2]},...extra});
const card={documentId:'D',setId:'S',title:'Benzoic acid and ethanol',excerpts:[{chunkId:'C',text:entry().evidence.quote,pages:[2]}],observations:{experiments:[entry()]}};
test('current literature entries become planning candidates, never observed baseline evidence',()=>{
 const result=researchLiteratureSources([card],'苯甲酸与乙醇的收率定量方法');assert.equal(result.sources.length,1);assert.equal(result.sources[0].basis,'literature');assert.equal(result.sources[0].measurementCheck,true);
 assert.equal(researchLiteratureSources([card],'苯甲酸与乙醇合成苯甲酸乙酯，核查收率').sources.length,1);
 const context={brief:{fields:{question:{value:'苯甲酸与乙醇的收率定量方法'}}},sourceOptions:result.sources,formalRecords:{experimentResults:0,hypotheses:0}};
 const plan=deriveResearchProgress(context);assert.equal(plan.nextAction.kind,'measurement-check');assert.equal(plan.baseline.basis,'unknown');assert.equal(validateResearchProgress(plan,context.sourceOptions).nextAction.status,'proposed');
 assert.throws(()=>validateResearchProgress({...plan,baseline:{basis:'observed',description:'95%',sourceIds:[result.sources[0].id]}},context.sourceOptions),/observed baseline/);
});
test('retraction, changed source, unrelated chemistry and conflicts exclude candidates; manual revision changes identity',()=>{
 for(const extra of [{status:'retracted'},{bindingConflict:true},{formalExperiment:true},{evidence:{...entry().evidence,setId:'old'}},{evidence:{...entry().evidence,quote:'Invented statement.'}}])assert.equal(researchLiteratureSources([{...card,observations:{experiments:[entry('LEX',extra)]}}],'yield').sources.length,0);
 assert.equal(researchLiteratureSources([card],'methanol and acetic acid').sources.length,0);
 const before=researchLiteratureSources([card],'yield').sources[0],after=researchLiteratureSources([{...card,observations:{experiments:[entry('LEX',{reviewVersion:1})]}}],'yield').sources[0];assert.notEqual(before.id,after.id);
});
test('source sampling remains bounded and avoids one paper monopolizing planning',()=>{
 const cards=Array.from({length:15},(_,i)=>({...card,documentId:`D${i}`,observations:{experiments:Array.from({length:10},(_,j)=>entry(`E${i}-${j}`))}}));
 const result=researchLiteratureSources(cards,'yield');assert.equal(result.sources.length,20);assert.ok(result.omitted>0);assert.ok(new Set(result.sources.map(s=>s.documentId)).size>=10);
});
test('formal results still take priority and lost literature sources make the previous plan stale',()=>{
 const sources=researchLiteratureSources([card],'yield').sources,context={project:{id:'P'},contextHash:'new',brief:{fields:{question:{value:'yield'}}},sourceOptions:sources,formalRecords:{experimentResults:0,hypotheses:0}},state=deriveResearchProgress(context);
 const stale=presentResearchProgress({version:1,state,context_hash:'old'},{...context,sourceOptions:[]});assert.equal(stale.requiresReview,true);assert.equal(stale.unavailableSourceIds.length,1);
 const result=deriveResearchProgress({...context,sourceOptions:[...sources,{id:'result:R',kind:'experiment-result',basis:'observed'}],formalRecords:{experimentResults:1,hypotheses:0}});assert.equal(result.nextAction.kind,'analyze-data');
});

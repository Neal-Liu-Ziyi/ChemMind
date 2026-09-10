import test from 'node:test';
import assert from 'node:assert/strict';
import {corpusFingerprint,evaluatePaperRetrieval} from '../src/services/paper-retrieval-evaluation.mjs';
import {sealEvaluationSuite,validateEvaluationSuite,assertReviewedCorpus} from '../src/services/paper-evaluation-suite.mjs';
const make=(id,text)=>({documentId:id,title:id,setId:`set-${id}`,excerpts:[{chunkId:`chunk-${id}`,kind:'paragraph',ordinal:0,section:[],pages:[2],text,members:[],contextMembers:[]}]});
const texts=['In this study, esterification of benzoic acid with ethanol was examined.','Smith et al. previously studied benzoic acid with ethanol.','In this study, esterification of benzoic acid with methanol was examined.','Benzoic acid was reacted. Ethanol was used only as a wash.'];
const cards=texts.map((t,i)=>make(`D${i}`,t));
const entry={id:'pair',question:'哪些论文直接研究苯甲酸与乙醇',mode:'pair',split:'development',reviewStatus:'proposed',judgmentCoverage:'partial',annotations:[{title:'D0',page:2,quote:texts[0],relevance:'relevant',relation:'confirmed'}]};
test('partial labels report known-positive and judged-only metrics without claiming full precision or recall',async()=>{
 const r=await evaluatePaperRetrieval({cards,suite:{cases:[entry]}});assert.equal(r.cases[0].metrics[5].knownPositiveRecall,1);assert.equal(r.cases[0].metrics[5].precision,null);assert.equal(r.cases[0].metrics[5].recall,null);assert.ok(r.cases[0].metrics[5].unjudged>0);assert.equal(r.heldOutAcceptanceEligible,false);
});
test('fully judged software contrast fixture separates prior work, wrong alcohol and wash roles',async()=>{
 const complete={...entry,groupId:'software-pair',split:'held-out',reviewStatus:'reviewed',reviewer:'software-fixture-only',judgmentCoverage:'complete',annotations:texts.map((quote,i)=>({title:`D${i}`,quote,page:2,relevance:i===0?'relevant':'irrelevant',relation:i===0?'confirmed':'not-confirmed'}))};
 const suite=sealEvaluationSuite({corpusFingerprint:corpusFingerprint(cards),cases:[complete]});assertReviewedCorpus(suite,cards,corpusFingerprint(cards));
 const r=await evaluatePaperRetrieval({cards,suite});assert.equal(r.cases[0].metrics[5].precision,0.2);assert.deepEqual(r.cases[0].falseConfirmations,[]);assert.deepEqual(r.cases[0].sourceViolations,[]);assert.equal(r.heldOutAcceptanceEligible,true);
 const stale=await evaluatePaperRetrieval({cards:cards.map(c=>({...c,setId:c.setId+'-new'})),suite});assert.equal(stale.heldOutAcceptanceEligible,false);
});
test('retrieval adapters never receive answer labels, review identities or split metadata',async()=>{
 await evaluatePaperRetrieval({cards,suite:{cases:[entry]},retrieve:({testCase})=>{assert.deepEqual(Object.keys(testCase).sort(),['id','mode','question']);assert.equal(testCase.annotations,undefined);return {sources:[]};}});
});
test('split leakage, exposed held-out questions and changes after freezing are rejected',()=>{
 assert.throws(()=>validateEvaluationSuite({cases:[entry,{...entry,id:'second',split:'held-out',groupId:'new'}]}),/leakage/);
 assert.throws(()=>validateEvaluationSuite({cases:[{...entry,split:'held-out',groupId:'pair',exposure:'development-used'}]}),/development-used/);
 const suite=sealEvaluationSuite({corpusFingerprint:'test',cases:[{...entry,reviewStatus:'reviewed',reviewer:'fixture',judgmentCoverage:'complete'}]});suite.cases[0].question='Changed';assert.throws(()=>validateEvaluationSuite(suite),/changed after sealing/);
 assert.throws(()=>assertReviewedCorpus({corpusFingerprint:corpusFingerprint(cards),cases:[entry]},cards,corpusFingerprint(cards)),/sign-off/);
});
test('missing quotes, incorrect pages, foreign documents and false confirmations remain visible',async()=>{
 const r=await evaluatePaperRetrieval({cards,suite:{cases:[{...entry,annotations:[{...entry.annotations[0],page:9},{title:'D1',page:2,quote:texts[1],relevance:'irrelevant',relation:'not-confirmed'}]}]},retrieve:()=>({sources:[{documentId:'foreign',setId:'other',text:'invented',pages:[9]}],relations:[{documentId:'D1',status:'confirmed'}]})});
 assert.equal(r.cases[0].unavailableAnnotations.length,1);assert.deepEqual(r.cases[0].sourceViolations,['foreign']);assert.deepEqual(r.cases[0].falseConfirmations,['D1']);assert.equal(r.cases[0].metrics[1].knownPositiveRecall,null);
});

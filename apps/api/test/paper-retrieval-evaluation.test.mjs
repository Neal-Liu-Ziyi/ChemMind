import test from 'node:test';
import assert from 'node:assert/strict';
import {corpusFingerprint,evaluatePaperRetrieval} from '../src/services/paper-retrieval-evaluation.mjs';
import {sealEvaluationSuite,validateEvaluationSuite,assertReviewedCorpus,freezeIndependentEvaluation} from '../src/services/paper-evaluation-suite.mjs';
import {summarizeRerankerEvaluation} from '../src/services/reranker-evaluation-policy.mjs';
const make=(id,text)=>({documentId:id,title:id,setId:`set-${id}`,excerpts:[{chunkId:`chunk-${id}`,kind:'paragraph',ordinal:0,section:[],pages:[2],text,members:[],contextMembers:[]}]});
const texts=['In this study, esterification of benzoic acid with ethanol was examined.','Smith et al. previously studied benzoic acid with ethanol.','In this study, esterification of benzoic acid with methanol was examined.','Benzoic acid was reacted. Ethanol was used only as a wash.'];
const cards=texts.map((t,i)=>make(`D${i}`,t));
const entry={id:'pair',question:'哪些论文直接研究苯甲酸与乙醇',mode:'pair',split:'development',reviewStatus:'proposed',judgmentCoverage:'partial',annotations:[{title:'D0',page:2,quote:texts[0],relevance:'relevant',relation:'confirmed'}]};
test('partial labels report known-positive and judged-only metrics without claiming full precision or recall',async()=>{
 const r=await evaluatePaperRetrieval({cards,suite:{cases:[entry]}});assert.equal(r.cases[0].metrics[5].knownPositiveRecall,1);assert.equal(r.cases[0].metrics[5].precision,null);assert.equal(r.cases[0].metrics[5].recall,null);assert.ok(r.cases[0].metrics[5].unjudged>0);assert.equal(r.heldOutAcceptanceEligible,false);
});
test('relation decisions report judged-only and complete precision/recall separately from document retrieval',async()=>{
 const relationCase={...entry,id:'relation-case',groupId:'relation',annotations:texts.map((quote,i)=>({title:`D${i}`,page:2,quote,relevance:'relevant',relation:i===0?'confirmed':i===1?'not-confirmed':undefined})).map(a=>a.relation? a:{...a,relevance:'irrelevant'})};
 const partial=await evaluatePaperRetrieval({cards,suite:{cases:[relationCase]},retrieve:()=>({sources:cards.map(c=>({documentId:c.documentId,setId:c.setId,text:c.excerpts[0].text,pages:[2]})),relations:[{documentId:'D0',status:'confirmed'},{documentId:'D1',status:'confirmed'}]})});
 assert.equal(partial.cases[0].relationMetrics.knownConfirmedRecall,1);assert.equal(partial.cases[0].relationMetrics.judgedPrecision,.5);assert.equal(partial.cases[0].relationMetrics.precision,null);assert.equal(partial.cases[0].relationMetrics.relationFalse,1);
 const complete={...relationCase,reviewStatus:'reviewed',reviewer:'fixture',judgmentCoverage:'complete',annotations:relationCase.annotations.map(a=>({...a,relation:a.relation||'not-confirmed'}))};const suite=sealEvaluationSuite({corpusFingerprint:corpusFingerprint(cards),cases:[complete]}),r=await evaluatePaperRetrieval({cards,suite,retrieve:()=>({sources:cards.map(c=>({documentId:c.documentId,setId:c.setId,text:c.excerpts[0].text,pages:[2]})),relations:[{documentId:'D0',status:'confirmed'},{documentId:'D1',status:'confirmed'}]})});assert.equal(r.cases[0].relationMetrics.precision,.5);assert.equal(r.cases[0].relationMetrics.recall,1);assert.equal(r.cases[0].relationMetrics.relationMissing,0);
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
test('independent input snapshots freeze new families without claiming full reviewed acceptance',async()=>{
 const novel={...entry,id:'new-topic',question:'Which measurements distinguish isolated yield?',mode:'topic',terms:['isolated yield'],groupId:'isolated-yield',split:'held-out',exposure:'evaluation-only'};
 const payload={corpusFingerprint:corpusFingerprint(cards),evaluationPlan:{codeRevision:'a'.repeat(40),candidateLimits:[0,24,48]},cases:[novel]};
 const frozen=freezeIndependentEvaluation(payload,[{cases:[entry]}]);assert.ok(frozen.evaluationSnapshot.hash);assert.equal(frozen.seal,undefined);
 const result=await evaluatePaperRetrieval({cards,suite:frozen,retrieve:({testCase})=>{assert.deepEqual(Object.keys(testCase).sort(),['id','mode','question','terms']);return {sources:[]};}});assert.equal(result.heldOutAcceptanceEligible,false);
 assert.throws(()=>freezeIndependentEvaluation(payload,[frozen]),/new question families/);
 assert.throws(()=>freezeIndependentEvaluation({...payload,cases:[{...novel,question:entry.question}]},[{cases:[entry]}]),/new question families/);
 assert.throws(()=>freezeIndependentEvaluation({...payload,cases:[{...novel,exposure:'development-used'}]}),/development-used/);
 frozen.cases[0].terms.push('result-driven tuning');assert.throws(()=>validateEvaluationSuite(frozen),/changed after freezing/);
});
test('evaluation separates missing papers from missing exact passages and aggregates by question family',async()=>{
 const r=await evaluatePaperRetrieval({cards,suite:{cases:[entry]},retrieve:()=>({sources:[{documentId:'D0',setId:'set-D0',chunkId:'chunk-D0',text:'benzoic acid',pages:[2]}]})});
 assert.equal(r.cases[0].knownEvidenceRanks[0].documentRank,1);assert.equal(r.cases[0].knownEvidenceRanks[0].evidenceRank,null);
 const make=(id,hit,ms)=>({id,metrics:{5:{knownPositiveRecall:1,knownEvidenceRecall:hit}},elapsedMs:ms,sourceViolations:[]});
 const comparison=summarizeRerankerEvaluation([{adapter:'rules',heldOutAcceptanceEligible:false,cases:[make('a',1,1),make('b',1,3),make('c',0,20)]}],{cases:[{id:'a',groupId:'same'},{id:'b',groupId:'same'},{id:'c',groupId:'other'}]});
 assert.equal(comparison.strategies[0].familyMeanEvidenceRecall5,.5);assert.equal(comparison.strategies[0].medianElapsedMs,3);assert.equal(comparison.defaultChangeRecommended,false);
});

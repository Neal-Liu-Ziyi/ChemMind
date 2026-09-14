import test from 'node:test';
import assert from 'node:assert/strict';
import {corpusFingerprint,evaluatePaperRetrieval} from '../src/services/paper-retrieval-evaluation.mjs';
import {sealEvaluationSuite,validateEvaluationSuite,assertReviewedCorpus,freezeIndependentEvaluation,annotationMatchesExcerpt} from '../src/services/paper-evaluation-suite.mjs';
import {summarizeRerankerEvaluation} from '../src/services/reranker-evaluation-policy.mjs';
const make=(id,text)=>({documentId:id,title:id,setId:`set-${id}`,excerpts:[{chunkId:`chunk-${id}`,kind:'paragraph',ordinal:0,section:[],pages:[2],text,members:[],contextMembers:[]}]});
const texts=['In this study, esterification of benzoic acid with ethanol was examined.','Smith et al. previously studied benzoic acid with ethanol.','In this study, esterification of benzoic acid with methanol was examined.','Benzoic acid was reacted. Ethanol was used only as a wash.'];
const cards=texts.map((t,i)=>make(`D${i}`,t));
const entry={id:'pair',question:'哪些论文直接研究苯甲酸与乙醇',mode:'pair',split:'development',reviewStatus:'proposed',judgmentCoverage:'partial',annotations:[{title:'D0',page:2,quote:texts[0],relevance:'relevant',relation:'confirmed'}]};
test('reference matching requires complete source coverage and validates generated section context',()=>{
 const text='Invented prefix. Reported result.',start=text.indexOf('Reported'),excerpt={text,pages:[2],segments:[{startUtf16:start,endUtf16:text.length,member:{exactText:text.slice(start),locators:[{pageNumber:2}]}}]};
 assert.equal(annotationMatchesExcerpt(excerpt,{quote:text,page:2}),false);assert.equal(annotationMatchesExcerpt(excerpt,{quote:text.slice(start),page:2}),true);
 const heading='Methods',body='Reported result.',full=heading+'\n\n'+body,valid={text:full,pages:[2],section:[heading],segments:[{role:'section-context',startUtf16:0,endUtf16:heading.length},{startUtf16:heading.length+2,endUtf16:full.length,member:{exactText:body,locators:[{pageNumber:2}]}}]};
 assert.equal(annotationMatchesExcerpt(valid,{quote:full,page:2}),true);assert.equal(annotationMatchesExcerpt({...valid,section:['Other']},{quote:full,page:2}),false);assert.equal(annotationMatchesExcerpt(valid,{quote:heading,page:2}),false);assert.equal(annotationMatchesExcerpt({text:body,pages:[0]},{quote:body,page:0}),false);
});
test('negative candidate metrics remain separate from unjudged documents and confirmed-answer errors',async()=>{
 const c={...entry,annotations:[{title:'D0',page:2,quote:texts[0],relevance:'irrelevant',relation:'not-confirmed'}]};
 const report=await evaluatePaperRetrieval({cards:cards.slice(0,2),suite:{cases:[c]},retrieve:()=>({sources:cards.slice(0,2).map(c=>({documentId:c.documentId,setId:c.setId,...c.excerpts[0]}))})}),r=report.cases[0];
 assert.equal(r.metrics[3].knownNegativeCandidates,1);assert.equal(r.metrics[3].unjudged,1);assert.equal(r.metrics[3].recall,null);assert.deepEqual(r.knownNegativeRanks,[{documentId:'D0',documentRank:1}]);assert.deepEqual(r.falseConfirmations,[]);assert.equal(report.heldOutAcceptanceEligible,false);
});
test('frozen source identity includes location, table context and retrieval ordering but ignores derived judgments',()=>{
 const base=make('D','Same text across two pages.');base.excerpts[0].pages=[2,3];base.excerpts[0].segments=[{startUtf16:0,endUtf16:26,member:{locators:[{pageNumber:2}]}}];
 const original=corpusFingerprint([base]);
 for(const change of [c=>{c.excerpts[0].segments[0].member.locators[0].pageNumber=3;},c=>{c.excerpts[0].ordinal=4;},c=>{c.excerpts[0].members=[{cellId:'cell',row:2,column:0,exactText:'Same'}];},c=>{c.excerpts[0].contextMembers=[{exactText:'Isolated yield',row:0,column:1}];}]){const changed=structuredClone(base);change(changed);assert.notEqual(corpusFingerprint([changed]),original);}
 assert.equal(corpusFingerprint([{...base,observations:{reviewStatus:'changed-derived-review'}}]),original);
 assert.equal(corpusFingerprint([Object.fromEntries(Object.entries(base).reverse())]),original);
});
test('cross-page envelope membership cannot validate or score a quote on the wrong page',async()=>{
 const quote='Catalyst deactivation was observed.',card=make('D',quote+' A second-page note.'),e=card.excerpts[0];e.pages=[2,3];e.segments=[{startUtf16:0,endUtf16:quote.length,member:{locators:[{pageNumber:2}]}},{startUtf16:quote.length,endUtf16:e.text.length,member:{locators:[{pageNumber:3}]}}];
 const c={...entry,annotations:[{documentId:'D',title:'D',page:3,quote,relevance:'relevant'}]};
 const invalid=await evaluatePaperRetrieval({cards:[card],suite:{cases:[c]},retrieve:()=>({sources:[]})});assert.equal(invalid.cases[0].unavailableAnnotations[0].reason,'quote-or-page-changed');
 c.annotations[0].page=2;const wrong=structuredClone(e);wrong.segments[0].member.locators[0].pageNumber=3;
 const scored=await evaluatePaperRetrieval({cards:[card],suite:{cases:[c]},retrieve:()=>({sources:[{documentId:'D',...wrong}]})});assert.equal(scored.cases[0].metrics[5].knownPositiveRecall,1);assert.equal(scored.cases[0].metrics[5].knownEvidenceRecall,0);assert.equal(scored.cases[0].knownEvidenceRanks[0].evidenceRank,null);
});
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

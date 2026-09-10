import test from 'node:test';
import assert from 'node:assert/strict';
import {corpusFingerprint,evaluatePaperRetrieval} from '../src/services/paper-retrieval-evaluation.mjs';
const make=(id,text)=>({documentId:id,title:id,setId:`set-${id}`,excerpts:[{chunkId:`chunk-${id}`,kind:'paragraph',ordinal:0,section:[],pages:[2],text,members:[],contextMembers:[]}]});
const texts=['In this study, esterification of benzoic acid with ethanol was examined.','Smith et al. previously studied benzoic acid with ethanol.','In this study, esterification of benzoic acid with methanol was examined.','Benzoic acid was reacted. Ethanol was used only as a wash.'];
const cards=texts.map((t,i)=>make(`D${i}`,t));
const entry={id:'pair',question:'哪些论文直接研究苯甲酸与乙醇',mode:'pair',split:'development',reviewStatus:'proposed',judgmentCoverage:'partial',annotations:[{title:'D0',page:2,quote:texts[0],relevance:'relevant',relation:'confirmed'}]};
test('partial labels report known-positive and judged-only metrics without claiming full precision or recall',async()=>{
 const r=await evaluatePaperRetrieval({cards,suite:{cases:[entry]}});assert.equal(r.cases[0].metrics[5].knownPositiveRecall,1);assert.equal(r.cases[0].metrics[5].precision,null);assert.equal(r.cases[0].metrics[5].recall,null);assert.ok(r.cases[0].metrics[5].unjudged>0);assert.equal(r.heldOutAcceptanceEligible,false);
});
test('fully judged software contrast fixture separates prior work, wrong alcohol and wash roles',async()=>{
 const complete={...entry,split:'held-out',reviewStatus:'reviewed',reviewer:'software-fixture-only',judgmentCoverage:'complete',annotations:texts.map((quote,i)=>({title:`D${i}`,quote,page:2,relevance:i===0?'relevant':'irrelevant',relation:i===0?'confirmed':'not-confirmed'}))};
 const r=await evaluatePaperRetrieval({cards,suite:{corpusFingerprint:corpusFingerprint(cards),cases:[complete]}});assert.equal(r.cases[0].metrics[5].precision,0.2);assert.deepEqual(r.cases[0].falseConfirmations,[]);assert.deepEqual(r.cases[0].sourceViolations,[]);assert.equal(r.heldOutAcceptanceEligible,true);
 const stale=await evaluatePaperRetrieval({cards,suite:{corpusFingerprint:'old',cases:[complete]}});assert.equal(stale.heldOutAcceptanceEligible,false);
});
test('missing quotes, incorrect pages, foreign documents and false confirmations remain visible',async()=>{
 const r=await evaluatePaperRetrieval({cards,suite:{cases:[{...entry,annotations:[{...entry.annotations[0],page:9},{title:'D1',page:2,quote:texts[1],relevance:'irrelevant',relation:'not-confirmed'}]}]},retrieve:()=>({sources:[{documentId:'foreign',setId:'other',text:'invented',pages:[9]}],relations:[{documentId:'D1',status:'confirmed'}]})});
 assert.equal(r.cases[0].unavailableAnnotations.length,1);assert.deepEqual(r.cases[0].sourceViolations,['foreign']);assert.deepEqual(r.cases[0].falseConfirmations,['D1']);assert.equal(r.cases[0].metrics[1].knownPositiveRecall,null);
});

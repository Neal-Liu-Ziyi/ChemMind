import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPaperQuality,paperQualityFingerprint} from '../src/services/paper-quality-policy.mjs';
const card={documentId:'D',setId:'S',title:'Study',excerpts:[{chunkId:'C',text:'The catalyst showed deactivation.',pages:[2]}]};
const suite={cases:[{id:'known',question:'Which papers discuss deactivation?',mode:'topic',terms:['deactivation'],split:'development',reviewStatus:'proposed',judgmentCoverage:'partial',annotations:[{title:'Study',quote:card.excerpts[0].text,page:2,relevance:'relevant'}]}]};
test('negative-only controls can pass without positive recall, but retrieved negatives require checking',async()=>{
 const negative={cases:[{...suite.cases[0],terms:['magnetic recovery'],annotations:[{...suite.cases[0].annotations[0],relevance:'irrelevant'}]}]};
 const absent=await checkPaperQuality({cards:[card],pending:[]},negative);assert.equal(absent.regressions[0].status,'passed');assert.equal(absent.regressions[0].expectedPositive,false);assert.equal(absent.regressions[0].negativeCandidates,0);assert.equal(absent.overallRetrievalAccuracy,null);
 negative.cases[0].terms=['deactivation'];const found=await checkPaperQuality({cards:[card],pending:[]},negative);assert.equal(found.regressions[0].status,'needs-attention');assert.equal(found.regressions[0].negativeCandidates,1);assert.equal(found.regressions[0].relationMetrics.relationFalse,0);
});
test('automatic checks work without reviewer labels and do not claim whole-library or chemical accuracy',async()=>{
 const result=await checkPaperQuality({cards:[card],pending:[]},suite);assert.equal(result.status,'checked');assert.equal(result.regressions[0].status,'passed');assert.equal(result.overallRetrievalAccuracy,null);assert.equal(result.chemicalAccuracy,null);assert.equal(result.externalModelCalls,0);
});
test('missing source fields and missing known quote are visible; unrelated projects need no annotation',async()=>{
 const invalid=await checkPaperQuality({cards:[{...card,excerpts:[{...card.excerpts[0],pages:[]}]}],pending:[]},suite);assert.equal(invalid.status,'needs-attention');assert.equal(invalid.issues.length,1);
 const other=await checkPaperQuality({cards:[{...card,title:'Other topic'}],pending:[]},suite);assert.equal(other.status,'checked');assert.deepEqual(other.regressions,[]);
 const empty=await checkPaperQuality({cards:[],pending:[]},suite);assert.equal(empty.status,'empty');
 const pending=await checkPaperQuality({cards:[],pending:[{documentId:'D',title:'Study'}]},suite);assert.equal(pending.status,'preparing');
 assert.notEqual(paperQualityFingerprint({cards:[card],pending:[]},suite),paperQualityFingerprint({cards:[],pending:[{documentId:'D',title:'Study'}]},suite));
});

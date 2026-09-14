import test from 'node:test';
import assert from 'node:assert/strict';
import {freezeKnownPaperRegression,extendKnownPaperReferences} from '../src/services/paper-regression-suite.mjs';
import {validateEvaluationSuite,freezeIndependentEvaluation,evaluationHash,prepareEvaluationReviewDraft,sealEvaluationSuite,assertReviewedCorpus} from '../src/services/paper-evaluation-suite.mjs';
const old={corpusFingerprint:'old',cases:[{id:'Q1',groupId:'G',question:'What happened?',terms:['reaction'],mode:'topic',split:'held-out',exposure:'evaluation-only',reviewStatus:'reviewed',reviewer:'Historical reviewer',judgmentCoverage:'complete',annotations:[{documentId:'D',title:'Old title',page:1,quote:'A reaction was reported.',relevance:'relevant'}]}]};
const cards=[{documentId:'D',setId:'NEW',title:'Current title',excerpts:[{chunkId:'C',text:'A reaction was reported.',pages:[1]}]}];
test('reference additions preserve the sealed parent and cannot replace prior judgments or claim a new holdout',()=>{
 const sealed=sealEvaluationSuite(old),before=structuredClone(sealed),addition={caseId:'Q1',annotations:[{documentId:'D2',title:'Contrast',page:1,quote:'No reaction was performed.',relevance:'irrelevant'}]},draft=extendKnownPaperReferences(sealed,addition);
 assert.deepEqual(sealed,before);assert.equal(draft.reviewDraftOf.suiteHash,evaluationHash(sealed));assert.equal(draft.seal,undefined);assert.equal(draft.cases[0].reviewer,undefined);assert.equal(draft.cases[0].split,'development');assert.equal(draft.cases[0].annotations.length,2);
 const result=freezeKnownPaperRegression(draft,[...cards,{documentId:'D2',setId:'S2',title:'Contrast',excerpts:[{chunkId:'C2',text:'No reaction was performed.',pages:[1]}]}]);assert.equal(result.cases[0].annotations[1].relevance,'irrelevant');assert.throws(()=>freezeIndependentEvaluation(result));
 assert.throws(()=>extendKnownPaperReferences(sealed,{...addition,caseId:'unknown'}),/Unknown/);
 for(const change of [{documentId:'D'},{relevance:'negative'},{page:0},{quote:''}])assert.throws(()=>extendKnownPaperReferences(sealed,{...addition,annotations:[{...addition.annotations[0],...change}]}),/cannot replace/);
});
test('corpus sign-off binds a quote to its segment page rather than the whole cross-page chunk',()=>{
 const quote='A reaction was reported.',text=quote+' Other page.';
 const current=[{...cards[0],excerpts:[{text,pages:[1,2],segments:[{startUtf16:0,endUtf16:quote.length,member:{locators:[{pageNumber:1}]}},{startUtf16:quote.length,endUtf16:text.length,member:{locators:[{pageNumber:2}]}}]}]}];
 const suite=structuredClone(old);suite.corpusFingerprint='fixture';suite.cases[0].annotations[0].page=2;
 assert.throws(()=>assertReviewedCorpus(suite,current,'fixture'),/Invalid or stale/);
 suite.cases[0].annotations[0].page=1;assertReviewedCorpus(suite,current,'fixture');
});
test('rebasing preserves known questions and references without laundering an independent holdout or review',()=>{
 const frozen=structuredClone(old),suite=freezeKnownPaperRegression(old,cards,{createdAt:'2026-09-14T00:00:00Z'});assert.deepEqual(old,frozen);
 assert.equal(suite.cases[0].id,'Q1');assert.equal(suite.cases[0].split,'development');assert.equal(suite.cases[0].reviewStatus,'proposed');assert.equal(suite.cases[0].reviewer,undefined);assert.equal(suite.cases[0].annotations[0].title,'Current title');assert.equal(suite.regressionParent.suiteHash,evaluationHash(old));
 assert.throws(()=>freezeIndependentEvaluation(suite));
 const changed=structuredClone(suite);changed.cases[0].question='Changed';assert.throws(()=>validateEvaluationSuite(changed));
 const relabelled=structuredClone(suite);relabelled.cases[0].split='held-out';relabelled.cases[0].exposure='evaluation-only';const {regressionSnapshot,...payload}=relabelled;relabelled.regressionSnapshot.hash=evaluationHash(payload);assert.throws(()=>validateEvaluationSuite(relabelled));
 assert.throws(()=>freezeKnownPaperRegression(old,[{...cards[0],excerpts:[]}]),/cannot be rebound/);
});
test('reviewing a frozen regression creates a sealable derivative without changing its parent or exposure',()=>{
 const original=freezeKnownPaperRegression(old,cards),saved=structuredClone(original),draft=prepareEvaluationReviewDraft(original);
 assert.equal(draft.regressionSnapshot,undefined);assert.equal(draft.reviewDraftOf.freezeHash,original.regressionSnapshot.hash);assert.deepEqual(draft.regressionParent,original.regressionParent);
 draft.cases[0].reviewStatus='reviewed';draft.cases[0].reviewer='Fixture reviewer';draft.cases[0].judgmentCoverage='complete';
 assertReviewedCorpus(draft,cards,draft.corpusFingerprint);const sealed=sealEvaluationSuite(draft);validateEvaluationSuite(sealed);assert.deepEqual(original,saved);
 assert.throws(()=>freezeIndependentEvaluation(sealed));
 const changed=prepareEvaluationReviewDraft(sealed);changed.cases[0].split='held-out';changed.cases[0].exposure='evaluation-only';assert.throws(()=>validateEvaluationSuite(changed),/lineage/);
});

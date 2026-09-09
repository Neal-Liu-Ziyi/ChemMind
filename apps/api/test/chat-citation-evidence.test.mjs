import test from 'node:test';
import assert from 'node:assert/strict';
import {citationEvidence} from '../src/services/chat-citation-service.mjs';
import {renderLiteratureReview,selectEvidenceFacts,compactEvidenceFact,tokenSize} from '../src/services/literature-analysis-policy.mjs';
const region={pageNumber:3,bbox:[.1,.2,.8,.4]};
const source={id:'S13',title:'Study A',documentId:'D1',pageNumber:3,pages:[3],text:'Before. Activity decreased after reuse. After.',members:[{exactText:'Activity decreased after reuse.',locators:[region]}]};
const fact={sourceId:'S13',title:'Study A',documentId:'D1',quote:'Activity decreased after reuse.',claim:'A decrease was reported.',stance:'contrary',conditions:'Third cycle',pages:[3]};
test('citation evidence resolves saved original quotations and source regions, including old reports',()=>{
 const result=citationEvidence({citations:[source],analysisNotebook:{facts:[fact,{...fact,quote:'An invented quotation.'}]}},'S13');
 assert.equal(result.quotes.length,1);assert.equal(result.quotes[0].quote,fact.quote);assert.deepEqual(result.regions,[region]);assert.equal(result.context,source.text);
 assert.throws(()=>citationEvidence({citations:[source]},'S99'),/not found/);
 assert.equal(citationEvidence({citations:[source]},'S13').precision,'saved-context');
});
test('review rendering leads with scope, includes unassessed papers and never invents a project conclusion',()=>{
 const report=renderLiteratureReview({language:'zh',documents:[{id:'D1',title:'Study A'},{id:'D2',title:'Unread B'}],sources:[source],facts:[fact],output:{paperAssessments:[{documentId:'D1',relevance:'analogous',reason:'不同底物的类比信息',sourceIds:['S13']},{documentId:'D2',relevance:'unrelated',reason:'Unverified dismissal',sourceIds:['S13']}],gaps:['补读方法章节'],nextReads:['Study A 的实验方法']}});
 assert.match(report.answer,/^### 本次阅读范围/);assert.doesNotMatch(report.answer,/### 结论|Unverified dismissal/);assert.match(report.answer,/尚未纳入本轮阅读/);assert.match(report.answer,/Activity decreased after reuse/);assert.deepEqual(report.citationIds,['S13']);
});
test('report notebook includes later papers without discarding original quotations',()=>{
 const facts=[...Array.from({length:20},(_,i)=>({...fact,sourceId:`S${i+1}`,quote:('Original quotation '+i+' ').repeat(40)})),{...fact,sourceId:'S33',documentId:'D2',title:'Later paper',stance:'contrary'}];
 const selected=selectEvidenceFacts(facts,1000);assert.equal(selected[1].documentId,'D2');assert.ok(tokenSize(selected.map(compactEvidenceFact))<=1000);assert.equal(selected[0].quote,facts[0].quote);assert.equal(compactEvidenceFact(selected[0]).quoteTruncated,true);
});

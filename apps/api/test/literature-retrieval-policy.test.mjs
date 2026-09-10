import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyResearchChunk,validLocalQueries,prioritizeResearchChunks} from '../src/services/literature-retrieval-policy.mjs';
import {chooseAnalysisChunks} from '../src/services/literature-analysis-policy.mjs';
const row=text=>({id:'C',title:'A chemistry paper',kind:'paragraph',retrieval_text:text,source_objects:{locators:[{pageNumber:1}]},rank:0,ordinal:0});
test('publication metadata from the real failure is excluded without a blanket short-text rule',()=>{
 for(const text of ['Contents lists available at ScienceDirect','Available online at www.sciencedirect.com','molecules\n\nArticle','Received 17 May 2015; accepted 26 June 2015\nAvailable online 2 July 2015','Yan Zhou a , Shengli Niu a , Jing Li b','Keywords: catalyst; esterification','Department of Chemistry, University of Example'])assert.equal(classifyResearchChunk(row(text)).role,'metadata',text);
 assert.equal(classifyResearchChunk(row('Yield was 95%.')).role,'research');
 assert.equal(classifyResearchChunk(row('Available online in 2020. Abstract: Catalyst activity was measured in ethanol.')).role,'research');
 assert.equal(classifyResearchChunk({...row('95 %'),kind:'table'}).role,'research');
});
test('empty/generic local queries are not treated as searches and body ranking beats front matter',()=>{
 assert.deepEqual(validLocalQueries(['','   ','the project papers']),[]);assert.deepEqual(validLocalQueries(['benzoic acid esterification']),['benzoic acid esterification']);
 const selected=prioritizeResearchChunks([row('Contents lists available at ScienceDirect'),{...row('The catalyst was recycled under the experimental conditions.'),id:'body',ordinal:30}]);assert.deepEqual(selected.map(r=>r.id),['body']);
});
test('a shorter complete result excerpt can preserve coverage of a later paper',()=>{
 const first={...row('The catalyst was measured. '.repeat(60)),id:'long',document_id:'D1',rank:10};
 const shorter={...row('Yield was 95%.'),id:'short',document_id:'D1',rank:9};
 const second={...row('Activity decreased after reuse.'),id:'second',document_id:'D2',rank:1};
 const selected=chooseAnalysisChunks([first,shorter,second],{maxTokens:350,maxChunks:2});
 assert.deepEqual(selected.map(r=>r.id),['short','second']);assert.equal(selected[0].retrieval_text,'Yield was 95%.');
});

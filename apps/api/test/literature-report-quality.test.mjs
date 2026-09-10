import test from 'node:test';
import assert from 'node:assert/strict';
import {renderLiteratureReview,selectEvidenceFacts} from '../src/services/literature-analysis-policy.mjs';
import {classifyResearchChunk} from '../src/services/literature-retrieval-policy.mjs';
const documents=[{id:'LIT-fixture',title:'Catalyst stability study'}];
const sources=[{id:'S13',documentId:'LIT-fixture',title:documents[0].title,pages:[6]}];
const fact={sourceId:'S13',documentId:'LIT-fixture',title:documents[0].title,pages:[6],claim:'Activity declined during reuse.',quote:'Activity decreased after reuse.',conditions:'Three cycles.',stance:'supporting'};
test('legacy observations are not silently presented as support for an unspecified proposition',()=>{
 const report=renderLiteratureReview({output:{gaps:['Inspect LIT-fixture'],nextReads:[{documentId:'LIT-fixture',section:'Recycling results',reason:'Check each cycle.'}]},documents,sources,facts:[fact],language:'en'});
 assert.ok(report.answer.indexOf('Activity declined')>report.answer.indexOf('Reported observations and background'));
 assert.doesNotMatch(report.answer,/LIT-fixture/);assert.match(report.answer,/Catalyst stability study/);
});
test('named propositions and evidence origin accompany directional evidence without cutting sentences',()=>{
 const claim='A long retained observation. '.repeat(25)+'This is the complete ending.';
 const report=renderLiteratureReview({output:{gaps:[claim]},documents,sources,facts:[{...fact,claim,stance:'contrary',proposition:'Activity remains stable across reuse.',evidenceOrigin:'study-result'}],language:'en'});
 assert.match(report.answer,/Proposition.*Activity remains stable/);assert.match(report.answer,/Study result/);assert.equal(report.answer.split('This is the complete ending.').length,3);
});
test('limited evidence selection preserves a paper stability limitation ahead of its supporting background',()=>{
 const selected=selectEvidenceFacts([fact,{...fact,stance:'contrary',claim:'Deactivation observed.'}],150);
 assert.equal(selected[0].stance,'contrary');
});
test('reference-only paragraphs are filtered while a mixed result remains eligible',()=>{
 const entry='Lee, H.V., Yunus, R., 2011. Esterification over a catalyst. Fuel Process. Technol. 92, 2420-2428.';
 assert.equal(classifyResearchChunk({retrieval_text:entry+'\n\n'+entry}).reason,'reference-list');
 assert.equal(classifyResearchChunk({retrieval_text:entry+'\n\nThe catalyst was reused three times and retained activity.'}).role,'research');
});

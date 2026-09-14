import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSemanticObservations} from '../src/services/literature-semantic-policy.mjs';
import {buildLiteratureExperiments,validateExperimentReview,applyExperimentReviews} from '../src/services/literature-experiment-policy.mjs';
const evidence={documentId:'D',extractionId:'E',setId:'S',chunkId:'C',quote:'Source table',pages:[2]};
const table={id:'O',evidence,tableRows:[{row:1,blockId:'B',cells:[{cellId:'a',column:0,quote:'Catalyst A',pages:[2]},{cellId:'b',column:1,quote:'80',pages:[2]},{cellId:'c',column:2,quote:'95',pages:[2]}]},{row:2,blockId:'B',cells:[{cellId:'d',column:0,quote:'Catalyst B',pages:[2]},{cellId:'e',column:1,quote:'100',pages:[2]},{cellId:'f',column:2,quote:'72',pages:[2]}]}],tableContext:[{cellId:'h1',blockId:'B',row:0,column:0,quote:'Catalyst'},{cellId:'h2',blockId:'B',row:0,column:1,quote:'Temperature (°C)'},{cellId:'h3',blockId:'B',row:0,column:2,quote:'Yield (%)'},{quote:'b Isolated yield; c Reported by Smith.',pages:[2]}]};
test('table values bind only to exact columns within the same row and keep footnote ambiguity',()=>{
 const entries=buildLiteratureExperiments([table]);assert.equal(entries.length,2);assert.deepEqual(entries[0].fields.map(f=>f.raw),['Catalyst A','80','95']);assert.deepEqual(entries[1].fields.map(f=>f.raw),['Catalyst B','100','72']);assert.equal(entries[0].fields[2].role,'yield-unspecified');assert.equal(entries[0].origin,'unclear');assert.equal(entries[0].formalExperiment,false);assert.match(entries[0].qualifiers[0].quote,/Reported by Smith/);
 const missing={...table,tableContext:[]};assert.equal(buildLiteratureExperiments([missing]).length,0);
 const ambiguous={...table,tableContext:[...table.tableContext,{cellId:'other',blockId:'B',row:0,column:2,quote:'Conversion (%)'}]};assert.equal(buildLiteratureExperiments([ambiguous]).length,0);
});
test('explicit one-statement candidates do not merge sentences, predictions or comparisons',()=>{
 const build=text=>buildSemanticObservations({documentId:'D',extractionId:'E',setId:'S',excerpts:[{chunkId:'C',kind:'paragraph',pages:[2],text}]}).experiments;
 assert.equal(build('In this study, esterification with catalyst A gave 95% yield at 80 °C for 2 h.').length,1);
 for(const text of ['The catalyst gave 95% yield at 80 °C.','In this study, catalyst A gave 95% yield at 80 °C compared with 70% at 90 °C.','In this study, esterification was performed at 80 °C. The yield was 95%.','In this study, the predicted yield was 95% at 80 °C.'])assert.equal(build(text).length,0);
});
test('hypothetical or explicitly unperformed conditions cannot become a reported experiment candidate',()=>{
 const build=text=>buildSemanticObservations({documentId:'D',extractionId:'E',setId:'S',excerpts:[{chunkId:'C',kind:'paragraph',pages:[2],text}]});
 for(const text of ['If we used catalyst A at 80 °C, the yield could reach 95%.','In this study, we propose a yield of 95% at 80 °C.','In this study, a yield of 95% at 80 °C was not obtained.','In this study, a 95% yield at 80 °C was expected.']){
  const result=build(text);assert.ok(result.records.length);assert.equal(result.experiments.length,0,text);
 }
 const actual=build('In this study, we measured a conversion of 0% at 80 °C.');assert.equal(actual.experiments.length,1);assert.equal(actual.experiments[0].fields.at(-1).raw,'0%');
});
test('merged numeric rows are withheld and reuse cycles are not catalyst identities',()=>{
 const broken=structuredClone(table);broken.tableRows[0].cells[2].quote='95 72 66 40';const issues=[];
 assert.equal(buildLiteratureExperiments([broken],issues).length,1);assert.equal(issues[0].reason,'table-value-layout-unresolved');
 const cycles=structuredClone(table);cycles.tableContext[0].quote='Catalyst reuse';cycles.tableRows[0].cells[0].quote='Fresh';
 assert.equal(buildLiteratureExperiments([cycles])[0].fields[0].role,'reuse-cycle');
});
test('corrections are source-bound, history survives regeneration, and retraction/restoration is reversible',()=>{
 const entry=buildLiteratureExperiments([table])[0],card={setId:'S',observations:{experiments:[entry]}};
 const input={setId:'S',entryId:entry.id,sourceFingerprint:entry.sourceFingerprint,expectedVersion:0,requestId:'request-123',action:'correct',origin:'this-study',fieldRoles:entry.fields.map(f=>({id:f.id,role:f.role==='yield-unspecified'?'isolated-yield':f.role})),reason:'Verified the original footnote.'};
 validateExperimentReview(input,entry);assert.throws(()=>validateExperimentReview({...input,sourceFingerprint:'wrong'},entry),/来源已改变/);assert.throws(()=>validateExperimentReview({...input,fieldRoles:[{id:'foreign',role:'yield-unspecified'}]},entry),/已有来源/);
 const row={chunk_set_id:'S',entry_id:entry.id,source_fingerprint:entry.sourceFingerprint,version:1,action:'correct',reason:input.reason,payload:{origin:input.origin,fieldRoles:input.fieldRoles}};
 const corrected=applyExperimentReviews(card,[row]).observations.experiments[0];assert.equal(corrected.fields[2].role,'isolated-yield');assert.equal(corrected.automatic.fields[2].role,'yield-unspecified');assert.equal(entry.fields[2].role,'yield-unspecified');
 const withdrawn={...row,version:2,action:'retract',payload:{}};
 assert.equal(applyExperimentReviews(card,[row,withdrawn]).observations.experiments[0].status,'retracted');
 const restored=applyExperimentReviews(card,[row,withdrawn,{...withdrawn,version:3,action:'restore'}]).observations.experiments[0];assert.equal(restored.status,'active');assert.equal(restored.fields[2].role,'isolated-yield');assert.equal(restored.reviewHistory.length,3);
 const stale=applyExperimentReviews({...card,setId:'new'},[row]);assert.equal(stale.reviewSummary.staleReviews,1);assert.equal(stale.observations.experiments[0].reviewVersion,0);
});

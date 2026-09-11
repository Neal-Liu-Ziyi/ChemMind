import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSemanticObservations,observationOrigin,observationQuantities} from '../src/services/literature-semantic-policy.mjs';
const excerpt=(text,extra={})=>({chunkId:'C1',kind:'paragraph',pages:[2],text,members:[],contextMembers:[],...extra});
const build=(excerpts,max)=>buildSemanticObservations({documentId:'D',setId:'S',extractionId:'E',excerpts},max);
test('source observations retain original decimal values and do not assign experiments from co-occurrence',()=>{
 const text='In this study, esterification of benzoic acid with ethanol was performed at 80 °C for 2.5 h using 5 wt% catalyst. The isolated yield was 95.4%.';
 const result=build([excerpt(text)]);assert.equal(result.records.length,2);
 const condition=result.records[0];assert.equal(condition.origin,'this-study');assert.equal(condition.experimentId,null);
 assert.deepEqual(condition.quantities.map(q=>q.raw),['80 °C','2.5 h','5 wt%']);assert.ok(condition.entities.every(e=>e.experimentalRole==='unresolved'));
 assert.deepEqual(result.records[1].measurementKinds,['isolated-yield']);assert.equal(result.records[1].quantities[0].valueText,'95.4');
 for(const r of result.records){assert.equal(text.slice(r.evidence.startUtf16,r.evidence.endUtf16),r.evidence.quote);assert.equal(r.reviewStatus,'unreviewed');}
});
test('cited, mixed and unmarked origins do not become this-study measurements',()=>{
 assert.equal(observationOrigin('Smith et al. reported 95% yield.'),'cited-work');
 assert.equal(observationOrigin('In this study, we compared our results with earlier work.'),'mixed');
 assert.equal(observationOrigin('The catalyst yielded 90%.'),'unclear');
 assert.equal(observationOrigin('The catalyst dosage was studied by single-factor experiments.'),'unclear');
 assert.equal(observationOrigin('The product was measured by titration (Lin et al., 2021).'),'unclear');
 const records=build([excerpt('The experimental yield was 98.2%, close to the predicted value of 98.4%. No conversion was observed at 25 °C.')]).records;
 assert.equal(records[0].interpretation,'mixed-predicted-and-reported');assert.deepEqual(records[0].quantities.map(q=>q.raw),['98.2%','98.4%']);assert.equal(records[1].quantities.length,1);assert.match(records[1].evidence.quote,/No conversion/);
});
test('table cells remain separate rows with source context, never inferred as one reaction',()=>{
 const text='Yield (%)\nIsolated yield based on acid.\nA 95\nB 72';
 const member=(id,row,column,exactText)=>({cellId:id,blockId:'B',row,column,exactText,locators:[{pageNumber:3}]});
 const e=excerpt(text,{kind:'table',members:[member('a',1,0,'A'),member('b',1,1,'95'),member('c',2,0,'B'),member('d',2,1,'72')],contextMembers:[member('h',0,1,'Yield (%)')]});
 const r=build([e]).records[0];assert.equal(r.tableRows.length,2);assert.equal(r.tableRows[0].cells[1].quote,'95');assert.equal(r.tableRows[1].cells[1].quote,'72');assert.equal(r.tableContext[0].quote,'Yield (%)');assert.equal(r.origin,'unclear');assert.deepEqual(r.quantities,[]);assert.equal(r.experimentId,null);
});
test('numbers without science labels and image text do not become observations; limits and duplicates are explicit',()=>{
 assert.equal(build([excerpt('4500 4000 3500 bamboo 300 °C',{kind:'figure'}),excerpt('Received 12 May 2020 and accepted 30 June 2020.')]).records.length,0);
 const result=build([excerpt('The yield was 80%. The conversion was 90%. The selectivity was 95%.'),excerpt('The yield was 80%.',{chunkId:'C2'})],1);
 assert.equal(result.records.length,1);assert.equal(result.coverage.omittedRecords,2);
 assert.deepEqual(observationQuantities('80 °C, 350 K, 2 h, 500 rpm, 1 MPa').map(q=>q.kind),['temperature','temperature','time','stirring','pressure']);
});

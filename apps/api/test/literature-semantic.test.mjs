import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSemanticObservations,observationOrigin,observationOriginCues,observationQuantities,sourceOperationMentions} from '../src/services/literature-semantic-policy.mjs';
import {explicitChemicalRoleStatements} from '../src/services/literature-role-policy.mjs';
test('operation wording separates stirring and separation while retaining negation and target uncertainty',()=>{
 const text='The mixture was magnetically stirred. The catalyst was separated by centrifugation, washed and dried.';
 const mentions=sourceOperationMentions(text);assert.deepEqual(mentions.map(m=>m.kind),['magnetic-stirring','centrifugation','washing','drying']);
 for(const m of mentions){assert.equal(text.slice(m.startUtf16,m.endUtf16),m.quote);assert.equal(m.assertion,'not-assessed');assert.equal(m.target,'unresolved');}
 for(const phrase of ['If magnetic separation were used, recovery might improve.','The solid was not recovered using an external magnet.','未采用磁性分离。'])assert.equal(sourceOperationMentions(phrase)[0].kind,'magnetic-separation');
 assert.deepEqual(sourceOperationMentions('The magnetron and magnetic field strength were characterized.'),[]);
 assert.deepEqual(sourceOperationMentions('样品经过滤、洗涤、干燥。').map(m=>m.kind),['filtration','washing','drying']);
});
test('role subjects retain balanced material labels across sentence boundaries',()=>{
 const text='The reaction proceeded. Sulfonated biochars (OPS-AC and CK-AC) and diatomaceous earth (DE-AC) were used as the catalyst.';
 const roles=explicitChemicalRoleStatements(text);assert.equal(roles.length,1);assert.equal(roles[0].subjectText,'Sulfonated biochars (OPS-AC and CK-AC) and diatomaceous earth (DE-AC)');
 assert.equal(text.slice(roles[0].startUtf16,roles[0].endUtf16),roles[0].quote);
 for(const subject of ['CK-AC) and diatomaceous earth (DE-AC)','material (A','material [A)','material {A'])assert.deepEqual(explicitChemicalRoleStatements(`${subject} was used as a catalyst.`),[]);
});
const excerpt=(text,extra={})=>({chunkId:'C1',kind:'paragraph',pages:[2],text,members:[],contextMembers:[],...extra});
const build=(excerpts,max)=>buildSemanticObservations({documentId:'D',setId:'S',extractionId:'E',excerpts},max);
test('explicit role statements retain subject text and offsets without claiming molecular or experimental identity',()=>{
 const text='In this study, sulfonated biochars (OPS-AC and CK-AC) were used as the catalyst for esterification.';
 const result=build([excerpt(text)]),record=result.records[0],claim=record.roleStatements[0];
 assert.equal(claim.subjectText,'sulfonated biochars (OPS-AC and CK-AC)');assert.equal(claim.statedRole,'catalyst');assert.equal(claim.usageContext,'reaction');assert.equal(claim.identityStatus,'unresolved');assert.equal(record.origin,'this-study');assert.equal(record.experimentId,null);assert.equal(result.experiments.length,0);
 assert.equal(record.evidence.quote.slice(claim.startUtf16,claim.endUtf16),claim.quote);assert.ok(record.categories.includes('chemical-role'));
 const analytical=explicitChemicalRoleStatements('Deuterated methanol was employed as the solvent for NMR spectroscopy.')[0];assert.equal(analytical.subjectText,'Deuterated methanol');assert.equal(analytical.usageContext,'analytical');
 assert.equal(explicitChemicalRoleStatements('TMS was used as an internal standard.')[0].statedRole,'internal-standard');
 for(const denied of ['Methanol was not used as a solvent.','If methanol was used as a solvent, this would change the result.','It was assumed that methanol was used as a solvent.','Methanol may be used as a solvent.','The solvent and catalyst were compared.','15) were used as catalysts.','They were used as catalysts.','A, B, and C were used as catalysts.'])assert.deepEqual(explicitChemicalRoleStatements(denied),[],denied);
});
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
test('explicit author/report cues tolerate punctuation and PDF spacing without inferring origin from citations alone',()=>{
 for(const text of ['Zheng et al., reported 98% conversion.','Kirumakki et al., obtained a 90% conversion.','Smith et al. [12], measured 70% conversion.']){
  assert.equal(observationOrigin(text),'cited-work');for(const cue of observationOriginCues(text))assert.equal(text.slice(cue.startUtf16,cue.endUtf16),cue.quote);
 }
 for(const text of ['We also used a GC-FID.','we  next  investigated the catalyst at 80 °C.','We further employed an external calibration.','We detected a conversion of 70%.'])assert.equal(observationOrigin(text),'this-study');
 for(const text of ['We might have used GC-FID.','We did not measure the conversion.','The yield was determined by NMR (Lin et al., 2021).','Smith et al. may have reported 90% yield.'])assert.equal(observationOrigin(text),'unclear');
 assert.equal(observationOrigin('We also measured conversion, unlike Smith et al., reported in earlier work.'),'mixed');
 const result=build([excerpt('We also used a GC-FID. Zheng et al., reported 98% conversion.')]);
 for(const record of result.records){for(const cue of record.originCues)assert.equal(record.evidence.quote.slice(cue.startUtf16,cue.endUtf16),cue.quote);assert.equal(record.experimentId,null);assert.equal(record.reviewStatus,'unreviewed');}
 assert.ok(result.records.some(r=>r.origin==='cited-work'));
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

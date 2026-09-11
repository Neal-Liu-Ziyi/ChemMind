import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCompoundReferences} from '../src/services/literature-reference-policy.mjs';
import {buildSemanticObservations} from '../src/services/literature-semantic-policy.mjs';
const context={documentId:'D',setId:'S',extractionId:'E'};
const excerpt=(text,extra={})=>({chunkId:'C',kind:'paragraph',text,pages:[2],section:['Results'],segments:[{startUtf16:0,endUtf16:text.length,member:{blockId:'B'}}],...extra});
test('explicit number/name definitions resolve a compound subject without treating tables, citations or percentages as compounds',()=>{
 const e=excerpt('Initially, benzoic acid (1) was selected. Compound 1 was used. In the experimental procedure, 1 has been refluxed with methanol. Table 1 was obtained. See [1], Fig. 2 and 95% yield. Ethanol (99%) was used.');
 const result=resolveCompoundReferences([e],context);assert.equal(result.definitions.length,1);assert.equal(result.definitions[0].name,'benzoic acid');assert.equal(result.references.length,2);assert.ok(result.references.every(r=>r.entityId==='benzoic-acid'&&r.status==='source-linked-unreviewed'&&r.experimentalRole==='unresolved'));
 for(const r of [...result.definitions,...result.references])assert.equal(e.text.slice(r.evidence.startUtf16,r.evidence.endUtf16),r.evidence.quote);
 assert.equal(resolveCompoundReferences([excerpt('The product 95% was reported. A substrate 1.0 mmol was added. Compound 1-3 was listed.')],context).references.length,0);
});
test('conflicting definitions, cited scopes and undefined labels remain unresolved',()=>{
 const entries=[excerpt('Benzoic acid (1) was selected. Ethanol (1) was also labelled. Compound 1 was used. Product 3 was obtained.')];
 const result=resolveCompoundReferences(entries,context);assert.equal(result.references[0].status,'ambiguous');assert.equal(result.references[1].status,'undefined');assert.equal(result.references[0].entityId,undefined);
 const cited=resolveCompoundReferences([excerpt('Smith et al. previously studied benzoic acid (1). Compound 1 was reacted.')],context);assert.equal(cited.definitions.length,0);assert.equal(cited.references[0].status,'cited-scope-unresolved');
 const other=resolveCompoundReferences([excerpt('Compound 1 was used.')],{...context,documentId:'other'});assert.equal(other.references[0].status,'undefined');
});
test('a named salt or different substituted acid is not resolved as benzoic acid',()=>{
 assert.equal(resolveCompoundReferences([excerpt('4-nitrobenzoic acid (1) was studied. Compound 1 was used.')],context).definitions.length,0);
 assert.equal(resolveCompoundReferences([excerpt('Benzoic acid sodium salt (1) was studied. Compound 1 was used.')],context).definitions.length,0);
});
test('cross-sentence association requires explicit continuation, contiguous text and one original block',()=>{
 const first='In this study, esterification with catalyst A was performed at 80 °C for 2 h. ',last='Under these conditions, the isolated yield was 95%.';
 const build=e=>buildSemanticObservations({...context,excerpts:[e]}).experiments.filter(e=>e.binding==='explicit-continuation');
 const e=excerpt(first+last);const entries=build(e);assert.equal(entries.length,1);assert.deepEqual(entries[0].fields.map(f=>f.raw),['80 °C','2 h','95%']);assert.equal(entries[0].evidenceUnits.length,2);assert.notEqual(entries[0].fields[0].source.observationId,entries[0].fields[2].source.observationId);
 assert.equal(build(excerpt(first+'The isolated yield was 95%.')).length,0);
 assert.equal(build(excerpt(first+'A separate reaction was tested. '+last)).length,0);
 assert.equal(build(excerpt(first+last,{segments:[{startUtf16:0,endUtf16:first.length,member:{blockId:'B1'}},{startUtf16:first.length,endUtf16:first.length+last.length,member:{blockId:'B2'}}]})).length,0);
 assert.equal(build(excerpt(first+last,{segments:[{startUtf16:0,endUtf16:first.length+last.length,member:{}}]})).length,0);
 assert.equal(build(excerpt(first+last.replace('95%','95% compared with 70%'))).length,0);
 assert.equal(build(excerpt(first.replace('In this study,','Smith et al. reported that')+last)).length,0);
 assert.equal(build(excerpt(first+last.replace('isolated','predicted'))).length,0);
 assert.equal(build(excerpt(first+last.replace('was 95%','could be 95%'))).length,0);
 assert.equal(build(excerpt(first+last.replace('95%','95% [23]'))).length,0);
});

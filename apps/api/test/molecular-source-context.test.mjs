import test from 'node:test';
import assert from 'node:assert/strict';
import {molecularSourceContext,refreshMolecularExperimentLinks} from '../src/services/molecular-source-context.mjs';
const quote='This reaction gave 80% yield at 80 °C (Scheme 1).';
const reference={relation:'references',status:'resolved',fromBlockId:'P',toBlockId:'F',mention:'Scheme 1',startUtf16:quote.indexOf('Scheme 1'),endUtf16:quote.indexOf('Scheme 1')+8};
const card={documentId:'D',setId:'S',extractionId:'X',excerpts:[{chunkId:'C',text:quote,segments:[{startUtf16:0,endUtf16:quote.length,member:{blockId:'P',startUtf16:0,endUtf16:quote.length}}]}],observations:{experiments:[{id:'E',status:'active',sourceFingerprint:'FP',origin:'this-study',reviewStatus:'unreviewed',evidence:{chunkId:'C',startUtf16:0,endUtf16:quote.length,quote,pages:[2]}}]}};
const structure={blocks:[{id:'F',kind:'figure',content:{},locators:[{pageNumber:2}]},{id:'CAP',kind:'caption',content:{text:'Scheme 1. A proposed reaction mechanism.'},locators:[{pageNumber:2}]},{id:'P',kind:'paragraph',content:{text:quote},locators:[{pageNumber:2}]}],links:[{relation:'caption_of',status:'resolved',fromBlockId:'CAP',toBlockId:'F'},reference]};
test('molecular contexts preserve whole-figure source links without promoting mechanisms or compound roles',()=>{
 const context=molecularSourceContext(card,structure,'F');assert.equal(context.kind,'mechanism');assert.equal(context.references[0].quote,quote);assert.equal(context.experiments[0].entryId,'E');assert.equal(context.experiments[0].binding,'entry-explicitly-references-whole-figure');assert.equal(context.experimentalRole,undefined);
 const updated=refreshMolecularExperimentLinks({...card,observations:{experiments:[{...card.observations.experiments[0],status:'retracted'}]}},context);assert.equal(updated.experiments.length,0);assert.notEqual(updated.hash,context.hash);
 const cited=refreshMolecularExperimentLinks({...card,observations:{experiments:[{...card.observations.experiments[0],origin:'cited-work',reviewVersion:1}]}},context);assert.equal(cited.experiments[0].origin,'cited-work');assert.notEqual(cited.hash,context.hash);
});
test('ambiguous, stale, wrong-figure and nearby-only text cannot become a figure experiment link',()=>{
 for(const link of [{...reference,status:'ambiguous'},{...reference,toBlockId:'OTHER'},{...reference,startUtf16:0}])assert.equal(molecularSourceContext(card,{...structure,links:[structure.links[0],link]},'F').references.length,0);
 const nearby=structuredClone(card);nearby.observations.experiments[0].evidence={chunkId:'C',startUtf16:0,endUtf16:13,quote:quote.slice(0,13),pages:[2]};assert.equal(molecularSourceContext(nearby,structure,'F').experiments.length,0);
 const unmapped=structuredClone(card);unmapped.excerpts[0].segments[0].member.blockId='OTHER';assert.equal(molecularSourceContext(unmapped,structure,'F').experiments.length,0);
 const changed=structuredClone(structure);changed.blocks[1].content.text='Scheme 1. Reactions tested in this work.';assert.equal(molecularSourceContext(card,changed,'F').kind,'study-reactions');
 const ambiguous=structuredClone(structure);ambiguous.links[0].status='ambiguous';assert.equal(molecularSourceContext(card,ambiguous,'F').kind,'unspecified');
 changed.blocks[1].content.text='Scheme 1. Reactions not tested in this work.';assert.equal(molecularSourceContext(card,changed,'F').kind,'unspecified');
});

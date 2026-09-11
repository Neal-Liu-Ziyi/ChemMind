import test from 'node:test';
import assert from 'node:assert/strict';
import {extractLiteratureStructures} from '../src/services/literature-structure-candidates.mjs';
import {searchProjectStructures} from '../src/services/project-structure-search.mjs';
const card={documentId:'D',extractionId:'X',setId:'SET',title:'Study',excerpts:[{chunkId:'C',kind:'paragraph',ordinal:0,section:['Methods'],pages:[2],text:'Recorded compound. SMILES: CCO Other conditions remain unknown.'}]};
test('literal paper SMILES retain exact quotes and pages while roles and diagram identity stay unreviewed',async()=>{
 const structure={blocks:[{id:'F',kind:'figure',content:{assets:[{filename:'asset-1.png',sha256:'abc'}]},locators:[{pageNumber:3}]},{id:'CAP',kind:'caption',content:{text:'Scheme 1. Chemical structures of the compounds.'}}],links:[{relation:'caption_of',from_block_id:'CAP',to_block_id:'F'}]};
 const result=await extractLiteratureStructures(card,structure);assert.equal(result.entries.length,1);assert.equal(result.entries[0].canonicalSmiles,'CCO');assert.equal(result.entries[0].source.quote,'SMILES: CCO');assert.deepEqual(result.entries[0].source.pages,[2]);assert.equal(result.entries[0].experimentalRole,'unresolved');assert.equal(result.entries[0].reviewStatus,'unreviewed');assert.equal(result.imageRegions[0].smiles,null);assert.equal(result.imageRegions[0].status,'recognition-required');
 const repaired=await extractLiteratureStructures(card,{blocks:structure.blocks.map(b=>b.id==='F'?{...b,kind:'scheme'}:b),links:[{relation:'caption_of',fromBlockId:'CAP',toBlockId:'F',status:'resolved'}]});assert.equal(repaired.imageRegions.length,1);
 const source=result.entries[0],candidate={...result.profile,id:source.id,encodingId:result.profile.hash,documentId:'D',title:'Study',source:source.source,canonicalSmiles:source.canonicalSmiles,morganFingerprint:source.morganFingerprint,role:'unresolved',origin:'literal-literature-smiles'};let verified=0;
 const found=await searchProjectStructures('P','SMILES: CCO',{candidates:async()=>[],paperCandidates:async()=>({candidates:[candidate],pendingImages:1,unparsedDocuments:0}),verifyPapers:async(p,s)=>{assert.equal(p,'P');assert.equal(s[0].text,'SMILES: CCO');verified++;}});assert.equal(found.sources[0].kind,'full-text');assert.equal(found.sources[0].role,'unresolved');assert.equal(found.sources[0].exactCanonicalMatch,true);assert.equal(found.trace.pendingImageRegions,1);assert.equal(verified,1);
});
test('only explicitly labelled SMILES cells are extracted and invalid strings stay invalid',async()=>{
 const header={cellId:'h',blockId:'T',row:0,column:1,exactText:'SMILES',locators:[{pageNumber:1}]},cell={cellId:'c',blockId:'T',row:1,column:1,exactText:'CCO',locators:[{pageNumber:1}]};
 const result=await extractLiteratureStructures({...card,excerpts:[{chunkId:'T',kind:'table',section:[],text:'Name | SMILES\nEthanol | CCO',pages:[1],contextMembers:[header],members:[cell]},{chunkId:'BAD',kind:'paragraph',section:[],pages:[2],text:'SMILES: invalidString'}]},null);
 assert.equal(result.entries.filter(e=>e.status==='parsed').length,1);assert.equal(result.entries.filter(e=>e.status==='invalid').length,1);
 const unlabeled=await extractLiteratureStructures({...card,excerpts:[{chunkId:'T',kind:'table',text:'Ethanol | CCO',pages:[1],members:[cell],contextMembers:[]}]},null);assert.equal(unlabeled.entries.length,0);
});

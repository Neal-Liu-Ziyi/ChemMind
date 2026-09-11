import test from 'node:test';
import assert from 'node:assert/strict';
import {repairVisualAssociations,visualReferencesForBlocks} from '../src/services/visual-association-policy.mjs';
import {buildLiteratureChunks} from '../src/services/literature-chunk-policy.mjs';
const block=(id,kind,text,bbox,page=1)=>({id,kind,ordinal:Number(id.slice(1))||0,content:{text,assets:['figure','scheme'].includes(kind)?[{filename:`asset-${id.slice(1)}.png`}]:[]},locators:bbox?[{pageNumber:page,bbox}]:[],annotations:[],sectionPath:[]});
const fixture=()=>({id:'E',documentId:'D',blocks:[block('B1','figure','',[.1,.1,.9,.3]),block('B2','caption','Fig. 1. Spectra.',[.2,.32,.8,.34]),block('B3','figure','',[.1,.37,.9,.55]),block('B4','caption','Fig. 2. Stability.',[.2,.57,.8,.59]),block('B5','paragraph','The spectra in Fig. 1a show the measured response.',[.1,.7,.9,.75])],links:[{from_block_id:'B2',to_block_id:'B3',relation:'caption_of',status:'resolved'}],issues:[]});
test('geometry repairs a caption assigned to the following figure and subfigure references point to the whole source',()=>{
 const input=fixture(),result=repairVisualAssociations(input),ref=visualReferencesForBlocks(result,['B5'])[0];
 assert.equal(ref.targetId,'B1');assert.equal(ref.panel,'a');assert.equal(ref.captions[0].quote,'Fig. 1. Spectra.');assert.equal(ref.assets[0].filename,'asset-1.png');assert.equal(input.links[0].to_block_id,'B3');
 assert.equal(repairVisualAssociations(result),result);
 const chunks=buildLiteratureChunks(input);const fig=chunks.chunks.find(c=>c.sourceBlockIds[0]==='B1');assert.match(fig.retrievalText,/Fig. 1/);assert.doesNotMatch(chunks.chunks.find(c=>c.sourceBlockIds[0]==='B3').retrievalText,/Spectra/);assert.equal(chunks.chunks.find(c=>c.members.some(m=>m.blockId==='B5')).visualReferences[0].targetId,'B1');
});
test('ambiguous same-page candidates do not choose an image and neighboring columns or pages are excluded',()=>{
 const input=fixture();input.blocks.push(block('B6','figure','',[.1,.1,.9,.3]));const result=repairVisualAssociations(input);assert.equal(visualReferencesForBlocks(result,['B5'])[0].status,'ambiguous');assert.equal(visualReferencesForBlocks(result,['B5'])[0].assets.length,0);
 const offPage={...fixture(),links:[],blocks:[block('B1','figure','',[.1,.1,.4,.3],2),block('B2','caption','Fig. 1. Caption.',[.6,.32,.9,.34]),block('B5','paragraph','Fig. 1a is cited.',[.1,.7,.9,.75])]};assert.equal(visualReferencesForBlocks(repairVisualAssociations(offPage),['B5'])[0].targetId,null);
 offPage.links=[{fromBlockId:'B2',toBlockId:'B1',relation:'caption_of',status:'resolved'}];assert.equal(visualReferencesForBlocks(repairVisualAssociations(offPage),['B5'])[0].targetId,null);
});
test('table captions may precede tables; duplicate numbered captions keep body references unresolved',()=>{
 const input={id:'E',blocks:[block('B1','caption','Table 1. Conditions.',[.1,.1,.9,.12]),block('B2','table','',[.1,.14,.9,.4]),block('B3','paragraph','Table 1 lists conditions.',[.1,.8,.9,.85])],links:[]};
 assert.equal(visualReferencesForBlocks(repairVisualAssociations(input),['B3'])[0].targetId,'B2');
 input.blocks.push(block('B4','caption','Table 1. Supplement.',[.1,.1,.9,.12],2),block('B5','table','',[.1,.14,.9,.4],2));assert.equal(visualReferencesForBlocks(repairVisualAssociations(input),['B3'])[0].status,'ambiguous');
});
test('explicit parser associations remain traceable when usable geometry is absent',()=>{
 const input={id:'E',blocks:[block('B1','scheme','',null),block('B2','caption','Scheme 1. Reaction.',null)],links:[{fromBlockId:'B2',toBlockId:'B1',relation:'caption_of',status:'resolved'}]};
 const result=repairVisualAssociations(input);assert.equal(result.visualAssociations.resolutions[0].basis,'parser-unverified');assert.equal(result.visualAssociations.resolutions[0].targetId,'B1');
});

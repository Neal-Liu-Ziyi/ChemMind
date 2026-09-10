import test from 'node:test';
import assert from 'node:assert/strict';
import {groupFigureLabels,FIGURE_TEXT_POLICY} from '../src/services/figure-text-policy.mjs';
import {buildLiteratureChunks} from '../src/services/literature-chunk-policy.mjs';
import {chunkEmbeddingInput} from '../src/services/chunk-dense-policy.mjs';
import {runChunkMaintenanceTick} from '../src/services/chunk-maintenance-service.mjs';
const at=(bbox,pageNumber=4)=>({pageNumber,bbox});
const block=(id,kind,text,locators)=>({id,kind,ordinal:Number(id.replace(/\D/g,''))||0,content:{text,assets:kind==='figure'?[{filename:'chart.png'}]:[]},locators,annotations:[],sectionPath:[]});
const figure=()=>block('B1','figure','',[at([.1,.1,.9,.4])]);
const label=(id,text,bbox=[.2,.2,.25,.22])=>block(id,'paragraph',text,[at(bbox)]);
const extraction=blocks=>({id:'EXT-visual',documentId:'D',sourceHash:'pdf',outputHash:'parsed',blocks,links:[],issues:[]});
test('axis ticks and named labels belong to the image, not standalone body evidence or embeddings',()=>{
 const e=extraction([figure(),label('B2','4500'),label('B3','bamboo'),label('B4','Wavenumber/cm -1',[.2,.39,.35,.402]),block('B5','caption','Fig. 1. FTIR spectra.',[at([.1,.42,.9,.44])]),label('B6','Conversion was 95% at 350 °C.',[.1,.5,.9,.52])]);
 e.links=[{fromBlockId:'B5',toBlockId:'B1',relation:'caption_of',status:'resolved'}];
 const m=buildLiteratureChunks(e),fig=m.chunks.find(c=>c.kind==='figure');
 assert.equal(m.profile.visualTextPolicy,FIGURE_TEXT_POLICY);
 assert.equal(m.summary.figureLabels,3);assert.equal(fig.assets[0].filename,'chart.png');
 assert.deepEqual(fig.visualMembers.map(m=>m.exactText),['4500','bamboo','Wavenumber/cm -1']);
 assert.equal(fig.retrievalText,'Fig. 1. FTIR spectra.');
 const reps=new Map(m.representations.map(r=>[r.id,r]));
 for(const member of fig.visualMembers)assert.equal(reps.get(member.representationId).text.slice(member.startUtf16,member.endUtf16),member.exactText);
 assert.ok(m.chunks.some(c=>c.retrievalText==='Conversion was 95% at 350 °C.'));
 for(const c of m.chunks){const row={...c,retrieval_text:c.retrievalText,source_objects:{locators:c.locators},title:'Paper'};assert.doesNotMatch(row.retrieval_text,/4500|bamboo|Wavenumber/);const input=chunkEmbeddingInput(row,{maxCharacters:12000});if(input)assert.doesNotMatch(input.text,/4500|bamboo|Wavenumber/);}
});
test('a label-only image stays visible with source mappings but is not text-search eligible',()=>{
 const m=buildLiteratureChunks(extraction([figure(),label('B2','300 °C')]));
 assert.equal(m.chunks.length,1);assert.equal(m.chunks[0].eligible,false);assert.equal(m.chunks[0].retrievalText,'');assert.equal(m.chunks[0].visualMembers.length,1);
});
test('geometry distinguishes nearby prose, another page, numeric tables, captions, and uncertain layouts',()=>{
 const fig=figure(),outside=label('B2','4500',[.2,.45,.25,.47]),otherPage={...label('B3','350 °C'),locators:[at([.2,.2,.25,.22],5)]};
 const caption=block('B4','caption','Fig. 1. 95% yield',[at([.2,.2,.3,.22])]);
 const table=block('B5','table','',[at([.3,.25,.7,.35])]),cell=label('B6','95.4',[.4,.28,.45,.30]);
 const long=label('B7','Measured yield was 95% under the reported conditions. '.repeat(5));
 const missing={...label('B8','1000'),locators:[]},invalid={...label('B9','2000'),locators:[at([.3,.2,.2,.25])]};
 const multi={...label('B10','bamboo'),locators:[at([.2,.2,.25,.22]),at([.2,.5,.25,.52])]};
 const result=groupFigureLabels([fig,outside,otherPage,caption,table,cell,long,missing,invalid,multi]);
 assert.equal(result.owners.size,0);assert.equal(result.ambiguous.size,0);
 assert.equal(groupFigureLabels([{...fig,locators:[at([0,0,1,1])]},label('B11','Result')]).owners.size,0);
 const m=buildLiteratureChunks(extraction([fig,outside,otherPage,caption,table,cell,long]));
 assert.ok(m.chunks.some(c=>c.retrievalText.includes('95.4')));assert.ok(m.chunks.some(c=>c.retrievalText.includes('Measured yield')));
});
test('overlapping figures do not guess an owner and withhold ambiguous label chunks',()=>{
 const m=buildLiteratureChunks(extraction([figure(),{...figure(),id:'B2',ordinal:2},label('B3','4500')]));
 const c=m.chunks.find(c=>c.issues.includes('visual-text-owner-ambiguous'));
 assert.equal(c.retrievalText,'4500');assert.equal(c.eligible,false);assert.equal(m.summary.ambiguousFigureLabels,1);
 assert.equal(chunkEmbeddingInput({...c,retrieval_text:c.retrievalText,source_objects:{locators:c.locators}},{maxCharacters:12000}),null);
});
test('maintenance continues after one failure, backs off, and reuses completed immutable sets',async()=>{
 const failures=new Map(),calls=[];let finds=0;
 const deps={failures,find:async excluded=>{finds++;return [{project_id:'P',document_id:'D1',extraction_id:'E1'},{project_id:'P',document_id:'D2',extraction_id:'E2'}].filter(r=>!excluded.includes(r.extraction_id)&&(finds===1||r.extraction_id==='E1'));},prepare:async(...args)=>{calls.push(args);if(args[2]==='E1')throw new Error('Temporary error');return {id:'new-set'};}};
 const results=await runChunkMaintenanceTick(deps);assert.deepEqual(results.map(r=>r.state),['deferred','updated']);assert.ok(failures.has('E1'));
 assert.deepEqual(await runChunkMaintenanceTick(deps),[]);assert.equal(calls.length,2);
 failures.set('E1',0);deps.prepare=async()=>({id:'new-set-reused'});
 assert.equal((await runChunkMaintenanceTick(deps))[0].state,'updated');
});

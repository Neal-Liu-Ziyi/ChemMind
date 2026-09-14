import test from 'node:test';
import assert from 'node:assert/strict';
import {doclingLocator,normalizeDocling} from '../src/services/literature-structure-policy.mjs';

const prov=(page=2)=>({page_no:page,bbox:{l:10,t:90,r:90,b:50,coord_origin:'BOTTOMLEFT'}});
const options={extractionId:'EXT-test',documentId:'D',sourceHash:'hash'};
const fixture=()=>({pages:{'2':{size:{width:100,height:100}},'3':{size:{width:100,height:100}}},body:{self_ref:'#/body',children:[{$ref:'#/texts/0'},{$ref:'#/texts/1'},{$ref:'#/pictures/0'},{$ref:'#/texts/2'},{$ref:'#/tables/0'},{$ref:'#/texts/3'}]},texts:[
  {self_ref:'#/texts/0',label:'section_header',text:'Results',prov:[prov()]},
  {self_ref:'#/texts/1',parent:{$ref:'#/texts/0'},label:'text',text:'See Scheme 1 and Table 9.',prov:[prov(),prov(3)]},
  {self_ref:'#/texts/2',label:'caption',text:'Scheme 1. Esterification.',prov:[prov()]},
  {self_ref:'#/texts/3',label:'footnote',text:'Isolated yield.',prov:[prov(3)]},
],pictures:[{self_ref:'#/pictures/0',label:'picture',prov:[prov()],captions:[{$ref:'#/texts/2'}]}],tables:[{self_ref:'#/tables/0',label:'table',prov:[prov(3)],data:{num_rows:2,num_cols:2,table_cells:[{text:'<1',start_row_offset_idx:1,start_col_offset_idx:1}]},footnotes:[{$ref:'#/texts/3'}]}]});
test('structure keeps physical pages, cross-page blocks, captions and unresolved references',()=>{
  const model=normalizeDocling(fixture(),options),text=model.blocks.find(b=>b.content.text==='See Scheme 1 and Table 9.');
  assert.deepEqual(text.locators.map(p=>p.pageNumber),[2,3]);assert.deepEqual(text.sectionPath,['Results']);
  assert.equal(model.blocks.find(b=>b.kind==='scheme').sourceRef,'#/pictures/0');
  assert.ok(model.links.some(l=>l.relation==='caption_of'&&l.status==='resolved'));
  assert.ok(model.links.some(l=>l.mention==='Table 9'&&l.status==='unresolved'));
  assert.ok(model.links.some(l=>l.relation==='note_for'));
  assert.equal(model.blocks.find(b=>b.kind==='table').annotations[0].payload.table_cells[0].text,'<1');
});
test('geometry conversion normalizes origins and rejects unknown or invalid coordinates',()=>{
  assert.deepEqual(doclingLocator(prov(),fixture().pages).bbox,[.1,.1,.9,.5]);
  assert.throws(()=>doclingLocator({...prov(),bbox:{...prov().bbox,coord_origin:'UNKNOWN'}},fixture().pages),/origin/);
  assert.throws(()=>doclingLocator({...prov(),page_no:9},fixture().pages),/geometry/);
});
test('formula output is derived and missing captions/symbol corruption remain review issues',()=>{
  const input=fixture();input.pictures[0].captions=[];input.texts.push({self_ref:'#/texts/4',label:'formula',orig:'x',text:'x^{2}',prov:[prov()]});input.texts[1].text='Temperature (8 C) \u0000';
  const result=normalizeDocling(input,options);
  assert.ok(result.issues.some(i=>i.code==='suspect-symbols'));assert.ok(result.issues.some(i=>i.code==='missing-caption'));
  const equation=result.blocks.find(b=>b.kind==='equation');assert.equal(equation.content.text,'');assert.equal(equation.annotations[0].origin,'model');assert.equal(equation.annotations[0].reviewStatus,'unreviewed');
});
test('cyclic parents and duplicate references are rejected; extraction IDs remain distinct',()=>{
  const cycle=fixture();cycle.texts[0].parent={$ref:'#/texts/1'};assert.throws(()=>normalizeDocling(cycle,options),/cycle/);
  const duplicate=fixture();duplicate.texts.push(duplicate.texts[0]);assert.throws(()=>normalizeDocling(duplicate,options),/duplicate/);
  const a=normalizeDocling(fixture(),options),b=normalizeDocling(fixture(),{...options,extractionId:'EXT-next'});assert.notEqual(a.blocks[0].id,b.blocks[0].id);
});
test('deferred formulas keep source regions without inventing a LaTeX transcription',()=>{
  const input=fixture();input.texts.push({self_ref:'#/texts/4',label:'formula',orig:'raw x2',text:'raw x2',prov:[prov()]});
  const asset={sourceRef:'#/texts/4',filename:'asset-1.png',pageNumber:2};
  const result=normalizeDocling(input,{...options,formulaEnrichment:false,assets:[asset]});
  const formula=result.blocks.find(b=>b.kind==='equation');
  assert.deepEqual(formula.annotations,[]);assert.deepEqual(formula.content.assets,[asset]);
  assert.equal(formula.locators[0].pageNumber,2);
  assert.ok(result.issues.some(i=>i.code==='formula-transcription-deferred'&&i.blockId===formula.id));
});
test('native visibility repairs retain page evidence and reject overlapping or unverified deletions',()=>{
  const pageGeometry=[{pageNumber:2,width:100,height:100,rotation:0,cropBox:[0,0,100,100]}];
  const receipt={policy:'native-clip-visibility-v2',pageNumber:2,state:'verified',renderScale:2,pageRendering:{size:[100,100],rotation:0,cropBox:[0,0,100,100],pixels:[200,200],sha256:'a'.repeat(64)},removed:[{objectOrdinal:3,level:1,clipLevel:1,bounds:[60,60,70,70],clipEnclosure:[0,0,50,50]}]};
  const model=normalizeDocling(fixture(),{...options,pageGeometry,nativeVisibilityRepairs:[receipt]});
  assert.equal(model.nativeVisibilityRepairs[0],receipt);
  assert.equal(model.summary.nativeVisibility.removedObjects,1);
  assert.ok(model.blocks.some(b=>b.annotations.some(a=>a.kind==='native-text-visibility'&&a.reviewStatus==='unreviewed')));
  assert.equal(model.blocks.find(b=>b.kind==='table').annotations[0].kind,'table-structure');
  for(const change of [{state:'unverified'},{pageNumber:3},{removed:[{...receipt.removed[0],bounds:[40,40,55,55]}]}])assert.throws(()=>normalizeDocling(fixture(),{...options,pageGeometry,nativeVisibilityRepairs:[{...receipt,...change}]}),/visibility receipt/);
});

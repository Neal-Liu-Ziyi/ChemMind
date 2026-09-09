import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLiteratureChunks,splitTextRanges,countChunkTokens,CHUNK_PROFILE} from '../src/services/literature-chunk-policy.mjs';
const locator={pageNumber:2,bbox:[.1,.1,.9,.8]};
const block=(id,text,extra={})=>({id,ordinal:Number(id.replace(/\D/g,''))||0,kind:'paragraph',section_path:['Results'],content:{text,assets:[]},locators:[locator],annotations:[],content_hash:id,...extra});
const extraction=blocks=>({id:'EXT-test',documentId:'D',sourceHash:'pdfhash',output_hash:'parsedhash',blocks,links:[],issues:[]});
function verify(model){const reps=new Map(model.representations.map(r=>[r.id,r]));for(const c of model.chunks){assert.equal(c.tokenCount,countChunkTokens(c.retrievalText));for(const m of [...c.members,...c.contextMembers]){const r=reps.get(m.representationId);assert.equal(r.text.slice(m.startUtf16,m.endUtf16),m.exactText);assert.equal(r.textHash,m.textHash);}for(const s of c.segments)if(s.member)assert.equal(c.retrievalText.slice(s.startUtf16,s.endUtf16),s.member.exactText);}}
test('paragraph chunks preserve every character and avoid cross-section merging',()=>{
  const text=('Measured yield was 95.5% at 80 °C; no activity loss was observed. 苯甲酸 😀. ').repeat(70);
  const model=buildLiteratureChunks(extraction([block('B1',text),block('B2','Different method',{section_path:['Methods']})]));verify(model);
  const covered=new Set();for(const c of model.chunks)for(const m of c.members)if(m.blockId==='B1')for(let i=m.startUtf16;i<m.endUtf16;i++)covered.add(i);
  assert.equal(covered.size,text.length);assert.ok(model.chunks.every(c=>c.tokenCount<=800));assert.ok(!model.chunks.some(c=>c.members.some(m=>m.blockId==='B1')&&c.members.some(m=>m.blockId==='B2')));
});
test('table chunks repeat headers and isolated-yield footnotes while retaining cell identity',()=>{
  const cells=[{cellId:'H1',text:'Catalyst',column_header:true,start_row_offset_idx:0,start_col_offset_idx:0},{cellId:'H2',text:'Yield (%)',column_header:true,start_row_offset_idx:0,start_col_offset_idx:1}];
  for(let i=1;i<45;i++)cells.push({cellId:`R${i}A`,text:`Catalyst ${i}`,start_row_offset_idx:i,start_col_offset_idx:0},{cellId:`R${i}B`,text:i===1?'<1':'95',start_row_offset_idx:i,start_col_offset_idx:1});
  const table=block('B1','',{kind:'table',annotations:[{id:'A1',kind:'table-structure',payload:{num_rows:45,num_cols:2,table_cells:cells}}]}),note=block('B2','Isolated yield based on benzoic acid.',{kind:'footnote'});
  const e=extraction([table,note]);e.links=[{from_block_id:'B2',to_block_id:'B1',relation:'note_for',status:'resolved'}];
  const m=buildLiteratureChunks(e,{profile:{...CHUNK_PROFILE,maxTokens:240,targetTokens:180}});verify(m);
  const tables=m.chunks.filter(c=>c.kind==='table');assert.ok(tables.length>1);
  for(const c of tables){assert.match(c.retrievalText,/Isolated yield/);assert.match(c.retrievalText,/Yield \(%\)/);assert.ok(c.members.every(x=>x.cellId&&x.annotationId==='A1'));}
  assert.ok(tables.some(c=>c.members.some(m=>m.exactText==='<1')));
});
test('oversized atomic table rows are preserved and excluded instead of truncated',()=>{
  const text='long chemical name '.repeat(200);const b=block('B1','',{kind:'table',annotations:[{id:'A',kind:'table-structure',payload:{table_cells:[{cellId:'H',text:'Header',start_row_offset_idx:0,start_col_offset_idx:0},{cellId:'C',text,start_row_offset_idx:1,start_col_offset_idx:0}]}}]});
  const c=buildLiteratureChunks(extraction([b]),{profile:{...CHUNK_PROFILE,maxTokens:100,targetTokens:80,overlapTokens:10}}).chunks[0];assert.equal(c.members[0].exactText,text);assert.equal(c.eligible,false);assert.ok(c.issues.includes('over-token-limit-preserved'));
});
test('figures retain captions and assets, formulas stay derived, furniture is excluded',()=>{
  const fig=block('B1','',{kind:'scheme',content:{text:'',assets:[{filename:'asset-1.png'}]}}),caption=block('B2','Scheme 1. Esterification.',{kind:'caption'}),formula=block('B3','',{kind:'equation',annotations:[{id:'A3',kind:'latex-transcription',payload:{latex:'x^{2}'}}]});
  const e=extraction([fig,caption,formula,block('B4','Journal header',{kind:'page_furniture'})]);e.links=[{from_block_id:'B2',to_block_id:'B1',relation:'caption_of',status:'resolved'}];
  const m=buildLiteratureChunks(e);verify(m);assert.equal(m.chunks.find(c=>c.kind==='scheme').assets[0].filename,'asset-1.png');assert.equal(m.chunks.find(c=>c.kind==='equation').members[0].annotationId,'A3');assert.ok(!m.chunks.some(c=>c.retrievalText.includes('Journal header')));
});
test('rechunking preserves source identities while changing set identity; missing location blocks eligibility',()=>{
  const e=extraction([block('B1','A useful observation.',{locators:[]})]);const a=buildLiteratureChunks(e),b=buildLiteratureChunks(e,{profile:{...CHUNK_PROFILE,targetTokens:400}});assert.notEqual(a.id,b.id);assert.equal(a.representations[0].id,b.representations[0].id);assert.equal(a.chunks[0].eligible,false);
  assert.deepEqual(splitTextRanges('',64),[]);
});

test('empty cells remain empty and merged values carry their original cell identity',()=>{
  const cells=[{cellId:'H',text:'Condition',start_row_offset_idx:0,start_col_offset_idx:0},{cellId:'M',text:'343 K',start_row_offset_idx:1,start_col_offset_idx:0,row_span:2},{cellId:'E',text:'',start_row_offset_idx:1,start_col_offset_idx:1},{cellId:'V',text:'n.d.',start_row_offset_idx:2,start_col_offset_idx:1}];
  const m=buildLiteratureChunks(extraction([block('B1','',{kind:'table',annotations:[{id:'A',kind:'table-structure',payload:{table_cells:cells}}]})]));verify(m);
  assert.equal(m.representations.find(r=>r.cellId==='E').text,'');assert.equal(m.chunks[0].members.filter(r=>r.cellId==='M').length,2);assert.ok(m.chunks[0].members.some(r=>r.exactText==='n.d.'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeTableCandidates,suspectTable,validateTableImage,repairedTableAnnotation,applyTableRepairs,tableRepairHash} from '../src/services/table-repair-policy.mjs';
const block={id:'B',kind:'table',content_hash:'original',locators:[{pageNumber:1,bbox:[.1,.1,.9,.8]}],content:{assets:[{filename:'asset-1.png'}]},annotations:[{id:'old',kind:'table-structure',payload:{table_cells:[0,1,2].map(col=>({cellId:`h${col}`,text:['Entry','Temperature','Yield'][col],start_row_offset_idx:0,start_col_offset_idx:col,locators:[{pageNumber:1,bbox:[.15+col*.25,.1,.2+col*.25,.15]}]})).concat({text:'1 2 3 4 5 6 7 8 9',start_row_offset_idx:1,start_col_offset_idx:0})}}]};
const items=Array.from({length:5},(_,r)=>[0,1,2].map(col=>({text:String(col===0?r+1:col===1?70:r?95:0),font:'native',x:.16+col*.25,y:.2+r*.05,width:.025,height:.02}))).flat();
test('repair recovers separate native rows without mutating the original table',()=>{
 assert.equal(suspectTable(block),true);const candidate=nativeTableCandidates(block,items)[0];assert.equal(candidate.rows.length,5);
 const checks=candidate.rows.flat().map(c=>({row:c.row,column:c.column,text:c.text,confidence:1}));assert.equal(validateTableImage(candidate,checks).accepted,true);
 const annotation=repairedTableAnnotation(block,candidate,'a'.repeat(64));assert.equal(annotation.payload.num_rows,6);assert.notEqual(annotation.id,'old');assert.equal(block.annotations[0].payload.table_cells.length,4);
 const structure={blocks:[block]};const result=applyTableRepairs(structure,[{block_id:'B',source_block_hash:'original',state:'accepted',result:{annotation,rows:5,checked:10},result_hash:tableRepairHash(annotation)}]);assert.equal(result.blocks[0].annotations[0].payload.num_rows,6);assert.equal(structure.blocks[0].annotations[0].id,'old');
});
test('a single mismatching condition/result cell, missing check or low confidence rejects the candidate',()=>{
 const c=nativeTableCandidates(block,items)[0],checks=c.rows.flat().map(v=>({row:v.row,column:v.column,text:v.text,confidence:1}));
 for(const bad of [checks.filter(r=>!(r.row===2&&r.column===1)),checks.map(r=>r.row===2&&r.column===1?{...r,text:'80'}:r),checks.map(r=>r.row===2&&r.column===1?{...r,confidence:.1}:r)])assert.equal(validateTableImage(c,bad).accepted,false);
});
test('out-of-order row anchors, incomplete columns and stale source hashes do not produce applied repairs',()=>{
 assert.equal(nativeTableCandidates(block,items.filter(i=>i.text!=='3')).length,0);
 assert.equal(nativeTableCandidates(block,items.filter((_,i)=>i!==4)).length,0);
 const result=applyTableRepairs({blocks:[block]},[{block_id:'B',source_block_hash:'stale',state:'accepted',result:{annotation:{}},result_hash:'h'}]);assert.equal(result.blocks[0],block);
});

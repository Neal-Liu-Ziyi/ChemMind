import test from 'node:test';
import assert from 'node:assert/strict';
import {numericSuperscripts,numericFootnoteContext} from '../src/services/numeric-footnote-policy.mjs';
import {linkTableFootnotes} from '../src/services/table-footnote-policy.mjs';
const item=(text,x,y,height=.02)=>({text,x,y,height,width:.01});
const cell={cellId:'ENTRY8',text:'8 3',nativeItems:[item('8',.21,.32),item('3',.224,.312,.012)]};
const noteText='3 Freshly dried methanol was used.';
function fixture(){
 const record={tableBlockId:'TABLE',evidence:{documentId:'D',extractionId:'E',setId:'S',chunkId:'TC',quote:'Entry Yield 8 3 <10',pages:[2]},tableRows:[{blockId:'TABLE',row:8,cells:[{cellId:'ENTRY8',column:0,quote:'8 3',pages:[2]},{cellId:'VALUE8',column:1,quote:'<10',pages:[2]}]}],tableContext:[{blockId:'TABLE',cellId:'HEADER',row:0,column:0,quote:'Entry'}]};
 const structure={blocks:[{id:'TABLE',kind:'table',locators:[{pageNumber:2,bbox:[.1,.1,.9,.4]}],annotations:[{kind:'table-structure',payload:{table_cells:[cell]}}]},{id:'NOTE',kind:'paragraph',content:{text:noteText},locators:[{pageNumber:2,bbox:[.1,.41,.9,.44]}]}]};
 const excerpts=[{chunkId:'NC',text:noteText,pages:[2],members:[{blockId:'NOTE',exactText:noteText}]}];return {record,structure,excerpts};
}
test('native row superscript geometry distinguishes baseline numbers, chemical subscripts and isotope-like strings',()=>{
 assert.equal(numericSuperscripts(cell)[0].marker,'3');
 assert.equal(numericSuperscripts({...cell,nativeItems:[item('8',.21,.32),item('3',.23,.32)]}).length,0);
 assert.equal(numericSuperscripts({...cell,nativeItems:[item('Br',.21,.32),item('2',.23,.325,.012)]}).length,0);
 assert.equal(numericSuperscripts({...cell,nativeItems:[item('SO4',.21,.32),item('2',.23,.31,.012)]}).length,0);
 assert.equal(numericSuperscripts({...cell,nativeItems:[item('8',.21,.32),item('3',.8,.31,.012)]}).length,0);
});
test('row-specific numeric note uses separate exact source evidence and never applies to an unmarked row',()=>{
 const {record,structure,excerpts}=fixture();record.numericFootnotes=numericFootnoteContext(record,structure,excerpts);
 assert.equal(record.numericFootnotes.notes[0].quote,noteText);assert.equal(record.numericFootnotes.markers.length,1);
 const fields=[{id:'VALUE8',role:'conversion',raw:'<10',source:{column:1}}];
 const linked=linkTableFootnotes(record,record.tableRows[0],fields);assert.equal(linked.links[0].scope,'row');assert.equal(linked.links[0].note.evidence.chunkId,'NC');assert.equal(linked.fields[0].raw,'<10');
 const other={...record.tableRows[0],row:9,cells:[{cellId:'ENTRY9',column:0,quote:'9',pages:[2]}]};assert.equal(linkTableFootnotes(record,other,fields).links.length,0);
});
test('wrong page, competing table, missing source quote and changed native cell cannot create numeric links',()=>{
 for(const mutate of [f=>f.structure.blocks[1].locators[0].pageNumber=3,f=>f.structure.blocks.push({...f.structure.blocks[0],id:'OTHER'}),f=>f.excerpts=[],f=>f.structure.blocks[0].annotations[0].payload.table_cells[0]={...cell,text:'different'}]){
  const f=fixture();mutate(f);const result=numericFootnoteContext(f.record,f.structure,f.excerpts);assert.ok(!result.markers.length||!result.notes.length);
 }
 const f=fixture();f.record.numericFootnotes=numericFootnoteContext(f.record,f.structure,f.excerpts);f.record.numericFootnotes.notes[0].evidence.setId='foreign';assert.equal(linkTableFootnotes(f.record,f.record.tableRows[0],[{id:'VALUE8',role:'conversion',raw:'<10',source:{column:1}}]).links.length,0);
});
test('a duplicated quotation needs a matching original block segment rather than the first text occurrence',()=>{
 const f=fixture();f.excerpts[0].text=noteText+'\n\n'+noteText;
 assert.equal(numericFootnoteContext(f.record,f.structure,f.excerpts).notes.length,0);
 f.excerpts[0].segments=[{startUtf16:noteText.length+2,endUtf16:f.excerpts[0].text.length,member:{blockId:'NOTE'}}];
 assert.equal(numericFootnoteContext(f.record,f.structure,f.excerpts).notes[0].evidence.startUtf16,noteText.length+2);
});

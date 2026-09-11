import test from 'node:test';
import assert from 'node:assert/strict';
import {linkTableFootnotes} from '../src/services/table-footnote-policy.mjs';
const context=[{cellId:'H0',blockId:'T',row:0,column:0,quote:'Entry'},{cellId:'H1',blockId:'T',row:0,column:1,quote:'Yield b (%)'},{cellId:null,blockId:'N1',quote:'b Isolated yield based on benzoic acid.',pages:[2]},{cellId:null,blockId:'N2',quote:'c Report by Xing et al. [1].',pages:[2]},{cellId:null,blockId:'N3',quote:'d Reuse of the catalyst.',pages:[2]}];
const record={tableContext:context,evidence:{quote:context.map(c=>c.quote).join('\n')}};
const row={row:1,blockId:'T',cells:[{cellId:'E1',column:0,quote:'1'},{cellId:'V1',column:1,quote:'98'}]};
const fields=[{id:'V1',role:'yield-unspecified',raw:'98',source:{column:1}}];
test('header footnote assigns isolated-yield basis only to its column, with exact note evidence',()=>{
 const result=linkTableFootnotes(record,row,[...fields,{id:'TIME',role:'time',raw:'2',source:{column:2}}]);assert.equal(result.fields[0].role,'isolated-yield');assert.equal(result.fields[1].role,'time');assert.equal(result.origin,'unclear');assert.equal(result.links[0].scope,'column');assert.equal(result.links[0].note.quote,context[2].quote);assert.deepEqual(result.links[0].fieldIds,['V1']);
});
test('cited and reused row markers do not apply to unmarked rows',()=>{
 const cited=linkTableFootnotes(record,{...row,cells:[{...row.cells[0],quote:'1 c'},row.cells[1]]},fields);assert.equal(cited.origin,'cited-work');assert.equal(cited.links.find(l=>l.marker==='c').scope,'row');
 const reused=linkTableFootnotes(record,{...row,cells:[{...row.cells[0],quote:'1 d'},row.cells[1]]},fields);assert.ok(reused.links.find(l=>l.marker==='d').reuse);assert.equal(reused.origin,'unclear');
 assert.equal(linkTableFootnotes(record,row,fields).origin,'unclear');
});
test('missing, conflicting and concatenated footnotes stay unresolved and never change raw values',()=>{
 const missing=linkTableFootnotes({...record,tableContext:context.slice(0,2)},row,fields);assert.equal(missing.fields[0].role,'yield-unspecified');assert.equal(missing.unresolved[0].reason,'note-definition-missing');
 const conflicting={...context[2],blockId:'N4',quote:'b GC yield was measured.'};const extra={tableContext:[...context,conflicting],evidence:{quote:record.evidence.quote+'\n'+conflicting.quote}};assert.equal(linkTableFootnotes(extra,row,fields).fields[0].role,'yield-unspecified');
 const merged={...context[2],quote:'b Isolated yield. c Report by Smith.'};assert.equal(linkTableFootnotes({tableContext:[context[0],context[1],merged],evidence:{quote:merged.quote}},row,fields).fields[0].role,'yield-unspecified');assert.equal(fields[0].raw,'98');
});
test('chemistry formulas, units, numeric references and notes from another table cannot masquerade as alphabetic markers',()=>{
 const other=linkTableFootnotes({...record,tableContext:context.map(c=>c.cellId?{...c,blockId:'OTHER'}:c)},row,fields);assert.equal(other.links.length,0);
 const noMarker=linkTableFootnotes({...record,tableContext:context.map(c=>c.cellId==='H1'?{...c,quote:'Yield (%)'}:c)},{...row,cells:[{...row.cells[0],quote:'1 [3]'},{...row.cells[1],quote:'98 °C'}]},fields);assert.equal(noMarker.links.length,0);
 const outside=linkTableFootnotes({...record,evidence:{quote:'Unrelated table text'}},row,fields);assert.equal(outside.links.length,0);
});
test('negated or multiple measurement bases remain unresolved rather than promoting a yield label',()=>{
 for(const quote of ['b This is not isolated yield.','b Isolated yield and GC yield are reported separately.']){
  const r={...record,tableContext:[context[0],context[1],{...context[2],quote}],evidence:{quote}};
  const result=linkTableFootnotes(r,row,fields);assert.equal(result.fields[0].role,'yield-unspecified');assert.equal(result.fields[0].footnoteConflict,true);
 }
 const conflict=linkTableFootnotes(record,row,[{...fields[0],role:'conversion'}]);assert.equal(conflict.fields[0].role,'conversion');assert.equal(conflict.fields[0].footnoteConflict,true);
});

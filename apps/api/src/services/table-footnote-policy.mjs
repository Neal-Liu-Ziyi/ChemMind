export const TABLE_FOOTNOTE_VERSION='explicit-table-footnotes-v2';
const markers=text=>{
 const m=String(text||'').match(/\s([a-z](?:\s*[,;]\s*[a-z])*)(?:\s*\([^)]*\))?\s*$/);
 return m?m[1].split(/\s*[,;]\s*/):[];
};
function footnoteMeaning(quote){
 const bases=[...(/\bisolated yield\b/i.test(quote)?['isolated-yield']:[]),...(/\b(?:GC|NMR|HPLC|analytical)\s+yield\b/i.test(quote)?['analytical-yield']:[])],qualified=/\b(not|no|rather than|instead of|except|excluding|versus)\b/i.test(quote);
 const ambiguous=bases.length>1||bases.length>0&&qualified;
 return {measurementBasis:bases.length===1&&!ambiguous?bases[0]:null,measurementAmbiguous:ambiguous,cited:!qualified&&/\b(?:report(?:ed)? by|taken from|from ref(?:erence)?\.?)\b|\bet al\b/i.test(quote),reuse:!qualified&&/\breuse|\brecycl/i.test(quote)};
}
export function linkTableFootnotes(record,row,fields){
 const context=record.tableContext||[],notes=new Map(),links=[],unresolved=[];
 for(const item of context.filter(c=>!c.cellId)){
  const m=item.quote.match(/^\s*([a-z])\s+(.+)/s);if(!m||!item.blockId||!item.pages?.length)continue;
  if(!notes.has(m[1]))notes.set(m[1],[]);notes.get(m[1]).push({...item,ambiguousDefinition:/(?:\n|\.\s+)[a-z]\s+(?:Isolated|Report|Reuse|Reaction|Yield|Conversion|Determined|Measured)/i.test(m[2])});
 }
 for(const note of record.numericFootnotes?.notes||[]){if(!/^\d{1,2}$/.test(note.marker)||!note.evidence)continue;if(!notes.has(note.marker))notes.set(note.marker,[]);notes.get(note.marker).push(note);}
 const add=(marker,scope,target)=>{
  const matches=notes.get(marker)||[],unique=[...new Set(matches.map(n=>n.quote))];
  if(unique.length!==1||matches.some(n=>n.ambiguousDefinition)){unresolved.push({marker,scope,reason:unique.length?'conflicting-note-definitions':'note-definition-missing',...target});return;}
  const note=matches[0];
  // The note must actually occur in this table's retained evidence.
  const external=note.evidence&&note.evidence.quote===note.quote&&['documentId','extractionId','setId'].every(k=>note.evidence[k]===record.evidence[k]);
  if(!record.evidence.quote.includes(note.quote)&&!external){unresolved.push({marker,scope,reason:'note-outside-evidence',...target});return;}
  links.push({marker,scope,...target,note:{blockId:note.blockId,quote:note.quote,pages:note.pages,...(external?{evidence:note.evidence}:{})},...footnoteMeaning(note.quote),reviewStatus:'source-linked-unreviewed'});
 };
 for(const header of context.filter(c=>c.cellId&&c.blockId===row.blockId&&c.row===0)){
  for(const marker of markers(header.quote))add(marker,'column',{headerId:header.cellId,column:header.column,markerQuote:header.quote,fieldIds:fields.filter(f=>f.source.column===header.column).map(f=>f.id)});
 }
 for(const cell of row.cells){
  const header=context.filter(c=>c.cellId&&c.blockId===row.blockId&&c.row===0&&c.column===cell.column);
  const isEntry=header.length===1&&/^(?:entry|run|no\.?)(?:\s|$)/i.test(header[0].quote);
  for(const marker of markers(cell.quote))add(marker,isEntry?'row':'cell',{cellId:cell.cellId,row:row.row,column:cell.column,markerQuote:cell.quote,fieldIds:isEntry?fields.map(f=>f.id):fields.filter(f=>f.id===cell.cellId).map(f=>f.id)});
  for(const m of record.numericFootnotes?.markers||[]){if(!isEntry||m.cellId!==cell.cellId||m.blockId!==row.blockId||m.row!==row.row||m.column!==cell.column||m.quote!==cell.quote||m.basis!=='native-superscript')continue;
   add(m.marker,isEntry?'row':'cell',{cellId:cell.cellId,row:row.row,column:cell.column,markerQuote:cell.quote,markerEvidence:m,fieldIds:isEntry?fields.map(f=>f.id):fields.filter(f=>f.id===cell.cellId).map(f=>f.id)});
  }
 }
 for(const caption of context.filter(c=>!c.cellId&&/^\s*Table\s+\d+\b/i.test(c.quote))){
  for(const marker of markers(caption.quote))add(marker,'table',{captionId:caption.blockId,markerQuote:caption.quote,fieldIds:fields.map(f=>f.id)});
 }
 const revised=fields.map(field=>{
  const fieldLinks=links.filter(l=>l.fieldIds.includes(field.id)),bases=[...new Set(fieldLinks.map(l=>l.measurementBasis).filter(Boolean))];
  const scopedConflicts=unresolved.some(l=>l.fieldIds?.includes(field.id))||fieldLinks.some(l=>l.measurementAmbiguous)||bases.length>0&&['conversion','selectivity'].includes(field.role)||bases.length===1&&['isolated-yield','analytical-yield'].includes(field.role)&&bases[0]!==field.role;
  return {...field,...(fieldLinks.length?{footnotes:fieldLinks}:{}),...(field.role==='yield-unspecified'&&bases.length===1&&!scopedConflicts?{role:bases[0],automaticRoleBeforeFootnote:field.role}:{}),...(bases.length>1||scopedConflicts?{footnoteConflict:true}:{} )};
 });
 // A row-specific reference can identify cited results. Merely listing a cited
 // footnote under a table cannot turn every experiment into previous work.
 const cited=!unresolved.length&&links.some(l=>l.cited&&['row','cell','table'].includes(l.scope));
 return {version:TABLE_FOOTNOTE_VERSION,fields:revised,origin:cited?'cited-work':'unclear',links,unresolved};
}

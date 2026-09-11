export const NUMERIC_FOOTNOTE_VERSION='native-superscript-footnotes-v1';
const valid=l=>Number.isInteger(l?.pageNumber)&&l.pageNumber>0&&Array.isArray(l.bbox)&&l.bbox.length===4&&l.bbox.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&l.bbox[0]<l.bbox[2]&&l.bbox[1]<l.bbox[3];
export function numericSuperscripts(cell){
 const items=cell.nativeItems||[];if(items.length<2)return [];
 const maxHeight=Math.max(...items.map(i=>i.height)),main=items.filter(i=>i.height>=maxHeight*.9);
 if(!Number.isFinite(maxHeight)||maxHeight<=0||!main.length)return [];
 const anchorText=[...main].sort((a,b)=>a.x-b.x).map(i=>i.text).join(' ');if(!/^[1-9]\d{0,2}$/.test(anchorText.trim()))return [];
 const baseline=Math.max(...main.map(i=>i.y)),end=Math.max(...main.map(i=>i.x+i.width));
 const superscripts=items.filter(i=>/^\d{1,2}$/.test(i.text)&&i.height<maxHeight*.85&&i.height>maxHeight*.4&&i.y<baseline-maxHeight*.15&&i.y>baseline-maxHeight*.8&&i.x>=end-maxHeight*.1&&i.x<=end+maxHeight*.8);
 return superscripts.map(i=>({marker:i.text,basis:'native-superscript',quote:cell.text,anchorText,sourceItem:{text:i.text,x:i.x,y:i.y,width:i.width,height:i.height},baselineHeight:maxHeight,baseline}));
}
const gap=(note,table)=>{
 if(note.locators?.length!==1||table.locators?.length!==1)return Infinity;
 const n=note.locators[0],t=table.locators[0];if(!valid(n)||!valid(t)||n.pageNumber!==t.pageNumber)return Infinity;
 const a=n.bbox,b=t.bbox,g=a[1]-b[3],overlap=Math.min(a[2],b[2])-Math.max(a[0],b[0]);
 return g>=0&&g<=.05&&overlap/Math.min(a[2]-a[0],b[2]-b[0])>=.7?g:Infinity;
};
function noteRange(excerpt,blockId,quote){
 const starts=[];
 for(const segment of excerpt.segments||[]){if(segment.member?.blockId!==blockId)continue;const text=excerpt.text.slice(segment.startUtf16,segment.endUtf16),offset=text.indexOf(quote);if(offset>=0&&text.indexOf(quote,offset+1)<0)starts.push(segment.startUtf16+offset);}
 const unique=[...new Set(starts)];if(unique.length===1)return unique[0];if(unique.length>1)return null;
 const start=excerpt.text.indexOf(quote);return start>=0&&excerpt.text.indexOf(quote,start+1)<0?start:null;
}
export function numericFootnoteContext(record,structure,excerpts){
 if(!structure||!record.tableRows)return {version:NUMERIC_FOOTNOTE_VERSION,markers:[],notes:[]};
 const block=structure.blocks.find(b=>b.id===record.tableBlockId),table=block?.annotations?.find(a=>a.kind==='table-structure');if(!table)return {version:NUMERIC_FOOTNOTE_VERSION,markers:[],notes:[]};
 const cells=new Map(table.payload.table_cells.map(c=>[c.cellId,c])),markers=[];
 for(const row of record.tableRows)for(const cell of row.cells){const headers=record.tableContext.filter(h=>h.cellId&&h.blockId===row.blockId&&h.row===0&&h.column===cell.column);if(headers.length!==1||!/^(?:Entry|Run|No\.?)(?:\s|$)/i.test(headers[0].quote))continue;
  const native=cells.get(cell.cellId);if(!native||native.text!==cell.quote)continue;
  for(const marker of numericSuperscripts(native))markers.push({...marker,cellId:cell.cellId,row:row.row,column:cell.column,blockId:row.blockId,pages:cell.pages});
 }
 if(!markers.length)return {version:NUMERIC_FOOTNOTE_VERSION,markers,notes:[]};
 const needed=new Set(markers.map(m=>m.marker)),notes=[];
 for(const note of structure.blocks.filter(b=>['footnote','paragraph'].includes(b.kind))){
  const distance=gap(note,block);if(!Number.isFinite(distance))continue;
  const competing=structure.blocks.filter(b=>b.kind==='table'&&b.id!==block.id).some(b=>gap(note,b)<=distance+.01);if(competing)continue;
  const text=note.content.text;
  for(const m of text.matchAll(/(?:^|[.!?]\s+)([1-9]\d?)\s+(?=[A-Z])/g)){
   if(!needed.has(m[1]))continue;
   const start=m.index+m[0].indexOf(m[1]),tail=text.slice(start),sentence=[...new Intl.Segmenter('en',{granularity:'sentence'}).segment(tail)][0]?.segment?.trim();
   if(!sentence||sentence.length<12||sentence.length>1000)continue;
   const sources=excerpts.filter(e=>e.text.includes(sentence)&&[...(e.members||[]),...(e.contextMembers||[])].some(member=>member.blockId===note.id&&member.exactText.includes(sentence))).map(e=>({excerpt:e,start:noteRange(e,note.id,sentence)})).filter(v=>v.start!==null);
   if(!sources.length)continue;const {excerpt:source,start:sourceStart}=sources[0],pages=[note.locators[0].pageNumber];if(!source.pages.includes(pages[0]))continue;
   notes.push({marker:m[1],blockId:note.id,quote:sentence,pages,evidence:{...record.evidence,chunkId:source.chunkId,quote:sentence,startUtf16:sourceStart,endUtf16:sourceStart+sentence.length,pages}});
  }
 }
 return {version:NUMERIC_FOOTNOTE_VERSION,markers,notes};
}

import crypto from 'node:crypto';
export const TABLE_REPAIR_VERSION='native-grid-image-check-v1';
export const tableRepairHash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function suspectTable(block){
 const table=block.annotations?.find(a=>a.kind==='table-structure')?.payload,cells=table?.table_cells||[];
 return block.kind==='table'&&block.locators?.length===1&&block.content?.assets?.length===1&&cells.filter(c=>c.start_row_offset_idx===0).length>=3&&cells.some(c=>c.start_row_offset_idx>0&&(String(c.text||'').match(/\b\d+(?:\.\d+)?\b/g)||[]).length>=8);
}
export function nativeTableCandidates(block,items){
 const table=block.annotations.find(a=>a.kind==='table-structure').payload,headers=table.table_cells.filter(c=>c.start_row_offset_idx===0).sort((a,b)=>a.start_col_offset_idx-b.start_col_offset_idx);
 if(headers.length<3||headers.length>10||headers.some((h,i)=>h.start_col_offset_idx!==i||h.locators?.length!==1||!h.locators[0].bbox?.every(Number.isFinite)))return [];
 const region=block.locators[0],box=region.bbox,centers=headers.map(h=>(h.locators[0].bbox[0]+h.locators[0].bbox[2])/2),bounds=[box[0],...centers.slice(1).map((c,i)=>(c+centers[i])/2),box[2]],top=Math.max(...headers.map(h=>h.locators[0].bbox[3]));
 if(bounds.some((b,i)=>i&&b<=bounds[i-1]))return [];
 const body=items.filter(i=>i.text.trim()&&i.y>top&&i.y<=box[3]+.004&&i.x>=box[0]&&i.x+i.width<=box[2]+.004);
 const fonts=[...new Set(body.map(i=>i.font))],candidates=[];
 for(const font of fonts){
  const layer=body.filter(i=>i.font===font),entryItems=layer.filter(i=>i.x>=bounds[0]&&i.x<bounds[1]&&/^[1-9]\d*$/.test(i.text.trim())),height=Math.max(...entryItems.map(i=>i.height)),anchors=entryItems.filter(i=>i.height>=height*.9).sort((a,b)=>a.y-b.y);
  if(anchors.length<4||anchors.length>100||anchors.some((a,i)=>Number(a.text)!==i+1))continue;
  const gaps=anchors.slice(1).map((a,i)=>a.y-anchors[i].y);if(Math.min(...gaps)<.006||Math.max(...gaps)>Math.min(...gaps)*1.6)continue;
  const rows=anchors.map((anchor,row)=>headers.map((h,col)=>{
   const selected=layer.filter(i=>i.x>=bounds[col]&&i.x<bounds[col+1]&&Math.abs(i.y-anchor.y)<Math.min(...gaps)*.35).sort((a,b)=>a.x-b.x);
   const text=selected.map(i=>i.text).join(' ').trim();
   return {row:row+1,column:col,text,header:h.text,originalHeader:h,items:selected,bbox:[Math.min(...selected.map(i=>i.x)),Math.min(...selected.map(i=>i.y-i.height)),Math.max(...selected.map(i=>i.x+i.width)),Math.max(...selected.map(i=>i.y))]};
  }));
  if(rows.some(r=>r.some(c=>!c.text||!c.bbox.every(Number.isFinite))))continue;
  candidates.push({font,rows,columns:headers.length,pageNumber:region.pageNumber,region:box});
 }
 return candidates;
}
const comparable=text=>String(text).normalize('NFKC').replace(/\s+/g,'').replaceAll('−','-');
export function validateTableImage(candidate,checks){
 // Every numeric DATA cell must agree with visible pixels. Serial row numbers
 // are validated by the independent consecutive-anchor grid, not used as data.
 // Confidence alone never resolves a disagreement in a condition/result value.
 const required=candidate.rows.flat().filter(c=>c.column>0&&/^\s*(?:[<>≤≥]\s*)?\d+(?:\.\d+)?\s*$/.test(c.text));
 if(required.length<candidate.rows.length*2)return {accepted:false,reason:'insufficient-numeric-grid',checked:0};
 const mismatches=required.filter(c=>{const r=checks.find(r=>r.row===c.row&&r.column===c.column);return !r||r.confidence<.7||comparable(r.text)!==comparable(c.text);});
 return {accepted:!mismatches.length,reason:mismatches.length?'image-text-disagreement':'all-numeric-cells-agree',checked:required.length,mismatches:mismatches.map(c=>({row:c.row,column:c.column}))};
}
export function repairedTableAnnotation(block,candidate,repairHash){
 const old=block.annotations.find(a=>a.kind==='table-structure'),locator=block.locators[0];
 const cells=[...candidate.rows[0].map(c=>({...c.originalHeader,cellId:`${block.id}-repair-${repairHash.slice(0,10)}-H${c.column}`})),...candidate.rows.flat().map(c=>({cellId:`${block.id}-repair-${repairHash.slice(0,10)}-R${c.row}C${c.column}`,text:c.text,start_row_offset_idx:c.row,start_col_offset_idx:c.column,row_span:1,col_span:1,locators:[{...locator,bbox:c.bbox}],nativeItems:c.items}))];
 return {...old,id:`${block.id}-repair-${repairHash.slice(0,16)}`,origin:'native-pdf-with-image-cross-check',reviewStatus:'unreviewed',payload:{num_rows:candidate.rows.length+1,num_cols:candidate.columns,table_cells:cells}};
}
export function applyTableRepairs(structure,repairs){
 const applied=repairs.filter(r=>r.state==='accepted'&&structure.blocks.some(b=>b.id===r.block_id&&b.content_hash===r.source_block_hash));
 const blocks=structure.blocks.map(b=>{const r=applied.find(r=>r.block_id===b.id&&r.source_block_hash===b.content_hash);return r?{...b,annotations:[...b.annotations.filter(a=>a.kind!=='table-structure'),r.result.annotation],tableRepair:{version:TABLE_REPAIR_VERSION,state:'accepted',hash:r.result_hash,rows:r.result.rows,checked:r.result.checked}}:b;});
 return {...structure,blocks,tableRepairs:repairs.map(r=>({blockId:r.block_id,state:r.state==='accepted'&&!applied.includes(r)?'needs-review':r.state,hash:r.result_hash,reason:r.state==='accepted'&&!applied.includes(r)?'source-changed':r.result.reason,rows:r.result.rows,checked:r.result.checked})),tableRepairHash:tableRepairHash(applied.map(r=>[r.block_id,r.result_hash]).sort())};
}

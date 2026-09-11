import {getEncoding} from 'js-tiktoken';
import {structureHash} from './literature-structure-policy.mjs';
import {FIGURE_TEXT_POLICY,groupFigureLabels} from './figure-text-policy.mjs';
import {VISUAL_ASSOCIATION_VERSION,repairVisualAssociations,visualReferencesForBlocks} from './visual-association-policy.mjs';

export const CHUNK_PROFILE={version:'structure-chunks-v1',tokenizer:'cl100k_base',tokenizerPackage:'js-tiktoken',tokenizerVersion:'1.0.21',maxTokens:800,targetTokens:500,overlapTokens:60,textPolicy:'exact-parser-representation-v1',visualTextPolicy:FIGURE_TEXT_POLICY,visualAssociationPolicy:VISUAL_ASSOCIATION_VERSION};
const tokenizer=getEncoding(CHUNK_PROFILE.tokenizer);
export const countChunkTokens=text=>tokenizer.encode(text,[],[]).length;
const safeBoundary=(text,index)=>index>0&&index<text.length&&/[\uDC00-\uDFFF]/.test(text[index])?index-1:index;

export function splitTextRanges(text,maximum,overlap=0){
  if(!Number.isInteger(maximum)||maximum<16)throw new Error('Invalid token limit');
  const sentenceEnds=[...new Intl.Segmenter('en',{granularity:'sentence'}).segment(text)].map(s=>s.index+s.segment.length);
  const ranges=[];let start=0;
  while(start<text.length){
    if(countChunkTokens(text.slice(start))<=maximum){ranges.push({start,end:text.length});break;}
    let lo=start+1,hi=text.length,end=start;
    while(lo<=hi){const mid=Math.floor((lo+hi)/2),boundary=safeBoundary(text,mid);if(boundary<=start){lo=mid+1;continue;}if(countChunkTokens(text.slice(start,boundary))<=maximum){end=boundary;lo=mid+1;}else hi=mid-1;}
    const sentence=sentenceEnds.filter(n=>n>start&&n<=end).at(-1);
    if(sentence&&sentence-start>(end-start)*.4)end=sentence;
    else {const white=text.slice(start,end).search(/\s+\S*$/);if(white>0&&white>(end-start)*.6)end=start+white+1;}
    if(end<=start)throw new Error('Unable to split text safely');
    ranges.push({start,end});
    let next=end;
    // Only whole trailing sentences may overlap. Never cut a chemical token for overlap.
    for(const boundary of [start,...sentenceEnds.filter(n=>n>start&&n<end)].reverse()){
      if(boundary<=start)break;
      if(countChunkTokens(text.slice(boundary,end))<=overlap)next=boundary;else break;
    }
    start=next;
  }
  return ranges;
}

export function buildLiteratureChunks(extraction,{profile=CHUNK_PROFILE}={}){
  extraction=repairVisualAssociations(extraction);
  if(profile.tokenizer!=='cl100k_base'||!Number.isInteger(profile.maxTokens)||profile.maxTokens<64||profile.maxTokens>2000||!Number.isInteger(profile.targetTokens)||profile.targetTokens<16||profile.targetTokens>profile.maxTokens||!Number.isInteger(profile.overlapTokens)||profile.overlapTokens<0||profile.overlapTokens>=profile.maxTokens/2)throw new Error('Invalid chunk profile');
  const extractionId=extraction.id,documentId=extraction.documentId||extraction.document_id;
  const setId=`CHS-${structureHash([extractionId,profile]).slice(0,32)}`;
  const blocks=extraction.blocks.map(b=>({...b,sourceRef:b.sourceRef||b.source_ref,sectionPath:b.sectionPath||b.section_path||[]})).sort((a,b)=>a.ordinal-b.ordinal);
  const visualLabels=groupFigureLabels(blocks);
  const reps=[],byBlock=new Map(),chunks=[];
  const addRep=(block,text,kind,annotationId=null,cell=null)=>{
    if(!text&&kind!=='table-cell')return null;
    const id=`TXT-${structureHash([extractionId,block.id,annotationId,cell?.cellId,kind]).slice(0,32)}`;
    const rep={id,extractionId,blockId:block.id,annotationId,cellId:cell?.cellId||null,kind,text,textHash:structureHash(text),locators:cell?.locators?.length?cell.locators:block.locators,provenance:{documentId,extractionId,sourceHash:extraction.sourceHash||extraction.source_sha256,blockHash:block.contentHash||block.content_hash,origin:annotationId?'derived-parser-output':'parser-text',reviewStatus:'unreviewed',mapping:'exact-to-parser-text; pdf-region-only',...(cell?{row:cell.start_row_offset_idx,column:cell.start_col_offset_idx,rowSpan:cell.row_span||1,columnSpan:cell.col_span||1}:{})}};
    reps.push(rep);return rep;
  };
  for(const block of blocks){const rep=addRep(block,String(block.content.text||''),'block-text');if(rep)byBlock.set(block.id,rep);}
  const member=(rep,start=0,end=rep.text.length)=>({representationId:rep.id,blockId:rep.blockId,annotationId:rep.annotationId,cellId:rep.cellId,startUtf16:start,endUtf16:end,textHash:rep.textHash,exactText:rep.text.slice(start,end),locators:rep.locators,...(rep.cellId?{row:rep.provenance.row,column:rep.provenance.column}:{})});
  const labelsByFigure=new Map();
  for(const [blockId,figureId] of visualLabels.owners){const rep=byBlock.get(blockId);if(rep){if(!labelsByFigure.has(figureId))labelsByFigure.set(figureId,[]);labelsByFigure.get(figureId).push(member(rep));}}
  const incoming=(block,relations)=>(extraction.links||[]).filter(l=>(l.toBlockId||l.to_block_id)===block.id&&relations.includes(l.relation)&&l.status==='resolved').map(l=>byBlock.get(l.fromBlockId||l.from_block_id)).filter(Boolean);
  const contextFor=block=>incoming(block,['caption_of','note_for']).map(rep=>member(rep));
  const assemble=(members,context,section)=>{
    let text='';const segments=[];
    const append=(value,role,reference)=>{if(text)text+='\n\n';const startUtf16=text.length;text+=value;segments.push({startUtf16,endUtf16:text.length,role,...(reference?{member:reference}:{})});};
    if(section.length)append(section.join(' > '),'section-context');
    for(const [role,list] of [['context',context],['content',members]])for(const m of list){if(m.cellId)append(`[row ${m.row+1}, column ${m.column+1}${m.exactText===''?'; empty cell':''}]`,'table-position');append(m.exactText,role,m);}
    return {text,segments,tokens:countChunkTokens(text)};
  };
  const emit=(kind,members,context,block,extra=[])=>{
    if(chunks.length>=10000)throw new Error('Chunk count exceeds limit');
    const built=assemble(members,context,block.sectionPath);
    const visualMembers=labelsByFigure.get(block.id)||[];
    const sourceIds=new Set([block.id,...members.map(m=>m.blockId),...context.map(m=>m.blockId),...visualMembers.map(m=>m.blockId)]);
    const sourceIssues=(extraction.issues||[]).filter(i=>sourceIds.has(i.blockId)||!i.blockId).map(i=>i.code);
    const missingLocation=!block.locators.length||[...members,...context].some(m=>!m.locators.length);
    const issues=[...new Set([...extra,...sourceIssues,...(built.tokens>profile.maxTokens?['over-token-limit-preserved']:[]),...(missingLocation?['missing-source-region']:[])])];
    chunks.push({id:`${setId}-${chunks.length}`,setId,ordinal:chunks.length,kind,sectionPath:block.sectionPath,retrievalText:built.text,textHash:structureHash(built.text),tokenCount:built.tokens,members,contextMembers:context,visualMembers,tableRepair:block.tableRepair||null,segments:built.segments,issues,sourceBlockIds:[...sourceIds],locators:block.locators,assets:block.content.assets||[],eligible:!!built.text&&built.tokens<=profile.maxTokens&&!missingLocation&&!issues.includes('invalid-location')&&!issues.includes('visual-text-owner-ambiguous')});
  };
  let pending=null;
  const flush=()=>{if(pending){emit(pending.kind,pending.members,[],pending.block);pending=null;}};
  for(const block of blocks){
    const rep=byBlock.get(block.id);
    if(visualLabels.owners.has(block.id)){flush();continue;}
    if(visualLabels.ambiguous.has(block.id)){flush();emit(block.kind,rep?[member(rep)]:[],[],block,['visual-text-owner-ambiguous']);continue;}
    if(['page_furniture','reference_entry','section'].includes(block.kind)){flush();continue;}
    if(['paragraph','list_item'].includes(block.kind)&&rep){
      const headerTokens=countChunkTokens(block.sectionPath.join(' > '))+4;
      const ranges=splitTextRanges(rep.text,Math.max(16,profile.maxTokens-headerTokens),profile.overlapTokens);
      for(const range of ranges){
        const m=member(rep,range.start,range.end);
        const compatible=pending&&pending.kind===block.kind&&JSON.stringify(pending.block.sectionPath)===JSON.stringify(block.sectionPath)&&ranges.length===1;
        if(compatible&&assemble([...pending.members,m],[],block.sectionPath).tokens<=profile.targetTokens)pending.members.push(m);
        else {flush();pending={block,kind:block.kind,members:[m]};}
        if(ranges.length>1)flush();
      }
      continue;
    }
    flush();
    if(block.kind==='table'){
      const table=(block.annotations||[]).find(a=>a.kind==='table-structure');
      const cells=(table?.payload.table_cells||[]).map(cell=>({cell,rep:addRep(block,String(cell.text??cell.raw_text??''),'table-cell',table.id,cell)})).filter(x=>x.rep);
      const headers=cells.filter(x=>x.cell.column_header||x.cell.start_row_offset_idx===0);
      const context=[...contextFor(block),...headers.map(x=>member(x.rep))];
      const rows=new Map();
      for(const item of cells.filter(x=>!headers.includes(x))){const row=item.cell.start_row_offset_idx;if(!rows.has(row))rows.set(row,[]);rows.get(row).push(item);}
      let group=[];
      for(const [row,items] of [...rows].sort((a,b)=>a[0]-b[0])){
        const carried=cells.filter(x=>!headers.includes(x)&&x.cell.start_row_offset_idx<row&&x.cell.start_row_offset_idx+(x.cell.row_span||1)>row);
        const values=[...carried,...items].sort((a,b)=>a.cell.start_col_offset_idx-b.cell.start_col_offset_idx).map(x=>member(x.rep));
        const candidate=[...group,...values];
        if(group.length&&assemble(candidate,context,block.sectionPath).tokens>profile.maxTokens){emit('table',group,context,block);group=[];}
        group.push(...values);
      }
      emit('table',group.length?group:headers.map(x=>member(x.rep)),context,block,cells.length?[]:['table-structure-missing']);
      continue;
    }
    if(['figure','scheme','equation'].includes(block.kind)){
      const formula=(block.annotations||[]).find(a=>a.kind==='latex-transcription');
      const formulaRep=formula?addRep(block,String(formula.payload.latex||''),'formula-transcription',formula.id):null;
      emit(block.kind,formulaRep?[member(formulaRep)]:rep?[member(rep)]:[],contextFor(block),block,['visual-content-not-reviewed']);continue;
    }
    if(rep){const context=[];for(const range of splitTextRanges(rep.text,Math.max(16,profile.maxTokens-countChunkTokens(block.sectionPath.join(' > '))-4)))emit(block.kind,[member(rep,range.start,range.end)],context,block);}
  }
  flush();
  for(const chunk of chunks)chunk.visualReferences=visualReferencesForBlocks(extraction,chunk.sourceBlockIds).filter(ref=>chunk.members.some(m=>m.blockId===ref.sourceBlockId&&m.startUtf16<=ref.startUtf16&&m.endUtf16>=ref.endUtf16));
  for(const chunk of chunks)for(const m of [...chunk.members,...chunk.contextMembers,...chunk.visualMembers]){const rep=reps.find(r=>r.id===m.representationId);if(!rep||rep.text.slice(m.startUtf16,m.endUtf16)!==m.exactText)throw new Error('Chunk source mapping mismatch');}
  return {id:setId,extractionId,documentId,profile,profileHash:structureHash(profile),sourceHash:extraction.output_hash||extraction.outputHash,representations:reps,chunks,summary:{chunks:chunks.length,eligible:chunks.filter(c=>c.eligible).length,representations:reps.length,figureLabels:visualLabels.owners.size,ambiguousFigureLabels:visualLabels.ambiguous.size,overLimit:chunks.filter(c=>c.tokenCount>profile.maxTokens).length,issues:chunks.filter(c=>c.issues.length).length}};
}

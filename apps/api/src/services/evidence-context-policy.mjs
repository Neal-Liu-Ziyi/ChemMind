import {tokenSize} from './literature-analysis-policy.mjs';

export const EVIDENCE_CONTEXT_VERSION='source-context-v3';
export function modelEvidenceSource(source){
 const {graphBinding,...visible}=source;
 if(!source.evidenceUnits?.length)return visible;
 return {...visible,evidenceUnits:source.evidenceUnits.map(unit=>{const {graphBinding,...publicUnit}=unit;if(unit.text!==source.text)return publicUnit;const {text,...metadata}=publicUnit;return {...metadata,textReference:'source.text'};})};
}
export const evidenceSourceTokenSize=source=>tokenSize(modelEvidenceSource(source));
export function retainedSourceTextTokens(sources){
 const texts=new Map();for(const source of sources)for(const unit of source.evidenceUnits?.length?source.evidenceUnits:[source])if(typeof unit.text==='string'&&unit.text.trim())texts.set(JSON.stringify([source.documentId,source.setId,unit.chunkId||source.chunkId||unit.key||source.key||unit.id||source.id,unit.text]),unit.text);
 return [...texts.values()].reduce((sum,text)=>sum+tokenSize(text),0);
}
const locations=row=>[...(row.source_objects?.locators||[]),...(row.members||[]).flatMap(m=>m.locators||[]),...(row.context_members||[]).flatMap(m=>m.locators||[])];
export const sourceLocations=locations;
export const sourcePages=row=>[...new Set(locations(row).map(l=>l.pageNumber).filter(p=>Number.isInteger(p)&&p>0))].sort((a,b)=>a-b);
export function quoteSourceLocations(row,text){
 const full=row.retrieval_text||row.text||'';if(typeof text!=='string'||!text.trim())return [];
 const mapped=(row.segments||[]).filter(s=>s.member&&Number.isInteger(s.startUtf16)&&Number.isInteger(s.endUtf16)),matches=[];
 const structural=(row.segments||[]).filter((s,index,all)=>{
  if(s.member||!Number.isInteger(s.startUtf16)||!Number.isInteger(s.endUtf16))return false;
  const value=full.slice(s.startUtf16,s.endUtf16);
  if(s.role==='section-context'){const section=row.section_path||row.sectionPath||row.section;return value.length>0&&Array.isArray(section)&&value===section.join(' > ');}
  const next=all[index+1],m=next?.member;
  return s.role==='table-position'&&m?.cellId&&Number.isInteger(m.row)&&Number.isInteger(m.column)&&m.row>=0&&m.column>=0&&
   next.startUtf16>=s.endUtf16&&!full.slice(s.endUtf16,next.startUtf16).trim()&&
   value===`[row ${m.row+1}, column ${m.column+1}${m.exactText===''?'; empty cell':''}]`;
 }).map(s=>({...s,generated:true}));
 for(let start=full.indexOf(text);start>=0;start=full.indexOf(text,start+1)){
  const end=start+text.length,segments=mapped.filter(s=>s.startUtf16<end&&s.endUtf16>start);
  if(mapped.length){
   // Separators may be synthesized by chunk assembly; quoted words may not.
   let covered=start,valid=true;
   for(const segment of [...segments,...structural.filter(s=>s.startUtf16<end&&s.endUtf16>start)].sort((a,b)=>a.startUtf16-b.startUtf16)){
    if(!segment.generated&&!(segment.member.locators||[]).some(l=>Number.isInteger(l.pageNumber)&&l.pageNumber>0))continue;
    const from=Math.max(start,segment.startUtf16),to=Math.min(end,segment.endUtf16);
    if(full.slice(covered,from).trim()){valid=false;break;}
    if(!segment.generated&&typeof segment.member.exactText==='string'&&full.slice(from,to)!==segment.member.exactText.slice(from-segment.startUtf16,to-segment.startUtf16)){valid=false;break;}
    covered=Math.max(covered,to);
   }
   if(!valid||full.slice(covered,end).trim())continue;
  }
  const pages=mapped.length?[...new Set(segments.flatMap(s=>(s.member.locators||[]).map(l=>l.pageNumber)).filter(p=>Number.isInteger(p)&&p>0))].sort((a,b)=>a-b):row.pages||sourcePages(row);
  const generatedContext=structural.filter(s=>s.startUtf16<end&&s.endUtf16>start).map(s=>({role:s.role,startUtf16:Math.max(start,s.startUtf16),endUtf16:Math.min(end,s.endUtf16),text:full.slice(Math.max(start,s.startUtf16),Math.min(end,s.endUtf16))}));
  if(pages.length)matches.push({startUtf16:start,endUtf16:end,pages,...(generatedContext.length?{generatedContext}:{})});
 }
 return matches;
}
export function pagesForSourceText(row,text){
 const full=row.retrieval_text||row.text||'',start=full.indexOf(text),end=start+text.length;
 const segments=start>=0&&full.indexOf(text,start+1)<0?(row.segments||[]).filter(s=>s.member&&s.startUtf16<end&&s.endUtf16>start):[];
 const pages=[...new Set(segments.flatMap(s=>(s.member.locators||[]).map(l=>l.pageNumber)).filter(p=>Number.isInteger(p)&&p>0))].sort((a,b)=>a-b);
 return pages.length?pages:row.pages||sourcePages(row);
}
export function compareSourceOrder(a,b){
 const doc=String(a.document_id||a.documentId||'').localeCompare(String(b.document_id||b.documentId||''));if(doc)return doc;
 const loc=row=>locations(row).filter(l=>l.bbox?.length===4).sort((x,y)=>x.pageNumber-y.pageNumber||x.bbox[1]-y.bbox[1]||x.bbox[0]-y.bbox[0])[0];
 const x=loc(a),y=loc(b);
 return (sourcePages(a)[0]??Infinity)-(sourcePages(b)[0]??Infinity)||(x?.bbox[1]??0)-(y?.bbox[1]??0)||(x?.bbox[0]??0)-(y?.bbox[0]??0)||(a.ordinal??Infinity)-(b.ordinal??Infinity)||String(a.retrieval_text||a.text||'').localeCompare(String(b.retrieval_text||b.text||''));
}
const normalized=text=>String(text||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function queryCoverage(text,terms=[]){
 const hay=` ${normalized(text)} `,needles=[...new Set(terms.map(normalized).filter(Boolean))];
 return needles.length?needles.filter(term=>hay.includes(` ${term} `)).length/needles.length:0;
}
function windowText(row,terms){
 const text=row.retrieval_text;if(row.kind==='table'||tokenSize(text)<=500)return text;
 const parts=[...text.matchAll(/[^.!?。！？]+(?:[.!?。！？]+|$)/g)];
 let best={text:'',score:-1};
 for(let i=0;i<parts.length;i++){
  const start=parts[Math.max(0,i-1)].index,last=parts[Math.min(parts.length-1,i+1)],value=text.slice(start,last.index+last[0].length),score=queryCoverage(value,terms);
  if(tokenSize(value)<=650&&score>best.score)best={text:value,score};
 }
 // Do not silently truncate an indivisible scientific object to meet a budget.
 return best.text||text;
}
export function sourceUnit(row,terms=[],exact){
 exact||=row.graphQuote;
 const text=exact&&row.retrieval_text.includes(exact)?exact:windowText(row,terms);
 return {unitId:row.id,chunkId:row.id,kind:row.kind,ordinal:row.ordinal,pages:pagesForSourceText(row,text),section:row.section_path||[],text,...(sourceRetrievalBasis(row)?{retrievalBasis:sourceRetrievalBasis(row)}:{}),...(row.graphBinding?{graphBinding:row.graphBinding}:{})};
}
export function structureRetrievalBasis(row){return row.structureBindings?.length?{channel:'structure',origins:[...new Set(row.structureBindings.map(b=>b.origin))],scope:'Retrieved by literal structure text or unverified image references. This source is original text; retrieval does not confirm image identity, molecule roles or same-experiment pairing.'}:undefined;}
export function sourceRetrievalBasis(row){
 const structure=structureRetrievalBasis(row);
 if(!row.graphBinding)return structure;
 return {channel:structure?'structure-and-source-graph':'source-graph',origins:[...(structure?.origins||[]),'source-mentions-and-entry-provenance'],hops:row.graphBinding.path.hops,entryScope:row.graphBinding.entryScope,...(row.graphBinding.roleScope?{roleInterpretations:row.graphBinding.roleScope}:{}),scope:'Original source reached through source mentions, role claims or one candidate entry’s links. Role interpretations retain their own review status, assertion and attribution; review does not resolve chemical identity, experiment assignment or scientific validity. Entry notes apply only to their specified entry/zero-based table rows.'};
}
export function assembleEvidenceSources(rows,maxTokens,keywordSources=[],{terms=[],contextRows=rows,rerank=true,maxUnits=3,modelReranker=false}={}){
 if(!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>48000||!Number.isInteger(maxUnits)||maxUnits<1||maxUnits>4)throw new Error('Invalid evidence context limits');
 const pool=rows.slice(0,100),ranked=[...pool];
 if(rerank)ranked.sort((a,b)=>queryCoverage(b.retrieval_text,terms)-queryCoverage(a.retrieval_text,terms)||(a.hybridRank??Infinity)-(b.hybridRank??Infinity)||compareSourceOrder(a,b));
 const sources=[],seen=new Set();let tokens=0;
 for(const row of ranked){
  if(seen.has(row.document_id)||sources.length>=12)continue;
  const exact=keywordSources.find(s=>s.documentId===row.document_id&&typeof s.text==='string'&&s.text.trim()&&contextRows.some(r=>r.id===s.chunkId&&r.document_id===s.documentId&&(r.chunk_set_id||r.set_id)===s.setId&&r.eligible!==false&&r.authorized!==false&&r.lifecycleEligible!==false&&r.cutoffEligible!==false&&r.retrieval_text.includes(s.text)));
  const exactRow=exact&&pool.find(r=>r.id===exact.chunkId);
  const primary=!modelReranker&&exactRow&&queryCoverage(exactRow.retrieval_text,terms)>=queryCoverage(row.retrieval_text,terms)?exactRow:row;
  const unit=sourceUnit(primary,terms,primary===exactRow?exact.text:undefined);
  const source={id:`S${sources.length+1}`,documentId:row.document_id,title:row.title,setId:primary.chunk_set_id||primary.set_id,extractionId:primary.extraction_id,chunkId:primary.id,pages:unit.pages,text:unit.text,evidenceUnits:[unit],score:row.fusionScore,retrievalRanks:primary.retrievalRanks,documentRank:row.hybridRank};
  if(evidenceSourceTokenSize(source)>1400||tokens+evidenceSourceTokenSize(source)>maxTokens)continue;
  const same=contextRows.filter(r=>r.document_id===primary.document_id&&(r.chunk_set_id||r.set_id)===(primary.chunk_set_id||primary.set_id));
  const preferred=new Map(),keywordExtras=[];
  for(const candidate of exact?.evidenceUnits||[]){
   if(typeof candidate.text!=='string'||!candidate.text.trim()||candidate.documentId&&candidate.documentId!==primary.document_id||candidate.setId&&candidate.setId!==source.setId)continue;
   const current=same.find(r=>r.id===candidate.chunkId&&r.eligible!==false&&r.authorized!==false&&r.lifecycleEligible!==false&&r.cutoffEligible!==false&&r.retrieval_text.includes(candidate.text));
   if(!current||current.id===primary.id||preferred.has(current.id))continue;
   preferred.set(current.id,candidate.text);keywordExtras.push(current);
  }
  const nearby=same.filter(r=>r.id!==primary.id&&Number.isInteger(r.ordinal)&&Number.isInteger(primary.ordinal)&&Math.abs(r.ordinal-primary.ordinal)===1&&JSON.stringify(r.section_path||[])===JSON.stringify(primary.section_path||[])&&sourcePages(r).some(p=>unit.pages.includes(p)||(primary.section_path?.length&&unit.pages.some(q=>Math.abs(p-q)===1))));
  const contrary=pool.filter(r=>r.id!==primary.id&&r.document_id===primary.document_id&&queryCoverage(r.retrieval_text,terms)>0&&/\b(not|no|however|whereas|decreased|failed)\b|未|降低|相反/i.test(r.retrieval_text));
  const linked=pool.filter(r=>r.id!==primary.id&&r.document_id===primary.document_id&&(r.graphBinding?.anchorChunkIds?.includes(primary.id)||primary.graphBinding?.anchorChunkIds?.includes(r.id)));
  const extras=[...(exactRow&&primary!==exactRow?[exactRow]:[]),...keywordExtras,...contrary,...linked,...nearby.sort(compareSourceOrder)];
  for(const extra of extras){
   if(source.evidenceUnits.length>=maxUnits)break;
   const u=sourceUnit(extra,terms,preferred.get(extra.id));
   if(source.evidenceUnits.some(e=>e.chunkId===u.chunkId||e.text.includes(u.text)))continue;
   const next={...source,evidenceUnits:[...source.evidenceUnits,u]};
   if(evidenceSourceTokenSize(next)<=1400&&tokens+evidenceSourceTokenSize(next)<=maxTokens)source.evidenceUnits.push(u);
  }
  tokens+=evidenceSourceTokenSize(source);sources.push(source);seen.add(row.document_id);
 }
 const candidates=new Set(rows.map(r=>r.document_id)).size;
 return {sources,candidates,omitted:candidates-sources.length,diagnostics:{reason:sources.length?'candidates-found':'no-hybrid-candidates',selectedSourceTokens:tokens,contextVersion:EVIDENCE_CONTEXT_VERSION,reranker:modelReranker?'qwen3-reranker-v1':rerank?'query-term-coverage-v1':'fusion-only',modelReranker,candidateLimit:100,maxUnitsPerPaper:maxUnits,selectedUnits:sources.reduce((n,s)=>n+s.evidenceUnits.length,0)}};
}

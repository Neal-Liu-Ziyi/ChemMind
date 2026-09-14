import crypto from 'node:crypto';
import {linkTableFootnotes} from './table-footnote-policy.mjs';
export const EXPERIMENT_BINDING_VERSION='literature-experiment-bindings-v6';
export const bindingHash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const FIELD_ROLES=['unresolved','catalyst','reuse-cycle','substrate','product','solvent','temperature','time','loading','ratio','stirring','pressure','yield-unspecified','isolated-yield','analytical-yield','conversion','selectivity'];
const headerRole=text=>{
 const h=String(text).trim().toLowerCase();
 if(/^(?:entry|run|no\.?|experiment)$/.test(h))return 'entry';
 if(/^(?:catalyst )?(?:reuse|reusability|cycles?|recycling)(?:\s|\(|$)/.test(h))return 'reuse-cycle';
 if(/^catalyst(?:\s|$)/.test(h)&&!/(amount|loading|concentration)/.test(h))return 'catalyst';
 if(/^(substrate|reactant)(?:\s|$)/.test(h))return 'substrate';
 if(/^product(?:\s|$)/.test(h))return 'product';
 if(/^solvent(?:\s|$)/.test(h))return 'solvent';
 if(/^(?:reaction )?temperature(?:\s|\(|$)/.test(h))return 'temperature';
 if(/^(?:reaction )?time(?:\s|\(|$)/.test(h))return 'time';
 if(/^(?:catalyst )?(?:loading|amount|concentration)(?:\s|\(|$)/.test(h))return 'loading';
 if(/ratio/.test(h))return 'ratio';
 if(/^(?:isolated )?yield(?:\s|\(|$)/.test(h))return h.startsWith('isolated')?'isolated-yield':'yield-unspecified';
 if(/^conversion(?:\s|\(|$)/.test(h))return 'conversion';
 if(/^selectivity(?:\s|\(|$)/.test(h))return 'selectivity';
 return 'unresolved';
};
export function buildLiteratureExperiments(records,issues=[],excerpts=[]){
 const entries=[];
 for(const record of records){
  if(record.tableRows){
   for(const row of record.tableRows){
    if(row.row===0)continue;
    const fields=[];
    for(const cell of row.cells){
     const headers=(record.tableContext||[]).filter(h=>h.cellId&&h.blockId===row.blockId&&h.column===cell.column&&h.row===0);
     const labels=[...new Set(headers.map(h=>h.quote))];if(labels.length!==1)continue;
     const role=headerRole(labels[0]);if(role==='entry'||!cell.quote.trim())continue;
     fields.push({id:cell.cellId,role,raw:cell.quote,header:labels[0],source:{cellId:cell.cellId,blockId:row.blockId,row:row.row,column:cell.column,pages:cell.pages}});
    }
    if(!fields.some(f=>['yield-unspecified','isolated-yield','analytical-yield','conversion','selectivity'].includes(f.role))||!fields.some(f=>['catalyst','reuse-cycle','substrate','product','temperature','time','loading','ratio','solvent'].includes(f.role)))continue;
    const numericRoles=['temperature','time','loading','yield-unspecified','isolated-yield','analytical-yield','conversion','selectivity'];
    const suspect=fields.some(f=>numericRoles.includes(f.role)&&!/^(?:[<>≤≥~≈]\s*)?\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?(?:\s*[a-d*†‡])?$/.test(f.raw.trim()));
    if(suspect){issues.push({observationId:record.id,row:row.row,reason:'table-value-layout-unresolved'});continue;}
    const footnotes=linkTableFootnotes(record,row,fields);
    const noteSources=[...new Map(footnotes.links.filter(l=>l.note.evidence).map(l=>[`${l.note.evidence.chunkId}:${l.note.evidence.startUtf16}`,l.note.evidence])).values()];
    const base={id:`LEX-${bindingHash([record.evidence.setId,row.blockId,row.row]).slice(0,24)}`,observationId:record.id,binding:'same-table-row',origin:footnotes.origin,interpretation:'reported-table',fields:footnotes.fields,evidence:record.evidence,...(footnotes.links.length?{footnoteLinks:footnotes.links}:{}),...(footnotes.unresolved.length?{unresolvedFootnotes:footnotes.unresolved}:{}),qualifiers:(record.tableContext||[]).filter(c=>!c.cellId).map(c=>({quote:c.quote,pages:c.pages})),reviewStatus:'unreviewed',status:'active',formalExperiment:false};
    if(noteSources.length)base.evidenceUnits=[record.evidence,...noteSources];
    entries.push({...base,sourceFingerprint:bindingHash(base)});
   }
  }else if(record.origin==='this-study'&&record.interpretation==='reported-text'&&record.measurementKinds.length===1){
   // A source can be this paper's statement without reporting an observation.
   // Keep such text available for reading; do not turn a hypothetical target or
   // a denied result into measured fields of an experiment candidate.
   if(/\b(?:could|would|might|may|should|will|expected|estimated|theoretical|propose[ds]?|planned|intended)\b|\bnot\s+(?:performed|carried out|obtained|achieved|observed|measured|detected)\b/i.test(record.evidence.quote)){
    issues.push({observationId:record.id,reason:'statement-observation-unconfirmed'});continue;
   }
   const conditions=record.quantities.filter(q=>q.kind!=='percentage'),values=record.quantities.filter(q=>q.kind==='percentage');
   // Multiple reaction results or alternatives cannot be assigned just by proximity.
   if(!conditions.length||values.length!==1||/\b(?:respectively|whereas|compared|versus|different|varying|ranged|range)\b/i.test(record.evidence.quote))continue;
   if(conditions.some(q=>/[-–]|\bto\b/.test(q.valueText)))continue;
   const fields=[...conditions.map(q=>({id:`Q-${q.start}`,role:q.kind,raw:q.raw,header:'',source:{startUtf16:q.start,endUtf16:q.end,pages:record.evidence.pages}})),{id:`Q-${values[0].start}`,role:record.measurementKinds[0],raw:values[0].raw,header:'',source:{startUtf16:values[0].start,endUtf16:values[0].end,pages:record.evidence.pages}}];
   const base={id:`LEX-${bindingHash([record.id,'statement']).slice(0,24)}`,observationId:record.id,binding:'same-statement',origin:record.origin,interpretation:record.interpretation,fields,evidence:record.evidence,qualifiers:[],reviewStatus:'unreviewed',status:'active',formalExperiment:false};
   entries.push({...base,sourceFingerprint:bindingHash(base)});
  }
 }
 entries.push(...explicitContinuationEntries(records,excerpts,issues));
 // A repeated header/row across chunk splits is one candidate only if its source
 // interpretation is identical. Otherwise expose the conflict, never pick silently.
 const grouped=new Map();for(const e of entries){if(!grouped.has(e.id))grouped.set(e.id,[]);grouped.get(e.id).push(e);}
 return [...grouped.values()].map(list=>{const first=list[0];const same=list.every(e=>bindingHash([e.fields,e.qualifiers])===bindingHash([first.fields,first.qualifiers]));return same?first:{...first,status:'needs-review',bindingConflict:true};});
}
export function explicitContinuationEntries(records,excerpts,issues=[]){
 const entries=[];
 for(const result of records){
  if(result.tableRows||!/^\s*(?:Under these (?:reaction )?conditions|This reaction (?:gave|afforded|yielded)|该反应得到|在上述反应条件下)(?=\s|[，,。:]|$)/i.test(result.evidence.quote))continue;
  const e=excerpts.find(e=>e.chunkId===result.evidence.chunkId);if(!e)continue;
  const prior=records.filter(r=>!r.tableRows&&r.evidence.chunkId===result.evidence.chunkId&&r.evidence.endUtf16<=result.evidence.startUtf16).sort((a,b)=>b.evidence.endUtf16-a.evidence.endUtf16)[0];
  const reject=reason=>issues.push({observationId:result.id,reason});
  if(!prior||e.text.slice(prior.evidence.endUtf16,result.evidence.startUtf16).trim()){reject('continuation-antecedent-unresolved');continue;}
  const conditions=prior.quantities.filter(q=>q.kind!=='percentage'),values=result.quantities.filter(q=>q.kind==='percentage');
  const unsafe=/\[\s*\d|\b(?:respectively|whereas|compared|versus|different|another|varying|ranged|range|et al|reported by|previous|predicted|simulated|could|would|may|expected|estimated|theoretical|not performed|not carried out)\b/i;
  if(prior.origin!=='this-study'||!conditions.length||prior.quantities.some(q=>q.kind==='percentage')||prior.measurementKinds.length||result.origin!=='unclear'||result.interpretation!=='reported-text'||result.measurementKinds.length!==1||values.length!==1||result.quantities.some(q=>q.kind!=='percentage')||unsafe.test(prior.evidence.quote+' '+result.evidence.quote)||conditions.some(q=>/[-–]|\bto\b/.test(q.valueText))){reject('continuation-scope-unresolved');continue;}
  // Restrict first delivery to a shared original parser block. A chunk alone
  // may merge separate sections or experiments and is not proof of continuity.
  const blocksFor=r=>new Set((e.segments||[]).filter(s=>typeof s.member?.blockId==='string'&&s.member.blockId&&s.startUtf16<r.evidence.endUtf16&&s.endUtf16>r.evidence.startUtf16).map(s=>s.member.blockId));
  const a=blocksFor(prior),b=blocksFor(result);if(a.size!==1||b.size!==1||[...a][0]!==[...b][0]){reject('continuation-source-block-unresolved');continue;}
  const field=(q,r,role)=>({id:`Q-${r.id}-${q.start}`,role,raw:q.raw,header:'',source:{observationId:r.id,startUtf16:q.start,endUtf16:q.end,pages:r.evidence.pages}});
  const base={id:`LEX-${bindingHash([prior.id,result.id,'continuation']).slice(0,24)}`,observationId:prior.id,binding:'explicit-continuation',origin:'this-study',interpretation:'reported-text',fields:[...conditions.map(q=>field(q,prior,q.kind)),field(values[0],result,result.measurementKinds[0])],evidence:prior.evidence,evidenceUnits:[prior.evidence,result.evidence],qualifiers:[],reviewStatus:'unreviewed',status:'active',formalExperiment:false};
  entries.push({...base,sourceFingerprint:bindingHash(base)});
 }
 return entries;
}
export function validateExperimentReview(input,entry){
 if(!input||JSON.stringify(input).length>12000||Object.keys(input).some(k=>!['setId','entryId','sourceFingerprint','expectedVersion','requestId','action','origin','fieldRoles','reason'].includes(k)))throw new Error('Invalid literature review');
 if(input.entryId!==entry.id||input.sourceFingerprint!==entry.sourceFingerprint||input.setId!==entry.evidence.setId)throw new Error('文献来源已改变，请刷新并重新核查。');
 if(!Number.isInteger(input.expectedVersion)||input.expectedVersion<0||typeof input.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(input.requestId)||!['correct','retract','restore'].includes(input.action)||typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>1000)throw new Error('请填写有效的纠正说明与版本。');
 if(input.action==='correct'){
  if(!['this-study','cited-work','mixed','unclear'].includes(input.origin)||!Array.isArray(input.fieldRoles)||input.fieldRoles.length!==entry.fields.length||new Set(input.fieldRoles.map(f=>f.id)).size!==entry.fields.length||input.fieldRoles.some(f=>Object.keys(f).some(k=>!['id','role'].includes(k))||!entry.fields.some(e=>e.id===f.id)||!FIELD_ROLES.includes(f.role)))throw new Error('只能调整已有来源字段的分类，不能添加无来源数值。');
 }else if(input.origin!==undefined||input.fieldRoles!==undefined)throw new Error('撤回或恢复不应同时更改字段。');
 return input;
}
export function applyExperimentReviews(card,rows){
 const all=card.observations?.experiments||[],stale=rows.filter(r=>r.chunk_set_id!==card.setId||!all.some(e=>e.id===r.entry_id&&e.sourceFingerprint===r.source_fingerprint));
 const experiments=all.map(entry=>{
  const history=rows.filter(r=>r.chunk_set_id===card.setId&&r.entry_id===entry.id&&r.source_fingerprint===entry.sourceFingerprint).sort((a,b)=>a.version-b.version);
  let result={...entry,reviewVersion:0};
  for(const h of history){const p=h.payload;result={...result,reviewVersion:h.version,reviewNote:h.reason,reviewStatus:'researcher-adjusted'};
   if(h.action==='correct')result={...result,origin:p.origin,fields:result.fields.map(f=>({...f,role:p.fieldRoles.find(v=>v.id===f.id).role}))};
   else result.status=h.action==='retract'?'retracted':entry.status;
  }
  return {...result,reviewHistory:history.map(h=>({version:h.version,action:h.action,reason:h.reason,createdAt:h.created_at,payload:h.payload})),automatic:{origin:entry.origin,fields:entry.fields}};
 });
 return {...card,observations:{...card.observations,experiments},reviewSummary:{staleReviews:stale.length,staleHistory:stale.map(h=>({entryId:h.entry_id,setId:h.chunk_set_id,version:h.version,action:h.action,reason:h.reason,createdAt:h.created_at})),activeEntries:experiments.filter(e=>e.status==='active').length,retractedEntries:experiments.filter(e=>e.status==='retracted').length}};
}

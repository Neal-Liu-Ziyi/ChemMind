import crypto from 'node:crypto';
import {CHEMICAL_ENTITIES,entityMentions} from './chemical-entity-policy.mjs';
import {pagesForSourceText} from './evidence-context-policy.mjs';
import {buildLiteratureExperiments,EXPERIMENT_BINDING_VERSION} from './literature-experiment-policy.mjs';
import {resolveCompoundReferences} from './literature-reference-policy.mjs';
import {numericFootnoteContext} from './numeric-footnote-policy.mjs';
import {explicitChemicalRoleStatements} from './literature-role-policy.mjs';

export const SEMANTIC_CARD_VERSION='source-observations-v8';
export function sourceOperationMentions(text){
 const patterns=[
  ['magnetic-stirring',/\bmagnetic(?:ally)?\s+(?:stirring|stirred|stirrer|whisk)\b|磁力搅拌/gi],
  ['magnetic-separation',/\bmagnetic\s+separation\b|\bmagnetically\s+(?:separated|recovered)\b|\b(?:separated|recovered)\b[^.;!?]{0,60}\b(?:with|using|by)\s+(?:(?:an?|the)\s+)?(?:external\s+)?(?:magnet|magnetic\s+field)\b|磁(?:性)?分离|(?:磁铁|磁场)(?:分离|回收)/gi],
  ['filtration',/\b(?:filtration|filtered)\b|过滤/gi],
  ['centrifugation',/\bcentrifug(?:ation|ed|ing)\b|离心/gi],
  ['washing',/\b(?:washed|washing|rinsed)\b|洗涤/gi],
  ['drying',/\b(?:dried|drying)\b|干燥/gi],
  ['distillation',/\bdistillation\b|蒸馏/gi]
 ];
 return patterns.flatMap(([kind,pattern])=>[...text.matchAll(pattern)].map(m=>({kind,quote:m[0],startUtf16:m.index,endUtf16:m.index+m[0].length,assertion:'not-assessed',target:'unresolved'}))).sort((a,b)=>a.startUtf16-b.startUtf16||a.kind.localeCompare(b.kind));
}
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
const metricPatterns=[['isolated-yield',/\bisolated yield\b/i],['analytical-yield',/\b(?:GC|NMR|HPLC|analytical)\s+yield\b/i],['conversion',/\bconversion\b/i],['selectivity',/\bselectivity\b/i],['yield-unspecified',/\byield\b/i]];
export function observationOriginCues(text){
 const patterns=[
  ['cited-work',/\b[A-Z][A-Za-z'-]+\s+et\s+al\.?\s*,?\s*(?:\[[^\]]+\]|\([^)]*\)|\d{4})?\s*,?\s*(?:reported|described|studied|showed|found|investigated|obtained|observed|measured|demonstrated)\b/g],
  ['cited-work',/\b(?:reported|described|studied|shown)\s+by\s+[A-Z][a-z]+\b/g],
  ['cited-work',/\b(?:previous|earlier)\s+(?:work|studies|study|research)\b/gi],
  ['this-study',/\b(?:in\s+(?:this|the present)\s+(?:study|work)|we\s+(?:(?:also|next|further)\s+)?(?:found|observed|measured|studied|investigated|used|report|detected|titrated|employed)|our\s+(?:results|experiments|study))\b/gi]
 ];
 return patterns.flatMap(([origin,pattern])=>[...text.matchAll(pattern)].map(m=>({origin,quote:m[0],startUtf16:m.index,endUtf16:m.index+m[0].length}))).sort((a,b)=>a.startUtf16-b.startUtf16);
}
export function observationOrigin(text){
 const cues=observationOriginCues(text),cited=cues.some(c=>c.origin==='cited-work'),own=cues.some(c=>c.origin==='this-study');
 return cited?(own?'mixed':'cited-work'):own?'this-study':'unclear';
}
export function observationQuantities(text){
 const values=[];
 const pattern=/(?<![\p{L}\d.])(?:[<>≤≥~≈]\s*)?-?\d+(?:\.\d+)?(?:\s*(?:[-–]|to)\s*\d+(?:\.\d+)?)?\s*(?:°\s*C|◦\s*C|K\b|rpm\b|h\b|hours?\b|min(?:utes?)?\b|MPa\b|kPa\b|bar\b|wt\s*%|mol\s*%|%)/giu;
 for(const m of text.matchAll(pattern)){
  const raw=m[0],unit=raw.match(/(?:°\s*C|◦\s*C|K|rpm|hours?|h|minutes?|min|MPa|kPa|bar|wt\s*%|mol\s*%|%)$/i)?.[0]||'';
  const kind=/°|◦|^K$/i.test(unit)?'temperature':/^(h|hours?|min|minutes?)$/i.test(unit)?'time':/^rpm$/i.test(unit)?'stirring':/pa|bar/i.test(unit)?'pressure':/wt|mol/i.test(unit)?'loading':'percentage';
  values.push({kind,raw,unit,start:m.index,end:m.index+raw.length,valueText:raw.slice(0,raw.length-unit.length).trim(),binding:'unassigned-to-experiment'});
 }
 return values;
}
function metrics(text){
 const found=metricPatterns.filter(([,p])=>p.test(text)).map(([name])=>name);
 return found.filter(name=>name!=='yield-unspecified'||!found.some(n=>n.endsWith('-yield')&&n!=='yield-unspecified'));
}
function interpretation(text){
 const predicted=/\b(predicted|prediction|simulated|simulation|calculated yield)\b/i.test(text);
 const measured=/\b(experimental|measured|observed|isolated)\b/i.test(text);
 return predicted?(measured?'mixed-predicted-and-reported':'predicted'):'reported-text';
}
export function buildSemanticObservations({documentId,extractionId,setId,excerpts,structure},maxRecords=300){
 const records=[],seen=new Set();let omitted=0;
 const add=(excerpt,quote,start,extra={})=>{
  const quantities=extra.tableRows?[]:observationQuantities(quote),measurementKinds=metrics(quote);
  const methods=[['GC-FID',/\bGC[ -]?FID\b/i],['GC-MS',/\bGC[ -]?MS\b/i],['NMR',/\bNMR\b/i],['HPLC',/\bHPLC\b/i],['titration',/\btitrat(?:ion|ed)\b/i],['external-calibration',/\bexternal calibration\b/i],['internal-standard',/\binternal standard\b/i],['UNIFAC',/\bUNIFAC\b/i]].filter(([,p])=>p.test(quote)).map(([name])=>name);
  const reaction=/\b(esterification|transesterification|reactants?|substrates?|cataly[sz]|catalyst)\b/i.test(quote);
  const roleStatements=extra.tableRows?[]:explicitChemicalRoleStatements(quote);
  const operationMentions=extra.tableRows?[]:sourceOperationMentions(quote);
  const categories=[...(measurementKinds.length?['measurement']:[]),...(quantities.some(q=>q.kind!=='percentage')&&reaction?['conditions']:[]),...(methods.length?['method']:[]),...(operationMentions.length?['operation']:[]),...(extra.tableRows?['table']:[]),...(roleStatements.length?['chemical-role']:[])];
  if(!categories.length)return;
  const key=hash([quote,extra.tableBlockId??null]);if(seen.has(key))return;seen.add(key);
  if(records.length>=maxRecords){omitted++;return;}
  const entityMentionsInQuote=CHEMICAL_ENTITIES.flatMap(e=>entityMentions(quote,e).map(m=>({entityId:e.id,name:e.name,mention:m.mention,chemicalClass:e.role,experimentalRole:'unresolved'})));
  records.push({id:`OBS-${hash([setId,excerpt.chunkId,start,key])}`,categories,roleStatements,operationMentions,origin:extra.tableRows?'unclear':observationOrigin(quote),originCues:extra.tableRows?[]:observationOriginCues(quote),interpretation:interpretation(quote),measurementKinds,quantities,methods,entities:entityMentionsInQuote,
   evidence:{documentId,extractionId,setId,chunkId:excerpt.chunkId,quote,startUtf16:start,endUtf16:start+quote.length,pages:pagesForSourceText(excerpt,quote)},
   reviewStatus:'unreviewed',experimentId:null,extractionMethod:'bounded-source-rules',...extra});
 };
 for(const e of excerpts){
  if(e.kind==='table'){
   const groups=new Map();
   for(const m of e.members||[]){if(!m.cellId||!Number.isInteger(m.row))continue;const key=`${m.blockId}:${m.row}`;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(m);}
   const tableRows=[...groups.values()].map(cells=>{const used=[...cells].sort((a,b)=>a.column-b.column);return {row:used[0].row,blockId:used[0].blockId,cells:used.map(m=>({cellId:m.cellId,column:m.column,quote:m.exactText,pages:(m.locators||[]).map(l=>l.pageNumber)}))};});
   const tableContext=(e.contextMembers||[]).map(m=>({quote:m.exactText,blockId:m.blockId,cellId:m.cellId,row:m.row,column:m.column,pages:(m.locators||[]).map(l=>l.pageNumber)}));
   if(tableRows.length)add(e,e.text,0,{tableRows,tableContext,tableBlockId:tableRows[0].blockId});
   continue;
  }
  if(!['paragraph','list_item'].includes(e.kind))continue;
  for(const part of new Intl.Segmenter('en',{granularity:'sentence'}).segment(e.text)){
   const quote=part.segment.trim(),start=part.index+part.segment.indexOf(quote);
   if(quote.length<12||quote.length>1500)continue;
   add(e,quote,start);
  }
 }
 for(const record of records)if(record.tableRows)record.numericFootnotes=numericFootnoteContext(record,structure,excerpts);
 const bindingIssues=[],experiments=buildLiteratureExperiments(records,bindingIssues,excerpts),compoundReferences=resolveCompoundReferences(excerpts,{documentId,extractionId,setId});
 return {version:SEMANTIC_CARD_VERSION,bindingVersion:EXPERIMENT_BINDING_VERSION,records,experiments,bindingIssues,compoundReferences,coverage:{sourceChunks:excerpts.length,recordedChunks:new Set(records.map(r=>r.evidence.chunkId)).size,records:records.length,omittedRecords:omitted},limitations:['Local rule extraction, not exhaustive semantic interpretation.','Entity mentions and same-sentence values are not verified experiment assignments.','Unmarked or mixed study origin remains unresolved; literature observations are not project measurements.','Table rows preserve source cells and context; header, footnote and compound-number interpretation remains unreviewed.']};
}

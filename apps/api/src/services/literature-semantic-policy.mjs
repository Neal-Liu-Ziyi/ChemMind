import crypto from 'node:crypto';
import {CHEMICAL_ENTITIES,entityMentions} from './chemical-entity-policy.mjs';
import {pagesForSourceText} from './evidence-context-policy.mjs';
import {buildLiteratureExperiments,EXPERIMENT_BINDING_VERSION} from './literature-experiment-policy.mjs';
import {resolveCompoundReferences} from './literature-reference-policy.mjs';
import {numericFootnoteContext} from './numeric-footnote-policy.mjs';

export const SEMANTIC_CARD_VERSION='source-observations-v4';
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
const metricPatterns=[['isolated-yield',/\bisolated yield\b/i],['analytical-yield',/\b(?:GC|NMR|HPLC|analytical)\s+yield\b/i],['conversion',/\bconversion\b/i],['selectivity',/\bselectivity\b/i],['yield-unspecified',/\byield\b/i]];
export function observationOrigin(text){
 const cited=/\b[A-Z][A-Za-z'-]+\s+et\s+al\.?\s*(?:\[[^\]]+\]|\([^)]*\)|,?\s*\d{4})?\s*(?:reported|described|studied|showed|found|investigated)\b/.test(text)||/\b(?:reported|described|studied|shown) by\s+[A-Z][a-z]+\b/.test(text)||/\b(?:previous|earlier) (?:work|studies|study|research)\b/i.test(text);
 const own=/\b(in (?:this|the present) (?:study|work)|we (?:found|observed|measured|studied|investigated|used|report)|our (?:results|experiments|study))\b/i.test(text);
 if(cited)return own?'mixed':'cited-work';
 return own?'this-study':'unclear';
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
  const categories=[...(measurementKinds.length?['measurement']:[]),...(quantities.some(q=>q.kind!=='percentage')&&reaction?['conditions']:[]),...(methods.length?['method']:[]),...(extra.tableRows?['table']:[])];
  if(!categories.length)return;
  const key=hash([quote,extra.tableBlockId??null]);if(seen.has(key))return;seen.add(key);
  if(records.length>=maxRecords){omitted++;return;}
  const entityMentionsInQuote=CHEMICAL_ENTITIES.flatMap(e=>entityMentions(quote,e).map(m=>({entityId:e.id,name:e.name,mention:m.mention,chemicalClass:e.role,experimentalRole:'unresolved'})));
  records.push({id:`OBS-${hash([setId,excerpt.chunkId,start,key])}`,categories,origin:extra.tableRows?'unclear':observationOrigin(quote),interpretation:interpretation(quote),measurementKinds,quantities,methods,entities:entityMentionsInQuote,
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

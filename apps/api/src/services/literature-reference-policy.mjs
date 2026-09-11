import crypto from 'node:crypto';
import {CHEMICAL_ENTITIES,entityMentions} from './chemical-entity-policy.mjs';
import {pagesForSourceText} from './evidence-context-policy.mjs';
export const COMPOUND_REFERENCE_VERSION='explicit-compound-references-v1';
const key=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
function evidence(e,start,end,context){return {...context,chunkId:e.chunkId,quote:e.text.slice(start,end),startUtf16:start,endUtf16:end,pages:pagesForSourceText(e,e.text.slice(start,end))};}
export function resolveCompoundReferences(excerpts,context){
 const definitions=[],references=[],seen=new Set();
 for(const e of excerpts){
  if(!['paragraph','list_item'].includes(e.kind)||e.section?.some(s=>/references|bibliography/i.test(s)))continue;
  for(const entity of CHEMICAL_ENTITIES)for(const mention of entityMentions(e.text,entity)){
   const after=e.text.slice(mention.end),label=/^\s*\(\s*([1-9]\d{0,2}[a-z]?)\s*\)/.exec(after);if(!label)continue;
   const prior=e.text.slice(Math.max(0,mention.start-180),mention.start);
   if(/\bet al\.?|reported by|previous(?:ly)?|earlier work/i.test(prior))continue;
   const token=label[1],quoteEnd=mention.end+label[0].length,id=`CMP-${key([context.setId,e.chunkId,mention.start,token,entity.id])}`;
   const signature=key([token,entity.id,e.chunkId,mention.start]);if(seen.has(signature))continue;seen.add(signature);
   definitions.push({id,label:token,entityId:entity.id,name:entity.name,status:'source-defined-unreviewed',evidence:evidence(e,mention.start,quoteEnd,context)});
  }
 }
 const byLabel=new Map();for(const d of definitions){if(!byLabel.has(d.label))byLabel.set(d.label,[]);byLabel.get(d.label).push(d);}
 for(const e of excerpts){
  if(!['paragraph','list_item'].includes(e.kind)||e.section?.some(s=>/references|bibliography/i.test(s)))continue;
  // Explicit compound nouns or numbered reaction subjects only. Never bare
  // digits in table titles, references, measurements or experimental entries.
  const patterns=[/\b(?:compound|substrate|product|intermediate)\s+([1-9]\d{0,2}[a-z]?)\b/gi,/(?<![\p{L}\d.[(])([1-9]\d{0,2}[a-z]?)\s+(?:has been|was|is)\s+(?:refluxed|reacted|treated|converted|isolated|obtained)\b/gu];
  const positions=new Set();
  for(const pattern of patterns)for(const m of e.text.matchAll(pattern)){
   const start=m.index,end=start+m[0].length;if(positions.has(start))continue;positions.add(start);
   if(/^(?:\.\d|\s*(?:%|wt\b|mol\b|mmol\b|mg\b|g\b|mL\b|°|:|[-–]\s*\d))/.test(e.text.slice(end)))continue;
   if(/\b(?:table|figure|fig\.?|scheme|entry|equation|eq\.?)\s*$/i.test(e.text.slice(Math.max(0,start-25),start)))continue;
   const defs=byLabel.get(m[1])||[],identities=[...new Set(defs.map(d=>d.entityId))];
   const preceding=e.text.slice(Math.max(0,start-200),start),cited=/\bet al\.?|reported by|previous(?:ly)?|earlier work/i.test(preceding);
   const status=cited?'cited-scope-unresolved':identities.length===1?'source-linked-unreviewed':identities.length>1?'ambiguous':'undefined';
   references.push({id:`REF-${key([context.setId,e.chunkId,start,m[1]])}`,label:m[1],status,...(status==='source-linked-unreviewed'?{entityId:identities[0],name:defs[0].name}:{}),definitionIds:defs.map(d=>d.id),evidence:evidence(e,start,end,context),experimentalRole:'unresolved'});
  }
 }
 return {version:COMPOUND_REFERENCE_VERSION,definitions,references,unresolved:references.filter(r=>r.status!=='source-linked-unreviewed').length,scope:'Explicit names from the curated entity dictionary only; no structure or experimental role inference. Conflicting labels and cited scopes remain unresolved.'};
}

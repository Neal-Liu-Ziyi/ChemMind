import {knownEntities,entityMentions} from './chemical-entity-policy.mjs';
import {localQueryTerms} from './literature-retrieval-policy.mjs';
export function researchLiteratureSources(cards,question,selectedIds=[]){
 const selected=new Set(selectedIds),named=knownEntities(question),entities=named.some(e=>e.role!=='product')?named.filter(e=>e.role!=='product'):named,terms=localQueryTerms([question]),candidates=[];
 const measurement=/收率|产率|转化率|选择性|定量|测量|校准|yield|conversion|selectivity|quantif|calibrat|measurement/i.test(question);
 for(const card of cards)for(const entry of card.observations?.experiments||[]){
  if(entry.status!=='active'||entry.bindingConflict||entry.formalExperiment!==false||entry.evidence?.setId!==card.setId||!entry.sourceFingerprint)continue;
  const units=entry.evidenceUnits||[entry.evidence];if(units.some(u=>!u.quote||!u.pages?.length||!card.excerpts?.some(e=>e.chunkId===u.chunkId&&e.text.includes(u.quote)&&u.pages.every(p=>e.pages.includes(p)))))continue;
  const id=`literature-entry:${entry.id}:${entry.sourceFingerprint.slice(0,20)}:v${entry.reviewVersion||0}`;
  const text=[card.title,...units.map(u=>u.quote)].join(' '),entityScore=entities.filter(e=>entityMentions(text,e).length).length,termScore=terms.filter(t=>text.toLowerCase().includes(t.toLowerCase())).length;
  const fields=entry.fields.map(f=>({role:f.role,value:f.raw,header:f.header||'',footnoteConflict:!!f.footnoteConflict})),hasMeasurement=fields.some(f=>['isolated-yield','analytical-yield','yield-unspecified','conversion','selectivity'].includes(f.role));
  // A source match is a candidate for verification, never an exact-system claim.
  const relevant=entities.length?entityScore>=Math.min(2,entities.length):termScore>0||measurement&&hasMeasurement;
  if(!relevant&&!selected.has(id))continue;
  candidates.push({id,kind:'literature-entry',basis:'literature',documentId:card.documentId,entryId:entry.id,setId:card.setId,sourceFingerprint:entry.sourceFingerprint,reviewVersion:entry.reviewVersion||0,reviewStatus:entry.reviewStatus,origin:entry.origin,
   label:`${card.title} · ${fields.filter(f=>f.role!=='unresolved').sort((a,b)=>Number(/yield|conversion|selectivity/.test(b.role))-Number(/yield|conversion|selectivity/.test(a.role))).slice(0,3).map(f=>`${f.role}: ${f.value}`).join('; ')}`.slice(0,350),fields:fields.slice(0,12),pages:[...new Set(units.flatMap(u=>u.pages))],quote:units[0].quote.slice(0,600),quoteTruncated:units[0].quote.length>600,
   url:`/api/projects/PROJECT/literature/${card.documentId}/file#page=${units[0].pages[0]}`,relevance:'candidate-only',measurementCheck:measurement&&hasMeasurement,score:entityScore*10+termScore+(measurement&&hasMeasurement?2:0)});
 }
 candidates.sort((a,b)=>Number(selected.has(b.id))-Number(selected.has(a.id))||b.score-a.score||a.documentId.localeCompare(b.documentId)||a.entryId.localeCompare(b.entryId));
 const sources=[],counts=new Map();for(const source of candidates){const n=counts.get(source.documentId)||0;if(n>=2&&!selected.has(source.id))continue;if(sources.length>=20)break;const {score,...value}=source;sources.push(value);counts.set(source.documentId,n+1);}
 return {sources,totalCandidates:candidates.length,omitted:candidates.length-sources.length,scope:'Candidate literature only; source matching does not establish experimental applicability.'};
}

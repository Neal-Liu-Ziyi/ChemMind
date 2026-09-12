import {scientificGraphHash} from './scientific-graph-policy.mjs';
import {CHEMICAL_ENTITIES,entityMentions} from './chemical-entity-policy.mjs';
import {canonicalHybridRows} from './hybrid-chunk-policy.mjs';
import {sourcePages} from './evidence-context-policy.mjs';
export const LITERATURE_GRAPH_VERSION='literature-source-graph-v1';

// This is a graph of source-backed mentions and candidate-entry provenance.
// Its edges never assert that chemicals reacted together or caused an outcome.
export function buildLiteratureSourceGraph(cards,rows){
 if(!Array.isArray(cards)||cards.length>200||!Array.isArray(rows)||rows.length>5000)throw new Error('Literature graph evaluation scope exceeds its limit');
 const current=canonicalHybridRows(rows),byId=new Map(current.map(r=>[r.id,r])),nodes=new Map(),edges=[],issues=[];
 const add=(id,kind,label,properties)=>{if(!nodes.has(id))nodes.set(id,{id,kind,label,properties});};
 const link=(source,target,relationship,evidence)=>{if(nodes.has(source)&&nodes.has(target))edges.push({id:scientificGraphHash([source,target,relationship,evidence]),source,target,relationship,evidence,interpretation:'source-association-only'});};
 const sourceValid=(card,source)=>{const row=byId.get(source?.chunkId);return row&&nodes.has(`chunk:${row.id}`)&&row.document_id===card.documentId&&(row.chunk_set_id||row.set_id)===card.setId&&typeof source.quote==='string'&&source.quote.trim()&&Number.isInteger(source.startUtf16)&&Number.isInteger(source.endUtf16)&&source.startUtf16>=0&&source.endUtf16>source.startUtf16&&row.retrieval_text.slice(source.startUtf16,source.endUtf16)===source.quote&&source.documentId===card.documentId&&source.setId===card.setId&&source.extractionId===card.extractionId&&Array.isArray(source.pages)&&source.pages.length>0&&source.pages.every(p=>sourcePages(row).includes(p));};
 for(const card of cards){
  const excerpts=(card.excerpts||[]).filter(e=>{const row=byId.get(e.chunkId);return row?.document_id===card.documentId&&(row.chunk_set_id||row.set_id)===card.setId&&row.retrieval_text===e.text;});
  if(!excerpts.length)continue;
  for(const e of excerpts)add(`chunk:${e.chunkId}`,'source',e.text,{chunkId:e.chunkId,documentId:card.documentId,setId:card.setId});
  for(const entity of CHEMICAL_ENTITIES)for(const e of excerpts)for(const mention of entityMentions(e.text,entity)){
   const id=`entity:${entity.id}`;add(id,'entity',entity.name,{entityId:entity.id,identityBasis:'curated-name-aliases',role:'unresolved'});
   link(id,`chunk:${e.chunkId}`,'mentioned-in',{chunkId:e.chunkId,quote:mention.mention,startUtf16:mention.start,endUtf16:mention.end});
  }
  for(const entry of card.observations?.experiments||[]){
   if(entry.status!=='active'||entry.bindingConflict)continue;
   const sources=entry.evidenceUnits||[entry.evidence];
   if(!sources.length||sources.some(s=>!sourceValid(card,s))){issues.push({entryId:entry.id,reason:'entry-source-mismatch'});continue;}
   const id=`entry:${card.documentId}:${entry.id}`;
   const rows=[...new Map((entry.fields||[]).filter(f=>f.source?.blockId&&Number.isInteger(f.source.row)).map(f=>[`${f.source.blockId}:${f.source.row}`,{blockId:f.source.blockId,rowIndex:f.source.row}])).values()];
   add(id,'candidate-entry',`Source entry ${entry.id}`,{entryId:entry.id,documentId:card.documentId,setId:card.setId,origin:entry.origin,reviewStatus:entry.reviewStatus,reviewVersion:entry.reviewVersion||0,binding:entry.binding,rowScopes:rows,sourceFingerprint:entry.sourceFingerprint,scientificValidation:'not-performed'});
   for(const source of sources)link(id,`chunk:${source.chunkId}`,'has-source',source);
  }
 }
 const uniqueEdges=[...new Map(edges.map(e=>[e.id,e])).values()].sort((a,b)=>a.id.localeCompare(b.id));
 const body={version:LITERATURE_GRAPH_VERSION,nodes:[...nodes.values()].sort((a,b)=>a.id.localeCompare(b.id)),edges:uniqueEdges,issues:issues.sort((a,b)=>a.entryId.localeCompare(b.entryId)),scope:'Source mentions and provenance of active candidate entries; not a graph of confirmed chemical reactions.'};
 return {...body,hash:scientificGraphHash(body)};
}

export function traverseLiteratureSourceGraph(graph,{queryText,maxHops=3,maxNodes=80,maxSeeds=6}={}){
 if(typeof queryText!=='string'||!queryText.trim()||queryText.length>2000||!Number.isInteger(maxHops)||maxHops<1||maxHops>3||!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>200||!Number.isInteger(maxSeeds)||maxSeeds<1||maxSeeds>6)throw new Error('Invalid literature graph query');
 const terms=[...new Set(queryText.toLowerCase().match(/[a-z][a-z0-9-]{2,}|[\p{Script=Han}]{2,}/gu)||[])].filter(t=>!['the','and','with','from','this','that','which','paper','papers','study','research','evidence','source','what','how'].includes(t));
 const entityIds=new Set(CHEMICAL_ENTITIES.filter(e=>entityMentions(queryText,e).length).map(e=>`entity:${e.id}`));
 const ranked=graph.nodes.map(n=>({node:n,score:(queryText.includes(n.id)?100:0)+(entityIds.has(n.id)?20:0)+terms.filter(t=>n.label.toLowerCase().includes(t)).length})).filter(r=>r.score>0).sort((a,b)=>b.score-a.score||a.node.id.localeCompare(b.node.id)).slice(0,maxSeeds);
 const byId=new Map(graph.nodes.map(n=>[n.id,n])),adj=new Map();for(const edge of graph.edges)for(const [a,b]of[[edge.source,edge.target],[edge.target,edge.source]]){if(!adj.has(a))adj.set(a,[]);adj.get(a).push({id:b,edge});}
 const seen=new Map(),queue=ranked.map(r=>({id:r.node.id,hops:0,path:[],seed:r.node.id,entryId:r.node.kind==='candidate-entry'?r.node.id:null}));
 while(queue.length&&seen.size<maxNodes){
  const item=queue.shift();if(seen.has(item.id)||!byId.has(item.id))continue;seen.set(item.id,item);
  if(item.hops<maxHops)for(const next of adj.get(item.id)||[]){
   const target=byId.get(next.id);if(!target)continue;
   // Co-mention does not license a hop into a second chemical-name hub.
   // A path may use one candidate entry's provenance, never merge entries.
   if(target.kind==='entity'||target.kind==='candidate-entry'&&item.entryId&&item.entryId!==target.id)continue;
   queue.push({id:next.id,hops:item.hops+1,path:[...item.path,next.edge.id],seed:item.seed,entryId:target.kind==='candidate-entry'?target.id:item.entryId});
  }
 }
 return {graphHash:graph.hash,seeds:ranked.map(r=>r.node.id),paths:[...seen.values()],sourceIds:[...seen.keys()].filter(id=>byId.get(id).kind==='source').map(id=>byId.get(id).properties.chunkId),limited:queue.length>0,scope:graph.scope};
}

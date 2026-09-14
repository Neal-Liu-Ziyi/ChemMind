import {scientificGraphHash} from './scientific-graph-policy.mjs';
import {CHEMICAL_ENTITIES,entityMentions} from './chemical-entity-policy.mjs';
import {canonicalHybridRows} from './hybrid-chunk-policy.mjs';
import {sourcePages,quoteSourceLocations} from './evidence-context-policy.mjs';
import {explicitChemicalRoleStatements} from './literature-role-policy.mjs';
import {roleEntryBindingCurrent} from './semantic-role-entry-policy.mjs';
export const LITERATURE_GRAPH_VERSION='literature-source-graph-v10';

// This is a graph of source-backed mentions and candidate-entry provenance.
// Its edges never assert that chemicals reacted together or caused an outcome.
export function buildLiteratureSourceGraph(cards,rows,reviewedRoles=[]){
 if(!Array.isArray(reviewedRoles)||reviewedRoles.length>2000)throw new Error('Reviewed role graph scope exceeds its limit');
 if(!Array.isArray(cards)||cards.length>200||!Array.isArray(rows)||rows.length>5000)throw new Error('Literature graph evaluation scope exceeds its limit');
 const current=canonicalHybridRows(rows),byId=new Map(current.map(r=>[r.id,r])),nodes=new Map(),edges=[],issues=[];
 const add=(id,kind,label,properties)=>{if(!nodes.has(id))nodes.set(id,{id,kind,label,properties});};
 const link=(source,target,relationship,evidence)=>{if(nodes.has(source)&&nodes.has(target))edges.push({id:scientificGraphHash([source,target,relationship,evidence]),source,target,relationship,evidence,interpretation:'source-association-only'});};
 const sourceValid=(card,source)=>{const row=byId.get(source?.chunkId);return row&&nodes.has(`chunk:${row.id}`)&&row.document_id===card.documentId&&(row.chunk_set_id||row.set_id)===card.setId&&typeof source.quote==='string'&&source.quote.trim()&&Number.isInteger(source.startUtf16)&&Number.isInteger(source.endUtf16)&&source.startUtf16>=0&&source.endUtf16>source.startUtf16&&row.retrieval_text.slice(source.startUtf16,source.endUtf16)===source.quote&&source.documentId===card.documentId&&source.setId===card.setId&&source.extractionId===card.extractionId&&Array.isArray(source.pages)&&source.pages.length>0&&source.pages.every(p=>sourcePages(row).includes(p))&&quoteSourceLocations(row,source.quote).some(m=>m.startUtf16===source.startUtf16&&m.endUtf16===source.endUtf16&&m.pages.every(p=>source.pages.includes(p)));};
 for(const card of cards){
  const excerpts=(card.excerpts||[]).filter(e=>{const row=byId.get(e.chunkId);return row?.document_id===card.documentId&&(row.chunk_set_id||row.set_id)===card.setId&&row.retrieval_text===e.text;});
  if(!excerpts.length)continue;
  for(const e of excerpts)add(`chunk:${e.chunkId}`,'source',e.text,{chunkId:e.chunkId,documentId:card.documentId,setId:card.setId});
  for(const role of reviewedRoles.filter(r=>r.evidence?.documentId===card.documentId)){
   const evidence={...role.evidence,extractionId:card.extractionId},row=byId.get(evidence.chunkId);
   if(role.reviewStatus!=='reviewed-source-interpretation'||!role.review?.id||!role.draftId||!sourceValid(card,evidence)||!Number.isInteger(evidence.subjectStartUtf16)||!Number.isInteger(evidence.subjectEndUtf16)||evidence.subjectStartUtf16<evidence.startUtf16||evidence.subjectEndUtf16>evidence.endUtf16||row.retrieval_text.slice(evidence.subjectStartUtf16,evidence.subjectEndUtf16)!==role.subjectText)continue;
   const id=`reviewed-role:${role.draftId}:${role.id}`;
   add(id,'stated-role',`${role.subjectText} · ${role.statedRole} · ${role.usageContext} · ${role.assertion} · ${role.origin}`,{subjectText:role.subjectText,statedRole:role.statedRole,usageContext:role.usageContext,assertion:role.assertion,origin:role.origin,basis:role.basis,documentId:card.documentId,setId:card.setId,identityStatus:'unresolved',reviewStatus:role.reviewStatus,review:role.review,draftId:role.draftId,inputHash:role.inputHash,experimentAssignment:'unresolved',scientificValidation:'not-performed'});
   link(id,`chunk:${evidence.chunkId}`,'has-role-source',evidence);
  }
  // Role claims belong to their quoted occurrence, not a shared chemical hub.
  // Recompute from current text so mutable cached classifications cannot add edges.
  for(const excerpt of excerpts){
   const row=byId.get(excerpt.chunkId);if(!['paragraph','list_item'].includes(row.kind))continue;
   for(const role of explicitChemicalRoleStatements(excerpt.text)){
    const location=quoteSourceLocations(row,role.quote).find(m=>m.startUtf16===role.startUtf16&&m.endUtf16===role.endUtf16);if(!location)continue;
    const evidence={documentId:card.documentId,setId:card.setId,extractionId:card.extractionId,chunkId:row.id,quote:role.quote,...location};
    const id=`role:${scientificGraphHash([evidence,role.statedRole,role.usageContext])}`;
    add(id,'stated-role',`${role.subjectText} · ${role.statedRole} · ${role.usageContext}`,{subjectText:role.subjectText,statedRole:role.statedRole,usageContext:role.usageContext,documentId:card.documentId,setId:card.setId,identityStatus:'unresolved',reviewStatus:'unreviewed',experimentAssignment:'unresolved',scientificValidation:'not-performed'});
    link(id,`chunk:${row.id}`,'has-role-source',evidence);
   }
  }
  for(const entity of CHEMICAL_ENTITIES)for(const e of excerpts)for(const mention of entityMentions(e.text,entity)){
   const location=quoteSourceLocations(byId.get(e.chunkId),mention.mention).find(m=>m.startUtf16===mention.start&&m.endUtf16===mention.end&&!m.generatedContext?.length);if(!location)continue;
   const id=`entity:${entity.id}`;add(id,'entity',entity.name,{entityId:entity.id,identityBasis:'curated-name-aliases',role:'unresolved'});
   link(id,`chunk:${e.chunkId}`,'mentioned-in',{chunkId:e.chunkId,quote:mention.mention,...location});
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
  for(const role of reviewedRoles.filter(r=>r.evidence?.documentId===card.documentId)){
   const association=role.entryAssociation,node=nodes.get(`reviewed-role:${role.draftId}:${role.id}`);
   if(!node||!association||!roleEntryBindingCurrent(association.binding,{role,card,rows:current}))continue;
   const target=`entry:${card.documentId}:${association.binding.entry.id}`;if(!nodes.has(target))continue;
   node.properties.experimentAssignment='researcher-linked-source-entry';
   node.properties.entryAssociation={entryId:association.binding.entry.id,bindingHash:association.binding.hash,reviewId:association.reviewId,reviewVersion:association.reviewVersion};
   link(node.id,target,'interpreted-role-for-entry',role.evidence);
  }
 }
 const uniqueEdges=[...new Map(edges.map(e=>[e.id,e])).values()].sort((a,b)=>a.id.localeCompare(b.id));
 const body={version:LITERATURE_GRAPH_VERSION,nodes:[...nodes.values()].sort((a,b)=>a.id.localeCompare(b.id)),edges:uniqueEdges,issues:issues.sort((a,b)=>a.entryId.localeCompare(b.entryId)),scope:'Source mentions, unreviewed explicit role claims and provenance of active candidate entries; not a graph of confirmed chemical reactions.'};
 return {...body,hash:scientificGraphHash(body)};
}

export function traverseLiteratureSourceGraph(graph,{queryText,maxHops=3,maxNodes=80,maxSeeds=6,provenanceOnly=false,reviewedOnly=false}={}){
 provenanceOnly=provenanceOnly||reviewedOnly;
 if(typeof queryText!=='string'||!queryText.trim()||queryText.length>2000||!Number.isInteger(maxHops)||maxHops<1||maxHops>3||!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>200||!Number.isInteger(maxSeeds)||maxSeeds<1||maxSeeds>6)throw new Error('Invalid literature graph query');
 const terms=[...new Set(queryText.toLowerCase().match(/[a-z][a-z0-9-]{2,}|[\p{Script=Han}]{2,}/gu)||[])].filter(t=>!['the','and','with','from','this','that','which','paper','papers','study','research','evidence','source','what','how'].includes(t));
 const entityIds=new Set(CHEMICAL_ENTITIES.filter(e=>entityMentions(queryText,e).length).map(e=>`entity:${e.id}`));
 // Name-only leaves cannot produce entry provenance. Exclude them from this
 // output-specific walk before they consume the bounded traversal budget.
 const entrySources=new Set(graph.edges.filter(e=>e.relationship==='has-source').map(e=>e.target));
 const assignedRoles=new Map(graph.edges.filter(e=>e.relationship==='interpreted-role-for-entry').map(e=>[e.source,e.target]));
 for(const edge of graph.edges)if(edge.relationship==='has-role-source'&&assignedRoles.has(edge.source))entrySources.add(edge.target);
 const eligible=n=>!provenanceOnly||((n.kind!=='stated-role'||assignedRoles.has(n.id))&&(n.kind!=='source'||entrySources.has(n.id)));
 const entryFor=n=>n.kind==='candidate-entry'?n.id:assignedRoles.get(n.id)||null;
 const namedSources=new Set(graph.edges.filter(e=>e.relationship==='mentioned-in'&&entityIds.has(e.source)).map(e=>e.target));
 // An explicit known name anchors the walk to that identity. Shared tokens
 // such as "acid" do not authorize seeding a different chemical-name hub or
 // its source text. This restricts seeds only; linked method notes can still
 // omit the chemical name and remain reachable through their entry.
 const seedEligible=n=>(!reviewedOnly||assignedRoles.has(n.id))&&eligible(n)&&(!entityIds.size||queryText.includes(n.id)||n.kind==='entity'&&entityIds.has(n.id)||n.kind==='source'&&namedSources.has(n.id)||assignedRoles.has(n.id)&&CHEMICAL_ENTITIES.some(e=>entityIds.has(`entity:${e.id}`)&&entityMentions(n.properties.subjectText,e).length));
 // A fully matching explicit role is a more specific tie than a long paragraph
 // containing the same words. Do not boost partial matches or role-free queries.
 const requestedRoles=new Set(['catalyst','solvent','substrate','reagent','internal-standard','workup-solvent','product'].filter(role=>role.split('-').every(word=>new RegExp(`\\b${word}s?\\b`,'i').test(queryText))));
 const ranked=graph.nodes.filter(seedEligible).map(n=>{const matched=terms.filter(t=>n.label.toLowerCase().includes(t)).length;return {node:n,score:(queryText.includes(n.id)?100:0)+(entityIds.has(n.id)?20:0)+matched,roleTie:n.kind==='stated-role'&&terms.length>0&&matched===terms.length&&requestedRoles.has(n.properties.statedRole)?1:0};}).filter(r=>r.score>0).sort((a,b)=>b.score-a.score||b.roleTie-a.roleTie||a.node.id.localeCompare(b.node.id)).slice(0,maxSeeds);
 const byId=new Map(graph.nodes.map(n=>[n.id,n])),adj=new Map();for(const edge of graph.edges)for(const [a,b]of[[edge.source,edge.target],[edge.target,edge.source]]){if(!adj.has(a))adj.set(a,[]);adj.get(a).push({id:b,edge});}
 const seen=new Map(),visited=new Set(),queue=ranked.map(r=>({id:r.node.id,hops:0,path:[],seed:r.node.id,entryId:entryFor(r.node),trail:[r.node.id]}));
 while(queue.length&&visited.size<maxNodes){
  const {trail,...item}=queue.shift(),key=JSON.stringify([item.id,item.entryId]);if(visited.has(key)||!byId.has(item.id))continue;visited.add(key);
  // A keyword seed and an entry-linked source are different traversal states.
  // Keep the first bounded entry path for provenance-only retrieval even when
  // this source was already a direct hit. Charge both states to the work limit.
  const prior=seen.get(item.id);if(!prior||byId.get(item.id).kind==='source'&&item.entryId&&!prior.entryId)seen.set(item.id,item);
  if(item.hops<maxHops)for(const next of adj.get(item.id)||[]){
   const target=byId.get(next.id);if(!target||!eligible(target))continue;
   // Co-mention does not license a hop into a second chemical-name hub.
   // A path may use one candidate entry's provenance, never merge entries.
   const nextEntry=entryFor(target);
   if(trail.includes(next.id)||target.kind==='entity'||nextEntry&&item.entryId&&item.entryId!==nextEntry)continue;
   // Entry-only output must actually traverse the assigned entry. A role's
   // source link alone cannot stand in for the researcher-reviewed association.
   if(provenanceOnly&&byId.get(item.id).kind==='stated-role'&&target.kind==='source'&&!trail.includes(item.entryId))continue;
   queue.push({id:next.id,hops:item.hops+1,path:[...item.path,next.edge.id],seed:item.seed,entryId:nextEntry||item.entryId,trail:[...trail,next.id]});
  }
 }
 return {graphHash:graph.hash,seeds:ranked.map(r=>r.node.id),paths:[...seen.values()],sourceIds:[...seen.keys()].filter(id=>byId.get(id).kind==='source').map(id=>byId.get(id).properties.chunkId),limited:queue.length>0,scope:graph.scope};
}

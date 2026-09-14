import {fuseRetrievalCandidates,literatureDenseHash} from '@auto-r/agent';
import {knownEntities,entityMentions} from './chemical-entity-policy.mjs';
import {classifyResearchChunk} from './literature-retrieval-policy.mjs';
import {selectReactionEvidence} from './reaction-pair-policy.mjs';
import {compareSourceOrder,assembleEvidenceSources} from './evidence-context-policy.mjs';
export const HYBRID_CHUNK_VERSION='hybrid-chunks-v4';
export const HYBRID_OPTIONS={weights:{lexical:1,dense:1,entity:1,structure:1,graph:1},rankConstant:60};
export function canonicalHybridRows(rows,{documentIds=null,excludeIds=[]}={}){
 const excluded=new Set(excludeIds),documents=documentIds===null?null:new Set(documentIds);
 return rows.filter(r=>r.id&&(r.chunk_set_id||r.set_id)&&r.document_id&&r.authorized!==false&&r.lifecycleEligible!==false&&r.cutoffEligible!==false&&!excluded.has(r.id)&&(!documents||documents.has(r.document_id))&&r.eligible&&r.retrieval_text?.trim()&&classifyResearchChunk(r).role==='research'&&r.source_objects?.locators?.some(l=>Number.isInteger(l.pageNumber)&&l.pageNumber>0));
}
export function entityChunkCandidates(rows,queryText,entities=knownEntities(queryText)){
 if(!entities.length)return {rows:[],reason:'no-explicit-entities'};
 const matches=rows.map(r=>{const hits=entities.filter(e=>entityMentions(r.retrieval_text,e).length);return {...r,entityScore:hits.length/entities.length,matchedEntityIds:hits.map(e=>e.id)};}).filter(r=>r.entityScore>0).sort((a,b)=>b.entityScore-a.entityScore||compareSourceOrder(a,b));
 return {rows:matches.slice(0,200),entities:entities.map(e=>e.id)};
}
export function fuseChunkChannels(currentRows,channels,{weights=HYBRID_OPTIONS.weights,rankConstant=HYBRID_OPTIONS.rankConstant,maxResults=200}={}){
 const byId=new Map(currentRows.map(r=>[r.id,r])),accepted={},stats={},originalRanks={},structureBindings=new Map(),graphBindings=new Map();
 for(const name of ['keyword','dense','entity',...(channels.structure?['structure']:[]),...(channels.graph?['graph']:[])]){
  const input=channels[name]||{rows:[]},ordered=(input.rows||[]).filter(r=>r&&typeof r.id==='string');
  if(name==='keyword')ordered.sort((a,b)=>(b.rank||0)-(a.rank||0)||compareSourceOrder(a,b));
  if(name==='dense')ordered.sort((a,b)=>(a.denseRank??Infinity)-(b.denseRank??Infinity)||compareSourceOrder(a,b));
  if(name==='structure')ordered.sort((a,b)=>(a.structureRank??Infinity)-(b.structureRank??Infinity)||compareSourceOrder(a,b));
  if(name==='graph')ordered.sort((a,b)=>(a.graphRank??Infinity)-(b.graphRank??Infinity)||compareSourceOrder(a,b));
  if(name==='entity')ordered.sort((a,b)=>(b.entityScore||0)-(a.entityScore||0)||compareSourceOrder(a,b));
  const seen=new Set(),list=[];originalRanks[name]=new Map();let filtered=(input.rows||[]).length-ordered.length,duplicates=0;
  for(const [position,row] of ordered.entries()){const current=byId.get(row.id);
   if(!current||row.authorized===false||row.lifecycleEligible===false||row.cutoffEligible===false||row.document_id!==current.document_id||(row.chunk_set_id||row.set_id)!==(current.chunk_set_id||current.set_id)||row.retrieval_text!==current.retrieval_text||row.extraction_id&&row.extraction_id!==current.extraction_id){filtered++;continue;}
   if(seen.has(row.id)){duplicates++;continue;}seen.add(row.id);
   if(name==='keyword'&&!(row.rank>0))continue;
   if(list.length>=200)continue;
   if(name==='structure')structureBindings.set(row.id,row.structureBindings||[]);
   if(name==='graph'){if(!row.graphBinding){filtered++;continue;}graphBindings.set(row.id,row.graphBinding);}
   originalRanks[name].set(row.id,name==='dense'&&Number.isInteger(row.denseRank)?row.denseRank:position+1);
   list.push({id:row.id,rank:list.length+1,score:name==='structure'?row.structureScore||0:name==='dense'?row.denseScore||0:name==='entity'?row.entityScore||0:row.rank||0,sourceRefs:[row.id],authorized:true,lifecycleEligible:true,cutoffEligible:true});
  }
  accepted[name]=list;stats[name]={status:input.status||'completed',returned:list.length,filtered,duplicates,...(input.reason?{reason:input.reason}:{}),durationMs:input.durationMs||0,...(['structure','graph'].includes(name)&&input.trace?{trace:input.trace}:{})};
 }
 const fusion=fuseRetrievalCandidates({lexical:accepted.keyword,dense:accepted.dense,entity:accepted.entity,structure:accepted.structure||[],graph:accepted.graph||[],weights,rankConstant,maxResults,compareTies:(a,b)=>compareSourceOrder(byId.get(a.id),byId.get(b.id))});
 const rows=fusion.candidates.map(c=>({...byId.get(c.memoryId),rank:c.score,hybridRank:c.rank,fusionScore:c.score,retrievalChannel:'hybrid',...(c.details.structure?{structureBindings:structureBindings.get(c.memoryId)||[]}:{}),...(c.details.graph?{graphBinding:graphBindings.get(c.memoryId),graphQuote:graphBindings.get(c.memoryId)?.sourceQuote}:{}),retrievalRanks:Object.fromEntries(Object.entries(c.details).map(([name,detail])=>{const channel=name==='lexical'?'keyword':name;return [channel,{...detail,originalRank:originalRanks[channel].get(c.memoryId)}];}))}));
 return {rows,trace:{version:HYBRID_CHUNK_VERSION,method:'weighted-rrf',rankConstant,weights,channels:stats,fusionHash:fusion.fusionHash,scopeHash:literatureDenseHash(currentRows.map(r=>[r.id,r.chunk_set_id||r.set_id,r.retrieval_text])),candidates:rows.map(r=>({chunkId:r.id,documentId:r.document_id,setId:r.chunk_set_id||r.set_id,rank:r.hybridRank,score:r.fusionScore,channelRanks:r.retrievalRanks}))}};
}
export function hybridCardSelection(rows,maxTokens=5500,keywordSources=[],options={}){
 return assembleEvidenceSources(canonicalHybridRows(rows),maxTokens,keywordSources,{...options,contextRows:canonicalHybridRows(options.contextRows||rows)});
}
export function hybridReactionSelection(cards,plan,hybrid){
 const order=new Map();for(const r of hybrid.rows)if(!order.has(r.document_id))order.set(r.document_id,r.hybridRank);
 const eligible=cards.filter(c=>hybrid.allowedSets.includes(c.setId)&&order.has(c.documentId));
 const selected=selectReactionEvidence(eligible,plan);selected.sources.sort((a,b)=>(order.get(a.documentId)??Infinity)-(order.get(b.documentId)??Infinity));selected.sources=selected.sources.map((s,i)=>({...s,id:`S${i+1}`}));
 return {...selected,diagnostics:{...selected.diagnostics,dense:hybrid.retrievalTrace}};
}

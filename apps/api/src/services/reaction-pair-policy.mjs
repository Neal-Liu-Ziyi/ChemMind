import {entityMentions,normalizeEntityPlan} from './chemical-entity-policy.mjs';
import {tokenSize} from './literature-analysis-policy.mjs';
export const REACTION_PAIR_VERSION='reaction-pairs-v2';
const str=maxLength=>({type:'string',maxLength});
const obj=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const array=(items,maxItems)=>({type:'array',maxItems,items});
export const entityPlanSchema={name:'paper_entity_plan_v2',schema:obj({entities:{...array(obj({name:str(100),aliases:array(str(100),4),role:{type:'string',enum:['acid','alcohol','product','catalyst','other']}}),4),minItems:1}})};
export const reactionPairSchema={name:'paper_reaction_pairs_v2',schema:obj({matches:array(obj({sourceId:str(60),status:{type:'string',enum:['confirmed','not-direct','needs-review']},origin:{type:'string',enum:['this-study','cited-work','background','unclear']},relationStatus:{type:'string',enum:['same-experiment','same-substrate-entry','co-mentioned','different-experiments','negated','unclear']},participants:array(obj({entityId:str(120),unitId:str(160),mention:str(100),role:{type:'string',enum:['acid','alcohol','product','catalyst','solvent','other']}}),4),evidence:array(obj({unitId:str(160),quote:str(700)}),4),explanation:str(240)}),6)})};
const sentences=text=>[...String(text).matchAll(/[^.!?。！？]+(?:[.!?。！？]+|$)/g)].map(m=>({text:m[0],start:m.index,end:m.index+m[0].length}));
const references=e=>e.section?.some(s=>/^(references|bibliography|参考文献)$/i.test(s.trim()))||((e.text.match(/\b(?:19|20)\d{2}\s*,\s*\d+\s*,\s*\d+\s*[-–]\s*\d+/g)||[]).length>=2&&(e.text.match(/;/g)||[]).length>=4&&!/\b(our results|in this study|we measured)\b/i.test(e.text));
function unitWindow(e,entities){
  const hits=entities.flatMap(entity=>entityMentions(e.text,entity));
  if(!hits.length)return null;
  const parts=sentences(e.text);let best=null;
  for(let i=0;i<parts.length;i++){
    const start=parts[Math.max(0,i-1)].start,end=parts[Math.min(parts.length-1,i+2)].end;
    const text=e.kind==='table'?e.text:e.text.slice(start,end),score=new Set(hits.filter(h=>e.kind==='table'||h.start>=start&&h.end<=end).map(h=>h.entityId)).size;
    const own=/\b(in this study|we (?:studied|investigated|reacted)|model reaction)\b/i.test(text)?1:0;
    if(!best||score>best.score||score===best.score&&own>best.own)best={start:e.kind==='table'?0:start,end:e.kind==='table'?e.text.length:end,text,score,own};
  }
  if(!best)return null;
  const memberLocations=[...(e.members||[]),...(e.contextMembers||[])].filter(m=>m.exactText&&best.text.includes(m.exactText)).flatMap(m=>m.locators||[]);
  const pages=memberLocations.length?[...new Set(memberLocations.map(l=>l.pageNumber))]:e.pages;
  return {unitId:e.chunkId,chunkId:e.chunkId,kind:e.kind,ordinal:e.ordinal,pages,section:e.section,text:best.text,sourceStart:best.start,sourceEnd:best.end,fullText:e.text,members:e.members||[],contextMembers:e.contextMembers||[],entityHits:entities.flatMap(entity=>entityMentions(best.text,entity)),score:best.score,own:best.own};
}
export const pairSourceForModel=source=>({id:source.id,documentId:source.documentId,title:source.title,retrievalBasis:source.retrievalBasis,evidenceUnits:source.evidenceUnits.map(({unitId,kind,pages,section,text,members,contextMembers})=>({unitId,kind,pages,section,text,...(kind==='table'?{cells:members.filter(m=>m.cellId).map(({cellId,row,column,exactText})=>({cellId,row,column,text:exactText})),tableContext:contextMembers.map(m=>m.exactText)}:{})}))});
export function selectReactionEvidence(cards,input,maxTokens=7000){
  const plan=normalizeEntityPlan(input),entities=plan.entities;
  if(!plan.valid)return {sources:[],candidates:0,omitted:0,diagnostics:{reason:'invalid-entities',entities}};
  const candidates=[];let partialEntityPapers=0,referenceUnits=0;
  for(const card of cards){
    const units=[];for(const e of card.excerpts){if(references(e)){referenceUnits++;continue;}const u=unitWindow(e,entities);if(u)units.push(u);}
    const union=new Set(units.flatMap(u=>u.entityHits.map(h=>h.entityId)));
    if(union.size<entities.length){if(union.size)partialEntityPapers++;continue;}
    // Prefer a bounded same-experiment window when the two entities are split
    // across chunks. A distant co-occurrence remains a candidate, but it must
    // not outrank adjacent source units that can establish the experiment.
    const distance=(a,b)=>{
      const ordinalDistance=Number.isInteger(a.ordinal)&&Number.isInteger(b.ordinal)?Math.abs(a.ordinal-b.ordinal):99;
      const pageDistance=a.pages?.length&&b.pages?.length?Math.min(...a.pages.flatMap(x=>b.pages.map(y=>Math.abs(x-y)))):99;
      return {ordinalDistance,pageDistance,rank:Math.min(ordinalDistance,pageDistance)};
    };
    const proximity=new Map(units.map(unit=>[unit.unitId,Math.min(...units.filter(other=>other.unitId!==unit.unitId).map(other=>distance(unit,other).rank),99)]));
    units.sort((a,b)=>b.score-a.score||b.own-a.own||(proximity.get(a.unitId)||99)-(proximity.get(b.unitId)||99)||(a.ordinal||0)-(b.ordinal||0)||a.unitId.localeCompare(b.unitId));
    const picked=[],covered=new Set();
    for(const u of units){if(picked.length&&u.entityHits.every(h=>covered.has(h.entityId)))continue;picked.push(u);u.entityHits.forEach(h=>covered.add(h.entityId));if(covered.size===entities.length||picked.length===4)break;}
    // One extra high-ranking unit can expose a statement from this study instead
    // of letting an introduction's mention decide the whole-paper classification.
    const extra=units.find(u=>!picked.includes(u)&&u.own);if(extra&&picked.length<4)picked.push(extra);
    const sameUnit=picked.some(u=>u.score===entities.length);
    const pairDistances=[];
    for(const left of picked)for(const right of picked)if(left.unitId<right.unitId&&left.entityHits.some(h=>h.entityId!==right.entityHits[0]?.entityId))pairDistances.push(distance(left,right));
    const relationWindow=pairDistances.length?pairDistances.sort((a,b)=>a.rank-b.rank)[0]:{ordinalDistance:0,pageDistance:0,rank:0};
    candidates.push({documentId:card.documentId,title:card.title,setId:card.setId,extractionId:card.extractionId,evidenceUnits:picked,retrievalBasis:sameUnit?'entities-in-source-unit':'entities-across-source-units',relationWindow,score:(sameUnit?10:0)+(relationWindow.rank<=1?3:0)+Math.max(...picked.map(u=>u.own)),chunkId:picked[0].chunkId,pages:[...new Set(picked.flatMap(u=>u.pages))],text:picked[0].text});
  }
  candidates.sort((a,b)=>b.score-a.score||a.documentId.localeCompare(b.documentId));
  const sources=[];let tokens=0;
  for(const source of candidates){const next={...source,id:`S${sources.length+1}`},cost=tokenSize(pairSourceForModel(next));if(tokens+cost>maxTokens||sources.length>=12)continue;tokens+=cost;sources.push(next);}
  return {sources,candidates:candidates.length,omitted:candidates.length-sources.length,diagnostics:{entities:entities.map(({id,name,role,aliases})=>({id,name,role,aliases})),partialEntityPapers,referenceUnits,selectedSourceTokens:tokens,reason:sources.length?'candidates-found':candidates.length?'source-budget':'no-entity-pair-candidates'}};
}
const negation=/\b(?:not (?:studied|investigated|tested|used|reacted|observed)|never (?:used|tested)|no (?:reaction|esterification|conversion)|did not|not carried out|was not performed)\b|未(?:研究|考察|使用|反应)|不(?:发生|使用)/i;
const priorWork=/\b(?:et al\.?|previous(?:ly)?|earlier work|reported by|according to)\b|前人|已有研究/i;
const normalizeOcrQuote=value=>String(value||'').replace(/[ﬁﬂ]/g,m=>m==='ﬁ'?'fi':'fl').replace(/[\u00ad]/g,'').replace(/\s+/g,' ').trim();
const sourceQuoteMatches=(sourceText,quote)=>String(sourceText||'').includes(String(quote||''))||normalizeOcrQuote(sourceText).includes(normalizeOcrQuote(quote));
export function validateReactionPairs(output,sources,plan){
  const entities=normalizeEntityPlan(plan).entities;
  return sources.map(source=>{
    const raw=(output.matches||[]).filter(m=>m.sourceId===source.id),m=raw.length===1?raw[0]:null;
    const fail=reason=>({status:'needs-review',origin:m?.origin||'unclear',relationStatus:'unclear',participants:[],evidence:[],quote:'',explanation:reason,source,validation:'insufficient-relation-evidence'});
    if(!m||!['confirmed','not-direct','needs-review'].includes(m.status))return fail('未返回完整的实验关系判断，仍需核查。');
    const evidence=(m.evidence||[]).map(e=>{const u=source.evidenceUnits.find(u=>u.unitId===e.unitId);return u&&e.quote?.length>=8&&sourceQuoteMatches(u.text,e.quote)?{...e,pages:u.pages,chunkId:u.chunkId}:null;});
    if(!evidence.length||evidence.some(e=>!e))return fail('证据原句与来源未能对齐，仍需核查。');
    const participants=(m.participants||[]).map(p=>{
      const entity=entities.find(e=>e.id===p.entityId),quotes=evidence.filter(e=>e.unitId===p.unitId).map(e=>e.quote);
      if(!entity||!p.mention||!quotes.some(q=>entityMentions(q,entity).some(h=>normalizeOcrQuote(h.mention)===normalizeOcrQuote(p.mention))))return null;
      return {...p,canonicalName:entity.name,identityBasis:entity.aliasBasis||'curated-alias'};
    });
    const entityCovered=entities.every(e=>participants.some(p=>p?.entityId===e.id&&(['acid','alcohol','product','catalyst'].includes(e.role)?p.role===e.role:true)));
    const identityUnreviewed=participants.some(p=>p?.identityBasis==='model-proposed-unreviewed'&&p.mention.toLowerCase()!==p.canonicalName.toLowerCase());
    const quoteText=evidence.map(e=>e.quote).join('\n');
    if(m.status==='confirmed'&&(!entityCovered||participants.some(p=>!p)||identityUnreviewed||m.origin!=='this-study'||!['same-experiment','same-substrate-entry'].includes(m.relationStatus)||negation.test(quoteText)||priorWork.test(quoteText)&&! /\b(in this study|we (?:studied|tested|investigated|reacted))\b/i.test(quoteText)))return fail('实体共现尚不能证明是本文同一实验中的反应组合。');
    if(m.status==='confirmed'&&/\b(?:another|separate|different)\s+(?:reaction|experiment)|\b(?:used|served) (?:only )?as (?:a )?(?:solvent|wash)|\b(?:washed|rinsed) with\b/i.test(quoteText))return fail('原句存在不同实验或溶剂／洗涤用途，反应物角色仍需核查。');
    if(m.status==='confirmed'&&new Set(participants.map(p=>p.unitId)).size>1){
      const units=[...new Set(participants.map(p=>p.unitId))].map(id=>source.evidenceUnits.find(u=>u.unitId===id));
      const ordered=units.every(u=>Number.isInteger(u.ordinal))&&Math.max(...units.map(u=>u.ordinal))-Math.min(...units.map(u=>u.ordinal))<=2;
      const pages=units.flatMap(u=>u.pages);const adjacent=pages.length&&Math.max(...pages)-Math.min(...pages)<=1;
      if(!ordered||!adjacent)return fail('跨片段关系缺少可核查的连续位置或实验条目映射。');
    }
    const tableRows=[];
    for(const p of participants.filter(Boolean)){const unit=source.evidenceUnits.find(u=>u.unitId===p.unitId);if(unit.kind==='table'){const cells=unit.members.filter(c=>c.cellId&&c.exactText.includes(p.mention));if(cells.length!==1)return fail('表格实体无法唯一定位到单元格，底物条目待核查。');tableRows.push(`${cells[0].blockId}:${cells[0].row}`);}}
    if(m.status==='confirmed'&&tableRows.length>1&&new Set(tableRows).size>1)return fail('实体来自不同表格行，不能合并为同一底物条目。');
    if(m.status==='not-direct'&&!(m.relationStatus==='negated'||m.origin==='this-study'&&m.relationStatus==='different-experiments'))return fail('当前仅见背景或前人研究；不能据此排除整篇论文。');
    return {...m,participants:participants.filter(Boolean),evidence,quote:evidence[0].quote,source,validation:'source-checked-unreviewed',version:REACTION_PAIR_VERSION};
  });
}

// Narrow textual proof for an explicit reaction statement, not inference from
// co-occurrence. Broader/cross-sentence/table cases are sent for structured review.
export function explicitReactionMatch(source,plan){
  const entities=normalizeEntityPlan(plan).entities;
  if(entities.length!==2||!entities.some(e=>e.role==='acid')||!entities.some(e=>e.role==='alcohol'))return null;
  for(const u of source.evidenceUnits){if(u.kind==='table')continue;
    for(const sentence of sentences(u.text)){
      const quote=sentence.text.trim();if(quote.length>700||negation.test(quote)||priorWork.test(quote))continue;
      const hits=entities.map(e=>entityMentions(quote,e)[0]);if(hits.some(h=>!h))continue;
      if(!/\b(?:in this study|we (?:studied|investigated)|model reaction)\b/i.test(quote)||! /\besterification\b/i.test(quote))continue;
      const acid=entities.findIndex(e=>e.role==='acid'),alcohol=1-acid;
      const before=quote.slice(0,hits[acid].start),between=quote.slice(hits[acid].end,hits[alcohol].start);
      if(hits[alcohol].start<hits[acid].end||! /esterification\s+of\s*$/i.test(before)||!/^\s+(?:with|and)\s+$/i.test(between))continue;
      if(/\b(?:as (?:a )?solvent|wash(?:ed|ing)?|extract(?:ed|ion)?)\b/i.test(quote))continue;
      const m={sourceId:source.id,status:'confirmed',origin:'this-study',relationStatus:'same-experiment',participants:entities.map((e,i)=>({entityId:e.id,unitId:u.unitId,mention:hits[i].mention,role:e.role})),evidence:[{unitId:u.unitId,quote}],explanation:`原文明确将 ${entities[acid].name} 与 ${entities[alcohol].name} 作为本文酯化反应组合。`};
      return validateReactionPairs({matches:[m]},[source],plan)[0];
    }
  }return null;
}

import {tokenSize} from './literature-analysis-policy.mjs';
import {classifyResearchChunk} from './literature-retrieval-policy.mjs';
import {CHEMICAL_ENTITIES,CHEMICAL_ENTITY_VERSION,entityMentions,normalizeEntityPlan} from './chemical-entity-policy.mjs';
import {selectReactionEvidence,explicitReactionMatch} from './reaction-pair-policy.mjs';
import {sourcePages,pagesForSourceText} from './evidence-context-policy.mjs';
import {buildSemanticObservations,sourceOperationMentions} from './literature-semantic-policy.mjs';
import {requiresPaperScope} from './paper-scope-policy.mjs';
export const KNOWLEDGE_CARD_VERSION='source-card-v3';
export function paperQuestionMode(message){
  const s=String(message);
  if(requiresPaperScope(s))return 'deep';
  if(/不含|排除|除外|不是|except|excluding|not involving/i.test(s))return 'deep';
  if(/读过|已读|解析状态|切片状态|already read|processing status/i.test(s))return 'deep';
  if(/这种|上述|该反应|这些|那些|它们|刚才|前面|上次|上面|那几|this reaction|that system|these papers|those papers|previous answer|earlier papers|\bthem\b/i.test(s))return 'deep';
  if(/深入|详细分析|系统评估|deep|in.depth/i.test(s))return 'deep';
  if(/论文|文献|papers?|studies|articles?/i.test(s)&&/哪些|哪篇|哪几|找出|查找|which|identify|find/i.test(s))return 'lookup';
  if(/论文|文献|papers?|studies|articles?/i.test(s)&&/总结|整理|概览|概况|overview|summari[sz]|organize/i.test(s))return 'overview';
  return 'deep';
}
export function buildKnowledgeCard(document,extractionId,setId,chunks,{structure}={}){
  const excerpts=chunks.filter(c=>c.eligible&&c.retrieval_text&&classifyResearchChunk(c).role==='research').map(c=>({chunkId:c.id,ordinal:c.ordinal,kind:c.kind,section:c.section_path||[],text:c.retrieval_text,pages:sourcePages(c),segments:c.segments||[],members:c.members||[],contextMembers:c.context_members||[]}));
  const lead=excerpts.find(e=>e.section.some(s=>/abstract|摘要/i.test(s)))||excerpts[0];
  const entityIndex=CHEMICAL_ENTITIES.map(entity=>({...entity,mentions:excerpts.flatMap(e=>entityMentions(e.text,entity).map(m=>({...m,chunkId:e.chunkId,pages:e.pages})))})).filter(e=>e.mentions.length);
  const relationships=[];
  for(const acid of entityIndex.filter(e=>e.role==='acid'))for(const alcohol of entityIndex.filter(e=>e.role==='alcohol')){
    const plan=normalizeEntityPlan({entities:[acid,alcohol]});
    for(const e of excerpts){if(!entityMentions(e.text,acid).length||!entityMentions(e.text,alcohol).length)continue;
      const source={id:'card-source',documentId:document.id,title:document.title,setId,extractionId,evidenceUnits:[{...e,unitId:e.chunkId,fullText:e.text}]};
      const match=explicitReactionMatch(source,plan);if(match?.status==='confirmed')relationships.push({acid:{id:acid.id,name:acid.name},alcohol:{id:alcohol.id,name:alcohol.name},origin:match.origin,relationStatus:match.relationStatus,evidence:match.evidence,participants:match.participants,extractionMethod:'explicit-reaction-statement',reviewStatus:'unreviewed'});
    }
  }
  const observations=buildSemanticObservations({documentId:document.id,extractionId,setId,excerpts,structure});
  return {version:KNOWLEDGE_CARD_VERSION,entityVersion:CHEMICAL_ENTITY_VERSION,documentId:document.id,title:document.title,extractionId,setId,summaryKind:'extractive',summary:lead?{text:lead.text,chunkId:lead.chunkId,pages:lead.pages}:null,excerpts,entityIndex,relationships,observations,scope:'source-backed entities and explicit reaction statements; not an exhaustive or researcher-validated full-paper interpretation'};
}
export function selectCardEvidence(cards,terms,mode='lookup',maxTokens=5500){
  if(mode==='lookup')return selectReactionEvidence(cards,terms,maxTokens);
  const normalized=[...new Map(terms.map(s=>String(s).toLowerCase().trim().replace(/\s+/g,' ')).filter(Boolean).map(text=>{const kind=sourceOperationMentions(text).find(m=>m.startUtf16===0&&m.endUtf16===text.length)?.kind;return [kind?`operation:${kind}`:`literal:${text}`,{text,kind}];})).values()];
  const score=text=>{const flat=text.toLowerCase().replace(/\s+/g,' ');let operations;return normalized.reduce((n,t)=>n+Number(flat.includes(t.text)||!!t.kind&&(operations??=new Set(sourceOperationMentions(text).map(m=>m.kind))).has(t.kind)),0);};
  const references=text=>(text.match(/\b(?:19|20)\d{2}\s*,\s*\d+\s*,\s*\d+\s*[-–]\s*\d+/g)||[]).length>=2&&(text.match(/;/g)||[]).length>=4&&!/\b(our results|in this study|we measured)\b/i.test(text);
  const ranked=cards.map(card=>{
    const excerpts=card.excerpts.filter(e=>!references(e.text)).map(e=>({...e,score:score(e.text)})).sort((a,b)=>b.score-a.score);
    return {card,excerpts,score:excerpts[0]?.score||0};
  }).filter(r=>mode==='overview'||r.score>0&&normalized.length).sort((a,b)=>b.score-a.score||a.card.documentId.localeCompare(b.card.documentId));
  let tokens=0;const sources=[];
  for(const r of ranked){
    const primary=(mode==='overview'&&r.excerpts.find(e=>e.chunkId===r.card.summary?.chunkId))||r.excerpts[0];if(!primary)continue;
    const candidates=mode==='topic'?r.excerpts.filter(e=>e.score===r.score).slice(0,3):[primary];
    let selected=null;
    for(const e of candidates){
    // A complete source representation is retained on disk; send a sentence
    // window around matched terms, rather than blindly taking the first page.
    let cursor=0;const sentences=e.text.split(/(?<=[.!?。])\s+|\n\n/),spans=sentences.map(text=>{const start=e.text.indexOf(text,cursor);cursor=start+text.length;return {start,end:cursor};});
    const hit=mode==='overview'?0:sentences.map((_,i)=>({i,score:score(sentences.slice(Math.max(0,i-1),i+3).join(' '))})).sort((a,b)=>b.score-a.score||a.i-b.i)[0]?.i||0;
    const start=spans[Math.max(0,hit-1)].start,end=spans[Math.min(sentences.length-1,mode==='overview'?hit:hit+2)].end;
    const excerpt=e.text.slice(start,end);
    const unit={unitId:e.chunkId,chunkId:e.chunkId,pages:pagesForSourceText(e,excerpt),text:excerpt};
    if(selected?.evidenceUnits.some(u=>u.chunkId===unit.chunkId&&u.text===unit.text))continue;
    const source=selected?{...selected,evidenceUnits:[...selected.evidenceUnits,unit]}:{id:`S${sources.length+1}`,documentId:r.card.documentId,title:r.card.title,setId:r.card.setId,chunkId:e.chunkId,pages:unit.pages,text:excerpt,score:r.score,...(mode==='topic'?{evidenceUnits:[unit]}:{})};
    const cost=tokenSize(source);if(tokens+cost>maxTokens)continue;selected=source;
    }
    if(!selected)continue;tokens+=tokenSize(selected);sources.push(selected);if(mode!=='overview'&&sources.length>=12)break;
  }
  return {sources,candidates:ranked.length,omitted:ranked.length-sources.length,diagnostics:{reason:sources.length?'candidates-found':ranked.length?'source-budget':'no-keyword-candidates',selectedSourceTokens:tokens}};
}
const str={type:'string'};
export const paperLookupPlan={name:'paper_query_plan_v1',schema:{type:'object',additionalProperties:false,required:['terms'],properties:{terms:{type:'array',minItems:1,maxItems:4,items:str}}}};
export const paperLookupRoutingPlan={name:'paper_lookup_routing_v1',schema:{type:'object',additionalProperties:false,required:['kind','terms','entities'],properties:{kind:{type:'string',enum:['reaction-pair','topic']},terms:{type:'array',minItems:1,maxItems:4,items:{type:'string',maxLength:100}},entities:{type:'array',maxItems:4,items:{type:'object',additionalProperties:false,required:['name','role'],properties:{name:{type:'string',maxLength:100},role:{type:'string',enum:['acid','alcohol','product','catalyst','other']}}}}}}};
export const paperMatchSchema={name:'paper_card_matches_v1',schema:{type:'object',additionalProperties:false,required:['matches'],properties:{matches:{type:'array',maxItems:26,items:{type:'object',additionalProperties:false,required:['sourceId','status','quote','explanation'],properties:{sourceId:str,status:{type:'string',enum:['confirmed','not-direct','needs-review']},quote:{type:'string',maxLength:350},explanation:{type:'string',maxLength:180}}}}}}};
export function validateCardMatches(output,sources){
  return sources.map(s=>{const rows=(output.matches||[]).filter(m=>m.sourceId===s.id),m=rows.length===1?rows[0]:null;const units=m?.quote?.length>=8?(s.evidenceUnits||[s]).filter(u=>u.text.includes(m.quote)):[];
    return m&&['confirmed','not-direct','needs-review'].includes(m.status)&&units.length===1?{...m,source:{...s,chunkId:units[0].chunkId||s.chunkId,pages:units[0].pages,text:units[0].text}}:{status:'needs-review',explanation:'未得到唯一且可核对的判断',quote:'',source:s};});
}

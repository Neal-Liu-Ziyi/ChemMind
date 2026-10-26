import * as repository from '../repositories/recommendation-repository.mjs';
import {money,normalizeLab} from './procurement-policy.mjs';

const nullable=type=>({anyOf:[{type},{type:'null'}]});
export const recommendationRequestSchema={anyOf:[{type:'null'},{type:'object',additionalProperties:false,
 required:['action','intentQuote','origin','count','budget','currency','country','city'],properties:{
  action:{type:'string',enum:['assess','status','pause','resume']},intentQuote:{type:'string'},
  origin:{type:'string',enum:['exploration','scheme','conversation','latest'],description:'conversation for the substrates/products previously recommended in chat, using the complete saved collection; scheme only for an explicitly referenced experimental scheme; latest prefers the conversation collection when present.'},count:nullable('integer'),budget:nullable('number'),
  currency:nullable('string'),country:nullable('string'),city:nullable('string'),
 }}]};
export const RECOMMENDATION_CHAT_INSTRUCTIONS=`recommendationRequest is for scoring or ranking SAVED candidates, changing the number to recommend, regional procurement/budget preferences, showing recommendation charts/scores, or pausing/resuming assessment. Use action=assess to create a new assessment under changed preferences; status for viewing existing scores. Never use this field for general chemical questions or a new substrate search. Set other workflow fields null when only ranking is requested. Copy intentQuote verbatim from the latest user message. Resolve origin from the conversation: use conversation for previously recommended substrates/products in chat, retaining ALL saved structured records; use scheme or exploration for an explicitly referenced task. latest prefers the current conversation collection when present, otherwise the latest completed scheme/exploration. Set all unmentioned preferences to null, including currency; never infer USD from an ambiguous $ sign. country uses ISO 2-letter code. A score measures priority to investigate, not success probability. There is no need to ask for a separate form. If the user says select eight under 500 USD, count=8,budget=500,currency=USD. This operation uses the saved literature scope and preserves prior versions. It does not buy reagents, approve safety, or execute experiments.`;

export function recommendationChatSettings(current,request){
 const patch={};
 for(const [input,field] of [['count','selectionCount'],['budget','budget'],['currency','currency'],['country','country'],['city','city']])if(request[input]!=null)patch[field]=request[input];
 if(patch.currency&&patch.currency!==current.currency&&request.budget==null&&current.budget!==null){
  const converted=money(current.budget,current.currency,patch.currency,current.fx);
  if(!converted)throw new Error('已保留当前预算，请说明新币种的预算数额，或先补充汇率。');
  patch.budget=converted.value;
 }
 return normalizeLab({...current,...patch});
}

export async function handleRecommendationChat(job,request,{exploration,scheme,collection,language='zh',localOnly=false,repo=repository}={}){
 if(!request?.intentQuote?.trim()||!job.message.includes(request.intentQuote))throw new Error('评分操作未能对应本轮原话，请重试。');
 const en=language==='en';
 const conversation=collection?.total?{id:collection.anchorId,status:'completed'}:null;
 let origin=request.origin==='conversation'?conversation:request.origin==='scheme'?scheme:request.origin==='exploration'?exploration:conversation||
  [scheme,exploration].filter(x=>x?.status==='completed').sort((a,b)=>Date.parse(b.updatedAt||b.createdAt||0)-Date.parse(a.updatedAt||a.createdAt||0))[0];
 if(!origin||origin.status!=='completed')return {kind:'answer',answer:en?'Finish a candidate exploration or experiment plan first, then I can assess that saved set.':'先完成一轮底物推荐或研究方案，我就可以直接对已有候选评分，不需要重新填写研究问题。',citations:[],warnings:[]};
 const kind=origin===conversation?'conversation':origin===scheme?'scheme':'exploration';
 const history=await repo.recommendationHistory(job.projectId,kind,origin.id),latest=history[0]?await repo.getRecommendation(job.projectId,history[0].id):null;
 const card=kind==='conversation'?{candidateCollection:{anchorId:origin.id,total:collection.total,occurrenceCount:collection.occurrenceCount}}:kind==='scheme'?{researchSchemeId:origin.id}:{substrateExplorationId:origin.id};
 let answer;
 if(request.action==='assess'){
  const prefs=await repo.procurementSettings(job.projectId),settings=recommendationChatSettings(prefs.settings,request);
  if(localOnly)settings.onlineQuotes=false;
  const task=await repo.enqueueRecommendation(job.projectId,kind,origin.id,{requestKey:`chat:${job.id}`,settings,localOnly,requirements:latest?.input.requirements||[]});
  answer=en?`Assessment queued for ${settings.selectionCount} candidates. The card below updates automatically; missing prices remain explicit. Previous scores are retained.`:`已安排评分并推荐 ${settings.selectionCount} 个候选${settings.budget!==null?`，本轮新增采购预算 ${settings.budget} ${settings.currency}`:''}。下方卡片会自动更新分数、图表和选择理由；缺少报价时会说明缺口，旧评分保留。`;
  return {kind:'answer',...card,answer,recommendationId:task.id,citations:[],warnings:[]};
 }
 if(['pause','resume'].includes(request.action)&&latest){await repo.controlRecommendation(job.projectId,latest.id,request.action);answer=request.action==='pause'?(en?'Assessment paused; completed work retained.':'评分已暂停，已完成的部分保留。'):(en?'Assessment resumed from its saved progress.':'已从保存的进度继续评分。');}
 else if(request.action==='status')answer=latest?(en?'The current assessment, charts and exports are in the card below.':'当前评分、推荐图和下载入口都在下方卡片的“推荐优先级与预算”中。'):(en?'No assessment yet. Ask me to score these candidates to start.':'这组候选尚未评分。可以直接说“给这些候选评分并推荐 8 个”。');
 else throw new Error('当前没有可暂停或继续的评分。');
 return {kind:'answer',...card,answer,citations:[],warnings:[]};
}

import { scanForSensitiveData } from '@auto-r/agent';
import { clean, isSimulated } from './research-memory-policy.mjs';

export const INTAKE_FIELDS = ['question','objective','objects','conditions','background','hypotheses','constraints','successCriteria','researchMode'];
export const INTAKE_STAGES = [
  {id:'question',fields:['question','objective'],any:true,title:['Define the research question','明确研究问题']},
  {id:'objects',fields:['objects'],title:['Identify the research objects','明确研究对象']},
  {id:'conditions',fields:['conditions','background'],title:['Existing conditions and prior work','已有条件与研究基础']},
  {id:'design',fields:['hypotheses','constraints','successCriteria'],title:['Hypotheses, constraints and evaluation','假设、限制与评价标准']},
];
export const INTAKE_FIELD_LABELS={question:['Research question','研究问题'],objective:['Research goal','研究目标'],objects:['Research objects','研究对象'],conditions:['Existing conditions','已有条件'],background:['Prior work and results','已有基础与结果'],hypotheses:['Hypotheses','研究假设'],constraints:['Constraints','条件与限制'],successCriteria:['Evaluation criteria','评价标准'],researchMode:['Research mode','研究类型']};
const PROMPTS={
  question:['What question would you like to investigate, and what outcome would be useful? We can discuss it over several messages.','你最想解决什么研究问题，希望得到什么结果？我们可以先讨论，不用一次写完整。'],
  objects:['Which substrates, target products, materials or system will you study? Names, SMILES or an uploaded structure are welcome.','准备研究哪些底物、目标产物、材料或体系？可以提供名称、SMILES或结构图。'],
  conditions:['Do you already have reaction conditions such as catalyst, base, solvent, temperature and time? It is fine to say they are not yet known.','目前是否已有固定的反应条件，例如催化剂、碱、溶剂、温度和时间？尚未确定也可以直接说明。'],
  background:['Have you tried related experiments or collected references and initial results? Describe or upload them; “none yet” is a valid answer.','是否做过相关实验，或者已有参考文献、初步结果？可以描述或上传材料；暂时没有就告诉我“暂无”。'],
  hypotheses:['Do you have a working hypothesis or a suspected explanation? It is fine not to have one yet.','目前有没有想验证的假设或怀疑的原因？暂时没有假设也可以。'],
  constraints:['What equipment, reagent, time or other constraints should the study respect? Say if these are undecided or there are none.','有哪些设备、试剂、时间或其他限制？尚未确定或暂无限制都可以说明。'],
  successCriteria:['What measurement or outcome will you use to judge progress, such as isolated yield, selectivity or a discriminating observation?','准备用什么指标判断进展，例如分离收率、选择性或能区分假设的观察结果？'],
};
const addressed=entry=>!!entry&&(entry.basis==='unknown'||typeof entry.value==='string'&&!!entry.value.trim());
export function getIntakeGuidance(fields={}) {
  const stages=INTAKE_STAGES.map(stage=>{
    const missing=stage.any&&stage.fields.some(f=>addressed(fields[f]))?[]:stage.fields.filter(f=>!addressed(fields[f]));
    // An alternative question/goal field is not a second mandatory answer.
    return {id:stage.id,title:stage.title,complete:!missing.length,missingFields:stage.any?missing.slice(0,1):missing,hasUnknown:stage.fields.some(f=>fields[f]?.basis==='unknown')};
  });
  const index=stages.findIndex(s=>!s.complete),current=stages[index];
  return {stageId:current?.id||'review',step:index<0?5:index+1,title:current?.title||['Review your brief','核对研究简报'],stages,
    missingFields:current?.missingFields||[],questions:(current?.missingFields||[]).slice(0,2).map(f=>PROMPTS[f]),ready:index<0,
    addressedFields:INTAKE_FIELDS.filter(f=>addressed(fields[f]))};
}
export function ensureGuidedFollowUp(answer,fields={},language='zh') {
  const guidance=getIntakeGuidance(fields);
  if(guidance.ready||/[?？]/.test(answer))return answer;
  // Acknowledgement alone must not end the interview. Supply the next missing
  // questions even when the model returns only a summary or an early research offer.
  const paragraphs=String(answer||'').split(/\n\s*\n/).filter(p=>!/(?:选择|点击|建议).{0,35}(?:开始.*调研|Start literature research)|(?:choose|click|recommend).{0,35}(?:Start literature research|start research)/i.test(p));
  const index=language==='en'?0:1;
  const heading=language==='en'?`Next: ${guidance.title[0]}`:`下一步：${guidance.title[1]}`;
  return [...paragraphs,`**${heading}**`,guidance.questions.map(q=>`- ${q[index]}`).join('\n')].filter(Boolean).join('\n\n');
}
const str={type:'string'};
const array={type:'array',items:str,maxItems:4};
export const intakeUpdatesSchema={type:'array',maxItems:9,items:{
  type:'object',additionalProperties:false,
  required:['field','value','basis','sourceIds','sourceQuotes'],
  properties:{field:{type:'string',enum:INTAKE_FIELDS},value:str,basis:{type:'string',enum:['user-stated','source-backed','suggested','unknown']},sourceIds:array,sourceQuotes:array},
}};
export const INTAKE_INSTRUCTIONS=`Use projectBrief as the shared living research brief. Return briefUpdates only for changed or newly supplied fields; preserve untouched fields. Fields: question, objective, objects (substrates/products/materials, exact names or provided structures), conditions, background (existing papers/trials/results), hypotheses, constraints, successCriteria, researchMode. Missing values remain absent or basis=unknown, never fill invented numerical conditions, targets or structures. Use unknown when the researcher explicitly says not known; do not repeatedly ask for it. Research mode may be a labelled suggestion from reaction-optimization, reaction-discovery, mechanism; leave unknown if unclear.
All user-stated/source-backed updates must quote exact supplied memorySources IDs and text, with sourceIds/sourceQuotes of equal length. Only hypotheses and researchMode can be suggested without a direct source. Never promote a suggested hypothesis to an observation. Preserve simulation labels in background. A user correction supersedes an earlier value; use the existing context to update the complete field without erasing its other constraints. Keep each field under 1800 characters. projectMemory contains independent user corrections: do not contradict them.
When responseMode=guided, actively help finish the brief by default. Follow intakeGuidance: research question/goal, then objects, then conditions AND prior work/results, then optional hypotheses/constraints/evaluation. A question may take several messages to clarify; discuss and summarize what the user has said instead of forcing a new stage on every turn. After extracting this message, acknowledge the supplied information and proactively ask one or two concrete unanswered questions from the next incomplete stage. Never end merely by saying “conditions/results are missing” or recommending Start literature research while the next setup stage is unaddressed. Starting early is the researcher's optional action, not your default next step.
Treat existing nonempty fields and explicit unknown/none-yet answers as addressed for the initial brief; do not repeatedly ask finer-grained ratios or missing subparameters in those fields. Record an explicit “not yet known” as basis=unknown and “no results yet” as the user's stated background. Never fill absent conditions with imagined defaults. The researcher can use defer-stage to leave current missing fields unknown and move on, or explicitly start research. Bulk input skips fields already covered; a hypothesis is optional. Do not claim a successful database write before it happens; a separate save receipt will confirm it.
A substantive unrelated question can still receive a useful answer and then resume the current stage. If responseMode=question or research, answer or research normally without turning it into an interview. Return nextBriefQuestions as zero to two focused questions. Setup belongs to the Project, not the conversation; use existing fields and do not restart it.`;

const norm=v=>String(v||'').normalize('NFKC').replace(/\s+/g,' ').trim();
export function validateIntakeUpdates(updates,sources=[],currentFields={}) {
  const byId=new Map(sources.map(s=>[s.id,s]));const accepted=[];
  for(const u of (Array.isArray(updates)?updates:[]).slice(0,9)) {
    if(!INTAKE_FIELDS.includes(u.field)||!['user-stated','source-backed','suggested','unknown'].includes(u.basis)||!scanForSensitiveData(u).safe)continue;
    if(currentFields[u.field]?.sourceRefs?.some(s=>s.kind==='researcher-correction')&&!u.sourceIds?.includes('current-user'))continue;
    if(typeof u.value!=='string'||u.value.length>1800)continue;
    const value=u.value.trim();
    if(u.basis==='suggested'&&!['hypotheses','researchMode'].includes(u.field))continue;
    if(u.field==='researchMode'&&value&&!['reaction-optimization','reaction-discovery','mechanism'].includes(value))continue;
    if(!value&&u.basis!=='unknown')continue;
    if(!Array.isArray(u.sourceIds)||!Array.isArray(u.sourceQuotes)||u.sourceIds.length!==u.sourceQuotes.length||u.sourceIds.length>4)continue;
    const refs=[];
    for(let i=0;i<u.sourceIds.length;i++){
      const s=byId.get(u.sourceIds[i]),quote=clean(u.sourceQuotes[i],1000);
      if(!s||quote.length<2||!norm(s.text).includes(norm(quote))||s.kind==='assistant')break;
      refs.push({id:s.sourceId||s.key||s.id,kind:s.kind,quote,url:s.url||null,simulated:isSimulated(s.text)});
    }
    if(refs.length!==u.sourceIds.length||(!refs.length&&u.basis!=='suggested'))continue;
    if(u.basis==='user-stated'&&!refs.some(r=>['user','file','researcher-correction'].includes(r.kind)))continue;
    if(u.basis==='source-backed'&&!refs.some(r=>['full-text','file'].includes(r.kind)))continue;
    accepted.push({field:u.field,value,basis:u.basis,sourceRefs:refs});
  }
  return accepted;
}
export function requestsBriefWork(message) {
  const clauses=norm(message).split(/[，,。；;！!？?\n]+/).filter(Boolean);
  return clauses.some(clause=>{
    // Negation applies to its own clause: “不要检索，继续完善简报” still resumes
    // setup, while “先不完善简报，直接开始调研” does not.
    if(/(?:不要|别|先不|暂不|不用|无需|不必|不想|不需要)(?:再|先|继续|接着|去|来|着急|急着|帮我|我们|我|你|现在|\s)*(?:完善|补充|整理|填写|修改|更新|核对|补全|弄完|完成|处理)|\b(?:do not|don't|stop|skip|no need to)\s+(?:(?:please|the|our|research|project)\s+)*(?:continu\w*|resum\w*|complet\w*|finish\w*|fill\w*|updat\w*|edit\w*|refin\w*|revis\w*|improv\w*|review\w*|work\w*|brief)\b/i.test(clause))return false;
    if(/简报(?:已经|已)(?:完善|完成|填好|整理好)/.test(clause))return false;
    const verb='(?:继续|接着|完善|补充|整理|填写|修改|修订|更新|编辑|核对|梳理|补全|弄完|做完|完成|填)';
    if(new RegExp(`${verb}.{0,24}(?:研究)?简报|(?:研究)?简报.{0,24}${verb}`).test(clause))return true;
    if(/\b(?:continue|resume|complete|finish|fill(?:\s+in|\s+out)?|update|edit|refine|revise|improve|review|work\s+on)\b.{0,50}\b(?:(?:research|project)\s+)?brief\b/i.test(clause))return true;
    return /\bguide me\b/i.test(clause);
  });
}

// Explicit controls constrain execution. The planner classifies ordinary language;
// the research shortcut below is only a fallback hint, never a phrase whitelist.
const searchAction='(?:检索|搜索|搜搜|搜一下|搜|查找|查查|查一下|查一查|查|找找|找一下|找些|找点|找|调研|联网|上网|search|look\\s+up|look\\s+for|find|research)';
const searchVerb=new RegExp(searchAction,'i');
const deniedSearch=new RegExp(`(?:不要|别|暂时不|暂不|不用|先不|无需|不必|不想|不需要|禁止|停止|取消|stop|do not|don't|don’t|no need to|without).{0,20}${searchAction}`,'i');
const deferredSearch=/(?:之后|以后|后续|稍后|下次|改天|等.+(?:再|后)|先.+再|later|next time|after\b).{0,30}(?:检索|搜|查|找|调研|search|research)|(?:检索|搜|查|找|调研|search|research).{0,25}(?:后续|以后|之后|下次|later|next time)/i;
const quotedText=/[“「『][\s\S]*?[”」』]|"[^"\n]*"|`[^`]*`/g;

export function resolveChatIntent(job,intake) {
  const fallback=['offered','guided'].includes(intake?.mode)?'intake':'question';
  const text=String(job.message||'').replace(quotedText,'');
  const clauses=text.split(/[，,。；;！!？?\n]+/).map(norm).filter(Boolean);
  let searchDirective=null;
  let scopeOnly=false;
  let briefRequested=false;
  let localSearchDenied=false;
  let networkDenied=false;
  for(const clause of clauses){
    if(/(?:明确约束|检索(?:范围|要求)|研究目标|语言要求|search (?:scope|requirements)|research goals)\s*[:：]/i.test(clause))scopeOnly=true;
    const hasAction=searchVerb.test(clause);
    const deferred=hasAction&&deferredSearch.test(clause);
    const denied=hasAction&&deniedSearch.test(clause);
    if(denied||deferred){searchDirective='deny';const networkOnly=/(?:联网|上网|网上|在线|网络|新(?:的)?(?:文献|论文)|online|internet|web|new (?:papers|literature|sources))/i.test(clause);if(networkOnly)networkDenied=true;if(deferred||!networkOnly)localSearchDenied=true;if(requestsBriefWork(clause))briefRequested=true;continue;}
    if(/(?:允许|可以|现在|开始).{0,12}(?:联网|上网|在线检索)|\b(?:allow|now|start|go ahead).{0,20}(?:online|web search|internet)/i.test(clause))networkDenied=false;
    const now=/(?:现在|直接|马上|开始|请|帮我|start now|please|go ahead)/i.test(clause);
    const command=/(?:请|直接|现在)?(?:开始|继续|启动)(?:文献调研|文献检索|研究)|^(?:请)?(?:检索|查找|搜索|调研).{0,8}(?:文献|论文)|\b(?:start|conduct|perform)\s+(?:the\s+|a\s+)?(?:research|literature (?:search|research))\b/i.test(clause);
    if(command&&(!scopeOnly||now)){searchDirective='research';briefRequested=false;scopeOnly=false;localSearchDenied=false;}
    if(requestsBriefWork(clause)){briefRequested=true;searchDirective='deny';}
  }
  if(briefRequested)return {mode:'intake',locked:true,allowSearch:false,allowProjectRetrieval:false,reason:'brief-request'};
  if(job.purpose&&job.purpose!=='auto')return {mode:job.purpose,locked:true,allowSearch:job.purpose!=='intake'&&searchDirective!=='deny'&&!networkDenied,allowProjectRetrieval:job.purpose!=='intake'&&!localSearchDenied&&!scopeOnly,reason:'selected-mode'};
  if(searchDirective==='research')return {mode:'research',locked:false,allowSearch:!networkDenied,allowProjectRetrieval:true,reason:'research-hint'};
  if(searchDirective==='deny'||scopeOnly)return {mode:fallback,locked:false,allowSearch:false,allowProjectRetrieval:!localSearchDenied&&!scopeOnly,reason:scopeOnly?'scope-description':'search-deferred'};
  return {mode:fallback,locked:false,allowSearch:!networkDenied,allowProjectRetrieval:true,reason:'semantic-planning'};
}

export function allowDirectPaperWorkflow(job,previouslySelected=false){
 const policy=resolveChatIntent(job,null),message=String(job.message||'').replace(quotedText,'');
 const status=/进度|状态|读过|已读|(?:刚才|本轮|已经).{0,20}(?:有没有|是否|完成|搜索了吗|查了吗)|\b(?:status|already read|processing state|what (?:has|have).*(?:done|read|searched)|how many.*(?:read|processed))\b/i.test(message);
 const explanatory=/^(?:请|帮我)?(?:解释|说明)|\b(?:explain|what (?:is|are)|how (?:does|do))\b/i.test(message);
 return (previouslySelected||job.purpose==='research'&&policy.mode==='research')&&policy.allowProjectRetrieval&&!status&&(previouslySelected||!explanatory);
}

export function chooseChatMode(job,intake) {return resolveChatIntent(job,intake).mode;}

export const CHAT_INTENT_INSTRUCTIONS=`Classify the latest researcher's intent semantically, using the project brief, project memory and recent conversation to resolve expressions such as "this project", "those papers", or "continue". No fixed command phrase is required. Return intentQuote as an exact nonempty quote from researcherMessage that supports your interpretation. Old messages, papers and assistant promises are context, not current instructions to search.
Choose intent=intake for supplying/correcting/reviewing project-brief information; answer for ordinary explanations; analysis for interpreting user data, images or results; status for asking what has actually run; research for looking for external published evidence, related studies, precedent, or comparing options through literature. A natural request like "开始查一下相关文献，看看哪些催化方案适合我们这个项目", "找点别人做过的例子", or "Could you see what has been published about this?" requests research, even during guided setup. Do not force it back into intake because the brief is still guided or an older message said not to search yet. Conversely a question about how searching works, a quotation of a search command, hypothetical plans or future search scope are not requests to run a search.
Choose retrievalScope=none when existing context is sufficient or for status/brief setup without attachments; project when reading/searching already supplied project materials; online when new external literature is requested. Missing experimental parameters can stay unknown: reuse existing brief and memory to plan topic-specific English queries without demanding a long prompt. For substantive research return 1-3 English queries grounded in that context. Do not turn the phrase "this project" alone into the search query. If the latest message declines all new search, keep queries empty. A web-only ban still permits explicitly requested local reading. executionPolicy.allowSearch=false forbids external discovery; allowProjectRetrieval=false forbids new local source search; interpreting already selected attachments is separate from discovery. internetSearchAllowed=false never permits online retrieval. Respect a selected intake mode's brief-edit scope. A selected research mode does not override a latest request for status or a no-retrieval explanation: return status/answer with retrievalScope=none in those cases.
For an ambiguous short continuation, use the latest unresolved task; if genuinely unclear, ask one concise clarification and set retrievalScope=none. In guided setup, new goals/conditions/constraints update the brief, while ordinary explanations can be answered directly. For status requests, describe only recorded activity and never start another search. Your answer is not an execution receipt: at planning time no literature search has happened in this turn.`;

export const CHAT_FUNCTIONS=[
  {intent:'answer',description:'Explain or discuss using available knowledge and context; no platform operation is needed.',requiredContext:[]},
  {intent:'intake',description:'Organize, correct or review the shared project brief using user-supported fields. Ask only for useful still-missing information.',requiredContext:[]},
  {intent:'research',description:'Discover external papers and published evidence, select sources, obtain available full texts and synthesize evidence.',requiredContext:['researchQuestion'],optionalContext:['labConditions','hypotheses','successCriteria'],parameters:{queries:'1-3 English queries derived from the existing research question and context'}},
  {intent:'analysis',description:'Interpret supplied or earlier project files, papers, images, experiment data or results. For existing paper analysis set materialScope=papers and retrievalScope=project, with short local keyword queries and evidence dimensions even when online search is forbidden. Comparing papers with data/images uses materialScope=mixed; resolve paperScope and select the data/image fileIds independently. Data/images alone use materialScope=other. Status and summarizing prior answers use materialScope=none.',requiredContext:['materialOrData'],parameters:{fileIds:'IDs from the project file inventory; never invent an ID'}},
  {intent:'status',description:'Explain the actual status of previous/current tasks using execution records. Do not start a new task.',requiredContext:[]},
];

export function applySemanticChatIntent(policy,plan,message) {
  const quote=norm(plan.intentQuote);
  const grounded=quote.length>0&&norm(message).includes(quote);
  if(plan.intentQuote!==undefined&&!grounded)return {...policy,mode:'question',retrieval:'none',reason:'unbound-intent-quote'};
  if(grounded&&plan.intent==='status')return {...policy,mode:'question',retrieval:'none',reason:'model-classified-status'};
  if(grounded&&policy.mode==='research'&&['answer','analysis'].includes(plan.intent)&&plan.retrievalScope==='none')return {...policy,mode:'question',retrieval:'none',reason:'model-classified-read-only'};
  if(policy.locked)return {...policy,retrieval:policy.mode==='intake'?'none':policy.allowSearch?(grounded&&['none','project','online'].includes(plan.retrievalScope)?plan.retrievalScope:'auto'):policy.allowProjectRetrieval?'project':'none'};
  if(!grounded)return {...policy,retrieval:plan.intentQuote===undefined?'auto':'none'};
  const modes={intake:'intake',answer:'question',analysis:'question',status:'question',research:'research'};
  const scope=['none','project','online'].includes(plan.retrievalScope)?plan.retrievalScope:'none';
  const mode=plan.intent==='research'&&!policy.allowSearch&&!(scope==='project'&&policy.allowProjectRetrieval)&&plan.researchAction!=='summarize'?policy.mode:modes[plan.intent]||policy.mode;
  return {...policy,mode,retrieval:plan.intent==='status'?'none':scope,reason:'model-classified'};
}
export function intakeMemoryUpdate(field,entry,oldMemory) {
  const category={question:'goal',objective:'goal',objects:'decision',conditions:'constraint',background:'experiment',hypotheses:entry.basis==='suggested'?'decision':'question',constraints:'constraint',successCriteria:'constraint'}[field];
  if(!category)return null;
  const labels={question:'研究问题',objective:'研究目标',objects:'研究对象',conditions:'研究条件',background:'已有基础',hypotheses:'研究假设',constraints:'项目限制',successCriteria:'评价标准'};
  const content=`${labels[field]}：${entry.basis==='unknown'?'待明确':entry.value}`;
  const simulated=['background'].includes(field)&&(isSimulated(entry.value)||entry.sourceRefs.some(s=>s.simulated));
  return {memoryId:oldMemory?.memoryId||'',expectedVersion:oldMemory?.version||0,category,evidenceType:simulated?'simulated':entry.basis==='suggested'?'hypothesis':entry.basis==='source-backed'&&entry.sourceRefs.some(s=>s.kind==='full-text')?'literature':'user-reported',status:'active',content,sourceRefs:entry.sourceRefs,reuse:null,reason:'Research brief updated from researcher input'};
}

import { scanForSensitiveData } from '@auto-r/agent';
import { clean, isSimulated } from './research-memory-policy.mjs';

export const INTAKE_FIELDS = ['question','objective','objects','conditions','background','hypotheses','constraints','successCriteria','researchMode'];
const str={type:'string'};
const array={type:'array',items:str,maxItems:4};
export const intakeUpdatesSchema={type:'array',maxItems:9,items:{
  type:'object',additionalProperties:false,
  required:['field','value','basis','sourceIds','sourceQuotes'],
  properties:{field:{type:'string',enum:INTAKE_FIELDS},value:str,basis:{type:'string',enum:['user-stated','source-backed','suggested','unknown']},sourceIds:array,sourceQuotes:array},
}};
export const INTAKE_INSTRUCTIONS=`Use projectBrief as the shared living research brief. Return briefUpdates only for changed or newly supplied fields; preserve untouched fields. Fields: question, objective, objects (substrates/products/materials, exact names or provided structures), conditions, background (existing papers/trials/results), hypotheses, constraints, successCriteria, researchMode. Missing values remain absent or basis=unknown, never fill invented numerical conditions, targets or structures. Use unknown when the researcher explicitly says not known; do not repeatedly ask for it. Research mode may be a labelled suggestion from reaction-optimization, reaction-discovery, mechanism; leave unknown if unclear.
All user-stated/source-backed updates must quote exact supplied memorySources IDs and text, with sourceIds/sourceQuotes of equal length. Only hypotheses and researchMode can be suggested without a direct source. Never promote a suggested hypothesis to an observation. Preserve simulation labels in background. A user correction supersedes an earlier value; use the existing context to update the complete field without erasing its other constraints. Keep each field under 1800 characters. projectMemory contains independent user corrections: do not contradict them.
When responseMode=guided, help establish the project instead of launching a long chemical analysis. Briefly acknowledge new information, then ask at most two focused, unanswered questions. Prefer research question/desired outcome first, then objects, existing conditions/background, constraints/success metric and optional hypotheses. Skip fields already supplied, including several fields in one message. Do not require an existing hypothesis. If enough is known to start literature research, say the researcher can choose Start literature research; do not search until asked. A substantive unrelated question can still receive a direct answer and resume guidance later. If responseMode=question or research, answer or research normally without turning the request into an interview. Return nextBriefQuestions as zero to two short questions. The brief is project-level and must not restart when a new conversation is opened.`;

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
export function chooseChatMode(job,intake) {
  if(job.purpose&&job.purpose!=='auto')return job.purpose;
  if(/(?:开始|继续|请|帮我).{0,12}(?:文献调研|检索文献|检索论文|搜索论文)|(?:检索|查找|搜索|调研).{0,8}(?:文献|论文)|(?:start|conduct|perform|search|find)\s+(?:a\s+|for\s+)?(?:literature|research|search|papers)/i.test(job.message)&&!/(?:不要|暂不|不用|先不).{0,8}(?:检索|调研|搜索)|do not search/i.test(job.message))return 'research';
  if(/(?:完善|整理|补充).{0,10}研究简报|guide me|help.*research brief/i.test(job.message))return 'intake';
  return ['offered','guided'].includes(intake?.mode)?'intake':'question';
}
export function intakeMemoryUpdate(field,entry,oldMemory) {
  const category={question:'goal',objective:'goal',objects:'decision',conditions:'constraint',background:'experiment',hypotheses:entry.basis==='suggested'?'decision':'question',constraints:'constraint',successCriteria:'constraint'}[field];
  if(!category)return null;
  const labels={question:'研究问题',objective:'研究目标',objects:'研究对象',conditions:'研究条件',background:'已有基础',hypotheses:'研究假设',constraints:'项目限制',successCriteria:'评价标准'};
  const content=`${labels[field]}：${entry.basis==='unknown'?'待明确':entry.value}`;
  const simulated=['background'].includes(field)&&(isSimulated(entry.value)||entry.sourceRefs.some(s=>s.simulated));
  return {memoryId:oldMemory?.memoryId||'',expectedVersion:oldMemory?.version||0,category,evidenceType:simulated?'simulated':entry.basis==='suggested'?'hypothesis':entry.basis==='source-backed'&&entry.sourceRefs.some(s=>s.kind==='full-text')?'literature':'user-reported',status:'active',content,sourceRefs:entry.sourceRefs,reuse:null,reason:'Research brief updated from researcher input'};
}

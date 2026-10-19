import {query} from '../repositories/database.mjs';
import {assertChatProject} from '../repositories/research-chat-repository.mjs';
import {getProjectIntake} from '../repositories/project-intake-repository.mjs';
import {researchSchemeOutput,getResearchScheme} from '../repositories/research-scheme-repository.mjs';
import {schemeReport} from './research-scheme-report.mjs';

const text=value=>typeof value==='string'?value.trim():'';
const label=value=>text(value).replace(/[\r\n]+/g,' ').replace(/[\\`*_[\]<>#]/g,'');
const date=value=>value?new Date(value).toISOString().slice(0,10):'';
const fields=[['question','Research question','研究问题'],['objective','Research goal','研究目标'],['objects','Research objects','研究对象'],['background','Prior work','已有基础与结果'],['conditions','Existing conditions','已有条件'],['constraints','Constraints','条件与限制'],['successCriteria','Success criteria','评价标准'],['hypotheses','Working hypotheses','研究假设']];

export function savedResearchFindings(jobs){
 const unique=new Set();
 return [...jobs].reverse().filter(job=>{
  const r=job.result,answer=text(r?.answer);
  if(!r||!['completed','failed','cancelled','awaiting-budget'].includes(job.state)||r.kind==='intake'||r.scopeClarification||!['answer','research','analysis'].includes(r.kind))return false;
  // Older clarification replies predate the explicit scopeClarification flag.
  if(/^(开始前需要明确[：:]|需要先明确底物探索范围|Before starting, please clarify:|Please identify the substrate exploration)/i.test(answer))return false;
  if(!answer&&!r.reactionCandidates?.length)return false;
  const key=JSON.stringify([answer,r.citations||[],r.reactionCandidates||[]]);
  if(unique.has(key))return false;
  unique.add(key);return true;
 });
}

// Formatting only: no planner, model, search, or research-task creation.
export function formatProjectResearchReport({project,brief,jobs,scheme=null},language='zh',origin=''){
 const en=language==='en',t=(english,chinese)=>en?english:chinese;
 const findings=savedResearchFindings(jobs),figures=[],seenFigures=new Set();
 const addFigure=(title,svg)=>{if(!text(svg)||seenFigures.has(svg))return;seenFigures.add(svg);figures.push({title,svg});};
 const title=`${project.name} — ${t('Research summary','研究内容汇总')}`;
 const lines=[`# ${label(title)}`,'',t('Compiled from saved project records. Historical analyses retain their original dates and evidence; no new research or verification was performed.','根据本项目已保存记录整理。历史分析保留原有时间与依据，本次导出不新增研究或验证。'),'',
  '## '+t('Research goal and background','研究目标与背景')];
 for(const [key,english,chinese] of fields){const field=brief?.fields?.[key];if(text(field?.value)&&field.basis!=='unknown')lines.push(`### ${t(english,chinese)}`,field.value,...(field.basis==='suggested'?[t('Suggested; unverified.','建议，尚未验证。')]:[]),'');}
 if(!fields.some(([key])=>text(brief?.fields?.[key]?.value)&&brief.fields[key].basis!=='unknown'))lines.push(t('No project background has been saved.','尚未保存项目背景。'));
 const notes=findings.find(job=>text(job.result.researchNotes));
 if(notes)lines.push('','## '+t('Latest saved summary','最近保存的研究摘要'),t(`Saved on ${date(notes.updatedAt)}`,`保存日期：${date(notes.updatedAt)}`),notes.result.researchNotes);
 lines.push('','## '+t('Retained analyses and evidence','已有分析与证据'),t('Newest first. Citation labels apply within each section.','按保存时间从新到旧排列，引用编号仅对应各自小节。'));
 if(!findings.length)lines.push(t('No substantive analysis has been saved yet. Available background and schemes are still included in this file.','尚无已保存的实质分析；文件仍包含已有项目背景及方案。'));
 findings.forEach((job,index)=>{
  const r=job.result;
  lines.push('',`### ${t('Finding','研究记录')} ${index+1} · ${date(job.updatedAt)}`,...(job.state!=='completed'||r.partial?[t('Partial saved result.','已保存的阶段成果。')]:[]),text(r.answer),'');
  for(const card of r.reactionCandidates||[]){
   const name=label(card.title||t('Reaction candidate','反应候选'));
   lines.push(`#### ${name}`,t('Proposed structures; reaction feasibility is unverified.','以下为候选结构，反应可行性尚未验证。'),text(card.rationale));
   for(const molecule of [...(card.reactants||[]),...(card.product?[card.product]:[])]){
    lines.push(`- ${label(molecule.name)||t('Structure','结构')} — SMILES: ${text(molecule.canonicalSmiles||molecule.smiles)||t('Unknown','待明确')}`);
    addFigure(`${name} · ${label(molecule.name)}`,molecule.svg);
   }
   addFigure(name,card.reactionSvg);
   for(const item of [...(card.uncertainties||[]),...(card.missingInformation||[]),...(card.warnings||[])])lines.push(`- ${text(item)}`);
  }
  if(r.citations?.length){
   lines.push('','#### '+t('Sources for this section','本节引用来源'));
   for(const c of r.citations){
    const rawUrl=/^(https?:\/\/|\/api\/|\/v2\/)/i.test(c.url||'')?c.url:'';
    const url=rawUrl?encodeURI(rawUrl.startsWith('/')&&/^https?:\/\//i.test(origin)?new URL(rawUrl,origin).href:rawUrl).replace(/[()]/g,x=>`%${x.charCodeAt(0).toString(16)}`):'';
    const source=`[${label(c.id)}] ${label(c.title)}${c.pageNumber?` · p. ${c.pageNumber}`:''}${c.kind?` · ${label(c.kind)}`:''}`;
    lines.push(`- ${source}${url?` — [${t('Open source','查看来源')}](${url})`:''}`);
   }
  }
  if(r.warnings?.length)lines.push('','#### '+t('Limits and open issues','限制与待核对事项'),...r.warnings.map(w=>`- ${text(w)}`));
 });
 if(scheme){
  lines.push('','## '+t('Saved research scheme','已保存研究方案'),'',schemeReport(scheme).replace(/^(#{1,4}) /gm,'##$1 '));
  for(const c of scheme.result.allCandidates||scheme.result.candidates||[])addFigure(label(c.name),c.svg);
  for(const p of scheme.result.products||[])addFigure(`${label(p.title)} · ${t('Predicted; unverified','预测，未验证')}`,p.product?.svg);
 }
 return {title,language:en?'en':'zh',filename:`${project.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)||'research'}-research-summary`,markdown:lines.join('\n\n'),figures,recordCount:findings.length};
}

export async function getProjectResearchReport(projectId,language='zh',origin=''){
 const project=await assertChatProject(projectId);
 const [brief,records,latest]=await Promise.all([
  getProjectIntake(projectId),
  query("SELECT id,state,result,updated_at FROM research_chat_jobs WHERE project_id=$1 AND result IS NOT NULL AND state IN ('completed','failed','cancelled','awaiting-budget') ORDER BY updated_at,sequence",[projectId]),
  researchSchemeOutput(projectId),
 ]);
 const jobs=records.rows.map(row=>({id:row.id,state:row.state,result:row.result,updatedAt:row.updated_at}));
 const scheme=latest?await getResearchScheme(projectId,latest.id):null;
 return formatProjectResearchReport({project,brief,jobs,scheme},language,origin);
}

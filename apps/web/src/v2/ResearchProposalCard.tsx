import {useTranslation} from './localization';
import type {ChatCitation} from './research-chat-api';
import './reaction-candidates.css';
import {ResearchProposalReview} from './ResearchProposalReview';
export type ResearchProposal={id:string;objective:string;authority:'planning-draft';warnings:string[];hypotheses:Array<{id:string;title:string;statement:string;prediction:string;alternativeExplanation:string;missingObservations:string[];basis:string;evidence:Array<{sourceId:string;documentId:string|null;kind?:string;resultVersion?:number;usable?:boolean;title:string;quote:string;pages:number[];relationship:string;rationale:string}>}>;experiment:{objective:string;hypothesisIds:string[];strategy:string;strategyRationale:string;variables:string[];controls:string[];measurements:string[];decisionCriteria:Array<{hypothesisId:string;observation:string;interpretation:string;reason:string}>;prerequisites:string[];stopConditions:string[];status:string}};
export function ResearchProposalCard({proposal,projectId,jobId,citations=[],onPreview}:{proposal:ResearchProposal;projectId:string;jobId?:string;citations?:ChatCitation[];onPreview?:(c:ChatCitation)=>void}){
 const {t}=useTranslation(),e=proposal.experiment;
 const relations:Record<string,string>={supporting:t('Proposed support','可能支持'),limiting:t('Potential limitation','可能限制'),context:t('Context','背景依据')};
 const outcomes:Record<string,string>={supports:t('Supports this explanation','支持该解释'),challenges:t('Challenges this explanation','挑战该解释'),inconclusive:t('Does not distinguish','尚不能区分')};
 const items=(title:string,values:string[])=>values.length>0&&<div><h4>{title}</h4><ul>{values.map((v,i)=><li key={i}>{v}</li>)}</ul></div>;
 return <section className="reaction-candidates" aria-label={t('Competing hypotheses and experiment draft','竞争假设与实验草稿')}><article className="reaction-candidate">
  <h3>{proposal.objective}</h3><p className="reaction-candidate-basis">{t('Research candidate · scientific conclusions remain unverified','研究候选稿 · 科学结论尚未验证')}</p>
  <p>{t('Exact quotes establish traceability. They do not validate the proposed evidence relationships or prove the experiment will work.','原句匹配只说明依据可追溯，不代表已验证证据关系，也不证明实验会有效。')}</p>
  {proposal.hypotheses.map(h=><section key={h.id}><h4>{h.title}</h4><p>{h.statement}</p><p><strong>{t('Distinguishing prediction','区分性预测')}：</strong>{h.prediction}</p><p><strong>{t('Alternative explanation','替代解释')}：</strong>{h.alternativeExplanation||t('Still needed','待补充')}</p>{!h.evidence.length&&<p>{t('No source-backed evidence is attached to this hypothesis.','该假设尚无已关联的原文依据。')}</p>}
   {items(t('Missing observations','尚缺观察'),h.missingObservations)}
   {!!h.evidence.length&&<details><summary>{t('Evidence and limits','依据与限制')}（{h.evidence.length}）</summary>{h.evidence.map((s,i)=>{const citation=citations.find(c=>c.id===s.sourceId);return <div key={i}><p>{relations[s.relationship]} · {s.title} · {s.kind==='project-structure'?t('Recorded structure','结构记录'):s.kind==='project-result'?`${t('Project result version','项目结果版本')} ${s.resultVersion}`:<>{t('Pages','页码')} {s.pages.join(', ')}</>}</p><blockquote>{s.quote}</blockquote><p>{s.rationale}</p>{citation&&onPreview?<button onClick={()=>onPreview(citation)}>{t('Open source','打开来源')}</button>:s.documentId&&<a href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(s.documentId)}/file#page=${s.pages[0]}`} target="_blank" rel="noreferrer">{t('Open original page','查看原页')}</a>}</div>;})}</details>}
  </section>)}
  <h4>{t('Proposed experiment','实验方案草稿')}</h4><p>{e.objective}</p><p>{e.strategyRationale}</p>
  {items(t('Variables and design','变量与设计'),e.variables)}{items(t('Controls','对照'),e.controls)}{items(t('Measurements and definitions','测量与指标口径'),e.measurements)}
  <h4>{t('How observations change the decision','观察如何改变判断')}</h4><ul>{e.decisionCriteria.map((c,i)=><li key={i}><strong>{proposal.hypotheses.find(h=>h.id===c.hypothesisId)?.title}</strong>：{c.observation} → {outcomes[c.interpretation]}。{c.reason}</li>)}</ul>
  {items(t('Prerequisites','执行前尚需明确'),e.prerequisites)}{items(t('Stopping conditions','停止条件'),e.stopConditions)}{items(t('Source checks','来源核查提示'),proposal.warnings)}
  <p>{t('This draft does not create an approved experiment or an experimental result. Working hypotheses can be adjusted in Research progress.','此草稿不会创建已批准实验或实验结果。工作假设可以在“研究进展”中调整。')}</p>
  {jobId&&<ResearchProposalReview projectId={projectId} jobId={jobId}/>}
 </article></section>;
}

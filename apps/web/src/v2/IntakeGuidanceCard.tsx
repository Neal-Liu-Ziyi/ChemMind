import {Check,ChevronRight} from 'lucide-react';
import type {ProjectIntake,ChatJob} from './research-chat-api';
import {useTranslation} from './localization';

const fields:Record<string,[string,string]>={question:['Research question','研究问题'],objective:['Research goal','研究目标'],objects:['Research objects','研究对象'],conditions:['Existing conditions','已有条件'],background:['Prior work and results','已有基础与结果'],hypotheses:['Hypotheses','研究假设'],constraints:['Constraints','条件与限制'],successCriteria:['Evaluation criteria','评价标准'],researchMode:['Research mode','研究类型']};
const stageNames:Record<string,[string,string]>={question:['Define the research question','明确研究问题'],objects:['Identify the research objects','明确研究对象'],conditions:['Existing conditions and prior work','已有条件与研究基础'],design:['Hypotheses, constraints and evaluation','假设、限制与评价标准'],review:['Review the brief','核对简报']};

export function BriefSavedNotice({receipt}:{receipt:NonNullable<ChatJob['result']>['intakeWrite']}) {
  const {t}=useTranslation();
  if(!receipt?.updated||!receipt.changedFields?.length)return null;
  const labels=receipt.changedFields.map(f=>fields[f]?t(...fields[f]):f).join(t(', ','、'));
  return <div className="brief-saved-notice" role="status"><Check size={15}/><div><strong>{t(`Saved to brief draft: ${labels}`,`已整理并写入简报草稿：${labels}`)}</strong>{receipt.nextStage&&<span>{receipt.nextStage==='review'?t('Next: review the brief. Unknowns can remain open.','下一步：核对简报，尚未确定的内容可以保留。'):t(`Next: ${stageNames[receipt.nextStage]?.[0]||receipt.nextStage}`,`下一步：${stageNames[receipt.nextStage]?.[1]||receipt.nextStage}`)}</span>}</div></div>;
}
export function IntakeGuidanceCard({intake,busy,onContinue,onDefer,onResearch,onView,onSkip}:{intake:ProjectIntake;busy:boolean;onContinue:()=>void;onDefer:()=>void;onResearch:()=>void;onView:()=>void;onSkip:()=>void}) {
  const {t}=useTranslation();const g=intake.guidance;
  const title=g?t(`Step ${g.step}: ${g.title[0]}`,`第 ${g.step} 步：${g.title[1]}`):t('Define your research question','先明确研究问题');
  return <section className="chat-intake-card staged-intake-card" aria-label={t('Project setup','项目引导')}>
    <ol className="intake-stage-progress" aria-label={t('Brief setup progress','简报完善进度')}>{g?.stages.map((stage,index)=><li key={stage.id} className={stage.complete?'is-done':g.stageId===stage.id?'is-current':''} aria-current={g.stageId===stage.id?'step':undefined}><span>{stage.complete?<Check size={13}/>:index+1}</span><div>{t(...stage.title)}{stage.complete&&<small>{stage.hasUnknown?t('Unknowns retained','待明确项已保留'):t('Organized','已整理')}</small>}</div></li>)}</ol>
    <strong className="intake-stage-title">{title}</strong>
    <p>{g?.ready?t('The initial brief is organized. Review the summary, add anything else you know, or start literature research. Unknown details can be resolved later.','简报的初步信息已整理。可以核对摘要、补充已知信息，或开始文献调研。待明确的细节可以之后再完善。'):g?.stageId==='question'||!g?t('Let’s clarify what you want to investigate. We can discuss it over several messages; you do not need a complete plan yet.','先一起讨论你想解决的问题，可以聊几轮再整理，不需要一开始就有完整方案。'):t('Next, let’s fill in this part of the brief. What you already provided is kept; “none yet” or “not yet known” is a valid answer.','接下来完善这一部分。已提供的信息会保留；尚未确定或暂时没有，都可以直接说明。')}</p>
    {!!g?.questions.length&&<ul className="intake-next-questions">{g.questions.map((q,i)=><li key={`${g.stageId}:${i}`}>{t(...q)}</li>)}</ul>}
    <div className="brief-panel-actions">
      <button className="intake-primary" type="button" disabled={busy} onClick={g?.ready?onView:onContinue}>{g?.ready?t('Review brief','核对简报'):t('Continue setup','继续完善')}<ChevronRight size={14}/></button>
      {!g?.ready&&<button type="button" disabled={busy} onClick={onDefer}>{t('Not yet known — next','暂不明确，下一步')}</button>}
      <button type="button" disabled={busy||!intake.canStart} onClick={onResearch}>{t('Start research directly','直接开始调研')}</button>
      <button className="intake-free-chat" type="button" disabled={busy} onClick={onSkip}>{t('Chat freely','直接聊天')}</button>
    </div>
  </section>;
}

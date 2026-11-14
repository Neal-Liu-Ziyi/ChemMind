import {useTranslation} from './localization';

export type ConditionMatrix={id:string;candidateId:string;rationale:string;axes:Array<{name:string;levels:Array<{id:string;label:string}>}>;plannedCount:number;generatedCount:number;excluded:Array<{levels:string[];reason:string}>;unreviewed:string[]};
export function ConditionMatrixOverview({matrices,candidates}:{matrices?:ConditionMatrix[];candidates?:Array<{id:string;name:string}>}){
 const {t}=useTranslation();
 if(!matrices?.length)return null;
 return <section aria-label={t('Condition matrices','初筛条件矩阵')}>
  <h4>{t('Condition matrices','初筛条件矩阵')}</h4>
  {matrices.map(m=><details key={m.id} open={matrices.length===1}>
   <summary>{candidates?.find(c=>c.id===m.candidateId)?.name} · {m.axes.map(a=>`${a.levels.length} ${a.name}`).join(' × ')||t('Baseline','基线')} · {m.generatedCount} {t('conditions','组条件')}</summary>
   <p>{m.rationale}</p>
   <div className="scheme-table"><table><thead><tr><th>{t('Factor','变化因素')}</th><th>{t('Proposed levels','推荐水平')}</th></tr></thead><tbody>{m.axes.map((a,i)=><tr key={i}><th>{a.name}</th><td>{a.levels.map(l=>l.label).join(' / ')}</td></tr>)}</tbody></table></div>
   {m.excluded.map((e,i)=><p key={i}>{t('Excluded','已排除')}：{e.levels.join(' × ')} — {e.reason}</p>)}
   {!!m.unreviewed.length&&<p>{t(`${m.unreviewed.length} combinations still need compatibility review.`,`${m.unreviewed.length} 个组合尚缺兼容性判断，未列为实验条件。`)}</p>}
  </details>)}
 </section>;
}

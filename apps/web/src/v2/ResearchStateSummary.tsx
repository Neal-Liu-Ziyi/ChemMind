import {useTranslation} from './localization';
import type {ProjectResearchSummary} from './research-chat-api';

export function ResearchStateSummary({summary}:{summary?:ProjectResearchSummary}) {
  const {t}=useTranslation();if(!summary)return null;
  const status=(value:string)=>({missing:t('Evidence missing','缺少证据'),'abstract-only':t('Abstract only','仅摘要线索'),supported:t('Full-text evidence available','已有全文证据'),conflicting:t('Conflicting evidence','证据存在冲突')}[value]||value);
  return <details className="chat-research-state"><summary>{t('Project research progress','项目调研进展')} · {t(`New ${summary.newCandidates} / Known ${summary.knownCandidates}`,`新增 ${summary.newCandidates} / 已知 ${summary.knownCandidates}`)}</summary>
    <p>{t(`New screening decisions ${summary.screenedNew}; reused decisions ${summary.screenedReused}.`,`本次新增筛选 ${summary.screenedNew} 篇，复用筛选判断 ${summary.screenedReused} 篇。`)}</p>
    {!!summary.coverage.length&&<ul>{summary.coverage.map(item=><li key={item.dimension}><strong>{item.dimension}</strong> · {status(item.status)}{item.note&&<p>{item.note}</p>}</li>)}</ul>}
    {summary.lastReview&&<p>{summary.lastReview}</p>}
  </details>;
}

import React, {useState} from 'react';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate} from 'react-router-dom';
import {useTranslation} from './localization';
import './research-directions.css';

type Decision = {action: 'saved'|'deferred'|'continued'; projectId?: string; sessionId?: string};
type Branch = {
  id: string; title: string; hypothesis: string; whyNow: string; benefit: string;
  comparison: string; constraintReason: string; thirdComponentRole: string; productContribution: string;
  verification: string; alternativeOutcome: string; assumptions: string[]; risks: string[];
  recommendation: 'recommend'|'seek-evidence'|'defer';
  evidence: {quote: string; relation: string; source: {title: string; url?: string; documentId?: string; pageNumber?: number; resultId?: string; resultVersion?: number}}[];
};
type Run = {id: string; current: boolean; result: {summary: string; baseline: string; baselineReason: string; branches: Branch[]}; decisions: Record<string, Decision>};
type Status = {pending?: boolean; origin: {projectId: string; name: string; title: string}|null; runs: Run[]};
const base = (id: string) => `/api/projects/${encodeURIComponent(id)}/research-directions`;
async function request<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body ? {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : undefined);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}
const workspace = (projectId: string, sessionId?: string) => `/workspace?${new URLSearchParams({projectId,...(sessionId?{sessionId}:{})})}`;

export function ResearchDirectionSuggestions({projectId, editable}: {projectId: string; editable: boolean}) {
  const {t} = useTranslation(), client = useQueryClient(), navigate = useNavigate();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const key = ['research-directions', projectId];
  const state = useQuery({queryKey: key, queryFn: () => request<Status>(base(projectId)), refetchInterval: 15000});
  const data = state.data;
  const act = async (run: Run, branch: Branch, action: Decision['action']) => {
    setBusy(true); setError('');
    try {
      const decision = await request<Decision>(`${base(projectId)}/${encodeURIComponent(run.id)}/decision`, {branchId: branch.id, action});
      await client.invalidateQueries({queryKey: key});
      if (decision.projectId) {
        await client.invalidateQueries({queryKey: ['projects']});
        navigate(workspace(decision.projectId, decision.sessionId));
      }
    } catch (e) {setError((e as Error).message);} finally {setBusy(false);}
  };
  const pairs = (data?.runs || []).flatMap(run => run.result.branches.map(branch => ({run, branch, decision: run.decisions[branch.id]})));
  const active = pairs.filter(({run,branch,decision}) => run.current && branch.recommendation !== 'defer' && branch.evidence.length && !['deferred','continued'].includes(decision?.action));
  const retained = pairs.filter(({run,decision}) => decision && (!run.current || ['deferred','continued'].includes(decision.action)));
  if (!editable && !data?.origin && !active.length && !retained.length) return null;
  const render = ({run,branch,decision}: typeof pairs[number]) => <article key={`${run.id}-${branch.id}`}>
    <h4>{branch.title}</h4>
    {!run.current && <p className="direction-note">{t('Historical proposal. Project context has changed; await a fresh comparison before starting.', '历史建议：项目资料已变化，需等待重新比较后再启动。')}</p>}
    <p>{branch.hypothesis}</p>
    <p><strong>{t('Why now: ', '提出原因：')}</strong>{branch.whyNow}</p>
    <p><strong>{t('Compared with the current route: ', '与原路线比较：')}</strong>{branch.comparison}</p>
    {branch.recommendation === 'seek-evidence' && <p className="direction-note">{t('Evidence is incomplete. Continuing starts an evidence review, not a validated reaction.', '依据尚不充分。继续后先核查证据，候选反应尚未验证。')}</p>}
    <details><summary>{t('Evidence, uncertainties and validation', '依据、不确定性与验证方式')}</summary>
      <p><strong>{t('Current route: ', '原路线：')}</strong>{run.result.baseline} {run.result.baselineReason}</p>
      <p><strong>{t('Expected value: ', '预期价值：')}</strong>{branch.benefit}</p>
      <p><strong>{t('Constraints: ', '约束核查：')}</strong>{branch.constraintReason}</p>
      {branch.thirdComponentRole && <p><strong>{t('Third partner: ', '第三组分角色：')}</strong>{branch.thirdComponentRole}<br/>{branch.productContribution}</p>}
      {!!branch.assumptions.length && <p><strong>{t('Assumptions: ', '待核实假设：')}</strong>{branch.assumptions.join('；')}</p>}
      {!!branch.risks.length && <p><strong>{t('Risks: ', '风险：')}</strong>{branch.risks.join('；')}</p>}
      <p><strong>{t('Discriminating test: ', '区分性验证：')}</strong>{branch.verification}</p>
      <p><strong>{t('Alternative outcome: ', '另一种可能结果：')}</strong>{branch.alternativeOutcome}</p>
      {branch.evidence.map((e,i) => <blockquote key={i}>
        <span>{e.relation==='supporting'?t('Supporting evidence','支持依据'):e.relation==='opposing'?t('Counterevidence','反向依据'):t('Background','背景依据')} · </span>
        {e.source.documentId ? <a href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(e.source.documentId)}/file${e.source.pageNumber?`#page=${e.source.pageNumber}`:''}`} target="_blank" rel="noreferrer">{e.source.title}{e.source.pageNumber?` · p.${e.source.pageNumber}`:''}</a> : e.source.url && /^https?:\/\//.test(e.source.url) ? <a href={e.source.url} target="_blank" rel="noreferrer">{e.source.title}</a> : <span>{e.source.title}{e.source.resultVersion ? ` · v${e.source.resultVersion}` : ''}</span>}
        <p>{e.quote}</p>
      </blockquote>)}
    </details>
    {decision?.action==='continued' && decision.projectId ? <Link to={workspace(decision.projectId,decision.sessionId)}>{t('Open branch project', '进入分支项目')}</Link> : <div className="direction-actions">
      <button disabled={!editable || busy || !run.current || branch.recommendation==='defer' || !branch.evidence.length} onClick={()=>void act(run,branch,'continued')}>{t('Create branch project and continue', '建立分支项目并继续')}</button>
      <button disabled={!editable || busy || !run.current || decision?.action==='saved'} onClick={()=>void act(run,branch,'saved')}>{decision?.action==='saved'?t('Saved','已保留'):t('Save for later','保留')}</button>
      <button disabled={!editable || busy || !run.current || decision?.action==='deferred'} onClick={()=>void act(run,branch,'deferred')}>{decision?.action==='deferred'?t('Deferred','已暂缓'):t('Not now','暂不考虑')}</button>
    </div>}
  </article>;
  return <section className="research-directions" aria-label={t('Research directions','研究方向建议')}>
    {editable && <button disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await request(base(projectId),{});await client.invalidateQueries({queryKey:key});}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>{t('Review next research directions','分析后续研究方向')}</button>}
    {data?.pending && <p role="status">{t('Next-direction review is queued or running.','后续方向分析已排队或正在运行。')}</p>}
    {data?.origin && <p className="direction-origin">{t('Branch of ', '分支来源：')}<Link to={workspace(data.origin.projectId)}>{data.origin.name}</Link> · {data.origin.title}</p>}
    {!!active.length && <><h3>{t('Possible next research directions', '值得探索的研究分支')}</h3><p className="direction-note">{t('Untested hypotheses based on recent project material. Continuing creates a related project with a draft brief and shared literature; experimental records remain separate.', '根据近期资料提出的待验证假设。继续后会创建关联项目、预填研究简报并复用文献，实验记录分别保存。')}</p>{active.map(render)}</>}
    {!!retained.length && <details className="direction-history"><summary>{t('Saved and previous branches', '已保留及已处理的分支')} · {retained.length}</summary>{retained.map(render)}</details>}
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">{t('Saving your choice…', '正在保存选择…')}</p>}
  </section>;
}

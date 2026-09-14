import {useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useTranslation} from './localization';
import type {Plan} from './WorkspaceExperimentPlan';
type Suggestion={id:string;state:string;error:string|null;stale:boolean;suggestion:{input:Plan['input'];references:Array<{field:string;sourceId:string;quote:string}>}|null};
export function ExperimentAutofill({projectId,reviewId,plan,dirty,busy,nextBatch,onBusy,onApplied}:{projectId:string;reviewId:string;plan:Plan;dirty:boolean;busy:boolean;nextBatch:boolean;onBusy:(value:boolean)=>void;onApplied:(plan:Plan)=>void}){
 const {t}=useTranslation(),[error,setError]=useState(''),[working,setWorking]=useState(false),request=useRef<{key:string;body:string}|null>(null);
 const url=`/api/projects/${encodeURIComponent(projectId)}/research-experiment-plans/${encodeURIComponent(reviewId)}/autofill`;
 const data=useQuery({queryKey:['experiment-autofill',projectId,reviewId,plan.version],queryFn:async()=>{const r=await fetch(url);const b=await r.json();if(!r.ok)throw new Error(b.error||'Unable to read suggestion');return b as Suggestion|null;},refetchOnWindowFocus:false,refetchInterval:q=>q.state.data?.state==='running'?2000:false});
 const run=async(apply=false)=>{setError('');setWorking(true);onBusy(true);try{
  const key=JSON.stringify([projectId,reviewId,plan.version,plan.context.hash,nextBatch,apply,apply?data.data?.id:null]);
  if(request.current?.key!==key)request.current={key,body:JSON.stringify({requestId:crypto.randomUUID(),expectedVersion:plan.version,contextHash:plan.context.hash,nextBatch,suggestionId:apply?data.data?.id:undefined})};
  const r=await fetch(url+(apply?'/apply':''),{method:'POST',headers:{'Content-Type':'application/json'},body:request.current.body});
  const b=await r.json();if(!r.ok)throw new Error(b.error||'Automatic draft failed');
  request.current=null;
  if(apply)onApplied(b);else await data.refetch();
 }catch(e){setError((e as Error).message);}finally{setWorking(false);onBusy(false);}};
 const blocked=dirty||busy||!plan.editable||plan.requiresReview||!!plan.approval&&!nextBatch||working||data.data?.state==='running';
 const draft=data.data?.suggestion?.input;
 const labels:Record<string,string>={conceptual:t('Conceptual','概念草稿'),'single-factor':t('Single factor','单因素'),factorial:t('Factorial','因子设计'),adaptive:t('Adaptive','自适应'),replication:t('Replication','重复验证'),control:t('Control','对照'),baseline:t('Baseline','基线'),test:t('Test','试验'),conversion:t('Conversion','转化率'),'analytical-yield':t('Analytical yield','分析收率'),'isolated-yield':t('Isolated yield','分离收率'),selectivity:t('Selectivity','选择性'),rate:t('Rate','速率'),other:t('Other','其他'),maximize:t('Maximize','提高'),minimize:t('Minimize','降低'),target:t('Target','达到目标'),discriminate:t('Discriminate','区分解释'),supports:t('Supports','支持'),challenges:t('Challenges','挑战'),inconclusive:t('Inconclusive','尚不能判断'),strategyRationale:t('Strategy rationale','设计理由'),modeRationale:t('Research mode rationale','研究模式理由'),design:t('Design','试验设计'),metrics:t('Measurements','测量口径'),controls:t('Controls','对照'),decisionCriteria:t('Decision criteria','判断条件'),prerequisites:t('Prerequisites','待确认项'),stopConditions:t('Stopping conditions','停止条件'),safetyBoundaries:t('Execution boundaries','执行边界')};
 return <section className="experiment-autofill" aria-label={t('Automatic experiment draft','自动填写实验方案')}>
  <h4>{t('Automatic experiment draft','自动填写实验方案')}</h4>
  <p>{t('Generate a suggestion from the saved question, hypotheses and evidence. Review it before applying; your current draft stays intact.','根据已保存的问题、假设和依据生成建议，预览后再采用；当前草稿先保留。')}</p>
  <button type="button" disabled={blocked} onClick={()=>void run()}>{working||data.data?.state==='running'?t('Generating suggestion…','正在生成建议……'):t('Generate draft suggestion','自动生成填写建议')}</button>
  {dirty&&<p>{t('Save your edits before generating.','请先保存当前修改，再生成建议。')}</p>}
  {plan.approval&&!nextBatch&&<p>{t('This batch is approved. Choose “Draft the next experiment batch” below to generate a new suggestion.','当前批次已批准。请先点击下方“起草下一批方案”，再生成新建议。')}</p>}
  {(error||data.isError)&&<p role="alert">{error||(data.error as Error)?.message}</p>}
  {data.data?.state==='failed'&&<p role="alert">{t('Generation did not complete; the saved draft was kept.','生成未完成，已保存的草稿保持不变。')} {data.data.error}</p>}
  {data.data?.stale&&<p role="status">{t('This suggestion belongs to an earlier draft or source version. Generate again to apply.','这份建议对应旧草稿或旧依据，请重新生成后采用。')}</p>}
  {draft&&<details open><summary>{t('Preview suggested fields','预览自动填写内容')}</summary>
   <p><strong>{labels[draft.strategy]||draft.strategy}</strong>：{draft.strategyRationale}</p><p>{draft.modeRationale}</p>
   {draft.design?<><h5>{t('Factors and levels','因素与水平')}</h5><ul>{draft.design.factors.map(f=><li key={f.name}>{f.name}：{f.levels.join(' / ')}</li>)}</ul>
    <div className="experiment-groups-table"><table><thead><tr><th>{t('Group','试验组')}</th><th>{t('Conditions','条件')}</th><th>{t('Repeats','重复')}</th></tr></thead><tbody>{draft.design.runs.map(r=><tr key={r.id}><td>{r.id} · {labels[r.role]||r.role}</td><td>{r.settings.map(s=>`${s.factor}: ${s.value}`).join('；')}</td><td>{r.replicates}</td></tr>)}</tbody></table></div>
    <p>{draft.design.fixedConditions.join('；')}</p><p>{draft.design.randomization}</p><p>{draft.design.blocking}</p><p>{t('Maximum experiments','试验上限')}：{draft.design.maxRuns}</p>
    {draft.design.maxDurationHours!==null&&<p>{t('Maximum duration (hours)','时长上限（小时）')}：{draft.design.maxDurationHours}</p>}
    {draft.design.adaptiveRule&&<p>{draft.design.adaptiveRule.trigger} → {draft.design.adaptiveRule.nextBatchRule}；{t('Maximum additional experiments','追加试验上限')}：{draft.design.adaptiveRule.maxAdditionalRuns}</p>}
   </>:<p>{t('Concrete factor levels are unresolved; the suggestion stays conceptual.','具体因素水平尚未确定，建议保持概念草稿。')}</p>}
   <h5>{t('Measurement definitions','测量口径')}</h5>{draft.metrics.map(m=><p key={m.name}>{m.name} · {labels[m.basis]||m.basis} · {m.unit} · {labels[m.goal]||m.goal}{m.target?` ${m.target}`:''}：{m.method}；{m.calibration}</p>)}
   <h5>{t('Decision criteria','判断条件')}</h5>{draft.decisionCriteria.map((c,i)=><p key={i}><strong>{plan.context.availableHypotheses.find(h=>h.id===c.hypothesisId)?.title}</strong>：{c.observation} → {labels[c.interpretation]||c.interpretation}；{c.reason}</p>)}
   {[[t('Controls','对照'),draft.controls],[t('Unresolved prerequisites','待确认项'),draft.prerequisites],[t('Execution boundaries','执行边界'),draft.safetyBoundaries],[t('Stopping conditions','停止条件'),draft.stopConditions]].map(([title,items])=><div key={title as string}><h5>{title}</h5><ul>{(items as string[]).map((s,i)=><li key={i}>{s}</li>)}</ul></div>)}
   <details><summary>{t('Sources informing this suggestion','建议使用的来源')}</summary>{data.data!.suggestion!.references.map((r,i)=>{const source=plan.context.sourceChecks.find(s=>s.id===r.sourceId);return <blockquote key={i}>{source?.url?<a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>:<strong>{source?.label}</strong>}<p>{r.quote}</p><span>{labels[r.field]||r.field}</span></blockquote>;})}</details>
   <p>{t('Suggested content is unverified. Applying creates a draft version, not an experiment approval.','建议内容尚未核实；采用只创建草稿新版本，不批准实验。')}</p>
   <button type="button" disabled={blocked||data.data?.stale} onClick={()=>void run(true)}>{t('Apply suggestion as a new draft version','采用建议并保存为草稿新版本')}</button>
  </details>}
 </section>;
}

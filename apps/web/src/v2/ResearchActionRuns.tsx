import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useTranslation} from './localization';
type Run={id:string;kind:string;state:string;resultCurrent?:boolean|null;result?:{summary:string;comparisons?:Array<{approvalId:string;metricName:string;runId:string;baselineRunId:string;difference:number;unit:string}>;gaps:Array<{code:string;detail:string}>;checks:Array<{sourceId:string;label:string;url:string;pages:number[];metrics:Array<{name?:string;role:string;value:string;unit?:string;usable?:boolean}>}>;requiredInputs:string};error_code?:string;created_at:string};
export function ResearchActionRuns({projectId,editable,version,contextHash,canExecute}:{projectId:string;editable:boolean;version:number;contextHash:string;canExecute:boolean}){
 const {t}=useTranslation(),client=useQueryClient(),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const base=`/api/projects/${encodeURIComponent(projectId)}/research-actions`,key=['research-actions',projectId];
 const data=useQuery({queryKey:key,queryFn:async()=>{const r=await fetch(base);if(r.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));if(!r.ok)throw new Error(t('Unable to read research actions','无法读取研究行动'));return await r.json() as {actions:Run[]};},refetchInterval:5000});
 const act=async(id?:string)=>{setBusy(true);setError('');try{const r=await fetch(id?`${base}/${encodeURIComponent(id)}/cancel`:base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(id?{}:{expectedVersion:version,contextHash})});const b=await r.json();if(!r.ok)throw new Error(b.error||t('Action failed','操作失败'));await client.invalidateQueries({queryKey:key});await client.invalidateQueries({queryKey:['research-progress',projectId]});}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const labels:Record<string,string>={queued:t('Queued','等待执行'),running:t('Running','正在执行'),completed:t('Action completed','行动已完成'),failed:t('Action failed','行动失败'),cancelled:t('Cancelled','已取消'),stale:t('Sources changed','来源已变化')};
 const metrics:Record<string,string>={'isolated-yield':t('Isolated yield','分离收率'),'analytical-yield':t('Analytical yield','分析收率'),'yield-unspecified':t('Yield (basis unresolved)','收率（口径待核查）'),conversion:t('Conversion','转化率'),selectivity:t('Selectivity','选择性')};
 return <section aria-label={t('Research action results','研究行动结果')}><h4>{t('Research action results','研究行动结果')}</h4><p>{t('Prepared source checks and descriptive result analysis run locally and retain their results. Identical inputs are reused. No experiment is executed.','具备输入的资料核查和结果描述性分析会在本地自动执行并保存结果；相同输入复用已有工作，不执行实验。')}</p>
  <button disabled={!editable||busy||!canExecute} onClick={()=>void act()}>{t('Run / retry current action','运行／重试当前行动')}</button>
  {(error||data.isError)&&<p role="alert">{error||(data.error as Error)?.message}</p>}
  {!data.isPending&&!data.isError&&!data.data?.actions?.length&&<p>{t('No action is queued. Work needing new inputs or a research decision remains waiting.','尚无已排队行动。需要补充输入或研究决策的工作会保持等待。')}</p>}
  {data.data?.actions?.map(run=><details key={run.id}><summary>{run.kind==='analyze-data'?t('Result analysis','结果分析'):t('Measurement check','测量核查')} · {labels[run.state]||run.state} · {new Date(run.created_at).toLocaleString()}</summary>
   {run.resultCurrent===false&&<p>{t('Historical analysis; current inputs have changed.','历史分析快照；当前输入已有变化。')}</p>}
   {['queued','running'].includes(run.state)&&<button disabled={!editable||busy} onClick={()=>void act(run.id)}>{t('Cancel check','取消核查')}</button>}
   {run.result&&<><p>{run.result.summary}</p><p>{t('Still needed','仍需提供')}：{run.result.requiredInputs}</p><ul>{run.result.gaps.map((g,i)=><li key={i}>{g.detail}</li>)}</ul><details><summary>{t('Checked source fields','已检查的来源字段')}</summary>{run.result.checks.map(c=><div key={c.sourceId}>{c.url?<a href={c.url} target="_blank" rel="noreferrer">{c.label}</a>:<strong>{c.label}</strong>}<p>{c.metrics.map(m=>`${m.name||metrics[m.role]||m.role}: ${m.value}${m.unit?' '+m.unit:''}${m.usable===false?t(' · needs checking',' · 待核查'):''}`).join('；')||t('No measurement fields available','暂无可核查的指标字段')}</p></div>)}</details></>}
   {!!run.result?.comparisons?.length&&<details><summary>{t('Descriptive differences','描述性差值')}（{run.result.comparisons.length}）</summary>{run.result.comparisons.map((c,i)=><p key={i}>{c.metricName} · {c.runId} − {c.baselineRunId}：{c.difference} {c.unit==='percentage-points'?t('percentage points','个百分点'):c.unit}</p>)}<p>{t('Differences are not significance tests or causal conclusions.','差值不等于显著性检验或因果结论。')}</p></details>}
   {run.state==='failed'&&<p>{t('The retained task can be retried after checking the current inputs.','已保留任务；核对当前输入后可重试。')}</p>}
   {run.state==='stale'&&<p>{t('Source changes prevented publication of an outdated check.','来源变化后未发布过期核查结果。')}</p>}
  </details>)}
 </section>;
}

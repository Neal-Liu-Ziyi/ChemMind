import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useTranslation} from './localization';
type Run={id:string;kind:string;state:string;result?:{summary:string;gaps:Array<{code:string;detail:string}>;checks:Array<{sourceId:string;label:string;url:string;pages:number[];metrics:Array<{role:string;value:string}>}>;requiredInputs:string};error_code?:string;created_at:string};
export function ResearchActionRuns({projectId,editable,version,contextHash,canExecute}:{projectId:string;editable:boolean;version:number;contextHash:string;canExecute:boolean}){
 const {t}=useTranslation(),client=useQueryClient(),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const base=`/api/projects/${encodeURIComponent(projectId)}/research-actions`,key=['research-actions',projectId];
 const data=useQuery({queryKey:key,queryFn:async()=>{const r=await fetch(base);if(r.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));if(!r.ok)throw new Error(t('Unable to read research actions','无法读取研究行动'));return await r.json() as {actions:Run[]};},refetchInterval:5000});
 const act=async(id?:string)=>{setBusy(true);setError('');try{const r=await fetch(id?`${base}/${encodeURIComponent(id)}/cancel`:base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(id?{}:{expectedVersion:version,contextHash})});const b=await r.json();if(!r.ok)throw new Error(b.error||t('Action failed','操作失败'));await client.invalidateQueries({queryKey:key});await client.invalidateQueries({queryKey:['research-progress',projectId]});}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const labels:Record<string,string>={queued:t('Queued','等待执行'),running:t('Checking sources','正在核查'),completed:t('Check completed','核查已完成'),failed:t('Check failed','核查失败'),cancelled:t('Cancelled','已取消'),stale:t('Sources changed','来源已变化')};
 const metrics:Record<string,string>={'isolated-yield':t('Isolated yield','分离收率'),'analytical-yield':t('Analytical yield','分析收率'),'yield-unspecified':t('Yield (basis unresolved)','收率（口径待核查）'),conversion:t('Conversion','转化率'),selectivity:t('Selectivity','选择性')};
 return <section aria-label={t('Research action results','研究行动结果')}><h4>{t('Research action results','研究行动结果')}</h4><p>{t('Prepared measurement checks run locally and retain their results. Identical inputs are reused. Experiments are not executed.','具备输入的测量资料核查会在本地自动执行并保存结果；相同输入复用已有工作，不执行实验。')}</p>
  <button disabled={!editable||busy||!canExecute} onClick={()=>void act()}>{t('Run / retry current source check','运行／重试当前资料核查')}</button>
  {(error||data.isError)&&<p role="alert">{error||(data.error as Error)?.message}</p>}
  {!data.isPending&&!data.isError&&!data.data?.actions?.length&&<p>{t('No executable check has been queued yet. Waiting, stopped and unsupported actions do not run automatically.','尚无已排队的可执行核查。等待输入、暂停或尚未接通的行动不会自动运行。')}</p>}
  {data.data?.actions?.map(run=><details key={run.id}><summary>{labels[run.state]||run.state} · {new Date(run.created_at).toLocaleString()}</summary>
   {['queued','running'].includes(run.state)&&<button disabled={!editable||busy} onClick={()=>void act(run.id)}>{t('Cancel check','取消核查')}</button>}
   {run.result&&<><p>{run.result.summary}</p><p>{t('Still needed','仍需提供')}：{run.result.requiredInputs}</p><ul>{run.result.gaps.map((g,i)=><li key={i}>{g.detail}</li>)}</ul><details><summary>{t('Checked source fields','已检查的来源字段')}</summary>{run.result.checks.map(c=><div key={c.sourceId}><a href={c.url} target="_blank" rel="noreferrer">{c.label}</a><p>{c.metrics.map(m=>`${metrics[m.role]||m.role}: ${m.value}`).join('；')||t('No measurement fields available','暂无可核查的指标字段')}</p></div>)}</details></>}
   {run.state==='failed'&&<p>{t('The retained task can be retried after checking the current inputs.','已保留任务；核对当前输入后可重试。')}</p>}
   {run.state==='stale'&&<p>{t('Source changes prevented publication of an outdated check.','来源变化后未发布过期核查结果。')}</p>}
  </details>)}
 </section>;
}

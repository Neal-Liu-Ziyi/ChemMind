import {useTranslation} from './localization';
import {useEffect,useState} from 'react';

export type SelectionProgress={total:number;processed:number;generated:number;retainedBranches?:number;concurrency?:number;items:Array<{candidateId:string;name:string;status:string;stage?:string;stageStartedAt?:string;structureRepairs?:Array<{name:string}>}>};
export function SelectedSchemeProgress({progress,status,fixedConditions=false}:{progress?:SelectionProgress;status:string;fixedConditions?:boolean}){
 const {t}=useTranslation();
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{if(status!=='running')return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[status]);
 if(!progress)return null;
 const labels:Record<string,string>={structures:t('Checking structures','核对反应物结构'),queries:t('Planning shared searches','规划分组检索'),'shared-retrieval':t('Shared and target-specific searches','共享背景与底物专项检索'),evidence:t('Checking source evidence','核对文献依据'),hypotheses:t('Analysing hypotheses','分析假设'),'design-frame':t('Designing products and controls','设计产物与对照'),design:t('Preparing conditions','组织实验条件'),'condition-matrix':t('Designing a condition matrix','设计初筛条件矩阵'),'condition-repair':t('Checking and completing parameters','检查并补全具体条件'),'conditions-saved':t('Condition matrix saved','条件矩阵已保存'),'screening-0':t('Generating experiment conditions','生成实验条件'),'screening-1':t('Conditions saved','条件已保存'),'provider-wait':t('Waiting for model capacity','等待模型接口空位'),'provider-retry':t('Capacity limit; retrying automatically','接口限流，正在等待自动重试')};
 const label=(item:SelectionProgress['items'][number])=>item.status==='generated'?t('Condition draft saved','条件草稿已保存'):item.status==='needs-review'?t('Needs review','需补充或核对'):item.status==='failed'?t('This item failed; saved progress can be retried','本项失败；已保留进度，可重试'):item.status==='pending'?t('Queued','排队中'):status==='paused'?t('Paused; progress saved','已暂停，进度已保存'):status==='failed'?t('Interrupted; progress saved','已中断，进度已保存'):labels[item.stage||'']||t('Preparing','处理中');
 const active=progress.items.filter(i=>i.status==='running');
 return <section className="scheme-selection-progress" aria-label={fixedConditions?t('Fixed combination progress','固定底物组合处理进度'):t('Selected substrate progress','所选底物处理进度')}>
  <p>{fixedConditions?t(`Processed ${progress.processed}/${progress.total} fixed combinations; ${progress.generated} have condition drafts.`,`已处理 ${progress.processed}/${progress.total} 套固定底物组合，${progress.generated} 套已保存条件草稿。`):t(`Processed ${progress.processed}/${progress.total}; ${progress.generated} condition drafts. Up to ${progress.concurrency||1} substrates in parallel.`,`已处理 ${progress.processed}/${progress.total} 项，${progress.generated} 项有条件草稿；最多同时处理 ${progress.concurrency||1} 项。`)}</p>
  <progress max={progress.total||1} value={progress.processed} aria-label={fixedConditions?t('Processed combinations','已处理组合'):t('Processed substrates','已处理底物')}/>
  {!!progress.retainedBranches&&<p>{t(`${progress.retainedBranches} mechanism/control hypotheses are retained separately; they do not count as substrates.`,`另保留 ${progress.retainedBranches} 条机理／对照设想，不计入底物数量。`)}</p>}
  {active.map(item=>{
   const seconds=item.stageStartedAt?Math.max(0,Math.floor((now-Date.parse(item.stageStartedAt))/1000)):null;
   return <p key={item.candidateId} role="status"><strong>{item.name}</strong> · {label(item)}{status==='running'&&seconds!==null&&Number.isFinite(seconds)?t(` · this stage ${Math.floor(seconds/60)}m ${seconds%60}s`,` · 本阶段 ${Math.floor(seconds/60)} 分 ${seconds%60} 秒`):''}</p>;
  })}
  <details><summary>{fixedConditions?t('View fixed combination progress','查看固定底物组合进度'):t('View every selected substrate','查看全部所选底物进度')}</summary><ul>{progress.items.map(item=><li key={item.candidateId}>{item.name} · {label(item)}{!!item.structureRepairs?.length&&<span> · {t('Structure reconciled with saved records','已补全结构并保留追溯记录')}</span>}</li>)}</ul></details>
 </section>;
}

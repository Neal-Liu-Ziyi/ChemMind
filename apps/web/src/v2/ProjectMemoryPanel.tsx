import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Archive, History } from 'lucide-react';
import { researchChatApi, type ProjectMemoryItem } from './research-chat-api';
import { useTranslation } from './localization';

const categories: Record<string,[string,string]>={goal:['Goal','研究目标'],constraint:['Constraint','明确约束'],experiment:['Experiment','实验记录'],failure:['Failure','失败经验'],question:['Open question','待解决问题'],decision:['Decision','研究决策']};
const types: Record<string,[string,string]>={'user-reported':['User reported','用户陈述'],'user-confirmed':['User confirmed','用户确认'],literature:['Literature finding','文献结论'],hypothesis:['Model hypothesis','模型假设'],simulated:['Simulated data','模拟数据']};
function Sources({item}:{item:ProjectMemoryItem}) {
  const {t}=useTranslation();
  return <details><summary>{t('Sources','来源')}</summary>{item.sourceRefs.map((source,i)=><div className="memory-source" key={i}>
    <span>{source.title || (source.kind==='assistant'?t('Model answer','模型回答'):source.kind==='researcher-correction'?t('Researcher correction','人工修正'):t('Original material','原始材料'))}{source.pageNumber?` · ${t('Page','页')} ${source.pageNumber}`:''}</span>
    <blockquote>{source.quote}</blockquote>
    {source.url&&/^(\/v2\/|\/api\/|https:\/\/)/.test(source.url)&&<a href={source.url} target="_blank" rel="noreferrer">{t('Open source','查看原文')}</a>}
  </div>)}</details>;
}
export function ProjectMemoryPanel({projectId,editable}:{projectId:string;editable:boolean}) {
  const {t}=useTranslation(),qc=useQueryClient();
  const key=['project-chat-memory',projectId];
  const data=useQuery({queryKey:key,queryFn:()=>researchChatApi.memory(projectId),refetchInterval:5000});
  const [editing,setEditing]=useState<ProjectMemoryItem|null>(null),[content,setContent]=useState(''),[kind,setKind]=useState(''),[status,setStatus]=useState('active'),[reason,setReason]=useState('');
  const [historyId,setHistoryId]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[showInactive,setShowInactive]=useState(false);
  const history=useQuery({queryKey:[...key,'history',historyId],queryFn:()=>researchChatApi.memoryHistory(projectId,historyId),enabled:!!historyId});
  const change=async(item:ProjectMemoryItem,action:string,extra:Record<string,unknown>={})=>{
    setBusy(true);setError('');
    try{await researchChatApi.reviseMemory(projectId,item.memoryId,{expectedVersion:item.version,action,...extra});setEditing(null);await qc.invalidateQueries({queryKey:key});}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };
  return <div className="project-memory-panel">
    <p>{t('Shared by all conversations in this project. Notes are saved automatically; you can correct them here.','本项目所有对话共用。系统自动整理，你可以在这里确认或纠正。')}</p>
    {data.isPending&&<p>{t('Loading memory…','正在读取记忆…')}</p>}
    {(data.isError||error)&&<p role="alert">{error||(data.error as Error)?.message}</p>}
    <label className="memory-show-inactive"><input type="checkbox" checked={showInactive} onChange={e=>setShowInactive(e.target.checked)}/>{t('Show resolved and inactive notes','显示已解决和已停用条目')}</label>
    {data.data?.items.filter(item=>showInactive||item.status==='active').map(item=><article className="memory-card" key={item.id}>
      <div className="memory-labels"><strong>{t(...categories[item.category])}</strong><span className={`memory-type type-${item.evidenceType}`}>{t(...types[item.evidenceType])}</span><small>v{item.version}{item.status!=='active'?` · ${item.status==='resolved'?t('Resolved','已解决'):t('Inactive','已停用')}`:''}</small></div>
      {editing?.memoryId===item.memoryId?<form onSubmit={e=>{e.preventDefault();void change(editing,'edit',{content,evidenceType:kind,status,reason});}}>
        <label>{t('Note','记忆内容')}<textarea aria-label={t('Memory content','记忆内容')} rows={4} value={content} maxLength={1600} onChange={e=>setContent(e.target.value)} required/></label>
        <label>{t('Information type','信息类型')}<select value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(types).map(([value,label])=><option value={value} key={value}>{t(...label)}</option>)}</select></label>
        <label>{t('Status','状态')}<select value={status} onChange={e=>setStatus(e.target.value)}><option value="active">{t('Active','有效')}</option><option value="resolved">{t('Resolved','已解决')}</option></select></label>
        <label>{t('Correction reason','修正原因')}<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={500}/></label>
        <div className="memory-actions"><button type="button" onClick={()=>setEditing(null)}>{t('Cancel','取消')}</button><button type="submit" disabled={busy||!content.trim()}>{t('Save new version','保存新版本')}</button></div>
      </form>:<p>{item.content}</p>}
      <Sources item={item}/>
      {item.reuse&&item.evidenceType==='user-reported'&&<details><summary>{t('Suggested reusable lesson','拟复用的经验摘要')}</summary><p>{item.reuse.summary}</p><p>{t('Applies when: ','适用条件：')}{item.reuse.applicability.join('；')}</p><p>{t('Does not apply when: ','不适用条件：')}{item.reuse.nonApplicability.join('；')}</p><p>{t('Counterexamples: ','反例：')}{item.reuse.counterexamples.join('；')}</p><p>{t('Confirming this observation will make this summary available to projects in the same Program.','确认该观察后，这段摘要可供同一研究计划下的项目参考。')}</p></details>}
      <div className="memory-actions">
        {editable&&item.evidenceType==='user-reported'&&item.status==='active'&&<button disabled={busy} onClick={()=>void change(item,'confirm')}><Check size={14}/>{t('Confirm','确认')}</button>}
        {editable&&<button disabled={busy} onClick={()=>{setEditing(item);setContent(item.content);setKind(item.evidenceType);setStatus(item.status==='resolved'?'resolved':'active');setReason('');}}><Pencil size={14}/>{t('Correct','纠正')}</button>}
        {editable&&item.status!=='retracted'&&<button disabled={busy} onClick={()=>void change(item,'retract')}><Archive size={14}/>{t('Deactivate','停用')}</button>}
        <button onClick={()=>setHistoryId(historyId===item.memoryId?'':item.memoryId)}><History size={14}/>{t('Versions','版本')}</button>
      </div>
      {historyId===item.memoryId&&<div className="memory-versions">{history.isPending&&<p>{t('Loading…','读取中…')}</p>}{history.isError&&<p role="alert">{(history.error as Error).message}</p>}{history.data?.versions.map(v=><section key={v.id}><strong>v{v.version} · {t(...types[v.evidenceType])}</strong><small>{new Date(v.createdAt).toLocaleString()} · {v.createdBy==='model'?t('ChemMind','ChemMind'):t('Researcher','研究人员')}</small><p>{v.content}</p><p>{v.reason}</p><Sources item={v}/></section>)}</div>}
    </article>)}
    {data.data&&!data.data.items.length&&<p>{t('Project goals, constraints and findings will appear as you discuss your research.','开始讨论研究目标、约束或实验结果后，项目记忆会自动出现在这里。')}</p>}
    {!!data.data?.experiences.length&&<details className="program-memory"><summary>{t('Reusable program experience','研究计划的可复用经验')}</summary>{data.data.experiences.map(e=><article className="memory-card" key={e.id}><p>{e.summary}</p>{e.available===false&&<p role="status">{t("Source unavailable or changed; this lesson is excluded from current chat context.","来源已不可用或发生变化，这条经验不会用于当前对话。")}</p>}<strong>{t('Applies when','适用条件')}</strong><p>{e.applicability.join('；')}</p><strong>{t('Does not apply when','不适用条件')}</strong><p>{e.nonApplicability.join('；')}</p><strong>{t('Counterexamples and limits','反例与限制')}</strong><p>{e.counterexamples.join('；')}</p></article>)}</details>}
  </div>;
}

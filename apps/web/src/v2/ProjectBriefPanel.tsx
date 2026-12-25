import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Pencil,History,Play,MessageSquareText} from 'lucide-react';
import {Link} from 'react-router-dom';
import {researchChatApi,type BriefField} from './research-chat-api';
import {useTranslation} from './localization';

const labels:Record<string,[string,string]>={question:['Research question','研究问题'],objective:['Research goal','研究目标'],objects:['Research objects','研究对象'],conditions:['Existing conditions','已有条件'],background:['Prior work and results','已有基础与结果'],constraints:['Constraints','条件与限制'],successCriteria:['Success criteria','评价标准'],hypotheses:['Hypotheses','研究假设'],researchMode:['Research mode','研究类型']};
export function ProjectBriefPanel({projectId,editable,onStart,onGuide,onOpenResults,onAutomate,taskBusy=false}:{projectId:string;editable:boolean;onStart?:()=>void;onGuide?:()=>void;onOpenResults?:()=>void;onAutomate?:()=>void;taskBusy?:boolean}) {
  const {t}=useTranslation(),qc=useQueryClient();
  const key=['project-intake',projectId];
  const data=useQuery({queryKey:key,queryFn:()=>researchChatApi.brief(projectId),refetchInterval:2000});
  const [edit,setEdit]=useState<{field:string;value:string;basis:BriefField['basis'];version:number}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[historyOpen,setHistoryOpen]=useState(false);
  const history=useQuery({queryKey:[...key,'history'],queryFn:()=>researchChatApi.briefHistory(projectId),enabled:historyOpen});
  const save=async()=>{
    if(!edit)return;setBusy(true);setError('');
    try{await researchChatApi.changeBrief(projectId,{action:'edit',expectedVersion:edit.version,field:edit.field,value:edit.value,basis:edit.basis});setEdit(null);await Promise.all([qc.invalidateQueries({queryKey:key}),qc.invalidateQueries({queryKey:['research-chat',projectId]}),qc.invalidateQueries({queryKey:['research-brief',projectId]}),qc.invalidateQueries({queryKey:['project-chat-memory',projectId]})]);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };
  if(data.isPending)return <p>{t('Loading brief…','正在读取简报…')}</p>;
  if(data.isError)return <p role="alert">{(data.error as Error).message}</p>;
  const brief=data.data;
  return <div className="project-brief-panel">
    <p>{t('Project goals and background, organized from conversations and shared across the project. Missing details can stay unknown.','这里记录研究目标与背景，根据对话自动整理，本项目各会话共用。尚未确定的信息可以先留空。')}</p>
    {onOpenResults&&<div className="brief-output-link"><p>{t('Download a file summarizing the saved research from Outputs.','已有研究内容可在「成果」中整理成文件下载。')}</p><button className="button button-secondary" onClick={onOpenResults}>{t('Open research downloads','前往下载研究汇总')}</button></div>}
    {brief.syncNotice&&<p className="form-boundary">{brief.syncNotice==='active-run'?t('An existing research run uses a fixed brief. Your new draft is preserved here without changing that run.','已有研究任务绑定了固定简报。此处保留新草稿，不改动正在使用的版本。'):t('The formal brief was approved or edited elsewhere. This updated outline is preserved for review.','正式简报已获批准或在其他页面被修改。此处保留更新后的草稿供审阅。')}</p>}
    {error&&<p role="alert">{error}</p>}
    <div className="brief-outline-fields">{Object.entries(labels).map(([field,label])=>{const entry=brief.fields[field];return <section key={field}>
      <div className="brief-field-heading"><strong>{t(...label)}</strong>{entry?.basis==='suggested'&&<small>{t('Suggested','模型建议')}</small>}{editable&&<button type="button" title={t(`Edit ${label[0]}`,`修改${label[1]}`)} aria-label={t(`Edit ${label[0]}`,`修改${label[1]}`)} onClick={()=>setEdit({field,value:entry?.value||'',basis:entry?.basis==='source-backed'?'user-stated':entry?.basis||'user-stated',version:brief.version})}><Pencil size={14}/></button>}</div>
      {edit?.field===field?<form onSubmit={e=>{e.preventDefault();void save();}}>{field==='researchMode'?<select aria-label={t('Field content','字段内容')} value={edit.value} onChange={e=>setEdit({...edit,value:e.target.value,basis:edit.basis==='unknown'&&e.target.value.trim()?'user-stated':edit.basis})}><option value="">{t('Not yet known','待明确')}</option><option value="reaction-optimization">{t('Reaction optimization','反应优化')}</option><option value="reaction-discovery">{t('Reaction discovery','新反应发现')}</option><option value="mechanism">{t('Mechanism','机理研究')}</option></select>:<textarea aria-label={t('Field content','字段内容')} rows={4} maxLength={1800} value={edit.value} onChange={e=>setEdit({...edit,value:e.target.value,basis:edit.basis==='unknown'&&e.target.value.trim()?'user-stated':edit.basis})}/>}
      <select aria-label={t('Information basis','信息依据')} value={edit.basis==='source-backed'?'user-stated':edit.basis} onChange={e=>setEdit({...edit,basis:e.target.value as BriefField['basis']})}><option value="user-stated">{t('Provided by researcher','研究人员提供')}</option>{['hypotheses','researchMode'].includes(field)&&<option value="suggested">{t('Suggested; unverified','建议，待验证')}</option>}<option value="unknown">{t('Not yet known','尚未确定')}</option></select><div className="memory-actions"><button type="button" onClick={()=>setEdit(null)}>{t('Cancel','取消')}</button><button disabled={busy} type="submit">{t('Save','保存')}</button></div></form>:<p className={!entry?.value||entry.basis==='unknown'?'brief-unknown':''}>{!entry?.value||entry.basis==='unknown'?t('Not yet known','待明确'):field==='researchMode'?({ 'reaction-optimization':t('Reaction optimization','反应优化'),'reaction-discovery':t('Reaction discovery','新反应发现'),mechanism:t('Mechanism','机理研究')}[entry.value]||entry.value):entry.value}</p>}
      {!!entry?.sourceRefs.length&&<details><summary>{t('Source','填写依据')}</summary>{entry.sourceRefs.map((s,i)=><blockquote key={i}>{s.quote}{s.url&&/^\/(?:v2\/)?workspace\b/.test(s.url)&&<a href={s.url} target="_blank" rel="noreferrer">{t('Open message','查看消息')}</a>}</blockquote>)}</details>}
    </section>;})}</div>
    <div className="brief-panel-actions">
      {onAutomate&&<button className="button button-primary" disabled={!editable||!brief.canStart||!brief.fields.background||!brief.fields.constraints||busy||!!edit} onClick={onAutomate}><Play size={15}/>{t('Submit brief and start continuous research','提交简报并开始连续研究')}</button>}
      {onStart&&<button className="button button-primary" disabled={!editable||!brief.canStart||busy||taskBusy||!!edit} onClick={onStart}><Play size={15}/>{t('Start literature research','开始文献调研')}</button>}
      {onGuide?<button className="button button-secondary" disabled={!editable||busy} onClick={onGuide}><MessageSquareText size={15}/>{t('Continue setup in chat','在聊天中继续完善')}</button>:<Link to={`/workspace?projectId=${encodeURIComponent(projectId)}`}>{t('Continue in chat','返回聊天继续完善')}</Link>}
      <button className="button button-secondary" onClick={()=>setHistoryOpen(!historyOpen)}><History size={15}/>{t('Brief history','简报历史')}</button>
    </div>
    {historyOpen&&<div className="memory-versions">{history.data?.versions.map(v=><details key={v.version}><summary>v{v.version} · {new Date(v.created_at).toLocaleString()}</summary>{Object.entries(v.fields).map(([f,e])=><p key={f}><strong>{labels[f]?t(...labels[f]):f}：</strong>{e.value||t('Not yet known','待明确')}</p>)}</details>)}{history.isError&&<p role="alert">{(history.error as Error).message}</p>}</div>}
  </div>;
}

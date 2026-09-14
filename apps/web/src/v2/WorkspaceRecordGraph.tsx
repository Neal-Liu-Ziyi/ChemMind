import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useTranslation} from './localization';
type Graph={snapshot:{id:string;current:boolean;createdAt:string};counts:{nodes:number;edges:number};nodes:Array<{entityKey:string;label:string;entityType:string;properties:{recordPurpose?:string}}>;edges:Array<{source:string;target:string;type:string}>;limited:boolean;unavailableSources:Array<{id:string;label:string}>;history:Array<{id:string;createdAt:string;current:boolean}>};
export function WorkspaceRecordGraph({projectId,initialSnapshotId=''}:{projectId:string;initialSnapshotId?:string}){
 const {t}=useTranslation(),[open,setOpen]=useState(false),[text,setText]=useState(''),[search,setSearch]=useState(''),[snapshot,setSnapshot]=useState(initialSnapshotId);
 const data=useQuery({queryKey:['workspace-record-graph',projectId,search,snapshot],enabled:open,retry:false,refetchOnWindowFocus:false,queryFn:async({signal})=>{const params=new URLSearchParams({q:search});if(snapshot)params.set('snapshot',snapshot);const r=await fetch(`/api/projects/${encodeURIComponent(projectId)}/record-graph?${params}`,{signal});if(r.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));const body=await r.json();if(!r.ok)throw new Error(body.error||'Unable to read record graph');return body as Graph;}});
 const labels=new Map(data.data?.nodes.map(n=>[n.entityKey,n.label])||[]);
 const relationships:Record<string,string>={supports:t('Supports','支持'),contradicts:t('Opposes','反对'),mentions:t('Context','背景关联'),'derived-from':t('Derived from','来源于'),produces:t('Recorded product','记录产物'),uses:t('Recorded participant','记录参与物'),'tested-by':t('Linked result','关联结果')};
 return <details style={{overflowWrap:'anywhere'}} onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('Research record relationships','研究记录关系图')}</summary>
  <p>{t('Automatically organized from recorded evidence, hypotheses, reactions and results. This does not approve experiments or establish scientific truth.','根据已记录的依据、假设、反应和结果自动整理，不批准实验，也不自动确认科学结论。')}</p>
  <form onSubmit={e=>{e.preventDefault();setSearch(text.trim());}}><label>{t('Record name or ID','记录名称或编号')}<input value={text} maxLength={2000} onChange={e=>setText(e.target.value)}/></label><button type="submit">{t('Find relationships','查找关系')}</button></form>
  <button type="button" disabled={data.isFetching} onClick={()=>{if(snapshot)setSnapshot('');else void data.refetch();}}>{t('Refresh current graph','刷新当前关系图')}</button>
  {data.isFetching&&<p role="status">{t('Checking records and sources…','正在核对记录与来源……')}</p>}
  {data.isError&&<p role="alert">{data.error.message}</p>}
  {data.data&&!data.isFetching&&!data.isError&&<>
   <p role="status">{data.data.snapshot.current?t('Current record snapshot','当前记录快照'):t('Historical snapshot; not current evidence','历史快照，不能作为当前依据')} · {data.data.counts.nodes} {t('records','条记录')} · {data.data.counts.edges} {t('relationships','条关系')}</p>
   <label>{t('Snapshot history','快照历史')}<select value={snapshot} onChange={e=>setSnapshot(e.target.value)}><option value="">{t('Current records','当前记录')}</option>{snapshot&&!data.data.history.some(h=>h.id===snapshot)&&<option value={snapshot}>{t('Referenced snapshot','所引用的快照')} · {new Date(data.data.snapshot.createdAt).toLocaleString()}</option>}{data.data.history.map(h=><option key={h.id} value={h.id}>{new Date(h.createdAt).toLocaleString()} · {h.id.slice(-8)}</option>)}</select></label>
   {!!data.data.unavailableSources.length&&<p>{t('Unavailable sources excluded from this snapshot','此快照已排除的失效来源')}：{data.data.unavailableSources.map(s=>s.label).join('；')}</p>}
   {!data.data.nodes.length?<p>{t('No matching records in this view.','此视图没有匹配的记录。')}</p>:<ul>{data.data.nodes.map(n=><li key={n.entityKey}>{n.label}{n.properties.recordPurpose==='planned-target'&&<> · {t('Target only; no observed outcome','仅为目标，尚无实测结果')}</>}</li>)}</ul>}
   {!!data.data.edges.length&&<ul aria-label={t('Recorded relationships','已记录关系')}>{data.data.edges.map((e,i)=><li key={i}>{labels.get(e.source)||e.source} → {relationships[e.type]||e.type} → {labels.get(e.target)||e.target}</li>)}</ul>}
   {data.data.limited&&<p>{t('This is a filtered or bounded view; it does not show every record and relationship.','当前为筛选或限量视图，未展示全部记录与关系。')}</p>}
  </>}
 </details>;
}

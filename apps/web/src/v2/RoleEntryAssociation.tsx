import {useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useTranslation} from './localization';
type Entry={entryId:string;entryHash:string;snapshot:{fields:{raw:string;header?:string}[];evidence:{quote:string;pages:number[]}[]}};
type Receipt={version:number;reason:string;binding:null|{entry:{id:string}};current?:boolean};
type State={canAssign:boolean;roleReviewId:string|null;candidates:Entry[];omitted:number;latest:Receipt|null;history:Receipt[]};
export function RoleEntryAssociation({base,draftId,roleId,reviewVersion,editable}:{base:string;draftId:string;roleId:string;reviewVersion:number;editable:boolean}){
 const {t}=useTranslation(),[open,setOpen]=useState(false),[selection,setSelection]=useState<string|null>(null),[reason,setReason]=useState(''),[confirmation,setConfirmation]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState(''),attempt=useRef<{key:string;id:string}|null>(null);
 const url=`${base}/${encodeURIComponent(draftId)}/roles/${encodeURIComponent(roleId)}/entry-association`;
 const request=async(input?:unknown,signal?:AbortSignal)=>{const r=await fetch(url,{method:input?'POST':'GET',headers:input?{'Content-Type':'application/json'}:undefined,body:input?JSON.stringify(input):undefined,signal});if(r.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));const body=await r.json();if(!r.ok)throw new Error(body.error||'Request failed');return body;};
 const data=useQuery<State>({queryKey:['role-entry',url,reviewVersion],enabled:open,queryFn:({signal})=>request(undefined,signal),retry:false,refetchOnWindowFocus:false});
 const state=data.data,selected=selection??state?.latest?.binding?.entry.id??'',candidate=state?.candidates.find(c=>c.entryId===selected);
 const confirmationKey=JSON.stringify([state?.roleReviewId,state?.latest?.version||0,selected,candidate?.entryHash,reason]),confirmed=confirmation===confirmationKey;
 const setConfirmed=(value:boolean)=>setConfirmation(value?confirmationKey:'');
 const refresh=async()=>{setConfirmed(false);await data.refetch();};
 const save=async(clear=false)=>{
  if(!state)return;setSaving(true);setError('');const payload={expectedVersion:state.latest?.version||0,expectedRoleReviewId:state.roleReviewId,entryId:clear?null:selected,expectedEntryHash:clear?null:candidate?.entryHash,confirmed,reason},key=JSON.stringify(payload);
  if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
  try{await request({...payload,requestId:attempt.current.id});attempt.current=null;setSelection(null);setReason('');}catch(e){setError((e as Error).message);}finally{setSaving(false);await refresh();}
 };
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('Link to a literature experiment entry','关联文献实验条目')}</summary>
  <p>{t('This links a source interpretation to a literature entry. It does not create a project experiment or confirm a chemical identity.','此处关联文献中的用途表述和实验条目，不创建项目实验，也不确认化学身份。')}</p>
  {(error||data.isError)&&<p role="alert">{error||data.error?.message}</p>}
  {data.isPending&&<p>{t('Loading entries…','正在读取条目……')}</p>}
  {state&&<>
   {!state.canAssign&&<p>{t('First save a reviewed role interpretation with current sources.','请先保存来源仍有效的用途核对结果。')}</p>}
   {state.latest?.binding&&<p>{state.latest.current?t('Current association','当前关联'):t('Historical association; review or source changed','历史关联：审阅或来源已变化')} · {state.latest.binding.entry.id}</p>}
   <fieldset disabled={!editable||saving||data.isFetching||data.isError}>
    <label>{t('Literature entry','文献实验条目')}<select aria-label={t('Literature entry','文献实验条目')} disabled={!state.canAssign} value={selected} onChange={e=>{setSelection(e.target.value);setConfirmed(false);}}><option value="">{t('Choose an entry','请选择条目')}</option>{state.candidates.map(c=><option key={c.entryId} value={c.entryId}>{c.entryId} · {c.snapshot.fields.slice(0,4).map(f=>`${f.header||''} ${f.raw}`).join('；')}</option>)}</select></label>
    {candidate&&<div>{candidate.snapshot.evidence.map((e,i)=><div key={i}><p>{t('Original pages','原文页')} {e.pages.join(', ')}</p><blockquote style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:240,overflow:'auto'}}>{e.quote}</blockquote></div>)}</div>}
    {!!state.omitted&&<p>{t(`${state.omitted} additional entries are outside this view.`,`另有 ${state.omitted} 个条目未纳入此视图。`)}</p>}
    <label>{t('Association reason','关联理由')}<textarea aria-label={t('Association reason','关联理由')} value={reason} maxLength={2000} onChange={e=>{setReason(e.target.value);setConfirmed(false);}}/></label>
    <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{t('I checked both original passages and confirm this association change.','我已核对两处原文，确认本次关联变更。')}</label>
    <button type="button" disabled={!state.canAssign||!candidate||!confirmed||!reason.trim()} onClick={()=>void save()}>{t('Save entry association','保存条目关联')}</button>
    <button type="button" disabled={!state.latest?.binding||!confirmed||!reason.trim()} onClick={()=>void save(true)}>{t('Remove association','撤回关联')}</button>
    <button type="button" onClick={()=>void refresh()}>{t('Refresh entry versions','刷新条目版本')}</button>
   </fieldset>
   <details><summary>{t('Association history','关联历史')}</summary>{state.history.map(h=><p key={h.version}>v{h.version} · {h.binding?t('Linked','已关联'):t('Removed','已撤回')}：{h.reason}</p>)}</details>
  </>}
 </details>;
}

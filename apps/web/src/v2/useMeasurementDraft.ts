import {useEffect,useRef,useState} from 'react';
type Stored<T>={version:number;data:T|null;editable:boolean};
export function useMeasurementDraft<T>({projectId,draftKey,enabled,value,onRestore}:{projectId:string;draftKey:string;enabled:boolean;value:T|null;onRestore:(value:T|null)=>void}){
 const [ready,setReady]=useState(!enabled),[status,setStatus]=useState('loading'),[error,setError]=useState('');
 const state=useRef({version:0,baseline:'null',loaded:false,failed:false,editable:true,pending:null as {encoded:string;requestId:string}|null});
 const current=useRef(value),restore=useRef(onRestore),active=useRef(true),flight=useRef<Promise<void>|null>(null);current.current=value;restore.current=onRestore;
 const url=`/api/projects/${encodeURIComponent(projectId)}/measurement-drafts/${encodeURIComponent(draftKey)}`;
 const request=async(options?:RequestInit)=>{const response=await fetch(url,options);if(response.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));const result=await response.json();if(!response.ok)throw new Error(result.error||'Draft save failed');return result as Stored<T>;};
 const persist=async(keepalive=false):Promise<void>=>{
  if(flight.current){await flight.current;if(!state.current.failed)return persist(keepalive);return;}
  const s=state.current,encoded=JSON.stringify(current.current);
  if(!s.loaded||!s.editable||s.failed||encoded===s.baseline)return;
  if(s.pending?.encoded!==encoded)s.pending={encoded,requestId:crypto.randomUUID()};
  const body=JSON.stringify({expectedVersion:s.version,requestId:s.pending.requestId,data:JSON.parse(encoded)});
  if(active.current)setStatus('saving');
  const work=(async()=>{try{
   const saved=await request({method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:keepalive&&new TextEncoder().encode(body).length<60000});
   s.version=saved.version;s.baseline=encoded;s.pending=null;if(active.current){setStatus(JSON.stringify(current.current)===encoded?(encoded==='null'?'empty':'saved'):'pending');setError('');}
  }catch(e){s.failed=true;if(active.current){setError((e as Error).message);setStatus('error');}}})();
  flight.current=work;await work;flight.current=null;
 };
 const load=async()=>{try{const saved=await request();state.current={version:saved.version||0,baseline:JSON.stringify(saved.data??null),loaded:true,failed:false,editable:saved.editable!==false,pending:null};restore.current(saved.data??null);setReady(true);setStatus(saved.data?'restored':'empty');setError('');}catch(e){setError((e as Error).message);setStatus('error');}};
 useEffect(()=>{
  if(!enabled)return;active.current=true;void load();
  const leave=()=>{void persist(true);};
  const preventLoss=(event:BeforeUnloadEvent)=>{if(state.current.loaded&&JSON.stringify(current.current)!==state.current.baseline){event.preventDefault();event.returnValue='';}};
  window.addEventListener('pagehide',leave);window.addEventListener('beforeunload',preventLoss);
  return()=>{active.current=false;window.removeEventListener('pagehide',leave);window.removeEventListener('beforeunload',preventLoss);void persist();};
 },[url,enabled]);
 const encoded=JSON.stringify(value);
 useEffect(()=>{if(!enabled||!ready||!state.current.loaded||state.current.failed||encoded===state.current.baseline)return;setStatus('pending');const timer=setTimeout(()=>void persist(),700);return()=>clearTimeout(timer);},[encoded,ready,enabled]);
 return {ready,status,error,retry:async()=>{if(!state.current.loaded){await load();return;}state.current.failed=false;setError('');await persist();},loadLatest:async()=>{if(flight.current)await flight.current;await load();},flush:async()=>{await persist();if(state.current.failed)throw new Error('草稿尚未保存，请先处理草稿保存提示。');}};
}

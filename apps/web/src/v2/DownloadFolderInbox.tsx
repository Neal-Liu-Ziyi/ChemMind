import {useEffect,useRef,useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {FolderOpen,Pause,Play} from 'lucide-react';
import {useTranslation} from './localization';
import {useAuth} from './AuthGate';
import {inboxEligible,inboxSignature,observeInboxFile,type InboxObservation} from './download-inbox-state';

interface DirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission(options:{mode:'read'}):Promise<PermissionState>;
  requestPermission(options:{mode:'read'}):Promise<PermissionState>;
}
interface FolderSetting {handle:DirectoryHandle;baseline:string[];finished:string[];enabled:boolean}
interface ImportResult {state:'imported'|'needs-match'|'waiting'|'failed';documentId?:string;documentStatus?:string;preview?:string;matchingTaskIds?:string[];reused?:boolean}
interface InboxItem {signature:string;file:File;state:string;message?:string;result?:ImportResult;selection?:string}
interface Task {id:string;state:string;candidate:{title:string}}

async function settingStore(key:string,value?:FolderSetting|null):Promise<FolderSetting|null>{
  return new Promise((resolve,reject)=>{
    const opened=indexedDB.open('auto-r-download-inbox',1);
    opened.onupgradeneeded=()=>opened.result.createObjectStore('folders');
    opened.onerror=()=>reject(opened.error);
    opened.onsuccess=()=>{
      const db=opened.result,transaction=db.transaction('folders',value===undefined?'readonly':'readwrite'),store=transaction.objectStore('folders');
      const operation=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key);
      transaction.oncomplete=()=>{db.close();resolve(value===undefined?operation.result||null:value||null);};
      transaction.onerror=()=>{db.close();reject(transaction.error);};
      transaction.onabort=()=>{db.close();reject(transaction.error);};
    };
  });
}
async function folderFiles(handle:DirectoryHandle){
  const files:File[]=[];
  for await(const entry of handle.values()){
    if(entry.kind==='file'&&/\.pdf$/i.test(entry.name))try{files.push(await (entry as FileSystemFileHandle).getFile());}catch{/* A changing file is checked on the next pass. */}
    if(files.length>1000)throw new Error('这个文件夹包含超过 1000 个 PDF，请选择一个专门用于本项目的下载文件夹。');
  }
  return files;
}

export function DownloadFolderInbox({projectId,editable,tasks,onAttentionChange}:{projectId:string;editable:boolean;tasks:Task[];onAttentionChange?:(count:number)=>void}) {
  const {t}=useTranslation(),{username}=useAuth(),client=useQueryClient();
  const key=`${username}:${projectId}`;
  const [setting,setSetting]=useState<FolderSetting|null>(null),[items,setItems]=useState<InboxItem[]>([]),[error,setError]=useState(''),[permission,setPermission]=useState(false),[busy,setBusy]=useState(false),[batchBusy,setBatchBusy]=useState(false);
  const settingRef=useRef<FolderSetting|null>(null),itemsRef=useRef<InboxItem[]>([]),observations=useRef(new Map<string,InboxObservation>()),active=useRef(false),mounted=useRef(true),abort=useRef<AbortController|null>(null);
  useEffect(()=>{onAttentionChange?.(items.filter(item=>['needs-match','failed'].includes(item.state)).length+(error?1:0)+(setting&&!permission?1:0));},[items,error,setting,permission,onAttentionChange]);
  const picker=(window as unknown as {showDirectoryPicker?:(options:{mode:'read';id:string;startIn:'downloads'})=>Promise<DirectoryHandle>}).showDirectoryPicker;
  const updateItems=(next:InboxItem[])=>{itemsRef.current=next;if(mounted.current)setItems([...next]);};
  const save=async(next:FolderSetting|null)=>{settingRef.current=next;if(mounted.current)setSetting(next);await settingStore(key,next);};
  useEffect(()=>{
    mounted.current=true;let cancelled=false;
    void settingStore(key).then(async saved=>{if(cancelled)return;settingRef.current=saved;setSetting(saved);if(saved)setPermission(await saved.handle.queryPermission({mode:'read'})==='granted');}).catch(()=>{if(!cancelled)setError(t('Could not restore the folder. Select it again.','无法恢复文件夹，请重新选择。'));});
    return ()=>{cancelled=true;mounted.current=false;abort.current?.abort();};
  },[key]);
  const refresh=()=>Promise.all([client.invalidateQueries({queryKey:['literature-acquisitions',projectId]}),client.invalidateQueries({queryKey:['project-literature',projectId]}),client.invalidateQueries({queryKey:['document-structures',projectId]}),client.invalidateQueries({queryKey:['answer-literature',projectId]})]);
  const importFile=async(item:InboxItem,selection?:string)=>{
    updateItems(itemsRef.current.map(row=>row.signature===item.signature?{...row,state:'importing',message:undefined}:row));
    const controller=new AbortController();abort.current=controller;
    try{
      const params=new URLSearchParams({filename:item.file.name,...(selection==='standalone'?{standalone:'true'}:selection?{taskId:selection}:{})});
      const response=await fetch(`/api/projects/${encodeURIComponent(projectId)}/literature-acquisitions/download-inbox?${params}`,{method:'POST',headers:{'Content-Type':'application/pdf'},body:item.file,signal:controller.signal});
      const result=await response.json();
      if(!response.ok){if(response.status===401){window.dispatchEvent(new Event('auto-r:auth-required'));throw new Error(t('Sign in again to resume import.','请登录后继续自动导入。'));}throw new Error(result.error||t('Import failed','导入失败'));}
      if(!mounted.current)return;
      updateItems(itemsRef.current.map(row=>row.signature===item.signature?{...row,state:result.state,result}:row));
      if(result.state==='imported'&&settingRef.current){await save({...settingRef.current,finished:[...new Set([...settingRef.current.finished,item.signature])].slice(-3000)});await refresh();}
    }catch(cause){if(!mounted.current)return;updateItems(itemsRef.current.map(row=>row.signature===item.signature?{...row,state:'failed',message:(cause as Error).message}:row));}
    finally{abort.current=null;}
  };
  const importAllStandalone=async()=>{
    if(batchBusy||!editable)return;
    setBatchBusy(true);
    active.current=true;
    try{
      const pending=itemsRef.current.filter(item=>item.state==='needs-match');
      for(const item of pending){
        if(!mounted.current)break;
        await importFile(item,'standalone');
      }
    }finally{active.current=false;setBatchBusy(false);}
  };
  const scan=async()=>{
    const current=settingRef.current;if(active.current||!current?.enabled||!permission||!editable||!mounted.current)return;
    active.current=true;
    try{
      if(await current.handle.queryPermission({mode:'read'})!=='granted'){setPermission(false);return;}
      const files=await folderFiles(current.handle),baseline=new Set(current.baseline),finished=new Set(current.finished);
      for(const file of files){
        if(!mounted.current||settingRef.current?.handle!==current.handle||!settingRef.current?.enabled)break;
        const observation=observeInboxFile(file,observations.current.get(file.name),Date.now());observations.current.set(file.name,observation);
        if(file.size>25*1024*1024&&!baseline.has(observation.signature)&&!finished.has(observation.signature)){
          if(!itemsRef.current.some(row=>row.signature===observation.signature))updateItems([...itemsRef.current,{signature:observation.signature,file,state:'failed',message:t('This PDF exceeds the 25 MB import limit.','这个 PDF 超过 25 MB 导入上限。')}].slice(-100));
          continue;
        }
        if(!inboxEligible(file,baseline,finished))continue;
        const prior=itemsRef.current.find(row=>row.signature===observation.signature);
        if(prior&&!['stabilizing','waiting'].includes(prior.state))continue;
        const item:InboxItem={signature:observation.signature,file,state:'stabilizing'};
        if(!prior)updateItems([...itemsRef.current.filter(row=>row.file.name!==file.name),item].slice(-100));
        if(observation.stable){
          const end=await file.slice(Math.max(0,file.size-2048)).text();
          if(end.includes('%%EOF'))await importFile(item);
        }
      }
    }catch(cause){if(mounted.current)setError((cause as Error).message);}finally{active.current=false;}
  };
  useEffect(()=>{const timer=setInterval(()=>void scan(),4000);return ()=>clearInterval(timer);},[permission,editable,key]);
  const choose=async()=>{
    if(!picker)return;setError('');setBusy(true);
    try{
      const handle=await picker.call(window,{mode:'read',id:'auto-r-papers',startIn:'downloads'});
      const files=await folderFiles(handle);
      await save({handle,baseline:files.map(inboxSignature),finished:[],enabled:true});setPermission(true);observations.current.clear();updateItems([]);
    }catch(cause){if((cause as Error).name!=='AbortError')setError((cause as Error).message);}finally{setBusy(false);}
  };
  const toggle=async()=>{if(!settingRef.current)return;setError('');try{
    if(!permission){const allowed=await settingRef.current.handle.requestPermission({mode:'read'})==='granted';setPermission(allowed);if(!allowed)return;}
    await save({...settingRef.current,enabled:!settingRef.current.enabled||!permission});
  }catch(cause){setError((cause as Error).message);}};
  if(!picker)return <p className="acquisition-explanation">{t('Automatic folder import is available in Chrome or Edge on HTTPS or localhost. You can still upload PDFs below.','文件夹自动导入可在 Chrome 或 Edge 的 HTTPS／本地页面中使用。当前浏览器仍可使用下方 PDF 上传。')}</p>;
  return <section className="download-folder-inbox" aria-label={t('Download folder inbox','下载文件夹自动导入')}>
    <strong><FolderOpen size={16}/> {t('Save a PDF → import automatically','保存 PDF → 自动导入')}</strong>
    <p>{t('Save browser downloads in this folder and keep the literature page open. Import continues when these settings are collapsed. Existing files are skipped initially.','将浏览器下载保存到这个文件夹，并保持文献页面打开。收起文件夹设置后仍会自动导入。初次选择时跳过文件夹内原有文件。')}</p>
    <div className="acquisition-actions"><button disabled={!editable||busy||active.current} onClick={()=>void choose()}><FolderOpen size={15}/>{setting?t('Change folder','更换文件夹'):t('Choose download folder','选择下载文件夹')}</button>
      {setting&&<><span>{setting.handle.name} · {!permission?t('Folder permission needed','需要授权文件夹'):setting.enabled?t('Auto import on','自动导入已开启'):t('Paused','已暂停')}</span><button disabled={busy} onClick={()=>void toggle()}>{permission&&setting.enabled?<Pause size={15}/>:<Play size={15}/>} {permission&&setting.enabled?t('Pause','暂停'):t('Enable','开启')}</button><button disabled={busy||active.current} onClick={()=>void save(null).then(()=>{setPermission(false);updateItems([]);}).catch(cause=>setError(cause.message))}>{t('Disconnect folder','取消关联')}</button></>}
    </div>
    {setting&&setting.baseline.length>0&&<button disabled={!editable||busy||active.current} onClick={()=>void save({...setting,baseline:[]}).catch(cause=>setError(cause.message))}>{t(`Also check ${setting.baseline.length} existing PDFs`,`也检查原有的 ${setting.baseline.length} 个 PDF`)}</button>}
    {error&&<p role="alert">{error}</p>}
    {items.some(item=>item.state==='needs-match')&&<button disabled={!editable||batchBusy} onClick={()=>void importAllStandalone()}>{batchBusy?t('Importing all…','正在批量导入…'):t('Import all as separate papers','全部作为独立文献导入')}</button>}
    {items.length>0&&<div className="download-inbox-items">{items.slice().reverse().map(item=><article key={item.signature}>
      <strong>{item.file.name}</strong><p>{({stabilizing:t('Waiting for download to finish…','等待下载完成…'),importing:t('Checking and importing…','正在核对并导入…'),imported:t('Imported','已导入'),waiting:t('Another import is in progress; checking again shortly','该论文正在处理，稍后自动检查'),failed:t('Import unsuccessful; retry or upload manually','导入未成功，可重试或手动上传'), 'needs-match':t('Choose which paper this file belongs to','请确认这个文件对应哪篇论文')} as Record<string,string>)[item.state]}{item.result?.documentStatus==='ocr-required'&&t(' · OCR required',' · 需要 OCR')}{item.message&&` · ${item.message}`}</p>
      {item.result?.documentId&&<a href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(item.result.documentId)}/file`} target="_blank" rel="noreferrer">{t('Open PDF','查看 PDF')}</a>}
      {item.state==='needs-match'&&<><details><summary>{t('PDF first-page text','PDF 首页文字')}</summary><p>{item.result?.preview}</p></details><select aria-label={`${t('Matching paper','对应论文')} ${item.file.name}`} value={item.selection||''} onChange={e=>updateItems(itemsRef.current.map(row=>row.signature===item.signature?{...row,selection:e.target.value}:row))}><option value="">{t('Select a paper','选择对应论文')}</option>{tasks.filter(task=>task.state!=='ready').map(task=><option key={task.id} value={task.id}>{task.candidate.title}</option>)}<option value="standalone">{t('Import as a separate project paper','作为独立文献导入项目')}</option></select><button disabled={!item.selection||!editable} onClick={()=>void importFile(item,item.selection)}>{t('Confirm and import','确认并导入')}</button></>}
      {item.state==='failed'&&<button disabled={!editable||active.current||item.file.size>25*1024*1024} onClick={()=>{active.current=true;void importFile(item).finally(()=>{active.current=false;});}}>{t('Retry import','重试导入')}</button>}
    </article>)}</div>}
  </section>;
}

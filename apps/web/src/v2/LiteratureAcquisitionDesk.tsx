import {useState,type ReactNode} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Download,Globe,Upload,Check,LoaderCircle} from 'lucide-react';
import {useTranslation} from './localization';
import './literature-acquisition.css';
import {DownloadFolderInbox} from './DownloadFolderInbox';

interface AcquisitionTask {
  id:string;state:string;reason:string;document_id:string|null;document_status:string|null;retry_after:string;
  candidate:{title:string;doi?:string;screeningReason?:string;screening?:{reason?:string};scholar?:{clusterId?:string}};
  links:string[];events:Array<{state:string;reason:string;at:string;url?:string}>;
}
async function request<T>(url:string,init?:RequestInit):Promise<T>{const response=await fetch(url,init);const data=await response.json();if(!response.ok)throw new Error(data.error||'操作失败');return data;}

export function LiteratureAcquisitionDesk({projectId,editable=true,onContinue,continueDisabled=false,compact=false,leadingActions}:{projectId:string;editable?:boolean;onContinue?:()=>void;continueDisabled?:boolean;compact?:boolean;leadingActions?:ReactNode}) {
  const {t}=useTranslation();const client=useQueryClient();const [busy,setBusy]=useState<string|null>(null),[error,setError]=useState(''),[filter,setFilter]=useState('pending');
  const [confirmed,setConfirmed]=useState<Record<string,boolean>>({});
  const [folderOpen,setFolderOpen]=useState(false),[queueOpen,setQueueOpen]=useState(false),[folderAttention,setFolderAttention]=useState(0);
  const base=`/api/projects/${encodeURIComponent(projectId)}/literature-acquisitions`;
  const result=useQuery({queryKey:['literature-acquisitions',projectId],queryFn:()=>request<{tasks:AcquisitionTask[]}>(base),refetchInterval:3000});
  const tasks=result.data?.tasks||[],pending=tasks.filter(task=>task.state!=='ready'),ready=tasks.filter(task=>task.state==='ready');
  const labels:Record<string,string>={
    'browser-queued':t('Browser queued','等待浏览器获取'),'browser-running':t('Browser acquiring','浏览器获取中'),
    'manual-needed':t('Researcher download needed','需要研究人员下载'),'importing':t('Importing','正在核对并导入'),'ready':t('Imported','已导入'),
  };
  const reasons:Record<string,string>={
    'research-round-ended':t('Research round ended; available for researcher download','本轮已结束，保留人工下载入口'),
    'full-text-not-found':t('No full-text link found automatically','自动获取未找到全文入口'),
    'access-denied':t('Automatic request was denied','自动下载请求被网站拒绝'),
    'browser-access-denied':t('Website denied browser access','网站拒绝浏览器访问'),
    'browser-login-or-challenge':t('Website requires login or verification','网页需要登录或人工验证'),
    'browser-unavailable':t('Browser is not installed on this server; use the links below','当前服务器未配置浏览器，可使用下方链接下载'),
    'browser-no-full-text':t('No downloadable PDF found in the visited pages','已访问页面中未找到可下载 PDF'),
    'source-mismatch':t('PDF identity needs verification','需要核对 PDF 是否对应这篇论文'),
    'rate-limited':t('Website rate limit; waiting before retry','网站限制访问频率，冷却后再尝试'),
    'browser-failed':t('Browser attempt did not complete','浏览器获取未完成'),
    'browser-download-failed':t('Browser download was unsuccessful','浏览器下载文件未成功'),
    'imported':t('File imported; reading is tracked separately','文件已导入，阅读状态另行记录'),
    'pdf-parsing-failed':t('PDF parsing failed; check the file and upload again','PDF 解析失败，请核对文件后重新上传'),
    'import-failed':t('Import failed; please retry with a valid PDF','导入失败，请用有效 PDF 重试'),
    'import-interrupted':t('Import was interrupted; upload again','导入中断，请重新上传'),
    'researcher-download':t('Assigned to researcher download','已转为人工下载'),
    'researcher-retry':t('Browser retry requested','已安排浏览器重试'),
    'browser-opening':t('Opening paper page','正在打开论文页面'),'browser-started':t('Started isolated browser','已启动独立浏览器'),
  };
  const act=async(id:string,work:()=>Promise<unknown>)=>{
    setBusy(id);setError('');try{await work();await Promise.all([
      client.invalidateQueries({queryKey:['literature-acquisitions',projectId]}),client.invalidateQueries({queryKey:['project-literature',projectId]}),client.invalidateQueries({queryKey:['document-structures',projectId]}),client.invalidateQueries({queryKey:['answer-literature',projectId]}),
    ]);}catch(cause){setError((cause as Error).message);}finally{setBusy(null);}
  };
  return <section className={compact?'literature-acquisition-desk literature-tools-compact':'workspace-section literature-acquisition-desk'} aria-label={t('Literature import tools','文献导入工具')}>
    {compact&&<div className="acquisition-actions">{leadingActions}<button aria-expanded={folderOpen} onClick={()=>setFolderOpen(!folderOpen)}>{t('Download folder','下载文件夹')}{folderAttention>0&&` · ${folderAttention} ${t('need attention','项待处理')}`}</button><button aria-expanded={queueOpen} onClick={()=>setQueueOpen(!queueOpen)}>{t(`Papers to acquire (${pending.length})`,`待获取文献（${pending.length}）`)}</button></div>}
    <div hidden={compact&&!queueOpen}>
    <header><div><h2>{t('Full-text acquisition','全文获取')}</h2><p>{t('Automatic retrieval → Browser retrieval → Researcher download and import','自动获取 → 浏览器获取 → 研究人员下载并导入')}</p></div><span>{t(`${pending.length} pending · ${ready.length} imported`,`${pending.length} 篇待处理 · ${ready.length} 篇已导入`)}</span></header>
    <p className="acquisition-explanation">{t('Selected papers move here when automatic retrieval fails. This queue continues independently. Imported files can support the next research request; previous answers and reading counts remain historical records.','已选论文自动获取失败后会转入本队列，独立继续处理。导入的全文可供后续调研使用；此前回答和已读页数保留当时的记录。')}</p>
    </div>
    <div hidden={compact&&!folderOpen}><DownloadFolderInbox key={`folder-${projectId}`} projectId={projectId} editable={editable} tasks={tasks} onAttentionChange={setFolderAttention}/></div>
    <div hidden={compact&&!queueOpen}>
    <div className="acquisition-actions">
      <button disabled={!editable||!!busy} onClick={()=>void act('recover',()=>request(`${base}/recover`,{method:'POST'}))}>{t('Add previous failed papers','接续历史获取失败的论文')}</button>
      <a href={`${base}/export`} download><Download size={15}/>{t('Export download list','导出下载清单')}</a>
      {onContinue&&ready.length>0&&<button disabled={!editable||!!busy||continueDisabled} onClick={onContinue}>{t('Continue research with imported papers','使用已导入全文继续调研')}</button>}
    </div>
    {(error||result.isError)&&<p role="alert">{error||(result.error as Error).message}</p>}
    <label className="acquisition-filter">{t('Show','显示')} <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="pending">{t('Pending','待处理')}</option><option value="ready">{t('Imported','已导入')}</option><option value="all">{t('All','全部')}</option></select></label>
    {!tasks.length&&<p>{result.isLoading?t('Loading…','正在读取…'):t('No queued papers yet. New automatic failures will appear here, or add previous failed papers above.','暂无待接续论文。新的自动获取失败会出现在这里，也可通过上方按钮接续历史失败记录。')}</p>}
    <div className="acquisition-task-list">{tasks.filter(task=>filter==='all'||(filter==='ready'?task.state==='ready':task.state!=='ready')).map(task=>{
      const active=['browser-running','importing'].includes(task.state),cooling=Date.parse(task.retry_after)>Date.now();
      const safeLinks=task.links.filter(url=>/^https:\/\//i.test(url));
      return <article key={task.id}>
        <div className="acquisition-task-heading"><strong>{task.candidate.title}</strong><span>{active?<LoaderCircle size={15}/>:task.state==='ready'?<Check size={15}/>:<Globe size={15}/>} {labels[task.state]||task.state}</span></div>
        {task.candidate.doi&&<small>DOI: {task.candidate.doi}</small>}
        <p>{reasons[task.reason]||t('Automatic retrieval was unsuccessful; trying the next available route.','自动获取未成功，正按可用路径接续处理。')}{task.document_status==='ocr-required'&&t(' · OCR is required before reading.',' · 需要 OCR 后才能阅读。')}{cooling&&` · ${t('Retry after','可重试时间')} ${new Date(task.retry_after).toLocaleString()}`}</p>
        {(task.candidate.screeningReason||task.candidate.screening?.reason)&&<small>{task.candidate.screeningReason||task.candidate.screening?.reason}</small>}
        <div className="acquisition-actions">{safeLinks.slice(0,5).map((url,i)=><a key={url} href={url} target="_blank" rel="noreferrer">{t('Source','来源')} {i+1} · {new URL(url).hostname}</a>)}
          <a href={`https://scholar.google.com/scholar?q=${encodeURIComponent(task.candidate.title)}`} target="_blank" rel="noreferrer">Google Scholar</a>
          {task.candidate.scholar?.clusterId&&<a href={`https://scholar.google.com/scholar?cluster=${encodeURIComponent(task.candidate.scholar.clusterId)}`} target="_blank" rel="noreferrer">{t('All versions','所有版本')}</a>}
          {task.document_id&&<a href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(task.document_id)}/file`} target="_blank" rel="noreferrer">{t('Open imported PDF','查看已导入 PDF')}</a>}
        </div>
        {task.state!=='ready'&&<div className="acquisition-upload">
          <div className="acquisition-actions"><button disabled={!editable||!!busy||active||cooling||task.state==='browser-queued'} onClick={()=>void act(task.id,()=>request(`${base}/${task.id}/browser`,{method:'POST'}))}>{t('Retry in browser','浏览器重试')}</button>
            <button disabled={!editable||!!busy||active||task.state==='manual-needed'} onClick={()=>void act(task.id,()=>request(`${base}/${task.id}/manual`,{method:'POST'}))}>{t('Download myself','转为人工下载')}</button>
            <label className="acquisition-upload-button"><Upload size={15}/>{busy===task.id?t('Processing…','正在处理…'):t('Upload this paper’s PDF','上传这篇论文的 PDF')}<input aria-label={`${t('Upload PDF','上传 PDF')}: ${task.candidate.title}`} type="file" accept=".pdf,application/pdf" disabled={!editable||!!busy||task.state==='importing'} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void act(task.id,()=>request(`${base}/${task.id}/upload?${new URLSearchParams({filename:file.name,confirmed:String(!!confirmed[task.id])})}`,{method:'POST',headers:{'Content-Type':'application/pdf'},body:file}));}}/></label>
          </div>
          {task.reason==='source-mismatch'&&<label><input type="checkbox" checked={!!confirmed[task.id]} onChange={e=>setConfirmed({...confirmed,[task.id]:e.target.checked})}/>{t('I checked the PDF and confirm it is this paper','我已核对 PDF，确认是这篇论文')}</label>}
        </div>}
        <details><summary>{t('Acquisition history','获取过程')}</summary>{task.events.map((entry,index)=><p key={index}><time>{new Date(entry.at).toLocaleTimeString()}</time> · {reasons[entry.reason]||labels[entry.state]||t('Automatic acquisition failed','自动获取失败')}{entry.url&&/^https:\/\//i.test(entry.url)&&<> · <a href={entry.url} target="_blank" rel="noreferrer">{t('Visited page','访问页面')}</a></>}</p>)}</details>
      </article>;
    })}</div>
    </div>
    {compact&&!queueOpen&&result.isError&&<p role="alert">{(result.error as Error).message}</p>}
  </section>;
}

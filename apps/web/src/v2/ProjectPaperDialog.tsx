import {useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {api} from './api';
import type {Project,LiteratureDocument,LiteratureSearchResult} from './types';
import {DialogShell,EvidenceDialog,SourceConfirmDialog} from './LiteratureWorkspace';
import {useTranslation} from './localization';

export function ProjectPaperDialog({project,document,onClose,onRefresh}:{project:Project;document:LiteratureDocument;onClose:()=>void;onRefresh:()=>Promise<void>}){
  const {t}=useTranslation();
  const [search,setSearch]=useState(''),[results,setResults]=useState<LiteratureSearchResult[]>([]),[notice,setNotice]=useState('');
  const [evidence,setEvidence]=useState<LiteratureSearchResult|null>(null),[confirmation,setConfirmation]=useState<'unlink'|'archive'|'delete'|null>(null);
  const editable=project.status==='active'&&project.mode!=='public-sandbox';
  const searchable=document.status==='ready'||document.ocrSearchable;
  const searchMutation=useMutation({mutationFn:()=>api.searchLiterature(project.id,document.id,search.trim()),onSuccess:response=>{setResults(response.results);setNotice(response.results.length?'':t('No matching passage found.','未找到匹配段落。'));}});
  const action=useMutation({mutationFn:async({kind,title}:{kind:'unlink'|'archive'|'delete'|'reprocess';title?:string})=>{
    if(kind==='unlink')return api.unlinkLiterature(project.id,document.id);
    if(kind==='archive'||kind==='delete'&&(document.linkedProjectCount>0||document.evidenceReferenceCount>0))return api.archiveLiterature(project.id,document.id);
    if(kind==='reprocess')return api.reprocessLiterature(project.id,document.id);
    return api.deleteLiterature(project.id,document.id,title||'');
  },onSuccess:async()=>{await onRefresh();onClose();}});
  if(confirmation)return <SourceConfirmDialog project={project} target={{kind:'confirm',action:confirmation,document}} busy={action.isPending} error={action.error?.message||''} onClose={()=>setConfirmation(null)} onConfirm={title=>action.mutate({kind:confirmation,title})}/>;
  if(evidence)return <EvidenceDialog project={project} document={document} result={evidence} search={search} onClose={()=>setEvidence(null)} onSaved={async()=>{setEvidence(null);await onRefresh();setNotice(t('Evidence saved.','证据已保存。'));}}/>;
  return <DialogShell title={document.title} kicker={t('Search this paper','检索此篇')} onClose={onClose} wide>
    <div className="dialog-content">
      <div className="acquisition-actions"><a href={api.literatureFileUrl(project.id,document.id)} target="_blank" rel="noreferrer">{t('Open PDF','打开 PDF')}</a>
        {editable&&<details className="paper-more-menu"><summary>{t('More','更多')}</summary>
          <div className="acquisition-actions">
            <button disabled={!document.linkedToProject||document.projectEvidenceReferenceCount>0||action.isPending} onClick={()=>setConfirmation('unlink')}>{t('Remove from project','从项目移除')}</button>
            <button disabled={action.isPending} onClick={()=>setConfirmation('archive')}>{t('Archive','归档')}</button>
            <button disabled={action.isPending} onClick={()=>setConfirmation('delete')}>{t('Delete PDF','删除 PDF')}</button>
            {['failed','processing'].includes(document.status)&&<button disabled={action.isPending} onClick={()=>action.mutate({kind:'reprocess'})}>{t('Retry text extraction','重试文字提取')}</button>}
          </div>
        </details>}
      </div>
      <form className="literature-search-form" onSubmit={event=>{event.preventDefault();searchMutation.mutate();}}><label><span>{t('Search this PDF','检索此 PDF')}</span><input autoFocus type="search" value={search} onChange={e=>setSearch(e.target.value)} minLength={2} maxLength={200} disabled={!searchable} required placeholder={t('Keywords in this paper','输入此篇文献中的关键词')}/></label><button disabled={!searchable||search.trim().length<2||searchMutation.isPending}>{t('Search','检索')}</button></form>
      {!searchable&&<p>{t('Text is not ready for search; open the original PDF.','文字尚不可检索，可先打开原 PDF。')}</p>}
      {(searchMutation.error||action.error)&&<p role="alert">{(searchMutation.error||action.error)?.message}</p>}
      {notice&&<p role="status">{notice}</p>}
      <div className="literature-search-results">{results.map((result,index)=><article key={`${result.pageNumber}-${index}`}><strong>{t(`Page ${result.pageNumber}`,`第 ${result.pageNumber} 页`)}</strong><p>{result.context}</p><div className="acquisition-actions"><a href={api.literatureFileUrl(project.id,document.id,result.pageNumber)} target="_blank" rel="noreferrer">{t('Open original page','查看原页')}</a>{editable&&document.linkedToProject&&document.fileAvailable&&<button onClick={()=>setEvidence(result)}>{t('Create evidence','创建证据')}</button>}</div></article>)}</div>
    </div>
  </DialogShell>;
}

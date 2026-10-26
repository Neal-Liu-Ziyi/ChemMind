import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useState,useEffect} from 'react';
import {useSearchParams} from 'react-router-dom';
import {api} from './api';
import type {Project,ResearchBrief} from './types';
import {LiteratureWorkspace,UploadDialog,DialogShell} from './LiteratureWorkspace';
import {PaddleOcrPanel} from './PaddleOcrPanel';
import {RetrievalInfrastructurePanel} from './RetrievalInfrastructurePanel';
import {useTranslation} from './localization';
import {LiteratureAcquisitionDesk} from './LiteratureAcquisitionDesk';
import {DocumentStructurePanel} from './DocumentStructurePanel';
import {ProjectPaperDialog} from './ProjectPaperDialog';
import {AnswerLiteratureDialog} from './AnswerLiteratureDialog';
import {LiteratureNetworkPanel} from './LiteratureNetworkPanel';

export function SourcesPage({project}:{project:Project;brief?:ResearchBrief|null}){
  const {t}=useTranslation(),client=useQueryClient();
  const [dialog,setDialog]=useState<'upload'|'library'|'settings'|null>(null),[paperId,setPaperId]=useState<string|null>(null);
  useEffect(()=>{setDialog(null);setPaperId(null);},[project.id]);
  const [params,setParams]=useSearchParams(),answerId=params.get('answerId');
  const editable=project.status==='active'&&project.mode!=='public-sandbox';
  const literature=useQuery({queryKey:['project-literature',project.id],queryFn:()=>api.projectLiterature(project.id),refetchInterval:5000});
  const documents=literature.data?.documents||[],paper=documents.find(d=>d.id===paperId);
  const refresh=async()=>{await Promise.all([
    client.invalidateQueries({queryKey:['project-literature',project.id]}),client.invalidateQueries({queryKey:['document-structures',project.id]}),
    client.invalidateQueries({queryKey:['literature-acquisitions',project.id]}),client.invalidateQueries({queryKey:['projects']}),
    client.invalidateQueries({queryKey:['programs']}),client.invalidateQueries({queryKey:['program-landscape',project.programId]}),
  ]);};
  return <div className="route-page sources-page">
    <header className="route-heading"><div><h1>{t('Literature & Sources','文献与来源')}</h1><p>{project.name}</p></div></header>
    {literature.isError&&<p role="alert">{literature.error.message}</p>}
    {editable&&<LiteratureNetworkPanel key={`network-${project.id}`} projectId={project.id}/>}
    <DocumentStructurePanel key={`documents-${project.id}`} projectId={project.id} editable={editable}
      tools={<LiteratureAcquisitionDesk compact projectId={project.id} editable={editable} leadingActions={<>
        <button disabled={!editable} onClick={()=>setDialog('upload')}>{t('Upload PDF','上传 PDF')}</button>
        <details className="paper-more-menu"><summary>{t('More tools','更多工具')}</summary><div className="acquisition-actions"><button onClick={()=>setDialog('library')}>{t('Program and archived papers','研究计划与已归档文献')}</button><button onClick={()=>setDialog('settings')}>{t('Advanced settings','高级设置')}</button></div></details>
      </>}/>}
      renderDocumentActions={id=><button disabled={!documents.some(d=>d.id===id)} onClick={()=>setPaperId(id)}>{t('Search and manage','检索与管理')}</button>}/>
    {dialog==='upload'&&editable&&<UploadDialog project={project} onClose={()=>setDialog(null)} onUploaded={async()=>{setDialog(null);await refresh();}}/>}
    {paper&&<ProjectPaperDialog key={`${project.id}-${paper.id}`} project={project} document={paper} onClose={()=>setPaperId(null)} onRefresh={refresh}/>}
    {dialog==='library'&&<DialogShell title={t('Program and archived papers','研究计划与已归档文献')} kicker={t('Additional sources','其他文献')} onClose={()=>setDialog(null)} wide><LiteratureWorkspace key={project.id} project={project} documents={documents} loading={literature.isLoading} failed={literature.isError} onRefresh={refresh}/></DialogShell>}
    {dialog==='settings'&&<DialogShell title={t('Advanced settings','高级设置')} kicker={t('Document processing','文献处理')} onClose={()=>setDialog(null)} wide><PaddleOcrPanel project={project} documents={documents} onRefresh={refresh}/><RetrievalInfrastructurePanel project={project}/></DialogShell>}
    {answerId&&<AnswerLiteratureDialog projectId={project.id} answerId={answerId} onSelect={id=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('answerId',id);return next;})} onClose={()=>setParams(previous=>{const next=new URLSearchParams(previous);next.delete('answerId');return next;})}/>}
  </div>;
}

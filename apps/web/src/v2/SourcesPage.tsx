import { useQuery, useQueryClient } from "@tanstack/react-query";
import {useState} from 'react';
import { FileSearch, SlidersHorizontal } from "lucide-react";
import { api } from "./api";
import type { Project, ResearchBrief } from "./types";
import { LiteratureWorkspace } from "./LiteratureWorkspace";
import { PaddleOcrPanel } from "./PaddleOcrPanel";
import { RetrievalInfrastructurePanel } from "./RetrievalInfrastructurePanel";
import { useTranslation } from "./localization";
import {useSearchParams} from 'react-router-dom';
import {researchChatApi} from './research-chat-api';
import {LiteratureAcquisitionPanel} from './LiteratureAcquisitionPanel';
import {LiteratureAcquisitionDesk} from './LiteratureAcquisitionDesk';
import {DocumentStructurePanel} from './DocumentStructurePanel';

export function SourcesPage({ project, brief }: { project: Project; brief?: ResearchBrief | null }) {
  const { t, term } = useTranslation();
  const queryClient = useQueryClient();
  const [libraryOpen,setLibraryOpen]=useState(false),[advancedOpen,setAdvancedOpen]=useState(false);
  const [params,setParams]=useSearchParams();
  const answerId=params.get('answerId')||undefined;
  const report=useQuery({queryKey:['answer-literature',project.id,answerId],queryFn:()=>researchChatApi.literatureReport(project.id,answerId),refetchInterval:5000});
  const literatureQuery = useQuery({ queryKey: ["project-literature", project.id], queryFn: () => api.projectLiterature(project.id) });
  const documents = literatureQuery.data?.documents || [];
  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ["project-literature", project.id] }); };

  return <div className="route-page sources-page">
    <header className="route-heading"><div><span className="page-kicker">{t("Local source-grounded retrieval", "本地来源支撑检索")}</span><h1>{t("Literature & Sources", "文献与来源")}</h1><p>{project.name}</p></div></header>
    <section className="workspace-section route-content-panel"><div className="section-heading compact-heading"><div><div className="section-kicker"><FileSearch size={15} /> {t("Research Brief scope", "研究简报范围")}</div><h2>{t("Approved source classes", "已批准的来源类型")}</h2></div></div><div className="source-list large-source-list">{brief?.approvedSources?.length ? brief.approvedSources.map((source) => <span key={source}>{term(source)}</span>) : <small>{t("No source scope approved.", "尚未批准来源范围。")}</small>}</div></section>
    {report.isError&&<p role="alert">{(report.error as Error).message}</p>}
    {report.data&&<LiteratureAcquisitionPanel report={report.data} onSelect={id=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('answerId',id);return next;})}/>}
    <LiteratureAcquisitionDesk key={`acquisition-${project.id}`} projectId={project.id} editable={project.status==='active'&&project.mode!=='public-sandbox'}/>
    <DocumentStructurePanel key={`structure-${project.id}`} projectId={project.id} editable={project.status==='active'&&project.mode!=='public-sandbox'} answerReport={report.data}/>
    <details className="workspace-section retrieval-infrastructure-disclosure" open={libraryOpen} onToggle={e=>setLibraryOpen(e.currentTarget.open)}><summary><strong>{t('Library management','文献库管理')}</strong><small>{t('Upload, program sources, archive and project links','上传、研究计划来源、归档与项目关联')}</small></summary>{libraryOpen&&<LiteratureWorkspace key={project.id} project={project} documents={documents} loading={literatureQuery.isLoading} failed={literatureQuery.isError} onRefresh={refresh} answerReport={report.data}/>}</details>
    <details className="workspace-section retrieval-infrastructure-disclosure" open={advancedOpen} onToggle={e=>setAdvancedOpen(e.currentTarget.open)}><summary><span><SlidersHorizontal size={16}/><strong>{t('Advanced settings','高级设置')}</strong><small>{t('OCR runtime and retrieval configuration','OCR 运行配置与检索配置')}</small></span></summary>{advancedOpen&&<><PaddleOcrPanel project={project} documents={documents} onRefresh={refresh}/><RetrievalInfrastructurePanel project={project}/></>}</details>
  </div>;
}

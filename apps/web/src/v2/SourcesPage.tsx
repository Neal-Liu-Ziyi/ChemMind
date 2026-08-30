import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSearch } from "lucide-react";
import { api } from "./api";
import type { Project, ResearchBrief } from "./types";
import { LiteratureWorkspace } from "./LiteratureWorkspace";
import { PaddleOcrPanel } from "./PaddleOcrPanel";

const label = (value: string) => value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export function SourcesPage({ project, brief }: { project: Project; brief?: ResearchBrief | null }) {
  const queryClient = useQueryClient();
  const literatureQuery = useQuery({ queryKey: ["project-literature", project.id], queryFn: () => api.projectLiterature(project.id) });
  const documents = literatureQuery.data?.documents || [];
  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ["project-literature", project.id] }); };

  return <div className="route-page sources-page">
    <header className="route-heading"><div><span className="page-kicker">Local source-grounded retrieval</span><h1>Literature & Sources</h1><p>{project.name}</p></div></header>
    <section className="workspace-section route-content-panel"><div className="section-heading compact-heading"><div><div className="section-kicker"><FileSearch size={15} /> Research Brief scope</div><h2>Approved source classes</h2></div></div><div className="source-list large-source-list">{brief?.approvedSources?.length ? brief.approvedSources.map((source) => <span key={source}>{label(source)}</span>) : <small>No source scope approved.</small>}</div></section>
    <LiteratureWorkspace project={project} documents={documents} loading={literatureQuery.isLoading} failed={literatureQuery.isError} onRefresh={refresh} />
    <PaddleOcrPanel project={project} documents={documents} onRefresh={refresh} />
  </div>;
}

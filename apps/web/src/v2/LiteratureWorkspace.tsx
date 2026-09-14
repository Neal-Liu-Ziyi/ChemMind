import { FormEvent, ReactNode, useEffect, useMemo, useState, useId } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, BookOpen, Check, ExternalLink, FilePlus2, FileSearch, Link2, Link2Off, RefreshCw, RotateCcw, Search, ShieldCheck, Trash2, TriangleAlert, Upload, X } from "lucide-react";
import { api, ApiError } from "./api";
import type { LiteratureDocument, LiteratureEvidencePayload, LiteratureSearchResult, Project } from "./types";
import { useTranslation } from "./localization";
import type {LiteratureReport} from './research-chat-api';
import {LiteratureUsageBadge,acquisitionReason} from './ChatLiteratureSummary';

const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";
const MAX_PDF_BYTES = 25 * 1024 * 1024;
const label = (value: string) => value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const errorMessage = (error: unknown) => error instanceof ApiError || error instanceof Error ? error.message : "Literature action failed.";
const localDateTime = () => { const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000); return date.toISOString().slice(0, 16); };
const deriveTitle = (filename: string) => filename.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

type LifecycleFilter = "active" | "archived";
type SourceScope = "project" | "program";
type SourceAction = "link" | "unlink" | "archive" | "restore" | "reprocess" | "delete";
type DialogState =
  | { kind: "upload" }
  | { kind: "pdf"; document: LiteratureDocument; pageNumber: number }
  | { kind: "evidence"; document: LiteratureDocument; result: LiteratureSearchResult; search: string }
  | { kind: "confirm"; action: "unlink" | "archive" | "delete"; document: LiteratureDocument };

export function DialogShell({ title, kicker, children, onClose, wide = false }: { title: string; kicker: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const { t } = useTranslation();
  const titleId=useId();
  return <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`confirmation-dialog literature-dialog ${wide ? "is-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId}><header className="dialog-heading"><div><span className="page-kicker">{kicker}</span><h2 id={titleId}>{title}</h2></div><button className="icon-button dialog-close" type="button" aria-label={t("Close", "关闭")} onClick={onClose}><X size={17} /></button></header>{children}</section></div>;
}

export function LiteratureWorkspace({ project, documents, loading, failed, onRefresh,answerReport }: { project: Project; documents: LiteratureDocument[]; loading: boolean; failed: boolean; onRefresh: () => Promise<void>;answerReport?:LiteratureReport }) {
  const { t, term } = useTranslation();
  const queryClient = useQueryClient();
  const editable = project.id !== PUBLIC_PROJECT_ID && project.status === "active" && project.mode !== 'public-sandbox';
  const [filter, setFilter] = useState<LifecycleFilter>("active");
  const [sourceScope, setSourceScope] = useState<SourceScope>("project");
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<LiteratureSearchResult[]>([]);
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const scopedDocuments = useMemo(() => sourceScope === "project" ? documents.filter((document) => document.linkedToProject) : documents, [documents, sourceScope]);
  const visibleDocuments = useMemo(() => scopedDocuments.filter((document) => document.lifecycleStatus === filter), [scopedDocuments, filter]);
  const selectedDocument = visibleDocuments.find((document) => document.id === selectedId) || visibleDocuments[0] || null;

  useEffect(() => {
    if (selectedDocument?.id !== selectedId) setSelectedId(selectedDocument?.id || "");
  }, [selectedDocument?.id, selectedId]);
  useEffect(() => { setSearch(""); setResults([]); setDialog(null); setNotice(""); setSourceScope("project"); setFilter("active"); }, [project.id]);

  const refreshRelated = async () => {
    await Promise.all([
      onRefresh(),
      queryClient.invalidateQueries({ queryKey: ["projects"] }),
      queryClient.invalidateQueries({ queryKey: ["programs"] }),
      queryClient.invalidateQueries({ queryKey: ["program-landscape", project.programId] })
    ]);
  };

  const sourceMutation = useMutation({
    mutationFn: async ({ action, document, confirmationTitle }: { action: SourceAction; document: LiteratureDocument; confirmationTitle?: string }) => {
      if (action === "link") return api.linkLiterature(project.id, document.id);
      if (action === "unlink") return api.unlinkLiterature(project.id, document.id);
      if (action === "archive") return api.archiveLiterature(project.id, document.id);
      if (action === "restore") return api.restoreLiterature(project.id, document.id);
      if (action === "reprocess") return api.reprocessLiterature(project.id, document.id);
      return api.deleteLiterature(project.id, document.id, confirmationTitle || "");
    },
    onSuccess: async (_, variables) => {
      if (variables.action === "archive") setFilter("archived");
      if (variables.action === "restore") setFilter("active");
      if (variables.action === "delete") setSelectedId("");
      setResults([]);
      setSearch("");
      setDialog(null);
      await refreshRelated();
      const messages: Record<SourceAction, string> = {
        link: "The Program source is now linked to this Project.",
        unlink: "The Project link was removed; the Program source remains available.",
        archive: "The source was archived without removing provenance.",
        restore: "The source returned to the active Program library.",
        reprocess: "Page extraction was rerun against the preserved original PDF.",
        delete: "The unreferenced Program source and local PDF were permanently deleted."
      };
      setNotice(messages[variables.action]);
    },
    onError: (error) => setNotice(errorMessage(error))
  });

  const searchMutation = useMutation({
    mutationFn: () => api.searchLiterature(project.id, selectedDocument!.id, search.trim()),
    onSuccess: ({ results: next }) => { setResults(next); setNotice(next.length ? `${next.length} page match${next.length === 1 ? "" : "es"} found.` : "No matching words were found in the extracted PDF text."); },
    onError: (error) => setNotice(errorMessage(error))
  });

  const counts = {
    total: scopedDocuments.length,
    linked: documents.filter((document) => document.linkedToProject).length,
    ready: scopedDocuments.filter((document) => document.status === "ready" || document.ocrSearchable).length,
    ocr: scopedDocuments.filter((document) => document.status === "ocr-required" && !document.ocrSearchable).length,
    failed: scopedDocuments.filter((document) => document.status === "failed").length
  };

  const selectDocument = (documentId: string) => { setSelectedId(documentId); setSearch(""); setResults([]); setNotice(""); };
  const searchable = selectedDocument?.status === "ready" || selectedDocument?.ocrSearchable === true;
  const referenceNotice = selectedDocument ? sourceReferenceNotice(project, selectedDocument, t) : t("Select a Program PDF to inspect its exact Project and Evidence dependencies.", "请选择一个计划 PDF，以检查其精确的项目和证据依赖关系。");
  const answerUsage=answerReport?.documents.find(d=>d.documentId===selectedDocument?.id);

  return <section className="workspace-section literature-workspace"><div className="section-heading compact-heading"><div><div className="section-kicker"><FileSearch size={15} /> {sourceScope === "project" ? t("Project library", "项目文献库") : t("Program library", "计划文献库")}</div><h2>{t("Literature", "文献")}</h2></div>{editable && <button className="button button-primary" type="button" onClick={() => setDialog({ kind: "upload" })}><Upload size={15} /> {t("Upload PDF", "上传 PDF")}</button>}</div>
    <div className="literature-metrics"><div><span>{t("Documents", "文档")}</span><strong>{counts.total}</strong></div><div><span>{t("In this Project", "当前项目")}</span><strong>{counts.linked}</strong></div><div><span>{t("Searchable", "可检索")}</span><strong>{counts.ready}</strong></div><div><span>{t("OCR required", "需要 OCR")}</span><strong>{counts.ocr}</strong></div><div><span>{t("Failed", "失败")}</span><strong>{counts.failed}</strong></div></div>
    {notice && <div className="conversation-notice" role="status">{notice}</div>}
    {loading ? <div className="loading-row"><span className="spinner" /> {t("Loading literature", "正在加载文献")}</div> : failed ? <div className="error-row"><TriangleAlert size={18} /> {t("Literature could not be loaded.", "无法加载文献。")}</div> : <div className="literature-layout">
      <aside className="literature-list-panel"><div className="segmented-control literature-scope-filter" role="group" aria-label={t("Literature scope", "文献范围")}>{(["project", "program"] as SourceScope[]).map((value) => <button key={value} type="button" className={sourceScope === value ? "is-active" : ""} onClick={() => { setSourceScope(value); setSearch(""); setResults([]); }}>{value === "project" ? t("Current Project", "当前项目") : t("Current Program", "当前研究计划")} {value === "project" ? documents.filter((document) => document.linkedToProject).length : documents.length}</button>)}</div><div className="literature-scope-notice">{sourceScope === "project" ? t("Only PDFs explicitly linked to this Project are shown.", "这里只显示已明确链接到当前项目的 PDF。") : t("All PDFs owned by this research Program are shown; link one to use it as Project Evidence.", "这里显示当前研究计划拥有的全部 PDF；使用为项目证据前需要先链接。")}</div><div className="segmented-control literature-filter" role="group" aria-label={t("Literature lifecycle", "文献生命周期")}>{(["active", "archived"] as LifecycleFilter[]).map((value) => <button key={value} type="button" className={filter === value ? "is-active" : ""} onClick={() => { setFilter(value); setSearch(""); setResults([]); }}>{term(value)} {scopedDocuments.filter((document) => document.lifecycleStatus === value).length}</button>)}</div><div className="literature-document-list">{visibleDocuments.map((document) => <button className={`literature-document-item ${selectedDocument?.id === document.id ? "is-selected" : ""}`} key={document.id} type="button" onClick={() => selectDocument(document.id)}><span><em className={`source-status status-${document.status}`}>{document.ocrSearchable ? t("OCR searchable", "OCR 可检索") : term(document.status)}</em><em>{document.linkedToProject ? t(`In ${project.name}`, `用于 ${project.name}`) : t("Program source", "计划来源")}</em></span><strong>{document.title}</strong><LiteratureUsageBadge report={answerReport} documentId={document.id}/><small>{document.originalFilename}</small><small>{t(`${document.pageCount ?? "--"} pages · ${document.linkedProjectCount} Project links · ${document.evidenceReferenceCount} Evidence`, `${document.pageCount ?? "--"} 页 · ${document.linkedProjectCount} 个项目链接 · ${document.evidenceReferenceCount} 条证据`)}</small></button>)}{!visibleDocuments.length && <div className="ledger-empty">{sourceScope === "project" && !scopedDocuments.length ? t("No PDF is linked to this Project yet. Switch to Current Program to inspect and link an available source.", "当前项目还没有链接 PDF。切换到“当前研究计划”即可查看并链接可用来源。") : t(`No ${filter} PDF in this scope.`, `此范围内没有${term(filter)} PDF。`)}</div>}</div></aside>
      <div className="literature-review-panel">{selectedDocument ? <><header className="literature-document-heading"><div><span className="record-id">{selectedDocument.id}</span><h3>{selectedDocument.title}</h3><p>{selectedDocument.doi ? `DOI ${selectedDocument.doi}` : t("No DOI recorded", "未记录 DOI")} · {t(`${selectedDocument.pageCount ?? "--"} pages`, `${selectedDocument.pageCount ?? "--"} 页`)} · {t(`${selectedDocument.extractedPageCount} text pages`, `${selectedDocument.extractedPageCount} 个文本页`)} · {term(selectedDocument.lifecycleStatus)}</p></div><div className="record-actions literature-actions"><button className="button button-secondary" type="button" disabled={!selectedDocument.fileAvailable} onClick={() => setDialog({ kind: "pdf", document: selectedDocument, pageNumber: 1 })}><BookOpen size={14} /> {t("Open PDF", "打开 PDF")}</button>{editable && selectedDocument.lifecycleStatus === "active" && ["processing", "failed"].includes(selectedDocument.status) && <button className="icon-button" title={t("Retry page extraction", "重试页面提取")} type="button" disabled={sourceMutation.isPending} onClick={() => sourceMutation.mutate({ action: "reprocess", document: selectedDocument })}><RefreshCw size={15} /></button>}{editable && !selectedDocument.linkedToProject && selectedDocument.lifecycleStatus === "active" && <button className="button button-primary" type="button" disabled={sourceMutation.isPending} onClick={() => sourceMutation.mutate({ action: "link", document: selectedDocument })}><Link2 size={14} /> {t("Use in Project", "用于项目")}</button>}{editable && selectedDocument.linkedToProject && <button className="button button-secondary" type="button" disabled={selectedDocument.projectEvidenceReferenceCount > 0 || sourceMutation.isPending} title={selectedDocument.projectEvidenceReferenceCount ? t("Project Evidence depends on this link", "项目证据依赖此链接") : t("Remove only this Project link", "仅移除此项目链接")} onClick={() => setDialog({ kind: "confirm", action: "unlink", document: selectedDocument })}><Link2Off size={14} /> {t("Remove from Project", "从项目移除")}</button>}{editable && selectedDocument.lifecycleStatus === "active" && <button className="icon-button" type="button" title={t("Archive Program source", "归档计划来源")} onClick={() => setDialog({ kind: "confirm", action: "archive", document: selectedDocument })}><Archive size={15} /></button>}{editable && selectedDocument.lifecycleStatus === "archived" && <button className="icon-button" type="button" title={t("Restore Program source", "恢复计划来源")} disabled={sourceMutation.isPending} onClick={() => sourceMutation.mutate({ action: "restore", document: selectedDocument })}><RotateCcw size={15} /></button>}{editable && <button className="icon-button danger-action" type="button" title={t("Delete PDF", "删除 PDF")} onClick={() => setDialog({ kind: "confirm", action: "delete", document: selectedDocument })}><Trash2 size={15} /></button>}</div></header>
        <div className={`literature-reference-notice ${selectedDocument.fileAvailable ? "" : "is-warning"}`}><ShieldCheck size={16} /><span>{referenceNotice}</span></div>
        {answerReport?.job&&<div className="literature-answer-notice"><LiteratureUsageBadge report={answerReport} documentId={selectedDocument.id}/>{answerUsage?.reasonCode&&<p>{acquisitionReason(answerUsage.reasonCode,t)}</p>}</div>}
        <form className="literature-search-form" onSubmit={(event) => { event.preventDefault(); searchMutation.mutate(); }}><label><span>{t("Search this PDF", "检索此 PDF")}</span><input type="search" minLength={2} maxLength={200} value={search} disabled={!searchable} onChange={(event) => setSearch(event.target.value)} placeholder={t("e.g. palladium yield ligand", "例如：钯 产率 配体")} required /></label><button className="button button-primary" type="submit" disabled={!searchable || search.trim().length < 2 || searchMutation.isPending}><Search size={15} /> {t("Search", "检索")}</button></form>
        <div className="literature-search-results">{searchable ? results.length ? results.map((result) => <article key={`${result.pageNumber}-${result.rank}`}><div className="literature-page-number"><span>{t("PDF page", "PDF 页")}</span><strong>{result.pageNumber}</strong>{result.printedPageLabel && <small>{t("Label", "标签")} {result.printedPageLabel}</small>}</div><p>{result.context}</p><div className="record-actions"><button className="button button-secondary" type="button" disabled={!selectedDocument.fileAvailable} onClick={() => setDialog({ kind: "pdf", document: selectedDocument, pageNumber: result.pageNumber })}>{t("Open Page", "打开页面")}</button>{editable && selectedDocument.linkedToProject && selectedDocument.lifecycleStatus === "active" && selectedDocument.fileAvailable && <button className="button button-primary" type="button" onClick={() => setDialog({ kind: "evidence", document: selectedDocument, result, search })}><FilePlus2 size={14} /> {t("Create Evidence", "创建证据")}</button>}</div></article>) : <div className="ledger-empty">{t("Search results include exact extracted page numbers and source context.", "检索结果包含精确提取页码和来源上下文。")}</div> : <div className="ledger-empty"><strong>{term(selectedDocument.status)}</strong><span>{selectedDocument.errorMessage || t("Page text is not available for search.", "页面文本不可用于检索。")}</span></div>}</div>
      </> : <div className="ledger-empty">Select a document from the Program library.</div>}</div>
    </div>}
    {dialog?.kind === "upload" && <UploadDialog project={project} onClose={() => setDialog(null)} onUploaded={async (document) => { setFilter("active"); setSelectedId(document.id); setDialog(null); await refreshRelated(); setNotice(document.reusedFromProgram ? "The existing Program PDF was linked without copying its bytes." : document.status === "ready" ? "The PDF is stored once at Program scope and is searchable." : document.status === "ocr-required" ? "The PDF was preserved and routed to the governed OCR path." : "The PDF was preserved, but extraction failed."); }} />}
    {dialog?.kind === "pdf" && <PdfDialog project={project} document={dialog.document} pageNumber={dialog.pageNumber} onClose={() => setDialog(null)} />}
    {dialog?.kind === "evidence" && <EvidenceDialog project={project} document={dialog.document} result={dialog.result} search={dialog.search} onClose={() => setDialog(null)} onSaved={async () => { setDialog(null); await refreshRelated(); setNotice("The exact PDF passage was appended to the Evidence Ledger."); }} />}
    {dialog?.kind === "confirm" && <SourceConfirmDialog project={project} target={dialog} busy={sourceMutation.isPending} error={sourceMutation.isError ? errorMessage(sourceMutation.error) : ""} onClose={() => setDialog(null)} onConfirm={(confirmationTitle) => { const protectedDelete = dialog.action === "delete" && (dialog.document.linkedProjectCount > 0 || dialog.document.evidenceReferenceCount > 0); sourceMutation.mutate({ action: protectedDelete ? "archive" : dialog.action, document: dialog.document, confirmationTitle }); }} />}
  </section>;
}

function sourceReferenceNotice(project: Project, document: LiteratureDocument, t: (english: string, chinese: string) => string) {
  if (!document.fileAvailable) return document.fileAvailabilityMessage || t("The original PDF is missing; extracted text and provenance remain preserved.", "原始 PDF 缺失；已提取文本和溯源信息仍被保留。");
  if (!document.linkedToProject) return t(`Available from ${project.programName}. Link it to ${project.name} before creating Project Evidence.`, `可从 ${project.programName} 获取。创建项目证据前请先链接到 ${project.name}。`);
  if (document.projectEvidenceReferenceCount > 0) return t(`${project.name} has ${document.projectEvidenceReferenceCount} Evidence record(s) from this PDF, so the Project link is protected.`, `${project.name} 有 ${document.projectEvidenceReferenceCount} 条证据引用此 PDF，因此项目链接受保护。`);
  if (document.evidenceReferenceCount > 0) return t(`${document.evidenceReferenceCount} Evidence record(s) across ${document.linkedProjectCount} linked Project(s) depend on this shared source.`, `${document.linkedProjectCount} 个已链接项目中的 ${document.evidenceReferenceCount} 条证据依赖此共享来源。`);
  if (document.linkedProjectCount > 0) return t(`Shared source used by ${document.linkedProjectCount} Project(s). Remove every link before permanent deletion.`, `此共享来源被 ${document.linkedProjectCount} 个项目使用。永久删除前需移除所有链接。`);
  return document.lifecycleStatus === "archived" ? t("Archived Program source with no remaining Project or Evidence reference.", "已归档计划来源，不再有项目或证据引用。") : t("Unused Program source; exact-title confirmation is required for permanent deletion.", "未使用的计划来源；永久删除需要精确标题确认。");
}

export function UploadDialog({ project, onClose, onUploaded }: { project: Project; onClose: () => void; onUploaded: (document: LiteratureDocument & { reusedFromProgram?: boolean }) => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [doi, setDoi] = useState("");
  const upload = useMutation({ mutationFn: () => api.uploadLiterature(project.id, file!, title.trim(), doi.trim()), onSuccess: onUploaded });
  const choose = (next: File | null) => { setFile(next); if (next && !title.trim()) setTitle(deriveTitle(next.name)); };
  return <DialogShell title="Upload Literature PDF" kicker="Program-owned source" onClose={onClose}><form className="dialog-content" onSubmit={(event) => { event.preventDefault(); upload.mutate(); }}><p>The PDF is stored once in the Program and linked to this Project. Maximum size is 25 MB.</p><label className="field-group"><span>PDF file</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => choose(event.target.files?.[0] || null)} required /></label>{file && <div className="form-boundary"><FileSearch size={16} /><span><strong>{file.name}</strong><small>{(file.size / 1024 / 1024).toFixed(2)} MB</small></span></div>}<label className="field-group"><span>Document title</span><input maxLength={500} value={title} onChange={(event) => setTitle(event.target.value)} required /></label><label className="field-group"><span>DOI · optional</span><input maxLength={300} value={doi} onChange={(event) => setDoi(event.target.value)} /></label>{upload.isError && <div className="management-notice is-error" role="alert">{errorMessage(upload.error)}</div>}<div className="approval-actions"><button className="button button-secondary" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit" disabled={!file || file.size > MAX_PDF_BYTES || !title.trim() || upload.isPending}><Upload size={15} /> Store & Parse</button></div></form></DialogShell>;
}

function PdfDialog({ project, document, pageNumber, onClose }: { project: Project; document: LiteratureDocument; pageNumber: number; onClose: () => void }) {
  const source = api.literatureFileUrl(project.id, document.id, pageNumber);
  return <DialogShell title={document.title} kicker={`PDF page ${pageNumber}`} onClose={onClose} wide><div className="literature-pdf-frame"><iframe title={`${document.title} PDF`} src={source} /><a className="button button-secondary" href={source} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open in browser tab</a></div></DialogShell>;
}

export function EvidenceDialog({ project, document, result, search, onClose, onSaved }: { project: Project; document: LiteratureDocument; result: LiteratureSearchResult; search: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const now = localDateTime();
  const [title, setTitle] = useState(`${document.title} · p.${result.pageNumber}${search.trim() ? ` · ${search.trim()}` : ""}`.slice(0, 240));
  const [summary, setSummary] = useState("");
  const [basis, setBasis] = useState<"reported" | "inferred">("reported");
  const [confidence, setConfidence] = useState("");
  const [observedAt, setObservedAt] = useState(now);
  const [availableAt, setAvailableAt] = useState(now);
  const [confirmed, setConfirmed] = useState(false);
  const save = useMutation({ mutationFn: () => { const payload: LiteratureEvidencePayload = { pageNumber: result.pageNumber, quote: result.quote, contextText: result.context, locatorLabel: `${document.doi ? `DOI ${document.doi} · ` : ""}PDF p.${result.pageNumber}`, title, summary, evidenceBasis: basis, confidence: confidence.trim() === "" ? null : Number(confidence) / 100, observedAt: new Date(observedAt).toISOString(), availableToSystemAt: new Date(availableAt).toISOString() }; return api.createLiteratureEvidence(project.id, document.id, payload); }, onSuccess: onSaved });
  return <DialogShell title="Create Evidence From PDF" kicker="Exact source span" onClose={onClose}><form className="dialog-content" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}><div className="form-boundary"><ShieldCheck size={16} /><span><strong>{document.title} · PDF p.{result.pageNumber}</strong><small>The quotation remains source-derived and immutable.</small></span></div><label className="field-group"><span>Exact quotation</span><textarea rows={4} value={result.quote} readOnly /></label><label className="field-group"><span>Evidence title</span><input maxLength={240} value={title} onChange={(event) => setTitle(event.target.value)} required /></label><label className="field-group"><span>Researcher summary</span><textarea rows={4} maxLength={8000} value={summary} onChange={(event) => setSummary(event.target.value)} required /></label><div className="literature-evidence-grid"><label className="field-group"><span>Basis</span><select value={basis} onChange={(event) => setBasis(event.target.value as "reported" | "inferred")}><option value="reported">Reported</option><option value="inferred">Inferred</option></select></label><label className="field-group"><span>Assessment % · optional, not calibrated</span><input type="number" min="0" max="100" step="any" placeholder="Not assessed" value={confidence} onChange={(event) => setConfidence(event.target.value)} /></label><label className="field-group"><span>Observed at</span><input type="datetime-local" value={observedAt} onChange={(event) => setObservedAt(event.target.value)} required /></label><label className="field-group"><span>Available to system</span><input type="datetime-local" value={availableAt} onChange={(event) => setAvailableAt(event.target.value)} required /></label></div><label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{confirmed && <Check size={14} />}</span><span>I reviewed this exact page quotation, summary, basis and timestamps.</span></label>{save.isError && <div className="management-notice is-error" role="alert">{errorMessage(save.error)}</div>}<div className="approval-actions"><button className="button button-secondary" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit" disabled={!confirmed || !summary.trim() || save.isPending}><FilePlus2 size={15} /> Append Evidence</button></div></form></DialogShell>;
}

export function SourceConfirmDialog({ project, target, busy, error, onClose, onConfirm }: { project: Project; target: Extract<DialogState, { kind: "confirm" }>; busy: boolean; error: string; onClose: () => void; onConfirm: (confirmationTitle: string) => void }) {
  const protectedDelete = target.action === "delete" && (target.document.linkedProjectCount > 0 || target.document.evidenceReferenceCount > 0);
  const exactTitleRequired = target.action === "delete" && !protectedDelete;
  const [confirmationTitle, setConfirmationTitle] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const action = protectedDelete ? "archive" : target.action;
  return <DialogShell title={protectedDelete ? "Evidence Source Protected" : `${label(action)} Literature Source`} kicker="Researcher confirmation" onClose={onClose}><div className="dialog-content"><div className="form-boundary"><FileSearch size={16} /><span><strong>{target.document.title}</strong><small>{protectedDelete ? `${target.document.linkedProjectCount} Project link(s) and ${target.document.evidenceReferenceCount} Evidence record(s) prevent deletion.` : action === "unlink" ? `The PDF remains in ${project.programName}.` : action === "archive" ? "All links and Evidence provenance remain available." : "The local PDF and unused Program record will be removed."}</small></span></div>{exactTitleRequired && <label className="field-group confirmation-field"><span>Type the exact document title</span><input value={confirmationTitle} onChange={(event) => setConfirmationTitle(event.target.value)} autoComplete="off" /></label>}<label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{confirmed && <Check size={14} />}</span><span>I reviewed the exact source, dependencies and {action} consequence.</span></label>{error && <div className="management-notice is-error" role="alert">{error}</div>}<div className="approval-actions"><button className="button button-secondary" type="button" onClick={onClose}>Cancel</button><button className={`button ${action === "delete" ? "button-danger" : "button-primary"}`} type="button" disabled={!confirmed || busy || (exactTitleRequired && confirmationTitle !== target.document.title)} onClick={() => onConfirm(confirmationTitle)}>{action === "archive" ? <Archive size={15} /> : action === "unlink" ? <Link2Off size={15} /> : <Trash2 size={15} />} {protectedDelete ? "Keep Archived" : `Confirm ${label(action)}`}</button></div></div></DialogShell>;
}

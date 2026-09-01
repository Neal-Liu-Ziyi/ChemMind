import { FormEvent, ReactNode, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Archive, ArrowRight, Check, CheckCircle2, FileText, MapPinned, Pencil, Plus, ShieldCheck, Trash2, TriangleAlert, X } from "lucide-react";
import { api, ApiError } from "./api";
import type { LandscapeClaim, LandscapeClaimType, LandscapeEvidenceRelationship, OpportunityStatus, Program, ProgramLandscape, Project, ProjectPayload, ResearchOpportunity } from "./types";
import { useTranslation } from "./localization";

const claimTypes: Array<{ value: LandscapeClaimType; label: string }> = [
  { value: "theme", label: "Theme" },
  { value: "known-result", label: "Known result" },
  { value: "competing-approach", label: "Competing approach" },
  { value: "conflict", label: "Conflict" },
  { value: "gap", label: "Gap" },
  { value: "constraint", label: "Constraint" }
];
const statusLabel = (value: string) => value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const lines = (value: string) => value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
const errorMessage = (error: unknown) => error instanceof ApiError || error instanceof Error ? error.message : "Landscape action failed.";

type DialogState =
  | { kind: "claim"; claim?: LandscapeClaim }
  | { kind: "opportunity"; claim: LandscapeClaim; opportunity?: ResearchOpportunity }
  | { kind: "promotion"; opportunity: ResearchOpportunity }
  | { kind: "confirm"; entity: "claim" | "opportunity"; action: "retire" | "delete" | "close"; id: string; title: string };

function DialogShell({ title, kicker, children, onClose }: { title: string; kicker: string; children: ReactNode; onClose: () => void }) {
  return <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="confirmation-dialog landscape-dialog" role="dialog" aria-modal="true" aria-labelledby="landscape-dialog-title"><header className="dialog-heading"><div><span className="page-kicker">{kicker}</span><h2 id="landscape-dialog-title">{title}</h2></div><button className="icon-button dialog-close" type="button" aria-label="Close" onClick={onClose}><X size={17} /></button></header>{children}</section></div>;
}

export function LandscapePage({ program }: { program: Program }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [notice, setNotice] = useState("");
  const landscapeQuery = useQuery({ queryKey: ["program-landscape", program.id], queryFn: () => api.programLandscape(program.id) });
  const landscape = landscapeQuery.data;
  const editable = program.status === "active";
  const refresh = async (next?: unknown) => {
    if (next) queryClient.setQueryData(["program-landscape", program.id], next);
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["programs"] }), queryClient.invalidateQueries({ queryKey: ["projects"] })]);
    setDialog(null);
  };
  const mutation = useMutation({
    mutationFn: async (input: { action: string; payload?: Record<string, unknown> }) => {
      if (input.action === "retire-claim") return api.retireLandscapeClaim(program.id, String(input.payload!.id));
      if (input.action === "delete-claim") return api.deleteLandscapeClaim(program.id, String(input.payload!.id));
      if (input.action === "delete-opportunity") return api.deleteResearchOpportunity(program.id, String(input.payload!.id));
      if (input.action === "transition") return api.transitionResearchOpportunity(program.id, String(input.payload!.id), String(input.payload!.status), String(input.payload!.note));
      throw new Error("Unknown Landscape action");
    },
    onSuccess: async (next) => { await refresh(next); setNotice("The researcher action was recorded in Program history."); },
    onError: (error) => setNotice(errorMessage(error))
  });

  useEffect(() => { setDialog(null); setNotice(""); }, [program.id]);

  if (landscapeQuery.isLoading) return <div className="route-page"><div className="loading-row"><span className="spinner" /> {t("Loading Program Landscape", "正在加载计划研究全景")}</div></div>;
  if (landscapeQuery.isError || !landscape) return <div className="route-page"><div className="error-row"><TriangleAlert size={18} /> {t("Program Landscape could not be loaded.", "无法加载计划研究全景。")}</div></div>;

  const nextOpportunityAction = (opportunity: ResearchOpportunity): { status: OpportunityStatus; label: string } | null => opportunity.status === "draft"
    ? { status: "under-review", label: "Submit for review" }
    : opportunity.status === "under-review"
      ? { status: "prioritized", label: "Prioritize" }
      : null;

  return <div className="route-page landscape-page">
    <header className="route-heading"><div><span className="page-kicker">{t("Program evidence synthesis", "计划证据综合")}</span><h1>{t("Research Landscape", "研究全景")}</h1><p>{program.name}</p></div><button className="button button-primary" type="button" disabled={!editable || !landscape.availableEvidence.length} onClick={() => setDialog({ kind: "claim" })}><Plus size={16} /> {t("Add Claim", "添加主张")}</button></header>
    {!editable && <div className="runtime-boundary is-warning"><Archive size={17} /><div><strong>{t("Archived Program", "已归档研究计划")}</strong><span>{t("Landscape history remains readable; restore the Program before changing it.", "研究全景历史仍可读取；修改前请恢复研究计划。")}</span></div></div>}
    {notice && <div className="conversation-notice" role="status">{notice}</div>}
    <div className="landscape-metrics"><div><span>{t("Claims", "主张")}</span><strong>{landscape.metrics.claimCount}</strong></div><div><span>{t("Open gaps", "开放缺口")}</span><strong>{landscape.metrics.gapCount}</strong></div><div><span>{t("Opportunities", "研究机会")}</span><strong>{landscape.metrics.opportunityCount}</strong></div><div><span>{t("Prioritized", "已优先排序")}</span><strong>{landscape.metrics.prioritizedCount}</strong></div></div>
    <div className="landscape-columns">
      <section className="workspace-section landscape-column"><div className="section-heading compact-heading"><div><div className="section-kicker"><MapPinned size={15} /> {t("Evidence-grounded map", "证据支撑图谱")}</div><h2>{t("Claims", "主张")}</h2></div><span className="count-label">{t(`${landscape.availableEvidence.length} Evidence`, `${landscape.availableEvidence.length} 条证据`)}</span></div><div className="landscape-record-list">
        {landscape.claims.map((claim) => <article className={`landscape-record ${claim.status === "retired" ? "is-retired" : ""}`} key={claim.id}><header><span className="record-status">{statusLabel(claim.claimType)}{claim.status === "retired" ? " · Retired" : ""}</span><small>v{claim.currentVersion}</small></header><h3>{claim.title}</h3><p>{claim.statement}</p><div className="landscape-evidence-stack">{claim.evidenceLinks.map((link) => <div key={link.id}><span className={`evidence-relation relation-${link.relationship}`}>{statusLabel(link.relationship)}</span><strong>{link.evidenceTitle}</strong><small>{link.evidenceProjectName} · {link.evidenceSourceLocator}</small><p>{link.rationale}</p></div>)}</div><footer><small>{claim.opportunityCount} Opportunities · {claim.knowledgeReturnCount} returns</small>{editable && claim.status === "active" && <div className="record-actions">{claim.claimType === "gap" && <button className="button button-secondary" type="button" onClick={() => setDialog({ kind: "opportunity", claim })}><Plus size={14} /> Opportunity</button>}<button className="icon-button" type="button" title="Revise Claim" onClick={() => setDialog({ kind: "claim", claim })}><Pencil size={15} /></button><button className={`icon-button ${claim.canDelete ? "danger-action" : ""}`} type="button" title={claim.canDelete ? "Delete unused Claim" : "Retire referenced Claim"} onClick={() => setDialog({ kind: "confirm", entity: "claim", action: claim.canDelete ? "delete" : "retire", id: claim.id, title: claim.title })}>{claim.canDelete ? <Trash2 size={15} /> : <Archive size={15} />}</button></div>}</footer></article>)}
        {!landscape.claims.length && <div className="ledger-empty">{t("No Landscape Claim has been recorded. A Claim requires existing private Project Evidence.", "尚未记录研究全景主张。主张必须引用现有私有项目证据。")}</div>}
      </div></section>
      <section className="workspace-section landscape-column"><div className="section-heading compact-heading"><div><div className="section-kicker"><ArrowRight size={15} /> {t("Researcher-reviewed pipeline", "研究人员审阅流程")}</div><h2>{t("Opportunity Backlog", "研究机会待办")}</h2></div><span className="count-label">{t("Draft to Project", "从草稿到项目")}</span></div><div className="landscape-record-list">
        {landscape.opportunities.map((opportunity) => { const next = nextOpportunityAction(opportunity); return <article className="landscape-record opportunity-record" key={opportunity.id}><header><span className={`record-status status-${opportunity.status}`}>{statusLabel(opportunity.status)}</span><small>v{opportunity.currentVersion}</small></header><h3>{opportunity.title}</h3><p className="opportunity-question">{opportunity.researchQuestion}</p><small>Source gap: {opportunity.sourceClaimTitle}</small><div className="opportunity-provenance"><ShieldCheck size={14} /> {opportunity.evidenceLinks.length} Evidence · {opportunity.statusHistory.length} status events</div>{editable && <footer><small>{opportunity.promotedProjectName || opportunity.rationale}</small><div className="record-actions">{["draft", "under-review"].includes(opportunity.status) && <button className="icon-button" type="button" title="Edit Opportunity" onClick={() => setDialog({ kind: "opportunity", claim: landscape.claims.find((claim) => claim.id === opportunity.sourceClaimId)!, opportunity })}><Pencil size={15} /></button>}{next && <button className="button button-secondary" type="button" onClick={() => mutation.mutate({ action: "transition", payload: { id: opportunity.id, status: next.status, note: `Researcher moved the Opportunity to ${next.status}.` } })}>{next.label}</button>}{opportunity.status === "prioritized" && <button className="button button-primary" type="button" onClick={() => setDialog({ kind: "promotion", opportunity })}><ArrowRight size={14} /> Create Project</button>}{opportunity.status === "promoted-to-project" && opportunity.promotedProjectId && <button className="button button-secondary" type="button" onClick={() => navigate({ pathname: "/", search: new URLSearchParams({ programId: program.id, projectId: opportunity.promotedProjectId! }).toString() })}>Open Project</button>}{!["closed", "promoted-to-project"].includes(opportunity.status) && <button className={`icon-button ${opportunity.canDelete ? "danger-action" : ""}`} type="button" title={opportunity.canDelete ? "Delete Draft" : "Close Opportunity"} onClick={() => setDialog({ kind: "confirm", entity: "opportunity", action: opportunity.canDelete ? "delete" : "close", id: opportunity.id, title: opportunity.title })}>{opportunity.canDelete ? <Trash2 size={15} /> : <X size={15} />}</button>}</div></footer>}</article>; })}
        {!landscape.opportunities.length && <div className="ledger-empty">{t("No Opportunity is in the Program backlog. Create one from an active Evidence-grounded Gap.", "计划待办中暂无研究机会。请从有效且有证据支撑的缺口创建。")}</div>}
      </div></section>
    </div>

    {dialog?.kind === "claim" && <ClaimDialog program={program} landscape={landscape} claim={dialog.claim} onClose={() => setDialog(null)} onSaved={async (next) => { await refresh(next); setNotice(dialog.claim ? "A new Claim version was recorded." : "The Evidence-grounded Claim was recorded."); }} onError={setNotice} />}
    {dialog?.kind === "opportunity" && <OpportunityDialog program={program} claim={dialog.claim} opportunity={dialog.opportunity} onClose={() => setDialog(null)} onSaved={async (next) => { await refresh(next); setNotice(dialog.opportunity ? "A new Opportunity version was recorded." : "The draft Opportunity was recorded."); }} onError={setNotice} />}
    {dialog?.kind === "promotion" && <PromotionDialog program={program} opportunity={dialog.opportunity} onClose={() => setDialog(null)} onSaved={async ({ project, landscape: next }) => { await refresh(next); navigate({ pathname: "/", search: new URLSearchParams({ programId: program.id, projectId: project.id }).toString() }); }} onError={setNotice} />}
    {dialog?.kind === "confirm" && <ConfirmDialog target={dialog} busy={mutation.isPending} onClose={() => setDialog(null)} onConfirm={() => { const action = dialog.entity === "claim" ? `${dialog.action}-claim` : dialog.action === "delete" ? "delete-opportunity" : "transition"; mutation.mutate({ action, payload: { id: dialog.id, ...(dialog.action === "close" ? { status: "closed", note: "Researcher closed the Opportunity." } : {}) } }); }} />}
  </div>;
}

function ClaimDialog({ program, landscape, claim, onClose, onSaved, onError }: { program: Program; landscape: ProgramLandscape; claim?: LandscapeClaim; onClose: () => void; onSaved: (next: ProgramLandscape) => Promise<void>; onError: (message: string) => void }) {
  const [claimType, setClaimType] = useState<LandscapeClaimType>(claim?.claimType || "theme");
  const [title, setTitle] = useState(claim?.title || "");
  const [statement, setStatement] = useState(claim?.statement || "");
  const [evidenceId, setEvidenceId] = useState(landscape.availableEvidence[0]?.id || "");
  const [relationship, setRelationship] = useState<LandscapeEvidenceRelationship>("supports");
  const [rationale, setRationale] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const save = useMutation({ mutationFn: () => claim ? api.reviseLandscapeClaim(program.id, claim.id, { claimType, title, statement, changeReason }) : api.createLandscapeClaim(program.id, { claimType, title, statement, evidenceLinks: [{ evidenceId, relationship, rationale }] }), onSuccess: onSaved, onError: (error) => onError(errorMessage(error)) });
  const submit = (event: FormEvent) => { event.preventDefault(); save.mutate(); };
  return <DialogShell title={claim ? "Revise Landscape Claim" : "Add Landscape Claim"} kicker="Evidence-grounded record" onClose={onClose}><form className="dialog-content" onSubmit={submit}><p>{claim ? `Saving creates version ${claim.currentVersion + 1}; Evidence relationships remain unchanged.` : "Every Claim must bind an existing private Project Evidence record."}</p><label className="field-group"><span>Claim type</span><select value={claimType} disabled={Boolean(claim?.opportunityCount)} onChange={(event) => setClaimType(event.target.value as LandscapeClaimType)}>{claimTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label className="field-group"><span>Title</span><input maxLength={240} value={title} onChange={(event) => setTitle(event.target.value)} required /></label><label className="field-group"><span>Statement</span><textarea rows={5} maxLength={8000} value={statement} onChange={(event) => setStatement(event.target.value)} required /></label>{!claim && <><label className="field-group"><span>Evidence</span><select value={evidenceId} onChange={(event) => setEvidenceId(event.target.value)} required>{landscape.availableEvidence.map((evidence) => <option key={evidence.id} value={evidence.id}>{evidence.title} · {evidence.projectName}</option>)}</select></label><label className="field-group"><span>Relationship</span><select value={relationship} onChange={(event) => setRelationship(event.target.value as LandscapeEvidenceRelationship)}><option value="supports">Supports</option><option value="opposes">Opposes</option></select></label><label className="field-group"><span>Evidence rationale</span><textarea rows={3} value={rationale} onChange={(event) => setRationale(event.target.value)} required /></label></>}{claim && <label className="field-group"><span>Change reason</span><textarea rows={3} maxLength={2000} value={changeReason} onChange={(event) => setChangeReason(event.target.value)} required /></label>}<div className="approval-actions"><button className="button button-secondary" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit" disabled={save.isPending || (!claim && !evidenceId)}><CheckCircle2 size={15} /> {claim ? "Record new version" : "Append Claim"}</button></div></form></DialogShell>;
}

function OpportunityDialog({ program, claim, opportunity, onClose, onSaved, onError }: { program: Program; claim: LandscapeClaim; opportunity?: ResearchOpportunity; onClose: () => void; onSaved: (next: ProgramLandscape) => Promise<void>; onError: (message: string) => void }) {
  const [title, setTitle] = useState(opportunity?.title || "");
  const [question, setQuestion] = useState(opportunity?.researchQuestion || "");
  const [rationale, setRationale] = useState(opportunity?.rationale || "");
  const [changeReason, setChangeReason] = useState("");
  const save = useMutation({ mutationFn: () => opportunity ? api.reviseResearchOpportunity(program.id, opportunity.id, { title, researchQuestion: question, rationale, changeReason }) : api.createResearchOpportunity(program.id, { sourceClaimId: claim.id, title, researchQuestion: question, rationale }), onSuccess: onSaved, onError: (error) => onError(errorMessage(error)) });
  return <DialogShell title={opportunity ? "Revise Opportunity" : "Create Opportunity"} kicker="Research backlog" onClose={onClose}><form className="dialog-content" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}><p>Source gap: <strong>{opportunity?.sourceClaimTitle || claim.title}</strong>{opportunity?.status === "under-review" ? ". Editing returns it to Draft." : "."}</p><label className="field-group"><span>Title</span><input maxLength={240} value={title} onChange={(event) => setTitle(event.target.value)} required /></label><label className="field-group"><span>Research question</span><textarea rows={4} maxLength={8000} value={question} onChange={(event) => setQuestion(event.target.value)} required /></label><label className="field-group"><span>Research value</span><textarea rows={4} maxLength={8000} value={rationale} onChange={(event) => setRationale(event.target.value)} required /></label>{opportunity && <label className="field-group"><span>Change reason</span><textarea rows={3} maxLength={2000} value={changeReason} onChange={(event) => setChangeReason(event.target.value)} required /></label>}<div className="approval-actions"><button className="button button-secondary" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit" disabled={save.isPending}><CheckCircle2 size={15} /> {opportunity ? "Record new version" : "Add Draft"}</button></div></form></DialogShell>;
}

function PromotionDialog({ program, opportunity, onClose, onSaved, onError }: { program: Program; opportunity: ResearchOpportunity; onClose: () => void; onSaved: (next: { project: Project; landscape: ProgramLandscape }) => Promise<void>; onError: (message: string) => void }) {
  const [form, setForm] = useState({ name: opportunity.title, objective: opportunity.researchQuestion, constraints: "", successCriteria: "", budgetNotes: "", safetyConstraints: "Researcher approval before every proposed experiment", stopConditions: "Stop if a safety boundary is reached", confirmationTitle: "" });
  const save = useMutation({ mutationFn: () => { const payload: ProjectPayload & { confirmationTitle: string } = { programId: program.id, name: form.name, objective: form.objective, constraints: lines(form.constraints), successCriteria: lines(form.successCriteria), budgetNotes: form.budgetNotes, safetyConstraints: lines(form.safetyConstraints), stopConditions: lines(form.stopConditions), confirmationTitle: form.confirmationTitle }; return api.promoteResearchOpportunity(program.id, opportunity.id, payload); }, onSuccess: onSaved, onError: (error) => onError(errorMessage(error)) });
  const field = (name: keyof typeof form, value: string) => setForm({ ...form, [name]: value });
  return <DialogShell title="Create Project From Opportunity" kicker="Researcher-confirmed promotion" onClose={onClose}><form className="dialog-content" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}><p>The Opportunity, source Gap, Evidence and boundary below become an immutable Project origin snapshot.</p><label className="field-group"><span>Project name</span><input value={form.name} onChange={(event) => field("name", event.target.value)} required /></label><label className="field-group"><span>Research objective</span><textarea rows={3} value={form.objective} onChange={(event) => field("objective", event.target.value)} required /></label><div className="landscape-form-grid"><label className="field-group"><span>Constraints · one per line</span><textarea rows={3} value={form.constraints} onChange={(event) => field("constraints", event.target.value)} required /></label><label className="field-group"><span>Success criteria · one per line</span><textarea rows={3} value={form.successCriteria} onChange={(event) => field("successCriteria", event.target.value)} required /></label><label className="field-group"><span>Safety boundaries</span><textarea rows={3} value={form.safetyConstraints} onChange={(event) => field("safetyConstraints", event.target.value)} required /></label><label className="field-group"><span>Stop conditions</span><textarea rows={3} value={form.stopConditions} onChange={(event) => field("stopConditions", event.target.value)} required /></label></div><label className="field-group"><span>Budget notes</span><input value={form.budgetNotes} onChange={(event) => field("budgetNotes", event.target.value)} /></label><label className="field-group confirmation-field"><span>Type the exact Opportunity title: <strong>{opportunity.title}</strong></span><input value={form.confirmationTitle} onChange={(event) => field("confirmationTitle", event.target.value)} autoComplete="off" required /></label><div className="approval-actions"><button className="button button-secondary" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit" disabled={save.isPending || form.confirmationTitle !== opportunity.title}><ArrowRight size={15} /> Create Project</button></div></form></DialogShell>;
}

function ConfirmDialog({ target, busy, onClose, onConfirm }: { target: Extract<DialogState, { kind: "confirm" }>; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const [confirmed, setConfirmed] = useState(false);
  const destructive = target.action === "delete";
  return <DialogShell title={`${statusLabel(target.action)} ${target.entity === "claim" ? "Claim" : "Opportunity"}`} kicker="Researcher decision" onClose={onClose}><div className="dialog-content"><div className="form-boundary"><FileText size={16} /><span><strong>{target.title}</strong><small>{destructive ? "Permanent only because no downstream record depends on it." : "Existing Evidence and history remain immutable."}</small></span></div><label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{confirmed && <Check size={14} />}</span><span>I reviewed the exact record and confirm this {target.action} action.</span></label><div className="approval-actions"><button className="button button-secondary" type="button" onClick={onClose}>Cancel</button><button className={`button ${destructive ? "button-danger" : "button-primary"}`} type="button" disabled={!confirmed || busy} onClick={onConfirm}>{destructive ? <Trash2 size={15} /> : <CheckCircle2 size={15} />} Confirm {statusLabel(target.action)}</button></div></div></DialogShell>;
}

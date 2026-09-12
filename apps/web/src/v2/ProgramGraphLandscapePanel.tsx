import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, CheckCircle2, Network, ShieldCheck, X } from "lucide-react";
import { api, ApiError } from "./api";
import type { Program, ProgramGraphLandscapeSummary, Project } from "./types";
import { useTranslation } from "./localization";

const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";
function localDateTime(value: Date) { const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000); return local.toISOString().slice(0, 16); }
function label(value: string) { return value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }

export function ProgramGraphLandscapePanel({ program, projects }: { program?: Program; projects: Project[] }) {
  const { t, term } = useTranslation();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["program-graph-landscape", program?.id], queryFn: () => api.programGraphLandscape(program!.id), enabled: Boolean(program) });
  const eligibleProjects = projects.filter((project) => project.programId === program?.id && project.id !== PUBLIC_PROJECT_ID);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [informationCutoff, setInformationCutoff] = useState(localDateTime(new Date()));
  const [reason, setReason] = useState("Create a source-grounded Program Graph inventory without scientific inference.");
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const [reviewTarget, setReviewTarget] = useState<ProgramGraphLandscapeSummary | null>(null);
  const [reviewDecision, setReviewDecision] = useState<"approved" | "rejected">("approved");
  const [reviewReason, setReviewReason] = useState("");
  const [reviewConfirmed, setReviewConfirmed] = useState(false);

  useEffect(() => { setSelectedProjectIds([]); setConfirmed(false); setNotice(""); }, [program?.id]);

  const create = useMutation({
    mutationFn: () => api.createProgramGraphLandscape(program!.id, { projectIds: selectedProjectIds, informationCutoff: new Date(informationCutoff).toISOString(), reason: reason.trim(), idempotencyKey: crypto.randomUUID() }),
    onSuccess: async (summary) => { setConfirmed(false); await queryClient.invalidateQueries({ queryKey: ["program-graph-landscape", program?.id] }); setNotice(`Summary ${summary.id} passed independent verification and is awaiting review.`); },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Program Graph Landscape could not be created.")
  });

  const decide = useMutation({
    mutationFn: () => api.decideProgramGraphLandscape(reviewTarget!.id, { decision: reviewDecision, expectedSummaryHash: reviewTarget!.summaryHash, expectedVerificationHash: reviewTarget!.verificationHash, reason: reviewReason.trim(), idempotencyKey: crypto.randomUUID() }),
    onSuccess: async (summary) => { setReviewTarget(null); setReviewConfirmed(false); setReviewReason(""); await queryClient.invalidateQueries({ queryKey: ["program-graph-landscape", program?.id] }); setNotice(`Summary ${summary.id} ${summary.effectiveStatus}. No Landscape Claim was written.`); },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Program Graph Landscape decision failed.")
  });

  if (!program) return null;
  return <>
    <section className="workspace-section program-graph-panel" aria-labelledby="program-graph-landscape-title">
      <div className="section-heading compact-heading"><div><div className="section-kicker"><Network size={15} /> Graph RAG · {t("Program scope", "计划范围")}</div><h2 id="program-graph-landscape-title">{t("Global Landscape Summaries", "全局研究全景摘要")}</h2></div><span className="count-label">{query.data?.summaries.length || 0}</span></div>
      <div className="management-form-grid">
        <div className="field-group program-project-selection"><span>{t("Included Projects", "包含的项目")}</span><div className="program-project-options">{eligibleProjects.map((project) => <label className="researcher-confirmation" key={project.id}><input type="checkbox" checked={selectedProjectIds.includes(project.id)} onChange={(event) => setSelectedProjectIds(event.target.checked ? [...selectedProjectIds, project.id] : selectedProjectIds.filter((id) => id !== project.id))} /><span className="check-box" aria-hidden="true">{selectedProjectIds.includes(project.id) && <Check size={14} />}</span><span className="program-project-description"><strong>{project.name}</strong><small>{term(project.status)} · {project.researchMode ? term(project.researchMode) : t("Brief not set", "未设置简报")}</small></span></label>)}{!eligibleProjects.length && <p className="empty-note">{t("No projects in this program yet.", "此研究计划下暂无项目。")}</p>}</div></div>
        <div className="management-form"><label className="field-group"><span>{t("Information cutoff", "信息截止时间")}</span><input type="datetime-local" value={informationCutoff} onChange={(event) => setInformationCutoff(event.target.value)} /></label><label className="field-group"><span>{t("Candidate reason", "候选原因")}</span><textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{confirmed && <Check size={14} />}</span><span>{t("I confirm the selected Program/Project scope and cutoff.", "我确认所选计划/项目范围和截止时间。")}</span></label><button className="button button-primary" type="button" disabled={program.status !== "active" || !selectedProjectIds.length || !reason.trim() || !confirmed || create.isPending} onClick={() => create.mutate()}><Network size={16} /> {t("Generate Verified Summary", "生成已验证摘要")}</button></div>
      </div>
      {notice && <div className="connection-notice" role="status"><CheckCircle2 size={16} />{notice}</div>}
      <div className="approval-grid">{(query.data?.summaries || []).map((summary) => <article className="approval-card" key={summary.id}><div className="approval-heading"><div><span className="section-kicker"><ShieldCheck size={14} /> {summary.summary.version}</span><h3>{summary.summary.title}</h3></div><span className={`record-status status-${summary.effectiveStatus}`}>{label(summary.effectiveStatus)}</span></div><div className="compact-ledger"><div><span>Coverage</span><strong>{summary.projectIds.length} Projects · {summary.nodeIds.length} Nodes · {summary.edgeIds.length} Edges</strong><small>{summary.sourceRefs.length} exact Source refs</small></div><div><span>Review inventory</span><strong>{summary.summary.conflicts.length} conflicts · {summary.summary.unknowns.length} unknowns</strong><small>{summary.summary.inventory.map((item) => `${item.count} ${item.entityType}`).join(" · ")}</small></div><div><span>Authority</span><strong>0 model calls · 0 formal Claims</strong><small>{summary.verification.status} · {summary.verificationHash.slice(0, 18)}…</small></div></div>{!!summary.summary.plannedTargets?.length&&<p>{t('Planned reaction targets, not observed reactions','待验证反应目标，非已观测反应')}：{summary.summary.plannedTargets.length}</p>}{summary.requiresRefresh&&<p>{t('Historical interpretation policy; generate a current summary before approval.','此摘要使用历史解释规则；确认前请生成当前摘要。')}</p>}{summary.effectiveStatus === "awaiting-review" && <div className="approval-actions"><button className="button button-secondary" type="button" onClick={() => { setReviewTarget(summary); setReviewDecision("rejected"); setReviewReason(""); setReviewConfirmed(false); }}><Ban size={15} /> Reject</button><button className="button button-primary" type="button" disabled={summary.requiresRefresh} onClick={() => { setReviewTarget(summary); setReviewDecision("approved"); setReviewReason(""); setReviewConfirmed(false); }}><CheckCircle2 size={15} /> Approve Summary</button></div>}{summary.decision && <div className="decision-record"><strong>{label(summary.decision.decision)}</strong><span>{summary.decision.reason}</span><small>{new Date(summary.decision.createdAt).toLocaleString()}</small></div>}</article>)}</div>
    </section>
    {reviewTarget && <div className="dialog-backdrop" role="presentation"><section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="program-graph-review-title"><div className="dialog-heading"><div><span className="section-kicker">Program knowledge review</span><h2 id="program-graph-review-title">{label(reviewDecision)} Graph Summary</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setReviewTarget(null)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div><div className="dialog-content"><div className="form-boundary"><ShieldCheck size={16} /><span><strong>{reviewTarget.summary.title}</strong><small>{reviewTarget.projectIds.length} Projects · {reviewTarget.sourceRefs.length} Source refs · no formal Landscape write</small></span></div><label className="field-group"><span>Decision reason</span><textarea rows={3} value={reviewReason} onChange={(event) => setReviewReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={reviewConfirmed} onChange={(event) => setReviewConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{reviewConfirmed && <Check size={14} />}</span><span>I confirm this exact Summary and Verification hash decision.</span></label></div><div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setReviewTarget(null)}>Cancel</button><button className="button button-primary" type="button" disabled={!reviewReason.trim() || !reviewConfirmed || decide.isPending} onClick={() => decide.mutate()}>{reviewDecision === "approved" ? <CheckCircle2 size={16} /> : <Ban size={16} />} Confirm {label(reviewDecision)}</button></div></section></div>}
  </>;
}

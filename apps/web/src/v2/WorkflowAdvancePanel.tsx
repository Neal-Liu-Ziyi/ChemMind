import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, StepForward } from "lucide-react";
import { api, ApiError } from "./api";
import type { AgentRunDetail } from "./types";
import { useTranslation } from "./localization";

export function WorkflowAdvancePanel({ detail }: { detail: AgentRunDetail }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const auditQuery = useQuery({
    queryKey: ["workflow-advance", detail.run.id],
    queryFn: () => api.getWorkflowAdvanceAudit(detail.run.id)
  });
  const [query, setQuery] = useState("");
  const [maxResults, setMaxResults] = useState(8);
  const [reason, setReason] = useState("Advance exactly one governed Workflow step.");
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const advance = useMutation({
    mutationFn: () => api.advanceWorkflow(detail.run.id, {
      query: query.trim() || undefined,
      maxResults,
      reason,
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async ({ event }) => {
      setNotice(`${event.action} · ${event.outcome}`);
      setConfirmed(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["workflow-advance", detail.run.id] }),
        queryClient.invalidateQueries({ queryKey: ["agent-run", detail.run.id] })
      ]);
    },
    onError: (error) => setNotice(
      error instanceof ApiError || error instanceof Error ? error.message : "Workflow Advance failed."
    )
  });
  const terminal = ["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status);
  return (
    <section className="workspace-section operational-form-panel workflow-advance-panel">
      <div className="section-heading compact-heading">
        <div>
          <div className="section-kicker"><StepForward size={15} /> {t("Mode workflow", "模式工作流")}</div>
          <h2>{t("Advance One Step", "推进一步")}</h2>
        </div>
        <span className="count-label">{auditQuery.data?.events.length || 0}</span>
      </div>
      <div className="management-form-grid">
        <label className="field-group"><span>{t("Literature query", "文献检索词")}</span><input value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label className="field-group"><span>{t("Maximum results", "最大结果数")}</span><input type="number" min="1" max="20" value={maxResults} onChange={(event) => setMaxResults(Number(event.target.value))} /></label>
        <label className="field-group"><span>{t("Reason", "原因")}</span><textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <label className="researcher-confirmation">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          <span className="check-box">{confirmed && <Check size={14} />}</span>
          <span>{t("I confirm one exact Harness-owned Workflow Advance.", "我确认执行一次由 Harness 管理的精确工作流推进。")}</span>
        </label>
      </div>
      <button className="button button-primary" disabled={terminal || !confirmed || !reason.trim() || advance.isPending} onClick={() => advance.mutate()}>
        <StepForward size={15} /> {t("Advance", "推进")}
      </button>
      {notice && <div className="connection-notice"><CheckCircle2 size={16} />{notice}</div>}
      <div className="compact-ledger">
        {(auditQuery.data?.events || []).slice().reverse().map((event) => (
          <div key={event.id}>
            <span>{event.action} · {event.outcome}</span>
            <strong>{event.stageId || "Run complete"} · state {event.runStateVersionBefore} → {event.runStateVersionAfter}</strong>
            <small>{event.reasonCode} · {event.resultHash.slice(0, 18)}…</small>
          </div>
        ))}
      </div>
    </section>
  );
}

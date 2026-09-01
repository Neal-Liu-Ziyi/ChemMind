import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, ApiError } from "./api";
import type { AgentEntropyAudit, AgentRunDetail } from "./types";
import { useTranslation } from "./localization";

const label = (value: string) => value
  .replaceAll("-", " ")
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

type EntropyFinding = AgentEntropyAudit["findings"][number];

export function EntropyPanel({ detail }: { detail: AgentRunDetail }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState(
    "Reconcile this exact Entropy resource under researcher control."
  );
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const latest = detail.entropyAudits.at(-1);
  const runIsTerminal = ["completed", "failed", "cancelled", "unsafe-invalid"]
    .includes(detail.run.status);

  const refresh = async () => {
    setConfirmed(false);
    await queryClient.invalidateQueries({ queryKey: ["agent-run", detail.run.id] });
  };
  const audit = useMutation({
    mutationFn: () => api.runAutomaticEntropyAudit(detail.run.id),
    onSuccess: async () => {
      setNotice("Automatic Entropy inventory recorded.");
      await refresh();
    },
    onError: (error) => setNotice(
      error instanceof ApiError || error instanceof Error
        ? error.message
        : "Entropy inventory failed."
    )
  });
  const cleanup = useMutation({
    mutationFn: ({ finding, action }: { finding: EntropyFinding; action: string }) => {
      if (!latest) throw new Error("Run an Entropy inventory before cleanup.");
      return api.cleanupEntropy(detail.run.id, {
        auditId: latest.id,
        resourceId: finding.resourceId,
        category: finding.category,
        action,
        reason,
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async () => {
      setNotice("Cleanup receipt and follow-up Audit recorded.");
      await refresh();
    },
    onError: (error) => setNotice(
      error instanceof ApiError || error instanceof Error
        ? error.message
        : "Entropy cleanup failed."
    )
  });
  const allowed = new Set(["release", "revoke", "destroy", "cancel", "isolate"]);

  return (
    <section className="workspace-section operational-form-panel entropy-panel">
      <div className="section-heading compact-heading">
        <div>
          <div className="section-kicker"><TriangleAlert size={15} /> {t("Entropy", "熵审计")}</div>
          <h2>{t("Residue Audit + Cleanup", "残留审计与清理")}</h2>
        </div>
        <span className="count-label">{detail.entropyAudits.length}</span>
      </div>
      <div className="management-form-grid">
        <label className="field-group">
          <span>{t("Cleanup reason", "清理原因")}</span>
          <textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <label className="researcher-confirmation">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span className="check-box">{confirmed && <Check size={14} />}</span>
          <span>{t("I confirm the next exact Entropy action.", "我确认下一项精确熵审计操作。")}</span>
        </label>
      </div>
      {!runIsTerminal && (
        <button
          className="button button-secondary"
          disabled={!confirmed || audit.isPending}
          onClick={() => audit.mutate()}
        >
          <ShieldCheck size={14} /> {t("Run Automatic Inventory", "运行自动清单")}
        </button>
      )}
      {notice && (
        <div className="connection-notice"><CheckCircle2 size={16} />{notice}</div>
      )}
      <div className="compact-ledger">
        {detail.entropyAudits.slice().reverse().map((entropyAudit) => (
          <div key={entropyAudit.id}>
            <span>
              {label(entropyAudit.status)}{entropyAudit.highRisk ? " · high risk" : ""}
            </span>
            <strong>{entropyAudit.findingCount} findings · delta {entropyAudit.entropyDelta}</strong>
            <small>{entropyAudit.auditHash.slice(0, 18)}… · {entropyAudit.reason}</small>
            {entropyAudit.id === latest?.id && entropyAudit.findings.map((finding) => {
              const action = allowed.has(String(finding.recommendedAction))
                ? String(finding.recommendedAction)
                : "isolate";
              const done = detail.entropyCleanupActions.some((receipt) => (
                receipt.auditId === entropyAudit.id
                && receipt.resourceId === finding.resourceId
                && receipt.category === finding.category
              ));
              return (
                <div className="approval-actions" key={`${finding.category}:${finding.resourceId}`}>
                  <span>{finding.category} · {finding.resourceId}</span>
                  {!done && (
                    <button
                      className="button button-secondary"
                      disabled={!confirmed || cleanup.isPending}
                      onClick={() => cleanup.mutate({ finding, action })}
                    >
                      {label(action)}
                    </button>
                  )}
                  {done && <strong>Cleaned</strong>}
                </div>
              );
            })}
          </div>
        ))}
        {!detail.entropyAudits.length && (
          <div className="ledger-empty">No Entropy Audit recorded for this Run.</div>
        )}
        {detail.entropyCleanupActions.map((receipt) => (
          <div key={receipt.id}>
            <span>Cleanup · {label(receipt.action)}</span>
            <strong>{receipt.category} · {receipt.resourceId}</strong>
            <small>{receipt.cleanupHash.slice(0, 18)}… · {receipt.reason}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, PlugZap } from "lucide-react";
import { api, ApiError } from "./api";
import { useTranslation } from "./localization";

export function ProviderEvaluationPanel() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const registryQuery = useQuery({ queryKey: ["model-provider-registry"], queryFn: api.modelProviderRegistry });
  const evaluationQuery = useQuery({ queryKey: ["model-provider-adapter-evaluations"], queryFn: api.getModelProviderAdapterEvaluations });
  const [reason, setReason] = useState("Run the fixed non-research structured-output Adapter probe.");
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const evaluate = useMutation({
    mutationFn: ({ profileId, version }: { profileId: string; version: number }) => (
      api.evaluateModelProviderAdapter(profileId, version, {
        reason,
        idempotencyKey: crypto.randomUUID()
      })
    ),
    onSuccess: async ({ evaluation }) => {
      setNotice(`Provider Adapter Evaluation ${evaluation.status}.`);
      setConfirmed(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["model-provider-registry"] }),
        queryClient.invalidateQueries({ queryKey: ["model-provider-adapter-evaluations"] })
      ]);
    },
    onError: (error) => setNotice(
      error instanceof ApiError || error instanceof Error ? error.message : "Provider Adapter Evaluation failed."
    )
  });
  const profiles = (registryQuery.data?.profiles || []).filter((profile) =>
    profile.providerKind === "general-llm" && profile.currentDeployment);
  return (
    <section className="workspace-section operational-form-panel provider-evaluation-panel">
      <div className="section-heading compact-heading">
        <div><div className="section-kicker"><PlugZap size={15} /> {t("Provider adapters", "提供方 Adapters")}</div><h2>{t("Fixed Schema Probe", "固定 Schema 探针")}</h2></div>
        <span className="count-label">{evaluationQuery.data?.evaluations.length || 0}</span>
      </div>
      <div className="management-form-grid">
        <label className="field-group"><span>{t("Reason", "原因")}</span><textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box">{confirmed && <Check size={14} />}</span><span>{t("I confirm this fixed non-research Provider probe.", "我确认此固定的非科研提供方探针。")}</span></label>
      </div>
      {notice && <div className="connection-notice"><CheckCircle2 size={16} />{notice}</div>}
      <div className="compact-ledger">
        {profiles.map((profile) => {
          const evaluation = (evaluationQuery.data?.evaluations || []).find((item) =>
            item.profileId === profile.profileId && item.profileVersion === profile.version);
          return (
            <div key={`${profile.profileId}@${profile.version}`}>
              <span>{profile.protocol} · {profile.modelRef}</span>
              <strong>v{profile.version} · {profile.deploymentStatus} · {profile.evaluationStatus}</strong>
              <small>{evaluation ? `${evaluation.status} · ${evaluation.evaluationHash.slice(0, 18)}…` : `${profile.profileHash.slice(0, 18)}…`}</small>
              {profile.evaluationStatus === "unverified" && (
                <div className="approval-actions">
                  <button className="button button-secondary" disabled={!confirmed || !reason.trim() || evaluate.isPending || profile.deploymentStatus !== "available"} onClick={() => evaluate.mutate({ profileId: profile.profileId, version: profile.version })}><PlugZap size={14} /> {t("Evaluate Adapter", "评估 Adapter")}</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

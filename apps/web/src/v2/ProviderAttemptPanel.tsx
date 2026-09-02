import { Route } from "lucide-react";
import type { AgentRunDetail } from "./types";
import { useTranslation } from "./localization";

export function ProviderAttemptPanel({ detail }: { detail: AgentRunDetail }) {
  const { t, term } = useTranslation();
  if (!detail.providerAttemptEvents.length) return null;
  return (
    <section className="workspace-section">
      <div className="section-heading compact-heading">
        <div>
          <div className="section-kicker"><Route size={15} /> {t("Provider attempts", "提供方尝试")}</div>
          <h2>{t("Primary + Governed Fallback", "主提供方 + 受控回退")}</h2>
        </div>
        <span className="count-label">{detail.providerAttemptEvents.length}</span>
      </div>
      <div className="compact-ledger">
        {detail.providerAttemptEvents.map((event) => (
          <div key={event.id}>
            <span>{t("Attempt", "尝试")} {event.attemptNumber} · {event.fallback ? t("fallback", "回退") : t("primary", "主提供方")}</span>
            <strong>{t("Configured provider", "已配置提供方")} · {term(event.eventType)}</strong>
            <small>
              {event.errorCode || event.triggerErrorCode || event.responseHash?.slice(0, 18) || "pre-provider gate"}
              {event.inputTokens != null || event.outputTokens != null
                ? ` · ${event.inputTokens ?? "--"}/${event.outputTokens ?? "--"} tokens`
                : ""}
            </small>
          </div>
        ))}
      </div>
    </section>
  );
}
